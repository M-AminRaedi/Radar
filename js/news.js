import { getManagedCategories } from "./category-manager.js";
import { userData } from "./user-data.js";

export const CATEGORIES = [
  { id: "ai", name: "هوش مصنوعی", image: "assets/images/topic-ai.svg" },
  { id: "ml", name: "یادگیری ماشین", image: "assets/images/topic-ml.svg" },
  { id: "deep-learning", name: "یادگیری عمیق", image: "assets/images/topic-deep-learning.svg" },
  { id: "genai", name: "هوش مصنوعی مولد", image: "assets/images/topic-genai.svg" },
  { id: "llm", name: "مدل‌های زبانی بزرگ (LLM)", image: "assets/images/topic-llm.svg" },
  { id: "robotics", name: "رباتیک", image: "assets/images/topic-robotics.svg" },
  { id: "nlp", name: "پردازش زبان طبیعی", image: "assets/images/topic-nlp.svg" },
  { id: "vision", name: "بینایی ماشین", image: "assets/images/topic-vision.svg" },
  { id: "startups", name: "استارتاپ‌های هوش مصنوعی", image: "assets/images/topic-startups.svg" },
  { id: "research", name: "تحقیقات و پژوهش‌ها", image: "assets/images/topic-research.svg" }
];

export function getCategories() {
  return getManagedCategories(userData.getCategoryConfiguration(), CATEGORIES);
}

let newsBackend = "file";

export function getNewsBackend() {
  return newsBackend;
}

export async function loadNews() {
  try {
    const response = await fetch("/api/public/news", { headers: { Accept: "application/json" } });
    if (response.ok) {
      const body = await response.json();
      if (body?.backend === "sqlite" && Array.isArray(body.articles)) {
        newsBackend = "sqlite";
        const articles = [...body.articles];
        let offset = articles.length;
        const total = Number.isInteger(body.total) ? body.total : articles.length;
        while (offset < total && offset < 500) {
          const next = await fetch(`/api/public/news?limit=100&offset=${offset}`, { headers: { Accept: "application/json" } });
          if (!next.ok) break;
          const page = await next.json();
          if (!Array.isArray(page.articles) || !page.articles.length) break;
          articles.push(...page.articles);
          offset += page.articles.length;
        }
        return validateNews(articles);
      }
    } else if (response.status !== 404) {
      throw new Error(`بارگیری خبرها از سرور ناموفق بود (HTTP ${response.status}).`);
    }
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
  newsBackend = "file";
  const response = await fetch("data/news.json");
  if (!response.ok) {
    throw new Error(`بارگیری خبرهای نمونه ناموفق بود (HTTP ${response.status}).`);
  }
  const news = await response.json();
  validateNews(news);
  return news;
}

export async function loadAdminNews() {
  const articles = [];
  let offset = 0;
  let total = 1;
  while (offset < total && offset < 500) {
    const response = await fetch(`/api/admin/articles?limit=100&offset=${offset}`, {
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    });
    if (!response.ok) {
      let message = `بارگیری خبرهای مدیریت ناموفق بود (HTTP ${response.status}).`;
      try {
        const body = await response.json();
        if (body?.message) message = body.message;
      } catch { /* پاسخ JSON نیست */ }
      throw new Error(message);
    }
    const body = await response.json();
    articles.push(...body.articles);
    total = Number.isInteger(body.total) ? body.total : articles.length;
    if (!body.articles.length) break;
    offset += body.articles.length;
  }
  newsBackend = "sqlite";
  return validateNews(articles);
}

export function isValidImageSource(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const source = value.trim();
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(source)) {
    return source.length <= 1_400_000;
  }
  try {
    const imageUrl = new URL(source, "https://ai-radar.invalid/");
    if (imageUrl.protocol !== "https:" && imageUrl.protocol !== "http:") return false;
    if (imageUrl.origin === "https://ai-radar.invalid") {
      return source.startsWith("assets/images/")
        && imageUrl.pathname.startsWith("/assets/images/")
        && imageUrl.pathname !== "/assets/images/";
    }
    return true;
  } catch {
    return false;
  }
}

export function validateNews(news) {
  if (!Array.isArray(news)) throw new Error("ساختار فهرست خبرها معتبر نیست.");
  const ids = new Set();
  for (const article of news) {
    const required = ["id", "title", "summary", "content", "image", "category", "date", "source", "sourceUrl"];
    if (!article || required.some((key) => typeof article[key] !== "string" || !article[key].trim())) {
      throw new Error("یکی از خبرها فیلدهای ضروری یا مقدار معتبر ندارد.");
    }
    if (ids.has(article.id)) throw new Error(`شناسه خبر تکراری است: ${article.id}`);
    ids.add(article.id);
    for (const flag of ["featured", "isSample"]) {
      if (article[flag] !== undefined && typeof article[flag] !== "boolean") {
        throw new Error(`مقدار ${flag} در خبر ${article.id} باید درست/نادرست باشد.`);
      }
    }
    if (article.views !== undefined && (!Number.isInteger(article.views) || article.views < 0)) {
      throw new Error(`شمار بازدید خبر ${article.id} باید عدد صحیح نامنفی باشد.`);
    }
    if (!getCategories().some((category) => category.id === article.category)) {
      throw new Error(`دسته‌بندی خبر ${article.id} معتبر نیست.`);
    }
    const statuses = ["draft", "published", "fetched", "pending_processing", "processing", "pending_review", "approved", "rejected", "failed"];
    if (article.status !== undefined && !statuses.includes(article.status)) {
      throw new Error(`وضعیت خبر ${article.id} معتبر نیست.`);
    }
    if (article.region !== undefined && !["iran", "international"].includes(article.region)) {
      throw new Error(`منطقهٔ خبر ${article.id} معتبر نیست.`);
    }
    if (article.aiGenerated !== undefined && typeof article.aiGenerated !== "boolean") {
      throw new Error(`نشانهٔ تولید هوش مصنوعی در خبر ${article.id} معتبر نیست.`);
    }
    if (article.translated !== undefined && typeof article.translated !== "boolean") {
      throw new Error(`نشانهٔ ترجمه در خبر ${article.id} معتبر نیست.`);
    }
    if (article.author !== undefined && typeof article.author !== "string") {
      throw new Error(`نویسندهٔ خبر ${article.id} معتبر نیست.`);
    }
    const parsedDate = new Date(`${article.date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(article.date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== article.date) {
      throw new Error(`تاریخ خبر ${article.id} معتبر نیست.`);
    }
    let sourceUrl;
    try {
      sourceUrl = new URL(article.sourceUrl);
    } catch {
      throw new Error(`پیوند منبع خبر ${article.id} معتبر نیست.`);
    }
    if (sourceUrl.protocol !== "https:" && sourceUrl.protocol !== "http:") {
      throw new Error(`پیوند منبع خبر ${article.id} باید از نوع http یا https باشد.`);
    }
    if (!isValidImageSource(article.image)) {
      throw new Error(`نشانی تصویر خبر ${article.id} معتبر نیست.`);
    }
  }
  return news;
}

const DIGITS = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };

// یکسان‌سازی متن فارسی برای جست‌وجو: ی/ک عربی، نیم‌فاصله، ارقام، اعراب و کشیده.
export function normalizeText(value) {
  return String(value ?? "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ۀة]/g, "ه")
    .replace(/[٠-٩۰-۹]/g, (digit) => DIGITS[digit])
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[\u200c\u200f\u200e\u00a0]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("fa");
}

export function searchNews(news, query) {
  const normalized = normalizeText(query);
  if (!normalized) return [...news];
  return news.filter((article) =>
    [article.title, article.summary, article.content, ...(Array.isArray(article.keywords) ? article.keywords : [])]
      .some((value) => normalizeText(value).includes(normalized))
  );
}

export function formatNumber(value) {
  return new Intl.NumberFormat("fa-IR").format(value);
}

export function filterNews(news, category) {
  return category === "all" ? [...news] : news.filter((article) => article.category === category);
}

export function sortNewsByDate(news, order = "newest") {
  const direction = order === "oldest" ? 1 : -1;
  return [...news].sort((a, b) => direction * (Date.parse(a.date) - Date.parse(b.date)));
}

export function paginateNews(news, page, pageSize) {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.ceil(news.length / safePageSize);
  const currentPage = Math.min(Math.max(1, Math.floor(page)), Math.max(1, totalPages));
  const start = (currentPage - 1) * safePageSize;
  return { items: news.slice(start, start + safePageSize), currentPage, totalPages };
}

export function categoryName(categoryId) {
  return getCategories().find((category) => category.id === categoryId)?.name ?? "بدون دسته‌بندی";
}

const STORED_STATUSES = new Set(["draft", "published", "fetched", "pending_processing", "processing", "pending_review", "approved", "rejected", "failed"]);

export function getNewsStatus(article) {
  return STORED_STATUSES.has(article?.status) ? article.status : "published";
}

export function getPublicNews(news) {
  return news.filter((article) => getNewsStatus(article) === "published");
}

export function selectEditorPicks(news, limit = 4) {
  const size = Math.max(1, Math.floor(limit) || 4);
  return sortNewsByDate(getPublicNews(news), "newest").slice(0, size);
}

export function filterAdminNews(news, { query = "", category = "all", status = "all", order = "newest" } = {}) {
  const normalizedQuery = normalizeText(query);
  const filtered = news.filter((article) => {
    const matchesText = !normalizedQuery || [
      article.title, article.summary, article.content, article.author, article.source
    ].some((value) => normalizeText(value).includes(normalizedQuery));
    const matchesCategory = category === "all" || article.category === category;
    const matchesStatus = status === "all" || getNewsStatus(article) === status;
    return matchesText && matchesCategory && matchesStatus;
  });
  return sortNewsByDate(filtered, order);
}

export function formatDate(date) {
  return new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "long", day: "numeric" })
    .format(new Date(`${date}T00:00:00`));
}

function stable(value) {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item);
}

// تفاوت خبرهای فعلی با news.json: فقط همین تفاوت ذخیره می‌شود، نه کل فهرست؛
// پس خبرهای تازه یا اصلاح‌شدهٔ news.json به کاربران قبلی هم می‌رسند.
export function diffNews(baseNews, currentNews) {
  const baseById = new Map(baseNews.map((article) => [article.id, article]));
  const currentIds = new Set(currentNews.map((article) => article.id));
  return {
    added: currentNews.filter((article) => !baseById.has(article.id)),
    edited: currentNews.filter((article) => baseById.has(article.id) && stable(article) !== stable(baseById.get(article.id))),
    deleted: baseNews.filter((article) => !currentIds.has(article.id)).map((article) => article.id)
  };
}

export function applyNewsPatch(baseNews, patch) {
  if (!patch || typeof patch !== "object") return [...baseNews];
  const added = Array.isArray(patch.added) ? patch.added : [];
  const edited = new Map((Array.isArray(patch.edited) ? patch.edited : []).map((article) => [article.id, article]));
  const deleted = new Set(Array.isArray(patch.deleted) ? patch.deleted : []);
  const baseIds = new Set(baseNews.map((article) => article.id));
  return [
    ...added.filter((article) => !baseIds.has(article.id)),
    ...baseNews.filter((article) => !deleted.has(article.id)).map((article) => edited.get(article.id) ?? article)
  ];
}

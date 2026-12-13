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

export async function loadNews() {
  const response = await fetch("data/news.json");
  if (!response.ok) {
    throw new Error(`بارگیری خبرهای نمونه ناموفق بود (HTTP ${response.status}).`);
  }
  const news = await response.json();
  validateNews(news);
  return news;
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
    if (!CATEGORIES.some((category) => category.id === article.category)) {
      throw new Error(`دسته‌بندی خبر ${article.id} معتبر نیست.`);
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
    try {
      const imageUrl = new URL(article.image, "https://ai-radar.invalid/");
      if (imageUrl.protocol !== "https:" && imageUrl.protocol !== "http:") {
        throw new Error("پروتکل تصویر نامعتبر است.");
      }
    } catch {
      throw new Error(`نشانی تصویر خبر ${article.id} معتبر نیست.`);
    }
  }
  return news;
}

export function searchNews(news, query) {
  const normalized = query.trim().toLocaleLowerCase("fa");
  if (!normalized) return [...news];
  return news.filter((article) =>
    [article.title, article.summary, article.content]
      .some((value) => value.toLocaleLowerCase("fa").includes(normalized))
  );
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
  return CATEGORIES.find((category) => category.id === categoryId)?.name ?? "بدون دسته‌بندی";
}

export function formatDate(date) {
  return new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "long", day: "numeric" })
    .format(new Date(`${date}T00:00:00`));
}

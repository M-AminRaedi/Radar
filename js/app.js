import {
  applyNewsPatch, categoryName, diffNews, formatDate, formatNumber, getCategories,
  getNewsBackend, getPublicNews, loadAdminNews, loadNews, validateNews
} from "./news.js";
import { getNewsPage } from "./search.js";
import { removeFavorite, toggleFavorite } from "./favorites.js";
import { setupAuthPage } from "./auth.js";
import { SESSION_KEY, USERS_KEY, authStore } from "./auth-store.js";
import { createUserDashboardModel } from "./dashboard.js";
import { requireStaff } from "./auth-guard.js";
import { PERMISSIONS } from "./permissions.js";
import { STAFF_ACCOUNTS_KEY } from "./staff-auth.js";
import { bootstrapServerStaff } from "./server-api.js";
import {
  CATEGORY_CONFIG_KEY, INTERESTS_KEY, READING_HISTORY_KEY, SITE_SETTINGS_KEY, userData
} from "./user-data.js";
import {
  FAVORITES_KEY, NEWS_PATCH_KEY, THEME_KEY, clearNewsOverride, getFavorites, getLegacyNews, getNewsPatch, getTheme, saveNewsPatch, saveTheme
} from "./storage.js";

const page = document.body.dataset.page;
const toastRegion = document.querySelector("#toast-region");
let news = [];
let baseNews = [];
let currentPage = 1;
let toastTimer;
let themeTransitionTimer;

function activeSiteSettings() {
  return globalThis.__AI_RADAR_SETTINGS || userData.getSiteSettings();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeNavigationIcon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.classList.add("nav-svg", `nav-svg-${name}`);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const shapes = {
    home: [
      ["path", { d: "M3.5 10.5 12 3l8.5 7.5V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1z", class: "nav-home-shape" }]
    ],
    search: [
      ["circle", { cx: "10.8", cy: "10.8", r: "6.8" }],
      ["path", { d: "m16 16 4.5 4.5" }]
    ],
    topics: [
      ["circle", { cx: "12", cy: "12", r: "8.5" }],
      ["path", { d: "M12 3.5v17M3.5 12h17" }],
      ["circle", { cx: "12", cy: "12", r: "2.5" }]
    ],
    favorites: [
      ["path", { d: "M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v15L12 16l-7.5 4v-15A1.5 1.5 0 0 1 6 3.5Z" }]
    ],
    account: [
      ["circle", { cx: "12", cy: "8", r: "3.5" }],
      ["path", { d: "M5 21c.3-4 2.8-6 7-6s6.7 2 7 6" }]
    ]
  };
  shapes[name].forEach(([tag, attributes]) => {
    const shape = document.createElementNS(namespace, tag);
    Object.entries(attributes).forEach(([key, value]) => shape.setAttribute(key, value));
    svg.append(shape);
  });
  return svg;
}

function safeUrl(value, fallback = "") {
  if (/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(value)
    && value.length <= 1_400_000) return value;
  try {
    const url = new URL(value, window.location.href);
    if (url.protocol === "https:" || url.protocol === "http:") return value;
  } catch {
    return fallback;
  }
  return fallback;
}

export function showToast(message, type = "success") {
  if (!toastRegion) return;
  toastRegion.replaceChildren();
  const toast = element("div", `toast toast-${type}`, message);
  toastRegion.append(toast);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.remove(), 3800);
}

function addSkipLink() {
  const main = document.querySelector("main");
  if (!main) return;
  main.id ||= "main-content";
  main.tabIndex = -1;
  const skip = element("a", "skip-link", "پرش به محتوای اصلی");
  skip.href = `#${main.id}`;
  document.body.prepend(skip);
}

function buildHeader() {
  addSkipLink();
  const header = document.querySelector("#site-header");
  if (!header) return;
  const shell = element("div", "header-inner wrap");
  const brand = element("a", "brand");
  brand.href = "index.html";
  brand.setAttribute("aria-label", "AI Radar، صفحه اصلی");
  const logo = element("span", "brand-mark", "AI");
  brand.append(logo);
  const brandName = element("span", "brand-name");
  const settings = activeSiteSettings();
  brandName.append(element("strong", "", settings.title), element("small", "", "رادار هوش مصنوعی"));
  brand.append(brandName);
  const nav = element("nav", "navTopBar");
  nav.id = "site-navigation";
  nav.setAttribute("aria-label", "منوی اصلی");
  const currentUser = authStore.getSessionUser();
  const links = page === "admin" ? [] : [
    { href: "index.html", label: "صفحه اصلی", mobileLabel: "خانه", icon: "home", active: page === "home" && !window.location.hash },
    { href: "news.html", label: "آخرین خبرها", mobileLabel: "خبرها", icon: "search", active: page === "news" },
    { href: "index.html#categories", label: "موضوعات روی رادار", mobileLabel: "موضوعات", icon: "topics", active: page === "home" && window.location.hash === "#categories" },
    { href: "favorites.html", label: "علاقه‌مندی‌ها", mobileLabel: "ذخیره‌ها", icon: "favorites", active: page === "favorites" }
  ];
  if (page !== "admin") {
    links.push({
      href: currentUser ? "account.html" : "login.html",
      label: currentUser ? "حساب کاربری" : "ورود کاربران",
      mobileLabel: currentUser ? "حساب" : "ورود",
      icon: "account",
      active: page === "login" || page === "register" || page === "account"
    });
  }
  for (const item of links) {
    const active = item.active === true;
    const link = element("a", active ? "nav-link active" : "nav-link");
    link.href = item.href;
    link.setAttribute("aria-label", item.label);
    const iconElement = element("span", "nav-icon");
    iconElement.setAttribute("aria-hidden", "true");
    iconElement.append(makeNavigationIcon(item.icon));
    link.append(iconElement, element("span", "nav-label", item.label), element("span", "nav-mobile-label", item.mobileLabel));
    if (active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  const theme = element("button", "theme-toggle");
  theme.type = "button";
  theme.setAttribute("role", "switch");
  theme.setAttribute("aria-label", "تم تاریک");
  const themeTrack = element("span", "theme-track");
  themeTrack.setAttribute("aria-hidden", "true");
  const themeThumb = element("span", "theme-thumb");
  const themeIcon = element("img", "theme-thumb-icon");
  themeIcon.src = "assets/icons/sun.svg";
  themeIcon.alt = "";
  themeThumb.append(themeIcon);
  themeTrack.append(themeThumb);
  theme.append(element("span", "theme-label"), themeTrack);
  theme.addEventListener("click", () => {
    try {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      saveTheme(next);
      document.documentElement.classList.add("theme-transitioning");
      applyTheme(next);
      window.clearTimeout(themeTransitionTimer);
      themeTransitionTimer = window.setTimeout(
        () => document.documentElement.classList.remove("theme-transitioning"),
        320
      );
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  if (page === "admin") shell.append(brand, theme);
  else shell.append(brand, nav, theme);
  header.append(shell);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = document.querySelector(".theme-toggle");
  if (button) {
    const isDark = theme === "dark";
    button.querySelector(".theme-label").textContent = isDark ? "تاریک" : "روشن";
    button.querySelector(".theme-thumb-icon").src = isDark ? "assets/icons/moon.svg" : "assets/icons/sun.svg";
    button.setAttribute("aria-checked", String(isDark));
    button.title = `تغییر به تم ${isDark ? "روشن" : "تاریک"}`;
  }
}

export function applySiteSettings() {
  const settings = activeSiteSettings();
  document.querySelectorAll(".brand-name strong").forEach((name) => {
    name.textContent = settings.title;
  });
  document.querySelector('meta[name="description"]')?.setAttribute("content", settings.description);
  if (page === "home") document.title = `${settings.title} | رادار هوش مصنوعی`;
  else document.title = document.title.replace(/ \| AI Radar$/, ` | ${settings.title}`);
}

function buildFooter() {
  const footer = document.querySelector("#site-footer");
  if (!footer || page === "admin") return;
  const inner = element("div", "footer-inner wrap");
  const logo = element("a", "brand footer-brand");
  logo.href = "index.html";
  const logoMark = element("span", "brand-mark", "AI");
  logoMark.setAttribute("aria-hidden", "true");
  const brandName = element("span", "brand-name");
  const settings = activeSiteSettings();
  brandName.append(element("strong", "", settings.title), element("small", "", "رادار هوش مصنوعی"));
  logo.append(logoMark, brandName);
  const categories = element("nav", "footer-categories");
  categories.setAttribute("aria-label", "دسته‌بندی خبرها");
  getCategories().forEach((category) => {
    const link = element("a", "", category.name);
    link.href = `news.html?category=${encodeURIComponent(category.id)}`;
    categories.append(link);
  });
  const copyright = element(
    "p",
    "footer-copyright",
    `© ${new Date().getFullYear()} AI Radar · همهٔ حقوق محفوظ است`
  );
  inner.append(logo, categories, copyright);
  footer.append(inner);
}

function makeImage(article, className = "news-image") {
  const image = element("img", className);
  image.src = safeUrl(article.image, "assets/images/cover.svg");
  image.alt = "";
  image.width = 1200;
  image.height = 800;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => {
    image.src = "assets/images/cover.svg";
  }, { once: true });
  return image;
}

function makeFavoriteButton(article, favorites = []) {
  const saved = favorites.includes(article.id);
  const button = element("button", saved ? "favorite-button is-saved" : "favorite-button", saved ? "ذخیره‌شده" : "ذخیره");
  button.type = "button";
  button.setAttribute("aria-label", saved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها");
  button.setAttribute("aria-pressed", String(saved));
  button.addEventListener("click", () => {
    try {
      const isSaved = toggleFavorite(article.id);
      button.textContent = isSaved ? "ذخیره‌شده" : "ذخیره";
      button.classList.toggle("is-saved", isSaved);
      button.setAttribute("aria-label", isSaved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها");
      button.setAttribute("aria-pressed", String(isSaved));
      showToast(isSaved ? "خبر به علاقه‌مندی‌ها اضافه شد." : "خبر از علاقه‌مندی‌ها حذف شد.");
      if (page === "favorites" && !isSaved) renderFavorites();
          } catch (error) {
      showToast(error.message, "error");
    }
  });
  return button;
}

function makeArticleLink(article, className = "news-title") {
  const link = element("a", className, article.title);
  link.href = `article.html?id=${encodeURIComponent(article.id)}`;
  return link;
}

function getReadingMinutes(article) {
  const wordCount = article.content.trim().split(/\s+/u).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

function makeNewsStats(article, className = "news-stats") {
  const stats = element("div", className);
  const viewCount = Number.isFinite(article.views) ? article.views : 0;
  const entries = [
    ["◉", `${formatNumber(viewCount)} بازدید`],
    ["◷", `${formatNumber(getReadingMinutes(article))} دقیقه مطالعه`]
  ];
  entries.forEach(([icon, label]) => {
    const item = element("span", "news-stat");
    const iconElement = element("span", "news-stat-icon", icon);
    iconElement.setAttribute("aria-hidden", "true");
    item.append(iconElement, element("span", "", label));
    stats.append(item);
  });
  return stats;
}

function makeNewsCard(article, options = {}) {
  const card = element("article", options.compact ? "news-card news-card-compact" : "news-card");
  const imageWrap = element("div", "news-card-image");
  const imageLink = element("a");
  imageLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
  imageLink.setAttribute("aria-label", `خواندن خبر: ${article.title}`);
  imageLink.append(makeImage(article));
  imageWrap.append(imageLink);
  const body = element("div", "news-card-body");
  const meta = element("div", "news-meta");
  const metaTags = element("div", "news-meta-tags");
  const categoryBadge = element("span", "category-tag", categoryName(article.category));
  categoryBadge.dataset.category = article.category;
  metaTags.append(categoryBadge);
  if (article.featured) metaTags.append(element("span", "featured-tag", "ویژه"));
  if (article.isSample) metaTags.append(element("span", "featured-tag", "نمونه"));
  if (article.region === "iran") metaTags.append(element("span", "category-tag", "ایران"));
  if (article.region === "international") metaTags.append(element("span", "category-tag", "بین‌المللی"));
  meta.append(metaTags, element("time", "", formatDate(article.date)));
  const title = makeArticleLink(article);
  const titleRow = element("div", "news-title-row");
  titleRow.append(title);
  const summary = element("p", "news-summary", article.summary);
  const footer = element("div", "news-card-footer");
  const readLink = element("a", "read-link");
  readLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
  const readLabel = element("span", "", "ادامه خبر");
  const readArrow = element("span", "link-arrow", "←");
  readArrow.setAttribute("aria-hidden", "true");
  readLink.append(readLabel, readArrow);
  footer.append(readLink);
  body.append(meta, makeNewsStats(article), titleRow, summary, footer);
  card.append(imageWrap, body);
  return card;
}

export function renderNewsCardPreview(article, container) {
  const card = makeNewsCard(article);
  card.inert = true;
  container.replaceChildren(card);
}

function renderFeatured() {
  const container = document.querySelector("#featured-news");
  if (!container) return;
  const featured = getPublicNews(news).filter((article) => article.featured).slice(0, 4);
  container.replaceChildren();
  if (!featured.length) {
    container.append(emptyState("هنوز خبری به‌عنوان ویژه انتخاب نشده است.", "خبرهای ویژه از پنل مدیریت انتخاب می‌شوند."));
    return;
  }
  featured.forEach((article, index) => {
    const card = makeNewsCard(article, { compact: index > 0 });
    if (index === 0) card.classList.add("featured-main");
    container.append(card);
  });
}

function renderCategories() {
  const categoryFilter = document.querySelector("#category-filter");
  if (categoryFilter && categoryFilter.options.length <= 1) {
    getCategories().forEach((category) => {
      const option = element("option", "", category.name);
      option.value = category.id;
      categoryFilter.append(option);
    });
  }
  const categoryList = document.querySelector("#category-list");
  if (!categoryList) return;
  categoryList.replaceChildren();
  getCategories().forEach((category) => {
    const button = element("button", "category-tile");
    button.type = "button";
    button.dataset.category = category.id;
    button.setAttribute("aria-pressed", "false");
    const imageWrap = element("span", "category-image-wrap");
    const image = makeImage(category, "category-image");
    image.alt = "";
    imageWrap.append(image);
    button.append(imageWrap, element("span", "category-title", category.name));
    button.addEventListener("click", () => {
      const filter = document.querySelector("#category-filter");
      if (filter) {
        filter.value = category.id;
        currentPage = 1;
        syncCategoryTiles();
        renderLatest();
        document.querySelector("#latest")?.scrollIntoView({ behavior: "auto" });
      }
    });
    categoryList.append(button);
  });
  syncCategoryTiles();
}

function syncCategoryTiles() {
  const selectedCategory = document.querySelector("#category-filter")?.value;
  document.querySelectorAll(".category-tile").forEach((button) => {
    const isSelected = button.dataset.category === selectedCategory;
    button.classList.toggle("is-active", isSelected);
    button.setAttribute("aria-pressed", String(isSelected));
  });
}

function renderPagination(container, current, total, onChange) {
  container.replaceChildren();
  if (total <= 1) return;
  const previous = element("button", "page-button", "→ قبلی");
  previous.type = "button";
  previous.disabled = current <= 1;
  previous.addEventListener("click", () => onChange(current - 1));
  const label = element("span", "page-status", `صفحه ${formatNumber(current)} از ${formatNumber(total)}`);
  const next = element("button", "page-button", "بعدی ←");
  next.type = "button";
  next.disabled = current >= total;
  next.addEventListener("click", () => onChange(current + 1));
  container.append(previous, label, next);
}

function syncUrl({ query, category, region = "all", order, page: pageNumber }) {
  if (page !== "news") return;
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (category !== "all") params.set("category", category);
  if (region !== "all") params.set("region", region);
  if (order !== "newest") params.set("sort", order);
  if (pageNumber > 1) params.set("page", String(pageNumber));
  const search = params.toString();
  const target = `${window.location.pathname}${search ? `?${search}` : ""}`;
  if (target !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(null, "", target);
  }
}

function renderLatest({ focusList = false } = {}) {
  const container = document.querySelector("#latest-news");
  if (!container) return;
  const filters = {
    query: document.querySelector("#news-search")?.value ?? "",
    category: document.querySelector("#category-filter")?.value ?? "all",
    region: document.querySelector("#region-filter")?.value ?? "all",
    order: document.querySelector("#sort-order")?.value ?? "newest",
    page: currentPage
  };
  const result = getNewsPage(getPublicNews(news), filters);
  currentPage = result.currentPage;
  syncUrl({ ...filters, page: currentPage });
  const count = document.querySelector("#news-count");
  if (count) count.textContent = `${formatNumber(result.totalItems)} خبر`;
  container.replaceChildren();
  if (!result.items.length) {
    container.append(emptyState("خبری پیدا نشد.", "عبارت جست‌وجو یا دسته‌بندی را تغییر دهید."));
  } else {
    result.items.forEach((article) => container.append(makeNewsCard(article)));
  }
  const pagination = document.querySelector("#pagination");
  if (pagination) renderPagination(pagination, result.currentPage, result.totalPages, (nextPage) => {
    currentPage = nextPage;
    renderLatest({ focusList: true });
  });
  if (focusList) {
    container.focus({ preventScroll: true });
    container.scrollIntoView({ block: "start" });
  }
  renderPopular();
}

function renderPopular() {
  const container = document.querySelector("#popular-news");
  if (!container) return;
  container.replaceChildren();
  [...getPublicNews(news)].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 6).forEach((article, index) => {
    const item = element("article", "popular-item");
    const rank = element("span", "popular-rank", formatNumber(index + 1));
    const imageLink = element("a", "popular-thumb");
    imageLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
    imageLink.setAttribute("aria-label", `خواندن خبر پربازدید: ${article.title}`);
    imageLink.append(makeImage(article, "popular-image"));
    const content = element("div", "popular-content");
    content.append(makeArticleLink(article, "popular-title"));
    content.append(element("span", "popular-category", categoryName(article.category)));
    content.append(makeNewsStats(article, "popular-stats"));
    item.append(rank, imageLink, content);
    container.append(item);
  });
}

function emptyState(title, message, actionHref, actionLabel) {
  const state = element("div", "empty-state");
  state.append(element("span", "empty-icon", "✳"), element("h2", "", title), element("p", "", message));
  if (actionHref && actionLabel) {
    const link = element("a", "button button-primary", actionLabel);
    link.href = actionHref;
    state.append(link);
  }
  return state;
}

function renderArticle() {
  const container = document.querySelector("#article-content");
  if (!container) return;
  container.replaceChildren();
  const id = new URLSearchParams(window.location.search).get("id");
  const article = getPublicNews(news).find((item) => item.id === id);
  if (!article) {
    document.title = `خبر پیدا نشد | ${activeSiteSettings().title}`;
    container.append(emptyState("این خبر در دسترس نیست.", "ممکن است حذف شده باشد یا پیوند آن معتبر نباشد.", "news.html", "بازگشت به خبرها"));
    return;
  }
  if (authStore.getSessionUser()) {
    try {
      userData.recordArticleView(article);
    } catch (error) {
      showToast(error.message, "error");
    }
  }
  document.title = `${article.title} | ${activeSiteSettings().title}`;
  document.querySelector('meta[name="description"]')?.setAttribute("content", article.summary);
  const favorites = getFavorites();
  const title = element("h1", "article-title", article.title);
  const meta = element("div", "article-meta");
  const categoryBadge = element("span", "category-tag", categoryName(article.category));
  categoryBadge.dataset.category = article.category;
  meta.append(categoryBadge);
  const date = element("time", "", formatDate(article.date));
  date.dateTime = article.date;
  meta.append(date, element("span", "", article.isSample ? "منبع نمایشی" : `منبع: ${article.source}`));
  meta.append(makeNewsStats(article, "article-stats"));
  const image = makeImage(article, "article-image");
  image.alt = article.isSample ? `تصویر نمونه برای خبر: ${article.title}` : `تصویر خبر: ${article.title}`;
  const summary = element("p", "article-lead", article.summary);
  const actions = element("div", "article-actions");
  actions.append(makeFavoriteButton(article, favorites));
  const share = element("button", "button button-outline", "اشتراک‌گذاری");
  share.type = "button";
  share.addEventListener("click", async () => {
    const payload = { title: article.title, url: window.location.href };
    try {
      if (navigator.share) {
        await navigator.share(payload);
        return;
      }
      await navigator.clipboard.writeText(payload.url);
      showToast("پیوند خبر کپی شد.");
    } catch (error) {
      if (error?.name !== "AbortError") showToast("اشتراک‌گذاری در این مرورگر انجام نشد.", "error");
    }
  });
  actions.append(share);
  const backLink = element("a", "button button-outline", "بازگشت به خبرها");
  backLink.href = "news.html";
  actions.append(backLink);
  const source = safeUrl(article.sourceUrl);
  if (source) {
    const sourceLink = element("a", "button button-outline", "مشاهدهٔ پیوند منبع ↗");
    sourceLink.href = source;
    sourceLink.target = "_blank";
    sourceLink.rel = "noopener noreferrer";
    actions.append(sourceLink);
  }
  const content = element("div", "article-copy");
  article.content.split(/\n{2,}/).filter(Boolean).forEach((paragraph) => content.append(element("p", "", paragraph)));
  const noteText = article.isSample
    ? "توجه: این مطلب نمونه است و گزارش تأییدشده محسوب نمی‌شود."
    : article.aiGenerated
      ? "عنوان و خلاصه با کمک هوش مصنوعی و فقط از متن منبع تهیه شده‌اند. این صفحه بازنشر کامل مقاله نیست؛ متن اصلی در پیوند منبع است."
      : "این صفحه خلاصه و انتساب منبع را نشان می‌دهد، نه متن کامل مقاله. برای زمینهٔ اصلی پیوند منبع را ببینید.";
  const note = element("aside", "sample-notice", noteText);
  container.append(meta, title, image, summary, actions, content, note);
  if (getNewsBackend() === "sqlite") {
    fetch(`/api/public/articles/${encodeURIComponent(article.id)}/view`, { method: "POST", credentials: "same-origin" }).catch(() => {});
  }
  renderRelated(article);
}

function renderRelated(article) {
  const container = document.querySelector("#related-news");
  if (!container) return;
  container.replaceChildren();
  const sameCategory = getPublicNews(news).filter((item) => item.id !== article.id && item.category === article.category);
  const related = (article.region
    ? [...sameCategory.filter((item) => item.region === article.region), ...sameCategory.filter((item) => item.region !== article.region)]
    : sameCategory).slice(0, 3);
  if (!related.length) {
    container.append(emptyState("خبر مرتبط دیگری نداریم.", "دسته‌بندی‌های دیگر را در فهرست خبرها ببینید.", "news.html", "رفتن به خبرها"));
    return;
  }
  related.forEach((item) => container.append(makeNewsCard(item, { compact: true })));
}

function renderFavorites() {
  const container = document.querySelector("#favorites-list");
  if (!container) return;
  try {
    const ids = getFavorites();
    const publicNews = getPublicNews(news);
    const saved = ids.map((id) => publicNews.find((article) => article.id === id)).filter(Boolean);
    container.replaceChildren();
    if (!saved.length) {
      container.append(emptyState("فهرست شما هنوز خالی است.", "برای پیدا کردن خبرها، فهرست کامل را ببینید.", "news.html", "دیدن آخرین خبرها"));
      return;
    }
    saved.forEach((article) => {
      const card = makeNewsCard(article);
      const button = element("button", "button button-quiet remove-favorite", "حذف از ذخیره‌شده‌ها");
      button.type = "button";
      button.addEventListener("click", () => {
        try {
          removeFavorite(article.id);
          showToast("خبر از علاقه‌مندی‌ها حذف شد.");
          renderFavorites();
        } catch (error) {
          showToast(error.message, "error");
        }
      });
      card.querySelector(".news-card-footer")?.append(button);
      container.append(card);
    });
  } catch (error) {
    container.replaceChildren(emptyState("بارگیری علاقه‌مندی‌ها ناموفق بود.", error.message, "index.html", "بازگشت به خانه"));
  }
}

function setupNewsFilters() {
  document.querySelector("#news-filters")?.addEventListener("submit", (event) => event.preventDefault());
  document.querySelector("#news-search")?.addEventListener("input", () => {
    currentPage = 1;
    renderLatest();
  });
  document.querySelector("#category-filter")?.addEventListener("change", () => {
    currentPage = 1;
    syncCategoryTiles();
    renderLatest();
  });
  document.querySelector("#sort-order")?.addEventListener("change", () => {
    currentPage = 1;
    renderLatest();
  });
  document.querySelector("#region-filter")?.addEventListener("change", () => {
    currentPage = 1;
    renderLatest();
  });
}

function setupHome() {
  renderCategories();
  renderFeatured();
  renderLatest();
  setupNewsFilters();
  document.querySelector("#newsletter-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    showToast("این فرم نمایشی است؛ ایمیلی ارسال یا ذخیره نشد.");
    event.currentTarget.reset();
  });
}

function setupNewsPage() {
  renderCategories();
  const params = new URLSearchParams(window.location.search);
  const category = params.get("category");
  if (getCategories().some((item) => item.id === category)) {
    document.querySelector("#category-filter").value = category;
  }
  document.querySelector("#news-search").value = params.get("q") ?? "";
  document.querySelector("#sort-order").value = params.get("sort") === "oldest" ? "oldest" : "newest";
  const region = params.get("region");
  const regionFilter = document.querySelector("#region-filter");
  if (regionFilter && (region === "iran" || region === "international")) regionFilter.value = region;
  const requestedPage = Number(params.get("page"));
  currentPage = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  setupNewsFilters();
  renderLatest();
}

// خبرهای نمایش‌داده‌شده = news.json + تفاوت‌های محلی (با مهاجرت قالب قدیمی و بازگشت امن در صورت خرابی).
function computeLocalNews() {
  if (getNewsBackend() === "sqlite") return baseNews;
  try {
    let patch = getNewsPatch();
    if (patch === null) {
      const legacy = getLegacyNews();
      if (legacy !== null) {
        // در قالب قدیمی نمی‌توان «حذف‌شده» را از «خبر تازهٔ news.json» تشخیص داد؛
        // برای جلوگیری از گم‌شدن خبر تازه، حذف‌های قدیمی نادیده گرفته می‌شوند.
        patch = { ...diffNews(baseNews, validateNews(legacy)), deleted: [] };
        clearNewsOverride();
        saveNewsPatch(patch);
      }
    }
    return patch === null ? baseNews : validateNews(applyNewsPatch(baseNews, patch));
  } catch (error) {
    // داده محلی خراب است؛ به خبرهای نمونه برمی‌گردیم تا سایت و پنل از کار نیفتند.
    console.warn("داده محلی خبرها نامعتبر بود و کنار گذاشته شد.", error);
    try { clearNewsOverride(); } catch { /* ذخیره‌سازی در دسترس نیست */ }
    showToast("داده‌های محلی خبرها نامعتبر بود و به خبرهای نمونه بازگشتیم.", "error");
    return baseNews;
  }
}

function renderAccount() {
  const container = document.querySelector("#account-content");
  if (!container) return;
  const user = authStore.getSessionUser();
  container.replaceChildren();
  if (!user) {
    container.append(emptyState("وارد حساب خود نشده‌اید.", "برای دیدن پروفایل ابتدا وارد شوید.", "login.html?next=account.html", "ورود به حساب"));
    return;
  }

  let dashboard;
  let history;
  let interests;
  try {
    history = userData.getReadingHistory();
    interests = userData.getInterests();
    dashboard = createUserDashboardModel(getPublicNews(news), getFavorites(), history, interests);
  } catch (error) {
    container.append(emptyState("بارگیری داشبورد ناموفق بود.", error.message, "index.html", "بازگشت به خانه"));
    return;
  }

  const layout = element("div", "account-dashboard");
  const welcome = element("section", "account-welcome");
  welcome.append(
    element("span", "eyebrow", "فضای شخصی شما"),
    element("h2", "", `خوش آمدی، ${user.name}`),
    element("p", "", "خبرهای ذخیره‌شده، مطالعه‌ها و موضوع‌های موردعلاقه‌ات را مدیریت کن.")
  );
  const personalNav = element("nav", "account-nav");
  personalNav.setAttribute("aria-label", "بخش‌های داشبورد کاربر");
  [
    ["#user-overview", "نمای کلی"],
    ["favorites.html", "علاقه‌مندی‌ها"],
    ["#user-history", "تاریخچه مطالعه"],
    ["#user-interests", "موضوع‌های من"],
    ["#user-profile", "تنظیمات حساب"]
  ].forEach(([href, label]) => {
    const link = element("a", "account-nav-link", label);
    link.href = href;
    personalNav.append(link);
  });

  const stats = element("section", "account-dashboard-stats");
  stats.setAttribute("aria-label", "آمار حساب کاربری");
  [
    ["خبرهای منتشرشده", dashboard.newsCount],
    ["علاقه‌مندی‌ها", dashboard.savedCount],
    ["مطالعه‌های ثبت‌شده", dashboard.readCount]
  ].forEach(([label, value]) => {
    const card = element("article", "account-dashboard-stat");
    card.append(element("span", "", label), element("strong", "", formatNumber(value)));
    stats.append(card);
  });

  const recent = element("section", "account-recent-saved");
  recent.id = "user-overview";
  const recentHeading = element("div", "section-heading");
  const recentHeadingCopy = element("div");
  recentHeadingCopy.append(element("span", "eyebrow", "برای مطالعهٔ بعدی"), element("h2", "", "آخرین خبرهای ذخیره‌شده"));
  const allFavorites = element("a", "text-link", "مشاهدهٔ همه");
  allFavorites.href = "favorites.html";
  recentHeading.append(recentHeadingCopy, allFavorites);
  const savedList = element("div", "account-saved-list");
  if (!dashboard.latestSaved.length) {
    savedList.append(emptyState("هنوز خبری ذخیره نکرده‌ای.", "برای پیدا کردن خبرها، فهرست کامل را ببین.", "news.html", "مرور خبرها"));
  } else {
    dashboard.latestSaved.forEach((article) => savedList.append(makeNewsCard(article, { compact: true })));
  }
  recent.append(recentHeading, savedList);

  const historyPanel = element("section", "account-card account-history-card");
  historyPanel.id = "user-history";
  const historyHeading = element("div", "section-heading");
  historyHeading.append(element("h2", "", "تاریخچهٔ مطالعه"));
  const clearHistory = element("button", "button button-quiet", "پاک‌کردن تاریخچه");
  clearHistory.type = "button";
  historyHeading.append(clearHistory);
  const historyList = element("ol", "account-history-list");
  const publicArticles = getPublicNews(news);
  if (!dashboard.latestHistory.length) {
    const emptyItem = element("li", "account-history-empty");
    emptyItem.append(emptyState("تاریخچه‌ای نداریم.", "وقتی خبری را باز کنی، آخرین مطالعه‌ها اینجا ثبت می‌شوند.", "news.html", "رفتن به خبرها"));
    historyList.append(emptyItem);
  } else {
    dashboard.latestHistory.forEach((entry) => {
      const item = element("li", "account-history-item");
      const article = publicArticles.find((candidate) => candidate.id === entry.articleId);
      const title = article ? makeArticleLink(article, "account-history-title") : element("span", "account-history-title", entry.title);
      const metadata = element("span", "account-history-meta",
        `${categoryName(entry.category)} · ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.viewedAt))}`);
      item.append(title, metadata);
      historyList.append(item);
    });
  }
  clearHistory.addEventListener("click", () => {
    if (!window.confirm("تاریخچهٔ مطالعه پاک شود؟")) return;
    try {
      userData.clearReadingHistory();
      showToast("تاریخچه پاک شد.");
      renderAccount();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  historyPanel.append(historyHeading, historyList);

  const recommendations = element("section", "account-recommendations");
  recommendations.id = "user-recommendations";
  const recommendationHeading = element("div", "section-heading");
  const recommendationHeadingCopy = element("div");
  recommendationHeadingCopy.append(element("span", "eyebrow", "بر اساس موضوع‌های تو"), element("h2", "", "پیشنهاد خبر"));
  recommendationHeading.append(recommendationHeadingCopy);
  const recommendationList = element("div", "account-saved-list");
  if (!interests.length) {
    recommendationList.append(emptyState("موضوعی انتخاب نشده است.", "دسته‌های موردعلاقه‌ات را تعیین کن تا خبرهای مرتبط پیشنهاد شوند.", "#user-interests", "انتخاب موضوع‌ها"));
  } else if (!dashboard.recommendations.length) {
    recommendationList.append(emptyState("خبر تازه‌ای در موضوع‌های انتخابی نیست.", "بعداً دوباره به این بخش سر بزن."));
  } else {
    dashboard.recommendations.forEach((article) => recommendationList.append(makeNewsCard(article, { compact: true })));
  }
  recommendations.append(recommendationHeading, recommendationList);

  const settingsGrid = element("div", "account-settings-grid");
  const profile = element("section", "account-card account-profile-card");
  profile.id = "user-profile";
  profile.append(element("h2", "", "تنظیمات حساب"));
  const profileForm = element("form", "account-form");
  profileForm.id = "user-profile-form";
  const nameLabel = element("label", "", "نام نمایشی");
  const nameInput = element("input");
  nameInput.name = "name";
  nameInput.value = user.name;
  nameInput.minLength = 2;
  nameInput.maxLength = 60;
  nameInput.required = true;
  nameLabel.append(nameInput);
  const emailLabel = element("label", "", "ایمیل");
  const emailInput = element("input");
  emailInput.type = "email";
  emailInput.value = user.email;
  emailInput.readOnly = true;
  emailInput.dir = "ltr";
  emailLabel.append(emailInput);
  const saveProfile = element("button", "button button-primary", "ذخیرهٔ نام");
  saveProfile.type = "submit";
  profileForm.append(nameLabel, emailLabel, saveProfile);
  profileForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!profileForm.reportValidity()) return;
    try {
      authStore.updateProfile({ name: nameInput.value });
      showToast("نام نمایشی به‌روزرسانی شد.");
      renderAccount();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  const themeNote = element("p", "muted small", "برای تغییر تم روشن یا تاریک از کلید تم در سربرگ استفاده کن. تصویر پروفایل در نسخهٔ فعلی پشتیبانی نمی‌شود.");
  const passwordNote = element("p", "muted small", "تغییر گذرواژه غیرفعال است؛ این نسخه بک‌اند امن برای تغییر اعتبارنامه ندارد.");
  const logout = element("button", "button button-danger", "خروج از حساب");
  logout.type = "button";
  logout.addEventListener("click", () => {
    authStore.logout();
    window.location.replace("index.html");
  });
  profile.append(profileForm, themeNote, passwordNote, logout);

  const interestPanel = element("section", "account-card account-interests");
  interestPanel.id = "user-interests";
  interestPanel.append(element("h2", "", "دسته‌های موردعلاقه"));
  const interestForm = element("form", "account-form");
  const interestList = element("div", "interest-list");
  getCategories().forEach((category) => {
    const label = element("label", "interest-option");
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.name = "interest";
    checkbox.value = category.id;
    checkbox.checked = interests.includes(category.id);
    label.append(checkbox, element("span", "", category.name));
    interestList.append(label);
  });
  const saveInterests = element("button", "button button-primary", "ذخیرهٔ موضوع‌ها");
  saveInterests.type = "submit";
  interestForm.append(interestList, saveInterests);
  interestForm.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const selected = [...interestForm.querySelectorAll('input[name="interest"]:checked')].map((input) => input.value);
      userData.saveInterests(selected, getCategories().map((category) => category.id));
      showToast("موضوع‌های موردعلاقه ذخیره شدند.");
      renderAccount();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  interestPanel.append(interestForm);
  settingsGrid.append(profile, interestPanel);

  const quickLinks = element("section", "account-quick-links");
  quickLinks.setAttribute("aria-label", "دسترسی سریع");
  const favoritesLink = element("a", "button button-outline", "دیدن علاقه‌مندی‌ها");
  favoritesLink.href = "favorites.html";
  const newsLink = element("a", "button button-outline", "مرور آخرین خبرها");
  newsLink.href = "news.html";
  quickLinks.append(favoritesLink, newsLink);

  layout.append(welcome, personalNav, stats, recent, historyPanel, recommendations, settingsGrid, quickLinks);
  container.append(layout);
}

function renderAdminBlocked(message) {
  const main = document.querySelector("main");
  if (!main) return;
  main.replaceChildren(
    emptyState("تأیید دسترسی مدیر ناموفق بود.", message, "admin-login.html", "ورود مدیر")
  );
}

function rerenderForNews() {
  if (page === "home") {
    renderFeatured();
    renderLatest();
  }
  if (page === "news") renderLatest();
  if (page === "favorites") renderFavorites();
  if (page === "article") renderArticle();
}

let externalNewsListener = null;
export function onExternalNewsChange(listener) {
  externalNewsListener = listener;
}

// همگام‌سازی تب‌ها/صفحه‌ها: هر تغییر در LocalStorage از تب دیگر اینجا دریافت می‌شود.
function setupStorageSync() {
  window.addEventListener("storage", (event) => {
    const key = event.key;
    if (key === null || key === SESSION_KEY || key === USERS_KEY || key === STAFF_ACCOUNTS_KEY) {
      window.location.reload();
      return;
    }
    if (key === THEME_KEY) {
      try { applyTheme(getTheme()); } catch { /* نادیده */ }
    } else if (key.startsWith(FAVORITES_KEY)) {
      if (page === "favorites") renderFavorites();
      if (page === "article") renderArticle();
      if (page === "account") renderAccount();
    } else if (key.startsWith(READING_HISTORY_KEY) || key.startsWith(INTERESTS_KEY)) {
      if (page === "account") renderAccount();
    } else if (key === CATEGORY_CONFIG_KEY || key === SITE_SETTINGS_KEY) {
      window.location.reload();
    } else if (key === NEWS_PATCH_KEY && baseNews.length) {
      news = computeLocalNews();
      rerenderForNews();
      externalNewsListener?.();
    }
  });
}

async function loadServerSettings() {
  try {
    const response = await fetch("/api/public/settings", { headers: { Accept: "application/json" } });
    if (!response.ok) return;
    const body = await response.json();
    if (body?.backend === "sqlite" && body.settings?.title && body.settings?.description) {
      globalThis.__AI_RADAR_SETTINGS = body.settings;
    }
  } catch {
    /* اجرای ایستا بدون سرور */
  }
}

async function initialize() {
  await loadServerSettings();
  buildHeader();
  buildFooter();
  applySiteSettings();
  try {
    applyTheme(getTheme());
  } catch (error) {
    applyTheme("light");
    showToast(error.message, "error");
  }
  setupStorageSync();
  if (page === "login" || page === "register") {
    setupAuthPage();
    return;
  }
  let serverStaff = false;
  if (page === "admin") {
    try {
      serverStaff = await bootstrapServerStaff();
      if (!requireStaff(PERMISSIONS.DASHBOARD_ACCESS)) return;
    } catch (error) {
      renderAdminBlocked(error.message);
      return;
    }
  }
  try {
    if (serverStaff) {
      baseNews = await loadAdminNews();
      news = baseNews;
    } else {
      baseNews = await loadNews();
      news = computeLocalNews();
    }
    if (page === "home") setupHome();
    if (page === "news") setupNewsPage();
    if (page === "article") renderArticle();
    if (page === "favorites") renderFavorites();
    if (page === "account") renderAccount();
    if (page === "admin") await import("./admin.js");
  } catch (error) {
    showToast(error.message, "error");
    const target = document.querySelector("main");
    target?.append(emptyState("بارگیری خبرها ناموفق بود.", error.message, "index.html", "تلاش دوباره"));
  }
}

export function getCurrentNews() {
  return news;
}

export function adoptServerNews(updatedNews) {
  validateNews(updatedNews);
  baseNews = updatedNews;
  news = updatedNews;
  rerenderForNews();
}

export function replaceNews(updatedNews) {
  validateNews(updatedNews);
  saveNewsPatch(diffNews(baseNews, updatedNews));
  news = updatedNews;
  rerenderForNews();
}

export function restoreSampleNews() {
  clearNewsOverride();
}

initialize();

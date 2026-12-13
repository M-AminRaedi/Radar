import { CATEGORIES, categoryName, formatDate, loadNews, validateNews } from "./news.js";
import { getNewsPage } from "./search.js";
import { removeFavorite, toggleFavorite } from "./favorites.js";
import { setupAuthDialog } from "./auth.js";
import {
  clearNewsOverride, getFavorites, getNewsOverride, getTheme, saveNews, saveTheme
} from "./storage.js";

const page = document.body.dataset.page;
const toastRegion = document.querySelector("#toast-region");
let news = [];
let currentPage = 1;
let toastTimer;
let themeTransitionTimer;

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
      ["path", { d: "M20.8 8.8c0 5.1-8.8 11-8.8 11s-8.8-5.9-8.8-11a4.6 4.6 0 0 1 8.8-1.7 4.6 4.6 0 0 1 8.8 1.7Z" }]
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
  try {
    const url = new URL(value, window.location.href);
    if (url.protocol === "https:" || url.protocol === "http:") return value;
  } catch {
    return fallback;
  }
  return fallback;
}

function showToast(message, type = "success") {
  if (!toastRegion) return;
  toastRegion.replaceChildren();
  const toast = element("div", `toast toast-${type}`, message);
  toastRegion.append(toast);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.remove(), 3800);
}

function buildHeader() {
  const header = document.querySelector("#site-header");
  if (!header) return;
  const shell = element("div", "header-inner wrap");
  const brand = element("a", "brand");
  brand.href = "index.html";
  brand.setAttribute("aria-label", "AI Radar، صفحه اصلی");
  const logo = element("span", "brand-mark", "AI");
  brand.append(logo);
  const brandName = element("span", "brand-name");
  brandName.append(element("strong", "", "AI Radar"), element("small", "", "رادار هوش مصنوعی"));
  brand.append(brandName);
  const nav = element("nav", "navTopBar");
  nav.id = "site-navigation";
  nav.setAttribute("aria-label", "منوی اصلی");
  const auth = setupAuthDialog();
  const links = [
    { href: "index.html", label: "صفحه اصلی", mobileLabel: "خانه", icon: "home", active: page === "home" && !window.location.hash },
    { href: "index.html#latest", label: "آخرین خبرها", mobileLabel: "خبرها", icon: "search", active: page === "home" && window.location.hash === "#latest" },
    { href: "index.html#categories", label: "موضوعات روی رادار", mobileLabel: "موضوعات", icon: "topics", active: page === "home" && window.location.hash === "#categories" },
    { href: "favorites.html", label: "علاقه‌مندی‌ها", mobileLabel: "ذخیره‌ها", icon: "favorites", active: page === "favorites" },
    { label: "حساب کاربری", mobileLabel: "حساب", icon: "account", action: () => auth.open("login") }
  ];
  for (const item of links) {
    const active = item.active === true;
    const link = element(item.href ? "a" : "button", active ? "nav-link active" : "nav-link");
    if (item.href) link.href = item.href;
    else {
      link.type = "button";
      link.setAttribute("aria-haspopup", "dialog");
      link.addEventListener("click", item.action);
    }
    link.setAttribute("aria-label", item.label);
    const iconElement = element("span", "nav-icon");
    iconElement.setAttribute("aria-hidden", "true");
    iconElement.append(makeNavigationIcon(item.icon));
    link.append(iconElement, element("span", "nav-label", item.label), element("span", "nav-mobile-label", item.mobileLabel));
    if (active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openDialog = document.querySelector("dialog[open]");
    if (openDialog) {
      event.preventDefault();
      openDialog.close();
    }
  });
  const theme = element("button", "theme-toggle");
  theme.type = "button";
  theme.setAttribute("role", "switch");
  theme.setAttribute("aria-label", "تغییر تم رنگی");
  const themeTrack = element("span", "theme-track");
  themeTrack.setAttribute("aria-hidden", "true");
  const themeThumb = element("span", "theme-thumb");
  themeThumb.append(element("span", "theme-thumb-icon", "☀️"));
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
  shell.append(brand, nav, theme);
  header.append(shell);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const button = document.querySelector(".theme-toggle");
  if (button) {
    const isDark = theme === "dark";
    button.querySelector(".theme-label").textContent = isDark ? "تاریک" : "روشن";
    button.querySelector(".theme-thumb-icon").textContent = isDark ? "🌙" : "☀️";
    button.setAttribute("aria-checked", String(isDark));
    button.setAttribute("aria-label", `تغییر به تم ${isDark ? "روشن" : "تاریک"}`);
    button.title = `تغییر به تم ${isDark ? "روشن" : "تاریک"}`;
  }
}

function buildFooter() {
  const footer = document.querySelector("#site-footer");
  if (!footer) return;
  const inner = element("div", "footer-inner wrap");
  const about = element("div", "footer-about");
  const logo = element("a", "brand footer-brand", "AI Radar");
  logo.href = "index.html";
  about.append(logo, element("p", "", "نبض تازه‌ترین تحولات دنیای هوش مصنوعی."));
  const footerLinks = element("div", "footer-links");
  for (const [href, label] of [["index.html", "خانه"], ["favorites.html", "علاقه‌مندی‌ها"]]) {
    const link = element("a", "", label);
    link.href = href;
    footerLinks.append(link);
  }
  const note = element("p", "footer-note", "این پروژه آموزشی است؛ خبرها و منابع نمایش‌داده‌شده نمونه‌اند.");
  inner.append(about, footerLinks, note);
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
  const button = element("button", saved ? "favorite-button is-saved" : "favorite-button", saved ? "♥" : "♡");
  button.type = "button";
  button.setAttribute("aria-label", saved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها");
  button.setAttribute("aria-pressed", String(saved));
  button.addEventListener("click", () => {
    try {
      const isSaved = toggleFavorite(article.id);
      button.textContent = isSaved ? "♥" : "♡";
      button.classList.toggle("is-saved", isSaved);
      button.setAttribute("aria-label", isSaved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها");
      button.setAttribute("aria-pressed", String(isSaved));
      showToast(isSaved ? "خبر به علاقه‌مندی‌ها اضافه شد." : "خبر از علاقه‌مندی‌ها حذف شد.");
      if (page === "favorites" && !isSaved) renderFavorites();
      if (page === "admin") renderAdmin();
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
    ["◉", `${new Intl.NumberFormat("fa-IR").format(viewCount)} بازدید`],
    ["◷", `${new Intl.NumberFormat("fa-IR").format(getReadingMinutes(article))} دقیقه مطالعه`]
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
  const favorites = options.favorites ?? [];
  const card = element("article", options.compact ? "news-card news-card-compact" : "news-card");
  const imageWrap = element("div", "news-card-image");
  const imageLink = element("a");
  imageLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
  imageLink.setAttribute("aria-label", `خواندن خبر: ${article.title}`);
  imageLink.append(makeImage(article));
  imageWrap.append(imageLink);
  if (article.featured) imageWrap.append(element("span", "featured-tag", "ویژه"));
  if (options.showFavorite !== false) imageWrap.append(makeFavoriteButton(article, favorites));
  const body = element("div", "news-card-body");
  const meta = element("div", "news-meta");
  const categoryBadge = element("span", "category-tag", categoryName(article.category));
  categoryBadge.dataset.category = article.category;
  meta.append(categoryBadge, element("time", "", formatDate(article.date)));
  const title = makeArticleLink(article);
  const summary = element("p", "news-summary", article.summary);
  const footer = element("div", "news-card-footer");
  footer.append(element("span", "sample-label", "نمونه آموزشی"));
  const readLink = element("a", "read-link", "ادامه خبر ←");
  readLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
  footer.append(readLink);
  body.append(meta, makeNewsStats(article), title, summary, footer);
  card.append(imageWrap, body);
  return card;
}

function renderFeatured() {
  const container = document.querySelector("#featured-news");
  if (!container) return;
  const featured = news.filter((article) => article.featured).slice(0, 4);
  container.replaceChildren();
  if (!featured.length) {
    container.append(emptyState("هنوز خبری به‌عنوان ویژه انتخاب نشده است.", "خبرهای ویژه از پنل مدیریت انتخاب می‌شوند."));
    return;
  }
  const favorites = getFavorites();
  featured.forEach((article, index) => {
    const card = makeNewsCard(article, { compact: index > 0, favorites });
    if (index === 0) card.classList.add("featured-main");
    container.append(card);
  });
}

function renderCategories() {
  const categoryFilter = document.querySelector("#category-filter");
  if (categoryFilter && categoryFilter.options.length <= 1) {
    CATEGORIES.forEach((category) => {
      const option = element("option", "", category.name);
      option.value = category.id;
      categoryFilter.append(option);
    });
  }
  const categoryList = document.querySelector("#category-list");
  if (!categoryList) return;
  categoryList.replaceChildren();
  CATEGORIES.forEach((category) => {
    const button = element("button", "category-tile");
    button.type = "button";
    button.dataset.category = category.id;
    button.setAttribute("aria-pressed", "false");
    const categoryArticle = news.find((article) => article.category === category.id);
    const imageWrap = element("span", "category-image-wrap");
    const image = makeImage(categoryArticle ?? { image: "assets/images/cover.svg" }, "category-image");
    image.alt = "";
    imageWrap.append(image);
    const symbol = element("span", "category-symbol", category.symbol);
    symbol.setAttribute("aria-hidden", "true");
    const title = element("span", "category-title");
    const arrow = element("span", "category-arrow", "←");
    arrow.setAttribute("aria-hidden", "true");
    title.append(symbol, element("span", "category-name", category.name), arrow);
    button.append(imageWrap, title);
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
  const label = element("span", "page-status", `صفحه ${current} از ${total}`);
  const next = element("button", "page-button", "بعدی ←");
  next.type = "button";
  next.disabled = current >= total;
  next.addEventListener("click", () => onChange(current + 1));
  container.append(previous, label, next);
}

function renderLatest() {
  const container = document.querySelector("#latest-news");
  if (!container) return;
  const result = getNewsPage(news, {
    query: document.querySelector("#news-search")?.value ?? "",
    category: document.querySelector("#category-filter")?.value ?? "all",
    order: document.querySelector("#sort-order")?.value ?? "newest",
    page: currentPage
  });
  currentPage = result.currentPage;
  const count = document.querySelector("#news-count");
  if (count) count.textContent = `${result.totalItems} خبر`;
  container.replaceChildren();
  if (!result.items.length) {
    container.append(emptyState("خبری پیدا نشد.", "عبارت جست‌وجو یا دسته‌بندی را تغییر دهید."));
  } else {
    const favorites = getFavorites();
    result.items.forEach((article) => container.append(makeNewsCard(article, { favorites })));
  }
  const pagination = document.querySelector("#pagination");
  if (pagination) renderPagination(pagination, result.currentPage, result.totalPages, (nextPage) => {
    currentPage = nextPage;
    renderLatest();
  });
  renderPopular();
}

function renderPopular() {
  const container = document.querySelector("#popular-news");
  if (!container) return;
  container.replaceChildren();
  [...news].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 6).forEach((article, index) => {
    const item = element("article", "popular-item");
    const rank = element("span", "popular-rank", new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2 }).format(index + 1));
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
  const id = new URLSearchParams(window.location.search).get("id");
  const article = news.find((item) => item.id === id);
  if (!article) {
    container.append(emptyState("این خبر در دسترس نیست.", "ممکن است حذف شده باشد یا پیوند آن معتبر نباشد.", "index.html", "بازگشت به خبرها"));
    return;
  }
  const favorites = getFavorites();
  const title = element("h1", "article-title", article.title);
  const meta = element("div", "article-meta");
  const categoryBadge = element("span", "category-tag", categoryName(article.category));
  categoryBadge.dataset.category = article.category;
  meta.append(categoryBadge);
  const date = element("time", "", formatDate(article.date));
  date.dateTime = article.date;
  meta.append(date, element("span", "", `منبع: ${article.source}`), element("span", "sample-label", "نمونه آموزشی"));
  meta.append(makeNewsStats(article, "article-stats"));
  const image = makeImage(article, "article-image");
  image.alt = `تصویر نمونه برای خبر: ${article.title}`;
  const summary = element("p", "article-lead", article.summary);
  const actions = element("div", "article-actions");
  actions.append(makeFavoriteButton(article, favorites));
  const backLink = element("a", "button button-outline", "بازگشت به خبرها");
  backLink.href = "index.html#latest";
  actions.append(backLink);
  const source = safeUrl(article.sourceUrl);
  if (source) {
    const sourceLink = element("a", "button button-outline", "پیوند منبع نمونه ↗");
    sourceLink.href = source;
    sourceLink.target = "_blank";
    sourceLink.rel = "noopener noreferrer";
    actions.append(sourceLink);
  }
  const content = element("div", "article-copy");
  article.content.split(/\n{2,}/).filter(Boolean).forEach((paragraph) => content.append(element("p", "", paragraph)));
  const note = element("aside", "sample-notice", "توجه: این مطلب و پیوند منبع، داده نمونه آموزشی هستند و نباید به‌عنوان گزارش واقعی یا تأییدشده نقل شوند.");
  container.append(meta, title, image, summary, actions, content, note);
  renderRelated(article);
}

function renderRelated(article) {
  const container = document.querySelector("#related-news");
  if (!container) return;
  const related = news.filter((item) => item.id !== article.id && item.category === article.category).slice(0, 3);
  if (!related.length) {
    container.append(emptyState("خبر مرتبط دیگری نداریم.", "دسته‌بندی‌های دیگر را در صفحه اصلی ببینید.", "index.html#latest", "رفتن به خبرها"));
    return;
  }
  const favorites = getFavorites();
  related.forEach((item) => container.append(makeNewsCard(item, { favorites, compact: true })));
}

function renderFavorites() {
  const container = document.querySelector("#favorites-list");
  if (!container) return;
  try {
    const ids = getFavorites();
    const saved = ids.map((id) => news.find((article) => article.id === id)).filter(Boolean);
    container.replaceChildren();
    if (!saved.length) {
      container.append(emptyState("فهرست شما هنوز خالی است.", "با انتخاب نشان قلب روی هر خبر، آن را اینجا نگه دارید.", "index.html#latest", "دیدن آخرین خبرها"));
      return;
    }
    saved.forEach((article) => {
      const card = makeNewsCard(article, { favorites: ids });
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

function setupHome() {
  renderCategories();
  renderFeatured();
  renderLatest();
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
  document.querySelector("#newsletter-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    showToast("این فرم نمایشی است؛ ایمیلی ارسال یا ذخیره نشد.");
    event.currentTarget.reset();
  });
}

async function initialize() {
  buildHeader();
  buildFooter();
  try {
    applyTheme(getTheme());
  } catch (error) {
    applyTheme("light");
    showToast(error.message, "error");
  }
  try {
    const baseNews = await loadNews();
    const override = getNewsOverride();
    news = override === null ? baseNews : validateNews(override);
    if (page === "home") setupHome();
    if (page === "article") renderArticle();
    if (page === "favorites") renderFavorites();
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

export function replaceNews(updatedNews) {
  validateNews(updatedNews);
  saveNews(updatedNews);
  news = updatedNews;
  if (page === "home") {
    renderFeatured();
    renderLatest();
  }
  if (page === "favorites") renderFavorites();
  if (page === "article") renderArticle();
}

export function restoreSampleNews() {
  clearNewsOverride();
}

initialize();

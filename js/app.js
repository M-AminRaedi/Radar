import {
  applyNewsPatch, categoryName, diffNews, formatDate, formatNumber, getCategories,
  getNewsBackend, getPublicNews, loadAdminNews, loadNews, selectEditorPicks, validateNews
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
import { mergeSiteSettings } from "./site-settings.js";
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
const HOME_LATEST_LIMIT = 8;

function activeSiteSettings() {
  return mergeSiteSettings(globalThis.__AI_RADAR_SETTINGS || userData.getSiteSettings());
}

function element(tag, markers = "", text) {
  const node = document.createElement(tag);
  if (markers) {
    node.className = markers;
    node.dataset.ui = markers;
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

function setState(node, name, enabled) {
  node.classList.toggle(name, Boolean(enabled));
}

function articleHref(article) {
  return `article.html?id=${encodeURIComponent(article.id)}`;
}

function readSavedIds() {
  try {
    return getFavorites();
  } catch {
    return [];
  }
}

function makeNavigationIcon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", "nav-svg");
  svg.dataset.ui = "nav-svg";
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

function makeActionIcon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const shapes = {
    save: [["path", { d: "M6 3.75h12a1.5 1.5 0 0 1 1.5 1.5v15L12 16l-7.5 4v-15A1.5 1.5 0 0 1 6 3.75Z" }]],
    share: [["circle", { cx: "18", cy: "5", r: "2.5" }], ["circle", { cx: "6", cy: "12", r: "2.5" }], ["circle", { cx: "18", cy: "19", r: "2.5" }], ["path", { d: "m8.2 10.8 7.6-4.5m-7.6 6.9 7.6 4.5" }]],
    back: [["path", { d: "M5 12h14m-7-7 7 7-7 7" }]],
    link: [["path", { d: "M10 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.6 1.6" }], ["path", { d: "M14 10.5a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 19.2l1.6-1.6" }]],
    source: [["path", { d: "M14 4h6v6m-9 5 9-9" }], ["path", { d: "M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" }]],
    search: [["circle", { cx: "11", cy: "11", r: "6.5" }], ["path", { d: "m16 16 4.5 4.5" }]],
    close: [["path", { d: "M6 6l12 12M18 6 6 18" }]],
    trash: [["path", { d: "M5 7h14M10 7V5h4v2M8 7v12h8V7" }]],
    alert: [["path", { d: "M12 3 22 21H2z" }], ["path", { d: "M12 10v5M12 18h.01" }]],
    related: [["rect", { x: "4", y: "4", width: "16", height: "16", rx: "2" }], ["path", { d: "M8 8h8M8 12h8M8 16h5" }]],
    calendar: [["rect", { x: "4", y: "5", width: "16", height: "15", rx: "2.5" }], ["path", { d: "M4 10h16M8 3v4M16 3v4" }]],
    eye: [["path", { d: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" }], ["circle", { cx: "12", cy: "12", r: "3" }]],
    clock: [["circle", { cx: "12", cy: "12", r: "9" }], ["path", { d: "M12 7v5l3 2" }]],
    check: [["path", { d: "m5 12.5 4.5 4.5L19 7.5" }]],
    info: [["circle", { cx: "12", cy: "12", r: "9" }], ["path", { d: "M12 11v5M12 8v.01" }]],
    telegram: [["path", { d: "M21.5 3.5 2.8 10.7l5.4 2 2 6.3 3-4 4.6 3.4z" }], ["path", { d: "M8.2 12.7 21.5 3.5" }]],
    whatsapp: [["path", { d: "M3.5 20.5 5 16A8.5 8.5 0 1 1 8.2 19z" }], ["path", { d: "M9.2 9.2c.3 2 2.4 4.2 4.4 4.6l1.2-1.2-1.8-1-.8.6c-.8-.3-1.5-1-1.8-1.8l.6-.8-1-1.8z" }]],
    x: [["path", { d: "M4 4h4l12 16h-4z" }], ["path", { d: "m4 20 6.5-7M13.5 11 20 4" }]],
    linkedin: [["rect", { x: "3", y: "3", width: "18", height: "18", rx: "3" }], ["path", { d: "M7.5 10.5V17M7.5 7.5v.01M11.5 17v-6.5M11.5 13.5a2.5 2.5 0 0 1 5 0V17" }]]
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
  const kinds = {
    success: { className: "toast-success", title: "انجام شد", icon: "check", role: "status" },
    error: { className: "toast-error", title: "خطا", icon: "alert", role: "alert" },
    warning: { className: "toast-warning", title: "توجه", icon: "alert", role: "status" },
    info: { className: "toast-info", title: "ویرایش شد", icon: "info", role: "status" },
    delete: { className: "toast-delete", title: "حذف شد", icon: "trash", role: "status" }
  };
  const kind = kinds[type] || kinds.success;
  if (window.bootstrap) {
    const tones = { success: "success", error: "danger", warning: "warning", info: "primary", delete: "danger" };
    const box = element("div", `toast text-bg-${tones[type] || "success"} border-0`);
    box.setAttribute("role", kind.role);
    const row = element("div", "d-flex");
    const body = element("div", "toast-body");
    body.append(element("strong", "d-block", kind.title), element("span", "", message));
    const dismiss = element("button", "btn-close btn-close-white m-auto mx-2");
    dismiss.type = "button";
    dismiss.dataset.bsDismiss = "toast";
    dismiss.setAttribute("aria-label", "بستن اعلان");
    row.append(body, dismiss);
    box.append(row);
    toastRegion.replaceChildren(box);
    box.addEventListener("hidden.bs.toast", () => box.remove());
    window.bootstrap.Toast.getOrCreateInstance(box, { delay: 5200 }).show();
    return;
  }
  toastRegion.replaceChildren();
  const toast = element("div", `toast ${kind.className}`);
  toast.setAttribute("role", kind.role);
  const icon = element("span", "toast-icon");
  icon.setAttribute("aria-hidden", "true");
  icon.append(makeActionIcon(kind.icon));
  const copy = element("div", "toast-copy");
  copy.append(element("strong", "toast-title", kind.title), element("p", "toast-message", message));
  const close = element("button", "toast-close", "×");
  close.type = "button";
  close.setAttribute("aria-label", "بستن اعلان");
  close.addEventListener("click", () => toast.remove());
  toast.append(icon, copy, close);
  toastRegion.append(toast);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.remove(), 5200);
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
  if (page === "account") return;
  const header = document.querySelector("#site-header");
  if (!header) return;
  const shell = element("div", "header-inner wrap");
  const brand = element("a", "brand");
  brand.href = "index.html";
  brand.setAttribute("aria-label", "AI Radar، صفحه اصلی");
  const logo = element("span", "brand-mark", "AI");
  logo.setAttribute("aria-hidden", "true");
  const brandName = element("span", "brand-name");
  brandName.append(element("strong", "", activeSiteSettings().title), element("small", "", "رادار هوش مصنوعی"));
  brand.append(logo, brandName);

  const nav = element("nav", "navTopBar");
  nav.id = "site-navigation";
  nav.setAttribute("aria-label", "منوی اصلی");
  const currentUser = authStore.getSessionUser();
  const accountLabel = currentUser
    ? (currentUser.profileComplete ? currentUser.name : "تکمیل پروفایل")
    : "ورود کاربران";
  const accountMobile = currentUser
    ? (currentUser.profileComplete ? currentUser.name.split(" ")[0] : "پروفایل")
    : "ورود";
  const links = page === "admin" ? [] : [
    { href: "index.html", label: "صفحه اصلی", mobileLabel: "خانه", icon: "home", active: page === "home" && !window.location.hash },
    { href: "news.html", label: "آخرین خبرها", mobileLabel: "خبرها", icon: "search", active: page === "news" },
    { href: "index.html#categories", label: "موضوعات روی رادار", mobileLabel: "موضوعات", icon: "topics", active: page === "home" && window.location.hash === "#categories" },
    { href: "favorites.html", label: "علاقه‌مندی‌ها", mobileLabel: "ذخیره‌ها", icon: "favorites", active: page === "favorites" },
    {
      href: currentUser ? "account.html" : "login.html",
      label: accountLabel,
      mobileLabel: accountMobile,
      icon: "account",
      active: page === "login" || page === "register" || page === "account"
    }
  ];
  for (const item of links) {
    const link = element("a", item.active ? "nav-link active" : "nav-link");
    link.href = item.href;
    link.setAttribute("aria-label", item.label);
    const iconElement = element("span", "nav-icon");
    iconElement.setAttribute("aria-hidden", "true");
    iconElement.append(makeNavigationIcon(item.icon));
    link.append(iconElement, element("span", "nav-label", item.label), element("span", "nav-mobile-label", item.mobileLabel));
    if (item.active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }

  const actions = element("div", "header-actions");
  if (page !== "admin") {
    const search = element("a", "icon-button header-search");
    search.href = "news.html?focus=search";
    search.setAttribute("aria-label", "جست‌وجو در خبرها");
    search.title = "جست‌وجو در خبرها";
    search.append(makeActionIcon("search"));
    actions.append(search);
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
  actions.append(theme);

  if (page === "admin") {
    shell.append(brand, actions);
    header.append(shell);
  } else {
    shell.append(brand, nav, actions);
    header.append(shell);
    const placeNav = () => {
      if (window.matchMedia("(max-width: 800px)").matches) document.body.append(nav);
      else shell.insertBefore(nav, actions);
    };
    placeNav();
    window.matchMedia("(max-width: 800px)").addEventListener("change", placeNav);
  }

  const syncScrolled = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  window.addEventListener("scroll", syncScrolled, { passive: true });
  syncScrolled();
  addBackToTop();
}

function addBackToTop() {
  if (page === "admin" || page === "account") return;
  const button = element("button", "back-to-top");
  button.type = "button";
  button.hidden = true;
  button.setAttribute("aria-label", "بازگشت به بالای صفحه");
  button.title = "بازگشت به بالا";
  button.textContent = "↑";
  button.addEventListener("click", () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  });
  window.addEventListener("scroll", () => { button.hidden = window.scrollY < 700; }, { passive: true });
  document.body.append(button);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
  const isDark = theme === "dark";
  document.querySelectorAll(".theme-toggle").forEach((button) => {
    const label = button.querySelector(".theme-label");
    const icon = button.querySelector(".theme-thumb-icon");
    if (label) label.textContent = isDark ? "تاریک" : "روشن";
    if (icon) icon.src = isDark ? "assets/icons/moon.svg" : "assets/icons/sun.svg";
    button.setAttribute("aria-checked", String(isDark));
    button.title = `تغییر به تم ${isDark ? "روشن" : "تاریک"}`;
  });
}

export function applySiteSettings() {
  const settings = activeSiteSettings();
  document.querySelectorAll("[data-ui~='brand-name'] strong").forEach((name) => {
    name.textContent = settings.title;
  });
  document.querySelector('meta[name="description"]')?.setAttribute("content", settings.description);
  if (page === "home") {
    document.title = `${settings.title} | رادار هوش مصنوعی`;
    const heroTitle = document.querySelector("#hero-title");
    if (heroTitle) {
      heroTitle.replaceChildren(document.createTextNode(settings.heroTitle), document.createElement("br"));
      heroTitle.append(element("span", "", settings.heroAccent));
    }
    const heroText = document.querySelector("#hero-text");
    if (heroText) heroText.textContent = settings.heroText;
    const newsletterTitle = document.querySelector("#newsletter-title");
    if (newsletterTitle) newsletterTitle.textContent = settings.newsletterTitle;
    const newsletterText = document.querySelector("#newsletter-text");
    if (newsletterText) newsletterText.textContent = settings.newsletterText;
  } else document.title = document.title.replace(/ \| AI Radar$/, ` | ${settings.title}`);
}

function buildFooter() {
  const footer = document.querySelector("#site-footer");
  if (!footer || page === "admin" || page === "account") return;
  const settings = activeSiteSettings();
  const inner = element("div", "footer-inner wrap");

  const about = element("div", "footer-about");
  const logo = element("a", "brand footer-brand");
  logo.href = "index.html";
  const logoMark = element("span", "brand-mark", "AI");
  logoMark.setAttribute("aria-hidden", "true");
  const brandName = element("span", "brand-name");
  brandName.append(element("strong", "", settings.title), element("small", "", "رادار هوش مصنوعی"));
  logo.append(logoMark, brandName);
  about.append(logo, element("p", "footer-description", settings.description));

  const categoryColumn = element("div", "footer-column");
  categoryColumn.append(element("h2", "footer-heading", "دسته‌بندی‌ها"));
  const categories = element("nav", "footer-categories");
  categories.setAttribute("aria-label", "دسته‌بندی خبرها");
  getCategories().forEach((category) => {
    const link = element("a", "", category.name);
    link.href = `news.html?category=${encodeURIComponent(category.id)}`;
    categories.append(link);
  });
  categoryColumn.append(categories);

  const quickColumn = element("div", "footer-column");
  quickColumn.append(element("h2", "footer-heading", "دسترسی سریع"));
  const quick = element("nav", "footer-links");
  quick.setAttribute("aria-label", "پیوندهای سریع");
  [["index.html", "صفحه اصلی"], ["news.html", "آخرین خبرها"], ["favorites.html", "علاقه‌مندی‌ها"], [authStore.getSessionUser() ? "account.html" : "login.html", authStore.getSessionUser() ? (authStore.getSessionUser().profileComplete ? authStore.getSessionUser().name : "تکمیل پروفایل") : "ورود کاربران"]]
    .forEach(([href, label]) => {
      const link = element("a", "", label);
      link.href = href;
      quick.append(link);
    });
  quickColumn.append(quick);

  const copyright = element("p", "footer-copyright", `© ${new Date().getFullYear()} AI Radar · همهٔ حقوق محفوظ است`);
  inner.append(about, categoryColumn, quickColumn, copyright);
  footer.append(inner);
}

function makeImage(article, marker = "news-image") {
  const image = element("img", marker, undefined);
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

function makeFavoriteButton(article, favorites = [], { overlay = false, iconOnly = false } = {}) {
  const saved = favorites.includes(article.id);
  const button = element("button", overlay ? "favorite-button favorite-overlay" : "favorite-button");
  const label = overlay || iconOnly ? null : element("span", "favorite-label");
  button.append(makeActionIcon("save"));
  if (label) button.append(label);
  button.type = "button";
  const paint = (isSaved) => {
    setState(button, "is-saved", isSaved);
    const text = isSaved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها";
    button.setAttribute("aria-label", text);
    button.title = text;
    button.setAttribute("aria-pressed", String(isSaved));
    if (label) label.textContent = isSaved ? "ذخیره‌شده" : "ذخیره";
  };
  paint(saved);
  button.addEventListener("click", () => {
    try {
      const isSaved = toggleFavorite(article.id);
      paint(isSaved);
      showToast(isSaved ? "خبر به علاقه‌مندی‌ها اضافه شد." : "خبر از علاقه‌مندی‌ها حذف شد.");
      if (page === "favorites" && !isSaved) renderFavorites();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  return button;
}

function makeArticleLink(article, marker = "news-title") {
  const link = element("a", marker, article.title);
  link.href = articleHref(article);
  return link;
}

function getReadingMinutes(article) {
  const wordCount = article.content.trim().split(/\s+/u).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

function makeNewsStats(article, marker = "news-stats") {
  const stats = element("div", marker);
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
  const markers = ["news-card"];
  if (options.compact || options.related) markers.push("news-card-compact");
  if (options.related) markers.push("news-card-related");
  if (options.featuredMain) markers.push("news-card-lead", "featured-main");
  const card = element("article", markers.join(" "));

  const imageWrap = element("div", "news-card-image");
  const imageLink = element("a", "news-card-image-link");
  imageLink.href = articleHref(article);
  imageLink.setAttribute("aria-label", `خواندن خبر: ${article.title}`);
  imageLink.tabIndex = -1;
  imageLink.append(makeImage(article));
  imageWrap.append(imageLink);

  const body = element("div", "news-card-body");
  const metaTags = element("div", "news-meta-tags");
  const categoryBadge = element("span", "category-tag", categoryName(article.category));
  categoryBadge.dataset.category = article.category;
  metaTags.append(categoryBadge);
  if (article.featured) metaTags.append(element("span", "featured-tag", "ویژه"));
  if (article.region === "iran") metaTags.append(element("span", "category-tag", "ایران"));
  if (article.region === "international") metaTags.append(element("span", "category-tag", "بین‌المللی"));

  const heading = element("h3", "news-heading");
  heading.append(makeArticleLink(article));

  const summary = element("p", "news-summary", article.summary);

  const time = element("time", "news-date", formatDate(article.date));
  time.dateTime = article.date;
  const meta = element("div", "news-meta");
  meta.append(metaTags, time);
  const readLink = element("a", "read-link");
  readLink.href = articleHref(article);
  readLink.setAttribute("aria-label", `ادامه خبر: ${article.title}`);
  const readArrow = element("span", "link-arrow", "←");
  readArrow.setAttribute("aria-hidden", "true");
  readLink.append(element("span", "", "ادامه خبر"), readArrow);
  const footer = element("div", "news-card-footer");
  footer.append(readLink);

  body.append(meta, makeNewsStats(article), heading, summary, footer);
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
  const featured = selectEditorPicks(news, 4);
  container.replaceChildren();
  container.removeAttribute("aria-busy");
  if (!featured.length) {
    container.append(emptyState("هنوز خبر منتشرشده‌ای نیست.", "پس از انتشار، تازه‌ترین خبر در این بخش دیده می‌شود."));
    return;
  }
  featured.forEach((article, index) => {
    container.append(makeNewsCard(article, { compact: index > 0, featuredMain: index === 0 }));
  });
}

function renderTicker() {
  const list = document.querySelector("#ticker-list");
  if (!list) return;
  const latest = [...getPublicNews(news)].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  list.replaceChildren();
  latest.forEach((article) => {
    const link = makeArticleLink(article, "ticker-link");
    link.title = article.title;
    list.append(link);
  });
  list.closest(".ticker")?.toggleAttribute("hidden", latest.length === 0);
}

function renderCategoryMenu() {
  const host = document.querySelector("#category-menu");
  const filter = document.querySelector("#category-filter");
  if (!host || !filter) return;
  host.replaceChildren();
  const toggle = element("button", "category-menu-toggle");
  toggle.type = "button";
  toggle.setAttribute("aria-haspopup", "listbox");
  toggle.setAttribute("aria-expanded", "false");
  toggle.setAttribute("aria-controls", "category-menu-list");
  const caret = element("span", "category-menu-caret", "▾");
  caret.setAttribute("aria-hidden", "true");
  toggle.append(element("span", "category-menu-prefix", "دسته‌بندی:"), element("span", "category-menu-label", "همه"), caret);

  const list = element("div", "category-menu-list");
  list.id = "category-menu-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "دسته‌بندی خبرها");
  list.hidden = true;

  const setOpen = (open) => {
    list.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) (list.querySelector(".is-active") ?? list.firstElementChild)?.focus();
  };
  const choose = (id) => {
    filter.value = id;
    currentPage = 1;
    syncCategoryTiles();
    renderLatest();
    setOpen(false);
    toggle.focus();
  };

  [{ id: "all", name: "همه" }, ...getCategories()].forEach((category) => {
    const option = element("button", "category-menu-option", category.name);
    option.type = "button";
    option.dataset.category = category.id;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.addEventListener("click", () => choose(category.id));
    list.append(option);
  });

  toggle.addEventListener("click", () => setOpen(list.hidden));
  host.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !list.hidden) {
      setOpen(false);
      toggle.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    if (list.hidden) {
      setOpen(true);
      return;
    }
    const options = [...list.children];
    const index = options.indexOf(document.activeElement);
    const nextIndex = event.key === "ArrowDown" ? Math.min(index + 1, options.length - 1) : Math.max(index - 1, 0);
    options[nextIndex]?.focus();
  });
  document.addEventListener("click", (event) => {
    if (!host.contains(event.target)) setOpen(false);
  });
  host.append(toggle, list);
  host.closest("form")?.classList.add("has-menu");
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
  renderCategoryMenu();
  const categoryList = document.querySelector("#category-list");
  if (!categoryList) {
    syncCategoryTiles();
    return;
  }
  categoryList.replaceChildren();
  const publicNews = getPublicNews(news);
  const applyCategory = (value) => {
    const filter = document.querySelector("#category-filter");
    if (!filter) return;
    filter.value = value;
    currentPage = 1;
    syncCategoryTiles();
    renderLatest();
  };
  getCategories().forEach((category) => {
    const items = publicNews
      .filter((article) => article.category === category.id)
      .sort((x, y) => y.date.localeCompare(x.date));
    const button = element("button", "category-tile");
    button.type = "button";
    button.dataset.category = category.id;
    button.setAttribute("aria-pressed", "false");
    const thumb = element("span", "category-thumb");
    thumb.append(makeImage(category, "category-image"));
    const count = element("span", "category-count", items.length ? `${formatNumber(items.length)} خبر` : "به‌زودی");
    const info = element("span", "category-info");
    info.append(
      element("span", "category-title", category.name),
      count,
      element("span", "category-latest", items[0]?.title ?? "هنوز خبری در این موضوع منتشر نشده است.")
    );
    const arrow = element("span", "category-arrow", "←");
    arrow.setAttribute("aria-hidden", "true");
    button.append(thumb, info, arrow);
    button.addEventListener("click", () => {
      const filter = document.querySelector("#category-filter");
      const alreadyActive = filter?.value === category.id;
      applyCategory(alreadyActive ? "all" : category.id);
      if (alreadyActive) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.querySelector("#latest")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
    });
    categoryList.append(button);
  });
  const reset = document.querySelector("#category-reset");
  if (reset && !reset.dataset.bound) {
    reset.dataset.bound = "true";
    reset.addEventListener("click", () => applyCategory("all"));
  }
  syncCategoryTiles();
}

function syncCategoryTiles() {
  const filter = document.querySelector("#category-filter");
  const selectedCategory = filter?.value ?? "all";
  document.querySelectorAll("#category-list [data-category]").forEach((button) => {
    const isSelected = button.dataset.category === selectedCategory;
    setState(button, "is-active", isSelected);
    button.setAttribute("aria-pressed", String(isSelected));
  });
  document.querySelectorAll("#category-menu [data-category]").forEach((option) => {
    const isSelected = option.dataset.category === selectedCategory;
    setState(option, "is-active", isSelected);
    option.setAttribute("aria-selected", String(isSelected));
  });
  const label = document.querySelector("#category-menu .category-menu-label");
  if (label) label.textContent = selectedCategory === "all" ? "همه" : filter?.selectedOptions[0]?.textContent ?? "همه";
  const toggle = document.querySelector("#category-menu .category-menu-toggle");
  if (toggle) setState(toggle, "is-filtered", selectedCategory !== "all");
  const reset = document.querySelector("#category-reset");
  if (reset) reset.hidden = selectedCategory === "all";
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
  const publicNews = getPublicNews(news);
  const browsingHome = page === "home"
    && !filters.query
    && filters.category === "all"
    && filters.region === "all"
    && filters.order === "newest";
  const pickIds = browsingHome ? new Set(selectEditorPicks(publicNews, 4).map((article) => article.id)) : null;
  const source = pickIds ? publicNews.filter((article) => !pickIds.has(article.id)) : publicNews;
  const result = getNewsPage(source, { ...filters, pageSize: page === "news" ? 20 : 8 });
  currentPage = result.currentPage;
  syncUrl({ ...filters, page: currentPage });
  const count = document.querySelector("#news-count");
  if (count) count.textContent = `${formatNumber(publicNews.length)} خبر`;
  container.replaceChildren();
  container.removeAttribute("aria-busy");
  if (!result.items.length) {
    container.append(emptyState(
      browsingHome && publicNews.length ? "خبر تازه‌تری در بخش انتخاب سردبیر آمده است." : "خبری پیدا نشد.",
      browsingHome && publicNews.length ? "خبرهای بعدی پس از انتشار در این فهرست دیده می‌شوند." : "عبارت جست‌وجو یا دسته‌بندی را تغییر دهید."
    ));
  } else {
    const visible = page === "home" ? result.items.slice(0, HOME_LATEST_LIMIT) : result.items;
    visible.forEach((article) => container.append(makeNewsCard(article)));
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
    rank.setAttribute("aria-hidden", "true");
    const imageLink = element("a", "popular-thumb");
    imageLink.href = articleHref(article);
    imageLink.tabIndex = -1;
    imageLink.setAttribute("aria-label", `خواندن خبر پربازدید: ${article.title}`);
    imageLink.append(makeImage(article, "popular-image"));
    const content = element("div", "popular-content");
    content.append(
      element("span", "popular-category", categoryName(article.category)),
      makeArticleLink(article, "popular-title"),
      makeNewsStats(article, "popular-stats")
    );
    item.append(rank, imageLink, content);
    container.append(item);
  });
}

function emptyState(title, message, actionHref, actionLabel) {
  const state = element("div", "empty-state");
  const icon = element("span", "empty-icon", "✳");
  icon.setAttribute("aria-hidden", "true");
  state.append(icon, element("h2", "", title), element("p", "", message));
  if (actionHref && actionLabel) {
    const link = element("a", "button button-primary", actionLabel);
    link.href = actionHref;
    state.append(link);
  }
  return state;
}

let readingProgressBound = false;

function setupReadingProgress() {
  if (readingProgressBound) return;
  readingProgressBound = true;
  const bar = element("div", "reading-progress");
  bar.setAttribute("aria-hidden", "true");
  document.body.append(bar);
  let frame = 0;
  const update = () => {
    frame = 0;
    const body = document.querySelector(".article-body");
    if (!body) return;
    const rect = body.getBoundingClientRect();
    const total = Math.max(rect.height - window.innerHeight * 0.6, 1);
    bar.style.transform = `scaleX(${Math.min(1, Math.max(0, -rect.top / total))})`;
  };
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  update();
}

function makeMetaItem(icon, content) {
  const item = element("span", "meta-item");
  item.append(makeActionIcon(icon), content instanceof Node ? content : document.createTextNode(content));
  return item;
}

function flashDone(button, iconName) {
  button.querySelector("svg")?.replaceWith(makeActionIcon("check"));
  button.classList.add("is-done");
  window.setTimeout(() => {
    button.querySelector("svg")?.replaceWith(makeActionIcon(iconName));
    button.classList.remove("is-done");
  }, 1800);
}

function makeIconAction({ icon, label, text = "", href = "", network = "", onClick }) {
  const node = element(href ? "a" : "button", text ? "icon-action icon-action-wide" : "icon-action");
  if (href) {
    node.href = href;
    node.target = "_blank";
    node.rel = "noopener noreferrer";
  } else {
    node.type = "button";
  }
  if (network) node.dataset.network = network;
  node.append(makeActionIcon(icon));
  if (text) node.append(element("span", "icon-action-label", text));
  node.setAttribute("aria-label", label);
  node.title = label;
  if (onClick) node.addEventListener("click", onClick);
  return node;
}

function buildArticleActions(article, favorites, labeled) {
  const url = window.location.href;
  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(article.title);
  const nodes = [makeFavoriteButton(article, favorites, labeled ? {} : { iconOnly: true })];

  const copy = makeIconAction({
    icon: "link",
    label: "کپی پیوند خبر",
    text: labeled ? "کپی پیوند" : "",
    onClick: async () => {
      try {
        await navigator.clipboard.writeText(url);
        flashDone(copy, "link");
        showToast("پیوند خبر کپی شد.");
      } catch (error) {
        showToast("کپی پیوند در این مرورگر انجام نشد.", "error");
      }
    }
  });
  nodes.push(copy);

  if (typeof navigator.share === "function") {
    nodes.push(makeIconAction({
      icon: "share",
      label: "اشتراک‌گذاری",
      text: labeled ? "اشتراک‌گذاری" : "",
      onClick: async () => {
        try {
          await navigator.share({ title: article.title, url });
        } catch (error) {
          if (error?.name !== "AbortError") showToast("اشتراک‌گذاری در این مرورگر انجام نشد.", "error");
        }
      }
    }));
  }

  const source = safeUrl(article.sourceUrl);
  if (source) {
    nodes.push(makeIconAction({ icon: "source", label: "مشاهدهٔ پیوند منبع", text: labeled ? "مشاهده منبع" : "", href: source }));
  }

  const divider = element("span", "action-divider");
  divider.setAttribute("aria-hidden", "true");
  nodes.push(divider);
  [
    ["telegram", "تلگرام", `https://t.me/share/url?url=${encodedUrl}&text=${encodedTitle}`],
    ["whatsapp", "واتس‌اپ", `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`],
    ["x", "ایکس", `https://x.com/intent/post?url=${encodedUrl}&text=${encodedTitle}`],
    ["linkedin", "لینکدین", `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`]
  ].forEach(([network, name, href]) => {
    nodes.push(makeIconAction({ icon: network, label: `اشتراک‌گذاری در ${name}`, href, network }));
  });
  return nodes;
}

function renderArticle() {
  const container = document.querySelector("#article-content");
  const headingContainer = document.querySelector("#article-heading");
  if (!container || !headingContainer) return;
  const relatedSection = document.querySelector(".related-section");
  container.replaceChildren();
  headingContainer.replaceChildren();
  document.querySelector("#article-aside")?.replaceChildren();
  const id = new URLSearchParams(window.location.search).get("id");
  const article = getPublicNews(news).find((item) => item.id === id);
  if (!article) {
    document.title = `خبر پیدا نشد | ${activeSiteSettings().title}`;
    relatedSection?.setAttribute("hidden", "");
    headingContainer.append(emptyState("این خبر در دسترس نیست.", "ممکن است حذف شده باشد یا پیوند آن معتبر نباشد.", "news.html", "بازگشت به خبرها"));
    return;
  }
  relatedSection?.removeAttribute("hidden");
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

  /* سربرگ: دسته، دکمهٔ بازگشت کنار عنوان، اطلاعات خبر */
  const kicker = element("div", "article-kicker");
  const categoryBadge = element("span", "category-tag", categoryName(article.category));
  categoryBadge.dataset.category = article.category;
  kicker.append(categoryBadge);

  const backLink = element("a", "article-back");
  backLink.href = "news.html";
  backLink.append(makeActionIcon("back"));
  backLink.setAttribute("aria-label", "بازگشت");
  backLink.title = "بازگشت";
  backLink.addEventListener("click", (event) => {
    try {
      if (document.referrer && new URL(document.referrer).origin === window.location.origin && window.history.length > 1) {
        event.preventDefault();
        window.history.back();
      }
    } catch {
      /* اگر ارجاع‌دهنده معتبر نبود، پیوند عادی کار می‌کند */
    }
  });
  const titleRow = element("div", "article-title-row");
  titleRow.append(backLink, element("h1", "article-title", article.title));

  const meta = element("div", "article-meta");
  const date = element("time", "article-date", formatDate(article.date));
  date.dateTime = article.date;
  meta.append(makeMetaItem("calendar", date));
  const sourceText = article.isSample ? "منبع نمایشی" : article.source ? `منبع: ${article.source}` : "";
  if (sourceText) meta.append(makeMetaItem("source", sourceText));
  const viewCount = Number.isFinite(article.views) ? article.views : 0;
  meta.append(
    makeMetaItem("eye", `${formatNumber(viewCount)} بازدید`),
    makeMetaItem("clock", `${formatNumber(getReadingMinutes(article))} دقیقه مطالعه`)
  );
  headingContainer.append(kicker, titleRow, meta);

  /* محتوا */
  const figure = element("figure", "article-figure");
  const image = makeImage(article, "article-image");
  image.alt = article.isSample ? `تصویر نمونه برای خبر: ${article.title}` : `تصویر خبر: ${article.title}`;
  figure.append(image);

  const lead = element("section", "article-lead-card");
  lead.append(element("span", "article-lead-label", "خلاصهٔ خبر"), element("p", "article-lead", article.summary));

  const content = element("div", "article-copy");
  article.content.split(/\n{2,}/).filter(Boolean).forEach((paragraph) => content.append(element("p", "", paragraph)));

  const noteText = article.isSample
    ? "توجه: این مطلب نمونه است و گزارش تأییدشده محسوب نمی‌شود."
    : article.aiGenerated || article.translated
      ? "عنوان و خلاصه از متن منبع به فارسی تهیه شده‌اند. این صفحه بازنشر کامل مقاله نیست؛ متن اصلی در پیوند منبع است."
      : "این صفحه خلاصه و انتساب منبع را نشان می‌دهد، نه متن کامل مقاله. برای زمینهٔ اصلی پیوند منبع را ببینید.";
  const note = element("aside", "article-note");
  const noteIcon = makeActionIcon("info");
  note.append(noteIcon, element("span", "", noteText));

  const shareBar = element("section", "article-share-bar");
  shareBar.setAttribute("aria-label", "اشتراک‌گذاری و ذخیرهٔ خبر");
  const shareActions = element("div", "article-share-actions");
  shareActions.append(...buildArticleActions(article, favorites, true));
  shareBar.append(element("h2", "article-share-title", "این خبر را ذخیره یا با دیگران به اشتراک بگذارید"), shareActions);

  container.append(figure, lead, content, note, shareBar);
  setupReadingProgress();
  if (getNewsBackend() === "sqlite") {
    fetch(`/api/public/articles/${encodeURIComponent(article.id)}/view`, { method: "POST", credentials: "same-origin" }).catch(() => {});
  }
  renderRelated(article);
}

function renderRelated(article) {
  const relatedContainer = document.querySelector("#related-news");
  const publicNews = getPublicNews(news).filter((item) => item.id !== article.id);
  const relatedArticles = [...publicNews].sort((a, b) => {
    const score = (item) => Number(item.category === article.category) * 4
      + Number(Boolean(article.region) && item.region === article.region) * 2
      + Number(Boolean(item.featured));
    return score(b) - score(a) || b.date.localeCompare(a.date);
  }).slice(0, 4);

  if (relatedContainer) {
    document.querySelector("#related-icon")?.replaceChildren(makeActionIcon("related"));
    relatedContainer.replaceChildren();
    relatedArticles.forEach((item) => relatedContainer.append(makeNewsCard(item, { related: true })));
  }
  renderSuggestions(article, relatedArticles);
}

function renderSuggestions(article, relatedArticles) {
  const aside = document.querySelector("#article-aside");
  if (!aside) return;
  aside.replaceChildren();
  const relatedIds = new Set(relatedArticles.map((item) => item.id));
  const others = getPublicNews(news).filter((item) => item.id !== article.id);
  const byViews = (a, b) => (b.views ?? 0) - (a.views ?? 0);
  const fresh = others.filter((item) => !relatedIds.has(item.id)).sort(byViews);
  const picks = [...fresh, ...others.filter((item) => relatedIds.has(item.id)).sort(byViews)].slice(0, 4);
  if (!picks.length) return;

  const title = element("h2", "suggest-title-heading", "پیشنهادی‌ها");
  const list = element("div", "suggest-list");
  picks.forEach((item) => {
    const row = element("article", "suggest-item");
    const tags = element("div", "suggest-tags");
    const badge = element("span", "category-tag", categoryName(item.category));
    badge.dataset.category = item.category;
    tags.append(badge);
    if (item.featured) tags.append(element("span", "featured-tag", "ویژه"));
    const date = element("time", "suggest-date", formatDate(item.date));
    date.dateTime = item.date;
    tags.append(date);

    const main = element("div", "suggest-main");
    const thumb = element("a", "suggest-thumb");
    thumb.href = articleHref(item);
    thumb.tabIndex = -1;
    thumb.setAttribute("aria-label", `خواندن خبر: ${item.title}`);
    thumb.append(makeImage(item, "suggest-image"));
    main.append(thumb, makeArticleLink(item, "suggest-title"));

    row.append(tags, main, makeNewsStats(item, "news-stats suggest-stats"));
    list.append(row);
  });
  aside.append(title, list);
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
      const button = element("button", "button button-quiet", "حذف از ذخیره‌شده‌ها");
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
      card.querySelector("[data-ui~='news-card-footer']")?.append(button);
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
  renderTicker();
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
  if (params.get("focus") === "search") document.querySelector("#news-search")?.focus();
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

const ACCOUNT_VIEWS = {
  overview: { title: "نمای کلی", description: "خلاصه‌ای از حساب، خبرهای ذخیره‌شده و پیشنهادها." },
  history: { title: "تاریخچه مطالعه", description: "آخرین خبرهایی که باز کرده‌ای." },
  interests: { title: "موضوع‌های من", description: "دسته‌هایی که برای پیشنهاد خبر انتخاب می‌کنی." },
  profile: { title: "تنظیمات حساب", description: "نام، شماره موبایل و خروج از حساب." }
};
let currentAccountView = "overview";
let accountShellReady = false;

function spriteIcon(id) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `#${id}`);
  svg.append(use);
  return svg;
}

function accountControl(tag, className, label, iconId) {
  const node = element(tag, className);
  if (tag === "button") node.type = "button";
  if (iconId) node.append(spriteIcon(iconId));
  node.append(document.createTextNode(label));
  return node;
}

function accountPanel(title, iconId) {
  const panel = element("section", "admin-panel");
  const head = element("div", "panel-head");
  const heading = element("h3");
  if (iconId) heading.append(spriteIcon(iconId));
  heading.append(document.createTextNode(title));
  head.append(heading);
  panel.append(head);
  return { panel, head };
}

function accountStat(label, value, iconId, tone) {
  const card = element("article", `stat-card ${tone}`);
  const icon = element("span", "stat-icon");
  icon.append(spriteIcon(iconId));
  const body = element("div", "stat-body");
  body.append(element("span", "stat-label", label), element("strong", "", formatNumber(value)));
  card.append(icon, body);
  return card;
}

function accountView(name) {
  const meta = ACCOUNT_VIEWS[name];
  const section = element("section", "admin-view account-view");
  section.dataset.accountSection = name;
  section.dataset.title = meta.title;
  section.dataset.description = meta.description;
  section.hidden = name !== currentAccountView;
  return section;
}

function logoutAccount() {
  authStore.logout();
  window.location.replace("index.html");
}

function setAccountDrawer(open) {
  const app = document.querySelector("#account-app");
  const toggle = document.querySelector("#account-sidebar-toggle");
  if (!app) return;
  app.dataset.drawer = open ? "open" : "closed";
  toggle?.setAttribute("aria-expanded", String(open));
}

function setAccountSidebar(collapsed) {
  const app = document.querySelector("#account-app");
  const collapse = document.querySelector("#account-sidebar-collapse");
  const label = document.querySelector("#account-sidebar-collapse-label");
  if (!app) return;
  app.dataset.sidebar = collapsed ? "collapsed" : "expanded";
  collapse?.setAttribute("aria-expanded", String(!collapsed));
  if (label) label.textContent = collapsed ? "باز کردن منو" : "جمع کردن منو";
}

function showAccountView(name, { updateHash = true } = {}) {
  const view = ACCOUNT_VIEWS[name] ? name : "overview";
  currentAccountView = view;
  const meta = ACCOUNT_VIEWS[view];
  document.querySelectorAll("[data-account-section]").forEach((section) => {
    section.hidden = section.dataset.accountSection !== view;
  });
  const currentTitle = document.querySelector("#account-current-title");
  const pageTitle = document.querySelector("#account-page-title");
  const pageDescription = document.querySelector("#account-page-description");
  if (currentTitle) currentTitle.textContent = meta.title;
  if (pageTitle) pageTitle.textContent = meta.title;
  if (pageDescription) pageDescription.textContent = meta.description;
  document.title = `${meta.title} | داشبورد کاربر`;
  document.querySelectorAll("[data-account-view]").forEach((button) => {
    if (button.dataset.accountView === view) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (updateHash && window.location.hash !== `#${view}`) window.history.replaceState(null, "", `#${view}`);
  setAccountDrawer(false);
}

function setupAccountShell() {
  if (accountShellReady) return;
  accountShellReady = true;
  const app = document.querySelector("#account-app");
  const toggle = document.querySelector("#account-sidebar-toggle");
  const compact = window.matchMedia("(max-width: 1000px)");
  const toggleSidebar = () => {
    if (compact.matches) setAccountDrawer(app?.dataset.drawer !== "open");
    else setAccountSidebar(app?.dataset.sidebar !== "collapsed");
  };
  toggle?.addEventListener("click", toggleSidebar);
  document.querySelector("#account-bottom-more")?.addEventListener("click", () => setAccountDrawer(true));
  document.querySelector("#account-drawer-close")?.addEventListener("click", () => setAccountDrawer(false));
  document.querySelector("#account-scrim")?.addEventListener("click", () => setAccountDrawer(false));
  document.querySelector("#account-sidebar-collapse")?.addEventListener("click", () => {
    setAccountSidebar(app?.dataset.sidebar !== "collapsed");
  });
  document.querySelectorAll("[data-account-view]").forEach((button) => {
    button.addEventListener("click", () => showAccountView(button.dataset.accountView));
  });
  document.querySelector("#account-sidebar-logout")?.addEventListener("click", () => {
    if (!authStore.getSessionUser()) {
      window.location.href = "login.html?next=account.html";
      return;
    }
    logoutAccount();
  });
  document.querySelector("#account-theme-toggle")?.addEventListener("click", () => {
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
  compact.addEventListener("change", () => {
    setAccountDrawer(false);
    if (compact.matches) setAccountSidebar(false);
  });
  window.addEventListener("hashchange", () => {
    const name = window.location.hash.slice(1).replace(/^user-/, "");
    if (ACCOUNT_VIEWS[name]) showAccountView(name, { updateHash: false });
  });
}

function syncAccountIdentity(user) {
  const initial = document.querySelector("#account-user-initial");
  const logout = document.querySelector("#account-sidebar-logout");
  const label = logout?.querySelector(".nav-label");
  if (initial) initial.textContent = (user?.firstName || user?.name || "ک").trim().charAt(0) || "ک";
  if (label) label.textContent = user ? "خروج" : "ورود";
}

function renderAccount() {
  const container = document.querySelector("#account-content");
  if (!container) return;
  setupAccountShell();
  const user = authStore.getSessionUser();
  syncAccountIdentity(user);
  container.replaceChildren();
  if (!user) {
    const panel = accountPanel("ورود لازم است", "i-user").panel;
    panel.classList.add("narrow-panel");
    panel.append(emptyState("وارد حساب خود نشده‌اید.", "برای دیدن پروفایل ابتدا وارد شوید.", "login.html?next=account.html", "ورود به حساب"));
    container.append(panel);
    showAccountView("overview", { updateHash: false });
    return;
  }
  if (!user.profileComplete) {
    currentAccountView = "profile";
    const panel = accountPanel("تکمیل پروفایل", "i-user").panel;
    panel.classList.add("narrow-panel", "account-profile-complete");
    panel.append(element("p", "muted", "ورود با ایمیل انجام شد. برای ساخت داشبورد، نام، نام خانوادگی و شماره موبایل را وارد کنید."));
    const form = element("form", "admin-form");
    const nameRow = element("div", "form-row");
    const firstLabel = element("label", "", "نام");
    const firstInput = element("input");
    firstInput.name = "firstName";
    firstInput.autocomplete = "given-name";
    firstInput.required = true;
    firstInput.minLength = 2;
    firstInput.maxLength = 40;
    firstInput.value = user.firstName || "";
    firstLabel.append(firstInput);
    const lastLabel = element("label", "", "نام خانوادگی");
    const lastInput = element("input");
    lastInput.name = "lastName";
    lastInput.autocomplete = "family-name";
    lastInput.required = true;
    lastInput.minLength = 2;
    lastInput.maxLength = 40;
    lastInput.value = user.lastName || "";
    lastLabel.append(lastInput);
    nameRow.append(firstLabel, lastLabel);
    const phoneLabel = element("label", "", "شماره موبایل");
    const phoneInput = element("input");
    phoneInput.name = "phone";
    phoneInput.type = "tel";
    phoneInput.inputMode = "tel";
    phoneInput.autocomplete = "tel";
    phoneInput.required = true;
    phoneInput.placeholder = "09123456789";
    phoneInput.dir = "ltr";
    phoneInput.value = user.phone || "";
    phoneLabel.append(phoneInput);
    const save = accountControl("button", "button button-primary", "ذخیره و ورود به داشبورد", "i-check");
    save.type = "submit";
    const actions = element("div", "form-actions");
    actions.append(save);
    form.append(nameRow, phoneLabel, actions);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      try {
        authStore.updateProfile({
          firstName: firstInput.value,
          lastName: lastInput.value,
          phone: phoneInput.value
        });
        showToast("پروفایل تکمیل شد.");
        window.location.reload();
      } catch (error) {
        showToast(error.message, "error");
      }
    });
    panel.append(form);
    container.append(panel);
    const currentTitle = document.querySelector("#account-current-title");
    const pageTitle = document.querySelector("#account-page-title");
    const pageDescription = document.querySelector("#account-page-description");
    if (currentTitle) currentTitle.textContent = "تکمیل پروفایل";
    if (pageTitle) pageTitle.textContent = "تکمیل پروفایل";
    if (pageDescription) pageDescription.textContent = "نام، نام خانوادگی و شماره موبایل را وارد کنید.";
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

  const hashView = window.location.hash.slice(1).replace(/^user-/, "");
  if (ACCOUNT_VIEWS[hashView]) currentAccountView = hashView;

  const overview = accountView("overview");
  const stats = element("section", "admin-stats");
  stats.setAttribute("aria-label", "آمار حساب کاربری");
  stats.append(
    accountStat("خبرهای منتشرشده", dashboard.newsCount, "i-news", "tone-blue"),
    accountStat("علاقه‌مندی‌ها", dashboard.savedCount, "i-bookmark", "tone-green"),
    accountStat("مطالعه‌های ثبت‌شده", dashboard.readCount, "i-clock", "tone-amber")
  );
  const quick = element("div", "quick-actions");
  const favoritesLink = accountControl("a", "button button-outline", "دیدن علاقه‌مندی‌ها", "i-bookmark");
  favoritesLink.href = "favorites.html";
  const newsLink = accountControl("a", "button button-outline", "مرور آخرین خبرها", "i-news");
  newsLink.href = "news.html";
  quick.append(favoritesLink, newsLink);

  const recent = accountPanel("آخرین خبرهای ذخیره‌شده", "i-bookmark");
  const allFavorites = accountControl("a", "button button-quiet button-sm", "مشاهدهٔ همه", "i-external");
  allFavorites.href = "favorites.html";
  recent.head.append(allFavorites);
  const savedList = element("div", "account-saved-list");
  if (!dashboard.latestSaved.length) {
    savedList.append(emptyState("هنوز خبری ذخیره نکرده‌ای.", "برای پیدا کردن خبرها، فهرست کامل را ببین.", "news.html", "مرور خبرها"));
  } else {
    dashboard.latestSaved.forEach((article) => savedList.append(makeNewsCard(article, { compact: true })));
  }
  recent.panel.append(savedList);

  const recommendations = accountPanel("پیشنهاد خبر", "i-tag");
  const recommendationList = element("div", "account-saved-list");
  if (!interests.length) {
    const empty = emptyState("موضوعی انتخاب نشده است.", "دسته‌های موردعلاقه‌ات را تعیین کن تا خبرهای مرتبط پیشنهاد شوند.");
    const pick = accountControl("button", "button button-primary", "انتخاب موضوع‌ها", "i-tag");
    pick.addEventListener("click", () => showAccountView("interests"));
    empty.append(pick);
    recommendationList.append(empty);
  } else if (!dashboard.recommendations.length) {
    recommendationList.append(emptyState("خبر تازه‌ای در موضوع‌های انتخابی نیست.", "بعداً دوباره به این بخش سر بزن."));
  } else {
    dashboard.recommendations.forEach((article) => recommendationList.append(makeNewsCard(article, { compact: true })));
  }
  recommendations.panel.append(recommendationList);
  const overviewGrid = element("div", "overview-grid");
  overviewGrid.append(recent.panel, recommendations.panel);
  overview.append(stats, quick, overviewGrid);

  const historyView = accountView("history");
  const historyPanel = accountPanel("تاریخچهٔ مطالعه", "i-clock");
  const clearHistory = accountControl("button", "button button-quiet button-sm", "پاک‌کردن تاریخچه");
  historyPanel.head.append(clearHistory);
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
      const metadata = element("span", "account-history-meta", `${categoryName(entry.category)} · ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.viewedAt))}`);
      item.append(title, metadata);
      historyList.append(item);
    });
  }
  clearHistory.addEventListener("click", () => {
    if (!window.confirm("تاریخچهٔ مطالعه پاک شود؟")) return;
    try {
      userData.clearReadingHistory();
      showToast("تاریخچه پاک شد.");
      currentAccountView = "history";
      renderAccount();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  historyPanel.panel.append(historyList);
  historyView.append(historyPanel.panel);

  const interestsView = accountView("interests");
  const interestPanel = accountPanel("دسته‌های موردعلاقه", "i-tag").panel;
  const interestForm = element("form", "admin-form");
  const interestList = element("div", "interest-list");
  getCategories().forEach((category) => {
    const label = element("label", "interest-option");
    const checkbox = element("input");
    checkbox.className = "interest-checkbox";
    checkbox.type = "checkbox";
    checkbox.name = "interest";
    checkbox.value = category.id;
    checkbox.checked = interests.includes(category.id);
    label.append(checkbox, element("span", "", category.name));
    interestList.append(label);
  });
  const saveInterests = accountControl("button", "button button-primary", "ذخیرهٔ موضوع‌ها", "i-check");
  saveInterests.type = "submit";
  const interestActions = element("div", "form-actions");
  interestActions.append(saveInterests);
  interestForm.append(interestList, interestActions);
  interestForm.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const selected = [...interestForm.querySelectorAll('input[name="interest"]:checked')].map((input) => input.value);
      userData.saveInterests(selected, getCategories().map((category) => category.id));
      showToast("موضوع‌های موردعلاقه ذخیره شدند.");
      currentAccountView = "interests";
      renderAccount();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  interestPanel.append(interestForm);
  interestsView.append(interestPanel);

  const profileView = accountView("profile");
  const profile = accountPanel("تنظیمات حساب", "i-settings").panel;
  profile.classList.add("narrow-panel");
  const profileForm = element("form", "admin-form");
  profileForm.id = "user-profile-form";
  const profileRow = element("div", "form-row");
  const firstLabel = element("label", "", "نام");
  const firstInput = element("input");
  firstInput.className = "profile-input";
  firstInput.name = "firstName";
  firstInput.autocomplete = "given-name";
  firstInput.value = user.firstName;
  firstInput.minLength = 2;
  firstInput.maxLength = 40;
  firstInput.required = true;
  firstLabel.append(firstInput);
  const lastLabel = element("label", "", "نام خانوادگی");
  const lastInput = element("input");
  lastInput.className = "profile-input";
  lastInput.name = "lastName";
  lastInput.autocomplete = "family-name";
  lastInput.value = user.lastName;
  lastInput.minLength = 2;
  lastInput.maxLength = 40;
  lastInput.required = true;
  lastLabel.append(lastInput);
  profileRow.append(firstLabel, lastLabel);
  const phoneLabel = element("label", "", "شماره موبایل");
  const phoneInput = element("input");
  phoneInput.className = "profile-input";
  phoneInput.name = "phone";
  phoneInput.type = "tel";
  phoneInput.autocomplete = "tel";
  phoneInput.value = user.phone;
  phoneInput.dir = "ltr";
  phoneInput.required = true;
  phoneLabel.append(phoneInput);
  const emailLabel = element("label", "", "ایمیل");
  const emailInput = element("input");
  emailInput.className = "profile-input";
  emailInput.type = "email";
  emailInput.value = user.email;
  emailInput.readOnly = true;
  emailInput.dir = "ltr";
  emailLabel.append(emailInput);
  const saveProfile = accountControl("button", "button button-primary", "ذخیرهٔ مشخصات", "i-check");
  saveProfile.type = "submit";
  const logout = accountControl("button", "button button-danger", "خروج از حساب", "i-logout");
  logout.addEventListener("click", logoutAccount);
  const profileActions = element("div", "form-actions");
  profileActions.append(saveProfile, logout);
  profileForm.append(profileRow, phoneLabel, emailLabel, profileActions);
  profileForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!profileForm.reportValidity()) return;
    try {
      authStore.updateProfile({
        firstName: firstInput.value,
        lastName: lastInput.value,
        phone: phoneInput.value
      });
      showToast("مشخصات حساب به‌روزرسانی شد.");
      window.location.reload();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  profile.append(
    profileForm,
    element("p", "muted small", "برای تغییر تم روشن یا تاریک از کلید تم در نوار بالا استفاده کن. تصویر پروفایل در نسخهٔ فعلی پشتیبانی نمی‌شود."),
    element("p", "muted small", "تغییر گذرواژه غیرفعال است؛ این نسخه بک‌اند امن برای تغییر اعتبارنامه ندارد.")
  );
  profileView.append(profile);

  container.append(overview, historyView, interestsView, profileView);
  showAccountView(currentAccountView, { updateHash: false });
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
    renderTicker();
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
    if (body?.backend === "sqlite" && body.settings?.title) {
      globalThis.__AI_RADAR_SETTINGS = mergeSiteSettings(body.settings);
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
    document.querySelectorAll(".skeleton").forEach((node) => node.remove());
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
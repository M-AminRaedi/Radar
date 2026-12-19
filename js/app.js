import { toggleUtilityClass, addUtilityClass, removeUtilityClass } from "./tailwind-utilities.js";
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

function element(tag, className, text, markers = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (markers) node.dataset.ui = markers;
  if (text !== undefined) node.textContent = text;
  return node;
}

function makeNavigationIcon(name) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", "sm-down:[width:23px] sm-down:[height:23px] sm-down:[fill:none] sm-down:[stroke:currentColor] sm-down:[stroke-width:1.75] sm-down:[stroke-linecap:round] sm-down:[stroke-linejoin:round]"); svg.dataset.ui = "nav-svg";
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
    related: [["rect", { x: "4", y: "4", width: "16", height: "16", rx: "2" }], ["path", { d: "M8 8h8M8 12h8M8 16h5" }]]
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
  const toastTone = type === "error"
    ? "[color:var(--danger)] [border-color:var(--danger)]"
    : "[color:var(--success)] [border-color:var(--success)]";
  const toast = element("div", `[max-width:min(420px,_calc(100vw_-_36px))] [padding:12px_16px] [border:1px_solid_var(--border)] [border-radius:12px] [color:var(--text-primary)] [background:var(--surface)] [box-shadow:var(--shadow-md)] [font-size:14px] [@media(max-width:640px)]:[max-width:100%] ${toastTone}`, message, "toast");
  toastRegion.append(toast);
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.remove(), 3800);
}

function addSkipLink() {
  const main = document.querySelector("main");
  if (!main) return;
  main.id ||= "main-content";
  main.tabIndex = -1;
  const skip = element("a", "[position:absolute] [z-index:100] [top:8px] [inset-inline-start:8px] [padding:10px_16px] [border-radius:var(--radius-sm)] [color:var(--button-primary-text)] [background:var(--primary)] [font-weight:700] [transform:translateY(-200%)] focus:[transform:none]", "پرش به محتوای اصلی", "skip-link");
  skip.href = `#${main.id}`;
  document.body.prepend(skip);
}

function buildHeader() {
  addSkipLink();
  const header = document.querySelector("#site-header");
  if (!header) return;
  const shell = element("div", "[min-height:58px] [display:flex] [align-items:center] [justify-content:space-between] [gap:24px] [@media(max-width:900px)]:[gap:16px] [@media(max-width:800px)]:[min-height:70px] [@media(max-width:640px)]:[min-height:64px] [width:100%] [padding-inline:22px] [@media(max-width:480px)]:[min-height:52px] [@media(max-width:480px)]:[padding-inline:12px] [width:min(var(--content-width),_calc(100%_-_48px))] [margin-inline:auto] [@media(max-width:640px)]:[width:min(calc(100%_-_30px),_500px)]", undefined, "header-inner wrap");
  const brand = element("a", "[display:inline-flex] [align-items:center] [gap:11px] [flex:0_0_auto] [font-weight:800]", undefined, "brand");
  brand.href = "index.html";
  brand.setAttribute("aria-label", "AI Radar، صفحه اصلی");
  const logo = element("span", "[width:34px] [height:34px] [display:grid] [place-items:center] [border:1px_solid_color-mix(in_srgb,_var(--cyan)_32%,_transparent)] [border-radius:9px] [color:var(--hero-core-text)] [background:var(--navy)] [font-size:14px] [letter-spacing:-.08em] [@media(max-width:640px)]:[width:38px] [@media(max-width:640px)]:[height:38px] [@media(max-width:480px)]:[width:30px] [@media(max-width:480px)]:[height:30px]", "AI", "brand-mark");
  brand.append(logo);
  const brandName = element("span", "[display:flex] [flex-direction:column] [line-height:1.4] [font-size:11px] [color:var(--text-secondary)] [font-weight:500] [@media(max-width:640px)]:[font-size:15px] [@media(max-width:480px)]:[font-size:10px]", undefined, "brand-name");
  const settings = activeSiteSettings();
  brandName.append(element("strong", "", settings.title), element("small", "", "رادار هوش مصنوعی"));
  brand.append(brandName);
  const nav = element("nav", "[display:flex] [flex:1] [min-width:0] [align-items:center] [justify-content:center] [gap:22px] [@media(max-width:900px)]:[gap:13px] [@media(max-width:800px)]:[justify-content:space-between] [@media(max-width:800px)]:[overflow-x:auto] [@media(max-width:800px)]:[gap:4px] [@media(max-width:800px)]:[padding:6px] [@media(max-width:800px)]:[scrollbar-width:thin] sm-down:[position:fixed] sm-down:[z-index:50] sm-down:[bottom:calc(12px_+_env(safe-area-inset-bottom))] sm-down:[left:50%] sm-down:[width:min(calc(100%_-_24px),_440px)] sm-down:[min-height:64px] sm-down:[display:flex] sm-down:[flex:initial] sm-down:[align-items:center] sm-down:[justify-content:space-between] sm-down:[gap:4px] sm-down:[overflow-x:auto] sm-down:[padding:6px] sm-down:[border:1px_solid_var(--border)] sm-down:[border-radius:20px] sm-down:[background:var(--surface)] sm-down:[box-shadow:var(--shadow-sm)] sm-down:[backdrop-filter:blur(14px)] sm-down:[transform:translateX(-50%)]", undefined, "navTopBar");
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
    const linkClasses = "[position:relative] [min-height:44px] [display:inline-flex] [align-items:center] [padding:0] [border:0] [background:transparent] [font-size:14px] [font-family:inherit] [cursor:pointer] [transition:color_.18s_ease] hover:text-primary [@media(max-width:800px)]:[min-height:50px] [@media(max-width:800px)]:[padding:4px_2px] [@media(max-width:800px)]:[border-radius:14px] [@media(max-width:800px)]:[white-space:nowrap] [@media(max-width:800px)]:hover:[background:var(--surface-secondary)] sm-down:[min-width:42px] sm-down:[min-height:50px] sm-down:[display:flex] sm-down:[flex:1_1_0] sm-down:[flex-direction:column] sm-down:[justify-content:center] sm-down:[gap:2px] sm-down:[padding:4px_2px] sm-down:[border-radius:14px] sm-down:[white-space:nowrap]";
    const linkStateClasses = active
      ? "text-primary font-bold sm-down:[background:color-mix(in_srgb,_var(--primary)_12%,_var(--surface))]"
      : "text-ink-soft font-[550]";
    const link = element("a", `${linkClasses} ${linkStateClasses}`, undefined, "nav-link");
    link.href = item.href;
    link.setAttribute("aria-label", item.label);
    const iconElement = element("span", "[display:none] sm-down:[width:25px] sm-down:[height:25px] sm-down:[flex:0_0_auto] sm-down:[display:grid] sm-down:[place-items:center] sm-down:[border-radius:7px] sm-down:[color:var(--button-primary-text)] sm-down:[line-height:1] sm-down:[background:var(--primary)]", undefined, "nav-icon");
    iconElement.setAttribute("aria-hidden", "true");
    iconElement.append(makeNavigationIcon(item.icon));
    link.append(iconElement, element("span", "sm-down:[display:none]", item.label, "nav-label"), element("span", "[display:none] sm-down:[display:block] sm-down:[max-width:100%] sm-down:[overflow:hidden] sm-down:[font-size:11px] sm-down:[text-overflow:ellipsis]", item.mobileLabel, "nav-mobile-label"));
    if (active) link.setAttribute("aria-current", "page");
    nav.append(link);
  }
  const theme = element("button", "[--theme-track-width:48px] [--theme-thumb-size:24px] [min-height:38px] [display:inline-flex] [align-items:center] [gap:8px] [padding:4px_7px] [border:1px_solid_transparent] [border-radius:24px] [color:var(--text-secondary)] [background:transparent] [font-size:13px] hover:[border-color:var(--border)] hover:[background:var(--surface)] sm-down:[--theme-track-width:44px] sm-down:[--theme-thumb-size:22px] sm-down:[min-height:40px] sm-down:[gap:5px] sm-down:[padding-inline:5px] sm-down:[font-size:12px] [@media(max-width:480px)]:[min-height:34px]", undefined, "theme-toggle");
  theme.type = "button";
  theme.setAttribute("role", "switch");
  theme.setAttribute("aria-label", "تم تاریک");
  const themeTrack = element("span", "[position:relative] [width:var(--theme-track-width)] [height:30px] [flex:0_0_var(--theme-track-width)] [border:1px_solid_var(--border)] [border-radius:999px] [background:var(--theme-track-off)] [transition:background-color_.2s_ease,_border-color_.2s_ease] dark:[border-color:var(--theme-track-dark-border)] dark:[background:var(--theme-track-dark-bg)]", undefined, "theme-track");
  themeTrack.setAttribute("aria-hidden", "true");
  const themeThumb = element("span", "[position:absolute] [top:2px] [inset-inline-start:2px] [width:var(--theme-thumb-size)] [height:var(--theme-thumb-size)] [display:grid] [place-items:center] [border-radius:50%] [color:var(--theme-thumb-text)] [background:var(--white)] [box-shadow:var(--shadow-sm)] [transition:transform_.2s_ease] [transform:translateX(0)] dark:[transform:translateX(calc(var(--theme-thumb-size)_+_4px_-_var(--theme-track-width)))]", undefined, "theme-thumb");
  const themeIcon = element("img", "[width:15px] [height:15px] [display:block] [object-fit:contain] [@media(max-width:640px)]:[width:14px] [@media(max-width:640px)]:[height:14px]", undefined, "theme-thumb-icon");
  themeIcon.src = "assets/icons/sun.svg";
  themeIcon.alt = "";
  themeThumb.append(themeIcon);
  themeTrack.append(themeThumb);
  theme.append(element("span", "[min-width:30px] [@media(max-width:640px)]:[min-width:24px]", undefined, "theme-label"), themeTrack);
  theme.addEventListener("click", () => {
    try {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      saveTheme(next);
      addUtilityClass(document.documentElement, "theme-transitioning", "[transition-property:background-color,_border-color,_color,_box-shadow] [transition-duration:.2s] [transition-timing-function:ease]");
      applyTheme(next);
      window.clearTimeout(themeTransitionTimer);
      themeTransitionTimer = window.setTimeout(
        () => removeUtilityClass(document.documentElement, "theme-transitioning", "[transition-property:background-color,_border-color,_color,_box-shadow] [transition-duration:.2s] [transition-timing-function:ease]"),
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
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
  const button = document.querySelector("[data-ui~='theme-toggle']");
  if (button) {
    const isDark = theme === "dark";
    button.querySelector("[data-ui~='theme-label']").textContent = isDark ? "تاریک" : "روشن";
    button.querySelector("[data-ui~='theme-thumb-icon']").src = isDark ? "assets/icons/moon.svg" : "assets/icons/sun.svg";
    button.setAttribute("aria-checked", String(isDark));
    button.title = `تغییر به تم ${isDark ? "روشن" : "تاریک"}`;
  }
}

export function applySiteSettings() {
  const settings = activeSiteSettings();
  document.querySelectorAll("[data-ui~='brand-name'] strong").forEach((name) => {
    name.textContent = settings.title;
  });
  document.querySelector('meta[name="description"]')?.setAttribute("content", settings.description);
  if (page === "home") document.title = `${settings.title} | رادار هوش مصنوعی`;
  else document.title = document.title.replace(/ \| AI Radar$/, ` | ${settings.title}`);
}

function buildFooter() {
  const footer = document.querySelector("#site-footer");
  if (!footer || page === "admin") return;
  const inner = element("div", "[min-height:0] [display:grid] [grid-template-columns:1fr] [justify-items:center] [gap:18px] [padding-block:28px] [width:min(var(--content-width),_calc(100%_-_48px))] [margin-inline:auto] [@media(max-width:640px)]:[width:min(calc(100%_-_30px),_500px)]", undefined, "footer-inner wrap");
  const logo = element("a", "[display:inline-flex] [align-items:center] [gap:11px] [flex:0_0_auto] [font-weight:800] [@media(max-width:800px)]:[order:2] [color:var(--white)] [font-size:17px]", undefined, "brand footer-brand");
  logo.href = "index.html";
  const logoMark = element("span", "[width:34px] [height:34px] [display:grid] [place-items:center] [border:1px_solid_color-mix(in_srgb,_var(--cyan)_32%,_transparent)] [border-radius:9px] [color:var(--hero-core-text)] [background:var(--navy)] [font-size:14px] [letter-spacing:-.08em] [@media(max-width:640px)]:[width:38px] [@media(max-width:640px)]:[height:38px] [@media(max-width:480px)]:[width:30px] [@media(max-width:480px)]:[height:30px]", "AI", "brand-mark");
  logoMark.setAttribute("aria-hidden", "true");
  const brandName = element("span", "[display:flex] [flex-direction:column] [line-height:1.4] [font-size:11px] [color:var(--inverse-muted)] [font-weight:500] [@media(max-width:640px)]:[font-size:15px] [@media(max-width:480px)]:[font-size:10px]", undefined, "brand-name");
  const settings = activeSiteSettings();
  brandName.append(element("strong", "", settings.title), element("small", "", "رادار هوش مصنوعی"));
  logo.append(logoMark, brandName);
  const categories = element("nav", "[width:100%] [display:flex] [align-items:center] [justify-content:center] [flex-wrap:wrap] [gap:8px_18px] [font-size:13px] [color:var(--inverse-subtle)] [white-space:nowrap] hover:[color:var(--hero-accent)] [@media(max-width:640px)]:[gap:8px_12px]", undefined, "footer-categories");
  categories.setAttribute("aria-label", "دسته‌بندی خبرها");
  getCategories().forEach((category) => {
    const link = element("a", "", category.name);
    link.href = `news.html?category=${encodeURIComponent(category.id)}`;
    categories.append(link);
  });
  const copyright = element("p", "[margin:0] [color:var(--inverse-muted)] [font-size:12px] [text-align:center]", `© ${new Date().getFullYear()} AI Radar · همهٔ حقوق محفوظ است`, "footer-copyright");
  inner.append(logo, categories, copyright);
  footer.append(inner);
}

function makeImage(article, className = "[width:100%] [height:100%] [border-radius:inherit] [object-fit:contain]") {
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

function makeFavoriteButton(article, favorites = [], { hideOnMobile = true } = {}) {
  const saved = favorites.includes(article.id);
  const mobileVisibility = hideOnMobile ? "[@media(max-width:640px)]:[display:none]" : "";
  const iconOnly = !hideOnMobile;
  const buttonClasses = iconOnly
    ? "[width:42px] [height:42px] [display:inline-flex] [align-items:center] [justify-content:center] [padding:0] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [color:var(--text-secondary)] [background:transparent] [transition:color_.16s_ease,_background-color_.16s_ease] hover:[color:var(--primary)] hover:[background:var(--surface-secondary)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:[outline-offset:2px]"
    : "[position:static] [top:12px] [left:12px] [min-height:42px] [display:inline-flex] [align-items:center] [justify-content:center] [padding:8px_13px] [border:1px_solid_color-mix(in_srgb,_var(--white)_70%,_transparent)] [border-radius:var(--radius-sm)] [color:var(--text-primary)] [background:var(--surface)] [font-size:14px] [font-weight:650] [line-height:1] [white-space:nowrap] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[border-color:var(--surface)] hover:[color:var(--primary)] hover:[background:var(--surface-secondary)] [width:auto] [gap:8px] [border-color:var(--border)]";
  const savedClasses = saved ? iconOnly ? "[color:var(--primary)]" : "[border-color:var(--surface)] [color:var(--primary)] [background:var(--surface)]" : "";
  const button = element("button", `${buttonClasses} ${savedClasses} ${mobileVisibility}`, undefined, "favorite-button is-saved");
  button.append(makeActionIcon("save"));
  button.type = "button";
  button.setAttribute("aria-label", saved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها");
  button.title = saved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها";
  button.setAttribute("aria-pressed", String(saved));
  button.addEventListener("click", () => {
    try {
      const isSaved = toggleFavorite(article.id);
      toggleUtilityClass(button, "is-saved", isSaved, iconOnly
        ? "[color:var(--primary)]"
        : "[border-color:var(--surface)] [color:var(--primary)] [background:var(--surface)]");
      button.setAttribute("aria-label", isSaved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها");
      button.title = isSaved ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها";
      button.setAttribute("aria-pressed", String(isSaved));
      showToast(isSaved ? "خبر به علاقه‌مندی‌ها اضافه شد." : "خبر از علاقه‌مندی‌ها حذف شد.");
      if (page === "favorites" && !isSaved) renderFavorites();
          } catch (error) {
      showToast(error.message, "error");
    }
  });
  return button;
}

function makeArticleLink(article, className = "[flex:1] [min-width:0] [margin-top:0] [display:-webkit-box] [overflow:hidden] [min-height:3.5em] [color:var(--text-primary)] [font-size:16px] [font-weight:750] [line-height:1.75] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] hover:[color:var(--primary)] [@media(min-width:901px)]:[min-height:0] [@media(min-width:901px)]:[margin-top:0] [@media(min-width:901px)]:[font-size:14px] [@media(min-width:901px)]:[line-height:1.55] [@media(max-width:640px)]:[min-height:0] [@media(max-width:640px)]:[font-size:14px]") {
  const link = element("a", className, article.title);
  link.href = `article.html?id=${encodeURIComponent(article.id)}`;
  return link;
}

function getReadingMinutes(article) {
  const wordCount = article.content.trim().split(/\s+/u).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

function makeNewsStats(article, className = "[min-height:22px] [display:flex] [align-items:center] [flex-wrap:wrap] [gap:12px] [margin-top:8px] [color:var(--text-muted)] [font-size:11px] [@media(min-width:901px)]:[min-height:0] [@media(min-width:901px)]:[gap:7px] [@media(min-width:901px)]:[margin-top:4px] [@media(min-width:901px)]:[font-size:10px] [@media(max-width:640px)]:[gap:5px] [@media(max-width:640px)]:[font-size:10px]") {
  const stats = element("div", className);
  const viewCount = Number.isFinite(article.views) ? article.views : 0;
  const entries = [
    ["◉", `${formatNumber(viewCount)} بازدید`],
    ["◷", `${formatNumber(getReadingMinutes(article))} دقیقه مطالعه`]
  ];
  entries.forEach(([icon, label]) => {
    const item = element("span", "[display:inline-flex] [align-items:center] [gap:4px] [white-space:nowrap] [@media(max-width:640px)]:[gap:3px]", undefined, "news-stat");
    const iconElement = element("span", "[color:var(--cyan-text)] [font-size:12px] [line-height:1]", icon, "news-stat-icon");
    iconElement.setAttribute("aria-hidden", "true");
    item.append(iconElement, element("span", "", label));
    stats.append(item);
  });
  return stats;
}

function makeNewsCard(article, options = {}) {
  const cardClasses = options.related
    ? "[min-width:0] [display:grid] [grid-template-columns:minmax(0,_1fr)] [overflow:hidden] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [transition:border-color_.18s_ease,_box-shadow_.18s_ease] hover:[border-color:var(--border)] hover:[box-shadow:var(--shadow-sm)] [cursor:default] [direction:ltr] [@media(min-width:641px)]:[grid-template-columns:264px_minmax(0,_1fr)]"
    : options.compact
      ? "[min-width:0] [display:flex] [flex-direction:column] [overflow:hidden] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [transition:border-color_.18s_ease,_box-shadow_.18s_ease] hover:[border-color:var(--border)] hover:[box-shadow:var(--shadow-sm)] [cursor:default] [display:grid] [grid-template-columns:minmax(0,_1fr)] [@media(min-width:901px)]:[height:200px] [@media(min-width:901px)]:[grid-template-columns:42%_minmax(0,_1fr)] [@media(max-width:900px)]:[grid-template-columns:38%_minmax(0,_1fr)] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[grid-template-columns:34%_minmax(0,_1fr)] [@media(max-width:640px)]:[min-height:190px]"
      : "[min-width:0] [display:flex] [flex-direction:column] [overflow:hidden] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [transition:border-color_.18s_ease,_box-shadow_.18s_ease] hover:[border-color:var(--border)] hover:[box-shadow:var(--shadow-sm)] [cursor:default]";
  const card = element("article", cardClasses, undefined, "news-card news-card-compact");
  const imageWrapClasses = options.featuredMain
    ? "[position:relative] [width:100%] [aspect-ratio:3/2] [flex:none] [overflow:hidden] [border-radius:inherit] [background:transparent] [margin-block-start:12px] [@media(min-width:901px)]:[width:min(82%,_560px)] [@media(min-width:901px)]:[align-self:center]"
    : options.related
      ? "[position:relative] [width:calc(100%_-_24px)] [max-width:420px] [aspect-ratio:3/2] [height:auto] [flex:none] [overflow:hidden] [border-radius:inherit] [background:transparent] [margin:12px_auto] [@media(min-width:641px)]:[width:240px] [@media(min-width:641px)]:[margin:12px]"
      : options.compact
      ? "[position:relative] [width:auto] [aspect-ratio:3/2] [height:auto] [flex:none] [min-height:0] [overflow:hidden] [border-radius:inherit] [background:transparent] [align-self:center] [margin-inline-start:10px] [margin-block-start:12px]"
      : "[position:relative] [width:100%] [aspect-ratio:3/2] [flex:none] [overflow:hidden] [border-radius:inherit] [background:transparent]";
  const imageWrap = element("div", imageWrapClasses, undefined, "news-card-image");
  const imageLink = element("a", "[display:block] [width:100%] [height:100%] [overflow:hidden] [border-radius:inherit]");
  imageLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
  imageLink.setAttribute("aria-label", `خواندن خبر: ${article.title}`);
  imageLink.append(makeImage(article));
  imageWrap.append(imageLink);
  const bodyClasses = options.related
    ? "[display:flex] [min-width:0] [flex-direction:column] [justify-content:center] [padding:20px] [direction:rtl] [@media(max-width:640px)]:[padding:16px]"
    : "[display:flex] [flex:1] [flex-direction:column] [padding:12px] [align-self:center] [@media(min-width:901px)]:[align-self:stretch] [@media(min-width:901px)]:[justify-content:center] [@media(min-width:901px)]:[padding:8px_12px] [@media(max-width:900px)]:[align-self:stretch] [@media(max-width:900px)]:[justify-content:center] [@media(max-width:900px)]:[padding:13px] [@media(max-width:640px)]:[align-self:stretch] [@media(max-width:640px)]:[justify-content:center] [@media(max-width:640px)]:[padding:11px]";
  const body = element("div", bodyClasses, undefined, "news-card-body");
  const meta = element("div", "[display:flex] [align-items:center] [justify-content:space-between] [gap:9px] [color:var(--text-muted)] [font-size:12px]", undefined, "news-meta");
  const metaTags = element("div", "[min-width:0] [display:flex] [align-items:center] [gap:6px]", undefined, "news-meta-tags");
  const categoryBadge = element("span", "[max-width:100%] [display:inline-flex] [align-items:center] [overflow:hidden] [border-radius:30px] [color:var(--violet-badge-text)] [background:var(--violet-badge-bg)] [font-size:12px] [font-weight:700] [text-overflow:ellipsis] [white-space:nowrap] [padding:4px_9px]", categoryName(article.category), "category-tag");
  categoryBadge.dataset.category = article.category;
  metaTags.append(categoryBadge);
  if (article.featured) metaTags.append(element("span", "[max-width:100%] [display:inline-flex] [align-items:center] [overflow:hidden] [border-radius:30px] [color:var(--blue-badge-text)] [background:var(--blue-badge-bg)] [font-size:11px] [font-weight:700] [text-overflow:ellipsis] [white-space:nowrap] [flex:0_0_auto] [padding:4px_8px]", "ویژه", "featured-tag"));
  if (article.region === "iran") metaTags.append(element("span", "[max-width:100%] [display:inline-flex] [align-items:center] [overflow:hidden] [border-radius:30px] [color:var(--violet-badge-text)] [background:var(--violet-badge-bg)] [font-size:12px] [font-weight:700] [text-overflow:ellipsis] [white-space:nowrap] [padding:4px_9px]", "ایران", "category-tag"));
  if (article.region === "international") metaTags.append(element("span", "[max-width:100%] [display:inline-flex] [align-items:center] [overflow:hidden] [border-radius:30px] [color:var(--violet-badge-text)] [background:var(--violet-badge-bg)] [font-size:12px] [font-weight:700] [text-overflow:ellipsis] [white-space:nowrap] [padding:4px_9px]", "بین‌المللی", "category-tag"));
  meta.append(metaTags, element("time", "", formatDate(article.date)));
  const title = makeArticleLink(article);
  const titleRow = element("div", "[min-width:0] [display:flex] [align-items:flex-start] [gap:8px] [margin-top:10px]", undefined, "news-title-row");
  titleRow.append(title);
  const summaryClasses = options.related
    ? "[display:-webkit-box] [overflow:hidden] [margin:8px_0_0] [color:var(--text-secondary)] [font-size:14px] [line-height:1.75] [-webkit-box-orient:vertical] [-webkit-line-clamp:3]"
    : options.compact
    ? "[display:-webkit-box] [overflow:hidden] [min-height:2.8em] [margin:4px_0_0] [color:var(--text-secondary)] [font-size:11px] [line-height:1.4] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] [@media(max-width:640px)]:[display:none]"
    : options.featuredMain
      ? "[display:-webkit-box] [overflow:hidden] [margin:8px_0_0] [color:var(--text-secondary)] [font-size:14px] [line-height:1.7] [-webkit-box-orient:vertical] [-webkit-line-clamp:5]"
      : "[display:none] [overflow:hidden] [min-height:3.7em] [margin:8px_0_13px] [color:var(--text-secondary)] [font-size:13px] [line-height:1.85] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] [@media(min-width:901px)]:[display:none] [@media(max-width:640px)]:[display:none]";
  const contentSentence = article.content.match(/[^.!؟]+[.!؟]?/u)?.[0]?.trim();
  const summaryText = options.featuredMain && contentSentence && !article.summary.includes(contentSentence)
    ? `${article.summary} ${contentSentence}`
    : article.summary;
  const summary = element("p", summaryClasses, summaryText, "news-summary");
  const footer = element("div", "[display:flex] [align-items:center] [justify-content:space-between] [flex-wrap:wrap] [gap:8px] [margin-top:auto]", undefined, "news-card-footer");
  const readLink = element("a", "[display:inline-flex] [align-items:center] [gap:6px] [color:var(--primary)] [font-size:14px] [font-weight:650] [margin-inline-start:auto] group", undefined, "read-link");
  readLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
  const readLabel = element("span", "", "ادامه خبر");
  const readArrow = element("span", "[display:inline-block] [transition:transform_.18s_ease] group-hover:[transform:translateX(-4px)] group-focus-visible:[transform:translateX(-4px)]", "←", "link-arrow");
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
    const isMain = index === 0;
    const card = makeNewsCard(article, { compact: !isMain, featuredMain: isMain });
    if (isMain) addUtilityClass(card, "featured-main", "[grid-row:span_3] [@media(max-width:900px)]:[grid-column:auto] [@media(max-width:900px)]:[grid-row:auto] [@media(max-width:900px)]:[display:grid] [@media(max-width:900px)]:[grid-template-columns:38%_minmax(0,_1fr)] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[grid-template-columns:36%_minmax(0,_1fr)] [@media(max-width:640px)]:[min-height:190px]");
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
    const button = element("button", "[position:relative] [min-height:0] [display:block] [overflow:hidden] [aspect-ratio:3_/_2] [padding:0] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [color:var(--text-secondary)] [background:var(--surface-secondary)] [transition:border-color_.16s_ease,_color_.16s_ease,_background-color_.16s_ease] hover:[border-color:var(--primary)] [@media(max-width:640px)]:[width:100%] [@media(max-width:640px)]:[min-width:0] [@media(max-width:640px)]:[flex:initial] [@media(max-width:640px)]:[aspect-ratio:3_/_2] [@media(max-width:640px)]:[scroll-snap-align:none]", undefined, "category-tile");
    button.type = "button";
    button.dataset.category = category.id;
    button.setAttribute("aria-pressed", "false");
    const imageWrap = element("span", "[position:absolute] [inset:0] [display:block] [overflow:hidden] [background:var(--surface-secondary)]", undefined, "category-image-wrap");
    const image = makeImage(category, "category-image");
    image.alt = "";
    imageWrap.append(image);
    button.append(imageWrap, element("span", "[position:absolute] [right:0] [bottom:0] [left:0] [min-height:44px] [display:grid] [place-items:center] [padding:8px_10px] [border-top:1px_solid_var(--category-glass-border)] [color:var(--category-glass-text)] [background:var(--category-glass-bg)] [backdrop-filter:blur(10px)] [-webkit-backdrop-filter:blur(10px)] [font-size:13px] [font-weight:600] [line-height:1.5] [text-align:center]", category.name, "category-title"));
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
  document.querySelectorAll("[data-ui~='category-tile']").forEach((button) => {
    const isSelected = button.dataset.category === selectedCategory;
    toggleUtilityClass(button, "is-active", isSelected, "[border-color:var(--primary)] [color:var(--primary)] [background:var(--primary)] [font-weight:750] [width:3px] [height:19px] [position:absolute] [inset-inline-start:0] [border-radius:0_3px_3px_0] [content:\"\"]");
    button.setAttribute("aria-pressed", String(isSelected));
  });
}

function renderPagination(container, current, total, onChange) {
  container.replaceChildren();
  if (total <= 1) return;
  const previous = element("button", "[min-height:40px] [padding:7px_12px] [border:1px_solid_var(--border)] [border-radius:9px] [color:var(--text-secondary)] [background:var(--surface)] [font-size:13px] hover:disabled:[border-color:var(--primary)] hover:disabled:[color:var(--primary)] disabled:[opacity:.5] disabled:[cursor:not-allowed]", "→ قبلی", "page-button");
  previous.type = "button";
  previous.disabled = current <= 1;
  previous.addEventListener("click", () => onChange(current - 1));
  const label = element("span", "[color:var(--text-muted)] [font-size:13px]", `صفحه ${formatNumber(current)} از ${formatNumber(total)}`, "page-status");
  const next = element("button", "[min-height:40px] [padding:7px_12px] [border:1px_solid_var(--border)] [border-radius:9px] [color:var(--text-secondary)] [background:var(--surface)] [font-size:13px] hover:disabled:[border-color:var(--primary)] hover:disabled:[color:var(--primary)] disabled:[opacity:.5] disabled:[cursor:not-allowed]", "بعدی ←", "page-button");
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
    const item = element("article", "[min-height:112px] [display:grid] [grid-template-columns:32px_84px_minmax(0,_1fr)] [align-items:start] [gap:10px] [padding:12px] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [@media(max-width:640px)]:[grid-template-columns:28px_68px_minmax(0,_1fr)] [@media(max-width:640px)]:[gap:8px] [@media(max-width:640px)]:[padding-block:10px]", undefined, "popular-item");
    const rank = element("span", "[width:30px] [height:30px] [display:grid] [place-items:center] [border:1px_solid_var(--border)] [border-radius:9px] [color:var(--primary)] [background:var(--surface-secondary)] [font-size:15px] [font-weight:750] [@media(max-width:640px)]:[width:26px] [@media(max-width:640px)]:[height:26px]", formatNumber(index + 1), "popular-rank");
    const imageLink = element("a", "[width:84px] [height:70px] [display:block] [overflow:hidden] [border-radius:9px] [background:var(--surface-secondary)] [@media(max-width:640px)]:[width:68px] [@media(max-width:640px)]:[height:64px]", undefined, "popular-thumb");
    imageLink.href = `article.html?id=${encodeURIComponent(article.id)}`;
    imageLink.setAttribute("aria-label", `خواندن خبر پربازدید: ${article.title}`);
    imageLink.append(makeImage(article, "popular-image"));
    const content = element("div", "[min-width:0] [display:grid] [gap:3px] [@media(max-width:640px)]:[gap:2px]", undefined, "popular-content");
    content.append(makeArticleLink(article, "popular-title"));
    content.append(element("span", "[color:var(--text-muted)] [font-size:12px]", categoryName(article.category), "popular-category"));
    content.append(makeNewsStats(article, "popular-stats"));
    item.append(rank, imageLink, content);
    container.append(item);
  });
}

function emptyState(title, message, actionHref, actionLabel) {
  const state = element("div", "[grid-column:1_/_-1] [padding:42px_20px] [border:1px_dashed_var(--border)] [border-radius:var(--radius-md)] [color:var(--text-primary)] [background:var(--surface)] [text-align:center] [margin:4px_0_16px] [font-size:14px]", undefined, "empty-state");
  state.append(element("span", "[color:var(--cyan)] [font-size:26px]", "✳", "empty-icon"), element("h2", "", title), element("p", "", message));
  if (actionHref && actionLabel) {
    const link = element("a", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--button-primary-text)] [background:var(--button-primary-bg)] dark:[color:var(--button-primary-dark-text)] dark:[background:var(--button-primary-dark-bg)] hover:[background:var(--primary-hover)]", actionLabel, "button button-primary");
    link.href = actionHref;
    state.append(link);
  }
  return state;
}

function renderArticle() {
  const container = document.querySelector("#article-content");
  const headingContainer = document.querySelector("#article-heading");
  if (!container || !headingContainer) return;
  container.replaceChildren();
  headingContainer.replaceChildren();
  const id = new URLSearchParams(window.location.search).get("id");
  const article = getPublicNews(news).find((item) => item.id === id);
  if (!article) {
    document.title = `خبر پیدا نشد | ${activeSiteSettings().title}`;
    headingContainer.append(emptyState("این خبر در دسترس نیست.", "ممکن است حذف شده باشد یا پیوند آن معتبر نباشد.", "news.html", "بازگشت به خبرها"));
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
  const title = element("h1", "[min-width:0] [max-width:820px] [flex:0_1_auto] [margin:0] [text-align:center] [font-size:clamp(23px,_2.2vw,_30px)] [line-height:1.55] [@media(max-width:640px)]:[font-size:23px]", article.title, "article-title");
  const titleRow = element("div", "[display:flex] [align-items:center] [justify-content:center] [gap:8px] [margin:12px_0]", undefined, "article-title-row");
  const meta = element("div", "[display:flex] [align-items:center] [justify-content:flex-start] [flex-wrap:wrap] [gap:12px_16px] [margin:16px_0_20px] [padding:0_0_14px] [border-bottom:1px_solid_var(--border)]", undefined, "article-meta");
  const metaDetails = element("div", "[display:flex] [align-items:center] [flex-wrap:wrap] [gap:8px_14px] [color:var(--text-muted)] [font-size:13px]", undefined, "article-meta-details");
  const categoryBadge = element("span", "[max-width:100%] [display:inline-flex] [align-items:center] [overflow:hidden] [border-radius:30px] [color:var(--violet-badge-text)] [background:var(--violet-badge-bg)] [font-size:12px] [font-weight:700] [text-overflow:ellipsis] [white-space:nowrap] [padding:4px_9px]", categoryName(article.category), "category-tag");
  categoryBadge.dataset.category = article.category;
  metaDetails.append(categoryBadge);
  const date = element("time", "[white-space:nowrap]", formatDate(article.date));
  date.dateTime = article.date;
  const sourceLabel = element("span", "[display:inline-flex] [align-items:center] [border-radius:8px] [padding:4px_8px] [color:var(--text-secondary)] [background:var(--surface-secondary)] [font-size:12px]", article.isSample ? "منبع نمایشی" : `منبع: ${article.source}`);
  metaDetails.append(date, sourceLabel);
  const stats = makeNewsStats(article, "[display:flex] [align-items:center] [flex-wrap:wrap] [gap:12px] [margin:0] [color:var(--text-muted)] [font-size:12px] article-stats");
  meta.append(metaDetails, stats);
  const backLink = element("a", "[width:42px] [height:42px] [display:inline-flex] [flex:0_0_auto] [align-items:center] [justify-content:center] [padding:0] [border:1px_solid_transparent] [border-radius:10px] [color:var(--text-secondary)] [background:transparent] hover:[color:var(--primary)] hover:[background:var(--surface-secondary)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:[outline-offset:2px]", undefined, "button button-outline");
  backLink.append(makeActionIcon("back"));
  backLink.href = "news.html";
  backLink.setAttribute("aria-label", "بازگشت به خبرها");
  backLink.title = "بازگشت به خبرها";
  const shortLink = element("button", "[width:42px] [height:42px] [display:inline-flex] [align-items:center] [justify-content:center] [padding:0] [border:1px_solid_transparent] [border-radius:10px] [color:var(--text-secondary)] [background:transparent] hover:[color:var(--primary)] hover:[background:var(--surface-secondary)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:[outline-offset:2px]", undefined, "button button-outline");
  shortLink.type = "button";
  shortLink.append(makeActionIcon("link"));
  shortLink.setAttribute("aria-label", "کپی پیوند مقاله");
  shortLink.title = "کپی پیوند مقاله";
  shortLink.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("پیوند مقاله کپی شد.");
    } catch (error) {
      showToast("کپی پیوند مقاله در این مرورگر انجام نشد.", "error");
    }
  });
  const image = makeImage(article, "[display:block] [width:min(100%,_820px)] [height:auto] [max-height:55vh] [margin-inline:auto] [object-fit:contain] [border-radius:10px] [background:transparent]");
  image.alt = article.isSample ? `تصویر نمونه برای خبر: ${article.title}` : `تصویر خبر: ${article.title}`;
  const lead = element("section", "[max-width:820px] [margin:0_0_28px] [padding:14px_18px] [border-right:2px_solid_color-mix(in_srgb,_var(--primary)_55%,_transparent)] [border-radius:var(--radius-sm)] [background:var(--surface-secondary)]", undefined, "article-lead-card");
  lead.append(element("p", "[margin:0] [color:var(--text-primary)] [font-size:18px] [font-weight:650] [line-height:1.9] [@media(max-width:640px)]:[font-size:16px]", article.summary, "article-lead"));
  const actions = element("div", "[display:flex] [align-items:center] [justify-content:flex-start] [flex-wrap:wrap] [gap:8px] [margin:18px_0_12px]", undefined, "article-actions");
  actions.append(makeFavoriteButton(article, favorites, { hideOnMobile: false }));
  const share = element("button", "[width:42px] [height:42px] [display:inline-flex] [align-items:center] [justify-content:center] [padding:0] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [color:var(--text-secondary)] [background:transparent] [transition:color_.16s_ease,_background-color_.16s_ease] hover:[color:var(--primary)] hover:[background:var(--surface-secondary)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:[outline-offset:2px]", undefined, "button button-outline");
  share.append(makeActionIcon("share"));
  share.type = "button";
  share.setAttribute("aria-label", "اشتراک‌گذاری");
  share.title = "اشتراک‌گذاری";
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
  actions.append(share, shortLink);
  const source = safeUrl(article.sourceUrl);
  if (source) {
    const sourceLink = element("a", "[width:42px] [height:42px] [display:inline-flex] [align-items:center] [justify-content:center] [padding:0] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [color:var(--text-secondary)] [background:transparent] hover:[color:var(--primary)] hover:[background:var(--surface-secondary)] focus-visible:[outline:2px_solid_var(--primary)] focus-visible:[outline-offset:2px]", undefined, "button button-outline");
    sourceLink.append(makeActionIcon("source"));
    sourceLink.setAttribute("aria-label", "مشاهدهٔ پیوند منبع");
    sourceLink.title = "مشاهدهٔ پیوند منبع";
    sourceLink.href = source;
    sourceLink.target = "_blank";
    sourceLink.rel = "noopener noreferrer";
    actions.append(sourceLink);
  }
  const content = element("div", "[max-width:820px] [color:var(--text-secondary)] [font-size:16px] [line-height:2.15] [text-align:justify] [margin:0_0_18px] [@media(max-width:640px)]:[font-size:15px]", undefined, "article-copy");
  article.content.split(/\n{2,}/).filter(Boolean).forEach((paragraph) => content.append(element("p", "", paragraph)));
  const noteText = article.isSample
    ? "توجه: این مطلب نمونه است و گزارش تأییدشده محسوب نمی‌شود."
    : article.aiGenerated
      ? "عنوان و خلاصه با کمک هوش مصنوعی و فقط از متن منبع تهیه شده‌اند. این صفحه بازنشر کامل مقاله نیست؛ متن اصلی در پیوند منبع است."
      : "این صفحه خلاصه و انتساب منبع را نشان می‌دهد، نه متن کامل مقاله. برای زمینهٔ اصلی پیوند منبع را ببینید.";
  const note = element("aside", "[border-right:2px_solid_color-mix(in_srgb,_var(--warning)_55%,_transparent)] [border-radius:var(--radius-sm)] [color:var(--text-secondary)] [background:var(--surface-secondary)] [max-width:820px] [margin:28px_0_36px] [padding:14px_16px] [font-size:13px]", noteText, "sample-notice");
  titleRow.append(backLink, title);
  headingContainer.append(meta, titleRow);
  container.append(image, actions, lead, content, note);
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
    relatedArticles.forEach((item) => relatedContainer.append(makeNewsCard(item, { compact: true })));
  }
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
      const button = element("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--text-secondary)] [background:var(--surface-secondary)] hover:[color:var(--text-primary)] hover:[background:var(--border)] remove-favorite", "حذف از ذخیره‌شده‌ها", "button button-quiet");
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

  const layout = element("div", "[display:grid] [grid-template-columns:repeat(2,_minmax(0,_1fr))] [align-items:start] [gap:16px] [@media(max-width:640px)]:[grid-template-columns:1fr]", undefined, "account-dashboard");
  const welcome = element("section", "[grid-column:1_/_-1] [padding:4px_0_12px] [margin:4px_0_0] [@media(max-width:640px)]:[grid-column:auto]", undefined, "account-welcome");
  welcome.append(
    element("span", "[display:inline-flex] [align-items:center] [gap:8px] [color:var(--text-muted)] [font-size:10px] [font-weight:750] [letter-spacing:.02em] [margin:0]", "فضای شخصی شما", "eyebrow"),
    element("h2", "[margin:4px_0_6px] [font-size:clamp(24px,_3vw,_32px)] [font-weight:750] [line-height:1.35] [color:var(--text-primary)]", `خوش آمدی، ${user.name}`),
    element("p", "[max-width:680px] [font-size:14px] [line-height:1.7] [color:var(--text-muted)]", "خبرهای ذخیره‌شده، مطالعه‌ها و موضوع‌های موردعلاقه‌ات را مدیریت کن.")
  );
  const personalNav = element("nav", "[grid-column:1_/_-1] [display:flex] [flex-wrap:wrap] [gap:5px] [padding:5px] [border:1px_solid_var(--border)] [border-radius:var(--radius-sm)] [background:var(--surface)] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[flex-wrap:nowrap] [@media(max-width:640px)]:[overflow-x:auto] [@media(max-width:640px)]:[scrollbar-width:none] [@media(max-width:640px)]:[-ms-overflow-style:none] [@media(max-width:640px)]:[&::-webkit-scrollbar]:[display:none]", undefined, "account-nav");
  personalNav.setAttribute("aria-label", "بخش‌های داشبورد کاربر");
  [
    ["#user-overview", "نمای کلی"],
    ["favorites.html", "علاقه‌مندی‌ها"],
    ["#user-history", "تاریخچه مطالعه"],
    ["#user-interests", "موضوع‌های من"],
    ["#user-profile", "تنظیمات حساب"]
  ].forEach(([href, label]) => {
    const link = element("a", "[padding:8px_13px] [border-radius:8px] [color:var(--text-secondary)] [font-size:13px] [font-weight:650] hover:[color:var(--primary)] hover:[background:var(--surface-secondary)] focus-visible:[color:var(--primary)] focus-visible:[background:var(--surface-secondary)] [@media(max-width:640px)]:[flex:0_0_auto] [@media(max-width:640px)]:[white-space:nowrap]", label, "account-nav-link");
    link.href = href;
    personalNav.append(link);
  });

  const stats = element("section", "[grid-column:1_/_-1] [display:grid] [grid-template-columns:repeat(3,_minmax(0,_1fr))] [gap:12px] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[grid-template-columns:repeat(2,_minmax(0,_1fr))]", undefined, "account-dashboard-stats");
  stats.setAttribute("aria-label", "آمار حساب کاربری");
  [
    ["خبرهای منتشرشده", dashboard.newsCount],
    ["علاقه‌مندی‌ها", dashboard.savedCount],
    ["مطالعه‌های ثبت‌شده", dashboard.readCount]
  ].forEach(([label, value]) => {
    const card = element("article", "[min-width:0] [padding:20px] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [display:flex] [flex-direction:column] [gap:6px] [color:var(--text-primary)] [@media(max-width:640px)]:last:[grid-column:1_/_-1] [@media(max-width:640px)]:[padding:15px]", undefined, "account-dashboard-stat");
    card.append(
      element("span", "[color:var(--text-muted)] [font-size:13px] [line-height:1.5]", label),
      element("strong", "[font-size:26px] [font-weight:750] [line-height:1.25]", formatNumber(value))
    );
    stats.append(card);
  });

  const recent = element("section", "[min-width:0] [padding:20px] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [grid-column:1_/_-1] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[padding:15px]", undefined, "account-recent-saved");
  recent.id = "user-overview";
  const recentHeading = element("div", "[display:flex] [align-items:center] [justify-content:space-between] [gap:18px] [margin:4px_0_16px] [font-size:20px] [font-weight:750] [line-height:1.5] [letter-spacing:-.025em] [color:var(--text-primary)] [@media(max-width:640px)]:[font-size:21px]", undefined, "section-heading");
  const recentHeadingCopy = element("div");
  recentHeadingCopy.append(element("span", "[display:inline-flex] [align-items:center] [gap:8px] [color:var(--text-muted)] [font-size:10px] [font-weight:750] [letter-spacing:.02em] [margin:0]", "برای مطالعهٔ بعدی", "eyebrow"), element("h2", "", "آخرین خبرهای ذخیره‌شده"));
  const allFavorites = element("a", "[display:inline-flex] [align-items:center] [gap:6px] [color:var(--primary)] [font-size:14px] [font-weight:650]", "مشاهدهٔ همه", "text-link");
  allFavorites.href = "favorites.html";
  recentHeading.append(recentHeadingCopy, allFavorites);
  const savedList = element("div", "[display:grid] [grid-template-columns:repeat(3,_minmax(0,_1fr))] [gap:12px] [@media(max-width:640px)]:[grid-template-columns:1fr]", undefined, "account-saved-list");
  if (!dashboard.latestSaved.length) {
    savedList.append(emptyState("هنوز خبری ذخیره نکرده‌ای.", "برای پیدا کردن خبرها، فهرست کامل را ببین.", "news.html", "مرور خبرها"));
  } else {
    dashboard.latestSaved.forEach((article) => savedList.append(makeNewsCard(article, { compact: true })));
  }
  recent.append(recentHeading, savedList);

  const historyPanel = element("section", "[min-width:0] [padding:20px] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [grid-column:1_/_-1] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[padding:15px]", undefined, "account-card account-history-card");
  historyPanel.id = "user-history";
  const historyHeading = element("div", "[display:flex] [align-items:center] [justify-content:space-between] [gap:18px] [margin:4px_0_16px] [font-size:20px] [font-weight:750] [line-height:1.5] [letter-spacing:-.025em] [color:var(--text-primary)] [@media(max-width:640px)]:[font-size:21px]", undefined, "section-heading");
  historyHeading.append(element("h2", "", "تاریخچهٔ مطالعه"));
  const clearHistory = element("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--text-secondary)] [background:var(--surface-secondary)] hover:[color:var(--text-primary)] hover:[background:var(--border)]", "پاک‌کردن تاریخچه", "button button-quiet");
  clearHistory.type = "button";
  historyHeading.append(clearHistory);
  const historyList = element("ol", "[display:grid] [gap:0] [margin:0] [padding:0] [list-style:none]", undefined, "account-history-list");
  const publicArticles = getPublicNews(news);
  if (!dashboard.latestHistory.length) {
    const emptyItem = element("li", "", undefined, "account-history-empty");
    emptyItem.append(emptyState("تاریخچه‌ای نداریم.", "وقتی خبری را باز کنی، آخرین مطالعه‌ها اینجا ثبت می‌شوند.", "news.html", "رفتن به خبرها"));
    historyList.append(emptyItem);
  } else {
    dashboard.latestHistory.forEach((entry) => {
      const item = element("li", "[display:flex] [align-items:center] [justify-content:space-between] [gap:16px] [padding:12px_0] [border-top:1px_solid_var(--border)] [@media(max-width:640px)]:[align-items:flex-start] [@media(max-width:640px)]:[flex-direction:column] [@media(max-width:640px)]:[gap:3px]", undefined, "account-history-item");
      const article = publicArticles.find((candidate) => candidate.id === entry.articleId);
      const title = article ? makeArticleLink(article, "account-history-title") : element("span", "[color:var(--text-primary)] [font-weight:700] hover:[color:var(--primary)]", entry.title, "account-history-title");
      const metadata = element("span", "[flex:0_0_auto] [color:var(--text-muted)] [font-size:12px]", `${categoryName(entry.category)} · ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.viewedAt))}`, "account-history-meta");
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

  const recommendations = element("section", "[min-width:0] [padding:20px] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [grid-column:1_/_-1] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[padding:15px]", undefined, "account-recommendations");
  recommendations.id = "user-recommendations";
  const recommendationHeading = element("div", "[display:flex] [align-items:center] [justify-content:space-between] [gap:18px] [margin:4px_0_16px] [font-size:20px] [font-weight:750] [line-height:1.5] [letter-spacing:-.025em] [color:var(--text-primary)] [@media(max-width:640px)]:[font-size:21px]", undefined, "section-heading");
  const recommendationHeadingCopy = element("div");
  recommendationHeadingCopy.append(element("span", "[display:inline-flex] [align-items:center] [gap:8px] [color:var(--text-muted)] [font-size:10px] [font-weight:750] [letter-spacing:.02em] [margin:0]", "بر اساس موضوع‌های تو", "eyebrow"), element("h2", "", "پیشنهاد خبر"));
  recommendationHeading.append(recommendationHeadingCopy);
  const recommendationList = element("div", "[display:grid] [grid-template-columns:repeat(3,_minmax(0,_1fr))] [gap:12px] [@media(max-width:640px)]:[grid-template-columns:1fr]", undefined, "account-saved-list");
  if (!interests.length) {
    recommendationList.append(emptyState("موضوعی انتخاب نشده است.", "دسته‌های موردعلاقه‌ات را تعیین کن تا خبرهای مرتبط پیشنهاد شوند.", "#user-interests", "انتخاب موضوع‌ها"));
  } else if (!dashboard.recommendations.length) {
    recommendationList.append(emptyState("خبر تازه‌ای در موضوع‌های انتخابی نیست.", "بعداً دوباره به این بخش سر بزن."));
  } else {
    dashboard.recommendations.forEach((article) => recommendationList.append(makeNewsCard(article, { compact: true })));
  }
  recommendations.append(recommendationHeading, recommendationList);

  const settingsGrid = element("div", "[grid-column:1_/_-1] [display:grid] [grid-template-columns:repeat(2,_minmax(0,_1fr))] [gap:16px] [@media(max-width:640px)]:[grid-column:auto] [@media(max-width:640px)]:[grid-template-columns:1fr]", undefined, "account-settings-grid");
  const profile = element("section", "[min-width:0] [padding:20px] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [font-size:18px] [@media(max-width:640px)]:[padding:15px]", undefined, "account-card");
  profile.id = "user-profile";
  profile.append(element("h2", "[margin-bottom:14px] [font-size:18px] [font-weight:750] [line-height:1.5] [color:var(--text-primary)]", "تنظیمات حساب"));
  const profileForm = element("form", "[display:grid] [gap:12px]", undefined, "account-form");
  profileForm.id = "user-profile-form";
  const profileLabelClasses = "[display:grid] [gap:6px] [color:var(--text-secondary)] [font-size:13px] [font-weight:650]";
  const profileInputClasses = "[min-height:44px] [width:100%] [padding:8px_11px] [border:1px_solid_var(--border)] [border-radius:var(--radius-sm)] [color:var(--text-primary)] [background:var(--surface)] [font-size:14px] focus:[outline:none] focus:[border-color:var(--primary)] focus:[box-shadow:var(--focus-ring)]";
  const nameLabel = element("label", profileLabelClasses, "نام نمایشی");
  const nameInput = element("input");
  nameInput.className = profileInputClasses;
  nameInput.name = "name";
  nameInput.autocomplete = "name";
  nameInput.value = user.name;
  nameInput.minLength = 2;
  nameInput.maxLength = 60;
  nameInput.required = true;
  nameLabel.append(nameInput);
  const emailLabel = element("label", profileLabelClasses, "ایمیل");
  const emailInput = element("input");
  emailInput.className = `${profileInputClasses} [color:var(--text-muted)] [background:var(--surface-secondary)] [cursor:not-allowed]`;
  emailInput.type = "email";
  emailInput.value = user.email;
  emailInput.readOnly = true;
  emailInput.dir = "ltr";
  emailLabel.append(emailInput);
  const saveProfile = element("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--button-primary-text)] [background:var(--button-primary-bg)] dark:[color:var(--button-primary-dark-text)] dark:[background:var(--button-primary-dark-bg)] hover:[background:var(--primary-hover)]", "ذخیرهٔ نام", "button button-primary");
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
  const themeNote = element("p", "[color:var(--text-muted)] [margin:-6px_0_0] [font-size:10px] [font-size:13px]", "برای تغییر تم روشن یا تاریک از کلید تم در سربرگ استفاده کن. تصویر پروفایل در نسخهٔ فعلی پشتیبانی نمی‌شود.", "muted small");
  const passwordNote = element("p", "[color:var(--text-muted)] [margin:-6px_0_0] [font-size:10px] [font-size:13px]", "تغییر گذرواژه غیرفعال است؛ این نسخه بک‌اند امن برای تغییر اعتبارنامه ندارد.", "muted small");
  const logout = element("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_9%,_var(--surface))] hover:[background:color-mix(in_srgb,_var(--danger)_15%,_var(--surface))]", "خروج از حساب", "button button-danger");
  logout.type = "button";
  logout.addEventListener("click", () => {
    authStore.logout();
    window.location.replace("index.html");
  });
  profile.append(profileForm, themeNote, passwordNote, logout);

  const interestPanel = element("section", "[min-width:0] [padding:20px] [border:1px_solid_var(--border)] [border-radius:var(--radius-md)] [background:var(--surface)] [box-shadow:var(--shadow-sm)] [font-size:18px] [@media(max-width:640px)]:[padding:15px]", undefined, "account-card");
  interestPanel.id = "user-interests";
  interestPanel.append(element("h2", "[margin-bottom:14px] [font-size:18px] [font-weight:750] [line-height:1.5] [color:var(--text-primary)]", "دسته‌های موردعلاقه"));
  const interestForm = element("form", "[display:grid] [gap:12px]", undefined, "account-form");
  const interestList = element("div", "[display:grid] [grid-template-columns:repeat(2,_minmax(0,_1fr))] [gap:7px] [@media(max-width:640px)]:[grid-template-columns:1fr]", undefined, "interest-list");
  getCategories().forEach((category) => {
    const label = element("label", "[min-width:0] [display:flex] [align-items:center] [gap:8px] [padding:10px_12px] [border:1px_solid_var(--border)] [border-radius:9px] [color:var(--text-secondary)] [cursor:pointer] [font-size:13px] [transition:background-color_.15s_ease,_border-color_.15s_ease,_color_.15s_ease] hover:[border-color:var(--primary)] hover:[background:var(--surface-secondary)] has-[:checked]:[border-color:color-mix(in_srgb,_var(--primary)_55%,_var(--border))] has-[:checked]:[color:var(--primary)] has-[:checked]:[background:color-mix(in_srgb,_var(--primary)_7%,_var(--surface))]", undefined, "interest-option");
    const checkbox = element("input");
    checkbox.className = "[width:16px] [height:16px] [flex:0_0_auto] [margin:0] [accent-color:var(--primary)]";
    checkbox.type = "checkbox";
    checkbox.name = "interest";
    checkbox.value = category.id;
    checkbox.checked = interests.includes(category.id);
    label.append(checkbox, element("span", "", category.name));
    interestList.append(label);
  });
  const saveInterests = element("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--button-primary-text)] [background:var(--button-primary-bg)] dark:[color:var(--button-primary-dark-text)] dark:[background:var(--button-primary-dark-bg)] hover:[background:var(--primary-hover)]", "ذخیرهٔ موضوع‌ها", "button button-primary");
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

  const quickLinks = element("section", "[grid-column:1_/_-1] [display:flex] [flex-wrap:wrap] [gap:8px] [@media(max-width:640px)]:[grid-column:auto]", undefined, "account-quick-links");
  quickLinks.setAttribute("aria-label", "دسترسی سریع");
  const favoritesLink = element("a", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [border-color:var(--border)] [color:var(--text-primary)] [background:var(--surface)] hover:[border-color:var(--primary)] hover:[color:var(--primary)]", "دیدن علاقه‌مندی‌ها", "button button-outline");
  favoritesLink.href = "favorites.html";
  const newsLink = element("a", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [border-color:var(--border)] [color:var(--text-primary)] [background:var(--surface)] hover:[border-color:var(--primary)] hover:[color:var(--primary)]", "مرور آخرین خبرها", "button button-outline");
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

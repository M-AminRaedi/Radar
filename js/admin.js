import {
  CATEGORIES, categoryName, filterAdminNews, formatNumber, getCategories, getNewsStatus, getPublicNews,
  isValidImageSource, loadAdminNews, selectEditorPicks, sortNewsByDate, validateNews
} from "./news.js";
import {
  addCategory, createCategoryConfiguration, getManagedCategories, removeCategory, updateCategory
} from "./category-manager.js";
import { removeNewsRecord, saveNewsRecord, setNewsStatus } from "./cms.js";
import { getFavorites, saveFavorites } from "./storage.js";
import { staffAuth } from "./staff-auth.js";
import { getAdminNavViews, hasPermission, PERMISSIONS } from "./permissions.js";
import {
  adoptServerNews, applySiteSettings, getCurrentNews, onExternalNewsChange, renderNewsCardPreview, replaceNews,
  restoreSampleNews, showToast
} from "./app.js";
import { api, isServerMode } from "./server-api.js";
import { userData } from "./user-data.js";
import { authStore } from "./auth-store.js";
import { mergeSiteSettings } from "./site-settings.js";

function addUiState(element, state) {
  if (!element) return;
  element.classList.add(state);
  if (state === "hidden") element.hidden = true;
}

function removeUiState(element, state) {
  if (!element) return;
  element.classList.remove(state);
  if (state === "hidden") element.hidden = false;
}

function showTab(id) {
  document.dispatchEvent(new CustomEvent("admin:tab", { detail: { id } }));
}

const form = document.querySelector("#news-form");
const list = document.querySelector("#admin-news-list");
const preview = document.querySelector("#news-preview");
let selectedImage = "";
let serverStats = null;
let currentNewsPreset = "all";
let currentNewsPage = 1;
let staffSearchTerm = "";
const currentStaff = staffAuth.getStaffUser();
if (!currentStaff) throw new Error("نشست آزمایشی مدیر منقضی شده است.");
const staffRoleLabel = document.querySelector("#staff-role-label");
staffRoleLabel.textContent = isServerMode()
  ? (currentStaff.role === "admin" ? "مدیر اصلی" : "مدیر محتوا")
  : (currentStaff.role === "admin" ? "مدیر اصلی · محلی" : "مدیر محتوا · محلی");
document.querySelector("#staff-identity").textContent = currentStaff.email;
const visibleAdminViews = new Set(getAdminNavViews(currentStaff.role));
const staffAccessNote = document.querySelector("#staff-access-note");
staffAccessNote.textContent = currentStaff.role === "admin"
  ? "مدیر اصلی · دسترسی کامل به محتوای تحریریه و تنظیمات مدیریتی."
  : "مدیر محتوا · مدیریت و انتشار خبرها، صفحه اصلی سایت، گزارش‌ها و رویدادهای تحریریه.";
document.querySelectorAll("[data-admin-view]").forEach((item) => {
  item.hidden = !visibleAdminViews.has(item.dataset.adminView);
});
document.querySelectorAll("[data-open-admin-view]").forEach((item) => {
  item.hidden = !visibleAdminViews.has(item.dataset.openAdminView);
});
if (!hasPermission(currentStaff.role, PERMISSIONS.NEWS_RESET) || isServerMode()) {
addUiState(document.querySelector("#restore-news"), "hidden");
}
if (isServerMode()) {
  document.querySelectorAll("[data-local-only]").forEach((item) => { item.hidden = true; });
  const notice = document.querySelector(".admin-notice");
  notice?.remove();
  staffRoleLabel.textContent = currentStaff.role === "admin" ? "مدیر اصلی · سرور" : "مدیر محتوا · سرور";
}
document.querySelectorAll("[data-permission]").forEach((item) => {
  if (!hasPermission(currentStaff.role, item.dataset.permission)) item.hidden = true;
});
document.querySelectorAll(".nav-group").forEach((group) => {
  group.hidden = ![...group.querySelectorAll(".admin-nav-link")].some((link) => !link.hidden);
});
const userInitial = document.querySelector("#user-initial");
if (userInitial) userInitial.textContent = (currentStaff.email || "A").trim().charAt(0).toUpperCase() || "A";

function node(tag, className, text, markers = "") {
  const result = document.createElement(tag);
  const classes = [markers, className && !className.includes("[") ? className : ""].filter(Boolean).join(" ");
  if (classes) result.className = classes;
  if (text !== undefined) result.textContent = text;
  return result;
}

function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(date);
}

function dateTimeLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function renderEmpty(container, title, description = "") {
  container.replaceChildren();
  const empty = node("div", "[display:grid] [justify-items:center] [gap:6px] [padding:28px_14px] [color:var(--text-secondary)] [text-align:center] [font-size:11px] [margin:0]", undefined, "admin-empty-state");
  empty.append(node("strong", "", title));
  if (description) empty.append(node("p", "", description));
  container.append(empty);
}

function renderError(container, message) {
  container.replaceChildren(node("p", "[padding:12px] [border:1px_solid_color-mix(in_srgb,_var(--danger)_22%,_var(--border))] [border-radius:6px] [color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_5%,_var(--surface))] [font-size:11px]", message, "admin-error-state"));
}

function renderTable(container, columns, rows, emptyMessage = "موردی برای نمایش نیست.") {
  container.replaceChildren();
  if (!rows.length) {
    renderEmpty(container, emptyMessage);
    return;
  }
  const scroll = node("div", "[width:100%] [overflow-x:auto] [border:1px_solid_var(--border)] [border-radius:7px] [scrollbar-width:thin]", undefined, "admin-table-scroll");
  const table = node("table", "[width:100%] [border-collapse:separate] [border-spacing:0] [color:var(--primary)] [font-size:10px] [line-height:1.7] [text-align:right] [padding:9px_11px] [border-bottom:1px_solid_var(--border)] [background:color-mix(in_srgb,_var(--background)_48%,_var(--surface))] [font-weight:750] [white-space:nowrap] [min-width:78px] [vertical-align:middle] last:[border-bottom:0] hover:[background:color-mix(in_srgb,_var(--primary)_5%,_var(--surface))] hover:[text-decoration:underline] [@media(max-width:480px)]:[min-width:0] [@media(max-width:480px)]:[padding:8px]", undefined, "admin-table");
  const head = node("thead");
  const headingRow = node("tr");
  columns.forEach((column) => {
    const th = node("th", "", column.label);
    th.scope = "col";
    headingRow.append(th);
  });
  head.append(headingRow);
  const body = node("tbody");
  rows.forEach((cells) => {
    const row = node("tr");
    cells.forEach((value, index) => {
      const cell = node("td");
      if (columns[index]?.className) {
        cell.className = columns[index].className;
        cell.dataset.ui = columns[index].className;
      }
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value === undefined || value === null ? "—" : String(value);
      row.append(cell);
    });
    body.append(row);
  });
  table.append(head, body);
  scroll.append(table);
  container.append(scroll);
}

function statusBadge(status) {
  const labels = {
    published: "منتشرشده",
    pending_review: "در انتظار بررسی",
    draft: "پیش‌نویس",
    rejected: "ردشده",
    processing: "در حال پردازش",
    pending_processing: "در انتظار پردازش",
    scheduled: "زمان‌بندی‌شده",
    fetched: "دریافت‌شده",
    approved: "تأییدشده",
    failed: "ناموفق",
    success: "موفق",
    error: "خطا",
    running: "در حال اجرا",
    pending: "در صف",
    done: "انجام‌شده"
  };
  return node("span", "", labels[status] || status || "نامشخص", `status-badge status-${status || "unknown"}`);
}

function actionMenu(actions, label = "عملیات") {
  const details = node("details", "[position:relative] [display:none] [min-width:34px] [padding:3px_8px] [border:1px_solid_var(--border)] [border-radius:5px] [color:var(--text-secondary)] [list-style:none] [cursor:pointer] [content:\"•••\"] [letter-spacing:1px]", undefined, "table-actions");
  const summary = node("summary", "", "عملیات");
  summary.setAttribute("aria-label", label);
  const menu = node("div", "[position:absolute] [z-index:12] [inset-inline-end:0] [top:calc(100%_+_4px)] [min-width:150px] [display:grid] [gap:2px] [padding:5px] [border:1px_solid_var(--border)] [border-radius:7px] [background:var(--surface)] [box-shadow:var(--shadow-md)]", undefined, "table-actions-menu");
  actions.forEach(({ label: actionLabel, onClick, danger = false, disabled = false }) => {
    const button = node("button", "", actionLabel, `button ${danger ? "button-danger" : "button-quiet"}`);
    button.type = "button";
    button.disabled = disabled;
    button.addEventListener("click", () => {
      details.open = false;
      onClick();
    });
    menu.append(button);
  });
  details.append(summary, menu);
  return details;
}

function iconButtons(actions, label) {
  const group = document.createElement("div");
  group.className = "row-actions";
  group.setAttribute("aria-label", label);
  for (const action of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `row-action ${action.tone || ""}`;
    button.title = action.label;
    button.setAttribute("aria-label", action.label);
    button.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#${action.icon}"/></svg>`;
    button.addEventListener("click", action.onClick);
    group.append(button);
  }
  return group;
}

const notify = showToast;
const modalOf = (selector) => window.bootstrap.Modal.getOrCreateInstance(document.querySelector(selector));
function confirmModal(message) {
  return new Promise((resolve) => {
    const element = document.querySelector("#status-confirm-dialog");
    let answer = false;
    openStatusConfirm(message, () => { answer = true; }, "تأیید حذف");
    element.addEventListener("hidden.bs.modal", () => resolve(answer), { once: true });
  });
}
const STATUS_LABELS = {
  draft: "پیش‌نویس",
  published: "منتشرشده",
  fetched: "دریافت‌شده",
  pending_processing: "در انتظار پردازش",
  processing: "در حال پردازش",
  pending_review: "در انتظار بازبینی",
  approved: "تأییدشده",
  rejected: "ردشده",
  failed: "ناموفق"
};

async function reloadServerNews() {
  const updated = await loadAdminNews();
  adoptServerNews(updated);
  return updated;
}

function getActiveStaff() {
  try {
    const active = staffAuth.getStaffUser();
    if (!active) window.location.replace("admin-login.html");
    return active;
  } catch (error) {
    notify(error.message, "error");
    window.location.replace("admin-login.html");
    return null;
  }
}

function populateCategories() {
  const select = document.querySelector("#news-category");
  const filter = document.querySelector("#admin-category-filter");
  select.replaceChildren();
  filter.replaceChildren(node("option", "", "همهٔ دسته‌ها"));
  document.querySelector("#source-category")?.replaceChildren();
  filter.firstElementChild.value = "all";
  getCategories().forEach((category) => {
    const option = node("option", "", category.name);
    option.value = category.id;
    select.append(option);
    filter.append(option.cloneNode(true));
    document.querySelector("#source-category")?.append(option.cloneNode(true));
  });
}

function updateStats(news) {
  const setText = (id, value) => {
    const element = document.querySelector(id);
    if (element) element.textContent = String(value);
  };
  setText("#admin-categorized", formatNumber(news.filter((article) => Boolean(article.category)).length));
  if (serverStats) {
    setText("#admin-total", formatNumber(serverStats.total));
    setText("#admin-published", formatNumber(serverStats.published));
    setText("#admin-pending", formatNumber(serverStats.pendingReview));
    setText("#admin-drafts", formatNumber(serverStats.drafts));
    setText("#admin-rejected", formatNumber(serverStats.rejected));
    setText("#admin-failed", formatNumber(serverStats.failed));
    setText("#admin-sources", formatNumber(serverStats.activeSources));
    setText("#admin-collected-today", formatNumber(serverStats.collectedToday));
    setText("#admin-last-collection", dateTimeLabel(serverStats.lastSuccessfulCollection));
    setText("#admin-ai-status", serverStats.aiConfigured
      ? "سرویس هوشمند پیکربندی شده است."
      : "سرویس هوشمند پیکربندی نشده؛ خبرها برای بازبینی نگه داشته می‌شوند.");
    setText("#admin-processor", serverStats.processor === "running" ? "در حال پردازش" : "آماده");
    const daily = document.querySelector("#admin-daily-stats");
    daily.replaceChildren();
    if (!serverStats.daily?.length) daily.append(node("p", "", "در شش روز اخیر خبر تازه‌ای جمع نشده است."));
    else serverStats.daily.forEach((row) => daily.append(node("p", "", `${dateLabel(row.day)}: ${formatNumber(row.n)} خبر`)));
    return;
  }
  const count = (status) => news.filter((article) => getNewsStatus(article) === status).length;
  setText("#admin-total", formatNumber(news.length));
  setText("#admin-published", formatNumber(count("published")));
  setText("#admin-pending", formatNumber(count("pending_review")));
  setText("#admin-drafts", formatNumber(count("draft")));
  setText("#admin-rejected", formatNumber(count("rejected")));
  setText("#admin-failed", formatNumber(count("failed")));
  setText("#admin-sources", "—");
}

function syncStatusChips() {
  document.querySelectorAll("#news-status-chips .chip").forEach((chip) => {
    const on = (chip.dataset.newsFilter || "all") === currentNewsPreset;
    chip.classList.toggle("is-active", on);
    chip.setAttribute("aria-pressed", String(on));
  });
}

function renderList() {
  const news = getCurrentNews();
  updateStats(news);
  syncStatusChips();
  const visibleNews = filterAdminNews(news, {
    query: document.querySelector("#admin-search").value,
    category: document.querySelector("#admin-category-filter").value,
    status: document.querySelector("#admin-status-filter").value,
    order: document.querySelector("#admin-sort-order").value
  });
  const presetNews = currentNewsPreset === "scheduled"
    ? visibleNews.filter((article) => getNewsStatus(article) === "approved" && article.scheduledAt)
    : visibleNews;
  const pageSize = Number(document.querySelector("#admin-page-size")?.value) || 25;
  const pageCount = Math.max(1, Math.ceil(presetNews.length / pageSize));
  currentNewsPage = Math.min(currentNewsPage, pageCount);
  const pageNews = presetNews.slice((currentNewsPage - 1) * pageSize, currentNewsPage * pageSize);
  const countLabel = document.querySelector("#admin-news-count");
  if (countLabel) countLabel.textContent = `${formatNumber(presetNews.length)} خبر`;
  if (!presetNews.length) {
    renderEmpty(list, news.length ? "خبری با این فیلترها پیدا نشد." : "هنوز خبری ثبت نشده است.");
    renderPagination(0, pageSize, pageCount);
    return;
  }
  const rows = pageNews.map((article) => {
    const status = getNewsStatus(article);
    const scheduled = status === "approved" && Boolean(article.scheduledAt);
    const title = node("div", "table-primary", undefined, "table-primary");
    title.append(node("strong", "", article.title));
    title.firstElementChild.dir = "auto";
    const context = [article.originalTitle === article.title ? "" : article.originalTitle, article.reviewNote, article.duplicateOf ? "تکراری؛ انتشار مسدود است" : ""]
      .filter(Boolean).join(" · ");
    if (context) title.append(node("small", "", context));
    const actions = [];
    actions.push({ label: "ویرایش خبر", icon: "i-pencil", onClick: () => openArticleForm(article) });
    if (hasPermission(currentStaff.role, PERMISSIONS.NEWS_PUBLISH)) {
      actions.push({
        label: status === "published" ? "انتقال به پیش‌نویس" : "انتشار", icon: status === "published" ? "i-restore" : "i-check", tone: status === "published" ? "" : "is-success",
        onClick: () => changeNewsStatus(article, status === "published" ? "draft" : "published")
      });
      if (isServerMode() && ["pending_review", "approved", "draft"].includes(status)) {
        if (status !== "approved") actions.push({ label: "زمان‌بندی انتشار", icon: "i-clock", onClick: () => scheduleArticle(article) });
        if (status !== "approved") actions.push({ label: "تأیید بدون انتشار", icon: "i-shield", onClick: () => changeNewsStatus(article, "approved") });
        actions.push({ label: "رد خبر", icon: "i-close", tone: "is-warning", onClick: () => changeNewsStatus(article, "rejected") });
      }
      if (isServerMode() && article.duplicateOf) {
        actions.push({
          label: "رفع نشان تکراری", icon: "i-layers",
          onClick: () => api(`/api/admin/articles/${article.id}/duplicate/clear`, { method: "POST" })
            .then(async () => {
              await reloadServerNews();
              renderList();
              notify("تعارض تکرار برداشته شد. خبر هنوز منتشر نشده است.");
            }).catch((error) => notify(error.message, "error"))
        });
      }
      if (isServerMode() && status === "failed") {
        actions.push({ label: "تلاش دوباره", icon: "i-play", onClick: () => retryServerArticle(article.id) });
      }
    }
    if (hasPermission(staffAuth.getStaffUser()?.role, PERMISSIONS.NEWS_DELETE)) {
      actions.push({ label: "حذف خبر", icon: "i-trash", tone: "is-danger", onClick: () => deleteNews(article.id) });
    }
    return [
      title,
      article.source,
      categoryName(article.category),
      statusBadge(scheduled ? "scheduled" : status),
      scheduled ? dateTimeLabel(article.scheduledAt) : dateLabel(article.date),
      dateLabel(article.collectedAt),
      iconButtons(actions, `عملیات خبر ${article.title}`)
    ];
  });
  renderTable(list, [
    { label: "عنوان و بازبینی", className: "table-primary" },
    { label: "منبع" },
    { label: "دسته" },
    { label: "وضعیت" },
    { label: "تاریخ انتشار" },
    { label: "ثبت در سامانه" },
    { label: "عملیات", className: "table-actions-column" }
  ], rows);
  renderPagination(presetNews.length, pageSize, pageCount);
}

function renderPagination(total, pageSize, pageCount) {
  const container = document.querySelector("#admin-news-pagination");
  if (!container) return;
  container.replaceChildren();
  if (total <= pageSize) return;
  const previous = node("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--text-secondary)] [background:var(--surface-secondary)] hover:[color:var(--text-primary)] hover:[background:var(--border)]", "صفحهٔ قبل", "button button-quiet");
  previous.type = "button";
  previous.disabled = currentNewsPage <= 1;
  previous.addEventListener("click", () => { currentNewsPage -= 1; renderList(); });
  const next = node("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--text-secondary)] [background:var(--surface-secondary)] hover:[color:var(--text-primary)] hover:[background:var(--border)]", "صفحهٔ بعد", "button button-quiet");
  next.type = "button";
  next.disabled = currentNewsPage >= pageCount;
  next.addEventListener("click", () => { currentNewsPage += 1; renderList(); });
  container.append(previous, node("span", "", `صفحهٔ ${formatNumber(currentNewsPage)} از ${formatNumber(pageCount)} · ${formatNumber(total)} خبر`), next);
}

function recordActivity(action, title) {
  const active = getActiveStaff();
  if (!active) throw new Error("نشست مدیر منقضی شده است.");
  userData.recordActivity({
    action,
    entity: title,
    actor: active.email
  });
}

async function retryServerArticle(id) {
  try {
    await api(`/api/admin/articles/${encodeURIComponent(id)}/retry`, { method: "POST" });
    await reloadServerNews();
    renderList();
    renderOverview();
    notify("پردازش دوباره انجام شد.");
  } catch (error) {
    notify(error.message, "error");
  }
}

async function scheduleArticle(article) {
  const value = window.prompt("زمان انتشار را وارد کنید. نمونه: 2026-12-20T09:00");
  if (!value) return;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    notify("زمان واردشده معتبر نیست.", "error");
    return;
  }
  try {
    await api(`/api/admin/articles/${encodeURIComponent(article.id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status: "approved", scheduledAt: parsed.toISOString() })
    });
    await reloadServerNews();
    renderList();
    renderOverview();
    notify("انتشار زمان‌بندی شد.");
  } catch (error) {
    notify(error.message, "error");
  }
}

function changeNewsStatus(article, status) {
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.NEWS_PUBLISH)) {
    notify("نقش شما اجازهٔ تغییر وضعیت انتشار را نمی‌دهد.", "error");
    return;
  }
  if (["published", "rejected", "draft", "approved"].includes(status)) {
    const confirmed = status === "published"
      ? `خبر «${article.title}» منتشر شود؟`
      : status === "rejected" ? `خبر «${article.title}» رد شود؟`
      : status === "draft" ? `خبر «${article.title}» به پیش‌نویس برود؟`
      : `خبر «${article.title}» تأیید شود؟`;
    openStatusConfirm(confirmed, () => applyNewsStatus(article, status),
      { published: "انتشار خبر", rejected: "رد خبر", draft: "انتقال به پیش‌نویس", approved: "تأیید خبر" }[status]);
    return;
  }
  applyNewsStatus(article, status);
}

function openStatusConfirm(message, onConfirm, title = "تأیید تغییر وضعیت") {
  document.querySelector("#status-confirm-title").textContent = title;
  document.querySelector("#status-confirm-message").textContent = message;
  const confirmStyles = {
    "تأیید حذف": ["danger", "i-trash"],
    "انتشار خبر": ["success", "i-check"],
    "رد خبر": ["warning", "i-close"],
    "انتقال به پیش‌نویس": ["neutral", "i-restore"],
    "تأیید خبر": ["info", "i-shield"]
  };
  const [tone, icon] = confirmStyles[title] || ["info", "i-check"];
  const box = document.querySelector("#status-confirm-dialog .modal-content");
  box.dataset.tone = tone;
  const confirmLabels = { danger: "بله، حذف شود", success: "منتشر شود", warning: "رد شود", neutral: "به پیش‌نویس برود", info: "تأیید شود" };
  document.querySelector("#confirm-status-change").textContent = confirmLabels[tone];
  box.querySelector(".confirm-icon")?.remove();
  box.querySelector(".modal-body").insertAdjacentHTML("afterbegin",
    `<div class="confirm-icon" aria-hidden="true"><svg class="icon"><use href="#${icon}"/></svg></div>`);
  const modal = modalOf("#status-confirm-dialog");
  document.querySelector("#confirm-status-change").onclick = () => { modal.hide(); onConfirm(); };
  document.querySelector("#cancel-status-change").onclick = () => modal.hide();
  document.querySelector("#close-status-confirm").onclick = () => modal.hide();
  modal.show();
}

function applyNewsStatus(article, status) {
  if (isServerMode()) {
    const send = (next) => api(`/api/admin/articles/${encodeURIComponent(article.id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status: next })
    });
    const needsReview = status === "published" && ["pending_processing", "failed", "rejected"].includes(article.status);
    (needsReview ? send("pending_review") : Promise.resolve()).then(() => send(status)).then(async (response) => {
      await reloadServerNews();
      renderList();
      renderOverview();
      const nextStatus = response.article?.status || status;
      const successMessages = {
        published: "خبر منتشر شد و در سایت دیده می‌شود.",
        draft: "خبر به پیش‌نویس منتقل شد و دیگر در سایت عمومی نیست.",
        approved: "خبر تأیید شد و هنوز در سایت عمومی نیست.",
        rejected: "خبر رد شد و در سایت عمومی دیده نمی‌شود."
      };
      const toastType = nextStatus === "published" ? "success" : nextStatus === "rejected" || nextStatus === "draft" ? "warning" : "info";
      notify(successMessages[nextStatus] || "وضعیت خبر به‌روز شد.", toastType);
    }).catch((error) => notify(error.message || "انتشار انجام نشد.", "error"));
    return;
  }
  if (!["draft", "published"].includes(status)) {
    notify("این وضعیت فقط وقتی سرور روشن است ثبت می‌شود.", "error");
    return;
  }
  try {
    const updated = setNewsStatus(getCurrentNews(), article.id, status);
    replaceNews(updated);
    let activityError = "";
    try {
      recordActivity(status === "published" ? "انتشار خبر" : "انتقال به پیش‌نویس", article.title);
    } catch (error) {
      activityError = error.message;
    }
    renderList();
    renderOverview();
    notify(activityError
      ? `وضعیت خبر تغییر کرد؛ ثبت گزارش ناموفق بود: ${activityError}`
      : status === "published" ? "خبر منتشر شد." : "خبر به پیش‌نویس منتقل شد.",
    activityError ? "error" : status === "published" ? "success" : "warning");
  } catch (error) {
    notify(error.message, "error");
  }
}

function fillForm(article) {
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.NEWS_UPDATE)) {
    notify("نقش شما اجازهٔ ویرایش خبر را نمی‌دهد.", "error");
    return;
  }
  document.querySelector("#news-id").value = article.id;
  document.querySelector("#news-title").value = article.title;
  document.querySelector("#news-summary").value = article.summary;
  document.querySelector("#news-content").value = article.content;
  document.querySelector("#news-category").value = article.category;
  document.querySelector("#news-status").value = getNewsStatus(article);
  document.querySelector("#news-date").value = article.date;
  document.querySelector("#news-author").value = article.author || currentStaff.email;
  document.querySelector("#news-source").value = article.source;
  document.querySelector("#news-source-url").value = article.sourceUrl;
  selectedImage = article.image.startsWith("data:image/") ? article.image : "";
  document.querySelector("#news-image-url").value = selectedImage
    ? ""
    : article.image === "assets/images/cover.svg" ? "" : article.image;
  document.querySelector("#news-image-file").value = "";
  document.querySelector("#news-image-status").textContent = selectedImage ? "تصویر بارگذاری‌شده حفظ می‌شود." : "";
  document.querySelector("#news-featured").checked = Boolean(article.featured);
  const region = document.querySelector("#news-region");
  if (region) region.value = article.region === "iran" ? "iran" : "international";
  const keywords = document.querySelector("#news-keywords");
  if (keywords) keywords.value = Array.isArray(article.keywords) ? article.keywords.join("، ") : "";
  const original = document.querySelector("#news-original");
  if (original) {
    original.textContent = article.originalTitle
      ? `عنوان منبع: ${article.originalTitle}${article.excerpt ? ` — ${article.excerpt}` : ""}`
      : "";
  }
  document.querySelector("#form-title").textContent = "ویرایش خبر";
  document.querySelector("#save-news").textContent = "ذخیره تغییرات";
  const editorLabel = document.querySelector("#tab-news-editor-label");
  if (editorLabel) editorLabel.textContent = "ویرایش خبر";
removeUiState(document.querySelector("#cancel-edit"), "hidden");
  renderPreview();
}

function openArticleForm(article = null) {
  const permission = article ? PERMISSIONS.NEWS_UPDATE : PERMISSIONS.NEWS_CREATE;
  if (!hasPermission(getActiveStaff()?.role, permission)) {
    notify("نقش شما اجازهٔ این عملیات را نمی‌دهد.", "error");
    return;
  }
  showAdminView("news");
  if (article) fillForm(article);
  else resetForm();
  showTab("tab-news-editor");
  document.querySelector("#news-title").focus();
}

function renderPreview() {
  const imageInput = selectedImage || document.querySelector("#news-image-url").value.trim();
  const dateInput = document.querySelector("#news-date").value;
  const today = new Date();
  const defaultDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const article = {
    id: document.querySelector("#news-id").value || "preview",
    title: document.querySelector("#news-title").value.trim() || "عنوان خبر شما",
    summary: document.querySelector("#news-summary").value.trim() || "خلاصهٔ خبر در این قسمت نمایش داده می‌شود.",
    content: document.querySelector("#news-content").value.trim() || "متن خبر را وارد کنید تا زمان تقریبی مطالعه نمایش داده شود.",
    category: document.querySelector("#news-category").value || getCategories()[0].id,
    date: dateInput || defaultDate,
    image: isValidImageSource(imageInput) ? imageInput : "assets/images/cover.svg",
    featured: document.querySelector("#news-featured").checked,
    status: document.querySelector("#news-status").value,
    views: 0
  };
  renderNewsCardPreview(article, preview);
}

function resetForm() {
  form.reset();
  document.querySelector("#news-id").value = "";
  selectedImage = "";
  document.querySelector("#news-image-file").value = "";
  document.querySelector("#news-image-status").textContent = "";
  document.querySelector("#news-author").value = currentStaff.email;
  document.querySelector("#news-status").value = "draft";
  document.querySelector("#form-title").textContent = "افزودن خبر";
  document.querySelector("#save-news").textContent = "ذخیرهٔ پیش‌نویس";
  const editorLabel = document.querySelector("#tab-news-editor-label");
  if (editorLabel) editorLabel.textContent = "افزودن خبر";
  addUiState(document.querySelector("#cancel-edit"), "hidden");
  const today = new Date();
  document.querySelector("#news-date").value = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  renderPreview();
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function submitForm(event) {
  event.preventDefault();
  const id = document.querySelector("#news-id").value;
  const active = getActiveStaff();
  if (!active) return;
  const staffRole = active.role;
  const requiredPermission = id ? PERMISSIONS.NEWS_UPDATE : PERMISSIONS.NEWS_CREATE;
  if (!hasPermission(staffRole, requiredPermission) || !hasPermission(staffRole, PERMISSIONS.NEWS_PUBLISH)) {
    notify("نقش شما اجازهٔ ثبت این خبر را نمی‌دهد.", "error");
    return;
  }
  const sourceUrl = document.querySelector("#news-source-url").value.trim();
  const imageInput = selectedImage || document.querySelector("#news-image-url").value.trim();
  if (!form.reportValidity()) return;
  if (!isHttpUrl(sourceUrl) || (imageInput && !isValidImageSource(imageInput))) {
    notify("پیوند منبع باید http/https باشد و تصویر باید فایل تصویری معتبر، نشانی http/https یا مسیر assets/images باشد.", "error");
    return;
  }
  const existing = id ? getCurrentNews().find((item) => item.id === id) : null;
  if (id && !existing) {
    notify("خبر موردنظر دیگر وجود ندارد؛ فهرست را تازه‌سازی کنید.", "error");
    return;
  }
  const status = document.querySelector("#news-status").value;
  if (status === "published" && !hasPermission(staffRole, PERMISSIONS.NEWS_PUBLISH)) {
    notify("نقش شما اجازهٔ انتشار خبر را ندارد.", "error");
    return;
  }
  const article = {
    id: id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: document.querySelector("#news-title").value.trim(),
    summary: document.querySelector("#news-summary").value.trim(),
    content: document.querySelector("#news-content").value.trim(),
    category: document.querySelector("#news-category").value,
    date: document.querySelector("#news-date").value,
    author: document.querySelector("#news-author").value.trim(),
    source: document.querySelector("#news-source").value.trim(),
    sourceUrl,
    image: imageInput || "assets/images/cover.svg",
    featured: document.querySelector("#news-featured").checked,
    status,
    createdAt: existing?.createdAt || new Date().toISOString(),
    publishedAt: status === "published" ? existing?.publishedAt || new Date().toISOString() : null,
    isSample: false,
    views: Number.isFinite(existing?.views) ? existing.views : 0
  };
  if (isServerMode()) {
    const payload = {
      ...article,
      region: document.querySelector("#news-region")?.value || "international",
      keywords: document.querySelector("#news-keywords")?.value || ""
    };
    const request = id
      ? api(`/api/admin/articles/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) })
      : api("/api/admin/articles", { method: "POST", body: JSON.stringify(payload) });
    request.then(async () => {
      await reloadServerNews();
      resetForm();
      showTab("tab-news-list");
      renderList();
      renderOverview();
      notify(id ? "تغییرات خبر در سرور ذخیره شد." : "خبر در سرور ذخیره شد.", id ? "info" : status === "published" ? "success" : "info");
    }).catch((error) => notify(error.message, "error"));
    return;
  }
  try {
    const updated = saveNewsRecord(getCurrentNews(), article);
    validateNews(updated);
    replaceNews(updated);
    let activityError = "";
    try {
      recordActivity(id ? "ویرایش خبر" : status === "published" ? "افزودن و انتشار خبر" : "افزودن پیش‌نویس", article.title);
    } catch (error) {
      activityError = error.message;
    }
    resetForm();
    showTab("tab-news-list");
    renderList();
    renderOverview();
    const featuredCount = updated.filter((item) => item.featured && getNewsStatus(item) === "published").length;
    const saveMessage = featuredCount > 4
      ? `${id ? "تغییرات ذخیره شد" : "خبر ذخیره شد"}؛ فقط ۴ خبر ویژه در صفحه اصلی نمایش داده می‌شود.`
      : id ? "تغییرات خبر ذخیره شد." : status === "published" ? "خبر منتشر شد." : "پیش‌نویس خبر ذخیره شد.";
    notify(activityError ? `${saveMessage} ثبت گزارش ناموفق بود: ${activityError}` : saveMessage,
      activityError ? "error" : id ? "info" : status === "published" ? "success" : "info");
  } catch (error) {
    notify(error.message, "error");
  }
}

function loadImageFile(event) {
  const file = event.currentTarget.files?.[0];
  if (!file) return;
  if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) || file.size > 1_000_000) {
    event.currentTarget.value = "";
    notify("فقط تصویر PNG، JPEG، WebP یا GIF تا حجم ۱ مگابایت پذیرفته می‌شود.", "error");
    return;
  }
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    if (typeof reader.result !== "string" || !isValidImageSource(reader.result)) {
      notify("خواندن فایل تصویر ناموفق بود.", "error");
      return;
    }
    selectedImage = reader.result;
    document.querySelector("#news-image-url").value = "";
    document.querySelector("#news-image-status").textContent = `تصویر انتخاب‌شده: ${file.name}`;
    renderPreview();
  });
  reader.addEventListener("error", () => notify("خواندن فایل تصویر ناموفق بود.", "error"), { once: true });
  reader.readAsDataURL(file);
}

async function deleteNews(id) {
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.NEWS_DELETE)) {
    notify("نقش شما اجازهٔ حذف خبر را نمی‌دهد.", "error");
    return;
  }
  const article = getCurrentNews().find((item) => item.id === id);
  if (!article || !await confirmModal(`خبر «${article.title}» حذف شود؟`)) return;
  if (isServerMode()) {
    api(`/api/admin/articles/${encodeURIComponent(id)}`, { method: "DELETE" }).then(async () => {
      await reloadServerNews();
      resetForm();
      renderList();
      renderOverview();
      notify("خبر از پایگاه داده حذف شد.", "delete");
    }).catch((error) => notify(error.message, "error"));
    return;
  }
  try {
    replaceNews(removeNewsRecord(getCurrentNews(), id));
    saveFavorites(getFavorites().filter((favoriteId) => favoriteId !== id));
    let activityError = "";
    try {
      recordActivity("حذف خبر", article.title);
    } catch (error) {
      activityError = error.message;
    }
    resetForm();
    renderList();
    renderOverview();
    notify(activityError ? `خبر حذف شد؛ ثبت گزارش ناموفق بود: ${activityError}` : "خبر حذف شد.",
      activityError ? "error" : "delete");
  } catch (error) {
    notify(error.message, "error");
  }
}

async function restoreSamples() {
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.NEWS_RESET)) {
    notify("بازگردانی خبرها فقط برای مدیر اصلی مجاز است.", "error");
    return;
  }
  if (!await confirmModal("همه تغییرات محلی حذف و ۲۰ خبر نمونه بازگردانده شوند؟")) return;
  try {
    restoreSampleNews();
    try {
      recordActivity("بازگردانی خبرهای نمونه", "۲۰ خبر نمونه");
    } catch (error) {
      notify(`خبرهای نمونه بازگردانده شدند؛ ثبت گزارش ناموفق بود: ${error.message}`, "error");
      window.location.reload();
      return;
    }
    window.location.reload();
  } catch (error) {
    notify(error.message, "error");
  }
}

async function renderActivityList(container, limit = 100) {
  container.replaceChildren();
  if (isServerMode()) {
    try {
      const body = await api("/api/admin/logs/activity");
      const events = (body.events || []).slice(0, limit);
      renderTable(container, [
        { label: "رویداد", className: "table-primary" },
        { label: "نوع" },
        { label: "کاربر" },
        { label: "زمان" }
      ], events.map((entry) => [
        `${entry.action}${entry.target ? ` · ${entry.target}` : ""}`,
        entry.kind === "publication" ? "انتشار" : "مدیریت",
        entry.actor_email,
        dateTimeLabel(entry.created_at)
      ]), "هنوز رویدادی در پایگاه داده ثبت نشده است.");
      return;
    } catch (error) {
      renderError(container, error.message);
      return;
    }
  }
  const entries = userData.getActivityLog().slice(0, limit);
  renderTable(container, [
    { label: "رویداد", className: "table-primary" },
    { label: "کاربر" },
    { label: "زمان" }
  ], entries.map((entry) => [
    `${entry.action}: ${entry.entity}`,
    entry.actor,
    dateTimeLabel(entry.happenedAt)
  ]), "در این مرورگر هنوز فعالیتی ثبت نشده است.");
}

function renderOverview() {
  const news = getCurrentNews();
  const recent = document.querySelector("#admin-recent-news");
  const latest = [...news].sort((a, b) =>
    Date.parse(b.collectedAt || b.date) - Date.parse(a.collectedAt || a.date)).slice(0, 5);
  renderTable(recent, [
    { label: "خبر", className: "table-primary" },
    { label: "منبع" },
    { label: "وضعیت" }
  ], latest.map((article) => [
    article.title,
    article.source,
    statusBadge(getNewsStatus(article))
  ]), "خبری برای نمایش وجود ندارد.");
  if (!isServerMode()) {
    renderTable(document.querySelector("#admin-recent-activity"), [
      { label: "فعالیت", className: "table-primary" },
      { label: "کاربر" },
      { label: "زمان" }
    ], userData.getActivityLog().slice(0, 5).map((entry) => [
      `${entry.action}: ${entry.entity}`,
      entry.actor,
      dateTimeLabel(entry.happenedAt)
    ]), "در این مرورگر هنوز فعالیتی ثبت نشده است.");
    const recentCollections = document.querySelector("#admin-recent-collections")
      || document.querySelector("#admin-collection-logs");
    if (recentCollections) renderEmpty(recentCollections, "گزارش گردآوری در حالت محلی در دسترس نیست.");
    updateStats(news);
    return;
  }
  loadServerOverview();
}

async function loadServerOverview() {
  const recentActivity = document.querySelector("#admin-recent-activity");
  const recentCollections = document.querySelector("#admin-recent-collections")
    || document.querySelector("#admin-collection-logs");
  const pending = node("div", "[height:34px] [border-radius:4px] [background:linear-gradient(90deg,_var(--surface-secondary),_color-mix(in_srgb,_var(--surface-secondary)_40%,_var(--surface)),_var(--surface-secondary))] [background-size:200%_100%] [animation:admin-shimmer_1.4s_ease_infinite] [@media(prefers-reduced-motion:reduce)]:[animation:none]", undefined, "admin-loading-row");
  recentActivity.replaceChildren(pending.cloneNode());
  recentCollections?.replaceChildren(pending.cloneNode());
  const [statsResult, healthResult, publicationsResult, collectionsResult] = await Promise.allSettled([
    api("/api/admin/stats"),
    api("/api/health"),
    api("/api/admin/logs/publications"),
    api("/api/admin/logs/collection")
  ]);
  if (statsResult.status === "fulfilled") {
    serverStats = statsResult.value;
    updateStats(getCurrentNews());
  } else {
    notify(statsResult.reason.message, "error");
  }
  if (healthResult.status === "fulfilled") {
    const health = healthResult.value;
    const processor = document.querySelector("#admin-processor");
    if (processor) {
      const tone = health.ok ? "success" : "error";
      processor.className = `status-badge status-${tone}`;
      processor.dataset.ui = "status-badge";
      processor.textContent = health.scheduler === "disabled" ? "زمان‌بند خاموش" : health.scheduler === "armed" ? "زمان‌بند آماده" : "در حال اجرا";
    }
    const queue = Object.entries(health.queue || {});
    const daily = document.querySelector("#admin-daily-stats");
    daily.replaceChildren();
    if (!queue.length) daily.append(node("p", "", "صف پردازش خالی است."));
    else queue.forEach(([status, count]) => {
      const item = node("p", "", `${STATUS_LABELS[status] || status}: ${formatNumber(count)}`);
      daily.append(item);
    });
  } else {
    const healthContainer = document.querySelector("#admin-health") || document.querySelector("#admin-daily-stats");
    if (healthContainer) renderError(healthContainer, healthResult.reason.message);
  }
  if (publicationsResult.status === "fulfilled") {
    const logs = publicationsResult.value.logs || [];
    renderTable(recentActivity, [
      { label: "رویداد", className: "table-primary" }, { label: "کاربر" }, { label: "زمان" }
    ], logs.slice(0, 5).map((entry) => [
      `${entry.action}${entry.to_status ? ` · ${STATUS_LABELS[entry.to_status] || entry.to_status}` : ""}`,
      entry.actor_email,
      dateTimeLabel(entry.created_at)
    ]), "هنوز رویدادی در پایگاه داده ثبت نشده است.");
  } else {
    renderError(recentActivity, publicationsResult.reason.message);
  }
  if (recentCollections && collectionsResult.status === "fulfilled") {
    const logs = collectionsResult.value.logs || [];
    renderTable(recentCollections, [
      { label: "منبع", className: "table-primary" }, { label: "نتیجه" }, { label: "خبر تازه" }, { label: "زمان" }
    ], logs.slice(0, 5).map((entry) => [
      entry.source_name || "منبع حذف‌شده",
      statusBadge(entry.status),
      formatNumber(entry.inserted_count),
      dateTimeLabel(entry.finished_at || entry.started_at)
    ]), "هنوز گردآوری‌ای ثبت نشده است.");
  } else if (recentCollections) {
    renderError(recentCollections, collectionsResult.reason.message);
  }
}

function currentCategoryConfiguration() {
  const config = userData.getCategoryConfiguration();
  if (!config.custom.length && !Object.keys(config.nameOverrides).length
    && !Object.keys(config.descriptionOverrides).length) {
    return createCategoryConfiguration(CATEGORIES);
  }
  return config;
}

function resetCategoryForm() {
  document.querySelector("#category-form").reset();
  document.querySelector("#category-id").value = "";
  document.querySelector("#category-form-title").textContent = "افزودن دسته‌بندی";
  document.querySelector("#save-category").textContent = "افزودن دسته‌بندی";
addUiState(document.querySelector("#cancel-category-edit"), "hidden");
}

function renderCategories() {
  const container = document.querySelector("#admin-category-list");
  container.replaceChildren();
  const categories = getManagedCategories(currentCategoryConfiguration(), CATEGORIES);
  categories.forEach((category) => {
    const item = node("article", "[display:flex] [align-items:center] [justify-content:space-between] [gap:12px] [padding:11px_0] [border-top:1px_solid_var(--border)]", undefined, "admin-category-item");
    const information = node("div", "[display:grid] [gap:3px] [font-size:12px]", undefined, "admin-news-details");
    const dependentCount = getCurrentNews().filter((article) => article.category === category.id).length;
    information.append(node("strong", "", category.name));
    information.append(node("span", "[color:var(--text-muted)] [margin:-6px_0_0] [font-size:10px] [font-size:13px]", `${dependentCount} خبر · ${category.description || (category.system ? "دستهٔ اصلی پروژه" : "دستهٔ محلی")}`, "muted small"));
    const actions = node("div", "[display:flex] [flex:0_0_auto] [gap:5px]", undefined, "admin-item-actions");
    const edit = node("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--text-secondary)] [background:var(--surface-secondary)] hover:[color:var(--text-primary)] hover:[background:var(--border)]", "ویرایش", "button button-quiet");
    edit.type = "button";
    edit.addEventListener("click", () => {
      document.querySelector("#category-id").value = category.id;
      document.querySelector("#category-name").value = category.name;
      document.querySelector("#category-description").value = category.description;
      document.querySelector("#category-form-title").textContent = "ویرایش دسته‌بندی";
      document.querySelector("#save-category").textContent = "ذخیرهٔ تغییرات";
removeUiState(document.querySelector("#cancel-category-edit"), "hidden");
      document.querySelector("#category-name").focus();
    });
    actions.append(edit);
    if (!category.system) {
      const remove = node("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_9%,_var(--surface))] hover:[background:color-mix(in_srgb,_var(--danger)_15%,_var(--surface))]", "حذف", "button button-danger");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        const active = getActiveStaff();
        if (!active) return;
        if (!hasPermission(active.role, PERMISSIONS.CATEGORIES_MANAGE)) {
          notify("نقش شما اجازهٔ مدیریت دسته‌بندی‌ها را ندارد.", "error");
          return;
        }
        if (!await confirmModal(`دستهٔ «${category.name}» حذف شود؟`)) return;
        try {
          const next = removeCategory(currentCategoryConfiguration(), category.id, getCurrentNews(), CATEGORIES);
          userData.saveCategoryConfiguration(next);
          let activityError = "";
          try { recordActivity("حذف دسته‌بندی", category.name); } catch (error) { activityError = error.message; }
          resetCategoryForm();
          populateCategories();
          renderCategories();
          renderList();
          notify(activityError ? `دسته حذف شد؛ ثبت گزارش ناموفق بود: ${activityError}` : "دسته‌بندی حذف شد.",
            activityError ? "error" : "success");
        } catch (error) {
          notify(error.message, "error");
        }
      });
      actions.append(remove);
    }
    item.append(information, actions);
    container.append(item);
  });
}

async function loadStaffAccounts() {
  if (!isServerMode()) return staffAuth.listStaffAccounts();
  const body = await api("/api/admin/staff");
  return body.staff.map((account) => ({ email: account.email, role: account.role, displayName: account.displayName }));
}

function renderStaff() {
  const container = document.querySelector("#admin-staff-list");
  container.replaceChildren(node("div", "[height:34px] [border-radius:4px] [background:linear-gradient(90deg,_var(--surface-secondary),_color-mix(in_srgb,_var(--surface-secondary)_40%,_var(--surface)),_var(--surface-secondary))] [background-size:200%_100%] [animation:admin-shimmer_1.4s_ease_infinite] [@media(prefers-reduced-motion:reduce)]:[animation:none]", undefined, "admin-loading-row"));
  loadStaffAccounts().then((accounts) => {
    const filtered = accounts.filter((account) => `${account.displayName || ""} ${account.email}`
      .toLocaleLowerCase().includes(staffSearchTerm));
    const rows = filtered.map((account) => {
      const actions = [];
    const isCurrent = account.email.toLowerCase() === currentStaff.email.toLowerCase();
      actions.push({
        label: "ویرایش حساب",
        disabled: isCurrent,
        onClick: () => openStaffDialog(account)
      });
      actions.push({
        label: "حذف حساب",
        danger: true,
        disabled: isCurrent,
        onClick: async () => {
          const active = getActiveStaff();
          if (!active || isCurrent || !await confirmModal(`حساب «${account.email}» حذف شود؟`)) return;
          if (isServerMode()) {
            api("/api/admin/staff", { method: "DELETE", body: JSON.stringify({ email: account.email }) })
              .then(() => {
                renderStaff();
                notify("حساب حذف شد.", "success");
              }).catch((error) => notify(error.message, "error"));
            return;
          }
          try {
            staffAuth.removeStaffAccount(account.email);
            renderStaff();
            notify("حساب حذف شد.", "success");
          } catch (error) {
            notify(error.message, "error");
          }
        }
      });
      const name = node("div", "table-primary", undefined, "table-primary");
      name.append(node("strong", "", account.displayName || "—"));
      if (isCurrent) name.append(node("small", "", "حساب فعال شما"));
      return [
        name,
        account.email,
        account.role === "admin" ? "مدیر اصلی" : "مدیر محتوا",
        actionMenu(actions, `عملیات حساب ${account.email}`)
      ];
    });
    renderTable(container, [
      { label: "نام", className: "table-primary" },
      { label: "ایمیل" },
      { label: "نقش" },
      { label: "عملیات", className: "table-actions-column" }
    ], rows, "حسابی با این جست‌وجو پیدا نشد.");
  }).catch((error) => {
    renderError(container, error.message);
  });
}

function openStaffDialog(account = null) {
  const dialog = document.querySelector("#staff-dialog");
  resetStaffForm();
  if (account) {
    document.querySelector("#staff-current-email").value = account.email;
    document.querySelector("#staff-account-email").value = account.email;
    document.querySelector("#staff-account-password").required = false;
    document.querySelector("#staff-account-role").value = account.role;
    document.querySelector("#staff-form-title").textContent = "ویرایش حساب";
  }
  const cancelEdit = document.querySelector("#cancel-staff-edit");
  if (cancelEdit) cancelEdit.hidden = !account;
  if (dialog) modalOf("#staff-dialog").show();
  document.querySelector("#staff-account-email").focus();
}

function renderPermissionMatrix() {
  const matrix = document.querySelector("#admin-permission-matrix tbody");
  if (!matrix) return;
  const groups = [
    ["داشبورد", [
      [PERMISSIONS.DASHBOARD_ACCESS, "دسترسی به نمای کلی"]
    ]],
    ["اخبار", [
      [PERMISSIONS.NEWS_CREATE, "ایجاد خبر"],
      [PERMISSIONS.NEWS_UPDATE, "ویرایش خبر"],
      [PERMISSIONS.NEWS_DELETE, "حذف خبر"],
      [PERMISSIONS.NEWS_PUBLISH, "انتشار و تغییر وضعیت"]
    ]],
    ["منابع", [
      [PERMISSIONS.SOURCES_MANAGE, "مدیریت منابع خبری"]
    ]],
    ["کارکنان و تنظیمات", [
      [PERMISSIONS.STAFF_MANAGE, "مدیریت کارکنان"],
      [PERMISSIONS.SETTINGS_MANAGE, "تغییر تنظیمات سایت"]
    ]],
    ["گزارش‌ها", [
      [PERMISSIONS.REPORTS_VIEW, "مشاهدهٔ گزارش‌های سامانه"],
      [PERMISSIONS.ACTIVITY_VIEW, "مشاهدهٔ رویدادهای مدیریتی"]
    ]]
  ];
  matrix.replaceChildren();
  groups.forEach(([group, permissions]) => {
    const heading = node("tr", "", undefined, "permission-group");
    const headingCell = node("th", "", group);
    headingCell.colSpan = 3;
    headingCell.scope = "colgroup";
    heading.append(headingCell);
    matrix.append(heading);
    permissions.forEach(([permission, label]) => {
      const row = node("tr");
      row.append(node("th", "", label));
      row.firstElementChild.scope = "row";
      ["admin", "manager"].forEach((role) => {
        const cell = node("td");
        const allowed = hasPermission(role, permission);
        const marker = node("span", "", allowed ? "دارد" : "ندارد", `permission-mark ${allowed ? "permission-allowed" : "permission-denied"}`);
        cell.append(marker);
        row.append(cell);
      });
      matrix.append(row);
    });
  });
}

function resetStaffForm() {
  document.querySelector("#staff-form").reset();
  document.querySelector("#staff-current-email").value = "";
  const password = document.querySelector("#staff-account-password");
  password.required = true;
  password.value = "";
  document.querySelector("#staff-form-title").textContent = "افزودن حساب";
  const cancelEdit = document.querySelector("#cancel-staff-edit");
  if (cancelEdit) cancelEdit.hidden = true;
}

async function loadSiteSettings() {
  if (isServerMode()) {
    const response = await api("/api/public/settings");
    return mergeSiteSettings(response.settings);
  }
  return userData.getSiteSettings();
}

async function renderSettings() {
  try {
    const settings = await loadSiteSettings();
    document.querySelector("#site-title").value = settings.title;
    document.querySelector("#site-description").value = settings.description;
  } catch (error) {
    notify(error.message, "error");
  }
}

function renderHomepageArticles(container, articles, emptyMessage) {
  if (!container) return;
  container.replaceChildren();
  if (!articles.length) {
    renderEmpty(container, emptyMessage);
    return;
  }
  articles.forEach((article) => {
    const item = node("article", "", undefined, "homepage-item");
    item.append(
      node("strong", "", article.title),
      node("small", "", `${categoryName(article.category)} · ${formatNumber(article.views ?? 0)} بازدید`)
    );
    const actions = node("div", "", undefined, "homepage-item-actions");
    const view = node("a", "button button-outline button-sm", "مشاهده در سایت");
    view.href = `article.html?id=${encodeURIComponent(article.id)}`;
    view.target = "_blank";
    view.rel = "noopener";
    const edit = node("button", "button button-quiet button-sm", "ویرایش");
    edit.type = "button";
    edit.addEventListener("click", () => openArticleForm(article));
    actions.append(view, edit);
    item.append(actions);
    container.append(item);
  });
}

async function renderHomepage() {
  const news = getCurrentNews();
  const picks = selectEditorPicks(news, 4);
  const pickIds = new Set(picks.map((article) => article.id));
  const latest = sortNewsByDate(getPublicNews(news).filter((article) => !pickIds.has(article.id)), "newest").slice(0, 8);
  const popular = [...getPublicNews(news)].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 6);
  renderHomepageArticles(document.querySelector("#admin-homepage-picks"), picks, "هنوز خبر منتشرشده‌ای برای این بخش نیست.");
  renderHomepageArticles(document.querySelector("#admin-homepage-latest"), latest, "خبر تازه‌ای بعد از انتخاب سردبیر باقی نمانده است.");
  renderHomepageArticles(document.querySelector("#admin-homepage-popular"), popular, "هنوز بازدیدی برای رتبه‌بندی ثبت نشده است.");
  const categories = document.querySelector("#admin-homepage-categories");
  if (categories) {
    categories.replaceChildren();
    getCategories().forEach((category) => {
      const count = getPublicNews(news).filter((article) => article.category === category.id).length;
      const item = node("article", "", undefined, "homepage-item");
      item.append(node("strong", "", category.name), node("small", "", `${formatNumber(count)} خبر منتشرشده`));
      categories.append(item);
    });
  }
  try {
    const settings = await loadSiteSettings();
    const canEdit = hasPermission(currentStaff.role, PERMISSIONS.SETTINGS_MANAGE);
    document.querySelector("#hero-title-input").value = settings.heroTitle;
    document.querySelector("#hero-accent-input").value = settings.heroAccent;
    document.querySelector("#hero-text-input").value = settings.heroText;
    document.querySelector("#newsletter-title-input").value = settings.newsletterTitle;
    document.querySelector("#newsletter-text-input").value = settings.newsletterText;
    ["#hero-title-input", "#hero-accent-input", "#hero-text-input", "#newsletter-title-input", "#newsletter-text-input"]
      .forEach((selector) => { document.querySelector(selector).disabled = !canEdit; });
    const saveButton = document.querySelector("#save-homepage-copy");
    if (saveButton) saveButton.hidden = !canEdit;
    const preview = document.querySelector("#admin-newsletter-preview");
    if (preview) {
      preview.replaceChildren(node("strong", "", settings.newsletterTitle), node("p", "", settings.newsletterText));
    }
  } catch (error) {
    notify(error.message, "error");
  }
}

async function renderUsers() {
  const container = document.querySelector("#admin-user-list");
  if (!container) return;
  const localUsers = authStore.getUsers().map((user) => ({
    name: user.name || [user.firstName, user.lastName].filter(Boolean).join(" ") || "—",
    email: user.email,
    source: "مرورگر",
    createdAt: user.createdAt
  }));
  let serverUsers = [];
  if (isServerMode()) {
    try {
      const response = await api("/api/admin/users");
      serverUsers = (response.users || []).map((user) => ({
        name: user.displayName || "—",
        email: user.email,
        source: "سرور",
        createdAt: user.createdAt
      }));
    } catch (error) {
      renderEmpty(container, error.message);
      return;
    }
  }
  const rows = [...serverUsers, ...localUsers];
  renderTable(container, [
    { label: "نام", className: "table-primary" },
    { label: "ایمیل" },
    { label: "محل حساب" },
    { label: "تاریخ عضویت" }
  ], rows.map((user) => [user.name, user.email, user.source, dateLabel(user.createdAt)]),
  "حساب کاربری عمومی ثبت نشده است.");
}

const viewPermissions = {
  categories: PERMISSIONS.CATEGORIES_MANAGE,
  users: PERMISSIONS.USERS_MANAGE,
  staff: PERMISSIONS.STAFF_MANAGE,
  settings: PERMISSIONS.SETTINGS_MANAGE,
  activity: PERMISSIONS.ACTIVITY_VIEW,
  sources: PERMISSIONS.SOURCES_MANAGE,
  reports: PERMISSIONS.REPORTS_VIEW
};

function renderLogList(container, rows, columns, values, emptyMessage) {
  renderTable(container, columns, rows.map(values), emptyMessage);
}

async function renderSources() {
  const container = document.querySelector("#admin-source-list");
  if (!container) return;
  if (!isServerMode()) {
    renderEmpty(container, "مدیریت منبع فقط در حالت سرور در دسترس است.");
    return;
  }
  container.replaceChildren(node("div", "[height:34px] [border-radius:4px] [background:linear-gradient(90deg,_var(--surface-secondary),_color-mix(in_srgb,_var(--surface-secondary)_40%,_var(--surface)),_var(--surface-secondary))] [background-size:200%_100%] [animation:admin-shimmer_1.4s_ease_infinite] [@media(prefers-reduced-motion:reduce)]:[animation:none]", undefined, "admin-loading-row"));
  let sources;
  try {
    ({ sources } = await api("/api/admin/sources"));
  } catch (error) {
    renderError(container, error.message);
    throw error;
  }
  const sourceCount = document.querySelector("#admin-source-count");
  if (sourceCount) sourceCount.textContent = `${formatNumber(sources.length)} منبع`;
  const rows = sources.map((source) => {
    const actions = [];
    actions.push({
      label: "آزمایش اتصال",
      onClick: () => api(`/api/admin/sources/${source.id}/test`, { method: "POST" })
        .then((result) => notify(`اتصال برقرار است. ${formatNumber(result.items)} مورد در خوراک دیده شد.`))
        .catch((error) => notify(error.message, "error"))
    });
    actions.push({
      label: "گردآوری اکنون",
      onClick: () => api(`/api/admin/sources/${source.id}/fetch`, { method: "POST" })
        .then(async (result) => {
          await reloadServerNews();
          renderList();
          renderOverview();
          renderSources();
          notify(`خبر تازه: ${formatNumber(result.inserted || 0)} · تکراری: ${formatNumber(result.duplicates || 0)}`);
        }).catch((error) => notify(error.message, "error"))
    });
    actions.push({
      label: source.enabled ? "غیرفعال‌کردن منبع" : "فعال‌کردن منبع",
      onClick: () => api(`/api/admin/sources/${source.id}/enabled`, {
        method: "POST",
        body: JSON.stringify({ enabled: !source.enabled })
      }).then(() => renderSources()).catch((error) => notify(error.message, "error"))
    });
    const name = node("div", "table-primary", undefined, "table-primary");
    name.append(node("strong", "", source.name));
    if (source.lastError) name.append(node("small", "", source.lastError));
    const url = node("a", "[max-width:240px] [overflow:hidden] [direction:ltr] [text-align:left] [text-overflow:ellipsis] [white-space:nowrap]", source.url, "table-url");
    url.href = source.url;
    url.target = "_blank";
    url.rel = "noopener noreferrer";
    url.title = source.url;
    return [
      name,
      source.kind.toUpperCase(),
      url,
      source.region === "iran" ? "ایران" : "بین‌المللی",
      statusBadge(source.enabled ? "success" : "error"),
      dateTimeLabel(source.lastFetchedAt),
      source.lastError ? statusBadge("error") : source.lastSuccessAt ? statusBadge("success") : "بدون دریافت",
      actionMenu(actions, `عملیات منبع ${source.name}`)
    ];
  });
  renderTable(container, [
    { label: "منبع", className: "table-primary" },
    { label: "نوع" },
    { label: "نشانی خوراک" },
    { label: "منطقه" },
    { label: "وضعیت" },
    { label: "آخرین دریافت" },
    { label: "آخرین نتیجه" },
    { label: "عملیات", className: "table-actions-column" }
  ], rows, "منبعی ثبت نشده است.");
}

async function renderReports() {
  if (!isServerMode()) return;
  const containers = [
    "#admin-collection-logs",
    "#admin-processing-logs",
    "#admin-publication-logs",
    "#admin-duplicate-logs"
  ].map((selector) => document.querySelector(selector));
  containers.forEach((container) => container.replaceChildren(node("div", "[height:34px] [border-radius:4px] [background:linear-gradient(90deg,_var(--surface-secondary),_color-mix(in_srgb,_var(--surface-secondary)_40%,_var(--surface)),_var(--surface-secondary))] [background-size:200%_100%] [animation:admin-shimmer_1.4s_ease_infinite] [@media(prefers-reduced-motion:reduce)]:[animation:none]", undefined, "admin-loading-row")));
  let collection;
  let processing;
  let publications;
  let duplicates;
  try {
    [collection, processing, publications, duplicates] = await Promise.all([
      api("/api/admin/logs/collection"),
      api("/api/admin/logs/processing"),
      api("/api/admin/logs/publications"),
      api("/api/admin/logs/duplicates")
    ]);
  } catch (error) {
    containers.forEach((container) => renderError(container, error.message));
    throw error;
  }
  const eventColumns = [
    { label: "منبع / خبر", className: "table-primary" },
    { label: "وضعیت" },
    { label: "زمان" },
    { label: "جزئیات" }
  ];
  renderLogList(document.querySelector("#admin-collection-logs"), collection.logs, eventColumns, (row) => [
    row.source_name || "منبع حذف‌شده",
    statusBadge(row.status),
    dateTimeLabel(row.finished_at || row.started_at),
    `${formatNumber(row.inserted_count)} خبر تازه · ${formatNumber(row.duplicate_count)} تکراری${row.message ? ` · ${row.message}` : ""}`
  ], "گزارش گردآوری وجود ندارد.");
  renderLogList(document.querySelector("#admin-processing-logs"), processing.jobs, [
    { label: "خبر", className: "table-primary" }, { label: "وضعیت" }, { label: "تلاش" }, { label: "جزئیات خطا" }
  ], (row) => [
    row.title,
    statusBadge(row.status),
    formatNumber(row.attempts),
    row.last_error || "—"
  ], "کار پردازشی وجود ندارد.");
  renderLogList(document.querySelector("#admin-publication-logs"), publications.logs, [
    { label: "عملیات", className: "table-primary" }, { label: "خبر" }, { label: "کاربر" }, { label: "زمان" }
  ], (row) => [
    row.action,
    row.article_id || "—",
    row.actor_email,
    dateTimeLabel(row.created_at)
  ], "گزارش انتشاری وجود ندارد.");
  renderLogList(document.querySelector("#admin-duplicate-logs"), duplicates.reports, [
    { label: "عنوان", className: "table-primary" }, { label: "علت" }, { label: "پیوند خبر" }, { label: "زمان" }
  ], (row) => [
    row.title,
    row.reason,
    row.matched_article_id || "—",
    dateTimeLabel(row.created_at)
  ], "خبر تکراری گزارش نشده است.");
}

function showAdminView(name, { updateHash = true } = {}) {
  const active = getActiveStaff();
  if (!active) return;
  if (!visibleAdminViews.has(name)) {
    notify("این بخش در منوی فعلی پنل در دسترس نیست.", "error");
    return;
  }
  const permission = viewPermissions[name];
  if (permission && !hasPermission(active.role, permission)) {
    notify("نقش شما به این بخش دسترسی ندارد.", "error");
    return;
  }
  const target = document.querySelector(`[data-admin-section="${name}"]`);
  if (!target) return;
  document.querySelectorAll("[data-admin-section]").forEach((section) => {
    section.hidden = section !== target;
  });
  const title = target.dataset.title || "مدیریت";
  const description = target.dataset.description || "";
  const currentTitle = document.querySelector("#admin-current-title");
  const pageTitle = document.querySelector("#admin-page-title");
  const pageDescription = document.querySelector("#admin-page-description");
  if (currentTitle) currentTitle.textContent = title;
  if (pageTitle) pageTitle.textContent = title;
  if (pageDescription) pageDescription.textContent = description;
  document.title = `${title} | داشبورد مدیر`;
  document.querySelectorAll(".admin-nav-link[data-admin-view], .bottom-item[data-admin-view]").forEach((button) => {
    if (button.dataset.adminView === name) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (updateHash && window.location.hash !== `#${name}`) window.history.replaceState(null, "", `#${name}`);
  if (name === "categories") renderCategories();
  if (name === "staff") {
    renderPermissionMatrix();
    renderStaff();
  }
  if (name === "settings") renderSettings();
  if (name === "homepage") renderHomepage();
  if (name === "users") renderUsers();
  if (name === "activity") renderActivityList(document.querySelector("#admin-activity-list"));
  if (name === "sources") renderSources().catch((error) => notify(error.message, "error"));
  if (name === "reports") renderReports().catch((error) => notify(error.message, "error"));
  if (name === "news") {
    const status = currentNewsPreset === "scheduled" ? "all" : currentNewsPreset;
    document.querySelector("#admin-status-filter").value = status;
    currentNewsPage = 1;
    renderList();
  }
  document.dispatchEvent(new CustomEvent("admin:viewchange", { detail: { name } }));
}

populateCategories();
form.addEventListener("input", renderPreview);
form.addEventListener("change", renderPreview);
form.addEventListener("submit", submitForm);
document.querySelector("#cancel-edit").addEventListener("click", () => {
  resetForm();
  showTab("tab-news-list");
});
document.querySelector("#restore-news").addEventListener("click", restoreSamples);
document.querySelector("#news-image-file").addEventListener("change", loadImageFile);
document.querySelector("#news-image-url").addEventListener("input", () => {
  selectedImage = "";
  document.querySelector("#news-image-status").textContent = "";
  renderPreview();
});
["#admin-search", "#admin-category-filter", "#admin-status-filter", "#admin-sort-order"]
  .forEach((selector) => {
    document.querySelector(selector).addEventListener("input", renderList);
    document.querySelector(selector).addEventListener("change", renderList);
  });
document.querySelectorAll("[data-admin-view]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.adminView === "news" && button.dataset.newsFilter) currentNewsPreset = button.dataset.newsFilter;
    showAdminView(button.dataset.adminView);
  });
});
document.querySelector("#admin-status-filter")?.addEventListener("change", (event) => {
  currentNewsPreset = event.currentTarget.value;
});
document.querySelectorAll("[data-open-admin-view]").forEach((button) => {
  button.addEventListener("click", () => showAdminView(button.dataset.openAdminView));
});
document.querySelectorAll("[data-open-article-form]").forEach((button) => {
  button.addEventListener("click", () => openArticleForm());
});
const globalSearch = document.querySelector("#admin-global-search");
globalSearch?.addEventListener("input", () => {
  document.querySelector("#admin-search").value = globalSearch.value;
  currentNewsPage = 1;
  showAdminView("news");
});
document.querySelector("#admin-search")?.addEventListener("input", (event) => {
  if (globalSearch) globalSearch.value = event.currentTarget.value;
});
globalSearch?.addEventListener("keydown", (event) => {
  if (event.key === "Enter") showAdminView("news");
});
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.defaultPrevented && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
    event.preventDefault();
    if (globalSearch) {
      globalSearch.focus();
    } else {
      showAdminView("news");
      document.querySelector("#admin-search")?.focus();
    }
  }
});
document.querySelector("#admin-page-size")?.addEventListener("change", () => {
  currentNewsPage = 1;
  renderList();
});
document.querySelector("#open-staff-dialog")?.addEventListener("click", () => openStaffDialog());
document.querySelector("#close-staff-dialog")?.addEventListener("click", () => modalOf("#staff-dialog").hide());
document.querySelector("#staff-search")?.addEventListener("input", (event) => {
  staffSearchTerm = event.currentTarget.value.trim().toLocaleLowerCase();
  renderStaff();
});
document.querySelector("#category-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.CATEGORIES_MANAGE)) {
    notify("نقش شما اجازهٔ مدیریت دسته‌بندی‌ها را ندارد.", "error");
    return;
  }
  const id = document.querySelector("#category-id").value;
  try {
    const config = currentCategoryConfiguration();
    const next = id
      ? updateCategory(config, id, document.querySelector("#category-name").value, document.querySelector("#category-description").value, CATEGORIES)
      : addCategory(config, document.querySelector("#category-name").value, document.querySelector("#category-description").value, CATEGORIES);
    userData.saveCategoryConfiguration(next);
    let activityError = "";
    try { recordActivity(id ? "ویرایش دسته‌بندی" : "افزودن دسته‌بندی", document.querySelector("#category-name").value.trim()); }
    catch (error) { activityError = error.message; }
    resetCategoryForm();
    populateCategories();
    renderCategories();
    renderList();
    notify(activityError ? `دسته ذخیره شد؛ ثبت گزارش ناموفق بود: ${activityError}` : "دسته‌بندی ذخیره شد.",
      activityError ? "error" : "success");
  } catch (error) {
    notify(error.message, "error");
  }
});
document.querySelector("#cancel-category-edit").addEventListener("click", resetCategoryForm);
document.querySelector("#source-form")?.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!isServerMode()) {
    notify("ذخیرهٔ منبع فقط روی سرور ممکن است.", "error");
    return;
  }
  api("/api/admin/sources", {
    method: "POST",
    body: JSON.stringify({
      name: document.querySelector("#source-name").value,
      url: document.querySelector("#source-url").value,
      region: document.querySelector("#source-region").value,
      categoryId: document.querySelector("#source-category").value,
      keywordFilter: document.querySelector("#source-keywords").checked,
      kind: "rss"
    })
  }).then(() => {
    event.currentTarget.reset();
    notify("منبع ذخیره شد.");
    return renderSources();
  }).catch((error) => notify(error.message, "error"));
});
document.querySelector("#collect-all")?.addEventListener("click", () => {
  if (!isServerMode()) {
    notify("گردآوری فقط روی سرور انجام می‌شود.", "error");
    return;
  }
  notify("گردآوری شروع شد.");
  api("/api/admin/collection/run", { method: "POST" }).then(async () => {
    await reloadServerNews();
    renderList();
    renderOverview();
    notify("گردآوری تمام شد.");
  }).catch((error) => notify(error.message, "error"));
});
document.querySelector("#staff-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.STAFF_MANAGE)) {
    notify("نقش شما اجازهٔ مدیریت کارکنان را ندارد.", "error");
    return;
  }
  const existingEmail = document.querySelector("#staff-current-email").value;
  const email = document.querySelector("#staff-account-email").value;
  const role = document.querySelector("#staff-account-role").value;
  const password = document.querySelector("#staff-account-password").value;
  if (existingEmail && existingEmail.toLowerCase() === currentStaff.email.toLowerCase()) {
    notify("برای جلوگیری از قطع نشست، حساب جاری از این بخش تغییر نمی‌کند.", "error");
    return;
  }
  const submitButton = event.currentTarget.querySelector("[type='submit']");
  submitButton.disabled = true;
  const done = () => {
    submitButton.disabled = false;
    resetStaffForm();
    modalOf("#staff-dialog").hide();
    renderStaff();
    notify("حساب ذخیره شد.", "success");
  };
  if (isServerMode()) {
    const request = existingEmail
      ? api("/api/admin/staff", { method: "PUT", body: JSON.stringify({ existingEmail, email, password, role }) })
      : api("/api/admin/staff", { method: "POST", body: JSON.stringify({ email, password, role }) });
    request.then(done).catch((error) => {
      submitButton.disabled = false;
      notify(error.message, "error");
    });
    return;
  }
  try {
    staffAuth.upsertStaffAccount({ existingEmail, email, password, role });
    done();
  } catch (error) {
    submitButton.disabled = false;
    notify(error.message, "error");
  }
});
document.querySelector("#cancel-staff-edit").addEventListener("click", () => {
  resetStaffForm();
  modalOf("#staff-dialog").hide();
});
document.querySelector("#homepage-copy-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.SETTINGS_MANAGE)) {
    notify("نقش شما اجازهٔ تغییر متن صفحه اصلی را ندارد.", "error");
    return;
  }
  const payload = {
    heroTitle: document.querySelector("#hero-title-input").value,
    heroAccent: document.querySelector("#hero-accent-input").value,
    heroText: document.querySelector("#hero-text-input").value,
    newsletterTitle: document.querySelector("#newsletter-title-input").value,
    newsletterText: document.querySelector("#newsletter-text-input").value
  };
  try {
    const current = await loadSiteSettings();
    const settings = isServerMode()
      ? (await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ ...current, ...payload }) })).settings
      : userData.saveSiteSettings({ ...current, ...payload });
    globalThis.__AI_RADAR_SETTINGS = mergeSiteSettings(settings);
    applySiteSettings();
    await renderHomepage();
    notify("متن صفحه اصلی ذخیره شد.", "info");
  } catch (error) {
    notify(error.message, "error");
  }
});
document.querySelector("#site-settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.SETTINGS_MANAGE)) {
    notify("نقش شما اجازهٔ تغییر تنظیمات را ندارد.", "error");
    return;
  }
  if (isServerMode()) {
    const settings = {
      title: document.querySelector("#site-title").value,
      description: document.querySelector("#site-description").value
    };
    api("/api/admin/settings", { method: "PUT", body: JSON.stringify(settings) })
      .then((saved) => {
        globalThis.__AI_RADAR_SETTINGS = saved.settings;
        applySiteSettings();
        notify("تنظیمات سایت ذخیره شد.", "success");
      }).catch((error) => notify(error.message, "error"));
    return;
  }
  try {
    const settings = userData.saveSiteSettings({
      title: document.querySelector("#site-title").value,
      description: document.querySelector("#site-description").value
    });
    applySiteSettings();
    let activityError = "";
    try { recordActivity("ویرایش تنظیمات سایت", settings.title); } catch (error) { activityError = error.message; }
    notify(activityError ? `تنظیمات ذخیره شد؛ ثبت گزارش ناموفق بود: ${activityError}` : "تنظیمات سایت ذخیره شد.",
      activityError ? "error" : "success");
  } catch (error) {
    notify(error.message, "error");
  }
});
document.querySelector("#staff-logout").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await staffAuth.signOut();
    window.location.replace("admin-login.html");
  } catch (error) {
    document.querySelector("main").inert = true;
    notify(error.message, "error");
    window.setTimeout(() => window.location.replace("admin-login.html"), 1200);
  }
});
resetForm();
renderList();
renderOverview();
function openViewFromHash() {
  const name = window.location.hash.slice(1);
  if (!name || !visibleAdminViews.has(name) || !document.querySelector(`[data-admin-section="${name}"]`)) return;
  const permission = viewPermissions[name];
  if (permission && !hasPermission(currentStaff.role, permission)) return;
  showAdminView(name, { updateHash: false });
}
openViewFromHash();
window.addEventListener("hashchange", openViewFromHash);
onExternalNewsChange(() => {
  renderList();
  renderOverview();
  if (!document.querySelector("#admin-view-categories").hidden) renderCategories();
  if (!document.querySelector("#admin-view-homepage")?.hidden) renderHomepage();
  notify("خبرها در تب دیگری تغییر کرد و فهرست به‌روز شد.");
});
function showAdminTheme() {
  const dark = document.documentElement.dataset.theme === "dark";
  const button = document.querySelector("#admin-theme");
  button.querySelector("use").setAttribute("href", dark ? "#i-sun" : "#i-moon");
  button.title = dark ? "حالت روشن" : "حالت تاریک";
  button.setAttribute("aria-label", button.title);
  document.documentElement.dataset.bsTheme = dark ? "dark" : "light";
}
document.querySelector("#admin-theme")?.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("ai-radar-theme-v1", JSON.stringify(next));
  showAdminTheme();
});
if (document.querySelector("#admin-theme")) showAdminTheme();

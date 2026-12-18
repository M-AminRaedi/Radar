import { addUtilityClass, removeUtilityClass } from "./tailwind-utilities.js";
import {
  CATEGORIES, categoryName, filterAdminNews, formatNumber, getCategories, getNewsStatus, isValidImageSource, loadAdminNews, validateNews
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
  : "مدیر محتوا · مدیریت و انتشار خبرها، گزارش‌ها و رویدادهای تحریریه.";
document.querySelectorAll("[data-admin-view]").forEach((item) => {
  item.hidden = !visibleAdminViews.has(item.dataset.adminView);
});
document.querySelectorAll("[data-open-admin-view]").forEach((item) => {
  item.hidden = !visibleAdminViews.has(item.dataset.openAdminView);
});
if (!hasPermission(currentStaff.role, PERMISSIONS.NEWS_RESET) || isServerMode()) {
addUtilityClass(document.querySelector("#restore-news"), "hidden", "[display:none]");
}
if (isServerMode()) {
  document.querySelectorAll("[data-local-only]").forEach((item) => { item.hidden = true; });
  const notice = document.querySelector("[data-ui~='admin-notice']");
  if (notice) notice.textContent = "اطلاعات مدیریتی سرور از پایگاه SQLite خوانده می‌شود؛ دسترسی‌ها در هر درخواست سمت سرور بررسی می‌شوند.";
  staffRoleLabel.textContent = currentStaff.role === "admin" ? "مدیر اصلی · سرور" : "مدیر محتوا · سرور";
}
document.querySelectorAll("[data-permission]").forEach((item) => {
  if (!hasPermission(currentStaff.role, item.dataset.permission)) item.hidden = true;
});

function node(tag, className, text, markers = "") {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (markers) result.dataset.ui = markers;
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
      if (columns[index]?.className) cell.className = columns[index].className;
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
  const statusStyles = {
    published: ["منتشرشده", "[color:var(--success)] [background:color-mix(in_srgb,_var(--success)_10%,_var(--surface))]"],
    pending_review: ["در انتظار بررسی", "[color:var(--warning)] [background:color-mix(in_srgb,_var(--warning)_11%,_var(--surface))]"],
    draft: ["پیش‌نویس", "[color:var(--text-muted)] [background:var(--surface-secondary)]"],
    rejected: ["ردشده", "[color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_9%,_var(--surface))]"],
    processing: ["در حال پردازش", "[color:var(--info)] [background:color-mix(in_srgb,_var(--info)_9%,_var(--surface))]"],
    pending_processing: ["در انتظار پردازش", "[color:var(--info)] [background:color-mix(in_srgb,_var(--info)_9%,_var(--surface))]"],
    scheduled: ["زمان‌بندی‌شده", "[color:var(--info)] [background:color-mix(in_srgb,_var(--info)_9%,_var(--surface))]"],
    fetched: ["دریافت‌شده", "[color:var(--info)] [background:color-mix(in_srgb,_var(--info)_9%,_var(--surface))]"],
    approved: ["تأییدشده", "[color:var(--info)] [background:color-mix(in_srgb,_var(--info)_9%,_var(--surface))]"],
    failed: ["ناموفق", "[color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_9%,_var(--surface))]"],
    success: ["موفق", "[color:var(--success)] [background:color-mix(in_srgb,_var(--success)_10%,_var(--surface))]"],
    error: ["خطا", "[color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_9%,_var(--surface))]"],
    running: ["در حال اجرا", "[color:var(--info)] [background:color-mix(in_srgb,_var(--info)_9%,_var(--surface))]"],
    pending: ["در صف", "[color:var(--warning)] [background:color-mix(in_srgb,_var(--warning)_11%,_var(--surface))]"],
    done: ["انجام‌شده", "[color:var(--success)] [background:color-mix(in_srgb,_var(--success)_10%,_var(--surface))]"]
  };
  const [label, style] = statusStyles[status] || [status || "نامشخص", "[color:var(--text-muted)] [background:var(--surface-secondary)]"];
  return node("span", `[display:inline-flex] [align-items:center] [gap:5px] [padding:3px_8px] [border-radius:999px] [font-size:10px] [font-weight:700] [white-space:nowrap] ${style}`, label, "status-badge");
}

function actionMenu(actions, label = "عملیات") {
  const details = node("details", "[position:relative] [display:none] [min-width:34px] [padding:3px_8px] [border:1px_solid_var(--border)] [border-radius:5px] [color:var(--text-secondary)] [list-style:none] [cursor:pointer] [content:\"•••\"] [letter-spacing:1px]", undefined, "table-actions");
  const summary = node("summary", "", "عملیات");
  summary.setAttribute("aria-label", label);
  const menu = node("div", "[position:absolute] [z-index:12] [inset-inline-end:0] [top:calc(100%_+_4px)] [min-width:150px] [display:grid] [gap:2px] [padding:5px] [border:1px_solid_var(--border)] [border-radius:7px] [background:var(--surface)] [box-shadow:var(--shadow-md)]", undefined, "table-actions-menu");
  actions.forEach(({ label: actionLabel, onClick, danger = false, disabled = false }) => {
    const button = node("button", `[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px]${danger ? "button-danger" : "button-quiet"}`, actionLabel, "button");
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

const notify = showToast;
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
  if (serverStats) {
    setText("#admin-total", formatNumber(serverStats.total));
    setText("#admin-published", formatNumber(serverStats.published));
    setText("#admin-pending", formatNumber(serverStats.pendingReview));
    setText("#admin-drafts", formatNumber(serverStats.drafts));
    setText("#admin-rejected", formatNumber(serverStats.rejected));
    setText("#admin-failed", formatNumber(serverStats.failed));
    setText("#admin-sources", formatNumber(serverStats.activeSources));
    setText("#admin-collected-today", `امروز: ${formatNumber(serverStats.collectedToday)}`);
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

function renderList() {
  const news = getCurrentNews();
  updateStats(news);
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
    const title = node("div", "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]", undefined, "table-primary");
    title.append(node("strong", "", article.title));
    const context = [article.originalTitle, article.reviewNote, article.duplicateOf ? "تکراری؛ انتشار مسدود است" : ""]
      .filter(Boolean).join(" · ");
    if (context) title.append(node("small", "", context));
    const actions = [];
    actions.push({ label: "ویرایش خبر", onClick: () => openArticleForm(article) });
    if (hasPermission(currentStaff.role, PERMISSIONS.NEWS_PUBLISH)) {
      actions.push({
        label: status === "published" ? "انتقال به پیش‌نویس" : "انتشار",
        onClick: () => changeNewsStatus(article, status === "published" ? "draft" : "published")
      });
      if (isServerMode() && ["pending_review", "approved", "draft"].includes(status)) {
        actions.push({ label: "زمان‌بندی انتشار", onClick: () => scheduleArticle(article) });
        actions.push({ label: "تأیید بدون انتشار", onClick: () => changeNewsStatus(article, "approved") });
        actions.push({ label: "رد خبر", onClick: () => changeNewsStatus(article, "rejected") });
      }
      if (isServerMode() && article.duplicateOf) {
        actions.push({
          label: "رفع نشان تکراری",
          onClick: () => api(`/api/admin/articles/${article.id}/duplicate/clear`, { method: "POST" })
            .then(async () => {
              await reloadServerNews();
              renderList();
              notify("تعارض تکرار برداشته شد. خبر هنوز منتشر نشده است.");
            }).catch((error) => notify(error.message, "error"))
        });
      }
      if (isServerMode() && status === "failed") {
        actions.push({ label: "تلاش دوباره", onClick: () => retryServerArticle(article.id) });
      }
    }
    if (hasPermission(staffAuth.getStaffUser()?.role, PERMISSIONS.NEWS_DELETE)) {
      actions.push({ label: "حذف خبر", danger: true, onClick: () => deleteNews(article.id) });
    }
    return [
      title,
      article.source,
      categoryName(article.category),
      statusBadge(scheduled ? "scheduled" : status),
      scheduled ? dateTimeLabel(article.scheduledAt) : dateLabel(article.date),
      dateLabel(article.collectedAt),
      actionMenu(actions, `عملیات خبر ${article.title}`)
    ];
  });
  renderTable(list, [
    { label: "عنوان و بازبینی", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
    { label: "منبع" },
    { label: "دسته" },
    { label: "وضعیت" },
    { label: "تاریخ انتشار" },
    { label: "ثبت در سامانه" },
    { label: "عملیات", className: "[min-width:64px] [text-align:center]" }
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
  if (status === "published" && !window.confirm(`خبر «${article.title}» منتشر شود؟`)) return;
  if (status === "rejected" && !window.confirm(`خبر «${article.title}» رد شود؟`)) return;
  if (isServerMode()) {
    api(`/api/admin/articles/${encodeURIComponent(article.id)}/status`, {
      method: "POST",
      body: JSON.stringify({ status })
    }).then(async () => {
      await reloadServerNews();
      renderList();
      renderOverview();
      notify("وضعیت خبر به‌روز شد.");
    }).catch((error) => notify(error.message, "error"));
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
    activityError ? "error" : "success");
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
removeUtilityClass(document.querySelector("#cancel-edit"), "hidden", "[display:none]");
  renderPreview();
  document.querySelector("#news-title").focus();
  document.querySelector("#news-form-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function openArticleForm(article = null) {
  const permission = article ? PERMISSIONS.NEWS_UPDATE : PERMISSIONS.NEWS_CREATE;
  if (!hasPermission(getActiveStaff()?.role, permission)) {
    notify("نقش شما اجازهٔ این عملیات را نمی‌دهد.", "error");
    return;
  }
  showAdminView("news");
  if (article) fillForm(article);
  else {
    resetForm();
    document.querySelector("#news-form-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector("#news-title").focus();
  }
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
addUtilityClass(document.querySelector("#cancel-edit"), "hidden", "[display:none]");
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
      renderList();
      renderOverview();
      notify(id ? "تغییرات خبر در سرور ذخیره شد." : "خبر در سرور ذخیره شد.");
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
    renderList();
    renderOverview();
    const featuredCount = updated.filter((item) => item.featured && getNewsStatus(item) === "published").length;
    const saveMessage = featuredCount > 4
      ? `${id ? "تغییرات ذخیره شد" : "خبر ذخیره شد"}؛ فقط ۴ خبر ویژه در صفحه اصلی نمایش داده می‌شود.`
      : id ? "تغییرات خبر ذخیره شد." : status === "published" ? "خبر منتشر شد." : "پیش‌نویس خبر ذخیره شد.";
    notify(activityError ? `${saveMessage} ثبت گزارش ناموفق بود: ${activityError}` : saveMessage,
      activityError ? "error" : "success");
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

function deleteNews(id) {
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.NEWS_DELETE)) {
    notify("نقش شما اجازهٔ حذف خبر را نمی‌دهد.", "error");
    return;
  }
  const article = getCurrentNews().find((item) => item.id === id);
  if (!article || !window.confirm(`خبر «${article.title}» حذف شود؟`)) return;
  if (isServerMode()) {
    api(`/api/admin/articles/${encodeURIComponent(id)}`, { method: "DELETE" }).then(async () => {
      await reloadServerNews();
      resetForm();
      renderList();
      renderOverview();
      notify("خبر از پایگاه داده حذف شد.");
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
      activityError ? "error" : "success");
  } catch (error) {
    notify(error.message, "error");
  }
}

function restoreSamples() {
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.NEWS_RESET)) {
    notify("بازگردانی خبرها فقط برای مدیر اصلی مجاز است.", "error");
    return;
  }
  if (!window.confirm("همه تغییرات محلی حذف و ۲۰ خبر نمونه بازگردانده شوند؟")) return;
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
        { label: "رویداد", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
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
    { label: "رویداد", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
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
    { label: "خبر", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
    { label: "منبع" },
    { label: "وضعیت" }
  ], latest.map((article) => [
    article.title,
    article.source,
    statusBadge(getNewsStatus(article))
  ]), "خبری برای نمایش وجود ندارد.");
  if (!isServerMode()) {
    renderTable(document.querySelector("#admin-recent-activity"), [
      { label: "فعالیت", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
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
    renderError(document.querySelector("[data-ui~='admin-stats']"), statsResult.reason.message);
  }
  if (healthResult.status === "fulfilled") {
    const health = healthResult.value;
    const processor = document.querySelector("#admin-processor");
    if (processor) {
      processor.className = `[display:inline-flex] [align-items:center] [gap:5px] [padding:3px_8px] [border-radius:999px] [font-size:10px] [font-weight:700] [white-space:nowrap] ${health.ok ? "[color:var(--success)] [background:color-mix(in_srgb,_var(--success)_10%,_var(--surface))]" : "[color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_9%,_var(--surface))]"}`;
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
      { label: "رویداد", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" }, { label: "کاربر" }, { label: "زمان" }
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
      { label: "منبع", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" }, { label: "نتیجه" }, { label: "خبر تازه" }, { label: "زمان" }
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
addUtilityClass(document.querySelector("#cancel-category-edit"), "hidden", "[display:none]");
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
removeUtilityClass(document.querySelector("#cancel-category-edit"), "hidden", "[display:none]");
      document.querySelector("#category-name").focus();
    });
    actions.append(edit);
    if (!category.system) {
      const remove = node("button", "[min-height:31px] [display:inline-flex] [align-items:center] [justify-content:flex-start] [gap:8px] [padding:4px_8px] [border:1px_solid_transparent] [border-radius:var(--radius-sm)] [font-size:10px] [font-weight:700] [line-height:1.4] [transition:color_.16s_ease,_background-color_.16s_ease,_border-color_.16s_ease] hover:[filter:brightness(.97)] active:[transform:translateY(1px)] [flex:0_0_auto] [text-align:right] [@media(max-width:480px)]:[min-height:33px] [@media(max-width:480px)]:[padding:5px_8px] [@media(max-width:480px)]:[font-size:10px] [color:var(--danger)] [background:color-mix(in_srgb,_var(--danger)_9%,_var(--surface))] hover:[background:color-mix(in_srgb,_var(--danger)_15%,_var(--surface))]", "حذف", "button button-danger");
      remove.type = "button";
      remove.addEventListener("click", () => {
        const active = getActiveStaff();
        if (!active) return;
        if (!hasPermission(active.role, PERMISSIONS.CATEGORIES_MANAGE)) {
          notify("نقش شما اجازهٔ مدیریت دسته‌بندی‌ها را ندارد.", "error");
          return;
        }
        if (!window.confirm(`دستهٔ «${category.name}» حذف شود؟`)) return;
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
        onClick: () => {
          const active = getActiveStaff();
          if (!active || isCurrent || !window.confirm(`حساب «${account.email}» حذف شود؟`)) return;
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
      const name = node("div", "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]", undefined, "table-primary");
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
      { label: "نام", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
      { label: "ایمیل" },
      { label: "نقش" },
      { label: "عملیات", className: "[min-width:64px] [text-align:center]" }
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
  if (dialog && !dialog.open) dialog.showModal();
  document.querySelector("#staff-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
        const marker = node("span", `[display:inline-flex] [align-items:center] [gap:5px] [content:"—"]${allowed ? "permission-allowed" : "permission-denied"}`, allowed ? "دارد" : "ندارد", "permission-mark");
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

async function renderSettings() {
  if (isServerMode()) {
    try {
      const response = await api("/api/public/settings");
      document.querySelector("#site-title").value = response.settings.title;
      document.querySelector("#site-description").value = response.settings.description;
    } catch (error) {
      notify(error.message, "error");
    }
    return;
  }
  const settings = userData.getSiteSettings();
  document.querySelector("#site-title").value = settings.title;
  document.querySelector("#site-description").value = settings.description;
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
    const name = node("div", "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]", undefined, "table-primary");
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
    { label: "منبع", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
    { label: "نوع" },
    { label: "نشانی خوراک" },
    { label: "منطقه" },
    { label: "وضعیت" },
    { label: "آخرین دریافت" },
    { label: "آخرین نتیجه" },
    { label: "عملیات", className: "[min-width:64px] [text-align:center]" }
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
    { label: "منبع / خبر", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" },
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
    { label: "خبر", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" }, { label: "وضعیت" }, { label: "تلاش" }, { label: "جزئیات خطا" }
  ], (row) => [
    row.title,
    statusBadge(row.status),
    formatNumber(row.attempts),
    row.last_error || "—"
  ], "کار پردازشی وجود ندارد.");
  renderLogList(document.querySelector("#admin-publication-logs"), publications.logs, [
    { label: "عملیات", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" }, { label: "خبر" }, { label: "کاربر" }, { label: "زمان" }
  ], (row) => [
    row.action,
    row.article_id || "—",
    row.actor_email,
    dateTimeLabel(row.created_at)
  ], "گزارش انتشاری وجود ندارد.");
  renderLogList(document.querySelector("#admin-duplicate-logs"), duplicates.reports, [
    { label: "عنوان", className: "[min-width:180px] [max-width:350px] [color:var(--text-muted)] [font-weight:450] [display:block] [overflow:hidden] [text-overflow:ellipsis] [font-size:10px]" }, { label: "علت" }, { label: "پیوند خبر" }, { label: "زمان" }
  ], (row) => [
    row.title,
    row.reason,
    row.matched_article_id || "—",
    dateTimeLabel(row.created_at)
  ], "خبر تکراری گزارش نشده است.");
}

function showAdminView(name) {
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
  document.querySelectorAll("[data-admin-section]").forEach((section) => {
    section.hidden = section.dataset.adminSection !== name;
  });
  const titleMap = {
    overview: ["نمای کلی", "وضعیت خبرها و فعالیت‌های تحریریه در یک نگاه."],
    news: ["مدیریت خبرها", "فهرست، بازبینی و انتشار محتوای تحریریه."],
    sources: ["منابع خبری", "مدیریت خوراک‌ها و دریافت خبر از منابع ثبت‌شده."],
    reports: ["گزارش‌های سامانه", "وضعیت واقعی دریافت، پردازش، انتشار و تکراری‌ها."],
    activity: ["رویدادهای مدیریتی", "عملیات ثبت‌شده در پایگاه داده."],
    staff: ["کارکنان و نقش‌ها", "مدیریت حساب کارکنان و مشاهدهٔ مجوزهای مؤثر."],
    settings: ["تنظیمات سایت", "ویرایش عنوان و توضیحات عمومی وب‌سایت."]
  };
  const [title, description] = titleMap[name] || ["مدیریت", ""];
  const currentTitle = document.querySelector("#admin-current-title");
  const pageTitle = document.querySelector("#admin-page-title");
  const pageDescription = document.querySelector("#admin-page-description");
  if (currentTitle) currentTitle.textContent = title;
  if (pageTitle) pageTitle.textContent = title;
  if (pageDescription) pageDescription.textContent = description;
  document.querySelectorAll("[data-admin-view]").forEach((button) => {
    const active = button.dataset.adminView === name;
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (name === "categories") renderCategories();
  if (name === "staff") {
    renderPermissionMatrix();
    renderStaff();
  }
  if (name === "settings") renderSettings();
  if (name === "activity") renderActivityList(document.querySelector("#admin-activity-list"));
  if (name === "sources") renderSources().catch((error) => notify(error.message, "error"));
  if (name === "reports") renderReports().catch((error) => notify(error.message, "error"));
  if (name === "news") {
    const status = currentNewsPreset === "scheduled" ? "all" : currentNewsPreset;
    document.querySelector("#admin-status-filter").value = status;
    currentNewsPage = 1;
    renderList();
  }
}

populateCategories();
form.addEventListener("input", renderPreview);
form.addEventListener("change", renderPreview);
form.addEventListener("submit", submitForm);
document.querySelector("#cancel-edit").addEventListener("click", resetForm);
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
    if (button.dataset.adminView === "news") currentNewsPreset = button.dataset.newsFilter || "all";
    showAdminView(button.dataset.adminView);
  });
});
document.querySelectorAll("[data-open-admin-view]").forEach((button) => {
  button.addEventListener("click", () => showAdminView(button.dataset.openAdminView));
});
document.querySelector("[data-open-article-form]")?.addEventListener("click", () => openArticleForm());
const globalSearch = document.querySelector("#admin-global-search");
globalSearch?.addEventListener("input", () => {
  document.querySelector("#admin-search").value = globalSearch.value;
  currentNewsPage = 1;
  showAdminView("news");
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
document.querySelector("#close-staff-dialog")?.addEventListener("click", () => document.querySelector("#staff-dialog")?.close());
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
    document.querySelector("#staff-dialog")?.close();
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
  document.querySelector("#staff-dialog")?.close();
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
onExternalNewsChange(() => {
  renderList();
  renderOverview();
  if (!document.querySelector("#admin-view-categories").hidden) renderCategories();
  notify("خبرها در تب دیگری تغییر کرد و فهرست به‌روز شد.");
});

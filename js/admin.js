import {
  CATEGORIES, categoryName, filterAdminNews, getCategories, getNewsStatus, isValidImageSource, validateNews
} from "./news.js";
import {
  addCategory, createCategoryConfiguration, getManagedCategories, removeCategory, updateCategory
} from "./category-manager.js";
import { removeNewsRecord, saveNewsRecord, setNewsStatus } from "./cms.js";
import { getFavorites, saveFavorites } from "./storage.js";
import { staffAuth } from "./staff-auth.js";
import { hasPermission, PERMISSIONS } from "./permissions.js";
import {
  applySiteSettings, getCurrentNews, onExternalNewsChange, renderNewsCardPreview, replaceNews,
  restoreSampleNews, showToast
} from "./app.js";
import { userData } from "./user-data.js";

const form = document.querySelector("#news-form");
const list = document.querySelector("#admin-news-list");
const preview = document.querySelector("#news-preview");
let selectedImage = "";
const currentStaff = staffAuth.getStaffUser();
if (!currentStaff) throw new Error("نشست آزمایشی مدیر منقضی شده است.");
document.querySelector("#staff-role-label").textContent =
  currentStaff.role === "admin" ? "مدیر اصلی · محلی" : "مدیر محتوا · محلی";
document.querySelector("#staff-identity").textContent = currentStaff.email;
if (!hasPermission(currentStaff.role, PERMISSIONS.NEWS_RESET)) {
  document.querySelector("#restore-news").classList.add("hidden");
}
document.querySelectorAll("[data-permission]").forEach((item) => {
  if (!hasPermission(currentStaff.role, item.dataset.permission)) item.hidden = true;
});

function node(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

const notify = showToast;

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
  filter.firstElementChild.value = "all";
  getCategories().forEach((category) => {
    const option = node("option", "", category.name);
    option.value = category.id;
    select.append(option);
    filter.append(option.cloneNode(true));
  });
}

function updateStats(news) {
  const published = news.filter((article) => getNewsStatus(article) === "published").length;
  const categoryIds = new Set(getCategories().map((category) => category.id));
  document.querySelector("#admin-total").textContent = String(news.length);
  document.querySelector("#admin-published").textContent = String(published);
  document.querySelector("#admin-drafts").textContent = String(news.length - published);
  document.querySelector("#admin-categorized").textContent =
    String(news.filter((article) => categoryIds.has(article.category)).length);
  document.querySelector("#admin-user-count").textContent = "—";
}

function renderList() {
  const news = getCurrentNews();
  updateStats(news);
  list.replaceChildren();
  const visibleNews = filterAdminNews(news, {
    query: document.querySelector("#admin-search").value,
    category: document.querySelector("#admin-category-filter").value,
    status: document.querySelector("#admin-status-filter").value,
    order: document.querySelector("#admin-sort-order").value
  });
  if (!visibleNews.length) {
    list.append(node("p", "muted", news.length ? "خبری با این فیلترها پیدا نشد." : "هنوز خبری ثبت نشده است."));
    return;
  }
  visibleNews.forEach((article) => {
    const item = node("article", "admin-news-item");
    const details = node("div", "admin-news-details");
    details.append(node("strong", "", article.title));
    const status = getNewsStatus(article);
    const statusLabel = status === "published" ? "منتشرشده" : "پیش‌نویس";
    details.append(node("span", "muted small", `${categoryName(article.category)} · ${article.date} · ${statusLabel}${article.featured ? " · ویژه" : ""}`));
    const actions = node("div", "admin-item-actions");
    const edit = node("button", "button button-quiet", "ویرایش");
    edit.type = "button";
    edit.addEventListener("click", () => fillForm(article));
    actions.append(edit);
    if (hasPermission(currentStaff.role, PERMISSIONS.NEWS_PUBLISH)) {
      const publish = node("button", "button button-outline", status === "published" ? "انتقال به پیش‌نویس" : "انتشار");
      publish.type = "button";
      publish.addEventListener("click", () => changeNewsStatus(article, status === "published" ? "draft" : "published"));
      actions.append(publish);
    }
    if (hasPermission(staffAuth.getStaffUser()?.role, PERMISSIONS.NEWS_DELETE)) {
      const remove = node("button", "button button-danger", "حذف");
      remove.type = "button";
      remove.addEventListener("click", () => deleteNews(article.id));
      actions.append(remove);
    }
    item.append(details, actions);
    list.append(item);
  });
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

function changeNewsStatus(article, status) {
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.NEWS_PUBLISH)) {
    notify("نقش شما اجازهٔ تغییر وضعیت انتشار را نمی‌دهد.", "error");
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
  document.querySelector("#form-title").textContent = "ویرایش خبر";
  document.querySelector("#save-news").textContent = "ذخیره تغییرات";
  document.querySelector("#cancel-edit").classList.remove("hidden");
  renderPreview();
  document.querySelector("#news-title").focus();
  window.scrollTo({ top: 0, behavior: "auto" });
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
  document.querySelector("#cancel-edit").classList.add("hidden");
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

function renderActivityList(container, limit = 100) {
  container.replaceChildren();
  const entries = userData.getActivityLog().slice(0, limit);
  if (!entries.length) {
    container.append(node("p", "muted", "هنوز فعالیتی در این مرورگر ثبت نشده است."));
    return;
  }
  entries.forEach((entry) => {
    const item = node("article", "admin-activity-item");
    const details = node("div", "admin-news-details");
    details.append(node("strong", "", `${entry.action}: ${entry.entity}`));
    details.append(node("span", "muted small",
      `${entry.actor} · ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(entry.happenedAt))}`));
    item.append(details);
    container.append(item);
  });
}

function renderOverview() {
  const news = getCurrentNews();
  const recent = document.querySelector("#admin-recent-news");
  recent.replaceChildren();
  const latest = [...news].sort((a, b) =>
    Date.parse(b.createdAt || b.date) - Date.parse(a.createdAt || a.date)).slice(0, 5);
  if (!latest.length) {
    recent.append(node("p", "muted", "خبری برای نمایش وجود ندارد."));
  } else {
    latest.forEach((article) => {
      const item = node("article", "admin-news-item");
      item.append(
        node("strong", "", article.title),
        node("span", "muted small", `${categoryName(article.category)} · ${article.date} · ${getNewsStatus(article) === "published" ? "منتشرشده" : "پیش‌نویس"}`)
      );
      recent.append(item);
    });
  }
  renderActivityList(document.querySelector("#admin-recent-activity"), 5);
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
  document.querySelector("#cancel-category-edit").classList.add("hidden");
}

function renderCategories() {
  const container = document.querySelector("#admin-category-list");
  container.replaceChildren();
  const categories = getManagedCategories(currentCategoryConfiguration(), CATEGORIES);
  categories.forEach((category) => {
    const item = node("article", "admin-category-item");
    const information = node("div", "admin-news-details");
    const dependentCount = getCurrentNews().filter((article) => article.category === category.id).length;
    information.append(node("strong", "", category.name));
    information.append(node("span", "muted small",
      `${dependentCount} خبر · ${category.description || (category.system ? "دستهٔ اصلی پروژه" : "دستهٔ محلی")}`));
    const actions = node("div", "admin-item-actions");
    const edit = node("button", "button button-quiet", "ویرایش");
    edit.type = "button";
    edit.addEventListener("click", () => {
      document.querySelector("#category-id").value = category.id;
      document.querySelector("#category-name").value = category.name;
      document.querySelector("#category-description").value = category.description;
      document.querySelector("#category-form-title").textContent = "ویرایش دسته‌بندی";
      document.querySelector("#save-category").textContent = "ذخیرهٔ تغییرات";
      document.querySelector("#cancel-category-edit").classList.remove("hidden");
      document.querySelector("#category-name").focus();
    });
    actions.append(edit);
    if (!category.system) {
      const remove = node("button", "button button-danger", "حذف");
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

function renderStaff() {
  const container = document.querySelector("#admin-staff-list");
  container.replaceChildren();
  staffAuth.listStaffAccounts().forEach((account) => {
    const item = node("article", "admin-news-item");
    const details = node("div", "admin-news-details");
    details.append(node("strong", "", account.email));
    details.append(node("span", "muted small",
      account.role === "admin" ? "مدیر اصلی · محلی" : "مدیر محتوا · محلی"));
    const actions = node("div", "admin-item-actions");
    const isCurrent = account.email.toLowerCase() === currentStaff.email.toLowerCase();
    const edit = node("button", "button button-quiet", "ویرایش");
    edit.type = "button";
    edit.disabled = isCurrent;
    edit.title = isCurrent ? "برای جلوگیری از قطع نشست، حساب جاری از اینجا ویرایش نمی‌شود." : "";
    edit.addEventListener("click", () => {
      document.querySelector("#staff-current-email").value = account.email;
      document.querySelector("#staff-account-email").value = account.email;
      document.querySelector("#staff-account-password").value = "";
      document.querySelector("#staff-account-password").required = false;
      document.querySelector("#staff-account-role").value = account.role;
      document.querySelector("#staff-form-title").textContent = "ویرایش حساب محلی";
      document.querySelector("#cancel-staff-edit").classList.remove("hidden");
      document.querySelector("#staff-account-email").focus();
    });
    const remove = node("button", "button button-danger", "حذف");
    remove.type = "button";
    remove.disabled = isCurrent;
    remove.title = isCurrent ? "حساب جاری قابل حذف نیست." : "";
    remove.addEventListener("click", () => {
      const active = getActiveStaff();
      if (!active) return;
      if (!hasPermission(active.role, PERMISSIONS.STAFF_MANAGE)) {
        notify("نقش شما اجازهٔ مدیریت کارکنان را ندارد.", "error");
        return;
      }
      if (isCurrent || !window.confirm(`حساب «${account.email}» حذف شود؟`)) return;
      try {
        staffAuth.removeStaffAccount(account.email);
        let activityError = "";
        try { recordActivity("حذف حساب کارکنان", account.email); } catch (error) { activityError = error.message; }
        renderStaff();
        notify(activityError ? `حساب حذف شد؛ ثبت گزارش ناموفق بود: ${activityError}` : "حساب محلی حذف شد.",
          activityError ? "error" : "success");
      } catch (error) {
        notify(error.message, "error");
      }
    });
    actions.append(edit, remove);
    item.append(details, actions);
    container.append(item);
  });
  if (!container.childElementCount) container.append(node("p", "muted", "حساب نمونه‌ای پیکربندی نشده است."));
}

function resetStaffForm() {
  document.querySelector("#staff-form").reset();
  document.querySelector("#staff-current-email").value = "";
  document.querySelector("#staff-account-password").required = true;
  document.querySelector("#staff-form-title").textContent = "افزودن حساب آزمایشی";
  document.querySelector("#cancel-staff-edit").classList.add("hidden");
}

function renderSettings() {
  const settings = userData.getSiteSettings();
  document.querySelector("#site-title").value = settings.title;
  document.querySelector("#site-description").value = settings.description;
}

const viewPermissions = {
  categories: PERMISSIONS.CATEGORIES_MANAGE,
  users: PERMISSIONS.USERS_MANAGE,
  staff: PERMISSIONS.STAFF_MANAGE,
  settings: PERMISSIONS.SETTINGS_MANAGE,
  activity: PERMISSIONS.ACTIVITY_VIEW
};

function showAdminView(name) {
  const active = getActiveStaff();
  if (!active) return;
  const permission = viewPermissions[name];
  if (permission && !hasPermission(active.role, permission)) {
    notify("نقش شما به این بخش دسترسی ندارد.", "error");
    return;
  }
  document.querySelectorAll("[data-admin-section]").forEach((section) => {
    section.hidden = section.dataset.adminSection !== name;
  });
  document.querySelectorAll("[data-admin-view]").forEach((button) => {
    const active = button.dataset.adminView === name;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  if (name === "categories") renderCategories();
  if (name === "staff") {
    resetStaffForm();
    renderStaff();
  }
  if (name === "settings") renderSettings();
  if (name === "activity") renderActivityList(document.querySelector("#admin-activity-list"));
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
  button.addEventListener("click", () => showAdminView(button.dataset.adminView));
});
document.querySelectorAll("[data-open-admin-view]").forEach((button) => {
  button.addEventListener("click", () => showAdminView(button.dataset.openAdminView));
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
  try {
    if (existingEmail && existingEmail.toLowerCase() === currentStaff.email.toLowerCase()) {
      notify("برای جلوگیری از قطع نشست، حساب جاری از این بخش تغییر نمی‌کند.", "error");
      return;
    }
    staffAuth.upsertStaffAccount({ existingEmail, email, password, role });
    let activityError = "";
    try { recordActivity(existingEmail ? "ویرایش حساب کارکنان" : "افزودن حساب کارکنان", email); }
    catch (error) { activityError = error.message; }
    resetStaffForm();
    renderStaff();
    notify(activityError ? `حساب ذخیره شد؛ ثبت گزارش ناموفق بود: ${activityError}` : "حساب محلی ذخیره شد.",
      activityError ? "error" : "success");
  } catch (error) {
    notify(error.message, "error");
  }
});
document.querySelector("#cancel-staff-edit").addEventListener("click", resetStaffForm);
document.querySelector("#site-settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const active = getActiveStaff();
  if (!active) return;
  if (!hasPermission(active.role, PERMISSIONS.SETTINGS_MANAGE)) {
    notify("نقش شما اجازهٔ تغییر تنظیمات را ندارد.", "error");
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

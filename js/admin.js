import { CATEGORIES, categoryName, isValidImageSource, validateNews } from "./news.js";
import { getFavorites, saveFavorites } from "./storage.js";
import { getCurrentNews, onExternalNewsChange, renderNewsCardPreview, replaceNews, restoreSampleNews, showToast } from "./app.js";

const form = document.querySelector("#news-form");
const list = document.querySelector("#admin-news-list");
const preview = document.querySelector("#news-preview");

function node(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

const notify = showToast;

function populateCategories() {
  const select = document.querySelector("#news-category");
  CATEGORIES.forEach((category) => {
    const option = node("option", "", category.name);
    option.value = category.id;
    select.append(option);
  });
}

function updateStats(news) {
  document.querySelector("#admin-total").textContent = String(news.length);
  document.querySelector("#admin-featured").textContent = String(news.filter((article) => article.featured).length);
  try {
    const ids = new Set(news.map((article) => article.id));
    document.querySelector("#admin-favorites").textContent = String(getFavorites().filter((id) => ids.has(id)).length);
  } catch (error) {
    document.querySelector("#admin-favorites").textContent = "!";
    notify(error.message, "error");
  }
}

function renderList() {
  const news = getCurrentNews();
  updateStats(news);
  list.replaceChildren();
  if (!news.length) {
    list.append(node("p", "muted", "هنوز خبری ثبت نشده است."));
    return;
  }
  [...news].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).forEach((article) => {
    const item = node("article", "admin-news-item");
    const details = node("div", "admin-news-details");
    details.append(node("strong", "", article.title));
    details.append(node("span", "muted small", `${categoryName(article.category)} · ${article.date}${article.featured ? " · ویژه" : ""}`));
    const actions = node("div", "admin-item-actions");
    const edit = node("button", "button button-quiet", "ویرایش");
    edit.type = "button";
    edit.addEventListener("click", () => fillForm(article));
    const remove = node("button", "button button-danger", "حذف");
    remove.type = "button";
    remove.addEventListener("click", () => deleteNews(article.id));
    actions.append(edit, remove);
    item.append(details, actions);
    list.append(item);
  });
}

function fillForm(article) {
  document.querySelector("#news-id").value = article.id;
  document.querySelector("#news-title").value = article.title;
  document.querySelector("#news-summary").value = article.summary;
  document.querySelector("#news-content").value = article.content;
  document.querySelector("#news-category").value = article.category;
  document.querySelector("#news-date").value = article.date;
  document.querySelector("#news-source").value = article.source;
  document.querySelector("#news-source-url").value = article.sourceUrl;
  document.querySelector("#news-image").value = article.image === "assets/images/cover.svg" ? "" : article.image;
  document.querySelector("#news-featured").checked = Boolean(article.featured);
  document.querySelector("#form-title").textContent = "ویرایش خبر";
  document.querySelector("#save-news").textContent = "ذخیره تغییرات";
  document.querySelector("#cancel-edit").classList.remove("hidden");
  renderPreview();
  document.querySelector("#news-title").focus();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function renderPreview() {
  const imageInput = document.querySelector("#news-image").value.trim();
  const dateInput = document.querySelector("#news-date").value;
  const today = new Date();
  const defaultDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const article = {
    id: document.querySelector("#news-id").value || "preview",
    title: document.querySelector("#news-title").value.trim() || "عنوان خبر شما",
    summary: document.querySelector("#news-summary").value.trim() || "خلاصهٔ خبر در این قسمت نمایش داده می‌شود.",
    content: document.querySelector("#news-content").value.trim() || "متن خبر را وارد کنید تا زمان تقریبی مطالعه نمایش داده شود.",
    category: document.querySelector("#news-category").value || CATEGORIES[0].id,
    date: dateInput || defaultDate,
    image: isValidImageSource(imageInput) ? imageInput : "assets/images/cover.svg",
    featured: document.querySelector("#news-featured").checked,
    views: 0
  };
  renderNewsCardPreview(article, preview);
}

function resetForm() {
  form.reset();
  document.querySelector("#news-id").value = "";
  document.querySelector("#news-image").value = "";
  document.querySelector("#form-title").textContent = "افزودن خبر تازه";
  document.querySelector("#save-news").textContent = "افزودن خبر";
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
  const sourceUrl = document.querySelector("#news-source-url").value.trim();
  const imageInput = document.querySelector("#news-image").value.trim();
  if (!form.reportValidity()) return;
  if (!isHttpUrl(sourceUrl) || (imageInput && !isValidImageSource(imageInput))) {
    notify("پیوند منبع باید http/https باشد و تصویر باید نشانی http/https یا مسیری داخل assets/images باشد.", "error");
    return;
  }
  const article = {
    id: id || `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: document.querySelector("#news-title").value.trim(),
    summary: document.querySelector("#news-summary").value.trim(),
    content: document.querySelector("#news-content").value.trim(),
    category: document.querySelector("#news-category").value,
    date: document.querySelector("#news-date").value,
    source: document.querySelector("#news-source").value.trim(),
    sourceUrl,
    image: imageInput || "assets/images/cover.svg",
    featured: document.querySelector("#news-featured").checked,
    isSample: false,
    views: 0
  };
  const current = getCurrentNews();
  const updated = id
    ? current.map((item) => item.id === id
      ? { ...item, ...article, isSample: item.isSample ?? false, views: Number.isFinite(item.views) ? item.views : 0 }
      : item)
    : [article, ...current];
  try {
    validateNews(updated);
    replaceNews(updated);
    resetForm();
    renderList();
    const featuredCount = updated.filter((item) => item.featured).length;
    notify(featuredCount > 4
      ? `${id ? "تغییرات ذخیره شد" : "خبر اضافه شد"}؛ اما فقط ۴ خبر ویژه در صفحه اصلی نمایش داده می‌شود.`
      : id ? "تغییرات خبر ذخیره شد." : "خبر تازه اضافه شد.");
  } catch (error) {
    notify(error.message, "error");
  }
}

function deleteNews(id) {
  const article = getCurrentNews().find((item) => item.id === id);
  if (!article || !window.confirm(`خبر «${article.title}» حذف شود؟`)) return;
  try {
    replaceNews(getCurrentNews().filter((item) => item.id !== id));
    saveFavorites(getFavorites().filter((favoriteId) => favoriteId !== id));
    resetForm();
    renderList();
    notify("خبر حذف شد.");
  } catch (error) {
    notify(error.message, "error");
  }
}

function restoreSamples() {
  if (!window.confirm("همه تغییرات محلی حذف و ۲۰ خبر نمونه بازگردانده شوند؟")) return;
  try {
    restoreSampleNews();
    window.location.reload();
  } catch (error) {
    notify(error.message, "error");
  }
}

populateCategories();
form.addEventListener("input", renderPreview);
form.addEventListener("change", renderPreview);
form.addEventListener("submit", submitForm);
document.querySelector("#cancel-edit").addEventListener("click", resetForm);
document.querySelector("#restore-news").addEventListener("click", restoreSamples);
resetForm();
renderList();
onExternalNewsChange(() => {
  renderList();
  notify("خبرها در تب دیگری تغییر کرد و فهرست به‌روز شد.");
});

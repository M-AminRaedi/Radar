import { authStore } from "./auth-store.js";

export const READING_HISTORY_KEY = "ai-radar-reading-history-v1";
export const INTERESTS_KEY = "ai-radar-interests-v1";
export const CATEGORY_CONFIG_KEY = "ai-radar-category-config-v1";
export const SITE_SETTINGS_KEY = "ai-radar-site-settings-v1";
export const ACTIVITY_LOG_KEY = "ai-radar-activity-log-v1";

const HISTORY_WINDOW_MS = 10 * 60 * 1000;
const HISTORY_LIMIT = 100;
const ACTIVITY_LIMIT = 100;
const DEFAULT_SITE_SETTINGS = Object.freeze({
  title: "AI Radar",
  description: "نبض تازه‌ترین تحولات دنیای هوش مصنوعی"
});

function getDefaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function createLocalUserDataStore({
  storage = getDefaultStorage(),
  getUser = () => authStore.getSessionUser(),
  now = () => Date.now()
} = {}) {
  function read(key, fallback) {
    try {
      const stored = storage?.getItem(key);
      return stored === null || stored === undefined ? fallback : JSON.parse(stored);
    } catch (error) {
      console.warn(`خواندن دادهٔ محلی ناموفق بود (${key}):`, error);
      return fallback;
    }
  }

  function write(key, value) {
    try {
      if (!storage) throw new Error("ذخیره‌سازی در دسترس نیست.");
      storage.setItem(key, JSON.stringify(value));
    } catch (error) {
      throw new Error(`ذخیرهٔ دادهٔ محلی ناموفق بود: ${error.message}`);
    }
  }

  function userKey(prefix) {
    const user = getUser();
    if (!user || typeof user.id !== "string" || !user.id) {
      throw new Error("برای این کار ابتدا وارد حساب کاربری شوید.");
    }
    return `${prefix}:${user.id}`;
  }

  function getReadingHistory() {
    const entries = read(userKey(READING_HISTORY_KEY), []);
    if (!Array.isArray(entries)) return [];
    return entries
      .filter((entry) => entry && typeof entry.articleId === "string"
        && typeof entry.title === "string" && typeof entry.category === "string"
        && Number.isFinite(Date.parse(entry.viewedAt)))
      .sort((a, b) => Date.parse(b.viewedAt) - Date.parse(a.viewedAt));
  }

  function recordArticleView(article) {
    if (!article || typeof article.id !== "string" || !article.id
      || typeof article.title !== "string" || typeof article.category !== "string") {
      throw new Error("اطلاعات خبر برای ثبت در تاریخچه معتبر نیست.");
    }
    const key = userKey(READING_HISTORY_KEY);
    const timestamp = now();
    const entries = read(key, []);
    const safeEntries = Array.isArray(entries) ? entries : [];
    const previous = safeEntries.find((entry) => entry?.articleId === article.id);
    const previousTime = Date.parse(previous?.viewedAt);
    if (Number.isFinite(previousTime) && timestamp >= previousTime
      && timestamp - previousTime < HISTORY_WINDOW_MS) {
      return false;
    }
    const next = [{
      articleId: article.id,
      title: article.title,
      category: article.category,
      viewedAt: new Date(timestamp).toISOString()
    }, ...safeEntries]
      .slice(0, HISTORY_LIMIT);
    write(key, next);
    return true;
  }

  function clearReadingHistory() {
    write(userKey(READING_HISTORY_KEY), []);
  }

  function getInterests() {
    const interests = read(userKey(INTERESTS_KEY), []);
    return Array.isArray(interests)
      ? [...new Set(interests.filter((id) => typeof id === "string"))]
      : [];
  }

  function saveInterests(categoryIds, availableCategoryIds) {
    if (!Array.isArray(categoryIds) || !Array.isArray(availableCategoryIds)) {
      throw new Error("فهرست دسته‌بندی‌ها معتبر نیست.");
    }
    const available = new Set(availableCategoryIds);
    if (categoryIds.some((id) => typeof id !== "string" || !available.has(id))) {
      throw new Error("یکی از دسته‌بندی‌های انتخاب‌شده معتبر نیست.");
    }
    const interests = [...new Set(categoryIds)];
    write(userKey(INTERESTS_KEY), interests);
    return interests;
  }

  function getCategoryConfiguration() {
    const config = read(CATEGORY_CONFIG_KEY, {});
    return {
      nameOverrides: config?.nameOverrides && typeof config.nameOverrides === "object"
        ? config.nameOverrides
        : {},
      descriptionOverrides: config?.descriptionOverrides && typeof config.descriptionOverrides === "object"
        ? config.descriptionOverrides
        : {},
      custom: Array.isArray(config?.custom) ? config.custom : []
    };
  }

  function saveCategoryConfiguration(config) {
    if (!config || typeof config !== "object"
      || !config.nameOverrides || typeof config.nameOverrides !== "object"
      || !config.descriptionOverrides || typeof config.descriptionOverrides !== "object"
      || !Array.isArray(config.custom)) {
      throw new Error("تنظیمات دسته‌بندی معتبر نیست.");
    }
    write(CATEGORY_CONFIG_KEY, config);
  }

  function getSiteSettings() {
    const settings = read(SITE_SETTINGS_KEY, {});
    return {
      title: typeof settings?.title === "string" ? settings.title : DEFAULT_SITE_SETTINGS.title,
      description: typeof settings?.description === "string" ? settings.description : DEFAULT_SITE_SETTINGS.description
    };
  }

  function saveSiteSettings({ title, description }) {
    const cleanTitle = String(title ?? "").trim();
    const cleanDescription = String(description ?? "").trim();
    if (cleanTitle.length < 2 || cleanTitle.length > 60) {
      throw new Error("عنوان سایت باید بین ۲ تا ۶۰ نویسه باشد.");
    }
    if (cleanDescription.length < 10 || cleanDescription.length > 180) {
      throw new Error("توضیحات سایت باید بین ۱۰ تا ۱۸۰ نویسه باشد.");
    }
    const settings = { title: cleanTitle, description: cleanDescription };
    write(SITE_SETTINGS_KEY, settings);
    return settings;
  }

  function getActivityLog() {
    const entries = read(ACTIVITY_LOG_KEY, []);
    return Array.isArray(entries)
      ? entries.filter((entry) => entry && typeof entry.action === "string"
        && typeof entry.actor === "string" && Number.isFinite(Date.parse(entry.happenedAt)))
        .sort((a, b) => Date.parse(b.happenedAt) - Date.parse(a.happenedAt))
      : [];
  }

  function recordActivity({ action, entity, actor, details = "" }) {
    if (typeof action !== "string" || typeof entity !== "string" || typeof actor !== "string") {
      throw new Error("اطلاعات فعالیت مدیریتی معتبر نیست.");
    }
    const entries = getActivityLog();
    const next = [{
      id: `${now()}-${Math.random().toString(36).slice(2, 8)}`,
      action: action.slice(0, 40),
      entity: entity.slice(0, 140),
      actor: actor.slice(0, 254),
      details: String(details).slice(0, 200),
      happenedAt: new Date(now()).toISOString()
    }, ...entries].slice(0, ACTIVITY_LIMIT);
    write(ACTIVITY_LOG_KEY, next);
    return next[0];
  }

  return {
    getReadingHistory,
    recordArticleView,
    clearReadingHistory,
    getInterests,
    saveInterests,
    getCategoryConfiguration,
    saveCategoryConfiguration,
    getSiteSettings,
    saveSiteSettings,
    getActivityLog,
    recordActivity
  };
}

export const userData = createLocalUserDataStore();

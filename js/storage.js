import { authStore } from "./auth-store.js";

export const NEWS_KEY = "ai-radar-news-v1";
export const NEWS_PATCH_KEY = "ai-radar-news-v2";
export const FAVORITES_KEY = "ai-radar-favorites-v1";
export const THEME_KEY = "ai-radar-theme-v1";

// خواندن هیچ‌گاه خطا نمی‌اندازد: اگر storage مسدود یا داده خراب باشد، مقدار پیش‌فرض برمی‌گردد
// تا سایت بدون داده‌های محلی هم کار کند. نوشتن همچنان خطا می‌دهد تا کاربر بداند ذخیره نشده است.
function read(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored);
  } catch (error) {
    console.warn(`خواندن اطلاعات محلی ناموفق بود (${key}):`, error);
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    throw new Error(`ذخیره اطلاعات محلی ناموفق بود (${key}): ${error.message}`);
  }
}

// v2: فقط تفاوت با news.json ذخیره می‌شود ({added, edited, deleted}).
export function getNewsPatch() {
  return read(NEWS_PATCH_KEY, null);
}

export function saveNewsPatch(patch) {
  write(NEWS_PATCH_KEY, patch);
}

// v1: کل فهرست خبرها؛ فقط برای مهاجرت به v2 خوانده می‌شود.
export function getLegacyNews() {
  return read(NEWS_KEY, null);
}

export function clearNewsOverride() {
  try {
    localStorage.removeItem(NEWS_KEY);
    localStorage.removeItem(NEWS_PATCH_KEY);
  } catch (error) {
    throw new Error(`بازگردانی خبرها ناموفق بود: ${error.message}`);
  }
}

// مهمان: کلید مشترک؛ کاربر واردشده: علاقه‌مندی‌های مخصوص خودش.
function favoritesKey() {
  const user = authStore.getSessionUser();
  return user ? `${FAVORITES_KEY}:${user.id}` : FAVORITES_KEY;
}

export function migrateGuestFavorites(userId) {
  const guest = read(FAVORITES_KEY, []);
  if (!Array.isArray(guest) || !guest.length) return;
  const userKey = `${FAVORITES_KEY}:${userId}`;
  const existing = read(userKey, []);
  const merged = [...new Set([...(Array.isArray(existing) ? existing : []), ...guest.filter((id) => typeof id === "string")])];
  write(userKey, merged);
  try { localStorage.removeItem(FAVORITES_KEY); } catch { /* نادیده */ }
}

export function getFavorites() {
  const favorites = read(favoritesKey(), []);
  if (!Array.isArray(favorites) || favorites.some((id) => typeof id !== "string")) {
    console.warn("فهرست علاقه‌مندی‌های ذخیره‌شده معتبر نبود و نادیده گرفته شد.");
    return [];
  }
  return favorites;
}

export function saveFavorites(favorites) {
  write(favoritesKey(), favorites);
}

export function getTheme() {
  const theme = read(THEME_KEY, "light");
  return theme === "dark" ? "dark" : "light";
}

export function saveTheme(theme) {
  if (theme !== "light" && theme !== "dark") {
    throw new Error("تم انتخاب‌شده معتبر نیست.");
  }
  write(THEME_KEY, theme);
}

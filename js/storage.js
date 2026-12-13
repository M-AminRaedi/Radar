export const NEWS_KEY = "ai-radar-news-v1";
export const FAVORITES_KEY = "ai-radar-favorites-v1";
export const THEME_KEY = "ai-radar-theme-v1";

function read(key, fallback) {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored);
  } catch (error) {
    throw new Error(`خواندن اطلاعات محلی ناموفق بود (${key}): ${error.message}`);
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    throw new Error(`ذخیره اطلاعات محلی ناموفق بود (${key}): ${error.message}`);
  }
}

export function getNewsOverride() {
  return read(NEWS_KEY, null);
}

export function saveNews(news) {
  write(NEWS_KEY, news);
}

export function clearNewsOverride() {
  try {
    localStorage.removeItem(NEWS_KEY);
  } catch (error) {
    throw new Error(`بازگردانی خبرها ناموفق بود: ${error.message}`);
  }
}

export function getFavorites() {
  const favorites = read(FAVORITES_KEY, []);
  if (!Array.isArray(favorites) || favorites.some((id) => typeof id !== "string")) {
    throw new Error("فهرست علاقه‌مندی‌های ذخیره‌شده معتبر نیست.");
  }
  return favorites;
}

export function saveFavorites(favorites) {
  write(FAVORITES_KEY, favorites);
}

export function getTheme() {
  const theme = read(THEME_KEY, "light");
  if (theme !== "light" && theme !== "dark") {
    throw new Error("تم ذخیره‌شده معتبر نیست.");
  }
  return theme;
}

export function saveTheme(theme) {
  if (theme !== "light" && theme !== "dark") {
    throw new Error("تم انتخاب‌شده معتبر نیست.");
  }
  write(THEME_KEY, theme);
}

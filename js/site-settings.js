export const DEFAULT_SITE_SETTINGS = Object.freeze({
  title: "AI Radar",
  description: "نبض تازه‌ترین تحولات دنیای هوش مصنوعی",
  heroTitle: "نبض تازه‌ترین تحولات",
  heroAccent: "دنیای هوش مصنوعی",
  heroText: "خبرها، ایده‌ها و پژوهش‌هایی که آینده فناوری را شکل می‌دهند؛ روشن، دقیق و به زبان فارسی.",
  newsletterTitle: "یک قدم جلوتر از آینده",
  newsletterText: "این نسخه نمایشی، ایمیل شما را ارسال یا ذخیره نمی‌کند."
});

export const SITE_SETTING_LIMITS = Object.freeze({
  title: [2, 60],
  description: [10, 180],
  heroTitle: [4, 80],
  heroAccent: [2, 60],
  heroText: [10, 220],
  newsletterTitle: [4, 80],
  newsletterText: [10, 180]
});

export function mergeSiteSettings(stored = {}) {
  const next = { ...DEFAULT_SITE_SETTINGS };
  for (const key of Object.keys(DEFAULT_SITE_SETTINGS)) {
    if (typeof stored?.[key] === "string" && stored[key].trim()) next[key] = stored[key].trim();
  }
  return next;
}

export function validateSiteSettings(input = {}, { partial = false } = {}) {
  const next = {};
  for (const [key, [min, max]] of Object.entries(SITE_SETTING_LIMITS)) {
    if (partial && (input[key] === undefined || input[key] === null)) continue;
    const value = String(input[key] ?? "").trim();
    if (value.length < min || value.length > max) {
      throw new Error("یکی از متن‌های سایت خارج از محدودهٔ مجاز است.");
    }
    next[key] = value;
  }
  if (!Object.keys(next).length) throw new Error("تنظیماتی برای ذخیره ارسال نشده است.");
  return next;
}

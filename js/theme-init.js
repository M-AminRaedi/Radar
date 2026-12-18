// اعمال تم ذخیره‌شده پیش از نمایش صفحه (باید همزمان و بدون defer بارگذاری شود).
try {
  const stored = localStorage.getItem("ai-radar-theme-v1");
  if (stored !== null && JSON.parse(stored) === "dark") {
    document.documentElement.dataset.theme = "dark";
  }
} catch (error) {
  console.error("خواندن تنظیم تم ذخیره‌شده ناموفق بود.", error);
}

const themeColor = document.querySelector('meta[name="theme-color"]');
if (themeColor) {
  themeColor.content = document.documentElement.dataset.theme === "dark" ? "#0b1120" : "#f8fafc";
}

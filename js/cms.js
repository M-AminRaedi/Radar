export function saveNewsRecord(news, record) {
  if (!Array.isArray(news) || !record || typeof record.id !== "string" || !record.id) {
    throw new Error("اطلاعات خبر برای ذخیره معتبر نیست.");
  }
  const existing = news.find((article) => article.id === record.id);
  if (!existing) return [record, ...news];
  return news.map((article) => article.id === record.id
    ? {
      ...article,
      ...record,
      isSample: article.isSample ?? false,
      views: Number.isFinite(article.views) ? article.views : 0,
      createdAt: article.createdAt ?? record.createdAt
    }
    : article);
}

export function setNewsStatus(news, id, status, publishedAt = new Date().toISOString()) {
  if (!["draft", "published"].includes(status)) throw new Error("وضعیت خبر معتبر نیست.");
  if (!news.some((article) => article.id === id)) throw new Error("خبر موردنظر پیدا نشد.");
  return news.map((article) => article.id === id
    ? { ...article, status, publishedAt: status === "published" ? publishedAt : article.publishedAt }
    : article);
}

export function removeNewsRecord(news, id) {
  if (!news.some((article) => article.id === id)) throw new Error("خبر موردنظر پیدا نشد.");
  return news.filter((article) => article.id !== id);
}

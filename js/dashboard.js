export function createUserDashboardModel(news, favoriteIds, readingHistory = [], interests = []) {
  const articles = Array.isArray(news)
    ? news.filter((article) => article && article.status !== "draft")
    : [];
  const favoriteSet = new Set(
    Array.isArray(favoriteIds) ? favoriteIds.filter((id) => typeof id === "string") : []
  );
  const savedArticles = articles
    .filter((article) => favoriteSet.has(article.id))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const history = Array.isArray(readingHistory)
    ? readingHistory
      .filter((entry) => entry && typeof entry.articleId === "string"
        && Number.isFinite(Date.parse(entry.viewedAt)))
      .sort((a, b) => Date.parse(b.viewedAt) - Date.parse(a.viewedAt))
    : [];
  const interestSet = new Set(Array.isArray(interests) ? interests : []);
  const recommendations = articles
    .filter((article) => interestSet.has(article.category))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 3);

  return {
    newsCount: articles.length,
    savedCount: savedArticles.length,
    readCount: history.length,
    latestHistory: history.slice(0, 100),
    latestSaved: savedArticles.slice(0, 3),
    recommendations
  };
}

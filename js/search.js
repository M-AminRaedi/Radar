import { filterNews, paginateNews, searchNews, sortNewsByDate } from "./news.js";

export function getNewsPage(news, { query = "", category = "all", region = "all", order = "newest", page = 1, pageSize = 8 } = {}) {
  const searched = searchNews(news, query);
  const filtered = filterNews(searched, category);
  const regional = region === "all" ? filtered : filtered.filter((article) => article.region === region);
  const sorted = sortNewsByDate(regional, order);
  return { ...paginateNews(sorted, page, pageSize), totalItems: sorted.length };
}

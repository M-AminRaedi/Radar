import { filterNews, paginateNews, searchNews, sortNewsByDate } from "./news.js";

export function getNewsPage(news, { query = "", category = "all", order = "newest", page = 1, pageSize = 8 } = {}) {
  const searched = searchNews(news, query);
  const filtered = filterNews(searched, category);
  const sorted = sortNewsByDate(filtered, order);
  return { ...paginateNews(sorted, page, pageSize), totalItems: sorted.length };
}

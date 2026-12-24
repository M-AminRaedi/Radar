import { asyncRoute } from "../utils/http-errors.js";
import { incrementViews, listPublicArticles, toPublicArticle } from "../services/articles.js";
import { mergeSiteSettings } from "../../js/site-settings.js";

export function publicRoutes(router) {
  router.get("/settings", (req, res) => {
    const rows = req.app.locals.db.prepare("SELECT key, value FROM site_settings").all();
    const settings = mergeSiteSettings(Object.fromEntries(rows.map((row) => [row.key, row.value])));
    res.json({
      backend: "sqlite",
      settings
    });
  });

  router.get("/news", (req, res) => {
    const limit = Number.parseInt(req.query.limit, 10);
    const offset = Number.parseInt(req.query.offset, 10);
    const page = listPublicArticles(req.app.locals.db, {
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0
    });
    res.json({
      backend: "sqlite",
      articles: page.articles.map(toPublicArticle),
      total: page.total,
      limit: page.limit,
      offset: page.offset
    });
  });

  router.post("/articles/:id/view", (req, res) => {
    const views = incrementViews(req.app.locals.db, req.params.id);
    if (views === null) return res.status(404).json({ message: "خبر منتشرشده پیدا نشد." });
    res.json({ views });
  });

  router.get("/health", asyncRoute(async (_req, res) => {
    res.json({ ok: true, backend: "sqlite" });
  }));
}

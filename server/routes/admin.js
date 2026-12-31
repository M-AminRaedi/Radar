import { PERMISSIONS } from "../../js/permissions.js";
import { asyncRoute, httpError } from "../utils/http-errors.js";
import { requireCsrf, requirePermission } from "../middleware/auth.js";
import { hasPermission } from "../../js/permissions.js";
import { hashPassword, isValidStaffPassword } from "../utils/passwords.js";
import { plainText } from "../utils/text.js";
import { parseFeed } from "../services/rss.js";
import { fetchPublicText } from "../utils/ssrf.js";
import {
  clearDuplicate, createManualArticle, dashboardStats, getArticle, listAdminArticles, publishDueArticles,
  removeArticle, setArticleStatus, toAdminArticle, updateArticle
} from "../services/articles.js";
import {
  collectEnabledSources, collectSource, createSource, getSource, listSources, removeSource, setSourceEnabled, updateSource
} from "../services/collector.js";
import { processArticle, processQueue, retryArticle } from "../services/pipeline.js";
import { refreshPlaceholderImages } from "../services/images.js";
import { mergeSiteSettings, validateSiteSettings } from "../../js/site-settings.js";

function actor(req) {
  return req.user.email;
}

const SQLITE_CONSTRAINT_UNIQUE = 2067;
const STAFF_EMAIL_CONFLICT = "این ایمیل قبلاً ثبت شده است.";

function emailConflict(error) {
  if (error?.errcode === SQLITE_CONSTRAINT_UNIQUE) {
    return httpError(409, STAFF_EMAIL_CONFLICT);
  }
  return error;
}

function recordAdminEvent(req, action, target, detail) {
  req.app.locals.db.prepare(`INSERT INTO admin_events (actor_email, action, target, detail, created_at)
    VALUES (?, ?, ?, ?, ?)`).run(actor(req), action, target, detail, new Date().toISOString());
}

function sourceView(row) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    kind: row.kind,
    region: row.region,
    categoryId: row.category_id,
    keywordFilter: row.keyword_filter === 1,
    enabled: row.enabled === 1,
    lastFetchedAt: row.last_fetched_at,
    lastSuccessAt: row.last_success_at,
    lastError: row.last_error
  };
}

function pageQuery(req) {
  const limit = Number.parseInt(req.query.limit, 10);
  const offset = Number.parseInt(req.query.offset, 10);
  return {
    limit: Number.isFinite(limit) ? limit : undefined,
    offset: Number.isFinite(offset) ? offset : undefined
  };
}

export function adminRoutes(router) {
  router.use(requireCsrf);
  router.get("/stats", requirePermission(PERMISSIONS.DASHBOARD_ACCESS), (req, res) => {
    const stats = dashboardStats(req.app.locals.db);
    stats.processor = req.app.locals.gate.isRunning() ? "running" : "idle";
    stats.aiConfigured = Boolean(req.app.locals.config.aiApiKey);
    res.json(stats);
  });

  router.get("/articles", requirePermission(PERMISSIONS.DASHBOARD_ACCESS), (req, res) => {
    const page = listAdminArticles(req.app.locals.db, pageQuery(req));
    res.json({ articles: page.articles.map(toAdminArticle), total: page.total, limit: page.limit, offset: page.offset });
  });

  router.post("/articles", requirePermission(PERMISSIONS.NEWS_CREATE), requirePermission(PERMISSIONS.NEWS_PUBLISH), (req, res) => {
    const article = createManualArticle(req.app.locals.db, req.body || {}, actor(req));
    res.status(201).json({ article: toAdminArticle(article) });
  });

  router.put("/articles/:id", requirePermission(PERMISSIONS.NEWS_UPDATE), (req, res) => {
    const article = updateArticle(req.app.locals.db, req.params.id, req.body || {}, actor(req), {
      allowPublish: hasPermission(req.user.role, PERMISSIONS.NEWS_PUBLISH)
    });
    res.json({ article: toAdminArticle(article) });
  });

  router.post("/articles/:id/status", requirePermission(PERMISSIONS.NEWS_PUBLISH), asyncRoute(async (req, res) => {
    const status = req.body?.status;
    const { db, config, aiComplete } = req.app.locals;
    const job = db.prepare("SELECT status FROM processing_jobs WHERE article_id = ?").get(req.params.id);
    if (["pending_review", "published"].includes(status) && job
        && (job.status !== "done" || (config.aiApiKey && !getArticle(db, req.params.id)?.content.includes("با کمک هوش مصنوعی")))
        && getArticle(db, req.params.id)?.status !== "processing") {
      // خبر پردازش‌نشده قبل از انتشار، تصویر و متن بگیرد
      await processArticle(db, req.params.id, config, aiComplete, { rootDir: config.rootDir });
      const processed = getArticle(db, req.params.id);
      if (processed.status === "failed") throw httpError(502, "پردازش خبر ناموفق بود. لاگ سرور را ببینید.");
      if (status === "pending_review") return res.json({ article: toAdminArticle(processed) });
    }
    const article = setArticleStatus(req.app.locals.db, req.params.id, status, actor(req), {
      scheduledAt: req.body?.scheduledAt
    });
    res.json({ article: toAdminArticle(article) });
  }));

  router.delete("/articles/:id", requirePermission(PERMISSIONS.NEWS_DELETE), (req, res) => {
    removeArticle(req.app.locals.db, req.params.id, actor(req));
    res.json({ ok: true });
  });

  router.post("/articles/:id/duplicate/clear", requirePermission(PERMISSIONS.NEWS_PUBLISH), (req, res) => {
    res.json({ article: toAdminArticle(clearDuplicate(req.app.locals.db, req.params.id, actor(req))) });
  });

  router.post("/articles/:id/retry", requirePermission(PERMISSIONS.NEWS_UPDATE), asyncRoute(async (req, res) => {
    if (!getArticle(req.app.locals.db, req.params.id)) throw httpError(404, "خبر پیدا نشد.");
    retryArticle(req.app.locals.db, req.params.id);
    await processArticle(req.app.locals.db, req.params.id, req.app.locals.config, req.app.locals.aiComplete, {
      fetchText: req.app.locals.fetchText,
      fetchBuffer: req.app.locals.fetchBuffer,
      rootDir: req.app.locals.config.rootDir
    });
    res.json({ article: toAdminArticle(getArticle(req.app.locals.db, req.params.id)) });
  }));

  router.get("/sources", requirePermission(PERMISSIONS.DASHBOARD_ACCESS), (req, res) => {
    res.json({ sources: listSources(req.app.locals.db).map(sourceView) });
  });

  router.post("/sources", requirePermission(PERMISSIONS.SOURCES_MANAGE), (req, res) => {
    res.status(201).json({ source: sourceView(createSource(req.app.locals.db, req.body || {})) });
  });

  router.put("/sources/:id", requirePermission(PERMISSIONS.SOURCES_MANAGE), (req, res) => {
    res.json({ source: sourceView(updateSource(req.app.locals.db, Number(req.params.id), req.body || {})) });
  });

  router.post("/sources/:id/enabled", requirePermission(PERMISSIONS.SOURCES_MANAGE), (req, res) => {
    res.json({ source: sourceView(setSourceEnabled(req.app.locals.db, Number(req.params.id), req.body?.enabled !== false)) });
  });

  router.delete("/sources/:id", requirePermission(PERMISSIONS.SOURCES_MANAGE), (req, res) => {
    removeSource(req.app.locals.db, Number(req.params.id));
    res.json({ ok: true });
  });

  router.post("/sources/:id/test", requirePermission(PERMISSIONS.SOURCES_MANAGE), asyncRoute(async (req, res) => {
    const source = getSource(req.app.locals.db, Number(req.params.id));
    if (!source) throw httpError(404, "منبع پیدا نشد.");
    const fetchText = req.app.locals.fetchText || fetchPublicText;
    const xml = await fetchText(source.url);
    const items = parseFeed(xml);
    res.json({ ok: true, items: items.length });
  }));

  router.post("/sources/:id/fetch", requirePermission(PERMISSIONS.SOURCES_MANAGE), asyncRoute(async (req, res) => {
    const source = getSource(req.app.locals.db, Number(req.params.id));
    if (!source) throw httpError(404, "منبع پیدا نشد.");
    const result = await req.app.locals.gate.run(async () => {
      const imageDeps = {
        fetchText: req.app.locals.fetchText || fetchPublicText,
        fetchBuffer: req.app.locals.fetchBuffer,
        rootDir: req.app.locals.config.rootDir
      };
      const counts = await collectSource(req.app.locals.db, source, imageDeps);
      await refreshPlaceholderImages(req.app.locals.db, imageDeps, { limit: 80 });
      await processQueue(req.app.locals.db, req.app.locals.config, {
        aiComplete: req.app.locals.aiComplete,
        fetchText: req.app.locals.fetchText,
        fetchBuffer: req.app.locals.fetchBuffer,
        rootDir: req.app.locals.config.rootDir
      });
      return counts;
    });
    res.json(result);
  }));

  router.post("/collection/run", requirePermission(PERMISSIONS.SOURCES_MANAGE), asyncRoute(async (req, res) => {
    const results = await req.app.locals.gate.run(async () => {
      publishDueArticles(req.app.locals.db);
      return collectEnabledSources(req.app.locals.db, req.app.locals.config, {
        fetchText: req.app.locals.fetchText,
        fetchBuffer: req.app.locals.fetchBuffer,
        rootDir: req.app.locals.config.rootDir,
        aiComplete: req.app.locals.aiComplete
      });
    });
    res.json({ results });
  }));

  router.get("/logs/collection", requirePermission(PERMISSIONS.REPORTS_VIEW), (req, res) => {
    res.json({
      logs: req.app.locals.db.prepare(`SELECT collection_logs.*, news_sources.name AS source_name
        FROM collection_logs LEFT JOIN news_sources ON news_sources.id = collection_logs.source_id
        ORDER BY collection_logs.id DESC LIMIT 100`).all()
    });
  });

  router.get("/logs/processing", requirePermission(PERMISSIONS.REPORTS_VIEW), (req, res) => {
    res.json({
      jobs: req.app.locals.db.prepare(`SELECT processing_jobs.*, articles.title
        FROM processing_jobs JOIN articles ON articles.id = processing_jobs.article_id
        ORDER BY processing_jobs.id DESC LIMIT 100`).all()
    });
  });

  router.get("/logs/publications", requirePermission(PERMISSIONS.REPORTS_VIEW), (req, res) => {
    res.json({
      logs: req.app.locals.db.prepare("SELECT * FROM publication_logs ORDER BY id DESC LIMIT 100").all()
    });
  });

  router.get("/logs/duplicates", requirePermission(PERMISSIONS.REPORTS_VIEW), (req, res) => {
    res.json({
      reports: req.app.locals.db.prepare("SELECT * FROM duplicate_reports ORDER BY id DESC LIMIT 100").all()
    });
  });

  router.get("/users", requirePermission(PERMISSIONS.USERS_MANAGE), (req, res) => {
    res.json({
      users: req.app.locals.db.prepare(`SELECT id, email, display_name, role_id, created_at
        FROM users WHERE role_id = 'user' ORDER BY created_at DESC`).all()
        .map((user) => ({
          id: user.id,
          email: user.email,
          displayName: user.display_name,
          role: user.role_id,
          createdAt: user.created_at
        }))
    });
  });

  router.get("/staff", requirePermission(PERMISSIONS.STAFF_MANAGE), (req, res) => {
    res.json({
      staff: req.app.locals.db.prepare("SELECT id, email, display_name, role_id FROM users WHERE role_id IN ('admin', 'manager') ORDER BY email").all()
        .map((user) => ({ id: user.id, email: user.email, displayName: user.display_name, role: user.role_id }))
    });
  });

  router.get("/logs/activity", requirePermission(PERMISSIONS.ACTIVITY_VIEW), (req, res) => {
    const publications = req.app.locals.db.prepare(`SELECT id, actor_email, action, article_id AS target, created_at, 'publication' AS kind
      FROM publication_logs ORDER BY id DESC LIMIT 100`).all();
    const adminEvents = req.app.locals.db.prepare(`SELECT id, actor_email, action, target, created_at, 'admin' AS kind
      FROM admin_events ORDER BY id DESC LIMIT 100`).all();
    const events = [...publications, ...adminEvents]
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 100);
    res.json({ events });
  });

  router.get("/samples", requirePermission(PERMISSIONS.DASHBOARD_ACCESS), (req, res) => {
    const rows = req.app.locals.db.prepare("SELECT id, title, status FROM articles WHERE is_sample = 1 ORDER BY title").all();
    res.json({ samples: rows, published: rows.filter((row) => row.status === "published").length });
  });

  router.post("/staff", requirePermission(PERMISSIONS.STAFF_MANAGE), asyncRoute(async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const role = req.body?.role === "admin" ? "admin" : "manager";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw httpError(400, "ایمیل کارکنان معتبر نیست.");
    if (!isValidStaffPassword(password)) throw httpError(400, "گذرواژه باید بین ۸ تا ۲۰۰ نویسه باشد.");
    if (req.app.locals.db.prepare("SELECT id FROM users WHERE lower(email) = ?").get(email)) {
      throw httpError(409, STAFF_EMAIL_CONFLICT);
    }
    const timestamp = new Date().toISOString();
    let result;
    try {
      result = req.app.locals.db.prepare(`INSERT INTO users (email, password_hash, display_name, role_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(email, await hashPassword(password), plainText(req.body?.displayName, 60) || email, role, timestamp, timestamp);
    } catch (error) {
      throw emailConflict(error);
    }
    recordAdminEvent(req, "create-staff", email, role);
    res.status(201).json({ id: Number(result.lastInsertRowid), email, role });
  }));

  router.put("/staff", requirePermission(PERMISSIONS.STAFF_MANAGE), asyncRoute(async (req, res) => {
    const email = String(req.body?.existingEmail || req.body?.email || "").trim().toLowerCase();
    const nextEmail = String(req.body?.email || email).trim().toLowerCase();
    const role = req.body?.role === "admin" ? "admin" : "manager";
    const password = String(req.body?.password || "");
    const user = req.app.locals.db.prepare("SELECT id, role_id FROM users WHERE email = ?").get(email);
    if (!user) throw httpError(404, "حساب کارکنان پیدا نشد.");
    if (password && !isValidStaffPassword(password)) {
      throw httpError(400, "گذرواژه باید بین ۸ تا ۲۰۰ نویسه باشد.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(nextEmail)) throw httpError(400, "ایمیل کارکنان معتبر نیست.");
    if (req.app.locals.db.prepare("SELECT id FROM users WHERE lower(email) = ? AND id != ?").get(nextEmail, user.id)) {
      throw httpError(409, STAFF_EMAIL_CONFLICT);
    }
    if (user.role_id === "admin" && role !== "admin") {
      const admins = req.app.locals.db.prepare("SELECT COUNT(*) AS n FROM users WHERE role_id = 'admin'").get().n;
      if (admins <= 1) throw httpError(400, "آخرین مدیر اصلی را نمی‌توان تنزل داد.");
    }
    const timestamp = new Date().toISOString();
    const hash = password ? await hashPassword(password) : null;
    try {
      req.app.locals.db.prepare(`UPDATE users SET email = ?, role_id = ?, display_name = ?, password_hash = COALESCE(?, password_hash), updated_at = ?
        WHERE id = ?`).run(nextEmail, role, plainText(req.body?.displayName, 60) || nextEmail, hash, timestamp, user.id);
    } catch (error) {
      throw emailConflict(error);
    }
    req.app.locals.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    recordAdminEvent(req, "update-staff", nextEmail, role);
    res.json({ id: user.id, email: nextEmail, role });
  }));

  router.delete("/staff", requirePermission(PERMISSIONS.STAFF_MANAGE), (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const user = req.app.locals.db.prepare("SELECT id, role_id FROM users WHERE email = ?").get(email);
    if (!user) throw httpError(404, "حساب کارکنان پیدا نشد.");
    if (user.id === req.user.id) throw httpError(400, "حساب جاری را نمی‌توان حذف کرد.");
    if (user.role_id === "admin") {
      const admins = req.app.locals.db.prepare("SELECT COUNT(*) AS n FROM users WHERE role_id = 'admin'").get().n;
      if (admins <= 1) throw httpError(400, "آخرین مدیر اصلی را نمی‌توان حذف کرد.");
    }
    req.app.locals.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    req.app.locals.db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
    recordAdminEvent(req, "delete-staff", email, "");
    res.json({ ok: true });
  });

  router.put("/settings", requirePermission(PERMISSIONS.SETTINGS_MANAGE), (req, res) => {
    const current = mergeSiteSettings(Object.fromEntries(
      req.app.locals.db.prepare("SELECT key, value FROM site_settings").all().map((row) => [row.key, row.value])
    ));
    let patch;
    try {
      patch = validateSiteSettings({
        title: req.body?.title ?? current.title,
        description: req.body?.description ?? current.description,
        heroTitle: req.body?.heroTitle ?? current.heroTitle,
        heroAccent: req.body?.heroAccent ?? current.heroAccent,
        heroText: req.body?.heroText ?? current.heroText,
        newsletterTitle: req.body?.newsletterTitle ?? current.newsletterTitle,
        newsletterText: req.body?.newsletterText ?? current.newsletterText
      });
    } catch {
      throw httpError(400, "عنوان یا متن صفحهٔ اصلی خارج از محدودهٔ مجاز است.");
    }
    const timestamp = new Date().toISOString();
    const save = req.app.locals.db.prepare(`INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`);
    for (const [key, value] of Object.entries(patch)) save.run(key, plainText(value, 220), timestamp);
    recordAdminEvent(req, "update-settings", "site", Object.keys(patch).join(","));
    res.json({ settings: mergeSiteSettings({ ...current, ...patch }) });
  });
}


import { createHash, randomBytes } from "node:crypto";
import { httpError } from "../utils/http-errors.js";
import { canonicalUrl } from "../utils/url.js";
import {
  plainText,
  displayDate,
  CATEGORY_IMAGES,
  jaccard,
  tokenSet,
  stripFeedBoilerplate
} from "../utils/text.js";
import { FALLBACK_ARTICLE_IMAGE } from "./images.js";
import { transaction } from "../database/db.js";

export const ARTICLE_STATUSES = [
  "fetched", "pending_processing", "processing", "pending_review",
  "approved", "published", "rejected", "failed", "draft"
];

const TRANSITIONS = {
  fetched: ["pending_processing", "rejected", "failed"],
  pending_processing: ["processing", "failed", "rejected", "pending_review"],
  processing: ["pending_review", "failed"],
  pending_review: ["approved", "rejected", "published", "draft"],
  approved: ["published", "rejected", "pending_review"],
  published: ["draft", "rejected", "pending_review"],
  rejected: ["pending_review", "draft"],
  failed: ["pending_processing", "pending_review", "rejected", "draft"],
  draft: ["published", "pending_review", "approved", "rejected"]
};

export function canTransition(from, to) {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

function keywordsOf(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed)
      ? parsed.filter((item) => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function toPublicArticle(row) {
  const article = {
    id: row.id,
    title: row.title,
    summary: stripFeedBoilerplate(row.summary) || row.summary,
    content: stripFeedBoilerplate(row.content) || row.content,
    image: row.image,
    category: row.category_id,
    date: row.display_date,
    source: row.source_name,
    sourceUrl: row.original_url,
    featured: row.featured === 1,
    isSample: row.is_sample === 1,
    views: row.views,
    status: "published",
    author: row.author || row.source_name,
    aiGenerated: row.ai_generated === 1,
    translated: Boolean(
      row.original_language &&
      row.original_language !== "fa" &&
      row.title &&
      row.original_title &&
      row.title !== row.original_title
    ),
    keywords: keywordsOf(row.keywords)
  };

  if (row.region === "iran" || row.region === "international") {
    article.region = row.region;
  }

  return article;
}

export function toAdminArticle(row) {
  return {
    ...toPublicArticle(row),
    status: row.status,
    originalTitle: row.original_title,
    originalLanguage: row.original_language || "",
    originalContent: row.original_content || "",
    excerpt: stripFeedBoilerplate(row.excerpt) || row.excerpt,
    region: row.region,
    collectedAt: row.collected_at,
    originalPublishedAt: row.original_published_at,
    scheduledAt: row.scheduled_at,
    reviewNote: row.review_note,
    duplicateOf: row.duplicate_of || "",
    sourceId: row.source_id,
    aiGenerated: row.ai_generated === 1
  };
}

function articleId(seed) {
  return `n-${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}

function publishedIso(value) {
  if (!value) return null;

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function cleanImage(value, category) {
  const image = String(value || "").trim();

  if (
    image.startsWith("assets/images/") &&
    !image.includes("..") &&
    !image.includes("\\")
  ) {
    return image.slice(0, 200);
  }

  try {
    const url = new URL(image);

    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.toString().slice(0, 500);
    }
  } catch {
    // استفاده از تصویر پیش‌فرض
  }

  return FALLBACK_ARTICLE_IMAGE;
}

export function findSimilarArticle(db, title, exceptId = "") {
  const tokens = tokenSet(title);

  const rows = db.prepare(`
    SELECT id, title, original_title
    FROM articles
    WHERE id != ? AND status != 'rejected'
    ORDER BY collected_at DESC
    LIMIT 250
  `).all(exceptId);

  let best = null;

  for (const row of rows) {
    const score = Math.max(
      jaccard(tokens, tokenSet(row.title)),
      jaccard(tokens, tokenSet(row.original_title))
    );

    if (score >= 0.82 && (!best || score > best.score)) {
      best = { id: row.id, score };
    }
  }

  return best;
}

export function insertCollectedArticle(db, source, item) {
  const originalUrl = item.link;
  let normalized;

  try {
    normalized = canonicalUrl(originalUrl);
  } catch {
    return { result: "invalid" };
  }

  const existing = db.prepare(`
    SELECT id FROM articles
    WHERE url_key = ? OR canonical_url = ?
  `).get(normalized, normalized);

  if (existing) {
    return {
      result: "duplicate",
      matchedId: existing.id,
      reason: "url"
    };
  }

  if (item.guid) {
    const byGuid = db.prepare(`
      SELECT id FROM articles
      WHERE source_id = ? AND external_id = ?
    `).get(source.id, item.guid);

    if (byGuid) {
      return {
        result: "duplicate",
        matchedId: byGuid.id,
        reason: "guid"
      };
    }
  }

  const similar = findSimilarArticle(db, item.title);

  if (similar) {
    return {
      result: "duplicate",
      matchedId: similar.id,
      reason: "title"
    };
  }

  const timestamp = new Date().toISOString();
  const id = articleId(`${source.id}|${normalized}`);
  const category = source.category_id || "ai";

  transaction(db, () => {
    db.prepare(`
      INSERT INTO articles (
        id, source_id, canonical_url, original_url, external_id,
        original_title, excerpt, title, summary, content,
        image, category_id, region, source_name,
        original_published_at, display_date, collected_at, status,
        author, url_key, created_at, updated_at
      )
      VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        'pending_processing', ?, ?, ?, ?
      )
    `).run(
      id,
      source.id,
      normalized,
      originalUrl,
      item.guid || null,
      item.title,
      item.excerpt || "",
      item.title,
      (item.excerpt || item.title).slice(0, 360),
      `${(item.excerpt || item.title).slice(0, 700)}\n\nاین متن هنوز پردازش تحریریه نشده است.`,
      FALLBACK_ARTICLE_IMAGE,
      category,
      source.region,
      source.name,
      publishedIso(item.published),
      displayDate(item.published),
      timestamp,
      source.name,
      normalized,
      timestamp,
      timestamp
    );

    db.prepare(`
      INSERT INTO processing_jobs (
        article_id, status, attempts, created_at, updated_at
      )
      VALUES (?, 'pending', 0, ?, ?)
    `).run(id, timestamp, timestamp);
  });

  return { result: "inserted", id };
}

export function recordDuplicate(db, sourceId, item, matchedId, reason) {
  db.prepare(`
    INSERT INTO duplicate_reports (
      source_id, url, title, matched_article_id, reason, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    sourceId,
    item.link || "",
    item.title || "",
    matchedId || null,
    reason,
    new Date().toISOString()
  );
}

export function logPublication(db, articleId, actor, action, fromStatus, toStatus) {
  db.prepare(`
    INSERT INTO publication_logs (
      article_id, actor_email, action, from_status, to_status, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    articleId,
    actor,
    action,
    fromStatus,
    toStatus,
    new Date().toISOString()
  );
}

function replaceTags(db, articleId, keywords) {
  db.prepare("DELETE FROM article_tags WHERE article_id = ?").run(articleId);

  const insertTag = db.prepare(`
    INSERT INTO tags (name)
    VALUES (?)
    ON CONFLICT(name) DO NOTHING
  `);

  const findTag = db.prepare("SELECT id FROM tags WHERE name = ?");

  const link = db.prepare(`
    INSERT OR IGNORE INTO article_tags (article_id, tag_id)
    VALUES (?, ?)
  `);

  for (const keyword of keywords) {
    insertTag.run(keyword);

    const tag = findTag.get(keyword);

    if (tag) {
      link.run(articleId, tag.id);
    }
  }
}

export function saveProcessedArticle(db, articleId, result) {
  const timestamp = new Date().toISOString();
  const originalContent = result.originalContent || "";

  transaction(db, () => {
    db.prepare(`
      UPDATE articles SET
        title = ?,
        summary = ?,
        content = ?,
        original_content = CASE
          WHEN ? <> '' THEN ?
          ELSE original_content
        END,
        category_id = ?,
        image = ?,
        original_language = ?,
        keywords = ?,
        ai_generated = ?,
        status = 'pending_review',
        review_note = ?,
        duplicate_of = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      result.title,
      result.summary,
      result.content,
      originalContent,
      originalContent,
      result.category,
      getArticle(db, articleId)?.image || FALLBACK_ARTICLE_IMAGE,
      result.language,
      JSON.stringify(result.keywords),
      result.aiGenerated ? 1 : 0,
      result.reviewNote || "",
      result.duplicateOf || null,
      timestamp,
      articleId
    );

    db.prepare(`
      INSERT INTO article_translations (
        article_id, language, title, summary, provider, model,
        created_at, updated_at
      )
      VALUES (?, 'fa', ?, ?, ?, ?, ?, ?)
      ON CONFLICT(article_id) DO UPDATE SET
        title = excluded.title,
        summary = excluded.summary,
        provider = excluded.provider,
        model = excluded.model,
        updated_at = excluded.updated_at
    `).run(
      articleId,
      result.title,
      result.summary,
      result.provider || null,
      result.model || null,
      timestamp,
      timestamp
    );

    replaceTags(db, articleId, result.keywords);

    db.prepare(`
      UPDATE processing_jobs
      SET status = 'done', updated_at = ?
      WHERE article_id = ? AND status != 'done'
    `).run(timestamp, articleId);
  });
}

export function markProcessingFailed(db, articleId, message) {
  const timestamp = new Date().toISOString();

  const article = db.prepare(`
    SELECT original_title, excerpt
    FROM articles
    WHERE id = ?
  `).get(articleId);

  if (!article) return;

  const summary = plainText(
    article.excerpt || article.original_title,
    360
  );

  db.prepare(`
    UPDATE articles
    SET status = 'failed',
        title = ?,
        summary = ?,
        content = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    article.original_title,
    summary || article.original_title,
    `${summary || article.original_title}\n\nپردازش این خبر ناموفق بود و متن اصلی برای تلاش دوباره نگه داشته شده است.`,
    timestamp,
    articleId
  );

  db.prepare(`
    UPDATE processing_jobs
    SET status = 'failed',
        attempts = attempts + 1,
        last_error = ?,
        updated_at = ?
    WHERE article_id = ?
  `).run(
    String(message || "Unknown error").slice(0, 500),
    timestamp,
    articleId
  );
}

export function listPublicArticles(db, { limit = 50, offset = 0 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  const total = db.prepare(`
    SELECT COUNT(*) AS n
    FROM articles
    WHERE status = 'published'
  `).get().n;

  const articles = db.prepare(`
    SELECT *
    FROM articles
    WHERE status = 'published'
    ORDER BY display_date DESC, collected_at DESC
    LIMIT ? OFFSET ?
  `).all(safeLimit, safeOffset);

  return {
    articles,
    total,
    limit: safeLimit,
    offset: safeOffset
  };
}

export function getArticle(db, id) {
  return db.prepare("SELECT * FROM articles WHERE id = ?").get(id);
}

export function listAdminArticles(db, { limit = 100, offset = 0 } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 100);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  const total = db.prepare("SELECT COUNT(*) AS n FROM articles").get().n;

  const articles = db.prepare(`
    SELECT *
    FROM articles
    ORDER BY collected_at DESC
    LIMIT ? OFFSET ?
  `).all(safeLimit, safeOffset);

  return {
    articles,
    total,
    limit: safeLimit,
    offset: safeOffset
  };
}

function cleanKeywords(value) {
  const source = Array.isArray(value)
    ? value
    : String(value ?? "").split(/[,،]/);

  const keywords = [];

  for (const item of source) {
    const keyword = plainText(item, 40);

    if (keyword && !keywords.includes(keyword)) {
      keywords.push(keyword);
    }
  }

  return keywords.slice(0, 8);
}

export function createManualArticle(db, input, actor) {
  const title = plainText(input.title, 140);
  const summary = plainText(input.summary, 300);
  const content = plainText(input.content, 4000, { keepLines: true });
  const source = plainText(input.source, 80);
  const author = plainText(input.author, 80) || source;

  if (!title || !summary || !content || !source) {
    throw httpError(400, "عنوان، خلاصه، متن و منبع خبر الزامی است.");
  }

  let normalized;

  try {
    normalized = canonicalUrl(input.sourceUrl);
  } catch {
    throw httpError(400, "پیوند منبع معتبر نیست.");
  }

  if (
    db.prepare("SELECT id FROM articles WHERE canonical_url = ?").get(normalized)
  ) {
    throw httpError(409, "خبری با این پیوند منبع قبلاً ثبت شده است.");
  }

  const category = CATEGORY_IMAGES[input.category] ? input.category : null;

  if (!category) {
    throw httpError(400, "دسته‌بندی معتبر نیست.");
  }

  const status = input.status === "published" ? "published" : "draft";
  const timestamp = new Date().toISOString();
  const id = `manual-${randomBytes(8).toString("hex")}`;
  const region = input.region === "iran" ? "iran" : "international";
  const keywords = cleanKeywords(input.keywords);

  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || "")
    ? input.date
    : displayDate(timestamp);

  transaction(db, () => {
    db.prepare(`
      INSERT INTO articles (
        id, canonical_url, original_url, original_title,
        original_language, excerpt, title, summary, content,
        image, category_id, region, source_name,
        original_published_at, display_date, collected_at, status,
        featured, author, keywords, url_key, created_at, updated_at
      )
      VALUES (
        ?, ?, ?, ?, 'fa', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?, ?
      )
    `).run(
      id,
      normalized,
      input.sourceUrl,
      title,
      summary,
      title,
      summary,
      content,
      cleanImage(input.image, category),
      category,
      region,
      source,
      `${date}T00:00:00.000Z`,
      date,
      timestamp,
      status,
      input.featured ? 1 : 0,
      author,
      JSON.stringify(keywords),
      normalized,
      timestamp,
      timestamp
    );

    replaceTags(db, id, keywords);

    logPublication(
      db,
      id,
      actor,
      status === "published" ? "publish" : "draft",
      null,
      status
    );
  });

  return getArticle(db, id);
}

function refuseBlockedPublish(article) {
  if (article.duplicate_of) {
    throw httpError(
      409,
      "این خبر تکراری علامت خورده است و تا رفع تعارض منتشر نمی‌شود."
    );
  }
}

export function clearDuplicate(db, id, actor) {
  const current = getArticle(db, id);

  if (!current) {
    throw httpError(404, "خبر پیدا نشد.");
  }

  const timestamp = new Date().toISOString();

  db.prepare(`
    UPDATE articles
    SET duplicate_of = NULL, review_note = '', updated_at = ?
    WHERE id = ?
  `).run(timestamp, id);

  logPublication(
    db,
    id,
    actor,
    "resolve-duplicate",
    current.status,
    current.status
  );

  return getArticle(db, id);
}

export function updateArticle(db, id, input, actor, options = {}) {
  const current = getArticle(db, id);

  if (!current) {
    throw httpError(404, "خبر پیدا نشد.");
  }

  const title = plainText(input.title, 180);
  const summary = plainText(input.summary, 500);
  const content = plainText(input.content, 4000, { keepLines: true });

  if (!title || !summary || !content) {
    throw httpError(400, "عنوان، خلاصه و متن خبر الزامی است.");
  }

  const category = CATEGORY_IMAGES[input.category]
    ? input.category
    : current.category_id;

  const region =
    input.region === "iran" || input.region === "international"
      ? input.region
      : current.region;

  const keywords =
    input.keywords === undefined
      ? keywordsOf(current.keywords)
      : cleanKeywords(input.keywords);

  let nextStatus = current.status;

  if (input.status && input.status !== current.status) {
    if (
      !ARTICLE_STATUSES.includes(input.status) ||
      !canTransition(current.status, input.status)
    ) {
      throw httpError(400, "تغییر وضعیت درخواست‌شده مجاز نیست.");
    }

    nextStatus = input.status;
  }

  let scheduledAt = current.scheduled_at;

  if (input.scheduledAt === null) {
    scheduledAt = null;
  }

  if (typeof input.scheduledAt === "string" && input.scheduledAt) {
    const parsed = new Date(input.scheduledAt);

    if (Number.isNaN(parsed.getTime())) {
      throw httpError(400, "زمان‌بندی انتشار معتبر نیست.");
    }

    scheduledAt = parsed.toISOString();

    if (current.status !== "approved" && !canTransition(current.status, "approved")) {
      throw httpError(400, "این خبر را نمی‌توان زمان‌بندی کرد.");
    }

    nextStatus = "approved";
  }

  if (nextStatus === "published") {
    if (!options.allowPublish) {
      throw httpError(403, "انتشار خبر به مجوز news:publish نیاز دارد.");
    }

    refuseBlockedPublish(current);
    scheduledAt = null;
  }

  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || "")
    ? input.date
    : current.display_date;

  let normalized = current.canonical_url;
  let originalUrl = current.original_url;

  if (input.sourceUrl && input.sourceUrl !== current.original_url) {
    try {
      normalized = canonicalUrl(input.sourceUrl);
      originalUrl = new URL(input.sourceUrl).toString();
    } catch {
      throw httpError(400, "پیوند منبع معتبر نیست.");
    }

    const clash = db.prepare(`
      SELECT id
      FROM articles
      WHERE canonical_url = ? AND id != ?
    `).get(normalized, id);

    if (clash) {
      throw httpError(409, "خبری با این پیوند منبع قبلاً ثبت شده است.");
    }
  }

  const timestamp = new Date().toISOString();

  transaction(db, () => {
    db.prepare(`
      UPDATE articles SET
        title = ?,
        summary = ?,
        content = ?,
        category_id = ?,
        image = ?,
        region = ?,
        source_name = ?,
        author = ?,
        featured = ?,
        keywords = ?,
        status = ?,
        display_date = ?,
        scheduled_at = ?,
        canonical_url = ?,
        original_url = ?,
        url_key = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      title,
      summary,
      content,
      category,
      input.image ? cleanImage(input.image, category) : current.image,
      region,
      plainText(input.source, 80) || current.source_name,
      plainText(input.author, 80) || current.author,
      input.featured ? 1 : 0,
      JSON.stringify(keywords),
      nextStatus,
      date,
      scheduledAt,
      normalized,
      originalUrl,
      normalized,
      timestamp,
      id
    );

    replaceTags(db, id, keywords);

    if (nextStatus !== current.status) {
      logPublication(
        db,
        id,
        actor,
        nextStatus,
        current.status,
        nextStatus
      );
    }
  });

  return getArticle(db, id);
}

export function setArticleStatus(db, id, status, actor, { scheduledAt } = {}) {
  const current = getArticle(db, id);

  if (!current) {
    throw httpError(404, "خبر پیدا نشد.");
  }

  if (!canTransition(current.status, status)) {
    throw httpError(400, "تغییر وضعیت درخواست‌شده مجاز نیست.");
  }

  if (status === "published") {
    refuseBlockedPublish(current);
  }

  const timestamp = new Date().toISOString();
  let schedule = null;

  if (scheduledAt) {
    const parsed = new Date(scheduledAt);

    if (Number.isNaN(parsed.getTime())) {
      throw httpError(400, "زمان‌بندی انتشار معتبر نیست.");
    }

    schedule = parsed.toISOString();
  }

  db.prepare(`
    UPDATE articles
    SET status = ?, scheduled_at = ?, updated_at = ?
    WHERE id = ?
  `).run(
    status,
    status === "published" ? null : schedule,
    timestamp,
    id
  );

  logPublication(db, id, actor, status, current.status, status);

  return getArticle(db, id);
}

export function removeArticle(db, id, actor) {
  const current = getArticle(db, id);

  if (!current) {
    throw httpError(404, "خبر پیدا نشد.");
  }

  logPublication(db, id, actor, "delete", current.status, null);

  db.prepare("DELETE FROM articles WHERE id = ?").run(id);
}

export function publishDueArticles(db) {
  const now = new Date().toISOString();

  const due = db.prepare(`
    SELECT id, status
    FROM articles
    WHERE status = 'approved'
      AND scheduled_at IS NOT NULL
      AND scheduled_at <= ?
      AND (duplicate_of IS NULL OR duplicate_of = '')
  `).all(now);

  let published = 0;

  for (const article of due) {
    const result = db.prepare(`
      UPDATE articles
      SET status = 'published',
          scheduled_at = NULL,
          updated_at = ?
      WHERE id = ?
        AND status = 'approved'
        AND (duplicate_of IS NULL OR duplicate_of = '')
    `).run(now, article.id);

    if (!result.changes) continue;

    logPublication(
      db,
      article.id,
      "scheduler",
      "publish",
      article.status,
      "published"
    );

    published += 1;
  }

  return published;
}

export function incrementViews(db, id) {
  const result = db.prepare(`
    UPDATE articles
    SET views = views + 1
    WHERE id = ? AND status = 'published'
  `).run(id);

  if (!result.changes) return null;

  return db.prepare("SELECT views FROM articles WHERE id = ?").get(id).views;
}

export function dashboardStats(db) {
  const count = (status) =>
    db.prepare("SELECT COUNT(*) AS n FROM articles WHERE status = ?").get(status).n;

  const last = db.prepare(`
    SELECT finished_at
    FROM collection_logs
    WHERE status = 'success'
    ORDER BY finished_at DESC
    LIMIT 1
  `).get();

  const today = new Date().toISOString().slice(0, 10);

  const collectedToday = db.prepare(`
    SELECT COUNT(*) AS n
    FROM articles
    WHERE collected_at >= ? AND is_sample = 0
  `).get(`${today}T00:00:00.000Z`).n;

  const daily = db.prepare(`
    SELECT substr(collected_at, 1, 10) AS day, COUNT(*) AS n
    FROM articles
    WHERE is_sample = 0 AND collected_at >= ?
    GROUP BY day
    ORDER BY day
  `).all(new Date(Date.now() - 6 * 86400000).toISOString());

  return {
    total: db.prepare("SELECT COUNT(*) AS n FROM articles").get().n,
    published: count("published"),
    pendingReview: count("pending_review"),
    rejected: count("rejected"),
    failed: count("failed"),
    drafts: count("draft"),
    activeSources: db.prepare("SELECT COUNT(*) AS n FROM news_sources WHERE enabled = 1").get().n,
    lastSuccessfulCollection: last?.finished_at || null,
    collectedToday,
    daily,
    users: db.prepare("SELECT COUNT(*) AS n FROM users").get().n
  };
}
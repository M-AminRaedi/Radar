import { httpError } from "../utils/http-errors.js";
import { fetchPublicBuffer, fetchPublicText } from "../utils/ssrf.js";
import { CATEGORY_IMAGES, mentionsAi, plainText } from "../utils/text.js";
import { canonicalUrl } from "../utils/url.js";
import { parseFeed } from "./rss.js";
import { getArticle, insertCollectedArticle, recordDuplicate } from "./articles.js";
import { attachArticleImage, refreshPlaceholderImages } from "./images.js";
import { processQueue } from "./pipeline.js";

const PER_SOURCE_LIMIT = 20;

function startLog(db, sourceId) {
  const started = new Date().toISOString();
  const result = db.prepare(`INSERT INTO collection_logs
    (source_id, started_at, status, message) VALUES (?, ?, 'running', '')`).run(sourceId, started);
  return { id: Number(result.lastInsertRowid), started };
}

function finishLog(db, logId, sourceId, status, counts, message) {
  const finished = new Date().toISOString();
  db.prepare(`UPDATE collection_logs SET finished_at = ?, status = ?, fetched_count = ?, inserted_count = ?,
    duplicate_count = ?, message = ? WHERE id = ?`).run(
    finished, status, counts.fetched, counts.inserted, counts.duplicates, message.slice(0, 500), logId
  );
  if (status === "success") {
    db.prepare("UPDATE news_sources SET last_fetched_at = ?, last_success_at = ?, last_error = '', updated_at = ? WHERE id = ?")
      .run(finished, finished, finished, sourceId);
  } else {
    db.prepare("UPDATE news_sources SET last_fetched_at = ?, last_error = ?, updated_at = ? WHERE id = ?")
      .run(finished, message.slice(0, 300), finished, sourceId);
  }
}

export async function collectSource(db, source, deps = {}) {
  const runtime = {
    fetchText: deps.fetchText || fetchPublicText,
    fetchBuffer: deps.fetchBuffer || fetchPublicBuffer,
    rootDir: deps.rootDir
  };
  const log = startLog(db, source.id);
  const counts = { fetched: 0, inserted: 0, duplicates: 0 };
  try {
    const xml = await runtime.fetchText(source.url);
    const items = parseFeed(xml).slice(0, PER_SOURCE_LIMIT);
    counts.fetched = items.length;
    for (const item of items) {
      if (source.keyword_filter && !mentionsAi(`${item.title} ${item.excerpt}`)) continue;
      const outcome = insertCollectedArticle(db, source, item);
      if (outcome.result === "inserted") {
        counts.inserted += 1;
        const stored = getArticle(db, outcome.id);
        if (stored) await attachArticleImage(db, { ...stored, images: item.images || [] }, runtime);
      }
      if (outcome.result === "duplicate") {
        counts.duplicates += 1;
        recordDuplicate(db, source.id, item, outcome.matchedId, outcome.reason);
      }
    }
    finishLog(db, log.id, source.id, "success", counts, counts.inserted ? "جمع‌آوری انجام شد." : "خبر تازه‌ای نبود.");
    return counts;
  } catch (error) {
    finishLog(db, log.id, source.id, "error", counts, error.message || "جمع‌آوری ناموفق بود.");
    return { ...counts, error: error.message };
  }
}

function collectionDeps(config, deps = {}) {
  return {
    fetchText: deps.fetchText || fetchPublicText,
    fetchBuffer: deps.fetchBuffer || fetchPublicBuffer,
    rootDir: deps.rootDir || config.rootDir
  };
}

export async function collectEnabledSources(db, config, deps = {}) {
  const runtime = collectionDeps(config, deps);
  const sources = db.prepare("SELECT * FROM news_sources WHERE enabled = 1 ORDER BY id").all();
  const results = [];
  for (const source of sources) {
    results.push({ id: source.id, name: source.name, ...(await collectSource(db, source, runtime)) });
  }
  await refreshPlaceholderImages(db, runtime, { limit: deps.imageLimit ?? 80 });
  await processQueue(db, config, {
    aiComplete: deps.aiComplete,
    limit: deps.processLimit ?? 30,
    fetchText: runtime.fetchText,
    fetchBuffer: runtime.fetchBuffer,
    rootDir: runtime.rootDir
  });
  return results;
}

export function listSources(db) {
  return db.prepare("SELECT * FROM news_sources ORDER BY enabled DESC, name").all();
}

export function getSource(db, id) {
  return db.prepare("SELECT * FROM news_sources WHERE id = ?").get(id);
}

function cleanSource(input, current = {}) {
  const name = plainText(input.name, 80);
  if (!name) throw httpError(400, "نام منبع الزامی است.");
  let url;
  try {
    url = canonicalUrl(input.url);
  } catch {
    throw httpError(400, "نشانی خوراک معتبر نیست.");
  }
  const kind = ["rss", "atom", "api", "arxiv"].includes(input.kind) ? input.kind : (current.kind || "rss");
  const region = input.region === "iran" ? "iran" : (input.region === "international" ? "international" : (current.region || "international"));
  const category = input.categoryId || input.category_id || current.category_id || "ai";
  if (!CATEGORY_IMAGES[category]) throw httpError(400, "دسته‌بندی منبع معتبر نیست.");
  const keywordFilter = input.keywordFilter !== undefined
    ? Boolean(input.keywordFilter)
    : Boolean(current.keyword_filter);
  const enabled = input.enabled !== undefined ? (input.enabled === false || input.enabled === 0 ? 0 : 1) : (current.enabled ?? 1);
  return { name, url, kind, region, category, keywordFilter, enabled };
}

export function createSource(db, input) {
  const source = cleanSource(input);
  if (db.prepare("SELECT id FROM news_sources WHERE url = ?").get(source.url)) {
    throw httpError(409, "این نشانی قبلاً ثبت شده است.");
  }
  const timestamp = new Date().toISOString();
  const result = db.prepare(`INSERT INTO news_sources
    (name, url, kind, region, category_id, keyword_filter, enabled, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    source.name, source.url, source.kind, source.region, source.category,
    source.keywordFilter ? 1 : 0, source.enabled, timestamp, timestamp
  );
  return getSource(db, Number(result.lastInsertRowid));
}

export function updateSource(db, id, input) {
  const current = getSource(db, id);
  if (!current) throw httpError(404, "منبع پیدا نشد.");
  const source = cleanSource({ ...current, ...input, url: input.url || current.url, name: input.name || current.name }, current);
  const clash = db.prepare("SELECT id FROM news_sources WHERE url = ? AND id != ?").get(source.url, id);
  if (clash) throw httpError(409, "این نشانی قبلاً ثبت شده است.");
  db.prepare(`UPDATE news_sources SET name = ?, url = ?, kind = ?, region = ?, category_id = ?,
    keyword_filter = ?, enabled = ?, updated_at = ? WHERE id = ?`).run(
    source.name, source.url, source.kind, source.region, source.category,
    source.keywordFilter ? 1 : 0, source.enabled, new Date().toISOString(), id
  );
  return getSource(db, id);
}

export function setSourceEnabled(db, id, enabled) {
  const current = getSource(db, id);
  if (!current) throw httpError(404, "منبع پیدا نشد.");
  db.prepare("UPDATE news_sources SET enabled = ?, updated_at = ? WHERE id = ?")
    .run(enabled ? 1 : 0, new Date().toISOString(), id);
  return getSource(db, id);
}

export function removeSource(db, id) {
  const current = getSource(db, id);
  if (!current) throw httpError(404, "منبع پیدا نشد.");
  db.prepare("DELETE FROM news_sources WHERE id = ?").run(id);
}

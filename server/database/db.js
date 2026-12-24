import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../utils/passwords.js";
import { resolveSeedPasswords } from "../config/env.js";
import { canonicalUrl } from "../utils/url.js";
import { runMigrations } from "./migrate.js";
import { DEFAULT_SITE_SETTINGS } from "../../js/site-settings.js";

const CATEGORIES = [
  ["ai", "هوش مصنوعی", "assets/images/topic-ai.svg"],
  ["ml", "یادگیری ماشین", "assets/images/topic-ml.svg"],
  ["deep-learning", "یادگیری عمیق", "assets/images/topic-deep-learning.svg"],
  ["genai", "هوش مصنوعی مولد", "assets/images/topic-genai.svg"],
  ["llm", "مدل‌های زبانی بزرگ (LLM)", "assets/images/topic-llm.svg"],
  ["robotics", "رباتیک", "assets/images/topic-robotics.svg"],
  ["nlp", "پردازش زبان طبیعی", "assets/images/topic-nlp.svg"],
  ["vision", "بینایی ماشین", "assets/images/topic-vision.svg"],
  ["startups", "استارتاپ‌های هوش مصنوعی", "assets/images/topic-startups.svg"],
  ["research", "تحقیقات و پژوهش‌ها", "assets/images/topic-research.svg"]
];

const SOURCES = [
  ["arXiv cs.AI", "https://export.arxiv.org/rss/cs.AI", "arxiv", "international", "research", 0],
  ["arXiv cs.LG", "https://export.arxiv.org/rss/cs.LG", "arxiv", "international", "ml", 0],
  ["arXiv cs.CL", "https://export.arxiv.org/rss/cs.CL", "arxiv", "international", "nlp", 0],
  ["arXiv cs.CV", "https://export.arxiv.org/rss/cs.CV", "arxiv", "international", "vision", 0],
  ["arXiv cs.RO", "https://export.arxiv.org/rss/cs.RO", "arxiv", "international", "robotics", 0],
  ["OpenAI News", "https://openai.com/news/rss.xml", "rss", "international", "genai", 0],
  ["Google AI Blog", "https://blog.google/technology/ai/rss/", "rss", "international", "ai", 0],
  ["Google DeepMind", "https://deepmind.google/blog/rss.xml", "rss", "international", "research", 0],
  ["Hugging Face Blog", "https://huggingface.co/blog/feed.xml", "rss", "international", "llm", 0],
  ["The Verge AI", "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "rss", "international", "ai", 0],
  ["MIT News AI", "https://news.mit.edu/rss/topic/artificial-intelligence2", "rss", "international", "research", 0],
  ["زومیت", "https://www.zoomit.ir/feed/", "rss", "iran", "ai", 1],
  ["دیجیاتو", "https://digiato.com/feed/", "rss", "iran", "ai", 1],
  ["ایسنا", "https://www.isna.ir/rss", "rss", "iran", "ai", 1]
];

function nowIso() {
  return new Date().toISOString();
}

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA busy_timeout = 1500");
  const schema = fs.readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
  db.exec(schema);
  runMigrations(db);
  return db;
}

async function ensureUser(db, email, password, role, name) {
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return;
  const timestamp = nowIso();
  db.prepare(`INSERT INTO users (email, password_hash, display_name, role_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)`).run(email, await hashPassword(password), name, role, timestamp, timestamp);
}

function seedCategories(db) {
  const insert = db.prepare("INSERT OR IGNORE INTO categories (id, name, image, sort_order) VALUES (?, ?, ?, ?)");
  CATEGORIES.forEach((category, index) => insert.run(...category, index));
}

function seedSources(db) {
  const insert = db.prepare(`INSERT OR IGNORE INTO news_sources
    (name, url, kind, region, category_id, keyword_filter, enabled, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`);
  const timestamp = nowIso();
  for (const source of SOURCES) insert.run(...source, timestamp, timestamp);
}

function seedSettings(db) {
  const timestamp = nowIso();
  const insert = db.prepare("INSERT OR IGNORE INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)");
  for (const [key, value] of Object.entries(DEFAULT_SITE_SETTINGS)) insert.run(key, value, timestamp);
}

function seedSamples(db, newsFile) {
  if (!newsFile || !fs.existsSync(newsFile)) return;
  const samples = JSON.parse(fs.readFileSync(newsFile, "utf8"));
  const insert = db.prepare(`INSERT OR IGNORE INTO articles (
    id, canonical_url, original_url, original_title, original_language, excerpt, title, summary, content,
    image, category_id, region, source_name, original_published_at, display_date, collected_at, status,
    featured, is_sample, ai_generated, views, author, keywords, url_key, created_at, updated_at
  ) VALUES (
    @id, @canonical_url, @original_url, @original_title, 'fa', @excerpt, @title, @summary, @content,
    @image, @category_id, 'international', @source_name, @original_published_at, @display_date, @collected_at,
    'draft', @featured, 1, 0, @views, @author, '[]', @canonical_url, @created_at, @updated_at
  )`);
  const timestamp = nowIso();
  for (const article of samples) {
    insert.run({
      id: article.id,
      canonical_url: canonicalUrl(article.sourceUrl),
      original_url: article.sourceUrl,
      original_title: article.title,
      excerpt: article.summary,
      title: article.title,
      summary: article.summary,
      content: article.content,
      image: article.image,
      category_id: article.category,
      source_name: article.source,
      original_published_at: `${article.date}T00:00:00.000Z`,
      display_date: article.date,
      collected_at: timestamp,
      featured: article.featured ? 1 : 0,
      views: Number.isInteger(article.views) ? article.views : 0,
      author: article.source,
      created_at: timestamp,
      updated_at: timestamp
    });
  }
}

export async function initializeDatabase(db, config, options = {}) {
  db.exec("BEGIN");
  try {
    db.prepare("INSERT OR IGNORE INTO roles (id, name) VALUES ('admin', 'مدیر اصلی'), ('manager', 'مدیر محتوا'), ('user', 'کاربر')").run();
    seedCategories(db);
    if (options.seedSources !== false) seedSources(db);
    seedSettings(db);
    if (options.seedSamples !== false && config.nodeEnv !== "production") seedSamples(db, config.newsFile);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const passwords = resolveSeedPasswords(config);
  await ensureUser(db, passwords.admin.email, passwords.admin.password, "admin", "مدیر اصلی");
  await ensureUser(db, passwords.manager.email, passwords.manager.password, "manager", "مدیر محتوا");
}

export function transaction(db, work) {
  db.exec("BEGIN");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

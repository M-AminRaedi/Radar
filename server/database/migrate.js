
import { canonicalUrl } from "../utils/url.js";

function hasColumn(db, table, name) {
  return db.prepare(`PRAGMA table_info(${table})`)
    .all()
    .some((column) => column.name === name);
}

function migration002(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS job_locks (
    name TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    acquired_at TEXT NOT NULL
  )`);

  db.exec(`CREATE TABLE IF NOT EXISTS admin_events (
    id INTEGER PRIMARY KEY,
    actor_email TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`);

  if (!hasColumn(db, "articles", "duplicate_of")) {
    db.exec("ALTER TABLE articles ADD COLUMN duplicate_of TEXT");
  }

  if (!hasColumn(db, "articles", "url_key")) {
    db.exec("ALTER TABLE articles ADD COLUMN url_key TEXT");
  }

  const rows = db.prepare(
    "SELECT id, canonical_url, url_key FROM articles"
  ).all();

  const seen = new Map();
  const assign = db.prepare(
    "UPDATE articles SET url_key = ? WHERE id = ?"
  );

  for (const row of rows) {
    let key = row.url_key;

    if (!key) {
      try {
        key = canonicalUrl(row.canonical_url);
      } catch {
        key = row.canonical_url;
      }
    }

    if (seen.has(key) && seen.get(key) !== row.id) {
      key = `${key}#${row.id}`;
    }

    seen.set(key, row.id);

    if (key !== row.url_key) {
      assign.run(key, row.id);
    }
  }

  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_articles_url_key ON articles(url_key)"
  );

  const timestamp = new Date().toISOString();

  const samples = db.prepare(`
    SELECT id, status
    FROM articles
    WHERE is_sample = 1 AND status = 'published'
  `).all();

  const unpublish = db.prepare(`
    UPDATE articles
    SET status = 'draft', updated_at = ?
    WHERE id = ?
  `);

  const log = db.prepare(`
    INSERT INTO publication_logs (
      article_id, actor_email, action, from_status, to_status, created_at
    )
    VALUES (?, 'migration', 'unpublish-sample', ?, 'draft', ?)
  `);

  for (const sample of samples) {
    unpublish.run(timestamp, sample.id);
    log.run(sample.id, sample.status, timestamp);
  }
}

function migration003(db) {
  if (!hasColumn(db, "articles", "original_content")) {
    db.exec(`
      ALTER TABLE articles
      ADD COLUMN original_content TEXT NOT NULL DEFAULT ''
    `);
  }
}

const MIGRATIONS = [
  { id: "001-initial", up() {} },
  { id: "002-ops", up: migration002 },
  { id: "003-original-content", up: migration003 }
];

export function runMigrations(db) {
  const applied = new Set(
    db.prepare("SELECT id FROM schema_migrations")
      .all()
      .map((row) => row.id)
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;

    db.exec("BEGIN");

    try {
      migration.up(db);

      db.prepare(`
        INSERT INTO schema_migrations (id, applied_at)
        VALUES (?, ?)
      `).run(migration.id, new Date().toISOString());

      db.exec("COMMIT");
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {
        // Transaction may already be closed.
      }

      throw error;
    }
  }
}

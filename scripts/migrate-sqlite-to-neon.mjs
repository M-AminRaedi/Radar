import { DatabaseSync } from "node:sqlite";
import { neon } from "@neondatabase/serverless";
import { loadDotEnv } from "../server/config/env.js";

loadDotEnv();

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL تنظیم نشده است.");
}

const sqlite = new DatabaseSync("server/data/radar.sqlite", {
  readOnly: true
});

const sql = neon(process.env.DATABASE_URL);

const tables = [
  "schema_migrations",
  "roles",
  "categories",
  "users",
  "news_sources",
  "articles",
  "sessions",
  "tags",
  "article_tags",
  "article_translations",
  "collection_logs",
  "processing_jobs",
  "publication_logs",
  "duplicate_reports",
  "user_favorites",
  "reading_history",
  "job_locks",
  "admin_events",
  "site_settings"
];

const booleanColumns = new Set([
  "is_active",
  "keyword_filter",
  "enabled",
  "featured",
  "is_sample",
  "ai_generated"
]);

const sequences = [
  "users",
  "sessions",
  "news_sources",
  "tags",
  "collection_logs",
  "processing_jobs",
  "publication_logs",
  "duplicate_reports",
  "reading_history",
  "admin_events"
];

try {
  for (const table of tables) {
    const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all();
    if (!rows.length) {
      console.log(`${table}: 0`);
      continue;
    }

    const columns = Object.keys(rows[0]);

    for (let start = 0; start < rows.length; start += 20) {
      const batch = rows.slice(start, start + 20);
      const params = [];
      const valueGroups = batch.map((row) => {
        const placeholders = columns.map((column) => {
          let value = row[column];
          if (booleanColumns.has(column) && value !== null) {
            value = Boolean(value);
          }
          params.push(value);
          return `$${params.length}`;
        });
        return `(${placeholders.join(", ")})`;
      });

      const query = `
        INSERT INTO "${table}" (${columns.map(c => `"${c}"`).join(", ")})
        VALUES ${valueGroups.join(", ")}
        ON CONFLICT DO NOTHING
      `;

      await sql.query(query, params);
    }

    console.log(`${table}: ${rows.length} records processed`);
  }

  for (const table of sequences) {
    await sql.query(`
      SELECT setval(
        pg_get_serial_sequence('${table}', 'id'),
        COALESCE(MAX(id), 1),
        COUNT(*) > 0
      )
      FROM "${table}"
    `);
  }

  console.log("\nMigration completed.");

  for (const table of ["users", "news_sources", "articles", "categories"]) {
    const result = await sql.query(`SELECT COUNT(*)::int AS count FROM "${table}"`);
    console.log(`Neon ${table}: ${result.rows[0].count}`);
  }
} catch (error) {
  console.error("\nMigration stopped:", error.message);
  process.exitCode = 1;
} finally {
  sqlite.close();
}

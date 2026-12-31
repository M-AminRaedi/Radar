import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDotEnv } from "../../config/env.js";
import { getPostgresPool, closePostgresConnection } from "./connection.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, "migrations");

loadDotEnv();

async function migrate() {
  const pool = getPostgresPool();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  const files = (await fs.readdir(migrationsDir))
    .filter((file) => /^\d+.*\.sql$/.test(file))
    .sort();

  for (const file of files) {
    const id = file.replace(/\.sql$/, "");
    const existing = await pool.query(
      "SELECT id FROM schema_migrations WHERE id = $1",
      [id]
    );

    if (existing.rowCount > 0) {
      console.log(`Already applied: ${id}`);
      continue;
    }

    const sql = await fs.readFile(
      path.join(migrationsDir, file),
      "utf8"
    );

    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (id, applied_at) VALUES ($1, $2)",
        [id, new Date().toISOString()]
      );
      await client.query("COMMIT");
      console.log(`Applied: ${id}`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

try {
  await migrate();
  console.log("PostgreSQL migrations completed.");
} catch (error) {
  console.error("PostgreSQL migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await closePostgresConnection();
}

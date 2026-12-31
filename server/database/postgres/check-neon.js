import { loadDotEnv } from "../../config/env.js";
import { getPostgresPool, closePostgresConnection } from "./connection.js";

loadDotEnv();

try {
  const pool = getPostgresPool();

  const migrations = await pool.query(
    "SELECT id, applied_at FROM schema_migrations ORDER BY id"
  );

  const columns = await pool.query(`
    SELECT column_name, data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'articles'
    ORDER BY ordinal_position
  `);

  console.log("Applied migrations:");
  console.table(migrations.rows);

  console.log("Articles table columns:");
  console.table(columns.rows);
} catch (error) {
  console.error("Neon inspection failed:", error.message || "(empty message)");
  console.error("Error code:", error.code || "not provided");
  console.error("Error name:", error.name || "not provided");
  process.exitCode = 1;
} finally {
  await closePostgresConnection();
}

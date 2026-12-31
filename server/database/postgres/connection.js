import pg from "pg";

const { Pool } = pg;
let pool;

export function getPostgresPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000
    });

    pool.on("error", (error) => {
      console.error("PostgreSQL pool error:", error.message);
    });
  }

  return pool;
}

export async function testPostgresConnection() {
  const result = await getPostgresPool().query(
    "SELECT current_database() AS database"
  );
  return result.rows[0];
}

export async function closePostgresConnection() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

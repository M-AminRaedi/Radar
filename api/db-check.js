import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  try {
    if (!process.env.DATABASE_URL) {
      return res.status(500).json({
        ok: false,
        error: 'DATABASE_URL is missing'
      });
    }

    const sql = neon(process.env.DATABASE_URL);
    const result = await sql`SELECT NOW() AS time`;

    return res.status(200).json({
      ok: true,
      message: 'Neon connected successfully',
      databaseTime: result[0].time
    });
  } catch (error) {
    console.error('Database check failed:', error.message);

    return res.status(500).json({
      ok: false,
      error: 'Database connection failed'
    });
  }
}

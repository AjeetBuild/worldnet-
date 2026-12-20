import pg from "pg";
import { createClient } from "redis";

const { Pool } = pg;

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const redis = createClient({ url: process.env.REDIS_URL });
redis.on("error", (error) => console.error("Redis client error:", error.message));

export async function connectServices() {
  await pool.query("SELECT 1");
  if (!redis.isOpen) await redis.connect();
}

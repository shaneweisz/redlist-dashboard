/**
 * The Red List database, opened read-only.
 *
 * It is a colleague's, and the login we have can write to it, so Postgres
 * won't stop a mistaken write: every session is opened with
 * default_transaction_read_only=on, and checked before it is used. The sync
 * reads it through DuckDB with the same settings (sync/sources/assessments.ts).
 * DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD in app/.env.local; without
 * DB_NAME, the release's database, as the sync opens it.
 */

import { Client } from "pg";
import { REDLIST_RELEASE_DATABASE } from "../../src/config/redlist-release";

export async function connectRedListDb(): Promise<Client> {
  const db = new Client({
    host: process.env.DB_HOST || "localhost",
    port: parseInt(process.env.DB_PORT || "5432", 10),
    database: process.env.DB_NAME || REDLIST_RELEASE_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    options: "-c default_transaction_read_only=on -c statement_timeout=600000",
    // A tunnel whose far end is gone would otherwise hang the connect for good.
    connectionTimeoutMillis: 15000,
  });
  await db.connect();
  try {
    const { rows } = await db.query("SELECT current_setting('default_transaction_read_only') AS ro");
    if (rows[0]?.ro !== "on") throw new Error("The Red List session is not read-only; refusing to continue.");
  } catch (e) {
    await db.end().catch(() => {});
    throw e;
  }
  return db;
}

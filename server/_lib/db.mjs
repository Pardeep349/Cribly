import mysql from 'mysql2/promise';
let pool;
function parseDatabaseUrl(value) {
  const url = new URL(value);
  return { host: url.hostname, port: Number(url.port || 3306),
    user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database: process.env.DB_NAME || decodeURIComponent(url.pathname.replace(/^\//, '')) };
}
export function getPool() {
  if (pool) return pool;
  const url = process.env.MYSQL_PUBLIC_URL || process.env.DATABASE_URL || process.env.MYSQL_URL;
  const config = url ? parseDatabaseUrl(url) : {
    host: process.env.MYSQLHOST || process.env.DB_HOST,
    port: Number(process.env.MYSQLPORT || process.env.DB_PORT || 3306),
    user: process.env.MYSQLUSER || process.env.DB_USER,
    password: process.env.MYSQLPASSWORD || process.env.DB_PASSWORD,
    database: process.env.MYSQLDATABASE || process.env.DB_NAME || 'cribly_db',
  };
  if (!config.host || !config.user || !config.password || !config.database)
    throw new Error('Database configuration is incomplete. Set DB_HOST, DB_USER, DB_PASSWORD and DB_NAME (or a database URL).');
  pool = mysql.createPool({
  ...config,
  waitForConnections: true,
  connectionLimit: 5,
  maxIdle: 2,
  idleTimeout: 60000,
  queueLimit: 0,
  enableKeepAlive: true,
  timezone: 'Z',
  decimalNumbers: false,
  allowPublicKeyRetrieval: true,

  ...(process.env.DB_SSL === 'true'
    ? {
        ssl: {
          rejectUnauthorized:
            process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
        }
      }
    : {})
});
  return pool;
}
export async function withTransaction(callback) {
  const connection = await getPool().getConnection();
  try { await connection.beginTransaction(); const result = await callback(connection); await connection.commit(); return result; }
  catch (error) { await connection.rollback(); throw error; }
  finally { connection.release(); }
}

import { getPool } from './db.mjs';
export function json(statusCode, body, headers = {}) {
  return { statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin', ...headers }, body: JSON.stringify(body) };
}
export function readBody(event) {
  if (!event.body) return {};
  try { return JSON.parse(event.isBase64Encoded ? Buffer.from(event.body,'base64').toString('utf8') : event.body); }
  catch { const error = new Error('Request body must be valid JSON.'); error.statusCode=400; throw error; }
}
export function method(event) { return event.httpMethod || event.requestContext?.http?.method || 'GET'; }
export function routePath(event) {
  let pathname = '';
  try { pathname = event.rawUrl ? new URL(event.rawUrl).pathname : ''; } catch {}
  if (!pathname) pathname = event.path || '/';
  pathname = pathname.replace(/^\/\.netlify\/functions\/api/, '').replace(/^\/api/, '');
  return pathname || '/';
}
export function cookieValue(event,name) {
  const header=event.headers?.cookie || event.headers?.Cookie || '';
  const item=header.split(';').map(v=>v.trim()).find(v=>v.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length+1)) : null;
}
export function sessionCookie(token,maxAgeSeconds=604800) {
  const localRuntime = process.env.NODE_ENV === 'development' || process.env.NETLIFY_DEV === 'true' || process.env.CONTEXT === 'dev';
  const secure = localRuntime ? '' : '; Secure';
  return `cribly_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}
export function clearSessionCookie() {
  const localRuntime = process.env.NODE_ENV === 'development' || process.env.NETLIFY_DEV === 'true' || process.env.CONTEXT === 'dev';
  const secure = localRuntime ? '' : '; Secure';
  return `cribly_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
export async function requireUser(event) {
  const token=cookieValue(event,'cribly_session');
  if (!token) { const e=new Error('Please log in to continue.'); e.statusCode=401; throw e; }
  const {createHash}=await import('node:crypto');
  const hash=createHash('sha256').update(token).digest('hex');
  const [rows]=await getPool().execute(
    `SELECT u.user_id,u.full_name,u.username,u.email,u.user_role FROM auth_sessions s
     JOIN users u ON u.user_id=s.user_id
     WHERE s.session_hash=? AND s.expires_at>UTC_TIMESTAMP() LIMIT 1`,[hash]);
  if (!rows.length) { const e=new Error('Your session has expired. Please log in again.'); e.statusCode=401; throw e; }
  await getPool().execute('UPDATE auth_sessions SET last_seen_at=UTC_TIMESTAMP() WHERE session_hash=?',[hash]);
  return rows[0];
}
export function assertSameOrigin(event) {
  const origin=event.headers?.origin || event.headers?.Origin;
  if (!origin) return;
  const allowed=(process.env.ALLOWED_ORIGINS || process.env.URL || '').split(',').map(v=>v.trim()).filter(Boolean);
  const requestOrigin=new URL(origin).origin;
  const host=event.headers?.host || event.headers?.Host;
  if (allowed.length && !allowed.includes(requestOrigin)) { const e=new Error('Request origin is not allowed.'); e.statusCode=403; throw e; }
  if (!allowed.length && host) {
    const proto=event.headers?.['x-forwarded-proto'] || 'https';
    if (requestOrigin !== `${proto}://${host}`) { const e=new Error('Cross-origin request rejected.'); e.statusCode=403; throw e; }
  }
}
export async function handleError(error) {
  console.error('Cribly API error:',error?.message || error);
  const status=Number(error?.statusCode)||500;
  return json(status,{message:status>=500?'The server could not complete the request. Please try again.':error.message});
}

import { createHash,randomBytes,scrypt as scryptCallback,timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getPool } from './db.mjs';
const scrypt=promisify(scryptCallback);
export async function hashPassword(password) {
  const salt=randomBytes(16);
  const key=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  return `scrypt$32768$8$1$${salt.toString('base64url')}$${Buffer.from(key).toString('base64url')}`;
}
export async function verifyPassword(password,encoded) {
  try {
    const [scheme,n,r,p,saltText,hashText]=encoded.split('$');
    if(scheme!=='scrypt') return false;
    const salt=Buffer.from(saltText,'base64url'), expected=Buffer.from(hashText,'base64url');
    const actual=Buffer.from(await scrypt(password,salt,expected.length,{N:Number(n),r:Number(r),p:Number(p),maxmem:64*1024*1024}));
    return actual.length===expected.length && timingSafeEqual(actual,expected);
  } catch { return false; }
}
export function createSessionToken() {
  const token=randomBytes(32).toString('base64url');
  return {token,hash:createHash('sha256').update(token).digest('hex')};
}
export async function enforceRateLimit(key,maxHits,windowSeconds) {
  const pool=getPool();
  const [rows]=await pool.execute('SELECT hits,window_started_at,blocked_until FROM auth_rate_limits WHERE bucket_key=? LIMIT 1',[key]);
  const now=Date.now(), row=rows[0];
  if(row?.blocked_until && new Date(row.blocked_until).getTime()>now) {
    const e=new Error('Too many attempts. Please wait before trying again.'); e.statusCode=429; throw e;
  }
  if(!row || now-new Date(row.window_started_at).getTime()>windowSeconds*1000) {
    await pool.execute(`INSERT INTO auth_rate_limits(bucket_key,hits,window_started_at,blocked_until)
      VALUES(?,1,UTC_TIMESTAMP(),NULL) ON DUPLICATE KEY UPDATE hits=1,window_started_at=UTC_TIMESTAMP(),blocked_until=NULL`,[key]);
    return;
  }
  const hits=Number(row.hits)+1, blocked=hits>maxHits?new Date(now+windowSeconds*1000):null;
  await pool.execute('UPDATE auth_rate_limits SET hits=?,blocked_until=? WHERE bucket_key=?',[hits,blocked,key]);
  if(blocked) { const e=new Error('Too many attempts. Please wait before trying again.'); e.statusCode=429; throw e; }
}
export function clientIp(event) {
  const raw=event.headers?.['x-nf-client-connection-ip']||event.headers?.['x-forwarded-for']||'';
  return String(raw).split(',')[0].trim()||'unknown';
}

// When signing fails with a bare "Forbidden", ask AMO why: prints the status and message of
// the account and add-on endpoints (never the keys). Usage: AMO_JWT_ISSUER=… AMO_JWT_SECRET=… node scripts/amo-check.mjs <guid>
import { createHmac, randomUUID } from 'node:crypto';
const iss = process.env.AMO_JWT_ISSUER, secret = process.env.AMO_JWT_SECRET, guid = process.argv[2];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
for (const path of ['accounts/profile/', `addons/addon/${encodeURIComponent(guid)}/`, `addons/addon/${encodeURIComponent(guid)}/versions/?filter=all_with_unlisted`]) {
  try {
    const r = await fetch(`https://addons.mozilla.org/api/v5/${path}`, { headers: { Authorization: `JWT ${jwt()}` } });
    const text = (await r.text()).replace(/\s+/g, ' ');
    console.log(`${r.status} ${path} → ${text.slice(0, 400)}`);
  } catch (e) { console.log(`ERR ${path} → ${e.message}`); }
}
// the call that failed: an empty upload. Allowed → 400 (no file); refused → 403 with AMO's reason
try {
  const fd = new FormData(); fd.append('channel', 'unlisted');
  const r = await fetch('https://addons.mozilla.org/api/v5/addons/upload/', { method: 'POST', body: fd, headers: { Authorization: `JWT ${jwt()}` } });
  console.log(`${r.status} addons/upload/ → ${(await r.text()).replace(/\s+/g, ' ').slice(0, 600)}`);
} catch (e) { console.log(`ERR addons/upload/ → ${e.message}`); }

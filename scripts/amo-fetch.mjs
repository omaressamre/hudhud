// Downloads the signed Firefox add-on for a version once Mozilla has approved it.
//   AMO_JWT_ISSUER=… AMO_JWT_SECRET=… node scripts/amo-fetch.mjs 0.11.1 out.xpi
// Exit 0: saved · 3: not approved yet · 4: this version isn't on AMO · 1: error
import { createHmac, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { GECKO_ID } from './firefox-manifest.mjs';
const [version, out] = process.argv.slice(2);
const iss = process.env.AMO_JWT_ISSUER, secret = process.env.AMO_JWT_SECRET;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function auth() {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss, jti: randomUUID(), iat: now, exp: now + 60 })}`;
  return { Authorization: `JWT ${body}.${createHmac('sha256', secret).update(body).digest('base64url')}` };
}
const r = await fetch(`https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(GECKO_ID)}/versions/?filter=all_with_unlisted`, { headers: auth() });
if (!r.ok) { console.error(`AMO ${r.status}: ${await r.text()}`); process.exit(1); }
const v = (await r.json()).results.find((x) => x.version === version);
if (!v) { console.log(`version ${version} is not on AMO yet`); process.exit(4); }
console.log(`AMO ${version}: file status ${v.file?.status}`);
if (v.file?.status !== 'public' || !v.file?.url) process.exit(3);
const f = await fetch(v.file.url, { headers: auth() });
if (!f.ok) { console.error(`download ${f.status}`); process.exit(1); }
writeFileSync(out, Buffer.from(await f.arrayBuffer()));
console.log(`saved ${out}`);

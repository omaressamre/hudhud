// Signs SHA256SUMS.txt for the helper's self-update: prints a base64 Ed25519 signature.
//   HUDHUD_SIGNING_KEY="<PEM private key>" node scripts/sign-sums.mjs dist/SHA256SUMS.txt > dist/SHA256SUMS.txt.sig
// The private key lives only in the repository's Actions secrets. The matching public key is in
// helper/signing.go; a signature that doesn't match it is refused by every helper.
import { readFileSync } from 'node:fs';
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';

import { verify } from 'node:crypto';

const pubB64 = /releasePubKey = "([^"]+)"/.exec(readFileSync(new URL('../helper/signing.go', import.meta.url), 'utf8'))[1];

// --verify SUMS SIG: exit 1 unless SIG is a valid signature of SUMS by the release key
if (process.argv[2] === '--verify') {
  const pub = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(pubB64, 'base64').toString('base64url') }, format: 'jwk' });
  let ok = false;
  try { ok = verify(null, readFileSync(process.argv[3]), pub, Buffer.from(readFileSync(process.argv[4], 'utf8').trim(), 'base64')); } catch {}
  if (!ok) { console.error(`${process.argv[3]}: the signature does not match`); process.exit(1); }
  console.error('signature ok');
  process.exit(0);
}

const pem = process.env.HUDHUD_SIGNING_KEY;
if (!pem) { console.error('HUDHUD_SIGNING_KEY is not set: refusing to publish an unsigned release'); process.exit(1); }
const key = createPrivateKey(pem);
// the key must be the one the helpers trust
const want = pubB64;
const have = Buffer.from(createPublicKey(key).export({ format: 'jwk' }).x, 'base64url').toString('base64');
if (have !== want) { console.error('HUDHUD_SIGNING_KEY does not match the public key in helper/signing.go'); process.exit(1); }
process.stdout.write(sign(null, readFileSync(process.argv[2]), key).toString('base64') + '\n');

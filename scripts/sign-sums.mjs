// Signs SHA256SUMS.txt for the helper's self-update: prints a base64 Ed25519 signature.
//   HUDHUD_SIGNING_KEY="<PEM private key>" node scripts/sign-sums.mjs dist/SHA256SUMS.txt > dist/SHA256SUMS.txt.sig
// The private key lives only in the repository's Actions secrets. The matching public key is in
// helper/signing.go; a signature that doesn't match it is refused by every helper.
import { readFileSync } from 'node:fs';
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';

const pem = process.env.HUDHUD_SIGNING_KEY;
if (!pem) { console.error('HUDHUD_SIGNING_KEY is not set: refusing to publish an unsigned release'); process.exit(1); }
const key = createPrivateKey(pem);
// the key must be the one the helpers trust
const want = /releasePubKey = "([^"]+)"/.exec(readFileSync(new URL('../helper/signing.go', import.meta.url), 'utf8'))[1];
const have = Buffer.from(createPublicKey(key).export({ format: 'jwk' }).x, 'base64url').toString('base64');
if (have !== want) { console.error('HUDHUD_SIGNING_KEY does not match the public key in helper/signing.go'); process.exit(1); }
process.stdout.write(sign(null, readFileSync(process.argv[2]), key).toString('base64') + '\n');

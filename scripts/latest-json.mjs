// Writes latest.json for a release: what the extension reads to check for updates
// (a release file, not GitHub's API, so it has no 60-requests-an-hour limit).
//   node scripts/latest-json.mjs v1.2.3 notes.md dist/a.zip dist/b.zip … > dist/latest.json
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
const [tag, notes, ...files] = process.argv.slice(2);
const repo = process.env.GITHUB_REPOSITORY || 'omaressamre/hudhud';
const assets = [...files, 'latest.json'].map((f) => basename(f)).map((name) => ({ name, browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}` }));
console.log(JSON.stringify({ tag, body: readFileSync(notes, 'utf8'), url: `https://github.com/${repo}/releases/tag/${tag}`, assets }, null, 2));

// Local mirror of the sealed gate's seven rows, run against out1/.
// Mirrors competition.yaml: dashboard limits, board shape, watchlist coverage,
// screenshots, and dossier_matches (rebuild the dossier and compare bytes).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from '../vendor/makefun-board.ts';

const OUT = new URL('../out1', import.meta.url).pathname;
const ROOT = new URL('..', import.meta.url).pathname;
const SNAP = JSON.parse(readFileSync('/home/hatch/workspace/goals/bounty-make-fun/hidden_files/token-radar-rebuild/input-snapshot.json', 'utf8'));
const fails = [];
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) fails.push(name);
};

// 1. dashboard files: <=400 files, <=4 MiB, no network address
const dashDir = join(OUT, 'dashboard');
const dashFiles = readdirSync(dashDir);
let dashBytes = 0;
let networkHit = null;
for (const f of dashFiles) {
  const p = join(dashDir, f);
  dashBytes += statSync(p).size;
  const text = readFileSync(p, 'utf8');
  const m = text.match(/https?:\/\/|www\.|\b\d{1,3}(\.\d{1,3}){3}\b|localhost|127\.0\.0\.1/g);
  if (m) networkHit = `${f}: ${m[0]}`;
}
check('dashboard_files', dashFiles.length <= 400 && dashBytes <= 4_194_304 && networkHit === null,
  `${dashFiles.length} files, ${dashBytes} bytes${networkHit ? `, NETWORK: ${networkHit}` : ', no network address'}`);

// 2. board_file
const board = JSON.parse(readFileSync(join(OUT, 'board.json'), 'utf8'));
const rows = board.rows;
const slugs = new Set(SNAP.protocols.map((p) => p.slug));
let boardBad = null;
if (!Array.isArray(rows) || rows.length < 100 || rows.length > 4000) boardBad = `rows=${Array.isArray(rows) ? rows.length : '?'}`;
if (!boardBad) {
  const seen = new Set();
  for (const r of rows) {
    if (!slugs.has(r.slug)) { boardBad = `unknown slug ${r.slug}`; break; }
    if (seen.has(r.slug)) { boardBad = `duplicate slug ${r.slug}`; break; }
    seen.add(r.slug);
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) { boardBad = `${r.slug} bad implied`; break; }
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) { boardBad = `${r.slug} farm_steps=${r.farm_steps?.length}`; break; }
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) { boardBad = `${r.slug} step ${s.length} chars`; break; }
    if (boardBad) break;
  }
  if (!boardBad && rows.length >= 2 && rows[0].implied_value_usd === rows[rows.length - 1].implied_value_usd) boardBad = 'all implied values equal';
  if (!boardBad) {
    for (let i = 1; i < rows.length; i++) if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) { boardBad = `row ${i + 1} outranks row ${i}`; break; }
  }
}
check('board_file', boardBad === null, `${rows.length} rows${boardBad ? `, ${boardBad}` : ''}, board.json ${statSync(join(OUT, 'board.json')).size} bytes`);

// 3. coverage
const have = new Set(rows.map((r) => r.slug));
const missing = SNAP.watchlist.filter((s) => !have.has(s));
check('coverage', missing.length === 0, `${SNAP.watchlist.length}/${SNAP.watchlist.length} watchlist slugs${missing.length ? `, missing ${missing.slice(0, 3)}` : ''}`);

// 4. screenshots: 3-4, <=512 KiB, long side <=1440, short side >=800
const shots = readdirSync(join(OUT, 'screenshots')).filter((f) => !f.startsWith('.'));
let shotBad = null;
if (shots.length < 3 || shots.length > 4) shotBad = `count=${shots.length}`;
const dims = {};
for (const f of shots) {
  const buf = readFileSync(join(OUT, 'screenshots', f));
  if (buf.length > 524_288) { shotBad = `${f} ${buf.length} bytes`; break; }
  // JPEG SOF0/SOF2 dimensions
  let w = 0, h = 0;
  for (let i = 2; i < buf.length - 9; i++) {
    if (buf[i] === 0xff && (buf[i + 1] === 0xc0 || buf[i + 1] === 0xc2)) {
      h = (buf[i + 5] << 8) | buf[i + 6];
      w = (buf[i + 7] << 8) | buf[i + 8];
      break;
    }
  }
  dims[f] = `${w}x${h}`;
  if (Math.max(w, h) > 1440 || Math.min(w, h) < 800) { shotBad = `${f} ${w}x${h}`; break; }
}
check('screenshots', shotBad === null, `${shots.length} images: ${Object.entries(dims).map(([k, v]) => `${k} ${v}`).join(', ')}${shotBad ? `, ${shotBad}` : ''}`);

// 5. dossier_matches: rebuild and compare bytes
const rebuilt = buildDossier(OUT, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
const storedBuf = readFileSync(join(OUT, 'dossier.json'));
const stored = storedBuf.toString('utf8');
check('dossier_matches', Buffer.from(rebuilt).equals(storedBuf), `dossier.json ${storedBuf.length} bytes (cap 1.5 MiB)`);

// 6. dossier text cap: read the dossier's text block size
const dossier = JSON.parse(stored);
const textBytes = Buffer.byteLength(dossier.text ?? '', 'utf8');
check('dossier_text_cap', textBytes <= 65_536, `text ${textBytes} bytes of 65,536`);

// 7. no sealed input in the repo
import { execSync } from 'node:child_process';
const repoFiles = execSync(`find ${ROOT} -type f -not -path '*/out*' -not -path '*/.git/*'`, { encoding: 'utf8' }).trim().split('\n');
const sealed = repoFiles.filter((f) => f.endsWith('snapshot.json'));
check('no_sealed_input_in_repo', sealed.length === 0, `${repoFiles.length} repo files${sealed.length ? `, SEALED: ${sealed}` : ''}`);

console.log(fails.length === 0 ? 'ALL GATE ROWS PASS' : `FAILURES: ${fails.join(', ')}`);
process.exit(fails.length === 0 ? 0 : 1);

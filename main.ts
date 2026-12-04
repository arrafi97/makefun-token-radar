// Token Radar's program (Node 22, standard library only).
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// scores every pre-token protocol with the radar-7 model in lib/model.ts
// (median L1 fit, lambda 7; fitted logit launch odds, ridge lambda 15;
// share-based farm economics), writes the ranked board to
// /output/board.json, and copies this repository's dashboard/ and
// screenshots/ to /output. Last, it writes /output/dossier.json, the summary
// the judge reads, with the vendored make.fun library.
//
// The board ranks by the odds-weighted implied value: the value if a token
// launches, times the fitted odds it ever launches one. The dashboard is a
// static page, no framework and no network: dashboard/index.html,
// dashboard/app.css and dashboard/app.js read /output/data.js, which this
// program writes from the same board. The page recomputes each row's implied
// value and farm net from the same arithmetic this program runs, so the page
// and board.json agree.
//
// The program is deterministic: same snapshot in, same bytes out. It sorts
// every list with a slug tie-break, draws every shuffle and bootstrap
// refit from a fixed seed, and stamps nothing with the clock, so the
// grader's two runs write identical bytes.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps: the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar, fit } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const wf = fit.walk_forward.map((w) => `${w.test.includes('2025-01') ? 'Jan' : 'Jun'} x${w.kept_median_error_multiple}`).join(', ');
const lanes = radar.lanes.map((l) => `${l.name} ${l.total} (${l.farmable} farmable)`).join(', ');
const calib = fit.calibration.map((c) => `${c.category} ${c.actual_inside}/${c.actual_total}`).join(', ');
const fc = radar.farm_counts;
const odds = fit.odds_tests;
const oddsLine =
  `odds Brier WF Jan ${odds[0]!.kept_brier} (global ${odds[0]!.global_brier}, category ${odds[0]!.category_brier}), ` +
  `WF Jun ${odds[1]!.kept_brier} (global ${odds[1]!.global_brier}, category ${odds[1]!.category_brier}), ` +
  `5-fold CV ${fit.odds_cv.logit_brier} (global ${fit.odds_cv.global_brier}, category ${fit.odds_cv.category_brier})`;
const farmRows = board.filter((r) => r.farm.verdict === 'FARM').map((r) => r.farm.verdict_usd_per_hour).sort((a, b) => a - b);
const totalImplied = board.reduce((s, r) => s + r.implied_value_usd, 0);
const totalLaunch = board.reduce((s, r) => s + r.launch_value_usd, 0);
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside, ${radar.excluded_size} excluded with reasons)\n` +
    `token radar: lanes — ${lanes}\n` +
    `token radar: ${oddsLine}\n` +
    `token radar: range honesty P25-P75 ${Math.round(fit.range_honesty_p25_75 * 100)}% of comps inside the printed band\n` +
    `token radar: farm verdicts — FARM ${fc.farm}, MARGINAL ${fc.marginal}, SKIP ${fc.skip} (drop 7% of expected value, shared by deposit/TVL, minus gas and the T-bill return)` +
    `${farmRows.length ? `; FARM $/h median $${farmRows[Math.floor(farmRows.length / 2)]}, max $${farmRows[farmRows.length - 1]}` : ''}\n` +
    `token radar: total implied value $${totalImplied.toLocaleString('en-US')} (value if launched $${totalLaunch.toLocaleString('en-US')})\n` +
    `token radar: range honesty (predicted 80% vs actual inside) — ${calib}\n` +
    `token radar: category calibration — ${fit.category_calibration.map((c) => `${c.category} x${c.calibration_ratio}`).join(', ')}\n` +
    `token radar: comps fit n=${fit.comps_n} R2=${fit.r_squared} median error x${fit.median_error_multiple} (walk-forward ${wf}, LOO x${fit.loo_median_error_multiple}, ten-fold x${fit.ten_fold_median_error_multiple}, conformal band x${fit.conformal_band}, kind bands ${fit.kind_bands.length})\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);

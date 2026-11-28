// Build only the data outputs (board.json + data.js) so the dashboard can be
// screenshotted before main.ts runs its full pass (which requires screenshots).
// The snapshot is read from the rebuild work dir, never from the repo: the
// sealed input must not be committed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRadar, parseSnapshot } from '../lib/model.ts';

const root = new URL('..', import.meta.url).pathname;
const snapshotPath = process.argv[2] ?? '/home/hatch/workspace/goals/bounty-make-fun/hidden_files/token-radar-rebuild/input-snapshot.json';
const snapshot = parseSnapshot(readFileSync(snapshotPath, 'utf8'));
const { board, radar, fit } = buildRadar(snapshot);
const out = join(root, 'out');
mkdirSync(out, { recursive: true });
mkdirSync(join(out, 'dashboard'), { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify(radar)};\n`);
for (const f of ['index.html', 'app.css', 'app.js']) {
  writeFileSync(join(out, 'dashboard', f), readFileSync(join(root, 'dashboard', f)));
}
const wf = fit.walk_forward.map((w) => `${w.test.includes('2025-01') ? 'Jan' : 'Jun'} x${w.kept_median_error_multiple}`).join(', ');
console.log(`data-only build: ${board.length} rows, fit n=${fit.comps_n} R2=${fit.r_squared} mederr x${fit.median_error_multiple} wf ${wf} loo x${fit.loo_median_error_multiple} 10fold x${fit.ten_fold_median_error_multiple} (base x${fit.ten_fold_base_median_error_multiple}) band x${fit.conformal_band} kind_bands=${fit.kind_bands.length} coverage=${fit.conformal_coverage} blended=${fit.conformal_coverage_blended}`);
console.log(`lanes: ${radar.lanes.map((l) => `${l.name} ${l.total} (${l.farmable} farmable, best $${l.best_verdict_usd_per_hour}/h, ${l.positive_verdicts} positive)`).join(' | ')}`);
console.log(`range honesty: ${fit.calibration.map((c) => `${c.category} ${c.actual_inside}/${c.actual_total} (${Math.round(c.coverage * 100)}%)`).join(' | ')}`);
console.log(`category calibration: ${fit.category_calibration.map((c) => `${c.category} realised x${c.realised_median_multiple} vs model x${c.model_median_multiple} = ${c.calibration_ratio}x`).join(' | ')}`);
console.log(`top 5: ${board.slice(0, 5).map((r) => `#${r.rank} ${r.name} $${r.implied_value_usd} (low $${r.implied_low_usd})`).join(' | ')}`);
console.log(`accounting: ${radar.accounting.total} total = ${radar.accounting.board} board + ${radar.accounting.live} live + ${radar.accounting.excluded} excluded`);

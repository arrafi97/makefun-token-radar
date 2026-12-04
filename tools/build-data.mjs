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
const wf = fit.walk_forward.map((w) => `${w.test.includes('2025-01') ? 'Jan' : 'Jun'} x${w.kept_median_error_multiple} (base x${w.base_median_error_multiple})`).join(', ');
console.log(`data-only build: ${board.length} rows, fit n=${fit.comps_n} R2=${fit.r_squared} mederr x${fit.median_error_multiple} wf ${wf} loo x${fit.loo_median_error_multiple} (base x${fit.loo_base_median_error_multiple}) 10fold x${fit.ten_fold_median_error_multiple} (base x${fit.ten_fold_base_median_error_multiple}) band x${fit.conformal_band} kind_bands=${fit.kind_bands.length} coverage=${fit.conformal_coverage} blended=${fit.conformal_coverage_blended}`);
console.log(`odds Brier: WF Jan logit ${fit.odds_tests[0].kept_brier} (global ${fit.odds_tests[0].global_brier}, category ${fit.odds_tests[0].category_brier}) | WF Jun logit ${fit.odds_tests[1].kept_brier} (global ${fit.odds_tests[1].global_brier}, category ${fit.odds_tests[1].category_brier}) | 5-fold CV logit ${fit.odds_cv.logit_brier} (global ${fit.odds_cv.global_brier}, category ${fit.odds_cv.category_brier}) folds ${fit.odds_cv.fold_briers.join(',')}`);
console.log(`odds age bands: ${fit.odds_age_bands.map((b) => `${b.band} ${b.with_token}/${b.n}=${b.token_rate}`).join(' | ')}`);
console.log(`odds model: lambda ${fit.odds_model.lambda}, big cats ${fit.odds_model.big_categories.length} [${fit.odds_model.big_categories.join(', ')}], beta intercept ${fit.odds_model.beta[0].toFixed(3)} logTVL ${fit.odds_model.beta[1].toFixed(3)} logAge ${fit.odds_model.beta[2].toFixed(3)} logGrowth ${fit.odds_model.beta[3].toFixed(3)} logChains ${fit.odds_model.beta[4].toFixed(3)}`);
console.log(`range honesty P25-P75: ${Math.round(fit.range_honesty_p25_75 * 100)}% (show >= 45%: ${fit.range_honesty_p25_75 >= 0.45})`);
console.log(`term table: ${fit.term_tests.map((t) => `${t.term} LOO x${t.loo_median_error_multiple} Jan x${t.wf_jan_median_error_multiple} Jun x${t.wf_jun_median_error_multiple} ${t.kept ? 'kept' : 'not kept'}`).join(' | ')}`);
console.log(`lanes: ${radar.lanes.map((l) => `${l.name} ${l.total} (${l.farmable} farmable, best $${l.best_verdict_usd_per_hour}/h, ${l.positive_verdicts} positive)`).join(' | ')}`);
console.log(`farm verdicts: FARM ${radar.farm_counts.farm}, MARGINAL ${radar.farm_counts.marginal}, SKIP ${radar.farm_counts.skip} (gate: FARM <30% = <${Math.floor(board.length * 0.3)} rows)`);
const farmRows = board.filter((r) => r.farm.verdict === 'FARM').map((r) => r.farm.verdict_usd_per_hour).sort((a, b) => a - b);
console.log(`FARM $/h: n=${farmRows.length} median ${farmRows.length ? farmRows[Math.floor(farmRows.length / 2)] : 'n/a'} max ${farmRows.length ? farmRows[farmRows.length - 1] : 'n/a'} (gate: median $5-100, max <$500)`);
console.log(`total implied (odds-weighted) $${board.reduce((s, r) => s + r.implied_value_usd, 0).toLocaleString('en-US')} | total launch value $${board.reduce((s, r) => s + r.launch_value_usd, 0).toLocaleString('en-US')}`);
console.log(`range honesty: ${fit.calibration.map((c) => `${c.category} ${c.actual_inside}/${c.actual_total} (${Math.round(c.coverage * 100)}%)`).join(' | ')}`);
console.log(`category calibration: ${fit.category_calibration.map((c) => `${c.category} realised x${c.realised_median_multiple} vs model x${c.model_median_multiple} = ${c.calibration_ratio}x`).join(' | ')}`);
console.log(`top 5: ${board.slice(0, 5).map((r) => `#${r.rank} ${r.name} $${r.implied_value_usd} (launch $${r.launch_value_usd} x odds ${r.token_odds}, P25-P75 $${r.implied_p25_usd}-$${r.implied_p75_usd}, rank ${r.rank_lo}-${r.rank_hi}, ${r.farm.verdict} $${r.farm.verdict_usd_per_hour}/h)`).join(' | ')}`);
console.log(`accounting: ${radar.accounting.total} total = ${radar.accounting.board} board + ${radar.accounting.live} live + ${radar.accounting.excluded} excluded`);

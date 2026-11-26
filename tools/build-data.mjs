// Build only the data outputs (board.json + data.js) so the dashboard can be
// screenshotted before main.ts runs its full pass (which requires screenshots).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRadar, parseSnapshot } from '../lib/model.ts';

const root = new URL('..', import.meta.url).pathname;
const snapshot = parseSnapshot(readFileSync(join(root, 'input/snapshot.json'), 'utf8'));
const { board, radar, fit } = buildRadar(snapshot);
const out = join(root, 'out');
mkdirSync(out, { recursive: true });
mkdirSync(join(out, 'dashboard'), { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), `window.RADAR=${JSON.stringify(radar)};\n`);
for (const f of ['index.html', 'app.css', 'app.js']) {
  writeFileSync(join(out, 'dashboard', f), readFileSync(join(root, 'dashboard', f)));
}
console.log(`data-only build: ${board.length} rows, fit n=${fit.comps_n} R2=${fit.r_squared} mederr x${fit.median_error_multiple} wf x${fit.walk_forward_median_error_multiple} loo x${fit.loo_median_error_multiple}`);
console.log(`top 5: ${board.slice(0, 5).map((r) => `#${r.rank} ${r.name} $${r.implied_value_usd}`).join(' | ')}`);

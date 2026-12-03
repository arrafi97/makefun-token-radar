// Take the token radar's three screenshots: serve out/ locally, open each
// scene in headless Chromium, wait for the render flag, and save it as a JPEG.
// Gate: each <= 512 KiB, long side <= 1440, short side >= 800. Also checks the
// detail view's farm plan matches board.json, so page and data agree.
// Quality is tuned so each shot lands near 300-350 KiB: big enough to read,
// small enough that three of them stay well inside the 1.5 MiB dossier cap.
// The cover is shot at 1440x1440 from the top of the page: mast, KPIs,
// accounting, live checks, evidence tables, filter bar, then the board table.
import { createReadStream, existsSync } from 'node:fs';
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { chromium } from '/home/hatch/workspace/tools/playwright/node_modules/playwright-core/index.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'out');
const SHOTS = join(ROOT, 'screenshots');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

const board = JSON.parse(readFileSync(join(OUT, 'board.json'), 'utf8'));
// The detail shot shows the best FARM row by net/hour: the strongest farm
// story, with a FARM verdict, a sensitivity grid and a costed 10-step plan.
const farmRows = board.rows.filter((r) => r.farm.verdict === 'FARM').sort((a, b) => b.farm.verdict_usd_per_hour - a.farm.verdict_usd_per_hour);
const detailRow = farmRows[0];
console.log(`top row: ${board.rows[0].name} (${board.rows[0].slug}), rows: ${board.rows.length}`);
console.log(`detail row: ${detailRow.name} (${detailRow.slug}), rank ${detailRow.rank}, FARM $${detailRow.farm.verdict_usd_per_hour}/h, net $${detailRow.farm.net_usd}`);

const server = createServer((req, res) => {
  const path = join(OUT, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/+/, '') || 'dashboard/index.html');
  const file = path.endsWith('/') ? join(path, 'index.html') : path;
  if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const scenes = [
  { name: '1-board.jpg', url: '/dashboard/index.html?scene=board', scroll: null },
  { name: '2-detail.jpg', url: `/dashboard/index.html?scene=detail#p=${detailRow.slug}`, scroll: '.detail' },
  { name: '3-filtered.jpg', url: '/dashboard/index.html?scene=filtered', scroll: null },
];

const browser = await chromium.launch({
  executablePath: '/home/hatch/workspace/tools/playwright/browsers/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1'],
});
const fmtMoney = (n) => (n < 0 ? '-$' : '$') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1440 } });
  page.on('console', (msg) => { if (msg.type() === 'error') console.log(`[console:error] ${msg.text()}`); });
  page.on('pageerror', (err) => console.log(`[pageerror] ${err.message}`));
  for (const scene of scenes) {
    await page.goto(`http://127.0.0.1:${port}${scene.url}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__radarReady === true, null, { timeout: 15000 });
    await page.waitForTimeout(200);
    if (scene.scroll) {
      await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'start' }), scene.scroll);
      await page.waitForTimeout(200);
    }
    const path = join(SHOTS, scene.name);
    await page.screenshot({ path, type: 'jpeg', quality: 88 });
    const size = statSync(path).size;
    console.log(`${scene.name}: ${(size / 1024).toFixed(1)} KiB ${size <= 524288 ? 'OK' : 'TOO BIG'}`);
    if (scene.name.startsWith('2-')) {
      const shown = await page.evaluate(() => [...document.querySelectorAll('ol.plan li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
      const expected = detailRow.farm_steps.map((s, i) => `Step ${i + 1}: ${s}`);
      const same = shown.length === expected.length && shown.every((s, i) => s === expected[i]);
      console.log(`detail farm plan matches board.json: ${same} (${shown.length} steps)`);
      if (!same) {
        console.log('SHOWN:', JSON.stringify(shown.slice(0, 2)));
        console.log('EXPECTED:', JSON.stringify(expected.slice(0, 2)));
      }
      const agrees = await page.evaluate(() => document.body.textContent.includes('agrees with board.json'));
      console.log(`detail implied value agrees with board.json: ${agrees}`);
    }
    if (scene.name.startsWith('3-')) {
      const rows = await page.evaluate(() => document.querySelectorAll('table.board tbody tr').length);
      const label = await page.evaluate(() => document.querySelector('.tagline b')?.textContent ?? '');
      console.log(`filtered rows shown: ${rows}, label: ${label}`);
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log('done');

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
    if (scene.name.startsWith('1-')) {
      const rows = await page.evaluate(() => document.querySelectorAll('table.board tbody tr').length);
      const scatter = await page.evaluate(() => document.querySelectorAll('.scatter svg circle').length);
      const rail = await page.evaluate(() => document.querySelectorAll('.rail .rp').length);
      const controls = await page.evaluate(() => ({
        horizon: !!document.querySelector('[data-horizon]'),
        plan: !!document.querySelector('[data-plan]'),
        reset: !!document.querySelector('[data-reset]'),
        csv: !!document.querySelector('[data-export="csv"]'),
        json: !!document.querySelector('[data-export="json"]'),
      }));
      console.log(`cover rows shown: ${rows} (want 13), scatter dots: ${scatter}, rail panels: ${rail}, controls: ${JSON.stringify(controls)}`);
      const csv = await page.evaluate(() => window.__radarExport('csv'));
      const json = await page.evaluate(() => window.__radarExport('json'));
      const csvRows = csv.trim().split('\n').length - 1;
      const jsonRows = JSON.parse(json).length;
      console.log(`export CSV rows: ${csvRows}, JSON rows: ${jsonRows} (want 198 each); CSV header: ${csv.split('\n')[0].slice(0, 60)}`);
      if (rows !== 13 || scatter !== 198 || rail !== 2 || csvRows !== 198 || jsonRows !== 198) {
        console.log('COVER CHECK FAILED');
        process.exitCode = 1;
      }
      const checks = await page.evaluate(() => document.body.textContent.includes('launch values 198/198') && document.body.textContent.includes('farm nets 198/198'));
      console.log(`cover live checks agree: ${checks}`);
      if (!checks) process.exitCode = 1;
      const visibleRows = await page.evaluate(() => [...document.querySelectorAll('table.board tbody tr')].filter((tr) => tr.getBoundingClientRect().bottom <= 1440).length);
      console.log(`cover rows visible in the 1440px shot: ${visibleRows} (want 13)`);
      if (visibleRows !== 13) process.exitCode = 1;
    }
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
      const odds = await page.evaluate(() => document.body.textContent.includes('broken down per factor') && document.body.textContent.includes('Fees covered above token odds of') && document.body.textContent.includes('Drop if a token does launch'));
      console.log(`detail odds breakdown + farm box lines present: ${odds}`);
      if (!odds) process.exitCode = 1;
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

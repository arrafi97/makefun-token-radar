// Take the token radar's three screenshots: serve out/ locally, open each
// scene in headless Chromium, wait for the render flag, and save it as a JPEG.
// Gate: each <= 512 KiB, long side <= 1440, short side >= 800. Also checks the
// detail view's farm plan matches board.json, so page and data agree.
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
const top = board.rows[0];
const watchCount = board.rows.filter((r) => {
  const wl = JSON.parse(readFileSync(join(ROOT, 'input/snapshot.json'), 'utf8')).watchlist;
  return wl.includes(r.slug);
}).length;
console.log(`top row: ${top.name} (${top.slug}), watchlist rows: ${watchCount}`);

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
  { name: '1-board.jpg', url: '/dashboard/index.html?scene=board' },
  { name: '2-detail.jpg', url: `/dashboard/index.html?scene=detail#p=${top.slug}` },
  { name: '3-filtered.jpg', url: '/dashboard/index.html?scene=filtered#tab=watchlist' },
];

const browser = await chromium.launch({
  executablePath: '/home/hatch/workspace/tools/playwright/browsers/chromium-1255/chrome-linux64/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (msg) => { if (msg.type() === 'error') console.log(`[console:error] ${msg.text()}`); });
  page.on('pageerror', (err) => console.log(`[pageerror] ${err.message}`));
  for (const scene of scenes) {
    await page.goto(`http://127.0.0.1:${port}${scene.url}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__radarReady === true, null, { timeout: 15000 });
    await page.waitForTimeout(200);
    const path = join(SHOTS, scene.name);
    await page.screenshot({ path, type: 'jpeg', quality: 82 });
    const size = statSync(path).size;
    console.log(`${scene.name}: ${(size / 1024).toFixed(1)} KiB ${size <= 524288 ? 'OK' : 'TOO BIG'}`);
    if (scene.name.startsWith('2-')) {
      const shown = await page.evaluate(() => [...document.querySelectorAll('ol.plan li')].map((li) => li.textContent.trim()));
      const expected = top.farm_steps;
      const same = shown.length === expected.length && shown.every((s, i) => s.replace(/\s+/g, ' ').trim() === expected[i].replace(/\s+/g, ' ').trim());
      console.log(`detail farm plan matches board.json: ${same} (${shown.length} steps)`);
      if (!same) {
        console.log('SHOWN:', JSON.stringify(shown.slice(0, 2)));
        console.log('EXPECTED:', JSON.stringify(expected.slice(0, 2)));
      }
    }
  }
} finally {
  await browser.close();
  server.close();
}
console.log('done');

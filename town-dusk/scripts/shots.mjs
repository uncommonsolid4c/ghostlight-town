// Screenshots every fixed camera view and measures frame time. Usage: npm run shots [-- views] [--quality=low]
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';

const args = process.argv.slice(2), views = args.find((a) => /^[1-9]+$/.test(a)) ?? '123456789';
const quality = args.find((a) => a.startsWith('--quality='))?.split('=')[1] ?? 'high';
const root = fileURLToPath(new URL('..', import.meta.url));
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome not found; set CHROME_PATH');
await mkdir(`${root}/shots`, { recursive: true });
const server = await createServer({ root, logLevel: 'error', server: { port: 5199 } }); await server.listen();
const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
let failed = false;
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 });
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) { if (m.type() === 'error') failed = true; console.log(m.type(), m.text().slice(0, 1500)); } });
  page.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
  await page.goto(`${server.resolvedUrls.local[0]}?clean&quality=${quality}`);
  await page.waitForFunction(() => window.__town?.stats.frames > 5, { timeout: 45000 });
  for (const v of views) {
    await page.evaluate((id) => window.__town.walker.view(id), v);
    await new Promise((r) => setTimeout(r, 900));
    const s = await page.evaluate(async () => {
      // gl.finish-style sync via readPixels, so this is real GPU time rather than submission time.
      const { renderer, stats, frame } = window.__town, gl = renderer.getContext(), px = new Uint8Array(4);
      renderer.setAnimationLoop(null); const t0 = performance.now();
      for (let i = 0; i < 60; i++) { frame(performance.now()); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
      const ms = (performance.now() - t0) / 60; renderer.setAnimationLoop(frame);
      return { ms: +ms.toFixed(2), calls: stats.calls, triangles: stats.triangles };
    });
    await page.screenshot({ path: `${root}/shots/view${v}${quality === 'low' ? '-low' : ''}.png` });
    console.log(`view ${v}:`, JSON.stringify(s));
  }
} finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);

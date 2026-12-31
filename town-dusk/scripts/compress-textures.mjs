// Turns the full-size originals in textures-src/ into small WebP files in public/textures/. Rerun after fetch-textures.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
const src = new URL('../textures-src/', import.meta.url), out = new URL('../public/textures/', import.meta.url);
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome not found; set CHROME_PATH');
await mkdir(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: chrome, headless: true }), page = await browser.newPage(); let before = 0, after = 0;
try {
  for (const f of (await readdir(src)).filter((n) => n.endsWith('.jpg'))) {
    const data = await readFile(new URL(f, src)), [size, q] = f.includes('_arm') ? [512, 0.75] : f.includes('_nor') ? [1024, 0.82] : [1024, 0.8];
    const webp = await page.evaluate(async (b64, size, q) => {
      const im = new Image(); im.src = `data:image/jpeg;base64,${b64}`; await im.decode(); const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, size, size);
      return c.toDataURL('image/webp', q).split(',')[1];
    }, data.toString('base64'), size, q);
    const buf = Buffer.from(webp, 'base64'); if (buf.toString('latin1', 8, 12) !== 'WEBP') throw new Error(`${f}: not WebP`);
    await writeFile(new URL(f.replace('.jpg', '.webp'), out), buf); before += data.length; after += buf.length;
  }
} finally { await browser.close(); }
console.log(`${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);

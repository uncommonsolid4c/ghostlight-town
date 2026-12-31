// Downloads the CC0 textures from Poly Haven into textures-src/ (already done). Then run compress-textures.mjs.
import { mkdir, writeFile } from 'node:fs/promises';
const out = new URL('../textures-src/', import.meta.url);
await mkdir(out, { recursive: true });
const names = ['rough_wood', 'grey_plaster_03', 'leafy_grass', 'cobblestone_floor_08', 'pine_bark'];
await Promise.all(names.map(async (n) => {
  const api = await fetch(`https://api.polyhaven.com/files/${n}`, { headers: { 'User-Agent': 'texture-fetch/1.0' } });
  if (!api.ok) throw new Error(`${n}: ${api.status}`);
  const files = await api.json();
  await Promise.all([['Diffuse', 'diff'], ['nor_gl', 'nor'], ['arm', 'arm']].map(async ([key, short]) => {
    const r = await fetch(files[key]['1k'].jpg.url);
    if (!r.ok) throw new Error(`${n} ${key}: ${r.status}`);
    await writeFile(new URL(`${n}_${short}.jpg`, out), Buffer.from(await r.arrayBuffer()));
  }));
  console.log('ok', n);
}));

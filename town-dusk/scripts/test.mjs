// Runs every check side by side: each part has its own browser and its own port. Each part's results are printed together as it finishes.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url)), t0 = Date.now();
const run = (file, ...args) => new Promise((done) => {
  let said = ''; const p = spawn(process.execPath, [`${here}${file}`, ...args]); p.stdout.on('data', (d) => (said += d)); p.stderr.on('data', (d) => (said += d));
  p.on('close', (code) => { console.log(`\n${[file, ...args].join(' ')}: ${code === 0 ? 'passed' : `FAILED (exit ${code})`} in ${((Date.now() - t0) / 1000).toFixed(0)}s\n${said.trimEnd()}`); done(code === 0); });
});
const all = await Promise.all([run('walk.mjs', 'walk'), run('walk.mjs', 'read'), run('walk.mjs', 'lake'), run('walk.mjs', 'life'), run('phone.mjs')]);
process.exit(all.every(Boolean) ? 0 : 1);

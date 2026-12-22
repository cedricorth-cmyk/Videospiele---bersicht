import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, scrape } from './scrape.js';

const ROOT = fileURLToPath(new URL('../site/', import.meta.url));
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
// Obergrenze eine Woche: Node-Timer feuern ab rund 596 Stunden pausenlos.
const REFRESH_HOURS = Math.min(Math.max(Number(process.env.REFRESH_HOURS) || 6, 1), 168);

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = normalize(join(ROOT, path.endsWith('/') ? `${path}index.html` : path));
    if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) throw new Error('außerhalb');
    if (!(await stat(file)).isFile()) throw new Error('keine Datei');
    res.writeHead(200, { 'content-type': `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-cache' });
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Nicht gefunden');
  }
}).listen(PORT, HOST, () => console.log(`Release-Radar läuft auf http://localhost:${PORT}`));

let running = false;
async function refresh() {
  if (running) return;
  running = true;
  try {
    await scrape();
  } catch (error) {
    console.error(`Aktualisierung fehlgeschlagen: ${error.message}`);
  } finally {
    running = false;
  }
}

const age = await stat(join(DATA_DIR, 'status.json')).then((s) => Date.now() - s.mtimeMs, () => Infinity);
if (age > REFRESH_HOURS * 3_600_000) refresh();
setInterval(refresh, REFRESH_HOURS * 3_600_000);

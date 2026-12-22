import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const site = new URL('../site/', import.meta.url);

/** Breite und Höhe stehen bei PNG an fester Stelle im Kopf. */
async function pngSize(path) {
  const data = await readFile(new URL(path, site));
  return `${data.readUInt32BE(16)}x${data.readUInt32BE(20)}`;
}

test('Icons im Manifest existieren und haben die angegebene Größe', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', site), 'utf8'));
  for (const icon of manifest.icons) assert.equal(await pngSize(icon.src), icon.sizes, icon.src);
});

test('alle in der Seite genannten Grafiken existieren, Startbilder passen zum Gerät', async () => {
  const html = await readFile(new URL('index.html', site), 'utf8');
  for (const [, path] of html.matchAll(/href="(icons\/[^"]+)"/g)) await readFile(new URL(path, site));
  const splashes = [...html.matchAll(/device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: (\d)\)[^>]*href="([^"]+)"/g)];
  assert.ok(splashes.length >= 8);
  for (const [, w, h, ratio, path] of splashes) assert.equal(await pngSize(path), `${w * ratio}x${h * ratio}`, path);
  assert.equal(await pngSize('icons/apple-touch-icon.png'), '180x180');
});

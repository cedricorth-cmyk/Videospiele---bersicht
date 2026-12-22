import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const USER_AGENT = 'ReleaseRadar/1.0 (public game release aggregator)';
const CACHE_DIR = process.env.CACHE_DIR ?? '.cache';

// Mindestabstand zwischen zwei Anfragen an denselben Host.
const HOST_DELAY_MS = {
  'store.steampowered.com': 1600, // Steam drosselt ab ca. 200 Anfragen in 5 Minuten
  'en.wikipedia.org': 2500,
};
const DEFAULT_DELAY_MS = 400;

const nextSlot = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForSlot(host) {
  const now = Date.now();
  const slot = Math.max(now, nextSlot.get(host) ?? 0);
  nextSlot.set(host, slot + (HOST_DELAY_MS[host] ?? DEFAULT_DELAY_MS));
  if (slot > now) await sleep(slot - now);
}

const cacheFile = (url) => join(CACHE_DIR, createHash('sha1').update(url).digest('hex'));

async function readCache(url, maxAgeMs) {
  try {
    const entry = JSON.parse(await readFile(cacheFile(url), 'utf8'));
    return Date.now() - entry.time <= maxAgeMs ? entry.body : null;
  } catch {
    return null;
  }
}

async function writeCache(url, body) {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cacheFile(url), JSON.stringify({ time: Date.now(), body }));
}

/** Holt eine URL als Text: mit Zwischenspeicher, Pausen und Wiederholungen. */
export async function fetchText(url, { ttlHours = 3, retries = 3, timeoutMs = 30_000 } = {}) {
  const cached = await readCache(url, ttlHours * 3_600_000);
  if (cached !== null) return cached;

  const { host } = new URL(url);
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    await waitForSlot(host);
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, 'accept-language': 'de-DE,de;q=0.9,en;q=0.7' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) {
        const body = await res.text();
        await writeCache(url, body);
        return body;
      }
      lastError = new Error(`HTTP ${res.status} für ${url}`);
      // 4xx außer 429 ist eine Absage, die eine Wiederholung nicht ändert.
      if (res.status < 500 && res.status !== 429) break;
      const retryAfter = Number(res.headers.get('retry-after')) || 0;
      if (attempt < retries) await sleep(Math.max(retryAfter * 1000, 15_000 * (attempt + 1)));
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(3_000 * (attempt + 1));
    }
  }
  throw lastError;
}

export const fetchJson = async (url, options) => JSON.parse(await fetchText(url, options));

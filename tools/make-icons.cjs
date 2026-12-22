// Erzeugt Icons, Startbildschirme und Vorschaubild aus eigenem SVG.
// Aufruf: node tools/make-icons.cjs  (braucht ein installiertes Playwright mit Chromium)
// Andere Variante als Haupt-Icon: ICON=neon node tools/make-icons.cjs
const { mkdirSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { join } = path;
const { chromium } = require('playwright');

const OUT = join(__dirname, '..', 'site', 'icons');
// Mit EXTRAS=ordner zusätzlich die Varianten und eine große Fassung ablegen (gehören nicht in die App).
const EXTRAS = process.env.EXTRAS;

const VARIANTS = {
  radar: { bg: ['#2a1b6b', '#0b0a1f'], ring: '#8f7bff', beam: '#7df9ff', pad: ['#ffffff', '#d9d4ff'], detail: '#2a1b6b', blips: ['#7df9ff', '#ff5ea8'] },
  neon: { bg: ['#12122b', '#050509'], ring: '#20e3b2', beam: '#20e3b2', pad: ['#20e3b2', '#0fb4d9'], detail: '#07121a', blips: ['#f9ff5e', '#ff4fd8'] },
  sunset: { bg: ['#ff6a3d', '#7a1466'], ring: '#ffe1c2', beam: '#fff3b0', pad: ['#ffffff', '#ffe9dc'], detail: '#8a1f60', blips: ['#fff3b0', '#ffffff'] },
};

/** Radarschirm mit Suchstrahl, davor ein Controller. Zeichenfläche 1024×1024. */
function artwork(v, id) {
  const point = (deg, r) => [512 + r * Math.cos((deg * Math.PI) / 180), 512 + r * Math.sin((deg * Math.PI) / 180)].map((n) => n.toFixed(1)).join(' ');
  // Der Schweif besteht aus schmalen Keilen mit zunehmender Deckkraft.
  const beam = Array.from({ length: 30 }, (_, i) => {
    const from = -125 + i * 3;
    return `<path d="M512 512L${point(from, 430)}A430 430 0 0 1 ${point(from + 3.4, 430)}Z" fill="${v.beam}" opacity="${(0.42 * ((i + 1) / 30) ** 2).toFixed(3)}"/>`;
  }).join('');
  const blip = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r * 2.4}" fill="${color}" opacity=".22"/><circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
  return `
  <defs>
    <linearGradient id="pad-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${v.pad[0]}"/><stop offset="1" stop-color="${v.pad[1]}"/></linearGradient>
  </defs>
  <g fill="none" stroke="${v.ring}" stroke-width="10">
    <circle cx="512" cy="512" r="430" opacity=".55"/>
    <circle cx="512" cy="512" r="310" opacity=".36"/>
    <circle cx="512" cy="512" r="190" opacity=".22"/>
    <path d="M512 82V942M82 512H942" opacity=".18"/>
  </g>
  ${beam}
  <path d="M512 512L${point(-32, 430)}" stroke="${v.beam}" stroke-width="12" stroke-linecap="round"/>
  ${blip(742, 236, 30, v.blips[0])}${blip(236, 318, 20, v.blips[1])}
  <path transform="translate(0 46)" d="M352 388h320c92 0 148 70 166 176l20 122c14 86-62 132-126 80l-92-86c-18-16-38-24-62-24H446c-24 0-44 8-62 24l-92 86c-64 52-140 6-126-80l20-122c18-106 74-176 166-176z" fill="#000" opacity=".28"/>
  <path d="M352 388h320c92 0 148 70 166 176l20 122c14 86-62 132-126 80l-92-86c-18-16-38-24-62-24H446c-24 0-44 8-62 24l-92 86c-64 52-140 6-126-80l20-122c18-106 74-176 166-176z" fill="url(#pad-${id})"/>
  <g fill="${v.detail}">
    <path d="M334 470h44v44h44v44h-44v44h-44v-44h-44v-44h44z"/>
    <circle cx="668" cy="488" r="27"/><circle cx="668" cy="584" r="27"/><circle cx="620" cy="536" r="27"/><circle cx="716" cy="536" r="27"/>
  </g>`;
}

const background = (v, id, w, h) =>
  `<defs><radialGradient id="bg-${id}" cx=".5" cy=".38" r=".8"><stop offset="0" stop-color="${v.bg[0]}"/><stop offset="1" stop-color="${v.bg[1]}"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#bg-${id})"/>`;

/** `scale` < 1 lässt Rand für runde Android-Masken; `radius` rundet die Ecken (nur Favicon). */
function icon(name, { scale = 0.96, radius = 0 } = {}) {
  const v = VARIANTS[name];
  const clip = radius ? `<clipPath id="c"><rect width="1024" height="1024" rx="${radius}"/></clipPath>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${clip}<g${radius ? ' clip-path="url(#c)"' : ''}>${background(v, name, 1024, 1024)}<g transform="translate(512 512) scale(${scale}) translate(-512 -512)">${artwork(v, name)}</g></g></svg>`;
}

const FONT = "font-family:Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function splash(name, w, h) {
  const v = VARIANTS[name];
  const size = w * 0.62;
  const top = h * 0.42 - size / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${v.bg[1]}"/>
    <g transform="translate(${(w - size) / 2} ${top}) scale(${size / 1024})">${artwork(v, 's')}</g>
    <text x="${w / 2}" y="${top + size + w * 0.13}" text-anchor="middle" fill="#fff" style="${FONT};font-weight:800;font-size:${w * 0.092}px;letter-spacing:-.02em">Release-Radar</text>
    <text x="${w / 2}" y="${top + size + w * 0.2}" text-anchor="middle" fill="#fff" opacity=".62" style="${FONT};font-size:${w * 0.038}px">Alle Spiele auf dem Schirm</text></svg>`;
}

function preview(name) {
  const v = VARIANTS[name];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">${background(v, 'o', 1200, 630)}
    <g transform="translate(640 35) scale(.547)">${artwork(v, 'o')}</g>
    <text x="80" y="300" fill="#fff" style="${FONT};font-weight:800;font-size:76px;letter-spacing:-.02em">Release-Radar</text>
    <text x="84" y="360" fill="#fff" opacity=".7" style="${FONT};font-size:30px">Alle Spiele auf dem Schirm</text></svg>`;
}

// Gängige iPhones im Hochformat: [Breite, Höhe in Punkten, Pixeldichte].
const PHONES = [[440, 956, 3], [430, 932, 3], [428, 926, 3], [414, 896, 3], [414, 896, 2], [402, 874, 3], [393, 852, 3], [390, 844, 3], [375, 812, 3], [375, 667, 2]];

(async () => {
  const main = process.env.ICON ?? 'radar';
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const png = async (file, svg, width, height) => {
    await page.setViewportSize({ width, height });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${svg}`);
    await page.screenshot({ path: join(OUT, file) });
  };

  writeFileSync(join(OUT, 'icon.svg'), icon(main, { radius: 224 }));
  await png('favicon-32.png', icon(main, { scale: 1.08 }), 32, 32);
  await png('apple-touch-icon.png', icon(main), 180, 180);
  await png('icon-192.png', icon(main), 192, 192);
  await png('icon-512.png', icon(main), 512, 512);
  await png('icon-maskable-512.png', icon(main, { scale: 0.78 }), 512, 512);
  await png('preview.png', preview(main), 1200, 630);
  for (const [w, h, ratio] of PHONES) await png(`splash-${w * ratio}x${h * ratio}.png`, splash(main, w * ratio, h * ratio), w * ratio, h * ratio);
  if (EXTRAS) {
    mkdirSync(EXTRAS, { recursive: true });
    const extra = (file, name) => png(path.relative(OUT, path.resolve(EXTRAS, file)), icon(name), 1024, 1024);
    for (const name of Object.keys(VARIANTS)) await extra(`release-radar-icon-${name}.png`, name);
  }
  await browser.close();

  console.log(PHONES.map(([w, h, r]) => `<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)" href="icons/splash-${w * r}x${h * r}.png">`).join('\n'));
})();

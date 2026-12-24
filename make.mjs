// Builds the IIO Day video from photos and clips, then a result page around it.
//   node make.mjs look  <files...>   makes out/contact.jpg so Claude can see everything in one picture
//   node make.mjs video <files...>   reads words.json, makes out/index.html and out/video.mp4
//   node make.mjs single             puts the video inside the page, for tools that publish only one file
import { spawn, spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, GlobalFonts, ImageData, loadImage } from '@napi-rs/canvas';
import sharp from 'sharp';

const HERE = dirname(fileURLToPath(import.meta.url)), OUT = resolve('out'), W = 1080, H = 1920, FPS = 30;
const TAGS = '#IIODay2027 #SMEAISummit #vimigo';
const die = m => { console.error('\nPROBLEM: ' + m); process.exit(1); };
const [mode, ...args] = process.argv.slice(2);
if (!['look', 'video', 'single'].includes(mode)) die('use look, video or single');
mkdirSync(OUT, { recursive: true });
const str = (v, d, n) => [...(typeof v === 'string' && v.trim() ? v.trim() : d)].slice(0, n).join('').replace(/\p{Cs}/gu, '');
const FAMILY = {'Poppins': 'Poppins', 'ArchivoBlack': 'Archivo Black', 'DMSerifDisplay': 'DM Serif Display', 'PlayfairDisplay': 'Playfair Display', 'Orbitron': 'Orbitron', 'Syne': 'Syne', 'AbrilFatface': 'Abril Fatface', 'Bangers': 'Bangers', 'Cinzel': 'Cinzel', 'Righteous': 'Righteous', 'LilitaOne': 'Lilita One', 'InterTight': 'Inter Tight', 'Anton': 'Anton', 'Fredoka': 'Fredoka', 'BebasNeue': 'Bebas Neue', 'SpaceGrotesk': 'Space Grotesk', 'NotoSansSC': 'Noto Sans SC'};

/* ---------- ffmpeg: the system one, or the copy from npm ---------- */
let FF = 'ffmpeg';
if (spawnSync(FF, ['-version']).status !== 0) try { FF = (await import('@ffmpeg-installer/ffmpeg')).default.path; } catch { die('ffmpeg is missing. Run: apt-get update && apt-get install -y ffmpeg'); }
const run = a => spawnSync(FF, ['-hide_banner', '-nostdin', ...a], { maxBuffer: 1 << 28 });

/* ---------- style: everything visual comes from one random seed ---------- */
// Each look is hand-tuned: colours, fonts, layouts, cuts, lettering, texture and tunes that work together.
// The seed picks a look, then varies it, so two videos rarely match and none falls outside a checked mix.
// c: [background, ink, accent, second, third]
const LOOKS = [
  { name: 'midnight', c: ['#130F3A', '#FFFFFF', '#F26B58', '#A597FF', '#7BE2FF'], f: ['900 #px Poppins', '400 #px "Archivo Black"'], l: ['full', 'strips', 'orb'], x: ['slash', 'orb', 'zoom'], t: ['bars', 'stack'], over: 'grid', grade: 'cool', intro: ['slash', 'window'], tune: [0, 2], bpm: [118, 124] },
  { name: 'film', c: ['#14110F', '#F4E9D8', '#D9A441', '#A86B45', '#F4E9D8'], f: ['400 #px "DM Serif Display"', '900 #px "Playfair Display"'], l: ['full', 'frame', 'full'], x: ['fade', 'push'], t: ['line'], over: 'film', grade: 'warm', intro: ['window', 'type'], tune: [4], bpm: [88, 96] },
  { name: 'neon', c: ['#08060F', '#FFFFFF', '#FF2E88', '#00E5FF', '#B6FF3C'], f: ['900 #px Orbitron', '800 #px Syne'], l: ['full', 'orb', 'frame'], x: ['glitch', 'zoom'], t: ['echo', 'label'], over: 'scan', grade: 'pink', intro: ['rows', 'window'], tune: [2, 5], bpm: [108, 122] },
  { name: 'magazine', c: ['#FFFFFF', '#111111', '#E4002B', '#111111', '#EDEDED'], f: ['400 #px "Abril Fatface"', '900 #px "Playfair Display"'], l: ['frame', 'full', 'card'], x: ['push', 'blinds'], t: ['stack', 'label'], over: null, grade: null, intro: ['type', 'window'], tune: [0, 3], bpm: [116, 122] },
  { name: 'comic', c: ['#FFE600', '#111111', '#FF3B30', '#1E6BFF', '#FFFFFF'], f: ['400 #px Bangers'], l: ['card', 'strips', 'full'], x: ['slash', 'zoom'], t: ['bars'], over: 'dots', grade: 'vivid', intro: ['rows', 'slash'], tune: [1, 0], bpm: [122, 128] },
  { name: 'luxe', c: ['#0B0B0C', '#F7F0DF', '#C9A45C', '#8A6B35', '#FFFFFF'], f: ['800 #px Cinzel', '400 #px "DM Serif Display"'], l: ['frame', 'full', 'orb'], x: ['fade', 'orb'], t: ['line', 'label'], over: 'border', grade: 'warm', intro: ['window'], tune: [4, 2], bpm: [92, 104] },
  { name: 'retro', c: ['#1B1036', '#FFF3DC', '#FF8A00', '#FF3D81', '#25D0C8'], f: ['400 #px Righteous'], l: ['full', 'orb', 'strips'], x: ['blinds', 'orb'], t: ['stack', 'echo'], over: 'scan', grade: 'warm', intro: ['window', 'rows'], tune: [2], bpm: [104, 114] },
  { name: 'tropical', c: ['#006D5B', '#FFF7E0', '#FF7A59', '#FFC93C', '#7FE0C3'], f: ['400 #px "Lilita One"'], l: ['card', 'full', 'orb'], x: ['orb', 'push'], t: ['bars', 'label'], over: null, grade: 'vivid', intro: ['type', 'window'], tune: [3], bpm: [106, 116] },
  { name: 'mono', c: ['#F2F2F0', '#0A0A0A', '#0A0A0A', '#8C8C8C', '#FFFFFF'], f: ['900 #px "Inter Tight"', '400 #px Anton'], l: ['full', 'frame', 'strips'], x: ['blinds', 'zoom'], t: ['stack', 'echo'], over: 'film', grade: 'grey', intro: ['rows', 'type'], tune: [5], bpm: [124, 128] },
  { name: 'candy', c: ['#FFC6DD', '#4A154B', '#FF5CA8', '#8A6BFF', '#FFFFFF'], f: ['700 #px Fredoka'], l: ['card', 'orb', 'full'], x: ['orb', 'push'], t: ['label', 'bars'], over: 'dots', grade: 'pink', intro: ['type', 'window'], tune: [3, 0], bpm: [112, 120] },
  { name: 'street', c: ['#D8FF3E', '#101010', '#101010', '#FF5A1F', '#FFFFFF'], f: ['400 #px Anton', '400 #px "Archivo Black"'], l: ['strips', 'full', 'frame'], x: ['slash', 'glitch'], t: ['bars', 'stack'], over: 'film', grade: 'vivid', intro: ['rows', 'slash'], tune: [1], bpm: [92, 100] },
  { name: 'sunset', c: ['#2B0F2E', '#FFE9D6', '#FF6B4A', '#FFB347', '#FF4F87'], f: ['400 #px "Bebas Neue"', '800 #px Syne'], l: ['full', 'full', 'orb'], x: ['fade', 'zoom'], t: ['stack', 'line'], over: null, grade: 'warm', intro: ['window', 'type'], tune: [3, 2], bpm: [100, 112] },
  { name: 'blueprint', c: ['#0A3CFF', '#FFFFFF', '#FFFFFF', '#9CC0FF', '#FFD400'], f: ['700 #px "Space Grotesk"'], l: ['frame', 'card', 'full'], x: ['push', 'blinds'], t: ['label', 'bars'], over: 'grid', grade: 'cool', intro: ['type', 'rows'], tune: [5, 0], bpm: [118, 126] },
];
const GRADES = { warm: ['soft-light', '#ff9a5a', .35], cool: ['soft-light', '#5a8bff', .32], pink: ['soft-light', '#d05cff', .34], vivid: ['saturation', '#ff2a00', .22], grey: ['saturation', '#808080', 1] };
const RHYTHMS = [[4, 4, 2, 2, 4, 1, 1, 1, 1], [4, 2, 2, 4, 4, 2, 2], [2, 2, 4, 1, 1, 2, 4, 4], [4, 4, 4, 2, 1, 1, 2]];

function rng(a) { // mulberry32
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function makeStyle(seed) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], mix = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const k = pick(LOOKS);
  return { seed, r, look: k.name, theme: k.c, font: pick(k.f), layouts: mix(k.l), wides: mix(['wide', 'poster', 'duo', 'full']).slice(0, 3), cuts: mix(k.x).slice(0, 2), text: pick(k.t), over: k.over, grade: GRADES[k.grade] || null, intro: pick(k.intro), rhythm: pick(RHYTHMS), tune: pick(k.tune), bpm: Math.round(k.bpm[0] + r() * (k.bpm[1] - k.bpm[0])), tilt: pick([-1, 1]) };
}

/* ---------- small drawing helpers ---------- */
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const out = x => 1 - Math.pow(1 - clamp(x), 4);
const inOut = x => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const mk = (w, h) => { return createCanvas(w, h); };
const fontAt = (f, px) => f.replace('#', Math.round(px)) + ', "Noto Sans SC", sans-serif';
function cover(g, src, x, y, w, h, zoom = 1, px = .5, py = .45) {
  const s = Math.max(w / src.width, h / src.height) * zoom, sw = w / s, sh = h / s;
  g.drawImage(src, (src.width - sw) * clamp(px), (src.height - sh) * clamp(py), sw, sh, x, y, w, h);
}
const tiny = mk(18, 32), tg = tiny.getContext('2d'), soft = mk(135, 240), so = soft.getContext('2d');
function blurred(g, src) { tg.drawImage(src, 0, 0, 18, 32); so.imageSmoothingQuality = g.imageSmoothingQuality = 'high'; so.drawImage(tiny, 0, 0, 135, 240); so.globalAlpha = .5; for (const d of [-5, 5]) so.drawImage(soft, d, d); so.globalAlpha = 1; g.drawImage(soft, 0, 0, W, H); }
function fit(g, font, text, max, size) { g.font = fontAt(font, size); const w = g.measureText(text).width; if (w > max) size *= max / w; g.font = fontAt(font, size); return size; }
function split(text) { // into 1 to 3 balanced lines
  const w = text.split(/\s+/); if (w.length < 2) return w;
  const n = Math.min(3, w.length), lines = []; let i = 0;
  for (let k = 0; k < n; k++) { const take = Math.ceil((w.length - i) / (n - k)); lines.push(w.slice(i, i + take).join(' ')); i += take; }
  return lines;
}

/* ---------- media ---------- */
const VIDEO = /\.(mov|mp4|m4v|webm|3gp|mkv|avi)$/i, PHOTO = /\.(jpe?g|png|webp|heic|heif|avif|gif|tiff?)$/i;
let hasZ = null;
const vf = it => { // 1080 on the short side; phone HDR is mapped down so colours do not look washed out
  hasZ ??= /zscale/.test(run(['-filters']).stdout);
  const size = "scale=w='if(gt(iw,ih),-2,1080)':h='if(gt(iw,ih),1080,-2)':flags=bicubic";
  return it.hdr && hasZ ? size + ',zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p' : size;
};
const toCanvas = (rgba, w, h) => { const c = mk(w, h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, w * h * 4), w, h), 0, 0); return c; };
async function openItem(file) {
  const kind = sniff(file);
  if (kind === 'video') {
    const info = run(['-i', file]).stderr.toString(), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(info);
    const it = { kind, file, first: 0, len: d ? Math.max(.1, d[1] * 3600 + d[2] * 60 + +d[3]) : .1, hdr: /arib-std-b67|smpte2084/.test(info), close() {} };
    const grab = at => run(['-ss', String(at), '-i', file, '-frames:v', '1', '-vf', vf(it), '-f', 'image2pipe', '-c:v', 'png', '-']).stdout;
    let png = grab(it.len * .3); if (!png?.length) png = grab(0);
    if (!png?.length) throw new Error('no readable picture inside');
    const im = await loadImage(png); it.w = im.width; it.h = im.height; it.wide = it.w > it.h;
    it.still = mk(it.w, it.h); it.still.getContext('2d').drawImage(im, 0, 0);
    return it;
  }
  let data = readFileSync(file);
  if (/^ftyp(heic|heix|hevc|mif1|msf1)/.test(data.toString('latin1', 4, 12))) data = Buffer.from(await (await import('heic-convert')).default({ buffer: data, format: 'JPEG', quality: .95 }));
  const { data: px, info } = await sharp(data, { failOn: 'error' }).autoOrient().resize(1900, 1900, { fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const c = toCanvas(px, info.width, info.height);
  return { kind: 'photo', file, wide: c.width > c.height * 1.1, photo: c, still: c };
}
function sniff(file) { // attachments can arrive with no extension
  if (VIDEO.test(file)) return 'video'; if (PHOTO.test(file)) return 'photo';
  const b = readFileSync(file).subarray(0, 12).toString('latin1');
  return (b.slice(4, 8) === 'ftyp' && !/heic|heix|hevc|mif1|msf1|avif/.test(b.slice(8))) || b.startsWith('\x1aE\xdf\xa3') ? 'video' : 'photo';
}
function clipFrames(it, from, n) { // frames of one shot, read one at a time
  const size = it.w * it.h * 4, p = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-ss', String(Math.max(0, from)), '-i', it.file, '-an', '-vf', vf(it) + ',fps=' + FPS, '-frames:v', String(n), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
  p.on('error', () => {}); const frames = (async function* () { let got = [], have = 0; for await (const chunk of p.stdout) { got.push(chunk); have += chunk.length; while (have >= size) { const all = Buffer.concat(got); yield toCanvas(all.subarray(0, size), it.w, it.h); const rest = all.subarray(size); got = rest.length ? [rest] : []; have = rest.length; } } })();
  return { next: async () => (await frames.next()).value, stop: () => { p.stdout.destroy(); p.kill('SIGKILL'); } };
}
async function openAll(files) {
  const items = [], bad = [];
  for (const f of files) try { items.push(await openItem(f)); } catch (e) { bad.push(basename(f)); console.warn('skipped ' + basename(f) + ': ' + String(e.message).split('\n')[0]); }
  if (!items.length) die('none of those files could be read as a photo or video.');
  return { items, bad };
}
const listFiles = a => a.flatMap(p => !existsSync(p) ? (console.warn('not found: ' + p), []) : statSync(p).isDirectory() ? readdirSync(p).sort().map(n => join(p, n)).filter(q => statSync(q).isFile() && (VIDEO.test(q) || PHOTO.test(q) || !/\.\w+$/.test(q))) : [p]);

let TITLE, WORDS, LOGO;

/* ---------- edit plan: shots on the beat ---------- */
function plan(items, st) {
  const beat = 60 / st.bpm, shots = [], uses = new Map();
  let pos = 4, k = 0; const end = Math.round(27 / beat / 4) * 4; // about 27 s, then the end card
  const order = items.map((_, i) => i);
  while (pos < end) {
    const item = items[order[k % order.length]];
    let len = st.rhythm[k % st.rhythm.length];
    if (item.kind === 'video' && len < 2) len = 2;
    len = Math.min(len, end - pos);
    const n = uses.get(item) || 0; uses.set(item, n + 1);
    const layout = item.wide ? st.wides[k % st.wides.length] : st.layouts[k % st.layouts.length];
    shots.push({ item, n, start: pos * beat, dur: len * beat, layout, cut: st.cuts[k % st.cuts.length], dir: st.r() < .5 ? -1 : 1, zoomIn: st.r() < .5, px: .3 + st.r() * .4, word: null });
    pos += len; k++;
  }
  // words sit on the longer shots, spread out
  const long = shots.filter(s => s.dur >= beat * 3.5), every = Math.max(1, Math.floor(long.length / WORDS.length));
  WORDS.forEach((w, i) => { const s = long[i * every]; if (s) s.word = w; });
  for (const s of shots) if (s.item.kind === 'video') { // each reuse takes a later part of the clip
    const room = Math.max(0, s.item.len - s.dur), total = uses.get(s.item);
    s.from = s.item.first + room * (total > 1 ? s.n / (total - 1) : .35);
  }
  return { beat, shots, intro: 4 * beat, end: end * beat, total: end * beat + 6 * beat };
}

/* ---------- scene drawing ---------- */
function drawShot(g, st, s, src, t) {
  const [bg, , a, b] = st.theme, p = clamp(t / s.dur);
  const beatT = (t / st.beat) % 1, punch = 1 + .035 * Math.pow(1 - beatT, 3);
  const zoom = (s.zoomIn ? 1 + .13 * p : 1.13 - .13 * p) * punch, px = s.px + s.dir * .12 * p;
  g.save();
  if (s.layout === 'full') cover(g, src, 0, 0, W, H, zoom, px);
  else if (s.layout === 'wide') {
    blurred(g, src); g.fillStyle = bg; g.globalAlpha = .45; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    const h = 1180, y = (H - h) / 2; g.fillStyle = a; g.fillRect(0, y - 14, W * out(p * 5), 14); g.fillStyle = b; g.fillRect(W - W * out(p * 5), y + h, W, 14);
    cover(g, src, 0, y, W, h, zoom, px);
  } else if (s.layout === 'poster') { // solid colour with the picture running edge to edge
    const h = 1240, y = st.tilt > 0 ? 330 : 420; g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = a; g.fillRect(0, y - 40, W * out(p * 4), 40); g.fillStyle = b; g.fillRect(0, y + h, W * out(p * 4 - .3), 40); cover(g, src, 0, y, W, h, zoom, px);
  } else if (s.layout === 'duo') { // two views of the same moment
    const e = out(p * s.dur * 2.5), h = H / 2 - 8; g.fillStyle = a; g.fillRect(0, 0, W, H); g.save(); g.translate((1 - e) * -W, 0); cover(g, src, 0, 0, W, h, zoom, .5); g.restore(); g.translate((1 - e) * W, 0); cover(g, src, 0, H / 2 + 8, W, h, zoom * 1.55, px, .55);
  } else if (s.layout === 'card') {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = a; g.save(); g.translate(W / 2, H / 2); g.rotate(st.tilt * (.09 - .03 * out(p * 3))); g.fillRect(-430, -700, 860, 1400); g.restore();
    g.translate(W / 2, H / 2); g.rotate(-st.tilt * .025); g.beginPath(); g.roundRect(-440, -720, 880, 1440, 44); g.clip(); cover(g, src, -440, -720, 880, 1440, zoom, px);
  } else if (s.layout === 'frame') {
    g.fillStyle = bg; g.fillRect(0, 0, W, H); const m = 64 + 30 * (1 - out(p * 4)); g.save(); g.beginPath(); g.rect(m, 190, W - m * 2, H - 380); g.clip(); cover(g, src, m, 190, W - m * 2, H - 380, zoom, px); g.restore();
    g.fillStyle = a; g.fillRect(m, H - 150, (W - m * 2) * p, 10);
  } else if (s.layout === 'strips') {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 3; i++) { // same slant as the IIO logo
      const e = out(p * s.dur * 3 - i * .25), off = (1 - e) * (i % 2 ? -H : H), x = i * 360;
      g.save(); g.translate(0, off); g.beginPath(); g.moveTo(x + 130 * (i > 0) - (i ? 0 : 200), 0); g.lineTo(x + 480 + (i === 2 ? 300 : 0), 0); g.lineTo(x + 350 + (i === 2 ? 300 : 0), H); g.lineTo(x - (i ? 0 : 200), H); g.closePath(); g.clip();
      cover(g, src, 0, 0, W, H, zoom + i * .06, px); g.restore();
    }
  } else { // orb
    blurred(g, src); g.fillStyle = bg; g.globalAlpha = .62; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
    const r = 500 * (.8 + .2 * out(p * 3)) * punch; g.lineWidth = 22; g.strokeStyle = a; g.beginPath(); g.arc(W / 2, H / 2 - 60, r + 26, -1.6, -1.6 + 6.28 * out(p * 2)); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2 - 60, r, 0, 7); g.clip(); cover(g, src, W / 2 - r, H / 2 - 60 - r, r * 2, r * 2, zoom, px, .4);
  }
  g.restore();
  if (st.grade) { g.save(); g.globalCompositeOperation = st.grade[0]; g.fillStyle = st.grade[1]; g.globalAlpha = st.grade[2]; g.fillRect(0, 0, W, H); g.restore(); }
}
function clipCut(g, kind, e, dir) { // region where the new shot shows
  g.beginPath();
  if (kind === 'slash') { const x = -500 + e * (W + 1000); if (dir > 0) { g.moveTo(-600, 0); g.lineTo(x + 250, 0); g.lineTo(x - 250, H); g.lineTo(-600, H); } else { g.moveTo(W + 600, 0); g.lineTo(W - x + 250, 0); g.lineTo(W - x - 250, H); g.lineTo(W + 600, H); } }
  else if (kind === 'orb') g.arc(W / 2, H / 2, e * 1110, 0, 7);
  else if (kind === 'blinds') for (let i = 0; i < 6; i++) g.rect(0, i * 320, W, 320 * e + 1);
  else g.rect(0, 0, W, H);
  g.clip();
}
function words(g, st, text, t, dur) {
  const [bg, ink, a, b, c] = st.theme, lines = split(text), leave = clamp((dur - t) / .18);
  g.save(); g.textBaseline = 'alphabetic'; g.globalAlpha = leave;
  if (st.text === 'bars') {
    let y = Math.min(1330, 1740 - lines.reduce((q, l) => q + fit(g, st.font, l, 860, 170) * 1.16 + 12, 0)); lines.forEach((l, i) => {
      const e = out((t - .08 - i * .09) * 3), sz = fit(g, st.font, l, 860, 170), w = g.measureText(l).width + 80, h = sz * 1.16;
      g.save(); g.transform(1, 0, -.1, 1, 170, 0); g.beginPath(); g.rect(60, y, w * e, h); g.clip(); g.fillStyle = i % 2 ? b : a; g.fillRect(60, y, w, h);
      g.fillStyle = contrast(i % 2 ? b : a); g.fillText(l, 100, y + sz * .93); g.restore(); y += h + 12;
    });
  } else if (st.text === 'stack') {
    const sizes = lines.map(l => fit(g, st.font, l, 940, 330)); let y = H - 250 - sizes.reduce((q, z) => q + z * .95, 0);
    shade(g, bg, y - 160); lines.forEach((l, i) => { y += sizes[i] * .95; const e = out((t - i * .12) * 4); g.font = fontAt(st.font, sizes[i]); g.save(); g.globalAlpha = leave * e; g.translate(70, y + (1 - e) * 120); g.fillStyle = i % 2 ? lightOn(st, a) : ink; g.fillText(l, 0, 0); g.restore(); });
  } else if (st.text === 'line') {
    const ls = lines.join(' ').length > 14 ? lines : [text], sz = Math.min(...ls.map(l => fit(g, st.font, l, 860, 150))); shade(g, bg, 800); g.textAlign = 'center'; g.font = fontAt(st.font, sz);
    ls.forEach((l, i) => { const e = out((t - .1 - i * .18) * 1.8); g.globalAlpha = leave * e; g.fillStyle = ink; g.fillText(l, W / 2, 1480 + i * sz * 1.15 + (1 - e) * 40); }); g.globalAlpha = leave; g.fillStyle = a; const q = 260 * out((t - .2) * 2); g.fillRect(W / 2 - q / 2, 1300, q, 8);
  } else if (st.text === 'echo') {
    const l = text, sz = fit(g, st.font, l, 960, 260), e = out(t * 3); shade(g, bg, 700); g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = ink;
    for (let i = 3; i > 0; i--) { g.globalAlpha = leave * e * (.75 - i * .17); g.strokeText(l, W / 2, 1420 - i * sz * .82 * e); g.strokeText(l, W / 2, 1420 + i * sz * .82 * e); }
    g.globalAlpha = leave; g.fillStyle = ink; g.fillText(l, W / 2, 1420);
  } else {
    const sz = fit(g, st.font, text, 800, 120), w = g.measureText(text).width + 90, e = out(t * 3.5); g.translate(-(1 - e) * (w + 80), 0);
    g.fillStyle = a; g.beginPath(); g.roundRect(70, 1420, w, sz * 1.5, sz * .75); g.fill(); g.fillStyle = contrast(a); g.fillText(text, 115, 1420 + sz * 1.1);
  }
  g.restore();
}
function lum(h) { const n = parseInt(h.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; }
const contrast = h => lum(h) > .52 ? '#130F3A' : '#FFFFFF';
const lightOn = (st, a) => Math.abs(lum(a) - lum(st.theme[0])) > .25 ? a : st.theme[3];
function shade(g, bg, from) { const q = g.createLinearGradient(0, from, 0, H); q.addColorStop(0, bg + '00'); q.addColorStop(.55, bg + 'd9'); q.addColorStop(1, bg); g.save(); g.fillStyle = q; g.fillRect(0, from, W, H - from); g.restore(); }
function slashes(g, st, e, x, y, k) { [st.theme[2], st.theme[3], st.theme[4]].forEach((c, i) => { const q = out(e * 1.6 - i * .22); g.save(); g.fillStyle = c; g.transform(1, 0, -.45, 1, x + i * 150 * k, y); g.fillRect(0, 0, 92 * k, -620 * k * q); g.restore(); }); }
function intro(g, st, src, t, dur) {
  const [bg, ink, a, b] = st.theme, p = t / dur, lines = split(TITLE);
  const dateLine = (y, col, al) => { g.save(); g.textAlign = al; g.fillStyle = col; g.globalAlpha = out((t - .8) * 3); g.font = '600 44px Poppins, "Noto Sans SC", sans-serif'; g.fillText('IIO Day 2027, 10 January', al === 'center' ? W / 2 : 74, y); g.restore(); };
  const title = (bottom, al, col, last) => { const sizes = lines.map(l => fit(g, st.font, l, 940, 300)); let y = bottom - sizes.reduce((q, z) => q + z, 0); lines.forEach((l, i) => { y += sizes[i]; const e = out((t - .2 - i * .16) * 2.6); g.save(); g.textAlign = al; g.font = fontAt(st.font, sizes[i]); g.beginPath(); g.rect(0, y - sizes[i], W, sizes[i] * 1.25); g.clip(); g.fillStyle = i === lines.length - 1 ? last : col; g.fillText(l, al === 'center' ? W / 2 : 70, y + (1 - e) * sizes[i] * 1.2); g.restore(); }); };
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (st.intro === 'slash') {
    const e = inOut(t * 1.3); g.save(); g.beginPath(); g.moveTo(420 + (1 - e) * 900, 0); g.lineTo(W + 900, 0); g.lineTo(W + 900, H); g.lineTo(60 + (1 - e) * 1300, H); g.clip(); cover(g, src, 0, 0, W, H, 1.18 - .1 * p); g.restore();
    shade(g, bg, 500); slashes(g, st, t * 1.1, 330, 760, 1); title(1620, 'left', ink, lightOn(st, a)); dateLine(1740, ink, 'left');
  } else if (st.intro === 'window') { // the first picture opens up behind the title
    const e = inOut(t / dur * 1.15); g.save(); const w = 620 + (W - 620) * e, h = 860 + (H - 860) * e, y = 210 * (1 - e); g.beginPath(); g.roundRect((W - w) / 2, y, w, h, 40 * (1 - e)); g.clip(); cover(g, src, 0, 0, W, H, 1.2 - .15 * e); g.restore();
    shade(g, bg, 380); title(1620, 'center', ink, lightOn(st, a)); dateLine(1740, ink, 'center');
  } else if (st.intro === 'type') { // big colour field, then the picture slides up under it
    const e = inOut((t - .9) * 1.6); g.save(); g.beginPath(); g.rect(0, H - 900 * e, W, 900); g.clip(); cover(g, src, 0, H - 900 * e, W, 900, 1.15 - .08 * p); g.restore(); g.fillStyle = a; g.fillRect(0, H - 900 * e - 18, W * e, 18);
    title(890, 'left', ink, lightOn(st, a)); dateLine(975, ink, 'left');
  } else { // rows: the title repeats and runs sideways behind the picture
    const l = TITLE + '   ', sz = 210; g.font = fontAt(st.font, sz); const w = Math.max(200, g.measureText(l).width);
    for (let i = 0; i < 9; i++) { const dx = ((t * 260 * (i % 2 ? 1 : -1)) % w + w) % w; g.fillStyle = i % 3 === 1 ? lightOn(st, b) : ink; for (let x = dx - w; x < W; x += w) g.fillText(l, x, 205 + i * 215); }
    const e = out((t - .35) * 2.2); g.save(); g.translate(W / 2, H / 2); g.rotate(st.tilt * .05 * e); g.scale(e, e); g.fillStyle = bg; g.fillRect(-370, -550, 740, 1100); g.beginPath(); g.rect(-346, -526, 692, 940); g.clip(); cover(g, src, -346, -526, 692, 940, 1.15 - .08 * p); g.restore();
    g.save(); g.globalAlpha = e; g.textAlign = 'center'; g.fillStyle = ink; g.font = '700 50px Poppins, "Noto Sans SC", sans-serif'; g.fillText('IIO Day 2027', W / 2, H / 2 + 500); g.restore();
  }
}
function outro(g, st, src, t, dur, who) {
  const [bg, ink, a, b] = st.theme, li = LOGO.iio, lv = LOGO.vimigo;
  if (src) { cover(g, src, 0, 0, W, H, 1.1 + t * .02); }
  const e = inOut(t * 1.5); g.save(); clipCut(g, st.intro === 'slash' ? 'slash' : st.cuts[0] === 'orb' ? 'orb' : 'blinds', e, st.tilt); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  if (st.intro === 'slash') slashes(g, st, t - .3, 330, H + 30, .8); else { const q = out((t - .3) * 1.5); g.fillStyle = b; if (st.cuts[0] === 'orb') { g.beginPath(); g.arc(W / 2, H + 260, 720 * q, 0, 7); g.fill(); } else g.fillRect(0, H - 150 * q, W * q, 150); } g.textAlign = 'center';
  const q = out((t - .45) * 2.5), s = .8 + .2 * q; g.globalAlpha = q;
  g.save(); g.translate(W / 2, 560); g.scale(s, s); g.fillStyle = '#130F3A'; g.beginPath(); g.roundRect(-330, -165, 660, 330, 54); g.fill(); g.drawImage(li, -250, -117, 500, 500 * li.height / li.width); g.restore();
  g.fillStyle = ink; fit(g, st.font, 'DAY 2027', 760, 190); g.fillText('DAY 2027', W / 2, 920);
  if (who) { const z = fit(g, '700 #px Poppins', who, 820, 78); const w = g.measureText(who).width + 100; g.globalAlpha = out((t - .8) * 3); g.fillStyle = a; g.beginPath(); g.roundRect(W / 2 - w / 2, 1010, w, 140, 70); g.fill(); g.fillStyle = contrast(a); g.fillText(who, W / 2, 1080 + z * .34); }
  g.globalAlpha = out((t - 1) * 3); g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(W / 2 - 260, 1230, 520, 150, 34); g.fill(); g.drawImage(lv, W / 2 - 200, 1230 + 75 - 200 * lv.height / lv.width, 400, 400 * lv.height / lv.width);
  g.restore();
}

/* ---------- textures over the whole frame ---------- */
const grain = [0, 1, 2].map(() => { const c = mk(270, 480), q = c.getContext('2d'), d = q.createImageData(270, 480); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } q.putImageData(d, 0, 0); return c; });
const layers = {};
function layer(kind, paint) { if (!layers[kind]) { const c = mk(W, H); paint(c.getContext('2d')); layers[kind] = c; } return layers[kind]; }
function texture(g, st, f) {
  g.save();
  if (st.over === 'film') { g.globalCompositeOperation = 'overlay'; g.globalAlpha = .13; g.drawImage(grain[(f >> 1) % 3], 0, 0, W, H); }
  else if (st.over === 'scan') { g.globalAlpha = .16; g.drawImage(layer('scan', q => { for (let y = 0; y < H; y += 6) q.fillRect(0, y, W, 2); }), 0, 0); }
  else if (st.over === 'grid') { g.globalAlpha = .1; g.drawImage(layer('grid', q => { q.fillStyle = '#fff'; for (let i = 0; i < H; i += 120) { q.fillRect(0, i, W, 2); q.fillRect(i, 0, 2, H); } }), 0, 0); }
  else if (st.over === 'dots') { g.globalAlpha = .5; g.drawImage(layer('dots' + st.look, q => { q.fillStyle = st.theme[4]; for (let y = 0; y < 24; y++) for (let x = 0; x < 45 - y; x++) { const r = 9 * (1 - (x + y) / 45); q.beginPath(); q.arc(W - x * 24 - (y % 2) * 12, y * 21 + 10, r, 0, 7); q.fill(); } }), 0, 0); }
  else if (st.over === 'border') { g.strokeStyle = st.theme[2]; g.lineWidth = 3; g.strokeRect(34, 34, W - 68, H - 68); }
  g.restore();
}

/* ---------- music: made in code, so nobody's copyright ---------- */
async function music(st, tl) {
  const rate = 48000, ac = new OfflineAudioContext(2, Math.ceil(tl.total * rate), rate), B = tl.beat, r = rng(st.seed ^ 77), beats = Math.round(tl.total / B);
  const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 8; lim.connect(ac.destination);
  const master = ac.createGain(); master.gain.value = .8; master.connect(lim);
  const duck = ac.createGain(); duck.connect(master); // pads and bass dip on each kick
  const echo = ac.createDelay(1), fb = ac.createGain(), wet = ac.createGain(); echo.delayTime.value = B * .75; fb.gain.value = .35; wet.gain.value = .3; echo.connect(fb).connect(echo); echo.connect(wet).connect(duck);
  const noise = ac.createBuffer(1, rate * 2, rate), nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const env = (t, a, d, v) => { const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); return g; };
  const tone = (type, m, t, a, d, v, cut, dest = duck, det = 0) => { const o = ac.createOscillator(), g = env(t, a, d, v), f = ac.createBiquadFilter(); o.type = type; o.frequency.value = hz(m); o.detune.value = det; f.type = 'lowpass'; f.frequency.value = cut; o.connect(f).connect(g).connect(dest); o.start(t); o.stop(t + a + d + .05); return g; };
  const hiss = (t, d, v, type, freq) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = env(t, .002, d, v); s.buffer = noise; f.type = type; f.frequency.value = freq; s.connect(f).connect(g).connect(master); s.start(t, r()); s.stop(t + d + .05); };
  const kick = t => { const o = ac.createOscillator(), g = env(t, .002, .32, .95); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + .11); o.connect(g).connect(master); o.start(t); o.stop(t + .4); duck.gain.setValueAtTime(.35, t); duck.gain.linearRampToValueAtTime(1, t + B * .7); };
  const clap = t => { hiss(t, .16, .5, 'bandpass', 1700); hiss(t + .012, .12, .35, 'bandpass', 2300); };
  const root = 45 + Math.floor(r() * 6);
  const prog = [[0, 8, 3, 10], [0, 5, 8, 10], [0, 3, 8, 7], [0, 10, 8, 10]][Math.floor(r() * 4)], minor = { 0: 3, 5: 3, 7: 3 };
  const kicks = [[0, 1, 2, 3], [0, 1.5, 2.5], [0, 1, 2, 3], [0, .75, 2, 2.75], [0, 2.5], [0, 1, 2, 3]][st.tune], claps = [[1, 3], [2], [1, 3], [1, 3], [1, 3], [1, 3]][st.tune];
  const arp = [[0, 2, 1, 2, 3, 2, 1, 2], [0, 1, 2, 3, 2, 1, 0, 2], [3, 2, 1, 0, 1, 2, 3, 1], [0, 0, 2, 0, 3, 0, 2, 1], [0, 2, 3, 2, 1, 3, 2, 0], [0, 3, 0, 2, 0, 3, 1, 2]][st.tune];
  const wave = ['sawtooth', 'square', 'sawtooth', 'triangle', 'sine', 'square'][st.tune], endBeat = Math.round(tl.end / B);
  for (let bar = 0; bar * 4 < beats; bar++) {
    const t0 = bar * 4 * B, deg = prog[bar % 4], n = root + (deg > 7 ? deg - 12 : deg), third = minor[deg] ?? 4, ch = [n + 12, n + 12 + third, n + 19, n + 24];
    const isIntro = bar === 0, isEnd = bar * 4 >= endBeat, isBreak = bar === Math.floor(endBeat / 8);
    for (const m of ch) for (const d of [-7, 7]) tone('sawtooth', m, t0, .04, B * (isEnd ? 7 : 4), .055, isIntro || isBreak || st.tune === 4 ? 800 : 2100, duck, d);
    if (isEnd) { if (bar * 4 === endBeat) { kick(t0); hiss(t0, 1.8, .35, 'highpass', 4000); tone('sine', n - 12, t0, .01, 2.6, .6, 300, master); ch.forEach((m, i) => tone(wave, m + 12, t0 + i * B / 4, .005, 1.2, .14, 3500).connect(echo)); } continue; }
    for (let i = 0; i < 8; i++) { const t = t0 + i * B / 2; tone(wave, ch[arp[i]] + 12, t, .004, .22, isIntro ? .07 : .12, isIntro ? 1400 : 3600).connect(echo); if (!isIntro && !isBreak && !(st.tune === 4 && i % 4)) tone(st.tune === 1 || st.tune === 4 ? 'sine' : 'sawtooth', n - 12, t, .006, B * (st.tune === 4 ? 1.6 : .42), st.tune === 1 || st.tune === 4 ? .5 : .26, st.tune === 5 ? 900 : 420); }
    if (isIntro || isBreak) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.frequency.setValueAtTime(400, t0); f.frequency.exponentialRampToValueAtTime(7000, t0 + 4 * B); g.gain.setValueAtTime(.001, t0); g.gain.exponentialRampToValueAtTime(.28, t0 + 3.9 * B); g.gain.setValueAtTime(0, t0 + 4 * B); s.connect(f).connect(g).connect(master); s.start(t0); s.stop(t0 + 4 * B); for (let i = 0; i < 8; i++) hiss(t0 + (2 + i / 4) * B, .06, .08 + i * .04, 'bandpass', 1900); continue; }
    if (bar === 1) hiss(t0, 1.4, .4, 'highpass', 5000);
    kicks.forEach(k => kick(t0 + k * B)); claps.forEach(k => clap(t0 + k * B));
    for (let i = 0; i < (st.tune === 1 ? 16 : 8); i++) { const sub = st.tune === 1 ? 4 : 2; hiss(t0 + i * B / sub, i % 2 ? .07 : .03, i % 2 ? .2 : .1, 'highpass', 8500); }
  }
  const mix = await ac.startRendering(), ch = [0, 1].map(i => mix.getChannelData(i)); let peak = .01;
  for (const d of ch) for (const v of d) if (Math.abs(v) > peak) peak = Math.abs(v);
  for (const d of ch) for (let i = 0; i < d.length; i++) d[i] *= .85 / peak; // leave headroom so phones do not crackle
  return mix;
}

/* ---------- the three commands ---------- */
const words_ = () => { try { return JSON.parse(readFileSync('words.json', 'utf8').replace(/^\uFEFF/, '')); } catch (e) { return die('words.json is missing or not valid JSON: ' + e.message); } };

async function makeVideo() {
  const cfg = words_(), all = listFiles(args); if (!all.length) die('no photos or videos given.');
  TITLE = str(cfg.title, 'WE WERE THERE', 40); WORDS = (Array.isArray(cfg.words) ? cfg.words : []).map(w => str(w, '', 24)).filter(Boolean).slice(0, 6); if (!WORDS.length) WORDS = ['REAL AI', 'BIG IDEAS'];
  const who = str(cfg.name, '', 40), order = (Array.isArray(cfg.order) ? cfg.order : []).map(n => all[n - 1]).filter(Boolean);
  let files = [...new Set(order.length ? order : all)]; if (files.length > 14) files = Array.from({ length: 14 }, (_, i) => files[Math.floor(i * files.length / 14)]);
  for (const f of readdirSync(join(HERE, 'fonts'))) if (f.endsWith('.ttf')) GlobalFonts.registerFromPath(join(HERE, 'fonts', f), FAMILY[f.split('-')[0]]);
  LOGO = { iio: await loadImage(join(HERE, 'brand/iio.webp')), vimigo: await loadImage(join(HERE, 'brand/vimigo.png')) };
  const seed = Number(process.env.SEED) || randomInt(1, 2 ** 32 - 1), st = makeStyle(seed), { items, bad } = await openAll(files), tl = plan(items, st); st.beat = tl.beat;
  console.log(`look: ${st.look}, ${items.length} files, ${tl.total.toFixed(1)}s`);
  const wav = join(OUT, 'music.wav'); let silent = false;
  try { const { OfflineAudioContext } = await import('node-web-audio-api'); globalThis.OfflineAudioContext = OfflineAudioContext; writeWav(wav, await music(st, tl)); } catch (e) { silent = true; console.warn('music failed, the video will be silent: ' + e.message); }
  const mp4 = join(OUT, 'video.mp4'), enc = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', ...(silent ? [] : ['-i', wav, '-c:a', 'aac', '-b:a', '192k', '-shortest']),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-maxrate', '6M', '-bufsize', '12M', '-g', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise((ok, no) => { enc.on('error', no); enc.on('close', c => c ? no(new Error('ffmpeg stopped with code ' + c)) : ok()); }); ended.catch(() => {}); enc.stdin.on('error', () => {});
  const total = Math.round(tl.total * FPS), cv = mk(W, H), g = cv.getContext('2d'), prev = mk(W, H), pg = prev.getContext('2d'), tmp = mk(W, H), pg2 = tmp.getContext('2d'), cutT = .26, first = items[0].still, t0 = Date.now();
  let cur = -1, src = null, feed = null;
  for (let f = 0; f < total; f++) {
      const t = f / FPS; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.textAlign = 'left';
      if (t < tl.intro) intro(g, st, first, f ? t : tl.intro * .92, tl.intro); // frame 0 is the finished title, so chat and gallery thumbnails look right
      else if (t >= tl.end) { if (cur !== -2) { pg.drawImage(cv, 0, 0); cur = -2; } outro(g, st, prev, t - tl.end, tl.total - tl.end, who); }
      else {
        let k = Math.max(cur, 0); while (k < tl.shots.length - 1 && t >= tl.shots[k + 1].start - 1e-6) k++;
        const s = tl.shots[k], lt = t - s.start;
        if (k !== cur) {
          pg.drawImage(cv, 0, 0); feed?.stop(); cur = k; src = null; feed = null;
          if (s.item.kind === 'photo') src = s.item.photo;
          else feed = clipFrames(s.item, s.from, Math.ceil(s.dur * FPS) + 1);
        }
        if (feed) try { src = (await feed.next()) || src; } catch { feed = null; }
        const pic = src || first, e = inOut(lt / cutT);
        if (lt < cutT) {
          if (s.cut === 'push') { g.drawImage(prev, -s.dir * W * e, 0); g.save(); g.translate(s.dir * W * (1 - e), 0); g.beginPath(); g.rect(0, 0, W, H); g.clip(); drawShot(g, st, s, pic, lt); g.restore(); }
          else if (s.cut === 'zoom') { drawShot(g, st, s, pic, lt); g.save(); g.globalAlpha = 1 - e; const z = 1 + e * .8; g.drawImage(prev, W / 2 - W * z / 2, H / 2 - H * z / 2, W * z, H * z); g.restore(); }
          else if (s.cut === 'fade') { drawShot(g, st, s, pic, lt); g.save(); g.globalAlpha = 1 - clamp(lt / cutT); g.drawImage(prev, 0, 0); g.restore(); }
          else if (s.cut === 'glitch') { const now = lt > cutT * .45; if (now) drawShot(g, st, s, pic, lt); else g.drawImage(prev, 0, 0); pg2.drawImage(cv, 0, 0); for (let i = 0; i < 9; i++) { const y = st.r() * H, h = 40 + st.r() * 170, dx = (st.r() - .5) * 340 * (1 - lt / cutT); g.drawImage(tmp, 0, y, W, h, dx, y, W, h); if (i % 3 === 0) { g.save(); g.globalAlpha = .55; g.fillStyle = st.theme[2 + i / 3 % 3]; g.fillRect(dx > 0 ? 0 : W - 260, y, 260, h * .3); g.restore(); } } }
          else { g.drawImage(prev, 0, 0); if (s.cut === 'slash') { g.save(); clipCut(g, 'slash', clamp(e + .12), s.dir); g.fillStyle = st.theme[2]; g.fillRect(0, 0, W, H); g.restore(); } g.save(); clipCut(g, s.cut, e, s.dir); drawShot(g, st, s, pic, lt); g.restore(); }
        } else drawShot(g, st, s, pic, lt);
        if (s.word) words(g, st, s.word, lt, s.dur);
        g.save(); g.font = '700 34px Poppins'; g.fillStyle = '#fff'; g.shadowColor = '#0009'; g.shadowBlur = 14; g.fillText('IIO DAY 2027', 60, 120); g.restore();
      }
      if (t < tl.end || st.over !== 'scan') texture(g, st, f);
    const frame = Buffer.from(cv.data()); if (!enc.stdin.write(frame)) await Promise.race([new Promise(r => enc.stdin.once('drain', r)), ended]);
    if (f % 150 === 0) console.log(`building ${Math.round(100 * f / total)}%`);
  }
  feed?.stop(); enc.stdin.end(); await ended;
  const caption = str(cfg.caption, 'One prompt. My photos. Look what AI made for me at IIO Day 2027 🤯', 400) + '\n\n' + TAGS;
  writeFileSync(join(OUT, 'index.html'), page(st, caption, who));
  console.log(`\nDONE in ${Math.round((Date.now() - t0) / 1000)}s: ${join(OUT, 'index.html')} and ${mp4} (${(statSync(mp4).size / 1e6).toFixed(1)} MB)` + (bad.length ? `\nLeft out, unreadable: ${bad.join(', ')}` : ''));
}
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
function page(st, caption, who) { // wears the look of this video, no event branding
  const [bg, ink, a, b, c] = st.theme, m = /^(\d+) #px "?([^"]+)"?$/.exec(st.font), v = { BG: bg, INK: ink, A: a, B: b, C: c, ONA: contrast(a), WEIGHT: m[1], FONT: m[2], FONTURL: m[2].replaceAll(' ', '+') + ':wght@' + m[1], LOOK: st.look, SCHEME: lum(bg) > .5 ? 'light' : 'dark', TITLE: esc(TITLE), WHO: esc(who), CAPTION: esc(caption) };
  return readFileSync(join(HERE, 'page.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, k) => v[k]);
}
async function makeSingle() {
  const small = join(OUT, 'small.mp4'), r = run(['-y', '-i', join(OUT, 'video.mp4'), '-c:v', 'libx264', '-preset', 'medium', '-b:v', '2600k', '-maxrate', '3600k', '-bufsize', '5200k', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', small]);
  if (r.status) die('run the video step first.');
  writeFileSync(join(OUT, 'single.html'), readFileSync(join(OUT, 'index.html'), 'utf8').replaceAll('"video.mp4"', '"data:video/mp4;base64,' + readFileSync(small, 'base64') + '"')); console.log('DONE: ' + join(OUT, 'single.html'));
}
function writeWav(path, b) {
  const L = b.getChannelData(0), R = b.getChannelData(1), o = Buffer.alloc(44 + L.length * 4);
  o.write('RIFF', 0); o.writeUInt32LE(36 + L.length * 4, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(2, 22); o.writeUInt32LE(48000, 24); o.writeUInt32LE(192000, 28); o.writeUInt16LE(4, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(L.length * 4, 40);
  for (let i = 0; i < L.length; i++) { o.writeInt16LE(Math.round(clamp(L[i], -1, 1) * 32767), 44 + i * 4); o.writeInt16LE(Math.round(clamp(R[i], -1, 1) * 32767), 46 + i * 4); }
  writeFileSync(path, o);
}

if (mode === 'look') {
  const files = listFiles(args); if (!files.length) die('no photos or videos given.');
  const { items } = await openAll(files), cols = Math.min(5, items.length), cw = 300, ch = 330, c = mk(cols * cw, Math.ceil(items.length / cols) * ch), g = c.getContext('2d');
  GlobalFonts.registerFromPath(join(HERE, 'fonts/Poppins-700.ttf'), 'Poppins'); g.fillStyle = '#222'; g.fillRect(0, 0, c.width, c.height);
  items.forEach((it, i) => { const x = i % cols * cw, y = Math.floor(i / cols) * ch, s = Math.min((cw - 8) / it.still.width, (ch - 8) / it.still.height), w = it.still.width * s, h = it.still.height * s; g.drawImage(it.still, x + (cw - w) / 2, y + (ch - h) / 2, w, h); g.fillStyle = '#ffe600'; g.fillRect(x + 4, y + 4, 62, 48); g.fillStyle = '#000'; g.font = '700 34px Poppins'; g.fillText(String(files.indexOf(it.file) + 1), x + 12, y + 40); });
  writeFileSync(join(OUT, 'contact.jpg'), await c.encode('jpeg', 82));
  items.forEach(it => console.log(files.indexOf(it.file) + 1, it.kind, it.kind === 'video' ? it.len.toFixed(1) + 's' : '', basename(it.file)));
  console.log('\nNow look at ' + join(OUT, 'contact.jpg'));
} else if (mode === 'video') await makeVideo(); else await makeSingle();

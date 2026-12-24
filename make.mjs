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
import { LOOKS, rng, timing, trackOf } from './looks.mjs';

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

const GRADES = { warm: ['soft-light', '#ff9a5a', .35], cool: ['soft-light', '#5a8bff', .32], pink: ['soft-light', '#d05cff', .34], vivid: ['saturation', '#ff2a00', .22], grey: ['saturation', '#808080', 1] };
const RHYTHMS = [[4, 4, 2, 2, 4, 1, 1, 1, 1], [4, 2, 2, 4, 4, 2, 2], [2, 2, 4, 1, 1, 2, 4, 4], [4, 4, 4, 2, 1, 1, 2]];

function makeStyle(seed) {
  const r = rng(seed), pick = a => a[Math.floor(r() * a.length)], mix = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const k = pick(LOOKS);
  return { seed, r, look: k.name, theme: k.c, font: pick(k.f), layouts: mix(k.l), wides: mix(['wide', 'poster', 'duo', 'full']).slice(0, 3), cuts: mix(k.x).slice(0, 3), fx: k.fx, text: pick(k.t), over: k.over, grade: GRADES[k.grade] || null, intro: pick(k.intro), rhythm: pick(RHYTHMS), ...trackOf(k, Math.floor(r() * 3)), tilt: pick([-1, 1]) };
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
  return it.hdr && hasZ ? size + ',zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=0.3:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p' : size;
};
const toCanvas = (rgba, w, h) => { const c = mk(w, h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, w * h * 4), w, h), 0, 0); return c; };
async function openItem(file) {
  const kind = sniff(file);
  if (kind === 'video') {
    const info = run(['-i', file]).stderr.toString(), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(info);
    const it = { kind, file, first: 0, len: d ? Math.max(.1, d[1] * 3600 + d[2] * 60 + +d[3]) : .1, hdr: /arib-std-b67|smpte2084/.test(info), close() {} };
    const grab = at => run(['-ss', String(at), '-i', file, '-frames:v', '1', '-vf', vf(it), '-f', 'image2pipe', '-c:v', 'png', '-']).stdout;
    let png = grab(it.len * .3); if (!png?.length) png = grab(0);
    if (!png?.length && it.hdr) { it.hdr = false; png = grab(0); } // odd colour tags: slightly pale beats missing
    if (!png?.length) throw new Error('no readable picture inside');
    const im = await loadImage(png); it.w = im.width; it.h = im.height; it.wide = it.w > it.h;
    it.still = mk(it.w, it.h); it.still.getContext('2d').drawImage(im, 0, 0);
    return it;
  }
  let data = readFileSync(file), raw = {};
  if (/^ftyp(heic|heix|hevc|mif1|msf1)/.test(data.toString('latin1', 4, 12))) { const p = await (await import('heic-decode')).default({ buffer: data }); data = Buffer.from(p.data.buffer, p.data.byteOffset, p.data.byteLength); raw = { raw: { width: p.width, height: p.height, channels: 4 } }; }
  const { data: px, info } = await sharp(data, { failOn: 'error', ...raw }).autoOrient().resize(1900, 1900, { fit: 'inside', withoutEnlargement: true }).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const c = toCanvas(px, info.width, info.height);
  return { kind: 'photo', file, wide: c.width > c.height * 1.1, photo: c, still: c };
}
function sniff(file) { // attachments can arrive with no extension
  if (VIDEO.test(file)) return 'video'; if (PHOTO.test(file)) return 'photo';
  const b = readFileSync(file).subarray(0, 12).toString('latin1');
  return (b.slice(4, 8) === 'ftyp' && !/heic|heix|hevc|mif1|msf1|avif/.test(b.slice(8))) || b.startsWith('\x1aE\xdf\xa3') ? 'video' : 'photo';
}
function clipFrames(it, from, n) { // frames of one shot, read one at a time
  const size = it.w * it.h * 4, p = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-ss', String(Math.max(0, from)), '-i', it.file, '-an', '-vf', 'fps=' + FPS + ',' + vf(it), '-frames:v', String(n), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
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
  let pos = 4, k = 0; const { end, ...times } = timing(st.bpm);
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
  return { shots, ...times, end: times.endAt };
}

/* ---------- scene drawing ---------- */
const ramp = p => p + .5 * Math.sin(2 * Math.PI * p) / (2 * Math.PI); // speed ramp: fast, slow, fast, same average
function drawShot(g, st, s, src, t) {
  const [bg, , a, b] = st.theme, p = clamp(t / s.dur);
  const beatT = (t / st.beat) % 1, punch = 1 + .035 * Math.pow(1 - beatT, 3);
  const q = ramp(p), zoom = (s.zoomIn ? 1 + .16 * q : 1.16 - .16 * q) * punch, px = s.px + s.dir * .14 * q;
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
/* Moves inspired by gl-transitions (MIT: WhipPan and Snapshot by gre, CrossZoom by rectalogic, Overexposure by Ben Zhang, FilmBurn by Anastasia Dunbar) and HyperFrames (Apache-2.0), written fresh for canvas. */
const LONG = { whip: .32, blur: .36, snap: .6, rush: .25 };
const sm = mk(360, 640), sq = sm.getContext('2d');
function whip(g, from, to, p, dir) { // fast camera swing with motion blur
  const h = 1 - Math.abs(2 * p - 1), e = .5 * h * (.1 + .9 * h * h), pos = p < .5 ? e : 1 - e, len = .4 * h * (.1 + 2.7 * h * h) / 2.8, w = sm.width;
  sq.globalAlpha = 1; for (let i = 0; i < 12; i++) { const x = -dir * (pos + len * (i / 11 - .5)) * w; sq.globalAlpha = 1 / (i + 1); sq.drawImage(from, x, 0, w, sm.height); sq.drawImage(to, x + dir * w, 0, w, sm.height); sq.drawImage(from, x - dir * w, 0, w, sm.height); }
  sq.globalAlpha = 1; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, W, H);
}
function zoomBlur(g, from, to, p) { // punch through the middle
  const pic = p < .5 ? from : to, k = .2 * (1 - Math.cos(2 * Math.PI * p)), w = sm.width, h = sm.height;
  for (let i = 0; i < 10; i++) { const z = 1 / (1 - k * i / 10); sq.globalAlpha = 1 / (i + 1); sq.drawImage(pic, w / 2 - w * z / 2, h / 2 - h * z / 2, w * z, h * z); }
  sq.globalAlpha = 1; g.imageSmoothingQuality = 'high'; g.drawImage(sm, 0, 0, W, H);
}
function snapshot(g, from, p, dir) { // the last picture becomes a print and falls away
  const s = 1 - .24 * out(p * 3), fall = Math.pow(clamp((p - .25) / .75), 2); g.save(); g.translate(W / 2 + dir * 160 * fall, H / 2 + (H * 1.15) * fall); g.rotate(dir * .3 * inOut(p)); g.scale(s, s);
  g.shadowColor = '#0008'; g.shadowBlur = 50; g.fillStyle = '#fff'; g.fillRect(-W / 2 - 40, -H / 2 - 40, W + 80, H + 80); g.shadowColor = 'transparent'; g.drawImage(from, -W / 2, -H / 2); g.restore();
  flash(g, .75 * (1 - p / .2));
}
function flash(g, v) { if (v <= 0) return; g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, v); g.drawImage(g.canvas, 0, 0); g.restore(); }
function leak(g, st, p, dir) { // warm light sweeping over a cut
  g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = .75 * Math.sin(Math.PI * p);
  [['#ff7a1e', .25, 900], ['#ff3d7f', .7, 700]].forEach(([c, y, r], i) => { const x = W / 2 + dir * (p * 1.6 - .8 - i * .25) * W, q = g.createRadialGradient(x, y * H, 0, x, y * H, r); q.addColorStop(0, c); q.addColorStop(1, '#00000000'); g.fillStyle = q; g.fillRect(0, 0, W, H); }); g.restore();
}
function rush(g, x, draw) { g.save(); const z = 1 + 2 * Math.abs(x) / W; g.translate(W / 2 + x, H / 2); g.scale(z, z); g.translate(-W / 2, -H / 2); draw(); g.restore(); }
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
  } else if (st.text === 'fall') { // each word drops in on its own
    const ws = text.split(/\s+/), z = Math.min(300, ...ws.map(w => fit(g, st.font, w, 940, 300))), top = 1720 - ws.length * z * .92; shade(g, bg, top - 300); g.textAlign = 'center'; g.font = fontAt(st.font, z);
    ws.forEach((w, i) => { const at = .08 + i * .16; if (t < at) return; const e = out((t - at) * 3.2); g.fillStyle = i === ws.length - 1 ? lightOn(st, a) : ink; g.fillText(w, W / 2, top + (i + 1) * z * .92 - (1 - e) * 150); });
  } else if (st.text === 'line') {
    const ls = lines.join(' ').length > 9 ? lines : [text], sz = Math.min(...ls.map(l => fit(g, st.font, l, 860, 150))); shade(g, bg, 800); g.textAlign = 'center'; g.font = fontAt(st.font, sz);
    ls.forEach((l, i) => { const e = out((t - .1 - i * .18) * 1.8); g.globalAlpha = leave * e; g.fillStyle = ink; g.fillText(l, W / 2, 1480 + i * sz * 1.15 + (1 - e) * 40); }); g.globalAlpha = leave; g.fillStyle = a; const q = 260 * out((t - .2) * 2); g.fillRect(W / 2 - q / 2, 1300, q, 8);
  } else if (st.text === 'echo') {
    const ls = lines.length > 2 ? [lines[0], lines.slice(1).join(' ')] : lines, sz = Math.min(...ls.map(l => fit(g, st.font, l, 940, 190))), e = out(t * 3), n = ls.length, top = 1400, gap = sz * .98;
    shade(g, bg, 700); g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = ink; g.font = fontAt(st.font, sz);
    for (let i = 2; i > 0; i--) { g.globalAlpha = leave * e * (.6 - i * .2); g.strokeText(ls[0], W / 2, top - i * gap * e); g.strokeText(ls[n - 1], W / 2, top + (n - 1 + i * e) * gap); }
    g.globalAlpha = leave; g.fillStyle = ink; ls.forEach((l, i) => g.fillText(l, W / 2, top + i * gap));
  } else {
    const sz = fit(g, st.font, text, 800, 120), w = g.measureText(text).width + 90, e = out(t * 3.5); g.translate(-(1 - e) * (w + 80), 0);
    g.fillStyle = a; g.beginPath(); g.roundRect(70, 1420, w, sz * 1.5, sz * .75); g.fill(); g.fillStyle = contrast(a); g.fillText(text, 115, 1420 + sz * 1.1);
  }
  g.restore();
}
function lum(h) { const n = parseInt(h.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; }
const contrast = h => lum(h) > .45 ? '#130F3A' : '#FFFFFF';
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
    const e = inOut((t - .15) * 1.7); g.save(); g.beginPath(); g.rect(0, H - 900 * e, W, 900); g.clip(); cover(g, src, 0, H - 900 * e, W, 900, 1.15 - .08 * p); g.restore(); g.fillStyle = a; g.fillRect(0, H - 900 * e - 18, W * e, 18);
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
  const mp4 = join(OUT, 'video.mp4'), enc = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-', '-i', join(HERE, 'music', st.track + '.m4a'), '-c:a', 'copy', '-shortest',
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-maxrate', '6M', '-bufsize', '12M', '-g', '60', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const ended = new Promise((ok, no) => { enc.on('error', no); enc.on('close', c => c ? no(new Error('ffmpeg stopped with code ' + c)) : ok()); }); ended.catch(() => {}); enc.stdin.on('error', () => {});
  const total = Math.round(tl.total * FPS), cv = mk(W, H), g = cv.getContext('2d'), prev = mk(W, H), pg = prev.getContext('2d'), tmp = mk(W, H), pg2 = tmp.getContext('2d'), first = items[0].still, t0 = Date.now();
  const stills = []; let cur = -1, src = null, feed = null, read = 0;
  for (let f = 0; f < total; f++) {
      const t = f / FPS; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.textAlign = 'left';
      if (t < tl.intro) intro(g, st, first, f ? t : tl.intro * .92, tl.intro); // frame 0 is the finished title, so chat and gallery thumbnails look right
      else if (t >= tl.end) { if (cur !== -2) { pg.drawImage(cv, 0, 0); cur = -2; } outro(g, st, prev, t - tl.end, tl.total - tl.end, who); }
      else {
        let k = Math.max(cur, 0); while (k < tl.shots.length - 1 && t >= tl.shots[k + 1].start - 1e-6) k++;
        const s = tl.shots[k], lt = t - s.start;
        if (k !== cur) {
          if (k === 0) pg.drawImage(cv, 0, 0); // later shots leave a clean last frame behind, see below
          feed?.stop(); cur = k; src = null; feed = null; read = 0;
          if (s.item.kind === 'photo') src = s.item.photo; else feed = clipFrames(s.item, s.from, Math.ceil(s.dur * FPS) + 1);
        }
        if (feed) try { const want = 1 + Math.floor(s.dur * FPS * ramp(clamp(lt / s.dur))); while (read < want) { const nx = await feed.next(); if (!nx) break; src = nx; read++; } } catch { feed = null; }
        const pic = src || first, T = Math.min(LONG[s.cut] || .26, s.dur * .7), p = clamp(lt / T), e = inOut(p), next = tl.shots[k + 1], shot = () => drawShot(g, st, s, pic, lt), into = () => { pg2.setTransform(1, 0, 0, 1, 0, 0); drawShot(pg2, st, s, pic, lt); return tmp; };
        if (p < 1) {
          if (s.cut === 'push') { g.drawImage(prev, -s.dir * W * e, 0); g.save(); g.translate(s.dir * W * (1 - e), 0); g.beginPath(); g.rect(0, 0, W, H); g.clip(); shot(); g.restore(); }
          else if (s.cut === 'zoom') { shot(); g.save(); g.globalAlpha = 1 - e; const z = 1 + e * .8; g.drawImage(prev, W / 2 - W * z / 2, H / 2 - H * z / 2, W * z, H * z); g.restore(); }
          else if (s.cut === 'fade') { shot(); g.save(); g.globalAlpha = 1 - p; g.drawImage(prev, 0, 0); g.restore(); }
          else if (s.cut === 'whip') whip(g, prev, into(), p, s.dir);
          else if (s.cut === 'blur') zoomBlur(g, prev, into(), p);
          else if (s.cut === 'snap') { shot(); snapshot(g, prev, p, s.dir); }
          else if (s.cut === 'rush') rush(g, 150 * s.dir * Math.pow(1 - p, 4), shot);
          else if (s.cut === 'glitch') { if (p > .45) shot(); else g.drawImage(prev, 0, 0); pg2.drawImage(cv, 0, 0); for (let i = 0; i < 9; i++) { const y = st.r() * H, h = 40 + st.r() * 170, dx = (st.r() - .5) * 340 * (1 - p); g.drawImage(tmp, 0, y, W, h, dx, y, W, h); if (i % 3 === 0) { g.save(); g.globalAlpha = .55; g.fillStyle = st.theme[2 + i / 3 % 3]; g.fillRect(dx > 0 ? 0 : W - 260, y, 260, h * .3); g.restore(); } } }
          else { g.drawImage(prev, 0, 0); if (s.cut === 'slash') { g.save(); clipCut(g, 'slash', clamp(e + .12), s.dir); g.fillStyle = st.theme[2]; g.fillRect(0, 0, W, H); g.restore(); } g.save(); clipCut(g, s.cut, e, s.dir); shot(); g.restore(); }
        } else if (next?.cut === 'rush' && s.dur - lt < .15) rush(g, -130 * next.dir * Math.pow(1 - (s.dur - lt) / .15, 4), shot);
        else shot();
        if (t + 1 / FPS >= (next?.start ?? tl.end) - 1e-6) pg.drawImage(cv, 0, 0); // before words and labels, so moves do not drag text along
        const bar = (t - tl.intro) % (8 * tl.beat);
        if (st.fx === 'leak' && k % 2 && lt < .7) leak(g, st, lt / .7, s.dir);
        if (bar < .18 && (st.fx === 'flash' || t - tl.intro < .18)) flash(g, .55 * (1 - bar / .18));
        if (s.word && lt > T * .7) words(g, st, s.word, lt - T * .7, s.dur - T * .7); // once the move has landed
        g.save(); g.font = '700 34px Poppins'; g.fillStyle = '#fff'; g.shadowColor = '#0009'; g.shadowBlur = 14; g.fillText('IIO DAY 2027', 60, 120); g.restore();
      }
      if (t < tl.end || st.over !== 'scan') texture(g, st, f);
    if (process.env.STILLS) { if (f % 5 === 0) { const c = mk(120, 213); c.getContext('2d').drawImage(cv, 0, 0, 120, 213); stills.push(c); } continue; }
    const frame = Buffer.from(cv.data()); if (!enc.stdin.write(frame)) await Promise.race([new Promise(r => enc.stdin.once('drain', r)), ended]);
    if (f % 150 === 0 && f) console.log(`building ${Math.round(100 * f / total)}%`);
  }
  feed?.stop(); enc.stdin.end();
  if (process.env.STILLS) { const n = 20, c = mk(n * 120, Math.ceil(stills.length / n) * 213), q = c.getContext('2d'); stills.forEach((s, i) => q.drawImage(s, i % n * 120, Math.floor(i / n) * 213)); writeFileSync(join(OUT, `stills-${st.look}.jpg`), await c.encode('jpeg', 70)); return; } // for checking a look: every 5th frame in one picture
  await ended;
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
if (mode === 'look') {
  const files = listFiles(args); if (!files.length) die('no photos or videos given.');
  const { items } = await openAll(files), cols = Math.min(5, items.length), cw = 300, ch = 330, c = mk(cols * cw, Math.ceil(items.length / cols) * ch), g = c.getContext('2d');
  GlobalFonts.registerFromPath(join(HERE, 'fonts/Poppins-700.ttf'), 'Poppins'); g.fillStyle = '#222'; g.fillRect(0, 0, c.width, c.height);
  items.forEach((it, i) => { const x = i % cols * cw, y = Math.floor(i / cols) * ch, s = Math.min((cw - 8) / it.still.width, (ch - 8) / it.still.height), w = it.still.width * s, h = it.still.height * s; g.drawImage(it.still, x + (cw - w) / 2, y + (ch - h) / 2, w, h); g.fillStyle = '#ffe600'; g.fillRect(x + 4, y + 4, 62, 48); g.fillStyle = '#000'; g.font = '700 34px Poppins'; g.fillText(String(files.indexOf(it.file) + 1), x + 12, y + 40); });
  writeFileSync(join(OUT, 'contact.jpg'), await c.encode('jpeg', 82));
  items.forEach(it => console.log(files.indexOf(it.file) + 1, it.kind, it.kind === 'video' ? it.len.toFixed(1) + 's' : '', basename(it.file)));
  console.log('\nNow look at ' + join(OUT, 'contact.jpg'));
} else if (mode === 'video') await makeVideo(); else await makeSingle();

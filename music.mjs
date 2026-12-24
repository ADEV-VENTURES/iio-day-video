// Composes the tracks in music/. Only needed after changing the tunes or the timing:
//   npm install --no-save node-web-audio-api@2.3.0 && node music.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { OfflineAudioContext } from 'node-web-audio-api';
import { LOOKS, rng, timing, trackOf } from './looks.mjs';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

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
  const wave = ['sawtooth', 'square', 'sawtooth', 'triangle', 'sine', 'square'][st.tune], endBeat = tl.end;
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

function writeWav(path, b) {
  const L = b.getChannelData(0), R = b.getChannelData(1), o = Buffer.alloc(44 + L.length * 4);
  o.write('RIFF', 0); o.writeUInt32LE(36 + L.length * 4, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(2, 22); o.writeUInt32LE(48000, 24); o.writeUInt32LE(192000, 28); o.writeUInt16LE(4, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(L.length * 4, 40);
  for (let i = 0; i < L.length; i++) { o.writeInt16LE(Math.round(clamp(L[i], -1, 1) * 32767), 44 + i * 4); o.writeInt16LE(Math.round(clamp(R[i], -1, 1) * 32767), 46 + i * 4); }
  writeFileSync(path, o);
}


for (const [i, k] of LOOKS.entries()) for (let v = 0; v < 3; v++) {
  const st = { ...trackOf(k, v), seed: 1000 * (i + 1) + 37 * v }, wav = `music/${st.track}.wav`, out = `music/${st.track}.m4a`; if (existsSync(out) || (process.argv[2] && i % 2 != process.argv[2])) continue; // delete a track to compose it again
  writeWav(wav, await music(st, timing(st.bpm)));
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out], { stdio: 'inherit' }); if (r.status) process.exit(1);
  rmSync(wav); console.log(st.track, st.bpm);
}

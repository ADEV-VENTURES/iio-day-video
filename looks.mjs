// The 13 looks, their beat timing and their music tracks.
/* ---------- style: everything visual comes from one random seed ---------- */
// Each look is hand-tuned: colours, fonts, layouts, cuts, lettering, texture and tunes that work together.
// The seed picks a look, then varies it, so two videos rarely match and none falls outside a checked mix.
// c: [background, ink, accent, second, third]
export const LOOKS = [
  { name: 'midnight', c: ['#130F3A', '#FFFFFF', '#F26B58', '#A597FF', '#7BE2FF'], f: ['900 #px Poppins', '400 #px "Archivo Black"'], l: ['full', 'strips', 'orb'], x: ['slash', 'orb', 'zoom', 'rush'], t: ['bars', 'stack'], fx: 'flash', over: 'grid', grade: 'cool', intro: ['slash', 'window'], tune: [0, 2], bpm: [118, 124] },
  { name: 'film', c: ['#14110F', '#F4E9D8', '#D9A441', '#A86B45', '#F4E9D8'], f: ['400 #px "DM Serif Display"', '900 #px "Playfair Display"'], l: ['full', 'frame', 'full'], x: ['fade', 'push', 'snap'], t: ['line'], fx: 'leak', over: 'film', grade: 'warm', intro: ['window', 'type'], tune: [4], bpm: [88, 96] },
  { name: 'neon', c: ['#08060F', '#FFFFFF', '#FF2E88', '#00E5FF', '#B6FF3C'], f: ['900 #px Orbitron', '800 #px Syne'], l: ['full', 'orb', 'frame'], x: ['glitch', 'blur', 'whip'], t: ['echo', 'label'], fx: 'flash', over: 'scan', grade: 'pink', intro: ['rows', 'window'], tune: [2, 5], bpm: [108, 122] },
  { name: 'magazine', c: ['#FFFFFF', '#111111', '#E4002B', '#111111', '#EDEDED'], f: ['400 #px "Abril Fatface"', '900 #px "Playfair Display"'], l: ['frame', 'full', 'card'], x: ['push', 'blinds', 'snap'], t: ['stack', 'label'], fx: null, over: null, grade: null, intro: ['type', 'window'], tune: [0, 3], bpm: [116, 122] },
  { name: 'comic', c: ['#FFE600', '#111111', '#FF3B30', '#1E6BFF', '#FFFFFF'], f: ['400 #px Bangers'], l: ['card', 'strips', 'full'], x: ['slash', 'zoom', 'blur'], t: ['bars'], fx: 'flash', over: 'dots', grade: 'vivid', intro: ['rows', 'slash'], tune: [1, 0], bpm: [122, 128] },
  { name: 'luxe', c: ['#0B0B0C', '#F7F0DF', '#C9A45C', '#8A6B35', '#FFFFFF'], f: ['800 #px Cinzel', '400 #px "DM Serif Display"'], l: ['frame', 'full', 'orb'], x: ['fade', 'orb', 'rush'], t: ['line', 'label'], fx: 'leak', over: 'border', grade: 'warm', intro: ['window'], tune: [4, 2], bpm: [92, 104] },
  { name: 'retro', c: ['#1B1036', '#FFF3DC', '#FF8A00', '#FF3D81', '#25D0C8'], f: ['400 #px Righteous'], l: ['full', 'orb', 'strips'], x: ['blinds', 'orb', 'whip'], t: ['stack', 'echo'], fx: 'leak', over: 'scan', grade: 'warm', intro: ['window', 'rows'], tune: [2], bpm: [104, 114] },
  { name: 'tropical', c: ['#006D5B', '#FFF7E0', '#FF7A59', '#FFC93C', '#7FE0C3'], f: ['400 #px "Lilita One"'], l: ['card', 'full', 'orb'], x: ['orb', 'push', 'rush'], t: ['bars', 'label'], fx: null, over: null, grade: 'vivid', intro: ['type', 'window'], tune: [3], bpm: [106, 116] },
  { name: 'mono', c: ['#F2F2F0', '#0A0A0A', '#0A0A0A', '#8C8C8C', '#FFFFFF'], f: ['900 #px "Inter Tight"', '400 #px Anton'], l: ['full', 'frame', 'strips'], x: ['blinds', 'whip', 'blur'], t: ['stack', 'echo', 'fall'], fx: null, over: 'film', grade: 'grey', intro: ['rows', 'type'], tune: [5], bpm: [124, 128] },
  { name: 'candy', c: ['#FFC6DD', '#4A154B', '#FF5CA8', '#8A6BFF', '#FFFFFF'], f: ['700 #px Fredoka'], l: ['card', 'orb', 'full'], x: ['orb', 'push', 'snap'], t: ['label', 'bars'], fx: 'flash', over: 'dots', grade: 'pink', intro: ['type', 'window'], tune: [3, 0], bpm: [112, 120] },
  { name: 'street', c: ['#D8FF3E', '#101010', '#101010', '#FF5A1F', '#FFFFFF'], f: ['400 #px Anton', '400 #px "Archivo Black"'], l: ['strips', 'full', 'frame'], x: ['slash', 'glitch', 'whip'], t: ['bars', 'stack', 'fall'], fx: 'flash', over: 'film', grade: 'vivid', intro: ['rows', 'slash'], tune: [1], bpm: [92, 100] },
  { name: 'sunset', c: ['#2B0F2E', '#FFE9D6', '#FF6B4A', '#FFB347', '#FF4F87'], f: ['400 #px "Bebas Neue"', '800 #px Syne'], l: ['full', 'full', 'orb'], x: ['fade', 'rush', 'blur'], t: ['stack', 'line', 'fall'], fx: 'leak', over: null, grade: 'warm', intro: ['window', 'type'], tune: [3, 2], bpm: [100, 112] },
  { name: 'blueprint', c: ['#0A3CFF', '#FFFFFF', '#FFFFFF', '#9CC0FF', '#FFD400'], f: ['700 #px "Space Grotesk"'], l: ['frame', 'card', 'full'], x: ['push', 'blinds', 'rush'], t: ['label', 'bars', 'fall'], fx: null, over: 'grid', grade: 'cool', intro: ['type', 'rows'], tune: [5, 0], bpm: [118, 126] },
];

export function rng(a) { // mulberry32
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const trackOf = (k, v) => ({ track: `${k.name}-${v}`, tune: k.tune[v % k.tune.length], bpm: Math.round(k.bpm[0] + v / 2 * (k.bpm[1] - k.bpm[0])) });
export function timing(bpm) { const beat = 60 / bpm, n = Math.round(27 / beat / 4) * 4; return { beat, end: n, intro: 4 * beat, endAt: n * beat, total: (n + 6) * beat }; } // about 27 s, then the end card

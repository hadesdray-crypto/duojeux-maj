// Sons et musique de Duo Jeux : musique de fond, ambiance et bruits d'interface, tout fabriqué avec WebAudio (aucun fichier à télécharger).
// - Musique : 9 morceaux pirate/aventure synthétisés (3 « Calme », 3 « Moins calme », 3 « Excitée »), séquenceur léger (quelques oscillateurs et un peu de
//   bruit filtré). Les morceaux s'enchaînent d'eux-mêmes (fondu enchaîné, jamais le même deux fois de suite) ; « Morceau suivant » : audio.nextSong(). En mode « Auto », la musique suit le contexte : menus calmes, jeu plus excité.
// - Ambiance : mer, vent ou taverne (bruit filtré qui respire lentement).
// - Bruits d'interface : bois, cuivre et pièces d'or : appui sur un bouton, fenêtre qui s'ouvre ou se ferme, changement de page,
//   victoire, défaite, décompte, erreur. Branchés une seule fois ici (écoute des boutons « .btn », des fenêtres « .modal » et de l'écran) :
//   aucun jeu n'a besoin d'être modifié.
// - Volumes séparés (musique, ambiance, effets, voix) et interrupteurs, tous enregistrés (store). Le réglage général « Sons du jeu » coupe tout.
// Tout démarre après le premier geste de l'utilisateur (règle des navigateurs) : audio.unlock() est appelé au premier appui.
import { store } from './util.js';
import { sensors } from './sensors.js';

/* ---------- Réglages (clés du store) ---------- */
export const MUSIC_MODES = [['auto', 'Auto (selon l\'écran)'], ['none', 'Aucune'], ['calme', 'Calme'], ['moyen', 'Moins calme'], ['excite', 'Excitée']];
export const AMBIENCES = [['none', 'Aucune'], ['mer', 'Mer'], ['vent', 'Vent'], ['taverne', 'Taverne']];
const DEF = { music: 'auto', ambience: 'mer', volMusic: .5, volAmb: .4, volFx: .8, volVoice: 1, uiSounds: true, ambOn: true };
export const soundSettings = {
  get(k) { return store.get('snd_' + k, DEF[k]); },
  set(k, v) { store.set('snd_' + k, v); audio.apply(); },
  defaults: DEF,
};
const soundOn = () => store.get('sound', true);

/* ---------- Notes ---------- */
const hz = n => 440 * Math.pow(2, (n - 69) / 12);
const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
/** Lit une mélodie écrite en texte : « d4:2 f a:4 r:2 » = nom, # ou b, octave (qui reste la même tant qu'on ne la change pas), durée en croches (qui reste aussi), r = silence. */
function parse(str) {
  let oct = 4, dur = 1, pos = 0; const out = [];
  for (const tk of str.trim().split(/\s+/)) {
    const m = /^([a-gr])([#b]?)(\d?)(?::(\d+))?$/.exec(tk); if (!m) throw new Error('note ?? ' + tk);
    if (m[3]) oct = +m[3]; if (m[4]) dur = +m[4];
    if (m[1] !== 'r') out.push([pos, 12 * (oct + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), dur]);
    pos += dur;
  }
  return { ev: out, len: pos };
}
const chordOf = s => { const m = /^([a-g])([#b]?)(\d)([mM])$/.exec(s); return { r: 12 * (+m[3] + 1) + PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), min: m[4] === 'm' }; };

// Chaque morceau : name, mood (calme / moyen / excite), bpm (deux croches par temps), bar = croches par mesure (8 = à 4 temps, 6 = valse ou gigue),
// chords = un accord par mesure, mel = la mélodie (texte), lead = instrument, harm = reprise une octave plus haut qui s'ajoute dès le 2e tour,
// comp = accompagnement (accord ou harpe), bass, perc (batterie), bell = cloche de bateau.
// Toutes les mélodies sont inventées ici, sauf deux airs de marins du domaine public très librement réarrangés (« Drunken Sailor » et « Spanish Ladies »).
export const SONGS = [
  { id: 'phare', name: 'Berceuse du phare', mood: 'calme', bpm: 80, bar: 6, lead: 'flute', harm: null, comp: 'harp', bass: 'long', perc: 'calm', vol: 1,
    chords: 'd2m d2m bb1M f2M f2M c2M a1M d2m d2m g1m c2M f2M g1m bb1M a1M d2m',
    mel: 'd5:3 a4 f5 e5:2 d5:1 d5:3 bb4 c5:4 bb4:2 a4:3 c5 g4:3 e4 e5:3 c#5 d5:6 f5:3 a5 g5:3 f5 e5:3 c5 d5:2 e5:2 f5:2 g5:3 f5:2 e5:1 d5:3 f5 e5:3 c#5 d5:6' },
  // Spanish Ladies (air traditionnel, domaine public), très librement réarrangé en valse de mer lente
  { id: 'dames', name: 'Vents du large (Spanish Ladies)', mood: 'calme', bpm: 84, bar: 6, lead: 'fiddle', harm: 'flute', comp: 'harp', bass: 'oom', perc: 'calm', vol: .85,
    chords: 'g2M g2M c3M g2M e2m e2m d3M d3M g2M g2M c3M g2M e2m c3M d3M g2M',
    mel: 'd4:2 g4:2 g4:2 g4:2 b4:2 b4:2 c5:3 b4:2 a4:1 g4:6 e4:2 g4:2 g4:2 g4:2 b4:2 e5:2 d5:3 c5:2 b4:1 a4:6 g4:2 g4:2 b4:2 d5:3 b4:3 c5:3 e5:3 d5:3 b4:3 b4:2 g4:2 e4:2 e4:3 g4:3 a4:3 c5:2 b4:1 g4:6' },
  { id: 'cloche', name: 'Cloche de minuit', mood: 'calme', bpm: 60, bar: 8, lead: 'accord', harm: 'flute', comp: 'harp', bass: 'long', perc: 'calm', bell: true, vol: .8,
    chords: 'e2m c3M g2M d3M e2m c3M a2m b2M e2m c3M g2M d3M e2m a2m b2M e2m',
    mel: 'e4:4 g4:2 b4 c5:4 b4:2 g4 g4:4 b4:2 d5 a4:4 f#4:4 e4:4 g4:2 b4 e5:4 d5:2 c5 c5:4 b4:2 a4 b4:4 d#5:4 e5:4 d5:2 b4 c5:4 d5:2 e5 d5:4 b4:4 a4:2 b4 c5 a4 g4:4 e4:4 a4:2 c5 e5:4 d#5:4 b4:4 e4:8' },
  // Drunken Sailor (chanson de marins traditionnelle, domaine public), très librement réarrangée en ré dorien
  { id: 'ivre', name: 'Le marin ivre (Drunken Sailor)', mood: 'moyen', bpm: 112, bar: 8, lead: 'accord', harm: 'fiddle', comp: 'accord', bass: 'oom', perc: 'march', vol: 1,
    chords: 'd2m d2m c3M c3M d2m d2m c3M d2m f2M f2M c3M c3M d2m c3M d2m d2m',
    mel: 'a4:1 a a a a a a d5 a4 a a a a a d5 f5 g4 g g g g g g c5 g4 g g g g g c5 e5 d5 d d d d d d f5 a5:2 f5 d5 a4 e5:2 g5 e5 c5 d5:4 r:4 f5:2 f5 a5 f5 c5:2 f5 a5:4 e5:2 e5 g5 e5 c5:2 e5 g5:4 d5:2 f5 a5 f5 e5:2 d5 c5 e5 f5:2 e5 d5 c5 d5:8' },
  { id: 'cap', name: 'Cap sur l\'horizon', mood: 'moyen', bpm: 120, bar: 8, lead: 'fiddle', harm: 'flute', comp: 'accord', bass: 'oom', perc: 'march', vol: .95,
    chords: 'g2M g2M c3M c3M d3M d3M g2M g2M e3m e3m c3M g2M a2m d3M g2M g2M',
    mel: 'g4:2 b4:1 d5:1 g5:2 d5:2 b4:2 d5:2 b4:2 g4:2 c5:2 e5:2 g5:2 e5:2 d5:2 c5:2 b4:2 a4:2 a4:2 d5:2 f#5:2 d5:2 a4:2 c5:2 a4:4 b4:2 g4:2 d5:4 g4:8 e5:2 g5:2 b5:2 g5:2 e5:2 d5:2 b4:4 c5:2 e5:2 g5:2 e5:2 d5:2 b4:2 g4:4 a4:2 c5:2 e5:2 c5:2 d5:2 c5:2 a4:2 f#4:2 g4:2 b4:2 d5:2 g5:2 g5:6 r:2' },
  { id: 'taverne', name: 'Taverne du port', mood: 'moyen', bpm: 144, bar: 6, lead: 'flute', harm: 'fiddle', comp: 'accord', bass: 'oom', perc: 'jig', vol: 1,
    chords: 'a2M a2M g2M g2M d3M d3M e3m a2M a2M a2M g2M g2M d3M d3M e3m a2M',
    mel: 'e5:3 e:1 c#5:1 e5:1 a5:3 e5:3 d5:3 g5:1 d5:1 b4:1 g4:3 b4:3 f#5:3 d5:1 a4:1 d5:1 f#5:3 a5:3 g5:3 e5:3 c#5:2 e5:2 a5:2 a5:3 e5:1 c#5:1 e5:1 a5:2 e5:2 c#5:2 g5:3 d5:1 b4:1 d5:1 g5:2 b5:2 d6:2 a5:3 f#5:3 d5:2 f#5:2 a5:2 e5:3 g5:1 e5:1 b4:1 a4:3 c#5:1 e5:2' },
  { id: 'abordage', name: 'Abordage !', mood: 'excite', bpm: 150, bar: 8, lead: 'brass', harm: 'fiddle', comp: 'accord', bass: 'gallop', perc: 'rock', vol: .9,
    chords: 'd2m d2m f2M g2m d2m d2m a2m d2m d2m bb1M f2M c3M g2m a2M d2m d2m',
    mel: 'd5:1 d f a d6:2 c6:1 bb5 a5:2 g5:1 f5 g5:4 f5:1 f g a bb5:2 a5:1 g5 f5:2 e5:1 d5 e5:4 d5:1 d f a d6:2 c6:1 bb5 a5:2 bb5:1 c6 d6:4 c6:1 bb5 a5 g5 f5:2 g5:1 a5 d5:2 d5:1 d5 d5:4 d5:2 f5:2 a5:4 bb4:2 d5:2 f5:2 d5:2 c5:2 f5:2 a5:2 f5:2 e5:2 g5:2 e5:4 g4:2 bb4:2 d5:2 g5:2 a4:2 c#5:2 e5:2 a5:2 f5:2 e5:2 d5:2 a4:2 d5:6 r:2' },
  { id: 'tempete', name: 'Tempête', mood: 'excite', bpm: 168, bar: 8, lead: 'fiddle', harm: 'brass', comp: 'accord', bass: 'gallop', perc: 'rock', vol: .95,
    chords: 'e2m e2m c3M d3M e2m b2M c3M d3M e2m e2m c3M d3M e2m c3M b2M e2m',
    mel: 'e4:1 e g b e5:2 d5:1 b4 c5:1 b4 g4 b4 e5:4 c5:1 c e g g5:2 e5:1 c5 d5:1 d f# a a5:4 e4:1 g b e5 g5:2 f#5:1 e5 b4:1 d#5 f#5 d#5 b4:4 e5:2 g5:2 c5:2 e5:2 f#5:2 a5:2 d5:4 e5:2 g5:2 b5:2 g5:2 e5:1 f#5 g5 f#5 e5:4 g5:2 e5:2 c5:2 g4:2 a4:2 d5:2 f#5:2 a5:2 g5:2 b5:2 g5:2 e5:2 c5:2 e5:2 g5:4 f#5:2 d#5:2 b4:2 d#5:2 e5:8' },
  { id: 'tresor', name: 'Chasse au trésor', mood: 'excite', bpm: 160, bar: 6, lead: 'flute', harm: 'accord', comp: 'accord', bass: 'oom', perc: 'jigx', vol: .95,
    chords: 'a2m a2m g2M g2M f2M f2M e3M a2m a2m g2M f2M e3M a2m f2M e3M a2m',
    mel: 'a4:1 c5 e5 a5:3 g5:1 e5 c5 e5:3 g4:1 b4 d5 g5:3 f#5:1 d5 b4 d5:3 f4:1 a4 c5 f5:3 e5:1 c5 a4 c5:3 e5:1 g#5 e5 b4:3 a4:6 e5:2 e5:1 a5 e5:2 d5:2 d5:1 g5 d5:2 c5:2 c5:1 f5 c5:2 b4:2 g#4:1 b4 e5:2 a5:1 g5 f5 e5 d5 c5 a4:1 c5 f5 a5:3 g#5:2 b5:1 g#5 e5:2 a5:6' },
];

/* ---------- Petits instruments ---------- */
function noiseBuf(c) { if (c._nb) return c._nb; const n = c.sampleRate, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return (c._nb = b); }
function env(c, out, t, a, d, v, sus = 0) { const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d + sus); g.connect(out); return g; }
function osc(c, type, f, t, dur, out, detune = 0) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (detune) o.detune.value = detune; o.connect(out); o.start(t); o.stop(t + dur + .05); return o; }
function noise(c, t, dur, out, type, f, q = 1) { const s = c.createBufferSource(); s.buffer = noiseBuf(c); s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; s.connect(fl); fl.connect(out); s.start(t, Math.random()); s.stop(t + dur + .05); }
/** Vibrato : un petit oscillateur lent qui fait osciller la hauteur (en centièmes de ton). */
function vibrato(c, t, dur, targets, rate, cents, delay) { const l = c.createOscillator(), g = c.createGain(); l.frequency.value = rate; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(cents, t + delay); l.connect(g); targets.forEach(o => g.connect(o.detune)); l.start(t); l.stop(t + dur + .05); }
const INST = {
  // harpe / guitare pincée : sinus + un peu de triangle, décroissance rapide
  pluck(c, out, t, n, d, v) { const g = env(c, out, t, .005, Math.min(d, 1.2), v); osc(c, 'sine', hz(n), t, d, g); const g2 = env(c, out, t, .005, .25, v * .35); osc(c, 'triangle', hz(n) * 2, t, .3, g2); },
  // accordéon : deux dents de scie désaccordées + un carré, filtre passe-bas, souffle du soufflet (attaque douce)
  reed(c, out, t, n, d, v) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800; f.Q.value = .7; const g = env(c, out, t, .03, .12, v, Math.max(0, d - .15)); f.connect(g); osc(c, 'sawtooth', hz(n), t, d, f, -7); osc(c, 'sawtooth', hz(n), t, d, f, 7); osc(c, 'square', hz(n) * 2, t, d, f, 3); },
  // violon : dent de scie, vibrato qui s'installe, attaque d'archet
  fiddle(c, out, t, n, d, v) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2800; f.Q.value = .9; const g = env(c, out, t, .05, .14, v, Math.max(0, d - .2)); f.connect(g); const a = osc(c, 'sawtooth', hz(n), t, d, f, -4), b = osc(c, 'sawtooth', hz(n), t, d, f, 5); vibrato(c, t, d, [a, b], 5.6, 14, .18); noise(c, t, .06, env(c, out, t, .005, .05, v * .12), 'bandpass', 3500, 1); },
  // flûte : sinus pur + souffle, vibrato léger
  flute(c, out, t, n, d, v) { const g = env(c, out, t, .06, .12, v * 1.2, Math.max(0, d - .18)); const a = osc(c, 'sine', hz(n), t, d, g), b = osc(c, 'triangle', hz(n) * 2, t, d, env(c, out, t, .06, .1, v * .18, Math.max(0, d - .16))); vibrato(c, t, d, [a, b], 5, 10, .25); noise(c, t, Math.min(d, .5), env(c, out, t, .04, .2, v * .1), 'bandpass', 3200, .8); },
  // cloche de bateau : partiels inharmoniques qui résonnent longtemps
  bell(c, out, t, n, d, v) { [[1, .7, 1.6], [2.01, .4, 1.1], [2.76, .35, .8], [5.4, .18, .5]].forEach(([r, a, l]) => osc(c, 'sine', hz(n) * r, t, l, env(c, out, t, .002, l, v * a))); },
  // cuivre : carré + dent de scie, attaque franche
  brass(c, out, t, n, d, v) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2600, t + .06); f.frequency.exponentialRampToValueAtTime(900, t + d); const g = env(c, out, t, .02, .1, v, Math.max(0, d - .12)); f.connect(g); osc(c, 'square', hz(n), t, d, f); osc(c, 'sawtooth', hz(n), t, d, f, 5); },
  // basse ronde
  bass(c, out, t, n, d, v) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; const g = env(c, out, t, .01, .15, v, Math.max(0, d - .17)); f.connect(g); osc(c, 'triangle', hz(n), t, d, f); osc(c, 'square', hz(n), t, d, f); },
  // tambour grave
  kick(c, out, t, v) { const g = env(c, out, t, .005, .22, v); const o = osc(c, 'sine', 150, t, .3, g); o.frequency.exponentialRampToValueAtTime(45, t + .18); },
  // tambour clair (caisse / tonneau)
  snr(c, out, t, v) { const g = env(c, out, t, .003, .14, v * .8); noise(c, t, .16, g, 'bandpass', 1800, .8); const g2 = env(c, out, t, .003, .08, v * .5); osc(c, 'triangle', 220, t, .1, g2); },
  // tambourin / cymbale courte
  hat(c, out, t, v) { const g = env(c, out, t, .002, .05, v * .5); noise(c, t, .07, g, 'highpass', 7000); },
  // maracas / shaker
  shk(c, out, t, v) { const g = env(c, out, t, .01, .09, v * .35); noise(c, t, .11, g, 'bandpass', 5000, 1.5); },
};
const LEAD_VOL = { flute: .3, fiddle: .24, accord: .26, brass: .22 };

/** Prépare un morceau (une fois) : toutes les notes rangées par pas de la boucle. */
function compile(s) {
  if (s.__at) return s;
  const ch = s.chords.split(/\s+/).map(chordOf), mel = parse(s.mel), B = s.bar; s.steps = ch.length * B;
  if (mel.len !== s.steps) throw new Error('morceau « ' + s.name + ' » : ' + mel.len + ' pas au lieu de ' + s.steps);
  const at = Array.from({ length: s.steps }, () => []), up = Array.from({ length: s.steps }, () => []), add = (a, i, inst, n, d, v) => a[i].push([inst === 'accord' ? 'reed' : inst, n, d, v]);
  const lv = LEAD_VOL[s.lead] * s.vol, hv = LEAD_VOL[s.harm] * .5 * s.vol;
  for (const [p, n, d] of mel.ev) { add(at, p, s.lead, n, d, lv); if (s.harm) add(up, p, s.harm, n + 12 > 88 ? n : n + 12, d, hv); }
  ch.forEach((c, b) => {
    const o = b * B, r = c.r, tones = [0, c.min ? 3 : 4, 7]; let top = r; while (top < 55) top += 12;
    const bv = s.perc === 'calm' ? .28 : .36;
    if (s.bass === 'long') add(at, o, 'bass', r, B, bv);
    else if (s.bass === 'oom') { add(at, o, 'bass', r, B / 2, bv); add(at, o + B / 2, 'bass', r + 7, B / 2, bv * .85); }
    else for (let i = 0; i < B; i += 1) if (i % 2 === 0) add(at, o + i, 'bass', i % 4 === 0 ? r : r + 12, 1, bv);
    if (s.comp === 'harp') for (let i = 0; i < B; i++) add(at, o + i, 'pluck', top + [0, tones[1], 7, 12, 7, tones[1]][i % 6], 1, .12);
    else if (s.comp === 'accord') (B === 8 ? [2, 6] : [2, 5]).forEach(i => tones.forEach(x => add(at, o + i, 'reed', top + x, 1.5, .07)));
    if (s.bell && b % 2 === 0) add(at, o, 'bell', r + 36, 4, .2);
  });
  s.__at = at; s.__up = up; return s;
}
const PERC = { // [pas, tambour] par mesure, selon le nombre de croches par mesure
  calm: { 6: [[0, 'shk'], [3, 'shk']], 8: [[0, 'shk'], [4, 'shk']] },
  march: { 8: [[0, 'kick'], [2, 'snr'], [4, 'kick'], [6, 'snr'], [1, 'shk'], [3, 'shk'], [5, 'shk'], [7, 'shk']] },
  jig: { 6: [[0, 'kick'], [3, 'kick'], [2, 'shk'], [5, 'snr'], [1, 'shk'], [4, 'shk']] },
  rock: { 8: [[0, 'kick'], [2, 'snr'], [3, 'kick'], [4, 'kick'], [6, 'snr'], [7, 'snr'], [1, 'hat'], [3, 'hat'], [5, 'hat'], [7, 'hat']] },
  jigx: { 6: [[0, 'kick'], [3, 'kick'], [2, 'snr'], [5, 'snr'], [1, 'hat'], [2, 'hat'], [4, 'hat'], [5, 'hat']] },
};

/* ---------- Séquenceur d'un morceau (programmation 0,18 s en avance, boucles et fin annoncée) ---------- */
export class Music {
  /** song : un morceau, ou le nom d'une ambiance (« calme », « moyen », « excite ») : le premier morceau de cette ambiance. */
  constructor(c, out, song, opts = {}) {
    if (typeof song === 'string') song = SONGS.find(s => s.mood === song) || SONGS[0];
    this.c = c; this.song = compile(song); this.style = song.mood; this.name = song.name; this.step = 0; this.timer = null; this.opts = opts;
    this.out = c.createGain(); this.out.gain.value = .8; this.out.connect(out); this.next = c.currentTime + .05;
    const loopSec = this.song.steps * 30 / this.song.bpm; this.loops = Math.max(2, Math.ceil(70 / loopSec)); this.warned = false;
  }
  start(fade = 0) { if (this.timer) return; const g = this.out.gain, t = this.c.currentTime; if (fade) { g.setValueAtTime(.0001, t); g.linearRampToValueAtTime(.8, t + fade); } this.next = Math.max(this.next, t + .05); this.timer = setInterval(() => this.tick(), 60); this.tick(); }
  stop() { clearInterval(this.timer); this.timer = null; try { this.out.disconnect(); } catch {} }
  /** Fondu de sortie puis arrêt. */
  fadeOut(sec) { const g = this.out.gain, t = this.c.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(.0001, t + sec); clearInterval(this.timer); this.timer = null; setTimeout(() => this.stop(), sec * 1000 + 200); }
  tick() {
    const s = this.song, sd = 30 / s.bpm, total = s.steps * this.loops;
    while (this.next < this.c.currentTime + .18) {
      if (this.step >= total) { this.stop(); return; }
      this.playStep(this.step % s.steps, this.next, sd, Math.floor(this.step / s.steps));
      // la dernière mesure : on annonce la fin pour enchaîner (fondu enchaîné) avec le morceau suivant
      if (!this.warned && this.step >= total - s.bar) { this.warned = true; if (this.opts.onEnd) setTimeout(this.opts.onEnd, 0); }
      this.step++; this.next += sd;
    }
  }
  playStep(i, t, sd, loop = 0) {
    const { c, song: s } = this, o = this.out;
    for (const [inst, n, d, v] of s.__at[i]) INST[inst](c, o, t, n, Math.max(.08, d * sd * .95), v);
    if (loop >= 1) for (const [inst, n, d, v] of s.__up[i]) INST[inst](c, o, t, n, Math.max(.08, d * sd * .95), v);
    const pt = PERC[s.perc][s.bar], dv = s.perc === 'calm' ? .18 : .5, k = i % s.bar;
    for (const [p, k2] of pt) if (p === k) INST[k2](c, o, t, dv);
  }
}
export const SONG_LIST = SONGS.map(s => ({ id: s.id, name: s.name, mood: s.mood }));
/** Vérifie et prépare les 9 morceaux : renvoie [nom, mesures, secondes d'une boucle]. */
export const checkSongs = () => SONGS.map(s => { try { const e = compile(s); return [s.name, s.chords.split(/\s+/).length, Math.round(e.steps * 30 / s.bpm)]; } catch (e) { return [s.name, String(e.message)]; } });

/* ---------- Ambiances : bruit filtré qui respire ---------- */
export class Ambience {
  constructor(c, out, kind) { this.c = c; this.out = out; this.kind = kind; this.nodes = []; this.timer = null; this.build(); }
  build() {
    const { c, out } = this, src = c.createBufferSource(); src.buffer = noiseBuf(c); src.loop = true;
    const f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    if (this.kind === 'mer') { f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = .6; g.gain.value = .5; lfo.frequency.value = .09; lg.gain.value = .3; lfo.connect(lg); lg.connect(g.gain); const l2 = c.createOscillator(), l2g = c.createGain(); l2.type = 'sine'; l2.frequency.value = .11; l2g.gain.value = 260; l2.connect(l2g); l2g.connect(f.frequency); l2.start(); this.nodes.push(l2); }
    else if (this.kind === 'vent') { f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.6; g.gain.value = .35; lfo.frequency.value = .07; lg.gain.value = .2; lfo.connect(lg); lg.connect(g.gain); const l2 = c.createOscillator(), l2g = c.createGain(); l2.frequency.value = .05; l2g.gain.value = 420; l2.connect(l2g); l2g.connect(f.frequency); l2.start(); this.nodes.push(l2); }
    else { f.type = 'bandpass'; f.frequency.value = 300; f.Q.value = .8; g.gain.value = .22; lfo.frequency.value = .3; lg.gain.value = .06; lfo.connect(lg); lg.connect(g.gain); this.timer = setInterval(() => this.clink(), 1400); } // taverne : brouhaha grave + tintements de chopes et pièces
    lfo.start(); src.connect(f); f.connect(g); g.connect(out); src.start(0, Math.random()); this.nodes.push(src, lfo);
  }
  clink() { if (Math.random() < .45) return; const { c, out } = this, t = c.currentTime + Math.random() * .6, n = 84 + Math.floor(Math.random() * 12); const g = env(c, out, t, .002, .35, .09); osc(c, 'sine', hz(n), t, .4, g); osc(c, 'sine', hz(n) * 2.76, t, .25, env(c, out, t, .002, .2, .03)); }
  stop() { clearInterval(this.timer); this.nodes.forEach(n => { try { n.stop(); } catch {} }); this.nodes = []; }
}

/* ---------- Bruits d'interface (bois, cuivre, pièces d'or) ---------- */
export const UI_SOUNDS = {
  // appui sur un bouton : petit coup de bois
  tap(c, out, t) { const g = env(c, out, t, .002, .07, .5); noise(c, t, .08, g, 'lowpass', 900); const o = osc(c, 'sine', 210, t, .09, env(c, out, t, .002, .08, .4)); o.frequency.exponentialRampToValueAtTime(120, t + .07); },
  // fenêtre qui s'ouvre : deux pièces d'or qui tintent en montant
  open(c, out, t) { [[88, 0], [95, .07]].forEach(([n, d]) => { osc(c, 'sine', hz(n), t + d, .4, env(c, out, t + d, .002, .32, .25)); osc(c, 'sine', hz(n) * 2.5, t + d, .2, env(c, out, t + d, .002, .12, .06)); }); },
  // fenêtre qui se ferme : la pièce retombe
  close(c, out, t) { [[95, 0], [86, .06]].forEach(([n, d]) => osc(c, 'sine', hz(n), t + d, .3, env(c, out, t + d, .002, .22, .2))); UI_SOUNDS.tap(c, out, t + .1); },
  // changement de page : page qui tourne (souffle court) + petit bois
  page(c, out, t) { const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.5; f.frequency.setValueAtTime(600, t); f.frequency.exponentialRampToValueAtTime(2600, t + .16); const g = env(c, out, t, .02, .14, .25); f.connect(g); const s = c.createBufferSource(); s.buffer = noiseBuf(c); s.loop = true; s.connect(f); s.start(t, Math.random()); s.stop(t + .25); UI_SOUNDS.tap(c, out, t + .12); },
  // victoire : fanfare de cuivres (ré mineur → ré majeur) et pluie de pièces
  win(c, out, t) { [[62, 0, .16], [65, .16, .16], [69, .32, .16], [74, .48, .55]].forEach(([n, d, l]) => INST.brass(c, out, t + d, n, l, .3)); INST.brass(c, out, t + .48, 66, .55, .18); INST.kick(c, out, t, .6); INST.kick(c, out, t + .48, .7); for (let i = 0; i < 6; i++) { const tt = t + .6 + i * .07; osc(c, 'sine', hz(91 + (i * 5) % 7), tt, .3, env(c, out, tt, .002, .25, .1)); } },
  // défaite : cuivres qui descendent, tambour sourd
  lose(c, out, t) { [[62, 0, .25], [60, .25, .25], [58, .5, .25], [55, .75, .8]].forEach(([n, d, l]) => INST.brass(c, out, t + d, n, l, .26)); INST.kick(c, out, t + .75, .8); const g = env(c, out, t + .8, .01, .6, .25); noise(c, t + .8, .7, g, 'lowpass', 300); },
  // décompte : coup de bois (tic) ; « go » plus haut et plus long
  count(c, out, t) { const g = env(c, out, t, .002, .06, .5); osc(c, 'square', 820, t, .07, g); noise(c, t, .05, env(c, out, t, .002, .04, .3), 'lowpass', 1500); },
  go(c, out, t) { INST.brass(c, out, t, 74, .45, .3); osc(c, 'sine', hz(98), t, .4, env(c, out, t, .002, .35, .15)); },
  // erreur : deux coups sourds sur le bois
  error(c, out, t) { [0, .11].forEach(d => { const o = osc(c, 'sine', 150, t + d, .12, env(c, out, t + d, .002, .1, .5)); o.frequency.exponentialRampToValueAtTime(70, t + d + .1); noise(c, t + d, .08, env(c, out, t + d, .002, .07, .3), 'lowpass', 500); }); },
};

/* ---------- Chef d'orchestre ---------- */
class Audio {
  constructor() { this.c = null; this.music = null; this.mood = null; this.songName = ''; this.lastId = null; this.songLog = []; this.amb = null; this.ctxName = 'menu'; this.unlocked = false; this.played = []; this.lastTap = 0; }
  /** Crée (ou réveille) le contexte audio. À appeler après un geste de l'utilisateur. */
  ctx() {
    if (this.c) { if (this.c.state === 'suspended') this.c.resume().catch(() => {}); return this.c; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
    // on partage le contexte des capteurs (bips des jeux) pour n'en avoir qu'un seul
    const c = sensors.audio || (sensors.audio = new A({ latencyHint: 'interactive' })); this.c = c;
    this.gMusic = c.createGain(); this.gAmb = c.createGain(); this.gFx = c.createGain();
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 6; comp.attack.value = .005; comp.release.value = .2;
    this.gMusic.connect(comp); this.gAmb.connect(comp); this.gFx.connect(comp); comp.connect(c.destination);
    if (c.state === 'suspended') c.resume().catch(() => {});
    return c;
  }
  unlock() { if (this.unlocked) return; this.unlocked = true; if (!this.ctx()) return; this.apply(); }
  /** Applique les réglages : volumes, musique selon le mode et le contexte, ambiance. */
  apply() {
    const c = this.c; if (!c) return;
    const on = soundOn() && !sensors.hush, S = soundSettings;
    this.gMusic.gain.value = on ? +S.get('volMusic') : 0; this.gAmb.gain.value = on ? +S.get('volAmb') : 0; this.gFx.gain.value = on ? +S.get('volFx') : 0;
    let style = S.get('music'); if (style === 'auto') style = this.ctxName === 'game' ? 'excite' : this.ctxName === 'lobby' ? 'moyen' : 'calme';
    if (!on || style === 'none') { if (this.music) { this.music.stop(); this.music = null; } this.mood = null; this.songName = ''; }
    else if (!this.music || this.mood !== style) this.playMood(style);
    const amb = S.get('ambOn') ? S.get('ambience') : 'none';
    if (!on || amb === 'none') { if (this.amb) { this.amb.stop(); this.amb = null; } }
    else if (!this.amb || this.amb.kind !== amb) { if (this.amb) this.amb.stop(); this.amb = new Ambience(c, this.gAmb, amb); }
  }
  /** Choisit un morceau de l'ambiance, au hasard, jamais le même que le précédent. */
  pick(mood) { const l = SONGS.filter(x => x.mood === mood), ok = l.filter(x => x.id !== this.lastId); const a = ok.length ? ok : l; return a[Math.floor(Math.random() * a.length)]; }
  /** Lance un morceau de l'ambiance (fondu enchaîné avec celui qui joue). */
  playMood(mood, song) {
    const c = this.c; if (!c) return; const sg = song || this.pick(mood), old = this.music, fade = old ? 3 : .5;
    this.mood = mood; this.lastId = sg.id; this.songName = sg.name; this.songLog.push(sg.name); if (this.songLog.length > 50) this.songLog.shift();
    if (old) old.fadeOut(fade);
    const m = new Music(c, this.gMusic, sg, { onEnd: () => { if (this.music === m && this.mood) this.nextSong(); } }); m.style = mood; this.music = m; m.start(fade);
    try { console.info('[musique] ' + mood + ' : ' + sg.name); } catch {}
  }
  /** Passe tout de suite au morceau suivant (même ambiance). */
  nextSong() { if (!this.c || !this.mood) return false; this.playMood(this.mood); return true; }
  /** Nom du morceau qui joue ('' si aucune musique). */
  currentSong() { return this.music ? this.songName : ''; }
  /** Contexte : 'menu', 'lobby' ou 'game' (en mode Auto, la musique change). */
  setContext(n) { if (this.ctxName === n) return; this.ctxName = n; if (this.c) this.apply(); }
  /** Joue un bruit d'interface : tap, open, close, page, win, lose, count, go, error. */
  ui(name) {
    this.played.push(name); if (this.played.length > 50) this.played.shift();
    if (!soundOn() || !soundSettings.get('uiSounds') || !UI_SOUNDS[name]) return;
    const c = this.ctx(); if (!c || c.state !== 'running') return;
    try { UI_SOUNDS[name](c, this.gFx, c.currentTime + .003); } catch {}
  }
  /** Écoute l'appli une seule fois : boutons, fenêtres, changements d'écran, jeu en cours. */
  wire() {
    if (this.wired) return; this.wired = true;
    // Micro ouvert (jeux à la voix, réglage compris) : tout se tait, puis revient quand le micro se ferme.
    window.addEventListener('duo-ecoute', () => { if (this.c) this.apply(); });
    // Toucher dans un jeu : une micro-vibration (8 ms) confirme tout de suite chaque appui sur une commande ou sur la scène,
    // sauf si le jeu est déjà en train de faire vibrer le téléphone (on ne coupe jamais un « BOUM »).
    const ov = sensors.vibrate.bind(sensors); let vibUntil = 0;
    sensors.vibrate = (ms = 80) => { vibUntil = Date.now() + (Array.isArray(ms) ? ms.reduce((a, b) => a + b, 0) : +ms || 0); ov(ms); };
    const haptic = e => {
      const t = e.target; if (!t || !t.closest || !t.closest('.game') || t.closest('.modal, .bigmsg')) return;
      const b = t.closest('button'); if (b ? b.disabled : t.tagName !== 'CANVAS') return;
      if (Date.now() > vibUntil) { vibUntil = Date.now() + 40; ov(8); }
    };
    document.addEventListener('pointerdown', e => {
      this.unlock(); try { haptic(e); } catch {}
      const b = e.target && e.target.closest && e.target.closest('.btn, button'); if (!b || b.disabled) return;
      if (b.closest('.game') && !b.closest('.modal, .bigmsg')) return; // les commandes des jeux ont déjà leurs propres bruits
      const now = performance.now(); if (now - this.lastTap < 70) return; this.lastTap = now; // un seul « toc » par appui (pointerdown + relais)
      this.ui('tap');
    }, { capture: true, passive: true });
    document.addEventListener('keydown', () => this.unlock(), { capture: true, passive: true });
    const app = document.getElementById('app');
    let modals = 0, screen = null;
    const look = () => {
      const n = document.querySelectorAll('.modal').length;
      if (n > modals) this.ui('open'); else if (n < modals) this.ui('close'); modals = n;
      const sc = app && app.firstElementChild; if (sc && sc !== screen) { if (screen) this.ui('page'); screen = sc; }
      this.setContext(document.querySelector('.game') ? 'game' : document.querySelector('.glist') ? 'lobby' : 'menu');
    };
    try { new MutationObserver(look).observe(document.body, { childList: true, subtree: true }); } catch {}
    // Bips des jeux (sensors.sfx/beep/whoosh) : ils suivent le volume « Effets » ; victoire et défaite deviennent des fanfares.
    const ob = sensors.beep.bind(sensors), ow = sensors.whoosh.bind(sensors), osx = sensors.sfx.bind(sensors);
    const fx = () => +soundSettings.get('volFx');
    sensors.beep = (f, ms, type, vol = .15) => ob(f, ms, type, vol * fx());
    sensors.whoosh = (ms, f0, f1, vol = .22) => ow(ms, f0, f1, vol * fx());
    sensors.sfx = name => { if ((name === 'win' || name === 'lose') && soundSettings.get('uiSounds') && soundOn()) { this.ui(name); return; } osx(name); };
    document.addEventListener('visibilitychange', () => { if (!this.c) return; if (document.hidden) this.c.suspend().catch(() => {}); else this.c.resume().catch(() => {}); });
  }
}
export const audio = new Audio();
if (typeof window !== 'undefined') window.__audio = audio;

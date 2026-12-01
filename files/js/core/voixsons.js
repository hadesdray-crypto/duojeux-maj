// Détecteur de sons à la voix (sans internet, tout est calculé sur le téléphone) : « Ohhh » tenu, « Pop » bref, « Pouf » (explosion + souffle « fff »).
// Utilisé par « Cours, Bâton ! » (games/zombies.js) ; fichier commun (core/) pour que l'invité le reçoive aussi.
// Principe : toutes les ~10 ms on lit un petit morceau du micro et on calcule deux mesures :
//   - le volume (moyenne quadratique du signal) ;
//   - la « hauteur moyenne du spectre » en hertz (fréquence quadratique moyenne, tirée de l'énergie de la dérivée du signal) :
//     une voyelle « oh » est grave (quelques centaines de hertz), le souffle « fff » est aigu (plusieurs milliers de hertz).
// Un son commence quand le volume dépasse le seuil « fort et proche » (relatif à TA voix, mesurée au réglage) et finit après un court silence.
//   - Souffle aigu qui dure (après l'explosion du début)  -> « pouf » (dès qu'on l'entend) ;
//   - son grave qui dure plus longtemps qu'un « pop »   -> « oh-debut », puis « oh-fin » quand il s'arrête ;
//   - son court qui s'arrête                              -> « pop ».
// Tests : window.__voixTest('pop'|'pouf'|'oh-debut'|'oh-fin') fabrique un vrai signal et le fait passer par le même chemin que le micro.
import { store, h, clamp } from './util.js';
import { winOverlay } from './win.js';

/** Réglage par défaut (avant le réglage de la voix). Volumes = moyenne quadratique du signal (0..1), hauteurs en hertz, durées en ms. */
export const DEF = { floor: .003, oh: .1, pop: .3, pouf: .3, ohHz: 600, fHz: 5000, popMs: 170, fOn: 170, ok: false };
const KEY = 'voixsons';
export const loadProfile = () => ({ ...DEF, ...(store.get(KEY, null) || {}) });
export const saveProfile = p => store.set(KEY, p);

/** Mesures d'un morceau de signal : volume et hauteur moyenne du spectre (Hz). */
export function frameFeat(buf, sr) {
  let e = 0, d = 0, p = buf[0] || 0; const n = buf.length;
  for (let i = 0; i < n; i++) { const x = buf[i]; e += x * x; const q = x - p; d += q * q; p = x; }
  const rms = Math.sqrt(e / n), ratio = e > 1e-12 ? d / e : 0;
  return { rms, hz: sr / Math.PI * Math.asin(Math.min(1, Math.sqrt(ratio) / 2)) };
}
const wmean = (fr, sel) => { let a = 0, b = 0; for (const f of fr) if (sel(f)) { const w = f[1] * f[1]; a += w * f[2]; b += w; } return b ? a / b : 0; };
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/** Le détecteur : on lui donne des morceaux de signal (feed) ou directement des mesures (step), il appelle on(type). */
export class Detecteur {
  constructor(prof, on) { this.setProfile(prof || DEF); this.on = on || (() => {}); this.seg = null; this.lvl = 0; this.lastT = -1e9; this.raw = null; }
  setProfile(p) { this.P = { ...DEF, ...p }; this.floor = this.P.floor; }
  /** Seuil « fort et proche » : 40 % du plus faible de tes sons, jamais sous 6 fois le bruit de fond. */
  get thrOn() { const P = this.P; return Math.max(this.floor * 6, .4 * Math.min(P.oh, P.pop * .5, P.pouf * .5), .006); }
  /** Frontière grave / aigu (Hz) entre ta voyelle et ton souffle. */
  get split() { const P = this.P; return clamp(Math.sqrt(P.ohHz * P.fHz), 900, 4500); }
  /** Au-delà de cette durée, un son grave qui continue est un « Ohhh » (plus long que tes « pop », avant le « fff » de tes « pouf »). */
  get ohMs() { const P = this.P; return clamp(Math.max(P.popMs, P.fOn) + 70, 200, 420); }
  feed(buf, sr, tms) { const f = frameFeat(buf, sr); this.step(f.rms, f.hz, tms); }
  step(rms, hz, t) {
    if (t <= this.lastT) t = this.lastT + .01; this.lastT = t; this.lvl = rms;
    const on = this.raw ? this.raw.thr : this.thrOn; let S = this.seg;
    if (!S) {
      if (rms < on * .5) this.floor += (Math.min(rms, this.floor * 3) - this.floor) * .02;
      if (rms > on) this.seg = S = { t0: t, last: t, fr: [], peak: 0, kind: null, fT: 0, fOn: 0, pt: t };
      else return;
    }
    const dt = Math.min(30, t - S.pt); S.pt = t; S.fr.push([t, rms, hz]); if (rms > S.peak) S.peak = rms;
    const high = hz > this.split, off = on * (high ? .15 : .35), e = t - S.t0;
    if (rms > off) S.last = t;
    if (high && rms > off && e > 40) { S.fT += dt; if (!S.fOn && S.fT > 30) S.fOn = e; }
    if (!this.raw && !S.kind) {
      if (S.fT >= 50) { S.kind = 'pouf'; this.on('pouf'); }
      else if (e >= this.ohMs && t - S.last < 30) {
        const rec = S.fr.filter(f => t - f[0] < 80), lowLvl = rec.reduce((a, f) => a + f[1], 0) / Math.max(1, rec.length);
        if (lowLvl > on * .5) { S.kind = 'oh'; this.on('oh-debut'); } else S.kind = 'wait';
      }
    }
    if (t - S.last > 55) this.end(S);
  }
  end(S) {
    this.seg = null; const dur = S.last - S.t0;
    if (this.raw) { this.raw.cb({ dur, peak: S.peak, lvl: median(S.fr.filter(f => f[0] <= S.last).map(f => f[1])), hz: wmean(S.fr, f => f[0] - S.t0 > 40), fHz: S.fT >= 40 ? wmean(S.fr, f => f[0] - S.t0 > 40 && f[2] > this.split) : 0, fOn: S.fOn, fT: S.fT }); return; }
    if (S.kind === 'oh') this.on('oh-fin');
    else if (!S.kind) this.on(S.fT >= 30 ? 'pouf' : 'pop');
    else if (S.kind === 'wait' && dur < this.ohMs + 120) this.on('pop');
  }
  /** Coupe un son en cours (pause, fin) : un « Ohhh » en cours est terminé proprement. */
  reset() { const S = this.seg; this.seg = null; if (S && S.kind === 'oh' && !this.raw) this.on('oh-fin'); }
}

/* ---------- Signaux fabriqués (tests et démonstration) : tableaux d'échantillons ---------- */
let seed = 12345; const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x3fffffff - 1; };
/** Voyelle tenue (f0 Hz, formants f1/f2) de ms millisecondes, volume amp (moyenne quadratique visée). */
export function synthVowel(ms, amp = .12, sr = 48000, f0 = 140, f1 = 450, f2 = 800) {
  const n = Math.round(ms * sr / 1000), out = new Float32Array(n), H = [];
  for (let k = 1; k * f0 < 4000; k++) { const f = k * f0, a = Math.exp(-(((f - f1) / 140) ** 2)) + .7 * Math.exp(-(((f - f2) / 160) ** 2)) + .05 / k; H.push([f, a]); }
  const norm = Math.sqrt(H.reduce((s, x) => s + x[1] * x[1] / 2, 0));
  for (let i = 0; i < n; i++) { let v = 0; for (const [f, a] of H) v += a * Math.sin(2 * Math.PI * f * i / sr); const env = Math.min(1, i / (sr * .02), (n - i) / (sr * .02)); out[i] = v / norm * amp * env; }
  return out;
}
/** Explosion brève (« p ») : bruit qui retombe en quelques millisecondes. */
export function synthBurst(ms = 18, amp = .45, sr = 48000) { const n = Math.round(ms * sr / 1000), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = noise() * amp * Math.exp(-i / (sr * .005)); return o; }
/** Souffle « fff » : bruit aigu (dérivée d'un bruit blanc). */
export function synthF(ms = 320, amp = .08, sr = 48000) { const n = Math.round(ms * sr / 1000), o = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const x = noise(); o[i] = (x - p) * .7 * amp * Math.min(1, i / (sr * .02), (n - i) / (sr * .05)); p = x; } return o; }
export const silence = (ms, sr = 48000) => new Float32Array(Math.round(ms * sr / 1000));
export const concat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0), o = new Float32Array(n); let k = 0; for (const x of a) { o.set(x, k); k += x.length; } return o; };
export const synth = {
  pop: (sr = 48000, k = 1) => concat(synthBurst(15, .45 * k, sr), synthVowel(110, .14 * k, sr, 150, 500, 850), synthBurst(12, .3 * k, sr), silence(100, sr)),
  pouf: (sr = 48000, k = 1) => concat(synthBurst(15, .45 * k, sr), synthVowel(100, .13 * k, sr, 150, 320, 760), synthF(330, .09 * k, sr), silence(100, sr)),
  oh: (ms = 900, sr = 48000, k = 1) => concat(synthVowel(ms, .12 * k, sr), silence(100, sr)),
};
/** Fait passer un signal par le détecteur, par morceaux de 10 ms, à partir du temps t0 (ms). Renvoie le temps de fin. */
export function feedSignal(det, sig, sr = 48000, t0 = 0) { const step = Math.round(sr / 100); let t = t0; for (let i = 0; i + step <= sig.length; i += step) { t += step * 1000 / sr; det.feed(sig.subarray(i, i + step), sr, t); } return t; }

/* ---------- Écoute : micro + détecteur (une seule à la fois) ---------- */
let current = null;
export class Ecoute {
  constructor(sensors) { this.s = sensors; this.fns = new Set(); this.det = new Detecteur(loadProfile(), ev => this.fns.forEach(f => { try { f(ev); } catch (e) { console.error(e); } })); this.mic = false; current = this; }
  on(fn) { this.fns.add(fn); return () => this.fns.delete(fn); }
  async start() {
    if (this.started) return this.mic; this.started = true;
    this.mic = await this.s.startMic().catch(() => false);
    if (this.mic && current === this) this.iv = setInterval(() => { const f = this.s.micFrame(); if (f) this.det.feed(f.buf, f.sr, performance.now()); }, 10);
    return this.mic;
  }
  stop() { clearInterval(this.iv); clearInterval(this.ohIv); this.iv = 0; this.det.reset(); if (this.mic) this.s.stopMic(); this.mic = false; this.started = false; if (current === this) current = null; }
  get level() { return this.det.lvl; }
  /** Sons simulés (tests) : vrai signal fabriqué, passé au détecteur comme le micro. */
  inject(kind) {
    const d = this.det, now = () => Math.max(performance.now(), d.lastT + .01);
    if (kind === 'pop' || kind === 'pouf') { feedSignal(d, synth[kind](), 48000, now()); return; }
    if (kind === 'oh-debut') { clearInterval(this.ohIv); const v = this.ohSig || (this.ohSig = synthVowel(1000, .12)); let k = 0; this.ohIv = setInterval(() => { const i = 1440 + (k++ * 480) % 44160; d.feed(v.subarray(i, i + 480), 48000, now()); }, 10); return; }
    if (kind === 'oh-fin') { clearInterval(this.ohIv); this.ohIv = 0; feedSignal(d, silence(120), 48000, now()); }
  }
}
window.__voixTest = kind => { if (current) current.inject(kind); return !!current; };

/* ---------- Réglage de la voix : silence, « Ohhh », 3 « Pop », 2 « Pouf ». Seuils calculés sur TA voix. ---------- */
const STEPS = [
  { id: 'calme', title: 'Silence', txt: 'Ne dis rien pendant une seconde : je mesure le bruit de la pièce.' },
  { id: 'oh', title: 'Fais « Ohhh »', txt: 'Fais un « Ohhh » grave et long (deux secondes), le téléphone à une main de ta bouche.', n: 1 },
  { id: 'pop', title: 'Fais « Pop » trois fois', txt: 'Un « Pop » court et sec, comme un bouchon qui saute. Attends un peu entre chaque.', n: 3 },
  { id: 'pouf', title: 'Fais « Pouf » deux fois', txt: 'Un « Pouf » : l\'explosion puis un long souffle « fff » à la fin.', n: 2 },
];
/** Calcule le réglage à partir des sons enregistrés (exporté pour les tests). */
export function profileFrom(floor, got) {
  const P = { ...DEF, floor: Math.max(.0005, floor || DEF.floor), ok: true }, w = [];
  const oh = got.oh || [], pop = got.pop || [], pf = got.pouf || [];
  if (oh.length) { P.oh = median(oh.map(s => s.lvl)); P.ohHz = median(oh.map(s => s.hz)) || DEF.ohHz; }
  if (pop.length) { P.pop = median(pop.map(s => s.peak)); P.popMs = clamp(median(pop.map(s => s.dur)), 60, 320); }
  if (pf.length) { P.pouf = median(pf.map(s => s.peak)); const fh = pf.map(s => s.fHz).filter(Boolean); if (fh.length) P.fHz = median(fh); P.fOn = clamp(median(pf.map(s => s.fOn || 160)), 60, 330); }
  if (pf.length && !pf.some(s => s.fHz)) w.push('Ton « Pouf » n\'a pas assez de souffle à la fin : termine par un long « fff ».');
  if (P.fHz < P.ohHz * 2) { P.fHz = P.ohHz * 4; w.push('Ton souffle « fff » ressemble trop à ta voix : souffle plus fort à la fin du « Pouf ».'); }
  if (P.oh < P.floor * 8) w.push('Ton « Ohhh » est presque aussi faible que le bruit de la pièce : rapproche le téléphone.');
  return { P, warn: w };
}
/** Fenêtre de réglage (dans `host`). done(profil|null) à la fin ; ec = l'écoute en cours (micro démarré ou sons simulés). */
export function reglageVoix(host, ec, done) {
  const d = ec.det, old = d.P; let i = 0, floorAcc = [], got = { oh: [], pop: [], pouf: [] }, closed = false, iv = 0, stepT = 0;
  const ov = winOverlay('Réglage de ta voix', '', [
    { label: 'Passer cette étape', cls: 'sec', attrs: { 'data-act': 'passer' }, onclick: () => next() },
    { label: 'Annuler', cls: 'sec', attrs: { 'data-act': 'annuler' }, onclick: () => close(null) },
  ], { over: 'voixreg' });
  const title = h('h3', { style: 'margin:4px 0;text-align:center' }), txt = h('p', { style: 'margin:4px 0;text-align:center' }), cnt = h('p', { class: 'mut', style: 'text-align:center;margin:2px 0;min-height:1.3em' });
  const bar = h('div', { class: 'meter', style: 'height:22px;margin:8px 4px;position:relative' }, h('i'));
  const dots = h('div', { style: 'display:flex;justify-content:center;gap:8px;margin:4px 0' });
  ov.winBody.replaceChildren(title, txt, bar, dots, cnt); host.append(ov);
  d.raw = { thr: .006, cb: s => onSeg(s) };
  const paint = () => {
    const S = STEPS[i]; title.textContent = (i + 1) + ' / ' + STEPS.length + ' : ' + S.title; txt.textContent = S.txt;
    const n = S.n || 0, have = n ? got[S.id].length : 0; dots.replaceChildren(...Array.from({ length: n }, (_, k) => h('span', { style: 'width:18px;height:18px;border-radius:50%;border:2px solid currentColor;' + (k < have ? 'background:currentColor' : '') })));
  };
  const onSeg = s => {
    const S = STEPS[i]; if (!S || !S.n) return; cnt.textContent = '';
    if (S.id === 'oh' && s.dur < 400) { cnt.textContent = 'Plus long : tiens le « Ohhh » deux secondes.'; return; }
    if (S.id === 'pop' && s.dur > 330) { cnt.textContent = 'Trop long : un « Pop » tout court.'; return; }
    if (S.id === 'pouf' && s.dur < 120) { cnt.textContent = 'Fais durer le souffle « fff » à la fin.'; return; }
    got[S.id].push(s); cnt.textContent = 'Entendu !'; paint(); if (got[S.id].length >= S.n) setTimeout(next, 350);
  };
  const next = () => {
    if (closed) return; i++; stepT = performance.now(); cnt.textContent = '';
    if (i === 1) { const fl = median(floorAcc); d.raw.thr = Math.max(fl * 5, .006); d.floor = fl || d.floor; }
    if (i >= STEPS.length) return finish(); paint();
  };
  const finish = () => {
    const { P, warn } = profileFrom(median(floorAcc) || d.floor, got); clearInterval(iv); d.raw = null; d.setProfile(P); saveProfile(P);
    ov.querySelector('[data-act=passer]').remove(); ov.querySelector('[data-act=annuler]').remove();
    title.textContent = 'Réglage fini'; txt.textContent = (warn.length ? warn.join(' ') + ' ' : '') + 'Essaie : fais « Ohhh », « Pop » ou « Pouf », je te dis ce que j\'entends.';
    dots.replaceChildren(); cnt.textContent = '';
    const off = ec.on(ev => { cnt.textContent = 'J\'entends : ' + ({ 'oh-debut': '« Ohhh »… (baissé)', 'oh-fin': 'fin du « Ohhh »', pop: '« Pop » (petit saut)', pouf: '« Pouf » (gros saut)' }[ev] || ev); });
    ov.append(h('button', { class: 'btn sec', 'data-act': 'refaire', onclick: () => { off(); closed = true; ov.remove(); clearInterval(iv); reglageVoix(host, ec, done); } }, 'Recommencer'),
      h('button', { class: 'btn', 'data-act': 'fini', onclick: () => { off(); close(P); } }, 'C\'est bon'));
    iv = setInterval(meter, 50);
  };
  const close = P => { if (closed) return; closed = true; clearInterval(iv); d.raw = null; if (!P) d.setProfile(old); ov.remove(); done && done(P); };
  const meter = () => {
    const thr = d.raw ? d.raw.thr : d.thrOn, v = clamp(d.lvl / (thr * 4), 0, 1); bar.firstChild.style.width = Math.round(v * 100) + '%';
    if (STEPS[i] && STEPS[i].id === 'calme' && i === 0) { floorAcc.push(d.lvl); if (performance.now() - stepT > 1100) next(); }
    else if (d.raw && performance.now() - stepT > 9000 && !cnt.textContent) cnt.textContent = ec.mic ? 'Je n\'entends rien : rapproche le téléphone de ta bouche.' : 'Micro indisponible : « Passer cette étape ».';
  };
  stepT = performance.now(); paint(); iv = setInterval(meter, 50);
  return { el: ov, close: () => close(null) };
}

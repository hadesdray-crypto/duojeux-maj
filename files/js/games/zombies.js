// « Cours, Bâton ! » : course de zombies pirates sur le quai d'un port au crépuscule, tout est vu de PROFIL.
// Les deux zombies courent à la même vitesse sur le même parcours (même graine) ; on les pilote à la voix :
//   « Ohhh » tenu = il se baisse (et se relève quand le son s'arrête), « Pop » = petit saut précis, « Pouf » = gros saut haut mais mal contrôlé.
// Barrière touchée : il trébuche (ralentissement court). Poutre, enseigne ou cordage touché : il se cogne, sa tête se décroche,
// il la rattrape derrière son dos et la revisse (le PIRE ralentissement). Le premier à l'arrivée gagne.
// Écran : en bas MON couloir en grand (zoom aux doigts), en haut celui de l'autre en miroir (il court de droite à gauche).
// Réseau : chaque téléphone calcule SON coureur et envoie son état (« zs ») ; l'arrivée se décide sur les temps (« zfin » / « zperdu »).
// Attention : jamais de champ nommé « t » dans les messages. Détecteur de sons : core/voixsons.js.
import { Duo, rng } from '../core/kit.js';
import { countdown } from './base.js';
import { GAME_HOW } from '../core/models.js';
import { h, store, clamp, toast } from '../core/util.js';
import { css, winBadge } from '../core/winfx.js';
import { lerp } from '../core/level.js';
import { registerBrain } from '../core/remi.js';
import { Ecoute, reglageVoix, loadProfile } from '../core/voixsons.js';

/* ============================== Règles physiques (communes aux deux téléphones et à Rémi) ============================== */
export const V = 230, G = 1500, JUMP_V = 534, BIG_V = 755, HB = 86, TOP = 98, DUCK_TOP = 74, HALF = 12, BAR_Y = 34;
export const TRIP_T = .8, BONK_T = 2.8, LEN = 14800, STEP = 1 / 120;
/** Obstacles : demi-largeur de contact (unités du monde) ; les hauts se passent baissé, la barrière se saute. */
export const OB = { barriere: { hw: 22, high: false }, poutre: { hw: 52, high: true }, enseigne: { hw: 37, high: true }, cordage: { hw: 55, high: true } };
const HIGH = ['poutre', 'enseigne', 'cordage'];
/** Parcours (même graine = même parcours des deux côtés). */
export function makeCourse(seed, len = LEN) {
  const R = rng(seed), ob = []; let x = 700;
  while (x < len - 450) {
    if (R() < .5) { ob.push({ x, k: 'barriere' }); if (R() < .2 && x + 210 < len - 450) { x += 210; ob.push({ x, k: 'barriere' }); } }
    else ob.push({ x, k: HIGH[(R() * 3) | 0] });
    x += 380 + R() * 380;
  }
  ob.forEach((o, i) => { o.i = i; }); return { len, ob };
}
/** Un coureur : x (distance), y (hauteur des pieds), modes run / trip (trébuche) / bonk (tête cognée), air 0 / 1 petit saut / 2 gros saut. */
export class Coureur {
  constructor(seed) { this.R = rng(seed); this.x = 0; this.y = 0; this.vy = 0; this.air = 0; this.duck = false; this.hold = false; this.m = 'run'; this.mt = 0; this.k = 1; this.q = 0; this.ph = 0; this.jt = 0; this.hits = []; this.nTrip = 0; this.nBonk = 0; this.since = 9; this.acc = 0; this.fin = false; }
  jump(kind) {
    if (this.fin || this.m === 'bonk') return false;
    if (this.air) { if (kind === 'saut' && this.air === 1) this.q = Math.min(2, this.q + 1); return false; }
    this.duck = false; this.jt = 0;
    if (kind === 'gros') { this.vy = BIG_V; this.air = 2; this.k = .8 + this.R() * .6; } else { this.vy = JUMP_V; this.air = 1; this.k = 1; }
    return true;
  }
  get top() { return this.y + (this.duck ? DUCK_TOP : TOP); }
  speed() {
    if (this.m === 'bonk' || this.fin) return 0; let v = V * (this.duck ? .85 : 1) * (this.air === 2 ? this.k : 1);
    if (this.m === 'trip') v *= .35; else if (this.since < .3) v *= .4 + 2 * this.since;
    return v;
  }
  hit(o, mode) { this.hits.push(o.i); this.m = mode; this.mt = 0; if (mode === 'trip') this.nTrip++; else { this.nBonk++; this.duck = false; } return mode; }
  /** Avance d'un pas fixe ; renvoie l'évènement éventuel ('trip' | 'bonk' | 'land'). */
  tick(dt, C) {
    let ev = null; this.mt += dt; this.jt += dt; this.since += dt;
    if (this.m === 'bonk' && this.mt >= BONK_T) { this.m = 'run'; this.since = 0; }
    if (this.m === 'trip' && this.mt >= TRIP_T) { this.m = 'run'; this.since = .15; }
    const v = this.speed(); this.x += v * dt; this.ph += v * dt / 80;
    if (this.air || this.y > 0) {
      this.vy -= G * dt; this.y += this.vy * dt;
      if (this.y <= 0) {
        this.y = 0; this.vy = 0; const big = this.air === 2; this.air = 0; ev = 'land';
        if (big && this.m === 'run') { const o = C.ob.find(o => o.k === 'barriere' && !this.hits.includes(o.i) && Math.abs(o.x - this.x) < 40); if (o) ev = this.hit(o, 'trip'); }
        if (this.q > 0 && this.m === 'run') { this.q--; this.jump('saut'); }
      }
    }
    this.duck = this.hold && !this.air && this.m === 'run' && !this.fin;
    if (this.m === 'run') for (const o of C.ob) {
      if (o.x - this.x > 120) break; if (this.x - o.x > 120 || this.hits.includes(o.i)) continue;
      const d = OB[o.k];
      if (!d.high && Math.abs(this.x - o.x) < d.hw + HALF && this.y < BAR_Y) { ev = this.hit(o, 'trip'); break; }
      if (d.high && Math.abs(this.x - o.x) < d.hw + HALF && this.top > HB) { ev = this.hit(o, 'bonk'); if (this.vy > 0) this.vy = 0; break; }
    }
    return ev;
  }
  /** Avance de dt secondes en pas fixes ; renvoie la liste des évènements. */
  run(dt, C) { const evs = []; this.acc += dt; while (this.acc >= STEP) { this.acc -= STEP; const e = this.tick(STEP, C); if (e) evs.push(e); } return evs; }
  pack() { return { x: Math.round(this.x), y: Math.round(this.y), vy: Math.round(this.vy), m: this.m, mt: Math.round(this.mt * 1000), a: this.air, d: this.duck ? 1 : 0, ph: Math.round(this.ph * 100), jt: Math.round(this.jt * 1000), hs: this.hits, f: this.fin ? 1 : 0, nb: this.nBonk, nt: this.nTrip }; }
}
/** Pilote automatique (Rémi, et le test) : pour chaque obstacle, il choisit un geste, bon ou raté selon son niveau. act(kind|'baisse'|'leve'). */
export function pilote(r, C, mem, lv, act) {
  const p = (a, b) => a + (b - a) * (lv - 1) / 4, R = mem.R || (mem.R = rng(mem.seed || 7));
  for (const o of C.ob) {
    if (o.x + 80 < r.x) continue; if (o.x - r.x > 260) break;
    let pl = mem[o.i];
    if (!pl) {
      const ok = R() < p(.6, .96), err = (R() * 2 - 1) * p(46, 8);
      if (o.k === 'barriere') pl = mem[o.i] = ok ? { a: R() < p(.12, .02) ? 'gros' : 'saut', at: 82 + err } : { a: R() < .5 ? 'rien' : 'gros', at: 82 + err };
      else pl = mem[o.i] = ok ? { a: 'baisse', at: OB[o.k].hw + 34 + Math.abs(err) * .4 } : { a: R() < .5 ? 'rien' : 'saut', at: 70 + err };
    }
    const d = o.x - r.x;
    if (!pl.done && d <= pl.at) {
      pl.done = true;
      if (pl.a === 'saut' || pl.a === 'gros') act(pl.a); else if (pl.a === 'baisse') { act('baisse'); pl.hold = true; }
    }
    if (pl.hold && r.x > o.x + OB[o.k].hw + HALF + 8) { pl.hold = false; act('leve'); }
    if (pl.hold) return;
  }
}

/* ============================== Images (img/zombies/) et dessins de secours ============================== */
const NOMS = ['z1_course1', 'z1_course2', 'z1_course3', 'z1_course4', 'z1_baisse', 'z1_baisse2', 'z1_saut', 'z1_gros_saut', 'z1_choc', 'z1_sans_tete', 'z1_revisse', 'z1_trebuche', 'z1_victoire', 'z1_tete', 'z1_couvre',
  'z2_course1', 'z2_course2', 'z2_course3', 'z2_course4', 'z2_baisse', 'z2_saut', 'z2_gros_saut', 'z2_choc', 'z2_sans_tete', 'z2_revisse', 'z2_trebuche', 'z2_victoire', 'z2_tete', 'z2_couvre',
  'barriere', 'barriere_cassee', 'poutre', 'enseigne', 'cordage', 'fond_port', 'sol_quai'];
const IMG = {}; let loading = false;
/** Pieds de l'image (pour la poser sur le sol) : ligne opaque la plus basse et milieu des pieds ; haut opaque. */
function prep(i) {
  try {
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const k = c.getContext('2d', { willReadFrequently: true }); k.drawImage(i, 0, 0);
    const d = k.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, op = (x, y) => d[(y * W + x) * 4 + 3] > 40;
    let fb = H - 1; while (fb > 0 && ![...Array(W).keys()].some(x => op(x, fb))) fb--;
    let ft = 0; while (ft < fb && ![...Array(W).keys()].some(x => op(x, ft))) ft++;
    let sx = 0, n = 0; for (let y = Math.max(0, fb - Math.round(H * .06)); y <= fb; y++) for (let x = 0; x < W; x++) if (op(x, y)) { sx += x; n++; }
    i.fb = fb; i.ft = ft; i.fx = n ? sx / n : W / 2;
  } catch { i.fb = i.naturalHeight; i.ft = 0; i.fx = i.naturalWidth / 2; }
  return i;
}
export function loadImages() {
  if (loading) return; loading = true;
  // une seule sonde d'abord : si le dossier est vide, aucun autre fichier n'est demandé (dessins de secours)
  const first = new Image(); first.onload = () => { IMG.z1_course1 = prep(first); for (const n of NOMS) if (n !== 'z1_course1') { const i = new Image(); i.onload = () => { IMG[n] = prep(i); }; i.onerror = () => {}; i.src = 'img/zombies/' + n + '.webp'; } };
  first.onerror = () => {}; first.src = 'img/zombies/' + 'z1_course1' + '.webp';
}
/** Échelle d'un zombie : même échelle pour toutes ses poses (hauteur de sa pose de course = 100 unités). */
const kz = zid => { const c = IMG[zid + '_course1']; return c ? 100 / (c.fb - c.ft) : 0; };
function spr(g, im, x, y, s, rot = 0) {
  g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.drawImage(im, -im.fx * s, -im.fb * s, im.naturalWidth * s, im.naturalHeight * s); g.restore();
}
const COL = { z1: { cloth: '#b8322a', cloth2: '#f2e6d0', hat: '#c8322a' }, z2: { cloth: '#2c4f8f', cloth2: '#c9a14a', hat: '#1f2f55' } };
const SKIN = '#8cc56a', SKIN_D = '#2f4d22';

/** Pose affichée d'après l'état d'un coureur (le mien, celui de l'autre, ou de Rémi). */
function pose(st, now) {
  const mt = st.mt / 1000, ph = st.ph / 100, jt = st.jt / 1000;
  if (st.win) return { n: 'victoire', rot: Math.sin(now * 6) * .05, bob: Math.abs(Math.sin(now * 6)) * 6 };
  if (st.m === 'bonk') { if (mt < .35) return { n: 'choc', rot: -.22 * mt / .35, fx: 'choc', mt }; if (mt < 1.6) return { n: 'sans_tete', rot: 0, fx: 'tete', mt }; return { n: 'revisse', rot: Math.sin(mt * 22) * .06, fx: 'vis', mt }; }
  if (st.m === 'trip') return { n: 'trebuche', rot: .12 + Math.sin(mt * 16) * .1 };
  if (st.a === 2) return { n: 'gros_saut', rot: -.12 + Math.sin(jt * 9) * .22, fx: 'couvre', jt };
  if (st.a === 1) return { n: 'saut', rot: -.1 };
  if (st.d) return { n: 'baisse', alt: Math.floor(now * 4) % 2 ? 'baisse2' : 'baisse', rot: -.38 + Math.sin(now * 9) * .07 };
  if (st.f) return { n: 'course1', rot: 0 };
  return { n: 'course' + (1 + (Math.floor(ph * 4) % 4)), rot: -.13, bob: Math.abs(Math.sin(ph * Math.PI * 2)) * 3 };
}

/** Le zombie, pieds en (x, gy-y), à l'échelle z (pixels par unité). Dessin de secours si l'image manque. */
function drawZombie(g, zid, st, x, gy, z, now) {
  const P = pose(st, now), feetY = gy - (st.y || 0) * z - (P.bob || 0) * z, k = kz(zid);
  g.fillStyle = '#0006'; g.beginPath(); g.ellipse(x, gy + 2 * z, 26 * z * Math.max(.4, 1 - (st.y || 0) / 260), 5 * z, 0, 0, 7); g.fill();
  const im = (P.alt && IMG[zid + '_' + P.alt]) || IMG[zid + '_' + P.n];
  if (k && im) {
    spr(g, im, x, feetY, k * z, P.rot);
    if (P.fx === 'couvre' && IMG[zid + '_couvre']) {   // pendant le gros saut, son couvre-chef s'envole au-dessus de lui et retombe
      const u = clamp(P.jt / (2 * BIG_V / G), 0, 1), lift = Math.sin(Math.PI * u) * 46;
      spr(g, IMG[zid + '_couvre'], x - 6 * z, feetY - (104 + lift) * z, k * z * 1.15, Math.sin(P.jt * 11) * .5);
    }
    if (P.fx === 'tete' && P.mt < .7) whoosh(g, x, feetY, z, P.mt);   // la tête vient de partir derrière son dos : traînée de mouvement
  } else stick(g, zid, P, x, feetY, z, now);
  if (P.fx === 'choc') stars(g, x + 14 * z, feetY - 98 * z, z, P.mt);
  if (P.fx === 'vis') screw(g, x, feetY - 92 * z, z, P.mt);
}
function whoosh(g, x, fy, z, mt) {
  g.save(); g.strokeStyle = '#ffffffaa'; g.lineCap = 'round'; const u = clamp((mt - .35) / .35, 0, 1); g.globalAlpha = 1 - u; g.lineWidth = Math.max(1.5, 3 * z);
  for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(x - 10 * z, fy - 70 * z, (26 + i * 7) * z, -1.9 - i * .1, -.6 - i * .1); g.stroke(); }
  g.restore();
}
function stars(g, x, y, z, mt) {
  g.save(); g.strokeStyle = '#ffe27a'; g.lineWidth = Math.max(1.5, 3 * z); g.lineCap = 'round'; const r0 = 8 * z, r1 = (16 + mt * 40) * z;
  for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i - 2.5) * .45; g.beginPath(); g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0); g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1); g.stroke(); }
  g.restore();
}
function screw(g, x, y, z, mt) {
  g.save(); g.strokeStyle = '#fff6'; g.lineWidth = Math.max(1.5, 2.5 * z); const a0 = mt * 9;
  for (let i = 0; i < 2; i++) { g.beginPath(); g.ellipse(x, y, 24 * z, 8 * z, 0, a0 + i * Math.PI, a0 + i * Math.PI + 1.6); g.stroke(); }
  g.restore();
}
/** Zombie bâton de secours (bonhomme vert, bandana rouge ou tricorne bleu), même idée comique : buste en arrière, jambes devant, bras derrière. */
function stick(g, zid, P, x, fy, z, now) {
  const c = COL[zid], n = P.n, L = (ax, ay, bx, by, w, col) => { g.strokeStyle = col; g.lineWidth = w * z; g.beginPath(); g.moveTo(x + ax * z, fy - ay * z); g.lineTo(x + bx * z, fy - by * z); g.stroke(); };
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  const run = n.startsWith('course'), ph = run ? (+n.slice(-1) - 1) / 4 * Math.PI * 2 : 0;
  let hip = [0, 46], sh = [-14, 80], hd = [-4, 94], legs, arms, headOn = true;
  if (run) { const a = Math.sin(ph); legs = [[hip, [16 + 10 * a, 26], [34 + 12 * a, 3 + 4 * Math.max(0, a)]], [hip, [16 - 10 * a, 26], [30 - 14 * a, 2 + 4 * Math.max(0, -a)]]]; arms = [[sh, [-32, 74 + 4 * a], [-48, 66 + 4 * a]], [sh, [-30, 70 - 4 * a], [-46, 60 - 4 * a]]]; }
  else if (n === 'baisse') { hip = [0, 26]; sh = [-28, 48]; hd = [-34, 60]; const w = Math.sin(now * 9) * 6; legs = [[hip, [18, 22], [26, 0]], [hip, [12, 16], [8, 0]]]; arms = [[sh, [-46, 54 + w], [-58, 66 + w]], [sh, [-44, 40 - w], [-58, 34 - w]]]; }
  else if (n === 'saut' || n === 'gros_saut') { legs = [[hip, [20, 40], [30, 22]], [hip, [14, 34], [22, 16]]]; arms = n === 'saut' ? [[sh, [-30, 92], [-40, 104]], [sh, [-28, 88], [-44, 96]]] : [[sh, [-26, 100], [-20, 118 + Math.sin(now * 20) * 6]], [sh, [-6, 98], [8, 114 - Math.sin(now * 20) * 6]]]; }
  else if (n === 'trebuche') { hip = [0, 44]; sh = [16, 74]; hd = [28, 86]; legs = [[hip, [-12, 24], [-30, 10]], [hip, [10, 22], [14, 0]]]; arms = [[sh, [34, 82], [44, 96]], [sh, [0, 92], [-10, 104]]]; }
  else if (n === 'victoire') { legs = [[hip, [8, 24], [12, 0]], [hip, [-8, 24], [-12, 0]]]; arms = [[sh, [-24, 98], [-30, 118]], [sh, [-4, 98], [4, 118]]]; }
  else { legs = [[hip, [8, 24], [10, 0]], [hip, [-6, 24], [-8, 0]]]; arms = [[sh, [-30, 70], [-40, 60]], [sh, [-28, 66], [-38, 56]]]; }
  if (n === 'sans_tete') { headOn = false; arms = [[sh, [-28, 70], [-36, 58]], [sh, [-26, 64], [-34, 52]]]; }
  if (n === 'revisse') { arms = [[sh, [-20, 96], [-6, 102]], [sh, [-2, 94], [6, 98]]]; }
  for (const [a, b, e] of legs) { L(a[0], a[1], b[0], b[1], 7, SKIN_D); L(b[0], b[1], e[0], e[1], 7, SKIN_D); L(a[0], a[1], b[0], b[1], 4.5, SKIN); L(b[0], b[1], e[0], e[1], 4.5, SKIN); }
  L(hip[0], hip[1], sh[0], sh[1], 13, '#0008'); L(hip[0], hip[1], sh[0], sh[1], 10, c.cloth); L((hip[0] + sh[0]) / 2, (hip[1] + sh[1]) / 2, sh[0], sh[1], 4, c.cloth2);
  for (const [a, b, e] of arms) { L(a[0], a[1], b[0], b[1], 6, SKIN_D); L(b[0], b[1], e[0], e[1], 6, SKIN_D); L(a[0], a[1], b[0], b[1], 3.5, SKIN); L(b[0], b[1], e[0], e[1], 3.5, SKIN); }
  const head = (hx, hy, rot) => {
    g.save(); g.translate(x + hx * z, fy - hy * z); g.rotate(rot); g.fillStyle = SKIN; g.strokeStyle = SKIN_D; g.lineWidth = 2 * z; g.beginPath(); g.ellipse(0, 0, 13 * z, 14 * z, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(5 * z, -3 * z, 4.5 * z, 0, 7); g.arc(13 * z, -3 * z, 3.5 * z, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(6.5 * z, -3 * z, 1.8 * z, 0, 7); g.arc(13.5 * z, -3 * z, 1.5 * z, 0, 7); g.fill();
    g.strokeStyle = '#2a1a10'; g.lineWidth = 1.6 * z; g.beginPath(); g.arc(7 * z, 4 * z, 5 * z, .2, 2.4); g.stroke();
    g.fillStyle = c.hat; if (zid === 'z1') { g.beginPath(); g.ellipse(-1 * z, -9 * z, 14 * z, 7 * z, -.1, Math.PI, 0); g.fill(); g.beginPath(); g.moveTo(-12 * z, -8 * z); g.lineTo(-22 * z, -2 * z); g.lineTo(-18 * z, -10 * z); g.fill(); }
    else { g.beginPath(); g.moveTo(-18 * z, -8 * z); g.quadraticCurveTo(0, -30 * z, 18 * z, -8 * z); g.quadraticCurveTo(0, -14 * z, -18 * z, -8 * z); g.fill(); }
    g.restore();
  };
  if (headOn) head(hd[0], hd[1], n === 'revisse' ? Math.sin(now * 22) * .3 : 0);
  else { const u = clamp(((P.mt || 1) - .35) / .5, 0, 1); head(-4 - 36 * u, 94 - 34 * u + Math.sin(Math.PI * u) * 30, -u * 6); }
  g.restore();
}

/* ----- Obstacles et décor ----- */
const OBIMG = { barriere: { k: 40 / 237, by: 246, cx: 170 }, barriere_cassee: { k: 40 / 237, by: 294, cx: 181 }, poutre: { k: 110 / 382, by: 254, cx: 191, ropes: [57.5, 331.5], ry: 0 }, enseigne: { k: 86 / 178, by: 426, cx: 203, sb: 248 }, cordage: { k: 130 / 416, by: 100, cx: 208, ropes: [20, 395], ry: 19 } };
function drawObstacle(g, o, sx, gy, z, top, broken) {
  const name = o.k === 'barriere' && broken ? 'barriere_cassee' : o.k, im = IMG[name], d = OBIMG[name];
  if (im && d) {
    const s = d.k * z, base = o.k === 'barriere' || o.k === 'enseigne' ? gy : gy - HB * z, x0 = sx - d.cx * s, y0 = base - d.by * s;
    if (d.ropes) { g.strokeStyle = '#3a2a18'; g.lineWidth = Math.max(1, 1.6 * z); for (const rx of d.ropes) { g.beginPath(); g.moveTo(x0 + rx * s, y0 + d.ry * s + 1); g.lineTo(x0 + rx * s, top); g.stroke(); } }
    g.drawImage(im, x0, y0, im.naturalWidth * s, im.naturalHeight * s); return;
  }
  // dessins de secours
  g.save(); g.lineCap = 'round';
  if (o.k === 'barriere') {
    g.fillStyle = '#6b4220'; g.strokeStyle = '#2a170a'; g.lineWidth = 1.5;
    if (broken) { g.save(); g.translate(sx, gy - 6 * z); g.rotate(.5); g.fillRect(-26 * z, -4 * z, 52 * z, 8 * z); g.restore(); g.fillRect(sx - 22 * z, gy - 22 * z, 7 * z, 22 * z); }
    else { g.fillRect(sx - 24 * z, gy - 40 * z, 7 * z, 40 * z); g.fillRect(sx + 17 * z, gy - 40 * z, 7 * z, 40 * z); g.fillRect(sx - 28 * z, gy - 33 * z, 56 * z, 8 * z); g.fillRect(sx - 28 * z, gy - 17 * z, 56 * z, 8 * z); }
  } else {
    const hw = OB[o.k].hw * z, by = gy - HB * z;
    g.strokeStyle = '#3a2a18'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx - hw + 6, by); g.lineTo(sx - hw + 6, top); g.moveTo(sx + hw - 6, by); g.lineTo(sx + hw - 6, top); g.stroke();
    if (o.k === 'poutre') { g.fillStyle = '#7a4f26'; g.fillRect(sx - hw, by - 14 * z, hw * 2, 14 * z); }
    else if (o.k === 'enseigne') { g.fillStyle = '#8a5a2b'; g.fillRect(sx - hw, by - 34 * z, hw * 2, 34 * z); g.fillStyle = '#e0b050'; g.fillRect(sx - 8 * z, by - 26 * z, 14 * z, 18 * z); }
    else { g.strokeStyle = '#d8c8a0'; g.beginPath(); g.moveTo(sx - hw, by - 24 * z); g.quadraticCurveTo(sx, by + 2 * z, sx + hw, by - 24 * z); g.stroke(); const cs = ['#d8483a', '#3a7ad8', '#e8c040', '#3aa860']; for (let i = 0; i < 5; i++) { const px = sx - hw + (i + .5) * hw * 2 / 5, py = by - 24 * z + Math.sin(Math.PI * (i + .5) / 5) * 22 * z; g.fillStyle = cs[i % 4]; g.beginPath(); g.moveTo(px - 5 * z, py - 4 * z); g.lineTo(px + 5 * z, py - 4 * z); g.lineTo(px, py + 8 * z); g.fill(); } }
  }
  g.restore();
}
function drawFinish(g, sx, gy, z, top) {
  const hgt = 150 * z, w = 70 * z;
  g.fillStyle = '#5a3818'; g.fillRect(sx - w / 2 - 4 * z, gy - hgt, 8 * z, hgt); g.fillRect(sx + w / 2 - 4 * z, gy - hgt, 8 * z, hgt);
  const n = 7, cw = w / n, ch = 9 * z; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { g.fillStyle = (i + r) % 2 ? '#1b1b1b' : '#f3ead8'; g.fillRect(sx - w / 2 + i * cw, gy - hgt + 6 * z + r * ch, cw + .5, ch + .5); }
}

/* ============================== Le jeu ============================== */
css('zombfx', '.zb-ctl{flex-direction:column;gap:6px;padding:6px 8px 8px}.zb-ctl .row{display:flex;gap:8px}.zb-ctl .btn{min-height:58px!important;font-size:1em}.zb-voix{display:flex;align-items:center;gap:8px;min-height:26px;font-weight:700;font-size:.9em}.zb-voix .meter{flex:0 0 74px;height:14px;position:relative}.zb-voix .meter b{position:absolute;top:0;bottom:0;width:2px;background:#fff}.zb-voix span{flex:1;min-width:0;line-height:1.15}.zb-ctl .btn.held{filter:brightness(1.25);transform:translateY(3px)}');
const NAMES = { pop: '« Pop » : petit saut', pouf: '« Pouf » : gros saut', 'oh-debut': '« Ohhh » : baissé', 'oh-fin': 'relevé' };
const M = px => Math.round(px / 50);   // 50 unités = 1 mètre
const fmtS = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';

class Zombies extends Duo {
  constructor(ctx) {
    super(ctx); this.pl.remove(); loadImages();
    this.zid = this.isHost ? 'z1' : 'z2'; this.oid = this.isHost ? 'z2' : 'z1';
    this.started = false; this.me = null; this.op = null; this.C = null; this.z = clamp(+store.get('zombies.zoom', .85) || .85, .45, 1.1);
    this.hold = { btn: false, voix: false, key: false }; this.heard = ''; this.heardT = 0; this.sendT = 0; this.myMs = null; this.oppMs = null; this.oppCal = false; this.hintT = store.get('zombies.pince', 0) ? 0 : 4;
    this.hudL = h('span', {}, 'Cours, Bâton !'); this.hudR = h('span', {}, ''); this.hud(this.hudL, this.hudR); this.hudEl.style.whiteSpace = 'nowrap';
    this.setupCanvas(); this.buildCtl();
    this.ec = new Ecoute(this.s); this.sub(() => this.ec.stop()); this.sub(this.ec.on(ev => this.voix(ev)));
    this.ec.start().then(ok => { this.micOk = ok; this.paintVoix(); if (ok && !loadProfile().ok && !this.started && this.alive) this.openReglage(); });
    this.onNet('zgo', m => { this.net.send('zgoack'); if (this.gone) return; this.gone = true; this.clearMessage(); if (this.reg) this.reg.close(); this.go(m); });
    this.onNet('zgoack', () => { this.acked = true; });
    this.onNet('zs', m => this.gotState(m));
    this.onNet('zfin', m => this.gotFin(m.ms));
    this.onNet('zperdu', m => this.gotLost(m.x));
    this.onNet('zcal', m => { this.oppCal = !!m.on; if (this.isHost && !this.started) this.intro(); });
    this.pauseExtra = () => [{ label: 'Recommencer', icon: 'ic_maj', cls: 'sec', onclick: () => { this.closePause(); if (this.remi) this.ctx.restart(); else this.askReplay(); } },
      { label: 'Régler ma voix', cls: 'sec', onclick: () => { this.clearMessage(); this.openReglage(() => this.pauseScreen()); } }];
    const kd = e => { if (e.repeat) return; if (e.key === 'ArrowDown') this.setHold('key', true); else if (e.key === 'ArrowUp' || e.key === ' ') this.act('saut'); else if (e.key === 'Enter' || e.key === 'g') this.act('gros'); };
    const ku = e => { if (e.key === 'ArrowDown') this.setHold('key', false); };
    addEventListener('keydown', kd); addEventListener('keyup', ku); this.sub(() => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); });
    this.intro(); this.loop(dt => this.update(dt));
    window.__zomb = this;
  }
  /* ---------- Canvas : largeur 360 unités d'écran, hauteur selon l'écran (pas de bandes vides) ---------- */
  setupCanvas() {
    this.W = 360; this.H = 560; this.cv = h('canvas', { 'aria-label': 'La course : ton couloir en bas, celui de l\'autre en haut' }); this.root.append(this.cv); this.g = this.cv.getContext('2d');
    const fit = () => { const r = this.cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2); this.cv.width = Math.max(1, r.width * d); this.cv.height = Math.max(1, r.height * d); this.sc = this.cv.width / this.W; this.H = this.cv.height / this.sc; this.ox = 0; this.oy = 0; };
    this.fit = fit; new ResizeObserver(fit).observe(this.cv); setTimeout(fit, 0);
    // zoom aux doigts (pincer) dans MON couloir ; molette de la souris aussi
    const pts = new Map(); let pin = null;
    const loc = e => { const r = this.cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * this.W, y: (e.clientY - r.top) / r.height * this.H }; };
    this.cv.addEventListener('pointerdown', e => { e.preventDefault(); pts.set(e.pointerId, loc(e)); if (pts.size === 2) { const [a, b] = [...pts.values()], L = this.lanes(); if (Math.min(a.y, b.y) > L.me.y0 - 40) pin = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.z }; } });
    this.cv.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, loc(e)); if (pin && pts.size >= 2) { const [a, b] = [...pts.values()]; this.setZoom(pin.z * Math.hypot(a.x - b.x, a.y - b.y) / pin.d); } });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2 && pin) { pin = null; store.set('zombies.zoom', this.z); store.set('zombies.pince', 1); this.hintT = 0; } };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up);
    this.cv.addEventListener('wheel', e => { e.preventDefault(); this.setZoom(this.z * Math.exp(-e.deltaY * .0015)); store.set('zombies.zoom', this.z); }, { passive: false });
  }
  setZoom(z) { this.z = clamp(z, .45, 1.1); }
  lanes() { const H = this.H, t = 40, oh = Math.round((H - t) * .34); return { bar: { y0: 0, y1: t - 2 }, op: { y0: t, y1: t + oh }, me: { y0: t + oh + 4, y1: H } }; }
  /* ---------- Commandes de secours (boutons) + état de la voix ---------- */
  buildCtl() {
    const hb = (label, act, cls) => { const b = h('button', { class: 'btn ' + cls, 'data-act': act }, label);
      if (act === 'baisse') { const set = v => { b.classList.toggle('held', v); this.setHold('btn', v); }; b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} set(true); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => b.addEventListener(n, () => set(false))); }
      else b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('held'); setTimeout(() => b.classList.remove('held'), 120); this.act(act); });
      b.addEventListener('contextmenu', e => e.preventDefault()); return b; };
    this.vMeter = h('div', { class: 'meter' }, h('i'), h('b')); this.vTxt = h('span', {}, 'Micro : démarrage…');
    this.root.append(h('div', { class: 'controls zb-ctl' }, h('div', { class: 'zb-voix' }, this.vMeter, this.vTxt),
      h('div', { class: 'row' }, hb('Baisser', 'baisse', 'sec'), hb('Saut', 'saut', ''), hb('Gros saut', 'gros', 'warn'))));
  }
  paintVoix() {
    if (this.heardT > 0) this.vTxt.textContent = 'Entendu : ' + this.heard;
    else this.vTxt.textContent = this.micOk ? (loadProfile().ok ? 'Voix : j\'écoute (Ohhh, Pop, Pouf)' : 'Voix : j\'écoute (réglage conseillé)') : 'Micro indisponible : joue avec les boutons';
  }
  setHold(k, v) { this.hold[k] = v; if (this.me) this.me.hold = this.hold.btn || this.hold.voix || this.hold.key; }
  act(kind) { if (!this.started || this.over || this.paused || !this.me) return; if (this.me.jump(kind)) this.s.sfx && this.s.beep(kind === 'gros' ? 330 : 520, 50, 'triangle', .08); }
  voix(ev) {
    if (this.reg) return;   // pendant le réglage, la fenêtre affiche ce qu'elle entend
    this.heard = NAMES[ev] || ev; this.heardT = 1.2; this.paintVoix();
    if (ev === 'oh-debut') this.setHold('voix', true); else if (ev === 'oh-fin') this.setHold('voix', false);
    else if (ev === 'pop') this.act('saut'); else if (ev === 'pouf') this.act('gros');
  }
  openReglage(after) {
    if (this.reg) return; if (!this.isHost) this.net.send('zcal', { on: 1 });
    this.reg = reglageVoix(this.root, this.ec, () => { this.reg = null; if (!this.isHost) this.net.send('zcal', { on: 0 }); this.paintVoix(); if (after) after(); else if (!this.started) this.intro(); });
  }
  /* ---------- Départ ---------- */
  intro() {
    if (this.started || this.gone || this.reg) return;
    const txt = 'Ton zombie court tout seul. Toi, tu le pilotes à la voix :\n« Ohhh » tenu : il se baisse sous les poutres, enseignes et cordages.\n« Pop » : petit saut par-dessus les barrières.\n« Pouf » : gros saut, très haut mais il retombe un peu n\'importe où.\nLe premier à l\'arrivée gagne. Sans voix : boutons en bas.';
    const btns = this.isHost ? [{ label: 'Commencer', onclick: () => this.hostGo() }] : [];
    this.message('Cours, Bâton !', txt + (this.isHost ? (this.oppCal ? '\nL\'autre règle sa voix…' : '') : '\nAttends que l\'autre lance.'), btns);
    const p = this.msg.querySelector('p'); if (p) { p.style.whiteSpace = 'pre-line'; p.style.textAlign = 'left'; p.style.fontSize = '.92em'; }
    this.msg.append(h('button', { class: 'btn sec', 'data-act': 'reglage', onclick: () => { this.clearMessage(); this.openReglage(); } }, loadProfile().ok ? 'Refaire le réglage de ma voix' : 'Régler ma voix (30 secondes)'));
  }
  hostGo() {
    if (this.gone) return; if (this.oppCal) { toast('Attends : l\'autre règle sa voix.'); return; }
    this.gone = true; const m = { seed: (Math.random() * 1e9) | 0, len: Math.round(window.__zombLen || LEN) };
    this.net.send('zgo', m); this.clearMessage(); this.go(m);
    if (!this.remi) { let n = 0; const iv = setInterval(() => { if (this.acked || ++n > 10 || !this.alive) clearInterval(iv); else this.net.send('zgo', m); }, 1500); this.sub(() => clearInterval(iv)); }
  }
  go(m) {
    this.C = makeCourse(m.seed, m.len); this.me = new Coureur(m.seed ^ (this.isHost ? 11 : 22)); this.me.hold = this.hold.btn || this.hold.voix || this.hold.key;
    this.op = { st: new Coureur(1).pack(), at: performance.now(), v: 0 }; this.auto = window.__zombAuto ? { seed: m.seed ^ 99 } : null;
    const start = () => { this.counting = false; if (!this.alive) return; this.started = true; this.t0 = performance.now(); this.say('Partez !'); };
    if (window.__noCountdown) start(); else { this.counting = true; countdown(this.root, start); }
  }
  /* ---------- L'autre (son état arrive 15 fois par seconde) ---------- */
  gotState(m) { const now = performance.now(), o = this.op; if (!o) return; const dx = m.x - o.st.x, dt = (now - o.at) / 1000; if (dt > .02 && dx >= 0) o.v = o.v * .5 + clamp(dx / dt, 0, 400) * .5; o.st = m; o.at = now; o.rx = m.x; }
  oppNow() { const o = this.op; if (!o) return null; const dt = clamp((performance.now() - o.at) / 1000, 0, .25), s = o.st, v = s.m === 'bonk' || s.f ? 0 : o.v;
    let y = s.y, vy = s.vy; if (s.a || y > 0) { y = Math.max(0, y + vy * dt - G * dt * dt / 2); }
    return { ...s, x: Math.min(this.C ? this.C.len : 1e9, s.x + v * dt), y, mt: s.mt + dt * 1000, ph: s.ph + v * dt / .8, jt: s.jt + dt * 1000 }; }
  /* ---------- Arrivée : le plus petit temps gagne (les deux téléphones décident pareil) ---------- */
  elapsed() { return performance.now() - this.t0; }
  arrived() {
    this.me.fin = true; this.myMs = Math.round(this.elapsed()); this.net.send('zs', this.me.pack());
    if (this.oppMs != null) return this.decide();
    this.net.send('zfin', { ms: this.myMs }); this.waitNote = 'Arrivé ! J\'attends l\'autre…';
    if (!this.remi) { let n = 0; const iv = setInterval(() => { if (this.over || ++n > 20 || !this.alive) clearInterval(iv); else this.net.send('zfin', { ms: this.myMs }); }, 1500); this.sub(() => clearInterval(iv)); }
  }
  gotFin(ms) {
    if (this.over || !this.started) { if (!this.started) this.oppMs = ms; return; } this.oppMs = ms;
    if (this.me.fin) return this.decide();
    if (this.elapsed() > ms) { this.net.send('zperdu', { x: Math.round(this.me.x) }); this.end(false, this.oppA.name + ' est arrivé en ' + fmtS(ms) + '. Il te restait ' + M(this.C.len - this.me.x) + ' m.'); }
  }
  gotLost(x) { if (this.over) return; this.end(true, 'Tu arrives en ' + fmtS(this.myMs || this.elapsed()) + '. ' + this.oppA.name + ' était encore à ' + M(this.C.len - x) + ' m de l\'arrivée.'); }
  decide() {
    if (this.over) return; const win = this.myMs < this.oppMs || (this.myMs === this.oppMs && this.isHost);
    this.end(win, 'Toi : ' + fmtS(this.myMs) + '\n' + this.oppA.name + ' : ' + fmtS(this.oppMs));
  }
  end(win, why) {
    if (this.over) return; this.won = win; this.setHold('voix', false); const me = this.me;
    const st = '\nTes chocs de tête : ' + me.nBonk + ' · tes trébuchements : ' + me.nTrip + '.';
    this.finish(win, why + st); const p = this.msg && this.msg.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line'; winBadge(this, win, null);
  }
  /* ---------- Boucle ---------- */
  update(dt) {
    if (this.heardT > 0) { this.heardT -= dt; if (this.heardT <= 0) this.paintVoix(); }
    const thr = this.ec.det.raw ? this.ec.det.raw.thr : this.ec.det.thrOn, lv = clamp(this.ec.level / (thr * 3), 0, 1);
    this.vMeter.firstChild.style.width = Math.round(lv * 100) + '%'; this.vMeter.lastChild.style.left = '33%';
    if (this.started && !this.over && this.me && !this.me.fin && !window.__zombFreeze) {
      if (this.auto) pilote(this.me, this.C, this.auto, window.__zombAuto, a => a === 'baisse' ? this.setHold('key', true) : a === 'leve' ? this.setHold('key', false) : this.act(a));
      for (const e of this.me.run(dt, this.C)) this.onEv(e);
      if (this.me.x >= this.C.len) { this.me.x = this.C.len; this.arrived(); }
      this.sendT -= dt; if (this.sendT <= 0) { this.sendT = 1 / 15; this.net.send('zs', this.me.pack()); }
    }
    if (this.hintT > 0 && this.started) this.hintT -= dt;
    this.paintHud(); this.draw();
  }
  onEv(e) {
    if (e === 'trip') { this.s.vibrate(60); this.s.beep(160, 90, 'square', .1); }
    if (e === 'bonk') { this.s.vibrate(220); this.s.beep(110, 160, 'sawtooth', .14); setTimeout(() => this.alive && this.s.beep(880, 70, 'sine', .08), 1700); }
  }
  paintHud() {
    if (!this.me || !this.started) return; const o = this.oppNow(), d = M(this.C.len - this.me.x), gap = o ? M(this.me.x - o.x) : 0;
    const l = this.me.fin ? (this.waitNote || 'Arrivé !') : 'Arrivée : ' + d + ' m', r = !o ? '' : gap > 0 ? 'Avance : ' + gap + ' m' : gap < 0 ? 'Retard : ' + (-gap) + ' m' : 'Coude à coude';
    if (this.hudL.textContent !== l) this.hudL.textContent = l; if (this.hudR.textContent !== r) this.hudR.textContent = r;
  }
  draw() {
    const g = this.g; if (!g || !this.sc) return; g.setTransform(this.sc, 0, 0, this.sc, 0, 0); const W = this.W, H = this.H, L = this.lanes(), now = performance.now() / 1000;
    g.fillStyle = '#1b1109'; g.fillRect(0, 0, W, H);
    const C = this.C || { len: LEN, ob: [] }, me = this.me ? { ...this.me.pack(), win: this.over && this.won } : { x: 0, y: 0, m: 'run', mt: 0, a: 0, d: 0, ph: 0, jt: 0, hs: [], f: 1 };
    const op = this.op ? { ...this.oppNow(), win: this.over && this.won === false } : { ...me, win: false };
    this.lane(g, L.op, op, this.oid, C, (L.op.y1 - L.op.y0) / 300, true, now);
    this.lane(g, L.me, me, this.zid, C, this.z, false, now);
    g.strokeStyle = '#b87333'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, L.op.y1 + 2); g.lineTo(W, L.op.y1 + 2); g.stroke();
    // nom de l'autre (texte hors miroir)
    g.font = '700 13px system-ui'; g.textAlign = 'right'; g.textBaseline = 'top'; g.fillStyle = '#0008'; const nm = this.oppA.name; const tw = g.measureText(nm).width; g.fillRect(W - tw - 14, L.op.y0 + 4, tw + 10, 18); g.fillStyle = '#f3dcb8'; g.fillText(nm, W - 9, L.op.y0 + 6);
    this.progress(g, L.bar, me, op, C, now);
    if (this.hintT > 0 && this.started) { const a = clamp(this.hintT, 0, 1); g.globalAlpha = a; g.fillStyle = '#000a'; g.fillRect(W / 2 - 120, L.me.y0 + 8, 240, 26); g.fillStyle = '#ffe9a0'; g.font = '700 14px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Pince ton couloir pour zoomer', W / 2, L.me.y0 + 21); g.globalAlpha = 1; }
  }
  /** Un couloir : décor du port, sol, obstacles, ligne d'arrivée, zombie. mirror = couloir du haut (il court de droite à gauche). */
  lane(g, R, st, zid, C, z, mirror, now) {
    const W = this.W, hgt = R.y1 - R.y0, gy = R.y1 - 30 * z - 4, rx = W * (mirror ? .24 : .2), cam = st.x;
    g.save(); g.beginPath(); g.rect(0, R.y0, W, hgt); g.clip();
    if (mirror) { g.translate(W, 0); g.scale(-1, 1); }
    // ciel et port au crépuscule (panorama qui défile lentement ; une image sur deux en miroir pour cacher la jointure)
    const bg = IMG.fond_port, bh = gy - R.y0 + 6, by = R.y0;
    if (bg) {
      const s = bh / 166, tw = 985 * s, off = (cam * z * .3) % (2 * tw); for (let x = -off, i = 0; x < W + tw; x += tw, i++) { if (x + tw < 0) continue; g.save(); if (i % 2) { g.translate(x + tw, 0); g.scale(-1, 1); g.drawImage(bg, 3, 5, 985, 166, 0, by, tw, bh); } else g.drawImage(bg, 3, 5, 985, 166, x, by, tw, bh); g.restore(); } }
    else { const sk = g.createLinearGradient(0, R.y0, 0, gy); sk.addColorStop(0, '#3a2a5a'); sk.addColorStop(.6, '#d9844a'); sk.addColorStop(.75, '#3b4f7a'); sk.addColorStop(1, '#22304f'); g.fillStyle = sk; g.fillRect(0, R.y0, W, gy - R.y0);
      g.fillStyle = '#1d1a2a'; const off = (cam * z * .3) % 400; for (let x = -off; x < W + 400; x += 400) { g.fillRect(x + 40, gy - 70 * z - 20, 70, 12); g.beginPath(); g.moveTo(x + 75, gy - 70 * z - 20); g.lineTo(x + 75, gy - 70 * z - 80); g.lineTo(x + 105, gy - 70 * z - 30); g.fill(); } }
    // quai en planches
    const sol = IMG.sol_quai, sh = (R.y1 - gy) + 6 * z;
    if (sol) { const s = 44 * z / 64, tw = 986 * s, off = (cam * z) % tw; for (let x = -off; x < W; x += tw) g.drawImage(sol, 3, 3, 986, 64, x, gy - 5 * z, tw + 1, Math.max(sh, 44 * z)); }
    else { g.fillStyle = '#6b4724'; g.fillRect(0, gy, W, R.y1 - gy); g.strokeStyle = '#3a2410'; g.lineWidth = 1; const off = (cam * z) % (60 * z); for (let x = -off; x < W; x += 60 * z) { g.beginPath(); g.moveTo(x, gy); g.lineTo(x, R.y1); g.stroke(); } }
    const SX = wx => rx + (wx - cam) * z, hit = new Set(st.hs || []);
    for (const o of C.ob) { const sx = SX(o.x); if (sx < -120 || sx > W + 120) continue; drawObstacle(g, o, sx, gy, z, R.y0, hit.has(o.i)); }
    const fx = SX(C.len); if (fx > -60 && fx < W + 60) drawFinish(g, fx, gy, z, R.y0);
    drawZombie(g, zid, st, rx, gy, z, now);
    g.restore();
    if (fx > -60 && fx < W + 60) { const tx = mirror ? W - fx : fx; g.font = '800 ' + Math.max(10, Math.round(13 * z)) + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe9a0'; g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeText('Arrivée', tx, gy - 160 * z); g.fillText('Arrivée', tx, gy - 160 * z); }
  }
  /** Barre commune : la corde du départ à l'arrivée, avec les deux têtes. */
  progress(g, R, me, op, C, now) {
    const x0 = 22, x1 = this.W - 34, y = (R.y0 + R.y1) / 2 + 3;
    g.strokeStyle = '#8a6a3a'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    g.fillStyle = '#5a3818'; g.fillRect(x1 + 2, y - 14, 3, 28); for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + r) % 2 ? '#1b1b1b' : '#f3ead8'; g.fillRect(x1 + 5 + i * 5, y - 14 + r * 5, 5, 5); }
    const head = (zid, x, big) => {
      const px = x0 + clamp(x / C.len, 0, 1) * (x1 - x0), s = big ? 30 : 24, im = IMG[zid + '_tete'];
      if (im) { const k = s / Math.max(im.naturalWidth, im.naturalHeight); g.drawImage(im, px - im.naturalWidth * k / 2, y - im.naturalHeight * k / 2 - 2, im.naturalWidth * k, im.naturalHeight * k);
        const cv = IMG[zid + '_couvre']; if (cv && zid === 'z1') { const k2 = s * 1.05 / cv.naturalWidth; g.drawImage(cv, px - cv.naturalWidth * k2 / 2, y - s / 2 - cv.naturalHeight * k2 * .55, cv.naturalWidth * k2, cv.naturalHeight * k2); } }
      else { g.fillStyle = SKIN; g.strokeStyle = SKIN_D; g.lineWidth = 2; g.beginPath(); g.arc(px, y, s / 2.4, 0, 7); g.fill(); g.stroke(); g.fillStyle = COL[zid].hat; g.beginPath(); g.arc(px, y - 3, s / 2.4, Math.PI, 0); g.fill(); }
      if (big) { g.strokeStyle = '#ffe27a'; g.lineWidth = 2; g.beginPath(); g.arc(px, y, s / 2 + 2, 0, 7); g.stroke(); }
    };
    head(this.oid, op.x, false); head(this.zid, me.x, true);
  }
}

/* ============================== Rémi : même parcours, même physique, il rate selon son niveau ============================== */
registerBrain('zombies', b => {
  let C = null, r = null, t0 = 0, done = false, oppMs = null, mem = null, sendT = 0, lastB = 0;
  const lv = () => Math.round(lerp(1, 5));
  b.recv = {
    zgo: m => { C = makeCourse(m.seed, m.len); r = new Coureur(m.seed ^ 22); mem = { seed: m.seed ^ 55 }; done = false; oppMs = null; b.emit('zgoack'); t0 = -1; },
    zfin: m => { if (done || !r) return; oppMs = m.ms; if (r.fin) { done = true; return; } if (performance.now() - t0 > m.ms) { done = true; b.emit('zperdu', { x: Math.round(r.x) }); b.after(900, () => b.speak('lose')); } },
    zperdu: () => { done = true; b.after(900, () => b.speak('win')); },
  };
  b.after(1200, () => b.speak('hello'));
  b.every(33, dt => {
    if (!r || done) return; const G0 = window.__game;
    if (t0 < 0) { if (!G0 || !G0.started) return; t0 = G0.t0; }   // départ en même temps que le joueur (après le compte à rebours)
    if (!r.fin) {
      pilote(r, C, mem, lv(), a => { if (a === 'baisse') r.hold = true; else if (a === 'leve') r.hold = false; else r.jump(a); });
      for (const e of r.run(dt, C)) if (e === 'bonk' && performance.now() - lastB > 6000) { lastB = performance.now(); b.speak(['Ma tête ! Attends, je la revisse.', 'Aïe, ma caboche !', 'Elle s\'est encore dévissée…'][r.nBonk % 3]); }
      if (r.x >= C.len) { r.x = C.len; r.fin = true; const ms = Math.round(performance.now() - t0); b.emit('zs', r.pack()); b.emit('zfin', { ms }); if (oppMs != null) done = true; }
    }
    sendT -= dt; if (sendT <= 0) { sendT = 1 / 15; b.emit('zs', r.pack()); }
  });
});

export default { id: 'zombies', name: 'Cours, Bâton !', short: 'Course de zombies pirates à la voix : « Ohhh » pour te baisser, « Pop » et « Pouf » pour sauter.', how: GAME_HOW.zombies, create: ctx => new Zombies(ctx) };

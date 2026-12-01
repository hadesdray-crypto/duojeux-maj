// Mécha du désert : on défend le désert en équipe, vu de dessus. Un gros mécha à vapeur en cuivre tire sur les vagues d'ennemis qui descendent ;
// au quai du bas, le chargeur monte les caisses de munitions. Trois façons de jouer : Pilote + Chargeur, Conducteur + Tireur, ou seul avec Rémi.
// Le chargeur a aussi : la ferraille des ennemis à porter à la forge (frapper en rythme = obus), l'établi (2 caisses = obus spéciaux),
// la réparation à la main sous le mécha (bouton maintenu) et les petits scorpions voleurs de caisses à chasser (passer dessus ou coup de clé).
// Réseau : le téléphone de l'hôte calcule tout et envoie l'état 15 fois par seconde ; l'autre envoie seulement ses commandes (message « in »).
// Attention : jamais de champ nommé « t » dans les messages (il écraserait le type du message).
import { GAME_HOW } from '../core/models.js';
import { GameBase, holdButton } from './base.js';
import { h, clamp, store } from '../core/util.js';
import { boom } from '../core/boom.js';
import { tiltSetup, levelDialog } from '../core/calib.js';
import { lerp } from '../core/level.js';
import { seg, optRow } from '../core/win.js';
import { registerBrain } from '../core/remi.js';
import * as A from '../core/mecha_art.js';

const { W, H, MY, DOCK, LY, FTOP, FX, EX } = A;
export const PAIRS = { pc: ['pilot', 'loader'], ct: ['drive', 'gun'] };
const ROLE = { pilot: 'PILOTE', loader: 'CHARGEUR', drive: 'CONDUCTEUR', gun: 'TIREUR' };
const MODES = [['pc', 'Pilote + Chargeur'], ['ct', 'Conducteur + Tireur'], ['solo', 'Seul avec Rémi']];
const MODE_TXT = {
  pc: 'Le PILOTE conduit et tire (25 obus au départ). Le CHARGEUR monte les caisses, forge des obus, répare et chasse les scorpions du quai.',
  ct: 'Le CONDUCTEUR déplace le mécha. Le TIREUR vise avec le réticule et tire : obus à volonté, mais le canon chauffe.',
  solo: 'Tu joues seul : Rémi prend l\'autre rôle, et il joue vraiment. Choisis ton rôle.',
};
const ROLE_TXT = {
  pilot: 'Tu pilotes : déplace le mécha et tire ; en bas, choisis tes obus et réclame une caisse.',
  loader: 'Tu charges : passe sur une caisse, puis sous le mécha. Ferraille à la forge, 2 caisses à l\'établi : le bouton du milieu fait l\'action du moment.',
  drive: 'Tu conduis : déplace le mécha à gauche et à droite, loin des tirs et des griffes.',
  gun: 'Tu tires : touche l\'écran ou penche pour viser le réticule, puis TIRER. Attention à la chauffe.',
};
// ennemis : [vie, vitesse, rayon, or, dégâts au contact]
const EN = [[2, 26, 12, 1, 1], [2, 22, 12, 2, 1], [4, 30, 14, 2, 1], [7, 18, 18, 3, 2], [5, 46, 14, 2, 1], [4, 58, 16, 3, 2], [8, 15, 28, 4, 2], [22, 12, 24, 6, 3]];
const UNLOCK = [1, 1, 2, 3, 3, 4, 5, 6];            // vague où chaque ennemi apparaît pour la première fois
const CRATE_W = [40, 20, 15, 15, 12];
const BEAT = .7, SCRAP_P = .7, CAPS = [40, 16, 12];   // mesure de la forge (s), chance de ferraille par ennemi, stock max : normaux, explosifs, perçants
const SHELL = ['normal', 'explosif', 'perçant'];
/** Recette de l'établi : obus + obus = caisse d'obus perçants (5), obus + explosif = gros lot d'explosifs (6) ; sinon -1. */
const recipe = wk => { if (wk.length < 2) return -1; const a = Math.min(wk[0], wk[1]), b = Math.max(wk[0], wk[1]); return a === 0 && b === 0 ? 5 : a === 0 && b === 1 ? 6 : -1; };
/** Ce que fait le bouton d'action du chargeur à l'endroit où il est (même calcul chez l'hôte et chez l'invité). o = { lx, x, ca, fn, wk, ps, hull } */
export function loaderCtx(o) {
  const near = q => Math.abs(o.lx - q) < 26;
  if (o.ps.some(p => Math.abs(p[0] - o.lx) < 40 && p[0] > -4 && p[0] < W + 4)) return { id: 'cle', label: 'COUP DE CLÉ', on: 1 };
  if (near(FX)) return o.fn >= 3 ? { id: 'frapper', label: 'FRAPPER', on: 1 } : { id: 'forge', label: 'IL FAUT 3 FERRAILLES', on: 0 };
  if (near(EX)) {
    if (o.ca) return o.wk.length < 2 ? { id: 'poser', label: 'POSER LA CAISSE', on: 1 } : { id: 'etabli', label: 'ÉTABLI PLEIN', on: 0 };
    if (recipe(o.wk) >= 0) return { id: 'assembler', label: 'ASSEMBLER', on: 1 };
    return o.wk.length ? { id: 'reprendre', label: 'REPRENDRE', on: 1 } : { id: 'etabli', label: 'POSE 2 CAISSES', on: 0 };
  }
  if (Math.abs(o.lx - o.x) < 28) return o.ca ? { id: 'monter', label: 'ÇA MONTE…', on: 0 } : o.hull < 10 ? { id: 'reparer', label: 'RÉPARER (MAINTENIR)', on: 1 } : { id: 'intact', label: 'MÉCHA INTACT', on: 0 };
  return { id: 'cle', label: 'COUP DE CLÉ', on: 1 };
}
const SHOP = [
  { id: 'canon', name: 'Double canon', txt: 'Deux obus à chaque tir.', max: 1, cost: l => 45 },
  { id: 'legs', name: 'Jambes plus rapides', txt: 'Le mécha et le chargeur vont plus vite.', max: 3, cost: l => 25 * (l + 1) },
  { id: 'shield', name: 'Bouclier plus long', txt: '2 secondes de plus.', max: 3, cost: l => 20 * (l + 1) },
  { id: 'near', name: 'Caisses plus proches', txt: 'Elles tombent près du mécha.', max: 2, cost: l => 20 * (l + 1), pc: true },
  { id: 'repair', name: 'Réparer le mécha', txt: 'Rend 3 points de vie.', max: 99, cost: l => 15 },
];
const PARTS = { ancre: 'l\'ancre', bras: 'le bras', coeur: 'le cœur', tete: 'la tête', t0: 'les tentacules', t1: 'les tentacules', t2: 'les tentacules', t3: 'les tentacules' };
const BEST = 'best.mecha';

const tlen = (x, y) => Math.hypot(x, y) || 1;
const rnd = (a, b) => a + Math.random() * (b - a);

class Mecha extends GameBase {
  constructor(ctx) {
    super(ctx); tiltSetup(this, { manette: { modes: ['tilt', 'stick', 'sticks', 'swipe', 'pad'], active: () => true } });
    this.isHost = this.role === 'host'; this.remi = !!(this.net && this.net.remi);
    this.cfg = { mode: 'pc', pair: 'pc', host: 'pilot' }; this.myRole = this.isHost ? 'pilot' : 'loader';
    this.in = this.newIn(); this.gin = this.newIn(); this.sim = this.fresh(); this.view = null; this.started = false; this.keys = { l: 0, r: 0, u: 0, d: 0 };
    this.parts = []; this.fxT = 0; this.shake = 0; this.flash = 0; this.mph = 0; this.fireT = -9e9; this.pxm = null; this.lph = 0; this.lfa = 0; this.smokeT = 0; this.stepT = 0; this.lastK = 0; this.ready = false;
    this.other = this.remi ? 'Rémi' : 'L\'autre';
    this.hud(h('span', {}, ''), h('span', {}, ''), h('span', {}, ''));
    this.makeCanvas(W, H);
    this.panel = h('div', { class: 'controls', style: 'flex-direction:column;gap:6px;padding:6px 8px' }); this.root.append(this.panel);
    A.loadImages();
    if (this.isHost) {
      this.onNet('in', m => { const g = this.gin, i = m.i || {}; this.gin = { ...g, ...i, fire: g.fire + (i.fire || 0), cmb: g.cmb + (i.cmb || 0), pg: g.pg + (i.pg || 0), act: (g.act || 0) + (i.act || 0), hq: (g.hq || 0) + (i.hq || 0) }; });
      this.onNet('buy', m => this.buy(m.id));
    } else {
      this.onNet('st', m => { this.view = m.s; this.tmAt = performance.now(); this.onView(m.s); });
      this.onNet('mcfg', m => { this.cfg = { mode: m.mode, pair: m.pair, host: m.host }; this.myRole = PAIRS[m.pair][0] === m.host ? PAIRS[m.pair][1] : PAIRS[m.pair][0]; this.buildPanel(); if (!this.started) this.showIntro(); });
      this.onNet('go', () => { this.clearMessage(); this.started = true; this.buildPanel(); });
      this.onNet('end', m => { this.view = m.s; this.endMission(m.s); });
    }
    this.onSense('key', e => { const k = { left: 'l', right: 'r', up: 'u', down: 'd' }[e.k]; if (k) this.keys[k] = e.down ? 1 : 0; });
    this.cv.addEventListener('pointerdown', e => { this.aimTouch(e, true); if (this.myRole === 'loader' && this.started && !this.over) { e.preventDefault(); this.loaderTap(); } });
    this.cv.addEventListener('pointermove', e => this.aimTouch(e, false));
    const up = () => { this.in.ax = -1; if (this.myRole === 'loader') this.in.ah = 0; }; this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up);
    this.wireReplay(); this.buildPanel(); this.showIntro(); this.loop(dt => this.update(dt));
    window.__mecha = this;
  }

  newIn() { return { dx: 0, dy: 0, ax: -1, ay: -1, fh: 0, fire: 0, cmb: 0, wt: 0, pg: 0, rdy: 0, act: 0, hq: 0, ah: 0, sel: 0 }; }
  fresh() {
    return { t: 0, x: 180, wave: 0, phase: 'lobby', pt: 0, hull: 10, heat: 0, ov: 0, cool: 0, ammoN: 25, ammoE: 0, ammoP: 0, sel: 0, shT: 0,
      sa: 0, fg: { n: 0, p: 0, last: -9 }, fr: [], ps: [], psT: 9, wk: [], wp: 0, wpT: -9, rp: 0, rpOn: 0, cn: 0, qd: [], tips: {}, lost: 0, forged: 0, specials: 0, pierced: 0, gold: 0, goldTot: 0, kills: 0, sc: 0, up: { canon: 0, legs: 0, shield: 0, near: 0 }, want: 0, lx: 180, lf: 0, carry: 0,
      crates: [], cT: 1, en: [], bl: [], eb: [], zn: [], boss: null, rx: 180, ry: 200, cg: 0, beam: 0, bx: 180, q: [], qT: 1, nid: 1, ra: 0, rb: 0, toast: '', toastT: 0, evS: [], lastA: -9, lastB: -9, load: 0, pend: 0, bossN: 0, shopT: 0, dry: 0, wasOv: 0, wa: 0, wb: 0 };
  }
  slots() { const [ra] = PAIRS[this.cfg.pair]; return this.cfg.host === ra ? [this.in, this.gin] : [this.gin, this.in]; }

  /* ---------- départ : rôles, mode, règles ---------- */
  setMode(m) { const c = this.cfg; c.mode = m; if (m === 'pc') { c.pair = 'pc'; c.host = 'pilot'; } else if (m === 'ct') { c.pair = 'ct'; c.host = 'drive'; } this.cfgChanged(); }
  setHost(r) { this.cfg.host = r; this.cfg.pair = PAIRS.pc.includes(r) ? 'pc' : 'ct'; this.cfgChanged(); }
  swapRoles() { const p = PAIRS[this.cfg.pair]; this.setHost(this.cfg.host === p[0] ? p[1] : p[0]); }
  cfgChanged() { const c = this.cfg; this.myRole = c.host; this.net.send('mcfg', { mode: c.mode, pair: c.pair, host: c.host }); this.buildPanel(); this.showIntro(); }
  showIntro() {
    if (this.started) return; const c = this.cfg, mine = ROLE[this.myRole], both = PAIRS[c.pair].map(r => ROLE[r]).join(' + ');
    if (this.isHost) {
      const modes = MODES.filter(m => m[0] !== 'solo' || this.remi);
      this.message('Mécha du désert', MODE_TXT[c.mode] + '\nTon rôle : ' + mine + '. ' + ROLE_TXT[this.myRole], [
        { label: 'Commencer', onclick: () => this.hostGo() }]);
      const p = this.msg.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line';
      const btn = this.msg.querySelector('button');
      this.msg.insertBefore(optRow('Façon de jouer', seg(modes, c.mode, v => this.setMode(v), { attrs: v => ({ 'data-mode': v }) }).el), btn);
      if (c.mode === 'solo') this.msg.insertBefore(optRow('Mon rôle', seg([['pilot', 'Pilote'], ['loader', 'Chargeur'], ['drive', 'Conducteur'], ['gun', 'Tireur']], c.host, v => this.setHost(v), { attrs: v => ({ 'data-role': v }) }).el), btn);
      else this.msg.insertBefore(h('button', { class: 'btn sec', 'data-act': 'swap', onclick: () => this.swapRoles() }, 'Échanger les rôles'), btn);
      this.msg.insertBefore(h('button', { class: 'btn sec', onclick: () => levelDialog(this) }, 'Manette et position'), btn);
    } else {
      this.message('Mécha du désert', both + '\nTon rôle : ' + mine + '. ' + ROLE_TXT[this.myRole] + '\nAttends que l\'autre lance la partie.', [{ label: 'Manette et position', cls: 'sec', onclick: () => levelDialog(this) }]);
      const p = this.msg.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line';
    }
  }
  hostGo() {
    const c = this.cfg; this.net.send('mcfg', { mode: c.mode, pair: c.pair, host: c.host }); this.net.send('go'); this.clearMessage(); this.beginGame();
  }
  beginGame() { this.sim = this.fresh(); this.started = true; this.startWave(); const s = this.sim; if (this.cfg.pair === 'pc') { s.cT = .3; } this.buildPanel(); }

  /* ---------- commandes locales ---------- */
  buildPanel() {
    this.panel.replaceChildren(); const r = this.myRole, I = this.in, B = (label, cls, st) => h('button', { class: 'btn ' + cls, style: 'min-height:' + (st || 44) + 'px;padding:4px 4px;font-size:.95em' }, label);
    const hold = (label, cls, fn, minH) => { const b = holdButton(label, cls + ' dir', fn); b.style.minHeight = (minH || 58) + 'px'; b.style.fontSize = '.95em'; b.style.padding = '4px 4px'; return b; };
    const L = hold('GAUCHE', 'sec', v => { this.keys.l = v ? 1 : 0; }), Rt = hold('DROITE', 'sec', v => { this.keys.r = v ? 1 : 0; });
    this.cmbBtn = B('TIR COMBINÉ', 'main combi'); this.cmbBtn.onclick = () => { I.cmb++; this.flush(); this.s.vibrate(20); };
    if (r === 'pilot' || r === 'gun') {
      this.fireBtn = B('TIRER', 'warn tir', 58); this.fireBtn.style.fontSize = '1.2em'; this.fireBtn.style.flex = '1.4 1 0'; this.fireBtn.style.borderRadius = '40px';
      const press = e => { e.preventDefault(); try { this.fireBtn.setPointerCapture(e.pointerId); } catch {} this.fireBtn.classList.add('held'); I.fh = 1; I.fire++; this.flush(); };
      const rel = e => { e.preventDefault(); this.fireBtn.classList.remove('held'); I.fh = 0; this.flush(); };
      this.fireBtn.addEventListener('pointerdown', press); this.fireBtn.addEventListener('pointerup', rel); this.fireBtn.addEventListener('pointercancel', rel); this.fireBtn.addEventListener('lostpointercapture', () => { I.fh = 0; this.fireBtn.classList.remove('held'); }); this.fireBtn.addEventListener('contextmenu', e => e.preventDefault());
    }
    if (r === 'pilot') {
      this.claims = ['Obus', 'Explosif', 'Réparer', 'Bouclier', 'Eau'].map((n, i) => { const b = B(n, 'sec claim', 44); b.style.fontSize = '.8em'; b.style.padding = '2px 1px'; b.dataset.k = String(i); b.onclick = () => { I.wt = i; I.pg++; this.flush(); this.s.beep(660, 60, 'triangle', .12); }; return b; });
      this.selBtn = B('TIR : NORMAUX', 'sec choix', 44); this.selBtn.dataset.act = 'sel'; this.selBtn.style.fontSize = '.78em'; this.selBtn.style.flex = '1.25 1 0'; this.selBtn.style.padding = '2px 4px'; this.selBtn.style.whiteSpace = 'nowrap';
      this.selBtn.onclick = () => { I.sel = (I.sel + 1) % 3; this.flush(); this.s.beep(760 + 160 * I.sel, 60, 'triangle', .12); this.s.vibrate(10); };
      this.panel.append(h('div', { class: 'row pad' }, L, this.fireBtn, Rt), h('div', { class: 'row pad', style: 'gap:4px' }, ...this.claims), h('div', { class: 'row pad' }, this.selBtn, this.cmbBtn));
      this.cmbBtn.style.flex = '1.35 1 0'; this.cmbBtn.style.fontSize = '.85em'; this.cmbBtn.style.whiteSpace = 'nowrap';
    } else if (r === 'loader') {
      const ab = this.actBtn = B('COUP DE CLÉ', 'warn action', 58); ab.dataset.act = 'action'; ab.style.flex = '1.4 1 0'; ab.style.borderRadius = '40px'; ab.style.lineHeight = '1.05';
      const press = e => { e.preventDefault(); try { ab.setPointerCapture(e.pointerId); } catch {} ab.classList.add('held'); I.ah = 1; this.loaderTap(); };
      const rel = e => { e.preventDefault(); ab.classList.remove('held'); I.ah = 0; this.flush(); };
      ab.addEventListener('pointerdown', press); ab.addEventListener('pointerup', rel); ab.addEventListener('pointercancel', rel); ab.addEventListener('lostpointercapture', () => { I.ah = 0; ab.classList.remove('held'); }); ab.addEventListener('contextmenu', e => e.preventDefault());
      this.panel.append(h('div', { class: 'mut', style: 'font-size:.8em;text-align:center;margin:0' }, 'Ferraille à la forge, 2 caisses à l\'établi.'), h('div', { class: 'row pad' }, L, ab, Rt), this.cmbBtn);
    } else if (r === 'drive') this.panel.append(h('div', { class: 'row pad dirrow' }, L, Rt), this.cmbBtn);
    else {
      const U = hold('HAUT', 'sec', v => { this.keys.u = v ? 1 : 0; }, 44), D = hold('BAS', 'sec', v => { this.keys.d = v ? 1 : 0; }, 44);
      this.panel.append(h('div', { class: 'row pad' }, L, this.fireBtn, Rt), h('div', { class: 'row pad' }, U, D, this.cmbBtn));
    }
    if (r !== 'pilot') this.cmbBtn.style.flex = '1.6 1 0';
  }
  aimTouch(e, down) {
    if (this.myRole !== 'gun' || !this.started || this.over) return; if (!down && !(e.buttons || e.pressure)) return;
    const r = this.cv.getBoundingClientRect(); if (!r.width || !this.sc) return;
    const x = ((e.clientX - r.left) * (this.cv.width / r.width) - this.ox) / this.sc, y = ((e.clientY - r.top) * (this.cv.height / r.height) - this.oy) / this.sc;
    this.in.ax = clamp(x, 10, W - 10); this.in.ay = clamp(y, 70, 300);
  }
  flush() { if (this.isHost) return; const I = this.in, i = { dx: I.dx, dy: I.dy, ax: I.ax, ay: I.ay, fh: I.fh, fire: I.fire, cmb: I.cmb, wt: I.wt, pg: I.pg, rdy: I.rdy, act: I.act, hq: I.hq, ah: I.ah, sel: I.sel }; I.fire = 0; I.cmb = 0; I.pg = 0; I.act = 0; I.hq = 0; this.net.send('in', { i }); }
  /** Où en est la mesure de la forge (0 = le coup tombe pile) : l'invité prolonge l'horloge de l'hôte depuis le dernier état reçu. */
  beatPh(v) { const tm = v.tm + (this.isHost ? 0 : Math.min(.25, (performance.now() - (this.tmAt || 0)) / 1000) * (window.__mechaTS || 1)); return (tm % BEAT) / BEAT; }
  ctxOf(v) { return loaderCtx({ lx: v.lx, x: v.x, ca: v.ca, fn: v.fg[0], wk: v.wk, ps: v.ps, hull: v.hull }); }
  /** Le chargeur touche le bouton d'action (ou l'écran) : réponse immédiate sur son téléphone (son, vibration, éclat), l'hôte applique. */
  loaderTap() {
    const v = this.view; if (!v || !this.started || this.over || v.ph === 'shop') return; const I = this.in, s = this.s, c = this.ctxOf(v), now = performance.now();
    I.act++;
    if (c.id === 'frapper') {
      const ph = this.beatPh(v), good = (ph < .17 || ph > .87) && now - (this.tapT || 0) > 280; this.tapT = now; if (good) I.hq++;
      if (good) { s.beep(1320, 70, 'triangle', .16); s.beep(1980, 50, 'sine', .06); s.vibrate(35); } else { s.beep(240, 70, 'square', .07); s.vibrate(12); }
      this.hitFx = { t: now, good }; for (let i = 0; i < (good ? 10 : 3); i++) this.parts.push({ k: 'ember', x: 19, y: 503, vx: rnd(-70, 70), vy: rnd(-90, 10), life: .4, max: .4, r: good ? 2.6 : 1.6 });
    } else if (c.id === 'cle') { this.swing = now; s.whoosh(900, 160, 400, .1); s.vibrate(15); }
    else if (c.id === 'reparer') { s.beep(520, 50, 'triangle', .1); s.vibrate(10); }
    else if (c.on) { s.beep(700, 50, 'triangle', .12); s.vibrate(15); }
    else s.beep(200, 40, 'square', .05);
    this.flush();
  }

  update(dt) {
    const I = this.in, k = this.keys, r = this.myRole, orient = this.s.orientSeen;
    let dx = k.r - k.l, dy = k.d - k.u;
    if (orient) { if (!dx && Math.abs(this.s.tilt) > .12) dx = this.s.tilt; if (!dy && Math.abs(this.s.tiltY) > .15) dy = this.s.tiltY; }
    I.dx = clamp(dx, -1, 1); I.dy = r === 'gun' ? clamp(dy, -1, 1) : 0;
    const v = this.isHost ? this.pack() : this.view;
    if (v && v.ph !== 'shop') I.rdy = 0;
    if (!this.isHost) { this.sendT = (this.sendT || 0) + dt; if (this.sendT > 1 / 15) { this.sendT = 0; this.flush(); } }
    if (this.isHost && this.started && !this.over) this.step(dt * (window.__mechaTS || 1));
    if (this.isHost && this.started) { this.stT = (this.stT || 0) + dt; if (this.stT > 1 / 15) { this.stT = 0; const p = this.pack(); this.net.send('st', { s: p }); this.sim.evS = []; } }
    const vv = this.isHost ? this.pack() : this.view; if (this.isHost) this.view = vv;
    this.anim(dt, vv); this.panelState(vv); this.draw(vv);
  }
  panelState(v) {
    if (!v) return;
    if (this.cmbBtn) { const rd = v.cg >= 100; this.cmbBtn.textContent = rd ? 'TIR COMBINÉ : PRÊT !' : 'TIR COMBINÉ ' + Math.round(v.cg) + '%'; this.cmbBtn.style.opacity = rd ? 1 : .6; }
    if (this.fireBtn) { const tx = v.ov > 0 ? 'BLOQUÉ' : this.myRole === 'pilot' && v.am + v.ae + v.ap < 1 ? 'SANS OBUS' : 'TIRER'; this.fireBtn.textContent = tx; this.fireBtn.style.whiteSpace = 'nowrap'; this.fireBtn.style.fontSize = tx === 'TIRER' ? '1.2em' : '.95em'; }
    if (this.claims) this.claims.forEach((b, i) => b.classList.toggle('on', v.wt === i));
    if (this.selBtn) { const sel = this.in.sel, st = [v.am, v.ae, v.ap], tx = 'TIR : ' + ['NORMAUX ', 'EXPLOSIFS ', 'PERÇANTS '][sel] + Math.floor(st[sel]); if (this.selBtn.textContent !== tx) this.selBtn.textContent = tx; this.selBtn.classList.toggle('on', sel === 0 && v.ae + v.ap > 0 && Math.floor(performance.now() / 400) % 2 === 0); }
    if (this.actBtn) { const c = this.ctxOf(v), tx = v.ph === 'shop' ? 'ACTION' : c.label; if (this.actBtn.textContent !== tx) { this.actBtn.textContent = tx; this.actBtn.style.fontSize = tx.length > 12 ? '.82em' : '1.1em'; } this.actBtn.style.opacity = c.on ? 1 : .55; }
    if (v.ph === 'shop') this.shopUI(v); else if (this.shopEl) { this.shopEl = null; this.shopKey = ''; this.clearMessage(); }
  }

  /* ---------- simulation (téléphone de l'hôte) ---------- */
  ev(n, x, y, d) { const e = [n, Math.round(x || 0), Math.round(y || 0), d || 0]; this.sim.evS.push(e); this.onEv(e); }
  startWave() {
    const s = this.sim, w = ++s.wave, boss = w % 5 === 0; s.q = []; s.nid = s.nid || 1;
    const unl = []; for (let k = 0; k < 8; k++) if (UNLOCK[k] <= w) unl.push(k);
    const n = boss ? 5 + Math.floor(w / 2) : Math.min(60, 12 + 3 * (w - 1));
    for (let i = 0; i < n; i++) { const r = Math.random(); s.q.push(unl[Math.min(unl.length - 1, Math.floor((r * r * .6 + r * .4) * unl.length * 1.25))] ?? unl[0]); }
    s.q = s.q.map(k => (Math.random() < .5 ? unl[Math.floor(Math.random() * unl.length)] : k));
    // rythme de la vague : quelques ennemis isolés, puis un petit groupe serré (pression), puis une respiration. qd[i] = [attente avant l'ennemi i, centre du groupe ou -1]
    const base = Math.max(.75, 1.75 - .05 * w) * (boss ? 1.6 : 1); s.qd = [];
    while (s.qd.length < n) {
      for (let k = 2 + Math.floor(Math.random() * 3); k > 0 && s.qd.length < n; k--) s.qd.push([base * rnd(.8, 1.2), -1]);
      const gx = rnd(70, W - 70), gn = Math.min(6, 3 + Math.floor(Math.random() * (1 + w / 4)));
      for (let k = 0; k < gn && s.qd.length < n; k++) s.qd.push([k ? rnd(.3, .45) : base, gx]);
      if (s.qd.length < n) s.qd.push([rnd(2.8, 4.2), -1]);                     // respiration après le groupe
    }
    s.qd[0] = [1.2, -1];
    s.qT = 1.2; s.phase = boss ? 'warn' : 'play'; s.pt = boss ? 3.4 : 0; s.ra = s.rb = 0; s.toast = boss ? 'Un boss arrive !' : 'Vague ' + w; s.toastT = 2.4; if (boss) { this.ev('bell', 0, 0); }
    else this.ev('wave', 0, 0);
  }
  mkEnemy(k, x, y) {
    const s = this.sim, hs = 1 + .09 * (s.wave - 1), hp = Math.max(1, Math.round(EN[k][0] * hs));     // vagues longues : chaque ennemi durcit moins vite
    return { id: s.nid++, k, x: x ?? rnd(26, W - 26), y: y ?? FTOP - 6, hp, max: hp, t: rnd(0, 6), sh: rnd(1.2, 3), stop: rnd(120, 230), vx: Math.random() < .5 ? 30 : -30, hf: 0 };
  }
  mkBoss() {
    const s = this.sim, bi = s.bossN++, k = bi % 2, hs = (1 + .16 * (s.wave - 1)) * (1 + .22 * Math.floor(bi / 2));
    const P = (id, ox, oy, r, hp) => ({ id, ox, oy, r, hp: Math.round(hp * hs), max: Math.round(hp * hs), act: 0, hf: 0, x: 180 + ox, y: 0 + oy });
    const parts = k === 0 ? [P('ancre', -38, 39, 20, 10), P('bras', 45, 0, 18, 10), P('coeur', 6, -2, 16, 15)]
      : [P('t0', -92, 12, 17, 8), P('t1', -60, 56, 17, 8), P('t2', 60, 56, 17, 8), P('t3', 92, 12, 17, 8), P('tete', 0, -2, 30, 24)];
    s.boss = { k, x: 180, y: 20, t: 0, parts, sh: 2.5, sm: 6, zn: 3 }; this.bossActs();
    s.toast = k === 0 ? 'Le capitaine pirate géant !' : 'Le kraken des sables !'; s.toastT = 3;
  }
  bossActs() {
    const b = this.sim.boss; if (!b) return;
    if (b.k === 0) { const first = b.parts.find(p => p.hp > 0); b.parts.forEach(p => { p.act = p === first ? 1 : 0; }); }
    else { const tent = b.parts.slice(0, 4).some(p => p.hp > 0); b.parts.forEach((p, i) => { p.act = i < 4 ? (p.hp > 0 ? 1 : 0) : (tent ? 0 : 1); }); }
  }
  hurt(n, x, y) {
    const s = this.sim; if (s.phase === 'over') return;
    if (s.shT > 0) { this.ev('shb', s.x, MY); return; }
    s.hull = Math.max(0, s.hull - n); this.ev('hit', x ?? s.x, y ?? MY, n);
    if (s.hull <= 0) { s.phase = 'over'; this.sim.sc = this.score(); const p = this.pack(); this.net.send('end', { s: p }); this.endMission(p); }
  }
  score() { const s = this.sim; return s.wave * 100 + s.kills * 10 + s.goldTot; }
  dmgEnemy(e, d) { if (e.dead) return; e.hp -= d; e.hf = .12; if (e.hp <= 0) this.killEnemy(e); else this.ev('imp', e.x, e.y); }
  killEnemy(e, noGold) { const s = this.sim; e.dead = true; if (!noGold) { s.gold += EN[e.k][3]; s.goldTot += EN[e.k][3]; s.kills++; s.cg = Math.min(100, s.cg + 1.5); if (Math.random() < SCRAP_P + (e.k >= 3 ? .3 : 0)) this.dropScrap(e.x, e.y); } this.ev('kill', e.x, e.y, e.k); }
  /** La ferraille d'un ennemi détruit roule jusqu'au quai (seulement quand il y a un chargeur). */
  dropScrap(x, y) { const s = this.sim; if (this.cfg.pair !== 'pc' || s.fr.length > 14) return; s.fr.push({ x, y, tx: clamp(x + rnd(-20, 20), 64, W - 64), land: 0, age: 0, r: rnd(0, 6) }); if (!s.tips.f) { s.tips.f = 1; s.toast = 'De la ferraille ! Le chargeur la porte à la forge'; s.toastT = 2.6; } }
  dmgPart(b, p, d) {
    if (p.hp <= 0) return; if (!p.act) { this.ev('ric', p.x, p.y); return; }
    p.hp -= d; p.hf = .12; this.sim.cg = Math.min(100, this.sim.cg + .5);
    if (p.hp <= 0) { this.ev('bx', p.x, p.y, 1); this.dropScrap(p.x, p.y); this.dropScrap(p.x + 10, p.y); this.bossActs(); const s = this.sim; if (b.k === 0 ? b.parts.every(q => q.hp <= 0) : b.parts[4].hp <= 0) this.bossDead(); } else this.ev('imp', p.x, p.y);
  }
  bossDead() { const s = this.sim, b = s.boss; const g = 40 + 5 * s.wave; s.gold += g; s.goldTot += g; s.kills += 5; this.ev('bx', b.x, b.y, 2); s.toast = 'Boss vaincu ! +' + g + ' or'; s.toastT = 3; s.boss = null; s.eb = []; s.zn = []; }
  explode(x, y, R, d) {
    const s = this.sim; this.ev('bx', x, y, 0);
    for (const e of s.en) if (!e.dead && Math.hypot(e.x - x, e.y - y) < R + EN[e.k][2]) this.dmgEnemy(e, d);
    if (s.boss) for (const p of s.boss.parts) if (p.hp > 0 && Math.hypot(p.x - x, p.y - y) < R + p.r) this.dmgPart(s.boss, p, d + 1);
  }
  shootAt(x, y, sp, big, spread = 0) { const s = this.sim, dx = s.x - x, dy = MY - y, a = Math.atan2(dx, dy) + spread, n = Math.hypot(dx, dy) || 1; s.eb.push({ x, y, vx: Math.sin(a) * sp, vy: Math.cos(a) * sp, big: big ? 1 : 0 }); this.ev('foe', x, y); }

  stepLoader(dt, IB) {
    const s = this.sim, up = s.up, live = s.phase === 'play' || s.phase === 'warn';
    const lsp = 165 * (1 + .15 * up.legs); s.lx = clamp(s.lx + IB.dx * lsp * dt, 16, W - 16); s.lf = IB.dx > .1 ? 1 : IB.dx < -.1 ? -1 : 0;
    // caisses parachutées (jamais sur la forge ni sur l'établi)
    s.cT -= dt;
    if (s.cT <= 0 && s.crates.length < 3 && live) {
      s.cT = 4.6; const w = CRATE_W.slice(); w[s.want] += 30; if (s.heat > 60) w[4] += 25; if (s.hull <= 5) w[2] += 25; if (s.ammoN + s.ammoE + s.ammoP < 10) w[0] += 40;
      let r = Math.random() * w.reduce((a, b) => a + b, 0), k = 0; while (r > w[k] && k < 4) { r -= w[k]; k++; }
      const spread = [300, 160, 90][up.near], x = clamp(s.x + rnd(-spread, spread) / 2 * (up.near ? 1 : 2), 64, W - 64); s.crates.push({ x, y: FTOP, k, land: 0, age: 0 });
    }
    for (const c of s.crates) { if (!c.land) { c.y += 64 * dt; if (c.y >= LY) { c.y = LY; c.land = 1; this.ev('thud', c.x, c.y); } } else c.age += dt; }
    s.crates = s.crates.filter(c => c.age < 16);
    // ferraille : elle roule jusqu'au quai, le chargeur la ramasse en passant dessus (sac de 6), la vide dans la forge
    for (const f of s.fr) { if (!f.land) { f.y += 105 * dt; f.r += dt * 7; f.x += clamp(f.tx - f.x, -40 * dt, 40 * dt); if (f.y >= LY + 8) { f.y = LY + 8; f.x = f.tx; f.land = 1; this.ev('clink', f.x, f.y); } } else f.age += dt; }
    s.fr = s.fr.filter(f => f.age < 22);
    if (s.sa < 6) for (const f of s.fr) if (f.land && !f.gone && Math.abs(f.x - s.lx) < 15 && s.sa < 6) { f.gone = 1; s.sa++; this.ev('grab', f.x, f.y, s.sa); }
    s.fr = s.fr.filter(f => !f.gone);
    if (s.sa && Math.abs(s.lx - FX) < 26 && s.fg.n < 9) { const k = Math.min(s.sa, 9 - s.fg.n); s.fg.n += k; s.sa -= k; this.ev('depot', 17, 458, s.fg.n); }
    // caisses : ramasser, monter sous le mécha
    if (!s.carry) { const c = s.crates.find(q => q.land && Math.abs(q.x - s.lx) < 20); if (c) { s.carry = c.k + 1; s.cn = c.n || 0; s.crates.splice(s.crates.indexOf(c), 1); this.ev('pick', c.x, c.y); } }
    else if (Math.abs(s.lx - s.x) < 28) {
      s.load += dt; if (s.load > .45) {
        const k = s.carry - 1; s.carry = 0; s.load = 0; this.ev('load', s.x, MY, k);
        if (k === 0) s.ammoN = Math.min(CAPS[0], s.ammoN + (s.cn || 10)); else if (k === 1) s.ammoE = Math.min(CAPS[1], s.ammoE + 4); else if (k === 2) { s.hull = Math.min(10, s.hull + 3); this.ev('rep', s.x, MY); }
        else if (k === 3) { s.shT = 5 + 2 * up.shield; this.ev('shon', s.x, MY); } else if (k === 4) { s.heat = Math.max(0, s.heat - 60); this.ev('cool', s.x, MY); }
        else if (k === 5) { s.ammoP = Math.min(CAPS[2], s.ammoP + 8); s.toast = 'Obus perçants chargés !'; s.toastT = 1.8; } else { s.ammoE = Math.min(CAPS[1], s.ammoE + 8); s.toast = 'Explosifs chargés !'; s.toastT = 1.8; }
        s.cn = 0;
      }
    } else s.load = Math.max(0, s.load - dt * 2);
    // bouton d'action : ce qu'il fait dépend de l'endroit (même calcul que l'étiquette du bouton)
    const taps = IB.act || 0, good = IB.hq || 0; IB.act = 0; IB.hq = 0;
    const cx = loaderCtx({ lx: s.lx, x: s.x, ca: s.carry, fn: s.fg.n, wk: s.wk, ps: s.ps.map(p => [p.x]), hull: s.hull });
    if (taps && live) {
      if (cx.id === 'cle') {
        this.ev('cle', s.lx, LY); let best = null; for (const p of s.ps) if (Math.abs(p.x - s.lx) < 40 && (!best || Math.abs(p.x - s.lx) < Math.abs(best.x - s.lx))) best = p;
        if (best) this.squash(best);
      } else if (cx.id === 'frapper') {
        if (s.t - s.fg.last > .26) { s.fg.last = s.t; s.fg.p += good ? 25 : 9; this.ev('fg', 19, 503, good ? 1 : 0);
          if (s.fg.p >= 100) { s.fg.p = 0; s.fg.n -= 3; s.forged++; this.ev('forged', 19, 503); if (!s.carry) { s.carry = 1; s.cn = 6; } else s.crates.push({ x: 72, y: LY, k: 0, n: 6, land: 1, age: 0 }); s.toast = '6 obus forgés !'; s.toastT = 1.6; } }
      } else if (cx.id === 'poser') { s.wk.push(s.carry - 1); s.carry = 0; s.cn = 0; this.ev('pose', 344, 481); if (!s.tips.b) { s.tips.b = 1; s.toast = 'Obus + obus = perçants ; obus + explosif = explosifs'; s.toastT = 3.4; } }
      else if (cx.id === 'reprendre') { s.carry = s.wk.pop() + 1; s.cn = 0; this.ev('pick', 344, 481); }
      else if (cx.id === 'assembler') {
        if (s.t - s.wpT > .18) { s.wpT = s.t; s.wp += 34; this.ev('asm', 344, 481);
          if (s.wp >= 100) { const k = recipe(s.wk); s.wp = 0; s.wk = []; s.carry = k + 1; s.cn = 0; s.specials++; this.ev('spec', 344, 481, k); s.toast = k === 5 ? 'Obus perçants prêts : monte-les !' : 'Gros lot d\'explosifs : monte-le !'; s.toastT = 2; } }
      }
    }
    if (cx.id !== 'assembler') s.wp = Math.max(0, s.wp - 40 * dt);
    // réparation à la main : doigt appuyé sous le mécha, un point de coque toutes les 2,4 s
    s.rpOn = IB.ah && cx.id === 'reparer' && live ? 1 : 0;
    if (s.rpOn) { s.rp += dt / 2.4; if (s.rp >= 1) { s.rp = 0; s.hull = Math.min(10, s.hull + 1); this.ev('rep', s.x, MY + 30); } } else if (cx.id !== 'reparer') s.rp = 0;
    // petits scorpions voleurs : ils entrent par un bout du quai, filent vers une caisse (ou une ferraille) et repartent avec
    if (live && s.wave >= 2) {
      s.psT -= dt; const mx = Math.min(3, 1 + Math.floor(s.wave / 5));
      if (s.psT <= 0) { s.psT = rnd(12, 19) * Math.max(.6, 1 - .03 * s.wave); if (s.ps.length < mx) { const L = Math.random() < .5; s.ps.push({ id: s.nid++, x: L ? -12 : W + 12, dir: L ? 1 : -1, c: -1, cn: 0, age: 0 }); this.ev('pest', L ? 0 : W, LY);
        if (!s.tips.p) { s.tips.p = 1; s.toast = 'Un scorpion vole les caisses : passe dessus !'; s.toastT = 2.8; } } }
    }
    for (const p of s.ps) {
      p.age += dt;
      if (p.c < 0) {
        let tg = null, td = 1e9; for (const c of s.crates) if (c.land && Math.abs(c.x - p.x) < td) { td = Math.abs(c.x - p.x); tg = c; }
        for (const f of s.fr) if (f.land && Math.abs(f.x - p.x) + 30 < td) { td = Math.abs(f.x - p.x) + 30; tg = f; }
        if (tg && p.age < 16) { p.dir = tg.x >= p.x ? 1 : -1; p.x += p.dir * 42 * dt;
          if (Math.abs(tg.x - p.x) < 5) { if (s.crates.includes(tg)) { s.crates.splice(s.crates.indexOf(tg), 1); p.c = tg.k; p.cn = tg.n || 0; } else { s.fr.splice(s.fr.indexOf(tg), 1); p.c = 7; } p.dir = p.x < W / 2 ? -1 : 1; this.ev('steal', p.x, LY); } }
        else { if (p.age > 3) p.dir = p.x < W / 2 ? -1 : 1; p.x += p.dir * 42 * dt; }
      } else p.x += p.dir * 46 * dt;
      if (Math.abs(p.x - s.lx) < 13 && p.x > 0 && p.x < W) this.squash(p);
      else if ((p.x < -16 || p.x > W + 16) && p.age > 1) { p.gone = 1; if (p.c >= 0 && p.c !== 7) { s.lost++; s.toast = 'Un scorpion a volé une caisse !'; s.toastT = 2; this.ev('vol', clamp(p.x, 0, W), LY); } }
    }
    s.ps = s.ps.filter(p => !p.gone);
  }
  /** Le chargeur écrase (ou frappe) un petit scorpion : il lâche ce qu'il portait. */
  squash(p) {
    const s = this.sim; if (p.gone) return; p.gone = 1; s.gold += 1; s.goldTot += 1; this.ev('squash', p.x, LY + 4);
    if (p.c === 7) s.fr.push({ x: clamp(p.x, 64, W - 64), tx: clamp(p.x, 64, W - 64), y: LY + 8, land: 1, age: 0, r: 0 });
    else if (p.c >= 0) s.crates.push({ x: clamp(p.x, 64, W - 64), y: LY, k: p.c, n: p.cn || undefined, land: 1, age: 0 });
  }
  step(dt) {
    const s = this.sim; if (s.phase === 'over') return;
    const [IA, IB] = this.slots(), pc = this.cfg.pair === 'pc', up = s.up;
    s.t += dt; s.toastT = Math.max(0, s.toastT - dt);
    for (const I of [IA, IB]) { if (I.dx !== I.dx) I.dx = 0; I.dx = clamp(I.dx, -1, 1); }
    if (IA.cmb > 0) { s.lastA = s.t; IA.cmb = 0; } if (IB.cmb > 0) { s.lastB = s.t; IB.cmb = 0; }
    s.wa = s.t - s.lastA < .5 ? 1 : 0; s.wb = s.t - s.lastB < .5 ? 1 : 0;
    if (s.phase === 'shop') {
      s.shopT += dt; if (s.shopT > .6) { s.ra = IA.rdy ? 1 : 0; s.rb = IB.rdy ? 1 : 0; if (s.ra && s.rb) { s.shopT = 0; IA.rdy = IB.rdy = 0; this.startWave(); } }
      if (IA.pg) { s.want = IA.wt; IA.pg = 0; } return;
    }
    // ----- pilote / conducteur : déplacement du mécha (bloqué en surchauffe)
    const moveI = IA, spd = 112 * (1 + .15 * up.legs), blocked = s.ov > 0;
    s.mdx = blocked ? 0 : moveI.dx; s.x = clamp(s.x + s.mdx * spd * dt, 40, W - 40);
    if (pc) { if (IA.pg) { s.want = IA.wt; IA.pg = 0; this.ev('ping', 0, 0); } } else IA.pg = 0;
    // ----- chargeur : court sur le quai, ramasse, monte les caisses par la trappe ; ferraille, forge, établi, réparation, scorpions
    if (pc) this.stepLoader(dt, IB);
    // ----- tir : pilote (avec ses obus) ou tireur (obus à volonté, le canon chauffe)
    const FI = pc ? IA : IB;
    if (!pc) { const G = IB; if (G.ax >= 0) { const d = tlen(G.ax - s.rx, G.ay - s.ry), m = Math.min(d, 540 * dt); s.rx += (G.ax - s.rx) / d * m; s.ry += (G.ay - s.ry) / d * m; } else { s.rx += G.dx * 230 * dt; s.ry += G.dy * 190 * dt; } s.rx = clamp(s.rx, 10, W - 10); s.ry = clamp(s.ry, 70, 300); }
    s.cool = Math.max(0, s.cool - dt); s.shT = Math.max(0, s.shT - dt); s.dry = Math.max(0, s.dry - dt);
    s.pend = Math.min(2, s.pend + (FI.fire || 0)); FI.fire = 0; s.sel = pc ? clamp(IA.sel | 0, 0, 2) : 0;
    if (s.ov > 0) { s.ov -= dt; s.heat = Math.max(40, s.heat - 20 * dt); s.pend = 0; if (s.ov <= 0) { s.ov = 0; s.heat = 40; this.ev('steamend', s.x, MY); } }
    else {
      s.heat = Math.max(0, s.heat - (pc ? 12 : 19) * dt);
      if ((FI.fh || s.pend > 0) && s.cool <= 0) {
        const stock = [s.ammoN, s.ammoE, s.ammoP], order = s.sel === 1 ? [1, 0, 2] : s.sel === 2 ? [2, 0, 1] : [0, 1, 2];
        let kind = -1; if (!pc) kind = 0; else kind = order.find(k => stock[k] > 0) ?? -1;
        if (kind < 0) { if (s.dry <= 0) { s.dry = .5; this.ev('dry', s.x, MY); } }
        else {
          s.pend = Math.max(0, s.pend - 1); s.cool = pc ? .3 : .22; if (pc) { if (kind === 1) s.ammoE--; else if (kind === 2) s.ammoP--; else s.ammoN--; } s.heat += pc ? 6 : 7;
          const offs = up.canon ? [-9, 9] : [0];
          for (const o of offs) { let vx = 0, vy = -470; if (!pc) { const dx = s.rx - (s.x + o), dy = s.ry - (MY - 58), n = tlen(dx, dy); vx = dx / n * 470; vy = dy / n * 470; } s.bl.push({ x: s.x + o, y: MY - 58, vx, vy, k: kind, left: kind === 2 ? 3 : 1, hit: [] }); }
          this.ev("shot", s.x, MY - 60, kind);
          if (s.heat >= 100) { s.heat = 100; s.ov = 3; this.ev('steam', s.x, MY); }
        }
      }
    }
    // ----- tir combiné : les deux appuient à moins d'une demi-seconde d'écart
    s.cg = Math.min(100, s.cg + 3.3 * dt); s.beam = Math.max(0, s.beam - dt);
    if (s.cg >= 100 && s.lastA > 0 && s.lastB > 0 && Math.abs(s.lastA - s.lastB) <= .5) {
      s.cg = 0; s.lastA = s.lastB = -9; s.beam = .7; s.bx = s.x; this.ev('combo', s.x, MY);
      for (const e of s.en) if (!e.dead && Math.abs(e.x - s.x) < 40 + EN[e.k][2]) this.dmgEnemy(e, 9);
      if (s.boss) for (const p of s.boss.parts) if (p.hp > 0 && Math.abs(p.x - s.x) < 40 + p.r) this.dmgPart(s.boss, p, 14);
      s.eb = s.eb.filter(e => Math.abs(e.x - s.x) > 40);
    }
    // ----- vague : apparition des ennemis, boss
    if (s.phase === 'warn') { s.pt -= dt; if (s.pt <= 0) { s.phase = 'play'; this.mkBoss(); } }
    if (s.phase === 'play' || s.phase === 'warn') {
      s.qT -= dt; if (s.qT <= 0 && s.q.length && s.phase === 'play') {
        const d = s.qd.shift() || [-1, -1], k = s.q.shift(), gx = d[1], e = this.mkEnemy(k, gx >= 0 && k !== 6 ? clamp(gx + rnd(-42, 42), 26, W - 26) : undefined); if (k === 6) e.vx = e.x < 180 ? 28 : -28; s.en.push(e);
        if (gx >= 0 && s.lastG !== gx) { s.lastG = gx; this.ev('grp', gx, FTOP); }
        const nx = s.qd[0]; s.qT = nx ? nx[0] : Math.max(.55, 1.7 - .07 * s.wave);
      }
    }
    const b = s.boss;
    if (b) {
      b.t += dt; b.y = Math.min(b.k ? 160 : 150, b.y + 38 * dt); b.x = b.k === 0 ? 180 + Math.sin(b.t * .55) * 70 : 180 + Math.sin(b.t * .3) * 40;
      for (const p of b.parts) { p.x = b.x + p.ox + (b.k === 1 && p.id !== 'tete' ? Math.sin(b.t * 2.4 + p.ox) * 6 : 0); p.y = b.y + p.oy; p.hf = Math.max(0, p.hf - dt); }
      b.sh -= dt; const fast = b.t > 50 ? .6 : 1;
      if (b.sh <= 0) { b.sh = (b.k === 0 ? 3 : 4.2) * fast; if (b.k === 0) for (const sp of [-.28, 0, .28]) this.shootAt(b.x, b.y + 30, 150, 1, sp); else { this.shootAt(b.x, b.y + 20, 150, 1); } }
      if (b.k === 0) { b.sm -= dt; if (b.sm <= 0) { b.sm = 9; for (const o of [-30, 30]) s.en.push(this.mkEnemy(0, b.x + o, b.y + 40)); } }
      else { b.zn -= dt; if (b.zn <= 0) { b.zn = 3.4 * fast; const al = b.parts.slice(0, 4).filter(p => p.hp > 0), tx = al.length ? al[Math.floor(Math.random() * al.length)].x : s.x; s.zn.push({ x: tx, w: 56, t: 0, warn: 1, hit: 0 }); } }
    }
    for (const z of s.zn) { z.t += dt; if (!z.hit && z.t > z.warn && z.t < z.warn + .25 && Math.abs(s.x - z.x) < z.w / 2 + 26) { z.hit = 1; this.hurt(2, s.x, MY); } if (z.t > z.warn && z.t < z.warn + .05 && !z.fx) { z.fx = 1; this.ev('slam', z.x, 200); } }
    s.zn = s.zn.filter(z => z.t < z.warn + .6);
    // ----- ennemis
    for (const e of s.en) {
      e.t += dt; e.hf = Math.max(0, e.hf - dt); const sp = EN[e.k][1] * (1 + .03 * s.wave);
      switch (e.k) {
        case 0: e.y += sp * dt; e.x += clamp(s.x - e.x, -1, 1) * 8 * dt; break;
        case 1: if (e.y < e.stop) e.y += sp * dt; else { e.sh -= dt; e.st = (e.st || 0) + dt; if (e.sh <= 0) { e.sh = Math.max(1.4, 2.8 - s.wave * .08); this.shootAt(e.x, e.y + 12, 140, 0); } if (e.st > 8) e.stop = 999; } break;
        case 2: e.y += sp * dt; e.x += Math.sin(e.t * 3) * 38 * dt; break;
        case 3: e.y += sp * dt; break;
        case 4: e.y += sp * dt * (1 + .4 * Math.sin(e.t * 3)); e.x += Math.sin(e.t * 2.3) * 22 * dt + clamp(s.x - e.x, -1, 1) * 10 * dt; break;
        case 5: e.y += sp * dt; e.x += clamp(s.x - e.x, -1, 1) * 34 * dt; break;
        case 6: if (e.y < 112) e.y += sp * 2 * dt; else { e.y += 3 * dt; e.x += e.vx * dt; if (e.x < 44) e.vx = Math.abs(e.vx); if (e.x > W - 44) e.vx = -Math.abs(e.vx); e.sh -= dt; if (e.sh <= 0) { e.sh = 2.3; s.eb.push({ x: e.x, y: e.y + 24, vx: 0, vy: 110, big: 1 }); this.ev('foe', e.x, e.y + 24); } } break;
        default: e.y += sp * dt;
      }
      e.x = clamp(e.x, 12, W - 12);
    }
    // ----- obus du joueur
    for (const sh of s.bl) {
      sh.x += sh.vx * dt; sh.y += sh.vy * dt; if (sh.y < FTOP - 36 || sh.x < -20 || sh.x > W + 20) { sh.gone = 1; continue; }
      let hit = null;
      if (sh.k === 2) {                                       // obus perçant : 2 dégâts à chaque ennemi traversé, jusqu'à 3 ennemis
        for (const e of s.en) if (!e.dead && !sh.hit.includes(e.id) && Math.hypot(e.x - sh.x, e.y - sh.y) < EN[e.k][2] + 6) { sh.hit.push(e.id); this.dmgEnemy(e, 2); s.cg = Math.min(100, s.cg + .4); this.ev('pierce', e.x, e.y); if (sh.hit.length >= 2) s.pierced++; if (--sh.left <= 0) { sh.gone = 1; break; } }
        if (!sh.gone && s.boss) for (const p of s.boss.parts) if (p.hp > 0 && Math.hypot(p.x - sh.x, p.y - sh.y) < p.r + 5) { sh.gone = 1; this.dmgPart(s.boss, p, 3); break; }
        continue;
      }
      for (const e of s.en) if (!e.dead && Math.hypot(e.x - sh.x, e.y - sh.y) < EN[e.k][2] + 5) { hit = e; break; }
      if (hit) { sh.gone = 1; if (sh.k) { this.explode(sh.x, sh.y, 46, 3); } else this.dmgEnemy(hit, 1); s.cg = Math.min(100, s.cg + .4); continue; }
      if (s.boss) for (const p of s.boss.parts) if (p.hp > 0 && Math.hypot(p.x - sh.x, p.y - sh.y) < p.r + 5) { sh.gone = 1; if (sh.k) this.explode(sh.x, sh.y, 40, 2); else this.dmgPart(s.boss, p, 1); break; }
    }
    s.bl = s.bl.filter(q => !q.gone); s.en = s.en.filter(e => !e.dead);
    // ----- tirs et bombes ennemis
    for (const e of s.eb) {
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.y > MY - 38 && e.y < MY + 40 && Math.abs(e.x - s.x) < 32) { e.dead = 1; this.hurt(e.big ? 2 : 1, e.x, e.y); }
      else if (e.y > DOCK - 6 || e.x < -20 || e.x > W + 20) e.dead = 1;
    }
    s.eb = s.eb.filter(e => !e.dead);
    // ----- contact : les ennemis qui arrivent jusqu'au mécha frappent
    for (const e of s.en) {
      if (e.dead || s.phase === 'over') continue; const r = EN[e.k][2];
      if (e.y >= MY - 24 && Math.abs(e.x - s.x) < 46 + r * .4) { this.killEnemy(e, true); this.hurt(EN[e.k][4], e.x, e.y); }
      else if (e.y > MY + 62) { this.killEnemy(e, true); this.hurt(1, e.x, MY + 20); }
    }
    s.en = s.en.filter(e => !e.dead);
    // ----- fin de vague
    if (s.phase === 'play' && !s.q.length && !s.en.length && !s.boss) {
      s.phase = 'clear'; s.pt = 1.8; const bonus = 10 + 2 * s.wave; s.gold += bonus; s.goldTot += bonus; if (!pc) s.hull = Math.min(10, s.hull + 1);
      s.toast = 'Vague ' + s.wave + ' terminée ! +' + bonus + ' or'; s.toastT = 2.4; this.ev('wave', 0, 0);
    } else if (s.phase === 'clear') { s.pt -= dt; if (s.pt <= 0) { s.phase = 'shop'; s.shopT = 0; s.ra = s.rb = 0; IA.rdy = IB.rdy = 0; s.crates = []; s.bl = []; s.eb = []; s.ps = []; s.rp = 0; s.wp = 0; } }
    s.sc = this.score();
  }

  /* ---------- magasin ---------- */
  buy(id) {
    const s = this.sim, it = SHOP.find(i => i.id === id); if (!it || s.phase !== 'shop') return;
    const lv = id === 'repair' ? 0 : s.up[id]; if (lv >= it.max) return; const c = it.cost(lv); if (s.gold < c) return;
    s.gold -= c; if (id === 'repair') s.hull = Math.min(10, s.hull + 3); else s.up[id]++; this.ev('buy', 0, 0);
  }
  shopUI(v) {
    const key = [v.go, JSON.stringify(v.up), v.ra, v.rb, v.w, v.hull, this.in.rdy].join('|'); if (this.shopEl && this.shopKey === key) return; this.shopKey = key;
    const mine = this.isHost ? this.sim.ra : 0, pc = this.cfg.pair === 'pc';
    const me = this.in.rdy, other = this.isHost ? (this.slots()[0] === this.in ? v.rb : v.ra) : 0;
    const btns = SHOP.filter(i => !i.pc || pc).map(i => {
      const lv = i.id === 'repair' ? 0 : v.up[i.id], full = lv >= i.max, c = i.cost(lv), ok = !full && v.go >= c && !(i.id === 'repair' && v.hull >= 10);
      return { label: i.name + (i.id === 'repair' ? '' : ' (' + lv + '/' + i.max + ')') + (full ? ' : au maximum' : ' : ' + c + ' or'), cls: ok ? 'sec' : 'sec off', attrs: { 'data-buy': i.id }, onclick: () => { if (ok) { if (this.isHost) this.buy(i.id); else this.net.send('buy', { id: i.id }); this.s.sfx('ok'); } } };
    });
    btns.push({ label: me ? 'J\'attends l\'autre… (annuler)' : 'Prêt pour la vague ' + (v.w + 1), attrs: { 'data-act': 'ready' }, onclick: () => { this.in.rdy = me ? 0 : 1; this.flush(); this.shopKey = ''; } });
    this.message('Magasin du mécha', 'Or : ' + v.go + '. Achetez ensemble, puis chacun appuie sur Prêt.\n' + SHOP.filter(i => !i.pc || pc).map(i => i.name + ' : ' + i.txt).join('\n'), btns);
    const p = this.msg.querySelector('p'); if (p) { p.style.whiteSpace = 'pre-line'; p.style.fontSize = '.82em'; } this.shopEl = this.msg;
  }

  pack() {
    const s = this.sim, r = Math.round, b = s.boss;
    return { ph: s.phase, pt: s.pt, w: s.wave, x: r(s.x), mdx: s.mdx || 0, hull: s.hull, heat: Math.round(s.heat), ov: s.ov, am: s.ammoN, ae: s.ammoE, sh: s.shT, go: s.gold, up: s.up, kills: s.kills, sc: this.score(), wt: s.want, lx: r(s.lx), lf: s.lf, ca: s.carry, ld: s.load,
      cr: s.crates.map(c => [r(c.x), r(c.y), c.k, c.land, Math.round(c.age)]), en: s.en.map(e => [e.k, r(e.x), r(e.y), e.hp, e.max, e.id, e.hf > 0 ? 1 : 0]), bl: s.bl.map(q => [r(q.x), r(q.y), r(q.vx), r(q.vy), q.k]), eb: s.eb.map(e => [r(e.x), r(e.y), r(e.vx), r(e.vy), e.big]),
      zn: s.zn.map(z => [r(z.x), z.w, +z.t.toFixed(2), z.warn]), bo: b ? { k: b.k, x: r(b.x), y: r(b.y), parts: b.parts.map(p => ({ id: p.id, x: r(p.x), y: r(p.y), r: p.r, hp: p.hp, max: p.max, act: p.act, hf: p.hf > 0 ? 1 : 0 })) } : null,
      tm: +s.t.toFixed(2), ap: s.ammoP, sel: s.sel, sa: s.sa, fg: [s.fg.n, r(s.fg.p)], wk: s.wk, wp: r(s.wp), rp: +s.rp.toFixed(2), rpo: s.rpOn,
      fr: s.fr.map(f => [r(f.x), r(f.y), f.land, r(f.age), +f.r.toFixed(1)]), ps: s.ps.map(p => [r(p.x), p.dir, p.c]),
      rx: r(s.rx), ry: r(s.ry), cg: s.cg, bm: s.beam, bx: r(s.bx), wa: s.wa, wb: s.wb, ra: s.ra, rb: s.rb, ts: s.toast, tt: s.toastT, ev: s.evS, cfg: this.cfg, kills2: s.kills };
  }

  /* ---------- fin ---------- */
  endMission(v) {
    if (this.over) return; this.over = true; boom.big(this.s); this.s.vibrate(300); this.clearMessage();
    const best = +store.get(BEST, 0) || 0, sc = v.sc, rec = sc > best; if (rec) store.set(BEST, sc);
    this.message('Mécha détruit !', 'Vague atteinte : ' + v.w + '\nEnnemis détruits : ' + v.kills + '\nOr gagné : ' + (v.sc - v.w * 100 - v.kills * 10) + '\nScore de l\'équipe : ' + sc + (rec ? '\nNouveau record !' : '\nMeilleur score : ' + best), [
      { label: 'Rejouer', onclick: () => this.askReplay() }, { label: 'Menu des jeux', cls: 'sec', onclick: () => this.ctx.exit() }]);
    const p = this.msg.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line';
    this.ctx.tts && this.ctx.tts.speak('Le mécha est détruit. Vague ' + v.w + '.');
  }

  /* ---------- effets (les deux téléphones) : sons, vibrations, particules ---------- */
  onView(v) { for (const e of v.ev || []) this.onEv(e); }
  onEv(e) {
    const [n, x, y, d] = e, s = this.s, shooter = this.myRole === 'pilot' || this.myRole === 'gun', P = this.parts, now = performance.now();
    const burst = (k, cnt, sp, life, r, col) => { for (let i = 0; i < cnt && P.length < 220; i++) { const a = Math.random() * 6.283, v2 = sp * (.3 + Math.random()); P.push({ k, x, y, vx: Math.cos(a) * v2, vy: Math.sin(a) * v2, life, max: life, r: r * (.6 + Math.random() * .8), col }); } };
    if (n === 'shot') { s.vibrate(12); if (now - (this.lsh || 0) > 90) { this.lsh = now; if (d) boom.big(s); else boom.shot(s); } this.fireT = now; P.push({ k: 'flash', x, y: y - 4, vx: 0, vy: 0, life: .12, max: .12, r: 16 }); for (let i = 0; i < 3; i++) P.push({ k: 'smoke', x: x + rnd(-3, 3), y, vx: rnd(-14, 14), vy: rnd(-30, -5), life: .6, max: .6, r: rnd(4, 7) }); }
    else if (n === 'kill') { if (now - this.lastK > 70) { this.lastK = now; boom.crack(s); } P.push({ k: 'fire', x, y, vx: 0, vy: 0, life: .45, max: .45, r: 22 + d * 1.5 }); burst('sand', 9, 110, .7, 4); burst('ember', 5, 90, .5, 2.4); P.push({ k: 'ring', x, y, vx: 0, vy: 0, life: .5, max: .5, r: 28 }); }
    else if (n === 'bx') { boom.big(s); s.vibrate(60); this.shake = Math.max(this.shake, d === 2 ? 14 : 7); P.push({ k: 'fire', x, y, vx: 0, vy: 0, life: .6, max: .6, r: 40 + d * 14 }); burst('sand', 18, 170, .9, 5); burst('ember', 9, 130, .7, 3); P.push({ k: 'ring', x, y, vx: 0, vy: 0, life: .7, max: .7, r: 56 + d * 20 }); }
    else if (n === 'imp') { burst('sand', 4, 70, .35, 2.4); P.push({ k: 'flash', x, y, vx: 0, vy: 0, life: .1, max: .1, r: 9 }); }
    else if (n === 'ric') { s.beep(1400, 40, 'square', .06); burst('spark', 5, 150, .25, 1.6); }
    else if (n === 'hit') { boom.thud(s); s.vibrate(150); this.shake = Math.max(this.shake, 9); this.flash = .35; burst('ember', 8, 120, .5, 2.4); P.push({ k: 'fire', x, y, vx: 0, vy: 0, life: .4, max: .4, r: 22 }); }
    else if (n === 'shb') { s.beep(520, 80, 'triangle', .12); P.push({ k: 'ring', x, y: MY, vx: 0, vy: 0, life: .35, max: .35, r: 60 }); }
    else if (n === 'steam') { this.steamUntil = now + 3000; s.whoosh(1500, 3000, 700, .16); s.vibrate(80); burst('steam', 14, 60, 1.1, 9); }
    else if (n === 'steamend') { s.beep(300, 120, 'triangle', .1); }
    else if (n === 'bell') { for (let i = 0; i < 3; i++) setTimeout(() => { if (this.alive) { s.beep(1180, 380, 'sine', .22); s.beep(1770, 300, 'sine', .08); } }, i * 600); s.vibrate(200); this.shake = 4; }
    else if (n === 'combo') { boom.big(s); s.whoosh(700, 300, 2600, .22); s.vibrate(180); this.shake = 12; }
    else if (n === 'load') { s.sfx('ok'); s.vibrate(25); P.push({ k: 'steam', x, y: y + 30, vx: 0, vy: -20, life: .7, max: .7, r: 12 }); this.loadFx = { t: now, k: d }; }
    else if (n === 'pick') { s.beep(520, 60, 'triangle', .12); }
    else if (n === 'thud') { s.beep(110, 90, 'triangle', .14); burst('sand', 4, 50, .5, 3); }
    else if (n === 'shon') { s.whoosh(500, 500, 2200, .16); } else if (n === 'rep') { s.beep(780, 90, 'triangle', .14); s.beep(1040, 120, 'triangle', .1); s.vibrate(30); P.push({ k: 'ring', x, y, vx: 0, vy: 0, life: .5, max: .5, r: 34 }); burst('spark', 6, 80, .35, 1.6); } else if (n === 'cool') { s.whoosh(600, 1800, 600, .14); burst('steam', 8, 50, .9, 8); }
    else if (n === 'dry') { s.beep(180, 60, 'square', .08); } else if (n === 'ping') { s.beep(880, 70, 'triangle', .14); }
    else if (n === 'wave') { s.beep(660, 120, 'triangle', .14); } else if (n === 'buy') { s.beep(990, 90, 'triangle', .12); }
    else if (n === 'grp') { s.beep(95, 130, 'sawtooth', .1); setTimeout(() => this.alive && s.beep(95, 130, 'sawtooth', .1), 160); }
    else if (n === 'clink') { s.beep(1250, 25, 'square', .025); }
    else if (n === 'grab') { s.beep(1000 + d * 90, 45, 'triangle', .1); if (this.myRole === 'loader') s.vibrate(8); P.push({ k: 'ring', x, y, vx: 0, vy: 0, life: .3, max: .3, r: 16 }); }
    else if (n === 'depot') { s.beep(420, 90, 'triangle', .12); burst('ember', 8, 60, .6, 2.2); }
    else if (n === 'fg') { if (this.myRole !== 'loader') { if (d) { s.beep(1320, 70, 'triangle', .12); } else s.beep(240, 60, 'square', .05); this.hitFx = { t: now, good: !!d }; burst('ember', d ? 8 : 3, 70, .4, 2); } }
    else if (n === 'forged') { s.sfx('ok'); s.vibrate(40); burst('ember', 14, 110, .7, 2.6); burst('steam', 6, 40, .9, 7); P.push({ k: 'ring', x, y, vx: 0, vy: 0, life: .6, max: .6, r: 40 }); }
    else if (n === 'pose') { s.beep(160, 80, 'triangle', .14); burst('sand', 4, 40, .4, 2.5); }
    else if (n === 'asm') { s.beep(1500, 35, 'square', .05); s.beep(1100, 35, 'square', .04); burst('spark', 4, 90, .25, 1.6); }
    else if (n === 'spec') { s.sfx('ok'); s.vibrate(50); burst('spark', 12, 120, .5, 1.8); P.push({ k: 'ring', x, y, vx: 0, vy: 0, life: .6, max: .6, r: 38 }); }
    else if (n === 'pest') { s.beep(1800, 30, 'square', .04); setTimeout(() => this.alive && s.beep(1900, 30, 'square', .04), 90); }
    else if (n === 'steal') { s.beep(500, 120, 'triangle', .1); s.beep(380, 120, 'triangle', .06); }
    else if (n === 'vol') { s.beep(220, 260, 'sawtooth', .1); if (this.myRole === 'loader') s.vibrate(90); }
    else if (n === 'squash') { boom.crack(s); s.vibrate(30); burst('sand', 8, 80, .5, 3); burst('spark', 5, 100, .3, 1.6); }
    else if (n === 'cle') { if (this.myRole !== 'loader') { this.swing = now; s.whoosh(900, 160, 400, .06); } }
    else if (n === 'pierce') { s.beep(1700, 40, 'triangle', .07); burst('spark', 6, 140, .3, 1.8); }
    else if (n === 'foe') { s.beep(150, 70, 'sawtooth', .06); } else if (n === 'slam') { boom.thud(s); burst('sand', 14, 120, .8, 5); this.shake = 8; }
  }
  anim(dt, v) {
    if (!v) return; const P = this.parts, now = performance.now();
    const px = this.pxm == null ? v.x : this.pxm; this.walking = Math.abs(v.x - px) > .15 || (v.mdx && v.ov <= 0 && Math.abs(v.x - px) > 0); this.pxm = v.x; this.mdir = v.x - px;
    if (this.walking) { this.mph += dt * 9; this.stepT -= dt; if (this.stepT <= 0) { this.stepT = .36; this.s.beep(62, 80, 'triangle', .2); if (this.parts.length < 200) P.push({ k: 'sand', x: v.x + rnd(-24, 24), y: MY + 38, vx: rnd(-12, 12), vy: rnd(10, 30), life: .5, max: .5, r: 3 }); } }
    const lw = v.lf !== 0; if (lw) this.lph += dt * 14; const ta = v.lf * Math.PI / 2; this.lfa += (ta - this.lfa) * Math.min(1, dt * 14);
    // fumée des cheminées (monte vers nous : grossit et s'éclaircit) ; vapeur forte en surchauffe
    this.smokeT -= dt; if (this.smokeT <= 0 && P.length < 200) { this.smokeT = v.ov > 0 ? .05 : v.hull <= 3 ? .1 : .16; for (const sx of [-1, 1]) P.push({ k: v.hull <= 3 ? 'dark' : 'smoke', x: v.x + sx * (A.hasImg('mecha_repos') ? 11 : 16), y: MY + (A.hasImg('mecha_repos') ? -22 : 36), vx: sx * rnd(2, 12), vy: rnd(8, 22), life: 1, max: 1, r: rnd(4, 7) }); }
    for (const q of P) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.k === 'sand') { q.vx *= .94; q.vy *= .94; } }
    this.parts = P.filter(q => q.life > 0); this.shake = Math.max(0, this.shake - dt * 30); this.flash = Math.max(0, this.flash - dt);
    if (this.hudEl) { const sp = this.hudEl.children; sp[0].textContent = 'Vague ' + v.w; sp[1].textContent = 'Score : ' + v.sc; sp[2].textContent = 'Or : ' + v.go; }
    if (this.prevSh !== undefined && !this.prevSh && v.sh > 0) { /* bouclier posé */ } this.prevSh = v.sh > 0;
  }

  /* ---------- dessin ---------- */
  txt(g, t, x, y, size, col, al) { g.font = 'bold ' + size + 'px sans-serif'; g.textAlign = al || 'left'; g.lineWidth = 3; g.strokeStyle = '#2a170aee'; g.lineJoin = 'round'; g.strokeText(t, x, y); g.fillStyle = col || '#fff6dc'; g.fillText(t, x, y); g.textAlign = 'left'; }
  bar(g, x, y, w, hh, f, c0, c1, label) {
    g.fillStyle = '#1b1109'; this.rrect(g, x - 2, y - 2, w + 4, hh + 4, 5); g.fill();
    const q = g.createLinearGradient(0, y, 0, y + hh); q.addColorStop(0, c0); q.addColorStop(1, c1); g.fillStyle = q; this.rrect(g, x, y, Math.max(0, w * clamp(f, 0, 1)), hh, 3); if (f > .01) g.fill();
    g.strokeStyle = '#d98b3a'; g.lineWidth = 1.6; this.rrect(g, x - 2, y - 2, w + 4, hh + 4, 5); g.stroke();
    this.txt(g, label, x + 5, y + hh - 3, 10.5);
  }
  rrect(g, x, y, w, h2, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h2, r); g.arcTo(x + w, y + h2, x, y + h2, r); g.arcTo(x, y + h2, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  draw(v) {
    if (!this.cv.width) return; this.begin(); const g = this.g, now = performance.now(), t = now / 1000;
    if (this.shake > .5) g.translate(rnd(-1, 1) * this.shake * .4, rnd(-1, 1) * this.shake * .4);
    A.drawSand(g, t);
    if (!v) { this.endDraw(); return; }
    A.drawDock(g, t, v.x, v.ld);
    // zones d'attaque du kraken
    for (const z of v.zn) { const a = z[2] < z[3] ? .25 + .2 * Math.sin(t * 16) : Math.max(0, .5 - (z[2] - z[3]) * 1.2); if (z[2] < z[3]) { g.fillStyle = 'rgba(200,40,20,' + a + ')'; g.fillRect(z[0] - z[1] / 2, FTOP, z[1], DOCK - FTOP); g.fillStyle = 'rgba(255,200,60,' + a + ')'; for (let y = FTOP; y < DOCK; y += 22) g.fillRect(z[0] - z[1] / 2, y, z[1], 5); } else { g.fillStyle = 'rgba(110,70,30,' + a + ')'; g.fillRect(z[0] - z[1] / 2, FTOP, z[1], DOCK - FTOP); } }
    // forge, établi, ferraille, petits scorpions (seulement avec un chargeur)
    const pc = this.cfg.pair === 'pc';
    if (pc) {
      A.drawForge(g, t, { n: v.fg[0], p: v.fg[1] / 100, beat: this.beatPh(v), near: Math.abs(v.lx - FX) < 26 || this.myRole === 'loader' }); A.drawBench(g, t, v.wk, v.wp / 100);
      const hf = this.hitFx; if (hf && now - hf.t < 220) { const a = 1 - (now - hf.t) / 220; g.globalAlpha = a; g.fillStyle = hf.good ? '#fff6c0' : '#9a9a9a'; g.beginPath(); g.arc(19, 503, (hf.good ? 16 : 8) * (1.2 - a * .4), 0, 6.283); g.fill(); g.globalAlpha = 1; }
      for (const f of v.fr) { if (f[3] > 18 && Math.floor(t * 6) % 2) continue; A.drawScrap(g, f[0], f[1], f[4], .95); }
    }
    for (const c of v.cr) if (c[3]) { const blink = c[4] > 12 && Math.floor(t * 6) % 2; if (blink) continue; if (v.wt === c[2] && this.cfg.pair === 'pc') { g.globalAlpha = .5 + .3 * Math.sin(t * 6); g.strokeStyle = '#ffe070'; g.lineWidth = 2.5; g.beginPath(); g.arc(c[0], c[1], 20, 0, 6.283); g.stroke(); g.globalAlpha = 1; } A.drawCrate(g, c[2], c[0], c[1], 1, t); }
    // chargeur
    const carry = v.ca, ly = v.rpo ? LY - 34 : LY;
    if (pc) for (const p of v.ps) { A.drawPest(g, p[0], LY + 4, p[1], p[2] === 7 ? -1 : p[2], t); if (p[2] === 7) A.drawScrap(g, p[0] + p[1] * 12, LY + 4, t * 3, .8); }
    A.drawLoader(g, v.lx, ly, { ph: this.lph, run: v.lf !== 0, face: pc ? this.lfa : Math.sin(t) * .3, carry, t, loading: v.ld > .05 });
    if (pc) {
      for (let i = 0; i < v.sa; i++) A.drawScrap(g, v.lx - 13 - (i % 2) * 6, ly + 10 - Math.floor(i / 2) * 6, i * 1.7, .5);          // sac de ferraille dans le dos
      if (v.rpo || v.rp > 0) { A.drawWrench(g, v.lx + 9, ly - 14, Math.sin(t * 14) * .7, 1); g.strokeStyle = '#7ddc6b'; g.lineWidth = 4; g.beginPath(); g.arc(v.lx, ly - 4, 20, -Math.PI / 2, -Math.PI / 2 + v.rp * 6.283); g.stroke(); g.strokeStyle = 'rgba(30,17,9,.5)'; g.lineWidth = 1; g.beginPath(); g.arc(v.lx, ly - 4, 20, 0, 6.283); g.stroke(); if (Math.random() < .3) this.parts.push({ k: 'spark', x: v.x + rnd(-20, 20), y: MY + 40, vx: rnd(-60, 60), vy: rnd(-60, 0), life: .25, max: .25, r: 1 }); }
      const sw = this.swing ? (now - this.swing) / 240 : 2; if (sw < 1) { const dir = this.lfa >= 0 ? 1 : -1, a = -1.4 + sw * 2.8; A.drawWrench(g, v.lx + Math.cos(a) * 16 * dir, ly - 6 + Math.sin(a) * 16, a * dir + Math.PI / 2, 1.2); g.globalAlpha = (1 - sw) * .6; g.strokeStyle = '#fff6dc'; g.lineWidth = 2; g.beginPath(); g.arc(v.lx, ly - 6, 22, -1.4, -1.4 + sw * 2.8); g.stroke(); g.globalAlpha = 1; }
    }
    // ennemis (du haut vers le bas pour que les plus proches soient dessus)
    const en = v.en.slice().sort((a, b) => a[2] - b[2]);
    for (const e of en) { A.drawEnemy(g, e[0], e[1], e[2], { ph: t + e[5] * .7, hit: e[6], id: e[5] }); if (e[3] < e[4] && e[4] >= 4) { const w = 26, f = e[3] / e[4]; g.fillStyle = '#1b1109c0'; g.fillRect(e[1] - w / 2, e[2] - EN[e[0]][2] - 10, w, 4); g.fillStyle = f > .5 ? '#7ddc6b' : f > .25 ? '#ffb020' : '#ff5470'; g.fillRect(e[1] - w / 2 + .5, e[2] - EN[e[0]][2] - 9.5, (w - 1) * f, 3); } }
    if (v.bo) A.drawBoss(g, v.bo, t);
    // mécha, bouclier
    const fireK = Math.max(0, 1 - (now - this.fireT) / 160);
    A.drawMech(g, v.x, MY, { ph: this.mph, walk: this.walking, fire: fireK, hurt: v.hull <= 3, hull: v.hull, heat: v.heat / 100, ov: v.ov, shield: v.sh > 1.2 || (v.sh > 0 && Math.floor(t * 12) % 2 === 0), twin: v.up.canon, shake: v.ov > 0 ? rnd(-1, 1) : 0 });
    if (this.flash > 0) { g.globalAlpha = this.flash * .9; g.fillStyle = '#ff5030'; g.beginPath(); g.ellipse(v.x, MY, 46, 52, 0, 0, 6.283); g.fill(); g.globalAlpha = 1; }
    if (v.sh > 0 && !(A.hasImg('mecha_bouclier') && v.hull > 3)) { const a = Math.min(1, v.sh) * (v.sh < 1.2 ? .5 + .5 * Math.sin(t * 20) : 1); g.save(); g.globalAlpha = .5 * a; const q = g.createRadialGradient(v.x, MY, 20, v.x, MY, 62); q.addColorStop(0, 'rgba(180,230,255,.05)'); q.addColorStop(.8, 'rgba(160,220,255,.5)'); q.addColorStop(1, 'rgba(255,255,255,.8)'); g.fillStyle = q; g.beginPath(); g.arc(v.x, MY, 60, 0, 6.283); g.fill(); g.globalAlpha = a; if (!A.sprite(g, 'fx_bouclier', v.x, MY - 48, 130)) { g.strokeStyle = '#eaf8ff'; g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(v.x, MY, 52 + i * 4, t * 2 + i * 2, t * 2 + i * 2 + 1.6); g.stroke(); } } g.restore(); }
    // obus
    for (const b of v.bl) A.drawShell(g, { x: b[0], y: b[1], vx: b[2], vy: b[3], k: b[4] }, t);
    for (const e of v.eb) A.drawEnemyShot(g, { x: e[0], y: e[1], vx: e[2], vy: e[3], big: e[4] }, t);
    // rayon du tir combiné
    if (v.bm > 0) { const a = Math.min(1, v.bm / .5), w = 74 * (.6 + .4 * a); const q = g.createLinearGradient(v.bx - w / 2, 0, v.bx + w / 2, 0); q.addColorStop(0, 'rgba(255,170,40,0)'); q.addColorStop(.3, 'rgba(255,220,110,' + .8 * a + ')'); q.addColorStop(.5, 'rgba(255,255,255,' + a + ')'); q.addColorStop(.7, 'rgba(255,220,110,' + .8 * a + ')'); q.addColorStop(1, 'rgba(255,170,40,0)'); g.fillStyle = q; g.fillRect(v.bx - w / 2, FTOP - 10, w, MY - 50 - FTOP + 10); for (let i = 0; i < 10; i++) { const yy = FTOP + ((t * 500 + i * 37) % (MY - 60 - FTOP)); g.fillStyle = 'rgba(255,255,255,' + .6 * a + ')'; g.fillRect(v.bx + Math.sin(i * 7 + t * 30) * w * .3, yy, 3, 14); } }
    // réticule du tireur
    if (this.cfg.pair === 'ct') {
      g.save(); g.setLineDash([4, 5]); g.strokeStyle = 'rgba(255,240,200,.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(v.x, MY - 58); g.lineTo(v.rx, v.ry); g.stroke(); g.setLineDash([]);
      const hot = v.ov > 0 || v.heat > 80, col = hot ? '#ff5030' : '#ffe070'; g.strokeStyle = col; g.lineWidth = 2.4; g.beginPath(); g.arc(v.rx, v.ry, 14, 0, 6.283); g.stroke(); g.lineWidth = 1.6; g.beginPath(); g.arc(v.rx, v.ry, 6, 0, 6.283); g.stroke();
      for (const [a, b2] of [[-22, -9], [9, 22]]) { g.beginPath(); g.moveTo(v.rx + a, v.ry); g.lineTo(v.rx + b2, v.ry); g.moveTo(v.rx, v.ry + a); g.lineTo(v.rx, v.ry + b2); g.stroke(); } g.restore();
    }
    // parachutes par-dessus tout ce qui est au sol
    for (const c of v.cr) if (!c[3]) { A.drawCrate(g, c[2], c[0], c[1], .9, t); A.drawChute(g, c[0], c[1], t); }
    // particules
    for (const q of this.parts) {
      const a = q.life / q.max, r = q.r;
      if (q.k === 'fire') { const k = 1 - a, rr = r * (.5 + k); g.globalAlpha = Math.min(1, a * 1.6); const f = g.createRadialGradient(q.x, q.y, 1, q.x, q.y, rr); f.addColorStop(0, '#fff8d0'); f.addColorStop(.35, '#ffb030'); f.addColorStop(.75, 'rgba(210,70,20,.8)'); f.addColorStop(1, 'rgba(80,30,10,0)'); g.fillStyle = f; g.beginPath(); g.arc(q.x, q.y, rr, 0, 6.283); g.fill(); g.globalAlpha = 1; }
      else if (q.k === 'ring') { g.globalAlpha = a * .7; g.strokeStyle = '#f4dcaa'; g.lineWidth = 3 * a + 1; g.beginPath(); g.arc(q.x, q.y, r * (1 - a) + 4, 0, 6.283); g.stroke(); g.globalAlpha = 1; }
      else if (q.k === 'flash') { g.globalAlpha = a; g.fillStyle = '#fff2b0'; g.beginPath(); g.arc(q.x, q.y, r, 0, 6.283); g.fill(); g.globalAlpha = 1; }
      else if (q.k === 'sand') { g.globalAlpha = a * .85; g.fillStyle = '#cfa561'; g.beginPath(); g.arc(q.x, q.y, r * (.6 + a * .6), 0, 6.283); g.fill(); g.globalAlpha = 1; }
      else if (q.k === 'ember') { g.globalAlpha = a; g.fillStyle = '#ffa030'; g.fillRect(q.x - r / 2, q.y - r / 2, r, r); g.globalAlpha = 1; }
      else if (q.k === 'spark') { g.globalAlpha = a; g.fillStyle = '#fff'; g.fillRect(q.x, q.y, 2, 2); g.globalAlpha = 1; }
      else if (q.k === 'steam' && A.hasImg('fx_vapeur')) { g.globalAlpha = a * .8; A.sprite(g, 'fx_vapeur', q.x, q.y, r * (3 - a * 1.2) + (1 - a) * 22); g.globalAlpha = 1; }
      else { const dark = q.k === 'dark', st = q.k === 'steam'; g.globalAlpha = a * (st ? .6 : .38); g.fillStyle = dark ? '#2a2420' : '#f4f1ea'; g.beginPath(); g.arc(q.x, q.y, r * (1.4 - a * .8) + (1 - a) * 6, 0, 6.283); g.fill(); g.globalAlpha = 1; }
    }
    // tableau de bord en haut
    this.hudCanvas(g, v, t);
    g.restore && 0; this.endDraw();
  }
  hudCanvas(g, v, t) {
    const pc = this.cfg.pair === 'pc';
    g.fillStyle = 'rgba(30,17,9,.78)'; g.fillRect(0, 0, W, 44); g.fillStyle = '#b87333'; g.fillRect(0, 44, W, 2.5);
    if (v.sh > 0) this.bar(g, 6, 5, 168, 14, v.hull / 10, '#9adcff', '#3a74b8', 'Coque ' + v.hull + '/10 · bouclier ' + Math.ceil(v.sh) + ' s');
    else this.bar(g, 6, 5, 168, 14, v.hull / 10, '#7ddc6b', '#2c8a3a', 'Coque ' + v.hull + '/10');
    const hot = v.ov > 0 || v.heat > 80; this.bar(g, 186, 5, 168, 14, v.heat / 100, hot ? '#ff8a60' : '#ffcf5a', hot ? '#c82a18' : '#d98b2a', v.ov > 0 ? 'BLOQUÉ ' + Math.ceil(v.ov) + ' s' : 'Pression ' + v.heat + '%');
    const rd = v.cg >= 100; this.bar(g, 6, 25, 168, 14, v.cg / 100, rd && Math.floor(t * 4) % 2 ? '#fff0a0' : '#c890ff', '#6a3a98', rd ? 'TIR COMBINÉ PRÊT' : 'Tir combiné ' + Math.round(v.cg) + '%');
    if (pc) { this.bar(g, 186, 25, 168, 14, Math.min(1, v.am / CAPS[0]), v.am < 6 && Math.floor(t * 4) % 2 ? '#ff8a60' : '#e0b050', '#8a5a1a', 'Obus ' + Math.floor(v.am) + '  Expl. ' + Math.floor(v.ae) + '  Perç. ' + Math.floor(v.ap));
      if (v.sel) { g.font = 'bold 10.5px sans-serif'; const ps = ['Obus ' + Math.floor(v.am) + '  ', 'Expl. ' + Math.floor(v.ae) + '  ', 'Perç. ' + Math.floor(v.ap)]; let x0 = 191; for (let i = 0; i < v.sel; i++) x0 += g.measureText(ps[i]).width;
        g.strokeStyle = '#ffe070'; g.lineWidth = 1.6; this.rrect(g, x0 - 3, 24, g.measureText(ps[v.sel].trim()).width + 6, 16, 4); g.stroke(); } }
    else this.bar(g, 186, 25, 168, 14, 1, '#e0b050', '#8a5a1a', 'Obus à volonté');
    if (pc) { const nm = ['un obus normal', 'un obus explosif', 'la clé de réparation', 'le bouclier de vapeur', 'un seau d\'eau'][v.wt]; this.txt(g, (this.myRole === 'loader' ? 'Le pilote réclame : ' : 'Tu réclames : ') + nm, W / 2, 62, 11.5, '#ffe58a', 'center'); }
    if (v.bo) {
      const b = v.bo, hp = b.parts.reduce((a, p) => a + Math.max(0, p.hp), 0), mx = b.parts.reduce((a, p) => a + p.max, 0), act = b.parts.find(p => p.act && p.hp > 0);
      this.bar(g, 40, 70, 280, 12, hp / mx, '#ffb070', '#b8402a', (b.k === 0 ? 'Capitaine pirate géant' : 'Kraken des sables') + (act ? ' : vise ' + PARTS[act.id] : ''));
    }
    if (v.tt > 0 && v.ts) {                                     // message du centre : sur deux lignes s'il est trop long, jamais coupé par les bords
      g.globalAlpha = Math.min(1, v.tt); g.font = 'bold 21px sans-serif'; let lines = [v.ts], sz = 21;
      if (g.measureText(v.ts).width > W - 24) { const w = v.ts.split(' '); let best = 1, bd = 1e9; for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < bd) { bd = d; best = i; } } lines = [w.slice(0, best).join(' '), w.slice(best).join(' ')]; sz = 19; g.font = 'bold 19px sans-serif'; while (sz > 12 && Math.max(...lines.map(l => g.measureText(l).width)) > W - 20) { sz--; g.font = 'bold ' + sz + 'px sans-serif'; } }
      lines.forEach((l, i) => this.txt(g, l, W / 2, 196 + (i - (lines.length - 1) / 2) * (sz + 4), sz, '#fff0b0', 'center')); g.globalAlpha = 1;
    }
  }
}

/* ---------- Rémi : il prend l'autre rôle et joue vraiment (cerveau branché ici : le jeu est un seul fichier) ---------- */
registerBrain('mecha', b => {
  let st = null, cfg = { pair: 'pc', host: 'pilot' }, tm = 0, lastSay = 0, wt = 0, pg = 0, wtT = 0, rx = 180, ry = 200, rdyT = 0, lastWave = 0, said = 0, pickT = 0, dodgeT = 0, dodgeX = 0;
  let stAt = 0, sel = 0, selT = 0, plan = null, planT = 0, tapT = 0, beatN = -1, beatGood = 1; const seen = {};
  const orig = b.send.bind(b); b.send = (t, d = {}) => { if (t === 'st') { st = d.s; stAt = performance.now(); } if (t === 'mcfg') cfg = d; orig(t, d); }; b.recv = {};
  const talk = txt => { if (tm - lastSay > 8) { lastSay = tm; b.speak(txt); } };
  const role = () => { const r = PAIRS[cfg.pair]; return cfg.host === r[0] ? r[1] : r[0]; };
  const slotA = () => PAIRS[cfg.pair][0] === role();
  b.after(1200, () => b.speak('hello'));
  b.every(66, dt => {
    tm += dt; const i = { dx: 0, dy: 0, ax: -1, ay: -1, fh: 0, fire: 0, cmb: 0, wt, pg: 0, rdy: 0, act: 0, hq: 0, ah: 0, sel };
    if (!st) { b.emit('in', { i }); return; }
    const me = role(), sk = lerp(.55, 1), x = st.x, mine = slotA() ? st.wa : st.wb, theirs = slotA() ? st.wb : st.wa;
    if (st.ph === 'shop') { rdyT += dt; i.rdy = rdyT > 2.5 ? 1 : 0; b.emit('in', { i }); return; } rdyT = 0;
    if (st.w > lastWave) { lastWave = st.w; if (st.w > 1) talk('Vague ' + st.w + ' ! On tient bon.'); }
    if (st.ph === 'warn') talk('Un boss arrive, attention !');
    // cibles : ennemis (les plus proches du mécha d'abord) et parties de boss à viser
    const T = []; for (const e of st.en) if (e[2] > 40) T.push({ x: e[1], y: e[2], w: e[0] === 7 ? 3 : e[0] === 3 ? 2 : e[0] === 6 ? 1.5 : 1, k: e[0] });
    if (st.bo) for (const p of st.bo.parts) if (p.act && p.hp > 0) T.push({ x: p.x, y: p.y, w: 6, boss: 1 });
    T.sort((p, q) => (q.y * q.w) - (p.y * p.w)); const best = T[0];
    const danger = st.eb.filter(e => e[1] > 270 && Math.abs(e[0] - x) < 44).concat(st.zn.filter(z => Math.abs(z[0] - x) < z[1] / 2 + 36 && z[2] < z[3] + .2).map(z => [z[0], 0]))[0];
    const goTo = (tx, cur, max = 1) => { const d = tx - cur; return Math.abs(d) < 7 ? 0 : Math.sign(d) * Math.min(max, Math.abs(d) / 26) * sk; };
    const moveMech = () => { if (danger && Math.random() < lerp(.25, .95)) { dodgeT = .5; dodgeX = clamp(danger[0] + (x >= danger[0] ? 70 : -70), 44, 316); } dodgeT -= dt; if (dodgeT > 0) return goTo(dodgeX, x); return best ? goTo(best.x, x) : goTo(180, x, .5); };
    // tir combiné : si l'autre a appuyé, j'appuie tout de suite ; sinon je préviens quand c'est prêt
    if (st.cg >= 100) { if (theirs && !mine && Math.random() < lerp(.4, .9)) i.cmb = 1; else if (!theirs && tm - said > 12) { said = tm; talk('Tir combiné prêt ! Appuie quand tu veux, j\'appuie juste après.'); } }
    if (st.ov > 0 && tm - lastSay > 6) talk('Ça chauffe ! Le mécha est bloqué.');
    if (me === 'pilot') {
      i.dx = moveMech();
      // je laisse le chargeur travailler : immobile quand il répare sous moi, je vais à sa rencontre quand il monte une caisse
      if (!danger && st.rpo && (!best || Math.abs(best.x - x) < 40) && Math.random() < lerp(.5, 1)) i.dx = 0;
      else if (!danger && st.ca && Math.abs(st.lx - x) < 90 && Math.random() < lerp(.2, .8)) i.dx = goTo(st.lx, x, .7);
      // quels obus : perçants quand les ennemis sont en file devant moi, explosifs sur un groupe, normaux sinon
      selT -= dt; if (selT <= 0) { selT = lerp(1.6, .6);
        const col = T.filter(p => Math.abs(p.x - x) < 18).length, clumpB = best ? T.filter(p => Math.hypot(p.x - best.x, p.y - best.y) < 55).length : 0, smart = Math.random() < lerp(.35, 1);
        sel = !smart ? (st.am > 0 ? 0 : st.ae > 0 ? 1 : 2) : best && best.boss ? (st.ap > 0 ? 2 : st.ae > 0 ? 1 : 0) : col >= 2 && st.ap > 0 ? 2 : clumpB >= 3 && st.ae > 0 ? 1 : st.am > 0 ? 0 : st.ap > 0 ? 2 : 1; i.sel = sel; }
      const ammo = st.am + st.ae + st.ap, cool = st.heat < lerp(58, 84) && st.ov <= 0;
      if (best && Math.abs(best.x - x) < lerp(12, 20) + (best.boss ? 14 : 0) && cool && ammo > 0 && Math.random() < lerp(.7, 1)) i.fh = 1;
      // je réclame ce qu'il me faut (pas plus d'une fois toutes les 4 s)
      wtT -= dt; if (wtT <= 0) {
        const clump = T.filter(p => p.y > 120).length; let w = 0;
        if (st.am < 3) w = 0; else if (st.hull <= 4) w = 2; else if (st.heat > 72) w = 4; else if (st.ae < 1 && clump >= 4) w = 1; else if (st.hull <= 7 && !st.sh) w = 3; else if (st.ae >= 1 && clump >= 4) w = 1; else w = st.am < 6 ? 0 : (st.heat > 55 ? 4 : 0);
        if (w !== wt) { wt = w; i.wt = w; i.pg = 1; wtT = 4; } else wtT = 1;
      }
    } else if (me === 'drive') {
      i.dx = moveMech();
    } else if (me === 'gun') {
      const spd = lerp(170, 520) * dt * 2.4;
      if (best) { const tx = best.x, ty = Math.min(300, Math.max(70, best.y)), d = Math.hypot(tx - rx, ty - ry), m = Math.min(d, spd); if (d > 1) { rx += (tx - rx) / d * m; ry += (ty - ry) / d * m; }
        const aimed = Math.hypot(tx - rx, ty - ry) < lerp(18, 9) + (best.boss ? 12 : 0); if (aimed && st.heat < lerp(62, 88) && st.ov <= 0 && Math.random() < lerp(.75, 1)) i.fh = 1; }
      else { rx += (180 - rx) * .1; ry += (180 - ry) * .1; }
      i.ax = rx; i.ay = ry;
    } else if (me === 'loader') {
      // Rémi chargeur : il choisit à chaque instant la tâche la plus utile (scorpion, caisse, forge, établi, réparation), plus ou moins bien selon son niveau
      const lx = st.lx, ca = st.ca, fn = st.fg[0], am = st.am, wk = st.wk, rc = recipe(wk), lvl = lerp(0, 1);
      const tmNow = st.tm + Math.min(.25, (performance.now() - stAt) / 1000) * (window.__mechaTS || 1);
      planT -= dt;
      if (planT <= 0 || !plan) {
        planT = lerp(.7, .2); const C = [], cost = tx => Math.abs(tx - lx) / 150;
        for (const p of st.ps) { if (p[0] < -8 || p[0] > W + 8) continue; const k = 'p' + Math.round(p[0] / 40) + p[1]; if (seen[k] == null) seen[k] = Math.random() < lerp(.55, 1); if (seen[k]) C.push({ id: 'pest', x: p[0], v: (p[2] >= 0 && p[2] !== 7 ? 10 : 6.5) - cost(p[0]) * .5, a: 'cle' }); }
        const sc = k => (st.wt === k ? 5 : 0) + (k === 0 ? (am < 6 ? 6 : am < 15 ? 2.5 : .6) : k === 1 ? (st.ae < 1 ? 2.2 : .8) : k === 2 ? (st.hull <= 3 ? 8 : st.hull <= 6 ? 3.5 : st.hull < 10 ? .5 : -9) : k === 3 ? (st.sh <= 0 && st.en.some(e => e[2] > 250) ? 2.5 : .5) : (st.heat > 70 ? 7 : st.heat > 45 ? 2 : -2));
        if (!ca) for (const c of st.cr) if (c[3] || c[1] > 380) C.push({ id: 'cr' + c[0], x: c[0], v: sc(c[2]) + 2 - cost(c[0]) - (c[3] && c[4] > 12 ? 2 : 0) });
        if (ca) {
          const k = ca - 1; C.push({ id: 'load', x, v: 4 + (k === 0 && am < 6 ? 4 : 0) + (k === 2 && st.hull <= 4 ? 4 : 0) + (k === 4 && st.heat > 70 ? 4 : 0) + (k >= 5 ? 3 : 0) - cost(x) });
          const benchOK = lvl > .2 && Math.random() < lerp(.2, 1) && (am >= 10 || (wk.length === 1 && am >= 4));     // aux bas niveaux, Rémi oublie l'établi
          if (benchOK && wk.length < 2 && ((k === 0 && (!wk.length || wk[0] <= 1)) || (k === 1 && wk.length === 1 && wk[0] === 0))) C.push({ id: 'pose', x: EX, v: (wk.length ? 7.5 : 5.5) - cost(EX) * .5, a: 'tap' });
        } else {
          if (rc >= 0) C.push({ id: 'asm', x: EX, v: 7 - cost(EX), a: 'tap' });
          else if (wk.length && (wk.length === 2 || wk[0] > 1 || am < 6)) C.push({ id: 'rep', x: EX, v: (am < 6 ? 6 : 3) - cost(EX), a: 'tap' });
          if (st.hull < 10) C.push({ id: 'fix', x, v: (st.hull <= 3 ? 8.5 : st.hull <= 6 ? 4.5 : st.hull <= 8 ? 1.4 : .6) - (st.cr.some(c => c[2] === 2) ? 1.5 : 0) - cost(x), a: 'hold' });
        }
        if (fn >= 3) C.push({ id: 'forge', x: FX, v: (am < 8 ? 7.5 : am < 22 ? 4.5 : 2) - cost(FX), a: 'beat' });
        if (st.sa > 0 && fn < 9) C.push({ id: 'dep', x: FX, v: 1 + st.sa * .7 + (am < 10 ? 1.5 : 0) - cost(FX) });
        if (st.sa < 6) for (const f of st.fr) if (f[2]) C.push({ id: 'f' + f[0], x: f[0], v: 2.4 - Math.abs(f[0] - lx) / 90 });
        C.push({ id: 'idle', x, v: 0 });
        C.sort((p, q) => q.v - p.v); let pick = C[0]; const keep = plan && C.find(c => c.id === plan.id); if (keep && keep.v > pick.v - 1) pick = keep;
        if (Math.random() < lerp(.06, 0)) pick = C[Math.floor(Math.random() * C.length)];          // petites erreurs aux bas niveaux
        if (pick.id === 'pest' && (!plan || plan.id !== 'pest')) talk('Un scorpion sur le quai ! Je m\'en occupe.');
        if (pick.id === 'forge' && (!plan || plan.id !== 'forge')) talk('Je forge des obus avec la ferraille.');
        if (pick.id === 'asm' && (!plan || plan.id !== 'asm')) talk('J\'assemble des obus spéciaux à l\'établi.');
        plan = pick;
      }
      const tx = plan.id === 'pest' ? (st.ps.reduce((a, p) => (Math.abs(p[0] - lx) < Math.abs(a - lx) ? p[0] : a), plan.x)) : plan.x;
      const d = tx - lx, at = Math.abs(d) < (plan.a === 'cle' ? 26 : 8);
      i.dx = at && plan.a !== 'cle' ? 0 : Math.abs(d) < 4 ? 0 : Math.sign(d) * Math.min(1, Math.abs(d) / 24) * sk;
      if (plan.a !== 'beat') tapT -= dt;
      if (at && plan.a === 'cle' && tapT <= 0) { i.act = 1; tapT = lerp(.5, .25); }
      else if (at && plan.a === 'tap' && tapT <= 0) { i.act = 1; tapT = lerp(.55, .25); if (plan.id === 'pose' || plan.id === 'rep') planT = 0; }
      else if (at && plan.a === 'hold') i.ah = 1;
      else if (at && plan.a === 'beat') {
        const n = Math.floor(tmNow / BEAT), ph = (tmNow % BEAT) / BEAT;
        if (n !== beatN) { beatN = n; beatGood = Math.random() < lerp(.3, .92) ? 1 : 0; tapT = 1; }
        if (tapT > 0 && (beatGood ? ph < .3 : ph > .4 && ph < .75)) { i.act = 1; i.hq = beatGood; tapT = 0; }
      }
      if (st.ph !== 'play' && st.ph !== 'warn') i.act = 0;
    }
    b.emit('in', { i });
  });
});
const clamp2 = (v, a, b) => Math.max(a, Math.min(b, v));

export default { id: 'mecha', name: 'Mécha du désert', short: 'En équipe, un gros mécha à vapeur défend le désert : l\'un conduit, l\'autre charge ou tire.', how: GAME_HOW.mecha, create: ctx => new Mecha(ctx) };

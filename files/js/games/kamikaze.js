// Kamikaze : trape-trape de feu. Un joueur BRÛLE et court partout ; l'autre est le POMPIER avec un extincteur et l'arrose.
// Arène vue de dessus (même vue pour les deux) : sol de béton, murs et caisses vus de dessus, personnages = portraits des joueurs,
// flammes dessinées autour du brûlant, casque rouge et extincteur pour le pompier, jet d'eau en cône, boule de feu, capsule d'étourdissement.
// Déplacement : inclinaison du téléphone (ou doigt posé sur l'arène). Réseau : l'HÔTE calcule tout et envoie l'état 20 fois par seconde ;
// l'invité envoie ses commandes, prédit son propre déplacement et lisse le reste. Rémi (solo) joue comme un invité (cerveau dans core/remi.js).
import { Duo, rng } from '../core/kit.js';
import { GAME_HOW } from '../core/models.js';
import { h, modal, clamp, toast, store } from '../core/util.js';
import { seg, optRow, rulesBlock } from '../core/win.js';
import { css, winBadge } from '../core/winfx.js';
import { keepCal, calibPhase } from '../core/calib.js';
import { attachManette, manettePicker } from '../core/manette.js';
import { avImg } from './pack_d_kit.js';
import { saves, oppOf, pidLink } from '../core/saves.js';

export const CW = 360, CH = 440, R = 17;                 // arène et rayon des personnages
export const SPEED = { feu: 182, pompier: 150 };         // le brûlant court un peu plus vite
export const JET_LEN = 125, JET_ANG = 0.42;             // portée du jet et demi-angle du cône (≈ 24°)
export const STUN = 2, CUT = 3, CD_MISSILE = 6, CD_BOULE = 6, DRAIN = 40, REGEN = 2.5;
const PROJ_V = { m: 330, b: 290 }, HOMING = 2.6;    // les projectiles suivent un peu leur cible (radians par seconde), on peut encore les esquiver
const DT = 1 / 60;
const DUREES = [[45, '45 s'], [60, '60 s'], [90, '90 s']];
const MANCHES = [[2, '2 (une par rôle)'], [4, '4 (deux par rôle)']];
const DEBUT = [['feu', 'En feu'], ['pompier', 'Pompier']];

/** Murs et caisses (vus de dessus) : 3 arènes symétriques, choisies par la graine. */
export function buildObs(seed) {
  const L = [
    [[60, 150, 90, 18, 'mur'], [210, 272, 90, 18, 'mur'], [168, 196, 24, 48, 'caisse'], [40, 300, 26, 26, 'caisse'], [294, 114, 26, 26, 'caisse']],
    [[120, 100, 18, 90, 'mur'], [222, 250, 18, 90, 'mur'], [60, 236, 48, 24, 'caisse'], [252, 180, 48, 24, 'caisse'], [168, 208, 24, 24, 'caisse']],
    [[150, 90, 60, 18, 'mur'], [150, 332, 60, 18, 'mur'], [60, 208, 18, 60, 'mur'], [282, 172, 18, 60, 'mur'], [168, 208, 24, 24, 'caisse']],
  ];
  const r = rng(seed); const i = Math.floor(r() * L.length);
  return L[i].map(([x, y, w, h, k]) => ({ x, y, w, h, k }));
}
const inRect = (px, py, o, m = 0) => px > o.x - m && px < o.x + o.w + m && py > o.y - m && py < o.y + o.h + m;
/** Repousse un cercle hors des murs et des bords (glisse le long). */
export function collide(p, obs) {
  p.x = clamp(p.x, R + 6, CW - R - 6); p.y = clamp(p.y, R + 6, CH - R - 6);
  for (const o of obs) {
    const cx = clamp(p.x, o.x, o.x + o.w), cy = clamp(p.y, o.y, o.y + o.h); let dx = p.x - cx, dy = p.y - cy; const d = Math.hypot(dx, dy);
    if (d >= R) continue;
    if (d < 0.001) { const l = p.x - o.x, rr = o.x + o.w - p.x, t = p.y - o.y, b = o.y + o.h - p.y, m = Math.min(l, rr, t, b); if (m === l) p.x = o.x - R; else if (m === rr) p.x = o.x + o.w + R; else if (m === t) p.y = o.y - R; else p.y = o.y + o.h + R; }
    else { p.x = cx + dx / d * R; p.y = cy + dy / d * R; }
  }
}
/** Ligne libre entre deux points (aucun mur ne coupe) ? */
export function clear(ax, ay, bx, by, obs) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 8);
  for (let i = 1; i < n; i++) { const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t; for (const o of obs) if (inRect(x, y, o)) return false; }
  return true;
}
/** Le jet (depuis le pompier f, dans sa direction) touche-t-il le brûlant b ? */
export function jetHits(f, b, obs) {
  const nx = f.x + f.fx * (R + 2), ny = f.y + f.fy * (R + 2), dx = b.x - nx, dy = b.y - ny, d = Math.hypot(dx, dy);
  if (d > JET_LEN + R) return false;
  const ang = Math.acos(clamp((dx * f.fx + dy * f.fy) / (d || 1), -1, 1)); if (ang > JET_ANG + Math.atan2(R, d || 1)) return false;
  return clear(nx, ny, b.x, b.y, obs);
}

css('kam', `
.km-hud{display:flex;gap:6px;padding:4px 8px;background:#0008;align-items:center;font-weight:800;font-size:.9em}
.km-hud .pl{display:flex;flex-direction:column;min-width:0;flex:1 1 0}.km-hud .pl.r{text-align:right}
.km-hud .pl b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.km-hud .pl span{color:var(--mut);font-weight:700;font-size:.85em}
.km-hud .pl.feu b{color:#ff9a3c}.km-hud .pl.pomp b{color:#4da3ff}
.km-clock{flex:0 0 auto;text-align:center;font-size:1.7em;font-weight:900;color:#ffd24d;min-width:72px;line-height:1;font-variant-numeric:tabular-nums}
.km-clock.low{color:#ff5470}
.km-status{text-align:center;font-weight:800;padding:3px 8px;min-height:1.5em;color:#27e0b3;font-size:.95em}
.km-status.feu{color:#ff9a3c}.km-status.pomp{color:#4da3ff}
.km-gauge{display:flex;align-items:center;gap:8px;padding:0 10px 3px;font-size:.82em;font-weight:800;color:#ffb020}
.km-gauge .kbar{flex:1;position:relative;height:14px;border-radius:8px;background:#0b1230;border:2px solid #c9a227;overflow:hidden}
.km-gauge .kbar i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#ff5470,#ff9a3c,#ffd24d);transition:width .15s}
.km-ctl{display:flex;gap:8px;padding:6px 8px;background:var(--card)}
.km-ctl .btn{flex:1 1 0;min-width:0;min-height:72px;padding:6px 6px;font-size:1em;line-height:1.15;position:relative;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none}
.km-ctl .btn small{display:block;font-size:.72em;font-weight:700;opacity:.85}
.km-ctl .btn .cd{position:absolute;left:0;bottom:0;height:5px;background:#ffffffaa;width:0}
.km-ctl .btn:disabled{opacity:.55}
.km-ctl .jet{flex:1.4 1 0;font-size:1.3em;letter-spacing:1px}
.km-ctl .jet.held{filter:brightness(1.2);transform:translateY(3px);box-shadow:0 1px 0 #0006}
.km-ctl .boule{flex:1.4 1 0;font-size:1.1em}
.km-act{display:flex;gap:8px;padding:0 8px 8px;background:var(--card)}
.km-act .btn{flex:1;min-height:44px;padding:4px 8px;font-size:.95em}
.km-opt{display:flex;flex-direction:column;gap:6px;width:100%;max-width:340px}.km-opt b{font-size:.95em}
.km-opt .row{gap:6px;flex-wrap:wrap}.km-opt .btn{min-height:46px;padding:6px 8px;font-size:.9em;flex:1 1 40%}
`);

const RULES = GAME_HOW.kamikaze;
/* Images vues de dessus (img/dessus), chargées une fois ; null tant qu'elles ne sont pas prêtes (le dessin de secours sert alors). */
const IMGS = {};
function im(n) { if (!IMGS[n]) { const i = new Image(); i.onload = () => { i.ok = true; }; i.src = 'img/dessus/' + n + '.webp'; IMGS[n] = i; } return IMGS[n].ok ? IMGS[n] : null; }

/* ---------- Sons synthétisés (aucun fichier) ---------- */
function audioOf(s) { if (!store.get('sound', true)) return null; try { s.beep(1, 1, 'sine', .001); return s.audio || null; } catch { return null; } }
/** Sifflement continu du jet d'eau : bruit filtré en boucle, démarré/arrêté. */
class Hiss {
  constructor(s) { this.s = s; this.on = false; }
  start() {
    if (this.on) return; this.on = true; const a = audioOf(this.s); if (!a) return;
    try {
      const n = a.sampleRate | 0, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(); src.buffer = buf; src.loop = true; const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = .8;
      const g = a.createGain(); g.gain.setValueAtTime(.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(.22, a.currentTime + .08);
      src.connect(f); f.connect(g); g.connect(a.destination); src.start(); this.node = { src, g, a };
    } catch {}
  }
  stop() {
    if (!this.on) return; this.on = false; const n = this.node; this.node = null; if (!n) return;
    try { n.g.gain.cancelScheduledValues(n.a.currentTime); n.g.gain.setValueAtTime(n.g.gain.value, n.a.currentTime); n.g.gain.exponentialRampToValueAtTime(.0001, n.a.currentTime + .12); n.src.stop(n.a.currentTime + .15); } catch {}
  }
}
const SND = {
  boule: s => { s.whoosh(450, 900, 180, .3); s.beep(140, 220, 'sawtooth', .18); },
  missile: s => { s.whoosh(350, 300, 2600, .22); },
  stun: s => { s.beep(1400, 90, 'square', .14); setTimeout(() => s.beep(1000, 90, 'square', .14), 90); setTimeout(() => s.beep(700, 140, 'square', .14), 180); },
  cut: s => { s.whoosh(500, 2400, 200, .3); s.beep(90, 260, 'sawtooth', .22); },
  sizzle: s => { s.whoosh(160, 3200, 1800, .18); },
  out: s => { s.whoosh(900, 2600, 300, .35); },
  wall: s => s.beep(220, 60, 'triangle', .12),
};

class Kamikaze extends Duo {
  constructor(ctx) {
    super(ctx); keepCal(this); attachManette(this); this.ownCountdown = true; // la calibration a son 3-2-1 (pas de double décompte)
    this.seat = this.isHost ? 0 : 1; this.pl.remove();
    this.obs = []; this.pr = []; this.fx = []; this.part = []; this.ev = []; this.ph = 'intro'; this.pt = 0; this.started = false; this.hiss = new Hiss(this.s); this.sub(() => this.hiss.stop());
    this.p = [this.mkP(0), this.mkP(1)]; this.fl = 100; this.wo = 0; this.jet = false; this.hit = false; this.cd = [0, 0]; this.scr = [0, 0]; this.held = [0, 0]; this.rd = 0; this.br = 1; this.T = 60; this.tl = 60; this.N = 2;
    this.in = { dx: 0, dy: 0, j: 0, f: 0, m: 0 }; this.gin = { dx: 0, dy: 0, j: 0, f: 0, m: 0 }; this.got = [{ f: 0, m: 0 }, { f: 0, m: 0 }]; this.snapN = 0; this.man = null; this.finger = null; this.acc = 0; this.snapT = 0; this.sendT = 0; this.pid = 1; this.res = null;
    this.hudL = h('div', { class: 'pl', 'data-who': 'me' }); this.hudR = h('div', { class: 'pl r', 'data-who': 'opp' }); this.clock = h('div', { class: 'km-clock' }, '–');
    this.hud(this.hudL, this.clock, this.hudR); this.hudEl.className = 'km-hud';
    this.status = h('div', { class: 'km-status' }); this.gaugeI = h('i'); this.gaugeT = h('span', {}, 'Flammes 100 %');
    this.gauge = h('div', { class: 'km-gauge' }, this.gaugeT, h('div', { class: 'kbar' }, this.gaugeI));
    this.root.append(this.status, this.gauge);
    this.makeCanvas(CW, CH);
    this.ctl = h('div', { class: 'km-ctl' });
    this.pauseExtra = () => [{ label: 'Recommencer', icon: 'ic_maj', cls: 'sec', onclick: () => { modal('Recommencer ?', [h('p', {}, 'La partie en cours est perdue.')], [{ label: 'Non' }, { label: 'Oui, on recommence', cls: 'bad', onclick: () => { this.closePause(); if (this.remi) this.ctx.restart(); else this.askReplay(); } }]); } }];
    this.root.append(this.ctl);
    this.onNet('kgo', m => { this.net.send('kgoack'); if (this.gone) return; this.gone = true; this.clearMessage(); this.setup(m); });
    this.onNet('kgoack', () => { this.acked = true; });
    this.onNet('ki', m => { if (this.isHost) this.gin = m; });
    this.onNet('ks', m => this.recvSnap(m));
    pidLink(this); this.wirePointer(); this.buildCtl(); this.startGate(); this.loop(dt => this.update(dt));
    window.__kam = this;
  }
  mkP(seat) { return { x: seat === 0 ? 60 : CW - 60, y: seat === 0 ? CH - 60 : 60, fx: 0, fy: seat === 0 ? -1 : 1, st: 0, tx: null, ty: null }; }
  get myRole() { return this.br === this.seat ? 'feu' : 'pompier'; }
  roleOf(seat) { return this.br === seat ? 'feu' : 'pompier'; }
  paint() { if (this.hudL) this.paintHud(); }
  names() { return [this.seat === 0 ? 'Toi' : this.oppA.name, this.seat === 1 ? 'Toi' : this.oppA.name]; }
  /* ---------- Départ ---------- */
  startGate() {
    const text = 'Un joueur est EN FEU, l\'autre est le POMPIER.\nPenche le téléphone pour courir (ou garde le doigt posé sur l\'arène, vers où aller).\nPompier : garde JET appuyé sur le brûlant pour éteindre ses flammes. EN FEU : tiens jusqu\'à la fin du temps.\nEnsuite on inverse les rôles. Règles complètes : Pause, puis « Règles du jeu ».' /* intro courte : règles complètes dans Pause > Règles du jeu */; this.opt = { T: 60, N: 2, debut: 'feu' };
    const style = () => { const p = this.msg.querySelector('p'); if (p) { p.style.whiteSpace = 'pre-line'; } };
    if (this.isHost) {
      this.message('Kamikaze', text, [{ label: 'Commencer', onclick: () => this.hostGo() }]); style();
      const btn = this.msg.querySelector('button');
      const row = (label, key, choices) => this.msg.insertBefore(optRow(label, seg(choices, this.opt[key], v => { this.opt[key] = v; }, { attrs: v => ({ 'data-opt': key + '=' + v }) }).el), btn);
      row('Durée d\'une manche', 'T', DUREES); row('Nombre de manches', 'N', MANCHES); row('Je commence…', 'debut', DEBUT);
    } else { this.message('Kamikaze', text + '\nAttends que l\'autre lance.', []); style(); }
  }
  hostGo() {
    if (this.gone) return; this.gone = true; const seed = (Math.random() * 1e9) | 0; const m = { seed, T: this.opt.T, N: this.opt.N, br: this.opt.debut === 'feu' ? 0 : 1 };
    this.net.send('kgo', m); this.clearMessage(); this.setup(m);
    if (!this.remi) { let n = 0; const iv = setInterval(() => { if (this.acked || ++n > 10 || !this.alive) clearInterval(iv); else this.net.send('kgo', m); }, 1500); this.sub(() => clearInterval(iv)); }
  }
  setup(m) {
    this.seed = m.seed; this.obs = buildObs(m.seed); this.T = m.T; this.N = m.N; this.br0 = m.br; this.rd = 0; this.scr = [0, 0]; this.held = [0, 0]; this.got = [{ f: 0, m: 0 }, { f: 0, m: 0 }]; this.in.f = this.in.m = 0;
    this.newRound(); this.ph = 'calib';
    calibPhase(this, { title: 'Calibration', text: 'Tiens le téléphone comme pour jouer (à plat, penché ou droit) et ne bouge plus, puis appuie sur Prêt.\nQuand les deux joueurs sont prêts, un décompte 3-2-1 lance la partie.', go: () => { this.started = true; this.ph = 'play'; this.pt = 0; this.sayRole(); } });
  }
  newRound() {
    this.br = (this.br0 + this.rd) % 2; this.p = [this.mkP(0), this.mkP(1)]; this.fl = 100; this.wo = 0; this.jet = false; this.hit = false; this.cd = [0, 0]; this.pr = []; this.tl = this.T; this.hitT = 9; this.res = null;
    this.in.j = 0; this.gin.j = 0; this.buildCtl(); this.paintHud(); this.setStatus();
  }
  sayRole() { this.say(this.myRole === 'feu' ? 'Tu brûles ! Cours et tiens jusqu\'au bout.' : 'Tu es le pompier. Éteins-le !'); }
  /* ---------- Commandes ---------- */
  buildCtl() {
    const me = this.myRole; this.ctl.replaceChildren();
    if (me === 'pompier') {
      this.jetBtn = h('button', { class: 'btn jet', 'data-btn': 'jet' }, 'JET', h('small', {}, 'maintiens pour arroser'));
      const set = v => { this.in.j = v ? 1 : 0; this.jetBtn.classList.toggle('held', v); };
      this.jetBtn.addEventListener('pointerdown', e => { e.preventDefault(); try { this.jetBtn.setPointerCapture(e.pointerId); } catch {} set(true); });
      const up = e => { e && e.preventDefault(); set(false); }; this.jetBtn.addEventListener('pointerup', up); this.jetBtn.addEventListener('pointercancel', up); this.jetBtn.addEventListener('lostpointercapture', () => set(false)); this.jetBtn.addEventListener('contextmenu', e => e.preventDefault());
      this.skBtn = h('button', { class: 'btn sec', 'data-btn': 'missile', onclick: () => this.useSkill() }, 'MISSILE', h('small', {}, 'étourdit 2 s'), h('i', { class: 'cd' }));
      this.ctl.append(this.jetBtn, this.skBtn);
    } else {
      this.jetBtn = null;
      this.skBtn = h('button', { class: 'btn warn boule', 'data-btn': 'boule', onclick: () => this.useSkill() }, 'BOULE DE FEU', h('small', {}, 'coupe l\'eau 3 s'), h('i', { class: 'cd' }));
      this.ctl.append(this.skBtn, h('button', { class: 'btn sec', disabled: true, style: 'opacity:.9' }, 'COURS !', h('small', {}, 'incline le téléphone ou pose le doigt sur l\'arène')));
    }
  }
  useSkill() {
    if (this.ph !== 'play' || this.over) return;
    if (this.cd[this.seat] > 0) { toast(this.myRole === 'feu' ? 'La boule de feu se recharge…' : 'Le missile se recharge…'); return; }
    if (this.p[this.seat].st > 0) { toast('Tu es étourdi !'); return; }
    if (this.myRole === 'feu') this.in.f++; else this.in.m++;
    this.s.vibrate(20); if (!this.isHost) this.sendIn();
  }
  wirePointer() {
    const pos = e => { const r = this.cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) * this.cv.width / r.width - this.ox) / this.sc, y: ((e.clientY - r.top) * this.cv.height / r.height - this.oy) / this.sc }; };
    this.cv.addEventListener('pointerdown', e => { e.preventDefault(); try { this.cv.setPointerCapture(e.pointerId); } catch {} this.finger = pos(e); });
    this.cv.addEventListener('pointermove', e => { if (this.finger) this.finger = pos(e); });
    const up = () => { this.finger = null; }; this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up); this.cv.addEventListener('lostpointercapture', up);
  }
  /** Mes commandes de déplacement : doigt posé > inclinaison > commande de test (man). */
  readInput() {
    let dx = 0, dy = 0; const me = this.p[this.seat];
    if (this.finger) { const vx = this.finger.x - me.x, vy = this.finger.y - me.y, d = Math.hypot(vx, vy); if (d > 10) { const k = Math.min(1, d / 40); dx = vx / d * k; dy = vy / d * k; } }
    else if (this.man) { dx = this.man.x; dy = this.man.y; }
    else if (this.s.orientSeen) { dx = this.s.tilt; dy = this.s.tiltY; if (Math.hypot(dx, dy) < 0.12) dx = dy = 0; }
    this.in.dx = +dx.toFixed(2); this.in.dy = +dy.toFixed(2);
  }
  sendIn() { if (this.isHost || this.remi) return; this.net.send('ki', { dx: this.in.dx, dy: this.in.dy, j: this.in.j, f: this.in.f, m: this.in.m }); }
  /* ---------- Boucle ---------- */
  update(dt) {
    this.readInput();
    if (this.ph === 'play' || this.ph === 'count' || this.ph === 'end') {
      if (this.isHost) this.hostStep(dt); else this.guestStep(dt);
    } else if (this.ph === 'over' && this.isHost && this.final && !this.remi) { this.overT = (this.overT || 0) + dt; if (this.overT > 1 && (this.overN || 0) < 10) { this.overT = 0; this.overN = (this.overN || 0) + 1; this.sendSnap(); } } // le résultat final est renvoyé quelques fois (réseau réel)
    this.fx = this.fx.filter(f => (f.t += dt) < f.d);
    this.stepParticles(dt);
    this.paintLive(); this.draw(dt);
  }
  /** Déplace un personnage selon sa commande (hôte : les deux ; invité : prédiction du sien). */
  move(seat, inp, dt) {
    const p = this.p[seat]; if (p.st > 0) return;
    let dx = +inp.dx || 0, dy = +inp.dy || 0; const m = Math.min(1, Math.hypot(dx, dy)); if (m < 0.08) return;
    dx /= Math.hypot(dx, dy) || 1; dy /= Math.hypot(dx, dy) || 1; const sp = SPEED[this.roleOf(seat)] * m;
    p.x += dx * sp * dt; p.y += dy * sp * dt; p.fx = dx; p.fy = dy; collide(p, this.obs);
  }
  hostStep(dt) {
    this.acc += Math.min(dt, 0.05); let n = 0; while (this.acc >= DT && n++ < 8) { this.sim(DT); this.acc -= DT; }
    this.snapT += dt; if (this.snapT >= 1 / 20) { this.snapT = 0; this.sendSnap(); }
  }
  sim(dt) {
    if (this.ph === 'count') { this.pt -= dt; if (this.pt <= 0) { this.ph = 'play'; this.sayRole(); this.setStatus(); } return; }
    if (this.ph === 'end') { this.pt -= dt; if (this.pt <= 0) this.afterRound(); return; }
    if (this.ph !== 'play' || this.over) return;
    const ins = [this.in, this.gin], F = this.br === 0 ? 1 : 0, B = this.br, f = this.p[F], b = this.p[B];
    for (let s = 0; s < 2; s++) { this.p[s].st = Math.max(0, this.p[s].st - dt); this.cd[s] = Math.max(0, this.cd[s] - dt); this.move(s, ins[s], dt); }
    // les deux ne se traversent pas
    { const dx = b.x - f.x, dy = b.y - f.y, d = Math.hypot(dx, dy); if (d < 2 * R && d > 0.01) { const k = (2 * R - d) / 2; f.x -= dx / d * k; f.y -= dy / d * k; b.x += dx / d * k; b.y += dy / d * k; collide(f, this.obs); collide(b, this.obs); } }
    // compétences : compteurs d'appuis (hôte : in.f/in.m ; invité : gin.f/gin.m)
    const want = (s, key) => { const c = +ins[s][key] || 0; if (c > this.got[s][key]) { this.got[s][key] = c; return true; } return false; };
    if (want(B, 'f') && this.cd[B] <= 0 && b.st <= 0) this.shoot(B, 'b', f);
    if (want(F, 'm') && this.cd[F] <= 0) this.shoot(F, 'm', b);
    // projectiles
    for (const q of [...this.pr]) {
      const tgt = q.k === 'b' ? f : b; { const want = Math.atan2(tgt.y - q.y, tgt.x - q.x); let d = Math.atan2(Math.sin(want - q.a), Math.cos(want - q.a)); d = clamp(d, -HOMING * dt, HOMING * dt); q.a += d; q.vx = Math.cos(q.a) * PROJ_V[q.k]; q.vy = Math.sin(q.a) * PROJ_V[q.k]; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
      if (Math.hypot(q.x - tgt.x, q.y - tgt.y) < R + 7) { this.pr = this.pr.filter(z => z !== q); if (q.k === 'b') { this.wo = CUT; this.event({ t: 'cut', x: q.x, y: q.y }); } else { tgt.st = STUN; this.event({ t: 'stun', x: q.x, y: q.y }); } continue; }
      if (q.life <= 0 || q.x < 6 || q.x > CW - 6 || q.y < 6 || q.y > CH - 6 || this.obs.some(o => inRect(q.x, q.y, o, 2))) { this.pr = this.pr.filter(z => z !== q); this.event({ t: 'wall', x: q.x, y: q.y, k: q.k }); }
    }
    // jet d'eau
    this.wo = Math.max(0, this.wo - dt); this.jet = !!ins[F].j && this.wo <= 0; const wasHit = this.hit;
    this.hit = this.jet && jetHits(f, b, this.obs);
    if (this.hit) { this.fl = Math.max(0, this.fl - DRAIN * dt); this.hitT = 0; if (!wasHit) this.event({ t: 'hit' }); } else { this.hitT += dt; if (this.hitT > 1.5) this.fl = Math.min(100, this.fl + REGEN * dt); }
    this.tl = Math.max(0, this.tl - dt); this.held[B] += dt;
    if (this.fl <= 0) this.endRound(F, 'out'); else if (this.tl <= 0) this.endRound(B, 'time');
  }
  shoot(seat, k, tgt) {
    const p = this.p[seat]; let dx = tgt.x - p.x, dy = tgt.y - p.y; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    this.pr.push({ id: this.pid++, k, x: p.x + dx * (R + 8), y: p.y + dy * (R + 8), vx: dx * PROJ_V[k], vy: dy * PROJ_V[k], a: Math.atan2(dy, dx), life: 1.6, owner: seat });
    this.cd[seat] = k === 'b' ? CD_BOULE : CD_MISSILE; this.event({ t: 'shot', k, x: p.x, y: p.y });
  }
  endRound(w, why) {
    this.scr[w]++; this.jet = false; this.hit = false; this.ph = 'end'; this.pt = 2.6; this.res = { w, why, rd: this.rd }; this.event({ t: 'round', w, why });
  }
  afterRound() {
    this.rd++;
    if (this.rd >= this.N) { this.ph = 'over'; const [a, b] = this.scr; let w = a === b ? (Math.abs(this.held[0] - this.held[1]) < 0.05 ? 'd' : (this.held[0] > this.held[1] ? 0 : 1)) : (a > b ? 0 : 1); this.final = { w, sc: this.scr.slice(), held: this.held.map(x => Math.round(x * 10) / 10) }; this.sendSnap(); this.showEnd(this.final); return; }
    this.newRound(); this.ph = 'count'; this.pt = 3.2; this.setStatus(); this.sendSnap();
  }
  showEnd(r) {
    if (this.finished) return; this.finished = true; this.ph = 'over'; this.hiss.stop(); const nm = this.names(); const win = r.w === this.seat;
    const sc = 'Manches : ' + nm[this.seat] + ' ' + r.sc[this.seat] + ' – ' + r.sc[1 - this.seat] + ' ' + nm[1 - this.seat];
    const tie = r.sc[0] === r.sc[1] && r.w !== 'd' ? '\nÉgalité aux manches : ' + (win ? 'tu as' : nm[r.w] + ' a') + ' tenu plus longtemps en feu (' + r.held[r.w] + ' s contre ' + r.held[1 - r.w] + ' s).' : '';
    saves.result(this.ctx.gameId, oppOf(this), r.w === 'd' ? 'd' : win ? 'w' : 'l');
    if (r.w === 'd') { this.over = true; this.record(false); this.s.sfx('ok'); this.message('Égalité !', sc + '\nVous avez tenu aussi longtemps l\'un que l\'autre.', [{ label: 'Rejouer', onclick: () => this.askReplay() }, { label: 'Menu des jeux', cls: 'sec', onclick: () => this.ctx.exit() }]); }
    else { this.finish(win, sc + tie); winBadge(this, win, null); }
    const p = this.msg && this.msg.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line'; this.setStatus(); this.paintHud();
  }
  /* ---------- Réseau ---------- */
  event(e) { this.playEvent(e); this.ev.push(e); }
  sendSnap() {
    if (!this.isHost) return;
    const P = this.p.map(p => [Math.round(p.x), Math.round(p.y), +p.fx.toFixed(2), +p.fy.toFixed(2), Math.round(p.st * 100)]);
    this.net.send('ks', { ph: this.ph, pt: Math.round(this.pt * 100), rd: this.rd, br: this.br, sc: this.scr, tl: Math.round(this.tl * 10), res: this.res, p: P, fl: Math.round(this.fl * 10), wo: Math.round(this.wo * 100), jet: this.jet ? 1 : 0, hit: this.hit ? 1 : 0, cd: this.cd.map(c => Math.round(c * 100)), pr: this.pr.map(q => [q.id, q.k, Math.round(q.x), Math.round(q.y), +q.a.toFixed(2)]), e: this.ev.splice(0), fin: this.final || null, obs: this.snapN++ < 60 ? this.obs : undefined });
  }
  recvSnap(m) {
    if (this.isHost) return;
    if (!this.obs.length && m.obs) this.obs = m.obs;
    const rdChanged = m.rd !== this.rd || m.br !== this.br; this.rd = m.rd; this.br = m.br; this.scr = m.sc; this.tl = m.tl / 10; this.res = m.res || null; this.fl = m.fl / 10; this.wo = m.wo / 100; this.jet = !!m.jet; this.hit = !!m.hit; this.cd = m.cd.map(c => c / 100); this.pt = m.pt / 100;
    if (rdChanged) { this.buildCtl(); this.paintHud(); this.in.j = 0; }
    if (this.started && m.ph !== this.ph && m.ph !== 'over') { this.ph = m.ph; if (m.ph === 'play' && this.started) this.sayRole(); this.setStatus(); }
    for (let s = 0; s < 2; s++) { const q = this.p[s], a = m.p[s]; q.tx = a[0]; q.ty = a[1]; q.st = a[4] / 100; if (s !== this.seat) { q.tfx = a[2]; q.tfy = a[3]; } else if (Math.hypot(this.in.dx, this.in.dy) < 0.08) { q.fx = a[2]; q.fy = a[3]; } if (rdChanged) { q.x = q.tx; q.y = q.ty; q.fx = a[2]; q.fy = a[3]; } }
    const seen = new Set(); for (const [id, k, x, y, a] of m.pr) { seen.add(id); let q = this.pr.find(z => z.id === id); if (!q) { q = { id, k, x, y, a, tx: x, ty: y }; this.pr.push(q); } else { q.tx = x; q.ty = y; q.a = a; } }
    this.pr = this.pr.filter(q => seen.has(q.id));
    for (const e of m.e || []) this.playEvent(e);
    if (m.fin && !this.finished) { this.ph = 'over'; setTimeout(() => this.alive && this.showEnd(m.fin), 300); }
  }
  guestStep(dt) {
    if (this.ph === 'play') { this.move(this.seat, this.in, dt); }
    const me = this.p[this.seat]; if (me.tx != null) { const k = 1 - Math.exp(-dt * 5); me.x += (me.tx - me.x) * k; me.y += (me.ty - me.y) * k; if (Math.hypot(me.tx - me.x, me.ty - me.y) > 60) { me.x = me.tx; me.y = me.ty; } }
    const o = this.p[1 - this.seat]; if (o.tx != null) { const k = 1 - Math.exp(-dt * 16); o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; if (o.tfx != null) { o.fx += (o.tfx - o.fx) * k; o.fy += (o.tfy - o.fy) * k; const n = Math.hypot(o.fx, o.fy) || 1; o.fx /= n; o.fy /= n; } }
    for (const q of this.pr) { const k = 1 - Math.exp(-dt * 20); q.x += (q.tx - q.x) * k; q.y += (q.ty - q.y) * k; }
    this.sendT += dt; if (this.sendT >= 1 / 20) { this.sendT = 0; this.sendIn(); }
  }
  playEvent(e) {
    const B = this.p[this.br], F = this.p[1 - this.br];
    if (e.t === 'shot') { (e.k === 'b' ? SND.boule : SND.missile)(this.s); this.fx.push({ k: 'flash', x: e.x, y: e.y, t: 0, d: .25, c: e.k === 'b' ? '#ff9a3c' : '#9ad8ff' }); }
    else if (e.t === 'stun') { SND.stun(this.s); if (this.myRole === 'feu') this.s.vibrate(220); this.fx.push({ k: 'ring', x: e.x, y: e.y, t: 0, d: .5, c: '#9ad8ff' }); this.setStatus(); }
    else if (e.t === 'cut') { SND.cut(this.s); if (this.myRole === 'pompier') this.s.vibrate(120); this.fx.push({ k: 'boom', x: e.x, y: e.y, t: 0, d: .55 }); this.setStatus(); }
    else if (e.t === 'wall') { SND.wall(this.s); this.fx.push({ k: 'flash', x: e.x, y: e.y, t: 0, d: .3, c: e.k === 'b' ? '#ff9a3c' : '#9ad8ff' }); }
    else if (e.t === 'hit') { SND.sizzle(this.s); if (this.myRole === 'feu') this.s.vibrate(40); }
    else if (e.t === 'round') { this.hiss.stop(); if (e.why === 'out') { SND.out(this.s); this.fx.push({ k: 'steam', x: B.x, y: B.y, t: 0, d: 1.4 }); } else this.s.sfx('win'); this.s.vibrate(e.w === this.seat ? 60 : 200); this.setStatus(); this.paintHud(); }
  }
  /* ---------- Rémi : cerveau dans core/remi.js (il joue comme un invité) ---------- */
  /* ---------- Menus ---------- */
  showRules() { modal('Kamikaze', [rulesBlock(RULES)], [{ label: 'OK' }]); }
  /* ---------- HUD ---------- */
  paintHud() {
    const nm = this.names(), me = this.seat, o = 1 - me;
    const one = (el, s) => { const r = this.roleOf(s); el.className = 'pl' + (s === o ? ' r' : '') + (r === 'feu' ? ' feu' : ' pomp'); el.replaceChildren(h('b', {}, nm[s]), h('span', {}, (this.ph !== 'intro' ? (r === 'feu' ? 'En feu · ' : 'Pompier · ') : '') + this.scr[s] + (this.scr[s] > 1 ? ' manches' : ' manche'))); };
    one(this.hudL, me); one(this.hudR, o);
  }
  paintLive() {
    const t = Math.ceil(this.tl), mm = Math.floor(t / 60), ss = t % 60, txt = this.ph === 'intro' || this.ph === 'calib' ? '–' : mm + ':' + (ss < 10 ? '0' : '') + ss;
    if (this.clock.textContent !== txt) this.clock.textContent = txt; this.clock.classList.toggle('low', this.tl <= 10 && this.ph === 'play');
    const pc = Math.round(this.fl); this.gaugeI.style.width = pc + '%'; const g = 'Flammes ' + pc + ' %'; if (this.gaugeT.textContent !== g) this.gaugeT.textContent = g;
    if (this.skBtn) { const c = this.cd[this.seat], bar = this.skBtn.querySelector('.cd'), tot = this.myRole === 'feu' ? CD_BOULE : CD_MISSILE; bar.style.width = (c > 0 ? (1 - c / tot) * 100 : 0) + '%'; const sm = this.skBtn.querySelector('small'); const want = c > 0 ? 'recharge ' + c.toFixed(1) + ' s' : (this.myRole === 'feu' ? 'coupe l\'eau 3 s' : 'étourdit 2 s'); if (sm.textContent !== want) sm.textContent = want; }
    if (this.jetBtn) { const sm = this.jetBtn.querySelector('small'); const want = this.wo > 0 ? 'eau coupée ' + this.wo.toFixed(1) + ' s' : 'maintiens pour arroser'; if (sm.textContent !== want) sm.textContent = want; }
    const mine = this.jet && this.ph === 'play'; if (mine) this.hiss.start(); else this.hiss.stop();
    if (this.ph === 'play' && this.p[this.seat].st > 0 !== this._stun) { this._stun = this.p[this.seat].st > 0; this.setStatus(); }
  }
  setStatus() {
    let t = '', cls = ''; const nm = this.names(); const me = this.myRole;
    if (this.ph === 'over') t = '';
    else if (this.ph === 'end' && this.res) { const r = this.res; t = r.why === 'out' ? (r.w === this.seat ? 'Éteint ! Manche gagnée.' : 'Tu es éteint… manche perdue.') : (r.w === this.seat ? 'Tu as tenu ! Manche gagnée.' : nm[r.w] + ' a tenu jusqu\'au bout.'); }
    else if (this.ph === 'count') t = 'Manche ' + (this.rd + 1) + ' : les rôles s\'inversent. ' + (me === 'feu' ? 'Tu brûles !' : 'Tu es le pompier !');
    else if (this.ph === 'play') { if (this.p[this.seat].st > 0) t = 'Étourdi ! Attends…'; else t = me === 'feu' ? 'Tu BRÛLES : cours, ne te laisse pas arroser !' : 'Tu es le POMPIER : rattrape-le et arrose-le !'; cls = me === 'feu' ? 'feu' : 'pomp'; }
    if (this.ph === 'end' && this.res && this.res.rd !== this._saidRd) { this._saidRd = this.res.rd; this.say(t); }
    this.status.textContent = t; this.status.className = 'km-status ' + cls;
  }
  /* ---------- Particules (jet, flammes, fumée) ---------- */
  stepParticles(dt) {
    const B = this.p[this.br], F = this.p[1 - this.br];
    if (this.ph === 'play' || this.ph === 'end') {
      // flammes et fumée autour du brûlant
      const k = Math.max(0.15, this.fl / 100); for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, r = R * (0.8 + Math.random() * 0.4); this.part.push({ k: 'fl', x: B.x + Math.cos(a) * r, y: B.y + Math.sin(a) * r, vx: (Math.random() - .5) * 20, vy: (Math.random() - .5) * 20, t: 0, d: .3 + Math.random() * .3 * k, s: (4 + Math.random() * 5) * (0.5 + k * .7) }); }
      if (Math.random() < 0.5) this.part.push({ k: 'sm', x: B.x + (Math.random() - .5) * 14, y: B.y + (Math.random() - .5) * 14, vx: (Math.random() - .5) * 12, vy: (Math.random() - .5) * 12, t: 0, d: 1.2, s: 6 });
      // jet d'eau : gouttes en cône depuis l'embout
      if (this.jet && this.ph === 'play') { const nx = F.x + F.fx * (R + 4), ny = F.y + F.fy * (R + 4); for (let i = 0; i < 6; i++) { const a = Math.atan2(F.fy, F.fx) + (Math.random() - .5) * JET_ANG * 2, v = 260 + Math.random() * 120; this.part.push({ k: 'w', x: nx, y: ny, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, d: JET_LEN / v, s: 2 + Math.random() * 2.5, bx: this.hit ? B : null }); } }
      if (this.hit) for (let i = 0; i < 2; i++) this.part.push({ k: 'st', x: B.x + (Math.random() - .5) * 24, y: B.y + (Math.random() - .5) * 24, vx: (Math.random() - .5) * 30, vy: (Math.random() - .5) * 30, t: 0, d: .7, s: 5 });
    }
    for (const q of this.pr) if (q.k === 'b') this.part.push({ k: 'fl', x: q.x - Math.cos(q.a) * 6, y: q.y - Math.sin(q.a) * 6, vx: (Math.random() - .5) * 30, vy: (Math.random() - .5) * 30, t: 0, d: .3, s: 5 });
    for (const p of this.part) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.k === 'w') { if (this.obs.some(o => inRect(p.x, p.y, o)) || (p.bx && Math.hypot(p.x - p.bx.x, p.y - p.bx.y) < R)) p.t = p.d; } }
    this.part = this.part.filter(p => p.t < p.d); if (this.part.length > 600) this.part.splice(0, this.part.length - 600);
  }
  /* ---------- Dessin (tout vu de dessus) ---------- */
  draw(dt) {
    if (!this.sc || !this.cv.width) return; this.begin(); const g = this.g;
    this.drawFloor(g);
    for (const o of this.obs) this.drawObs(g, o);
    const B = this.p[this.br], F = this.p[1 - this.br];
    // ombres
    g.fillStyle = '#00000055'; for (const p of this.p) { g.beginPath(); g.ellipse(p.x + 3, p.y + 4, R, R * .9, 0, 0, 7); g.fill(); }
    this.drawParticles(g, 'sm');
    this.drawFireman(g, F, 1 - this.br); this.drawBurner(g, B, this.br);
    this.drawParticles(g, 'fl'); this.drawParticles(g, 'w'); this.drawParticles(g, 'st');
    for (const q of this.pr) this.drawProj(g, q);
    this.drawFx(g);
    if (this.ph === 'count') { const n = Math.ceil(this.pt - 0.2); g.fillStyle = '#050a1c99'; g.fillRect(0, 0, CW, CH); g.fillStyle = '#27e0b3'; g.font = '900 120px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n > 0 ? String(n) : 'Partez !', CW / 2, CH / 2); g.font = '800 20px system-ui'; g.fillStyle = '#fff'; g.fillText('Manche ' + (this.rd + 1) + ' : ' + (this.myRole === 'feu' ? 'tu brûles !' : 'tu es le pompier !'), CW / 2, CH / 2 + 90); }
    if (this.ph === 'end' && this.res) { g.fillStyle = '#050a1c88'; g.fillRect(0, CH / 2 - 44, CW, 88); g.fillStyle = this.res.w === this.seat ? '#27e0b3' : '#ff5470'; g.font = '900 34px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(this.res.why === 'out' ? 'Éteint !' : 'Il a tenu !', CW / 2, CH / 2 - 10); g.font = '800 18px system-ui'; g.fillStyle = '#fff'; g.fillText(this.res.w === this.seat ? 'Manche pour toi' : 'Manche pour ' + this.names()[this.res.w], CW / 2, CH / 2 + 24); }
    if (this.finger && this.ph === 'play') { g.strokeStyle = '#ffffff88'; g.lineWidth = 2; g.beginPath(); g.arc(this.finger.x, this.finger.y, 14, 0, 7); g.stroke(); }
    this.endDraw();
  }
  drawFloor(g) {
    const pont = im('pont');
    g.fillStyle = '#7a5a34'; g.fillRect(0, 0, CW, CH);
    if (pont) { // tuiles en miroir une colonne sur deux (la lumière de la tuile va de gauche à droite : le miroir supprime les bandes)
      const TW = 104, TH = 64.2; let c = 0;
      for (let x = 0; x < CW; x += TW - 1, c++) for (let y = 0; y < CH; y += TH - 1) { g.save(); if (c % 2) { g.translate(x + TW, y); g.scale(-1, 1); } else g.translate(x, y); g.drawImage(pont, 30, 14, 158, 116, 0, 0, TW, TH); g.restore(); }
    }
    // bordure : rebord de bois sombre ombré (lumière en haut à gauche)
    g.fillStyle = '#3a2813'; g.fillRect(0, 0, CW, 6); g.fillRect(0, CH - 6, CW, 6); g.fillRect(0, 0, 6, CH); g.fillRect(CW - 6, 0, 6, CH);
    const sh = g.createLinearGradient(0, 6, 0, 20); sh.addColorStop(0, '#0007'); sh.addColorStop(1, '#0000'); g.fillStyle = sh; g.fillRect(6, 6, CW - 12, 14);
    const sl = g.createLinearGradient(6, 0, 20, 0); sl.addColorStop(0, '#0007'); sl.addColorStop(1, '#0000'); g.fillStyle = sl; g.fillRect(6, 6, 14, CH - 12);
  }
  drawObs(g, o) {
    // ombre douce portée vers le bas à droite (lumière en haut à gauche)
    g.fillStyle = '#00000055'; g.beginPath(); g.roundRect ? g.roundRect(o.x + 4, o.y + 5, o.w, o.h, 4) : g.rect(o.x + 4, o.y + 5, o.w, o.h); g.fill();
    if (o.k === 'mur') {
      const t = im('mur'); if (!t) { g.fillStyle = '#8b94a3'; g.fillRect(o.x, o.y, o.w, o.h); return; }
      // recadrage « couvrir » : on garde les proportions de la pierre en prenant la bande centrale qui a la forme du mur
      const ra = o.w / o.h, sw = ra >= t.width / t.height ? t.width : t.height * ra, sh = ra >= t.width / t.height ? t.width / ra : t.height;
      g.drawImage(t, (t.width - sw) / 2, (t.height - sh) / 2, sw, sh, o.x, o.y, o.w, o.h); g.strokeStyle = '#1d1f26aa'; g.lineWidth = 1; g.strokeRect(o.x + .5, o.y + .5, o.w - 1, o.h - 1); return;
    }
    // caisses : rectangle = longue caisse (tournée si verticale), carré de 26 = baril, carré de 24 = petite caisse
    if (o.w !== o.h) { const t = im('caisse_h2'); if (!t) { g.fillStyle = '#a8703a'; g.fillRect(o.x, o.y, o.w, o.h); return; } if (o.w > o.h) g.drawImage(t, o.x, o.y, o.w, o.h); else { g.save(); g.translate(o.x + o.w / 2, o.y + o.h / 2); g.rotate(Math.PI / 2); g.drawImage(t, -o.h / 2, -o.w / 2, o.h, o.w); g.restore(); } return; }
    const t = im(o.w === 26 ? 'baril' : 'petite_caisse'); if (!t) { g.fillStyle = '#a8703a'; g.fillRect(o.x, o.y, o.w, o.h); return; }
    const k = Math.min(o.w / t.width, o.h / t.height), dw = t.width * k, dh = t.height * k; g.drawImage(t, o.x + (o.w - dw) / 2, o.y + (o.h - dh) / 2, dw, dh);
  }
  avatarOf(seat) { return seat === this.seat ? this.meA.avatar : this.oppA.avatar; }
  portrait(g, p, seat, r) { const im = avImg(this.avatarOf(seat)); g.save(); g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.clip(); if (im) g.drawImage(im, p.x - r, p.y - r, r * 2, r * 2); else { g.fillStyle = '#f3c9a0'; g.fill(); } g.restore(); }
  /** Pompier vu de dessus : casque rouge (bord + crête jaune dans le sens du regard), portrait au centre, extincteur rouge au côté, embout vers l'avant. */
  drawFireman(g, p, seat) {
    const a = Math.atan2(p.fy, p.fx); g.save(); g.translate(p.x, p.y); g.rotate(a);
    // extincteur (cylindre rouge vu de dessus = disque) tenu à droite, tuyau vers l'avant
    if (this.jet) { g.fillStyle = '#9ad8ff33'; g.beginPath(); g.moveTo(R + 4, 0); g.arc(R + 4, 0, JET_LEN, -JET_ANG, JET_ANG); g.closePath(); g.fill(); }
    g.fillStyle = '#c62828'; g.beginPath(); g.arc(2, R + 4, 9, 0, 7); g.fill(); g.strokeStyle = '#7a0f0f'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#e8e8e8'; g.beginPath(); g.arc(2, R + 4, 4, 0, 7); g.fill(); g.fillStyle = '#333'; g.beginPath(); g.arc(2, R + 4, 1.5, 0, 7); g.fill();
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 3.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(9, R + 4); g.quadraticCurveTo(R + 6, R + 2, R + 6, 2); g.stroke();
    g.fillStyle = '#2a2a2a'; g.fillRect(R + 2, -4, 11, 8); g.fillStyle = '#b0b0b0'; g.fillRect(R + 12, -3, 5, 6);
    g.restore();
    g.fillStyle = '#d32f2f'; g.beginPath(); g.arc(p.x, p.y, R + 3, 0, 7); g.fill(); g.strokeStyle = '#7a0f0f'; g.lineWidth = 2; g.stroke();
    this.portrait(g, p, seat, R - 3);
    g.save(); g.translate(p.x, p.y); g.rotate(a); g.fillStyle = '#ffd24d'; g.fillRect(2, -2.5, R - 1, 5); g.fillStyle = '#ffffffaa'; g.fillRect(-R - 1, -4, 4, 8); g.restore();
    if (this.wo > 0) { g.fillStyle = '#ff9a3c'; g.font = '800 11px system-ui'; g.textAlign = 'center'; g.fillText('eau coupée', p.x, p.y - R - 12); }
  }
  /** Brûlant vu de dessus : portrait entouré d'un anneau de flammes (les particules font le reste) ; étourdi = étoiles qui tournent. */
  drawBurner(g, p, seat) {
    const k = Math.max(0.15, this.fl / 100), t = performance.now() / 1000;
    const ex = im('explosion');
    if (ex) { const D = (R + 9 + 4 * k) * 2; g.save(); g.translate(p.x, p.y); g.rotate(t * 1.5); g.globalAlpha = .55 + .45 * k; g.drawImage(ex, -D / 2, -D / 2, D, D); g.restore(); g.globalAlpha = 1; } else {
    g.fillStyle = '#ff5a1f'; g.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28 + t * 2, r = R + 2 + Math.sin(t * 9 + i * 2.1) * 3 * k + 4 * k; g.lineTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r); } g.closePath(); g.fill(); }
    g.fillStyle = '#ffd24d'; g.beginPath(); g.arc(p.x, p.y, R + 1, 0, 7); g.fill();
    this.portrait(g, p, seat, R - 2);
    g.strokeStyle = '#ff9a3c'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, R - 2, 0, 7); g.stroke();
    if (p.st > 0) { g.fillStyle = '#ffd24d'; for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.09, x = p.x + Math.cos(a) * (R + 8), y = p.y + Math.sin(a) * (R + 8); g.beginPath(); for (let j = 0; j < 10; j++) { const rr = j % 2 ? 2.2 : 5, aa = j / 10 * 6.28 + t * 3; g.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr); } g.closePath(); g.fill(); } g.fillStyle = '#9ad8ff'; g.font = '800 11px system-ui'; g.textAlign = 'center'; g.fillText('étourdi', p.x, p.y - R - 12); }
  }
  drawProj(g, q) {
    g.save(); g.translate(q.x, q.y); g.rotate(q.a);
    if (q.k === 'b') { const gr = g.createRadialGradient(0, 0, 1, 0, 0, 12); gr.addColorStop(0, '#ffd24daa'); gr.addColorStop(1, '#ff3d0000'); g.fillStyle = gr; g.beginPath(); g.arc(-4, 0, 13, 0, 7); g.fill(); g.fillStyle = '#ff5a1faa'; g.beginPath(); g.moveTo(-6, -5); g.lineTo(-20, 0); g.lineTo(-6, 5); g.fill();
      const bo = im('bombe'); if (bo) { g.rotate(-Math.PI / 2); g.fillStyle = '#0006'; g.beginPath(); g.ellipse(2, 3, 7, 7.5, 0, 0, 7); g.fill(); g.drawImage(bo, -8, -10.5, 16, 20.3); } else { g.fillStyle = '#222'; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); } }
    else { g.fillStyle = '#9ad8ff'; g.beginPath(); g.ellipse(0, 0, 9, 5, 0, 0, 7); g.fill(); g.strokeStyle = '#1f5fa8'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(3, 0, 2, 0, 7); g.fill(); g.fillStyle = '#9ad8ff66'; g.beginPath(); g.moveTo(-8, -3); g.lineTo(-18, 0); g.lineTo(-8, 3); g.fill(); }
    g.restore();
  }
  drawParticles(g, kind) {
    for (const p of this.part) {
      if (p.k !== kind) continue; const u = p.t / p.d;
      if (kind === 'fl') { g.globalAlpha = (1 - u) * .9; g.fillStyle = u < .4 ? '#ffd24d' : u < .75 ? '#ff9a3c' : '#ff3d00'; g.beginPath(); g.arc(p.x, p.y, p.s * (1 - u * .6), 0, 7); g.fill(); }
      else if (kind === 'sm') { g.globalAlpha = (1 - u) * .35; g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(p.x, p.y, p.s + u * 14, 0, 7); g.fill(); }
      else if (kind === 'w') { g.globalAlpha = .85 - u * .5; g.fillStyle = u < .5 ? '#dff4ff' : '#7cc4ff'; g.beginPath(); g.arc(p.x, p.y, p.s + u * 3, 0, 7); g.fill(); }
      else { g.globalAlpha = (1 - u) * .6; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(p.x, p.y, p.s + u * 12, 0, 7); g.fill(); }
    }
    g.globalAlpha = 1;
  }
  drawFx(g) {
    for (const f of this.fx) {
      const k = f.t / f.d;
      if (f.k === 'flash') { g.globalAlpha = 1 - k; g.fillStyle = f.c; g.beginPath(); g.arc(f.x, f.y, 6 + k * 18, 0, 7); g.fill(); }
      else if (f.k === 'boom') { const ex = im('explosion'); if (ex) { const D = 24 + k * 64; g.globalAlpha = Math.min(1, (1 - k) * 1.6); g.drawImage(ex, f.x - D / 2, f.y - D / 2, D, D); } }
      else if (f.k === 'ring') { g.globalAlpha = 1 - k; g.strokeStyle = f.c; g.lineWidth = 4; g.beginPath(); g.arc(f.x, f.y, 10 + k * 40, 0, 7); g.stroke(); }
      else if (f.k === 'steam') { g.globalAlpha = (1 - k) * .8; g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { const a = i * 1.05 + k; g.beginPath(); g.arc(f.x + Math.cos(a) * k * 40, f.y + Math.sin(a) * k * 40, 8 + k * 16, 0, 7); g.fill(); } }
    }
    g.globalAlpha = 1;
  }
}
export default { id: 'kamikaze', name: 'Kamikaze', short: 'Trape-trape de feu : l\'un brûle et court, l\'autre est le pompier qui l\'arrose. Incline le téléphone pour courir.', how: RULES, create: ctx => new Kamikaze(ctx) };

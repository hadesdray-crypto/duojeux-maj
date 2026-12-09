// Visée commune : un réticule qu'on déplace sur l'arène (manette commune ou doigt), une ligne en pointillés du lanceur au point visé,
// une jauge de force qui monte et descend toute seule avec une zone verte, un gros bouton « Lancer ! » (ou un coup de bras : le geste ne
// décide que le MOMENT), la dispersion selon l'écart à la zone verte (déterministe), l'ombre du projectile pour esquiver, la marque laissée
// et l'écran « Comment ça marche ». Pas de boussole : tout ce qu'on voit à l'écran est ce qui compte.
// Branchement dans un jeu : const vs = new Visee(jeu, { ... }) ; vs.gauge et vs.btn vont dans les commandes ; vs.update(dt, axes) à chaque image ;
// vs.dragStart / dragMove / dragEnd depuis les doigts du canvas ; vs.motion(t, m) depuis le capteur de mouvement ; vs.draw(g, t) pour le réticule.
// Les unités du jeu sont des pixels du canvas ; la dispersion est calculée en mètres (ppm = pixels par mètre).
import { h } from './util.js';
import { css } from './winfx.js';
import { winOverlay } from './win.js';

/** Jauge : période d'un aller-retour (s) et demi-largeur de la zone verte (part de la jauge), selon la difficulté. */
export const GAUGES = { f: { per: 2.8, half: .13 }, m: { per: 2.0, half: .085 }, d: { per: 1.45, half: .05 } };
const tri = u => { u -= Math.floor(u); return u < .5 ? u * 2 : 2 - u * 2; };
const cl = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd01 = n => { let a = (n | 0) >>> 0; a = Math.imul(a ^ a >>> 15, a | 1); a ^= a + Math.imul(a ^ a >>> 7, a | 61); return ((a ^ a >>> 14) >>> 0) / 4294967296; };

/** Dispersion (en mètres) du point d'arrivée : err = écart entre le trait et le centre de la zone verte (0..1), half = demi-zone, rad = rayon d'impact (m).
 *  Dans la zone verte : au plus 0,4 rayon ; au-delà : grandit avec l'écart. Même entrée = même résultat (la direction vient de seed). */
export function scatter(err, half, rad, seed) {
  const r = err <= half ? .4 * rad * (err / half) : .4 * rad + (err - half) * 6, a = rnd01(Math.imul(seed | 0, -1640531535) + 12345) * Math.PI * 2;
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r };
}
export const seedOf = (x, y, g) => Math.round(x * 10) * 7919 + Math.round(y * 10) * 104729 + Math.round(g * 1000) * 13;

css('visee', '.vbox{display:flex;flex-direction:column;gap:8px;width:100%}'
  + '.vgauge{position:relative;flex:none;height:30px;border-radius:15px;border:3px solid #b87333;overflow:hidden;box-shadow:inset 0 3px 8px #000b,0 2px 0 #0008;'
  + 'background:repeating-linear-gradient(90deg,transparent 0 9.5%,#ffffff22 9.5% 10%),linear-gradient(#150d06,#2b1a0c)}'
  + '.vgauge .vz{position:absolute;top:0;bottom:0;background:linear-gradient(#7dffb0,#1fae5b);box-shadow:0 0 12px #3dff88aa;border-left:2px solid #d8ffe6;border-right:2px solid #d8ffe6}'
  + '.vgauge .vm{position:absolute;top:0;bottom:0;width:10px;margin-left:-5px;border-radius:5px;background:#fff;box-shadow:0 0 8px #fff,0 0 0 2px #000a}'
  + '.vgauge.ok .vm{background:#ffe27a;box-shadow:0 0 14px #ffd24d,0 0 0 2px #000a}'
  + '.vgauge.off{opacity:.35;transition:opacity .25s}.vgauge.shot{opacity:1;box-shadow:inset 0 3px 8px #000b,0 0 16px #ffd24d}.vgauge.ok .vz{filter:brightness(1.25)}'
  + '.vfire{transition:transform .12s,filter .12s}.vfire.vgo{transform:scale(1.03);filter:brightness(1.15)}.vfire:active{transform:scale(.97)}'
  + '.vfire{min-height:60px;font-size:1.25em;letter-spacing:1px;touch-action:none}'
  + '.vh-card{border-radius:14px;border:2px solid #b87333;background:linear-gradient(#f4e6c6,#e6d1a0);color:#3a2812;padding:8px 10px 10px;text-align:left;box-shadow:inset 0 2px 6px #fff8,0 2px 0 #0006}'
  + '.vh-card .vh-t{display:flex;align-items:center;gap:10px;font-weight:900;font-size:1.05em}.vh-card .vh-t .num{flex:0 0 30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,#ffe9a0,#e0a526 60%,#8a5a00);color:#3a2600;border:2px solid #fff6}'
  + '.vh-card canvas{display:block;width:100%;aspect-ratio:330/124;border-radius:10px;margin:6px 0 4px;border:2px solid #3a2410;background:#5b3a1b}'
  + '.vh-card p{margin:0;font-size:.92em;line-height:1.3}');

export class Visee {
  /** o : { area:{x0,y0,x1,y1}, start:{x,y}, from:{x,y}, speed (px/s), ppm, diff:()=>'f'|'m'|'d', rad:()=>mètres, zone:(r)=>0..1, label, onFire(shot) } */
  constructor(g, o) {
    this.g = g; this.o = o; this.r = { x: o.start.x, y: o.start.y }; this.on = false; this.gt = 0; this.gv = 0; this.zone = .5; this.cool = 0; this.drag = null; this.shot = null;
    this.v = { x: 0, y: 0 }; this.wasIn = false; this.pop = 0;   // vitesse du viseur (inertie douce), passage dans le vert, petit « pop » du viseur
    this.zoneEl = h('i', { class: 'vz' }); this.markEl = h('i', { class: 'vm' });
    this.gauge = h('div', { class: 'vgauge off', role: 'img', 'aria-label': 'Jauge de force : lance quand le trait est dans la zone verte' }, this.zoneEl, this.markEl);
    this.btn = h('button', { class: 'btn vfire', disabled: true, onpointerdown: e => { e.preventDefault(); this.fire('bouton'); }, onclick: () => this.fire('bouton') }, o.label || 'Lancer !');
  }
  get G() { return GAUGES[this.o.diff()] || GAUGES.m; }
  /** Début (on = true) ou fin (on = false) de la visée : réticule remis au départ, jauge repartie du début. */
  activate(on, label) {
    this.on = on; this.gt = 0; this.cool = .5; this.drag = null; this.r = { x: this.o.start.x, y: this.o.start.y }; this.v = { x: 0, y: 0 }; this.wasIn = false; this.pop = 0;
    this.btn.disabled = !on; if (label) this.btn.textContent = label; this.gauge.classList.toggle('off', !on); if (on) this.paint(); else this.markEl.style.left = '0%';
  }
  stop() { this.on = false; this.drag = null; this.btn.disabled = true; this.gauge.classList.add('off'); }
  paint() {
    const z = this.zone, hf = this.G.half, a = Math.max(0, z - hf), b = Math.min(1, z + hf);
    this.zoneEl.style.left = a * 100 + '%'; this.zoneEl.style.width = (b - a) * 100 + '%'; this.markEl.style.left = this.gv * 100 + '%';
    const ok = this.inZone; this.gauge.classList.toggle('ok', ok); this.btn.classList.toggle('vgo', this.on && ok);
  }
  get inZone() { return Math.abs(this.gv - this.zone) <= this.G.half; }
  /** ax = { x, y } de -1 à 1 (manette commune : sensors.tilt / tiltY), ou null. */
  update(dt, ax) {
    if (!this.on) return; const o = this.o; this.cool = Math.max(0, this.cool - dt);
    this.gt += dt; this.gv = tri(this.gt / this.G.per); this.pop = Math.max(0, this.pop - dt * 4);
    // Manette : le viseur prend de l'élan et ralentit en douceur (inertie courte : il s'arrête net en moins de 0,2 s quand on lâche).
    const f = v => { const a = Math.abs(v || 0); return a < .1 ? 0 : Math.sign(v) * Math.pow((a - .1) / .9, 1.3); };
    const tx = ax && !this.drag ? f(ax.x) * o.speed : 0, ty = ax && !this.drag ? f(ax.y) * o.speed : 0;
    const k = (want, cur) => 1 - Math.exp(-dt * (Math.abs(want) > Math.abs(cur) ? 11 : 22));
    this.v.x += (tx - this.v.x) * k(tx, this.v.x); this.v.y += (ty - this.v.y) * k(ty, this.v.y);
    if (Math.abs(this.v.x) < 1 && !tx) this.v.x = 0; if (Math.abs(this.v.y) < 1 && !ty) this.v.y = 0;
    if (!this.drag) { this.r.x += this.v.x * dt; this.r.y += this.v.y * dt; }
    // Doigt : le viseur file vers le point voulu sans à-coup (rattrape le doigt en moins de 0,1 s).
    else if (this.drag.tx != null) { const e = 1 - Math.exp(-dt * 30); this.r.x += (this.drag.tx - this.r.x) * e; this.r.y += (this.drag.ty - this.r.y) * e; }
    this.clamp(); this.zone = o.zone(this.r); this.paint();
    const inz = this.inZone; if (inz && !this.wasIn) { this.pop = 1; o.onGreen && o.onGreen(); } this.wasIn = inz;
  }
  clamp() { const a = this.o.area; this.r.x = cl(this.r.x, a.x0, a.x1); this.r.y = cl(this.r.y, a.y0, a.y1); }
  /** Doigt sur l'arène : le réticule suit le doigt (déplacement relatif, le doigt ne cache pas le viseur). q = point du canvas. */
  dragStart(q) { this.v = { x: 0, y: 0 }; this.drag = { qx: q.x, qy: q.y, rx: this.r.x, ry: this.r.y, tx: null, ty: null }; }
  dragMove(q) {
    const d = this.drag; if (!d) return; const a = this.o.area;
    d.tx = cl(d.rx + (q.x - d.qx), a.x0, a.x1); d.ty = cl(d.ry + (q.y - d.qy), a.y0, a.y1);
    if (!this.on) { this.r.x = d.tx; this.r.y = d.ty; }
  }
  dragEnd() { const d = this.drag; if (d && d.tx != null) { this.r.x = d.tx; this.r.y = d.ty; this.clamp(); } this.drag = null; }
  /** Mouvement du téléphone : un coup de bras lance (le geste ne décide que du moment). */
  motion(t, m) { if (this.on && this.cool <= 0 && m > 16) this.fire('geste'); }
  /** Lance : calcule la dispersion et appelle onFire(shot). shot = { aim, g, zone, inZone, err, dx, dy (m), src }. */
  fire(src) {
    if (!this.on) return null; this.on = false;
    if (this.drag && this.drag.tx != null) { this.r.x = this.drag.tx; this.r.y = this.drag.ty; this.clamp(); }   // on lance là où est le doigt
    const o = this.o, z = o.zone(this.r), err = Math.abs(this.gv - z), sc = scatter(err, this.G.half, o.rad(), seedOf(this.r.x, this.r.y, this.gv));
    const shot = { aim: { x: this.r.x, y: this.r.y }, g: this.gv, zone: z, inZone: err <= this.G.half, err, dx: sc.dx, dy: sc.dy, src };
    this.shot = shot; this.zone = z; this.paint(); this.btn.disabled = true; this.btn.classList.remove('vgo'); this.gauge.classList.add('off', 'shot'); setTimeout(() => this.gauge.classList.remove('shot'), 380);
    this.drag = null; this.v = { x: 0, y: 0 }; o.onFire(shot); return shot;
  }
  /** Réticule + ligne en pointillés du lanceur au point visé. ok = le réticule est sur la cible (il devient vert). */
  draw(g, t, ok) {
    if (!this.on) return; const f = this.o.from, r = this.r; reticle(g, f.x, f.y - 24, r.x, r.y, t, ok, this.pop);
  }
}

/** Dessin du viseur : pointillés qui avancent de (fx, fy) vers (x, y), anneau lumineux avec croix. */
export function reticle(g, fx, fy, x, y, t, ok, pop = 0) {
  const col = ok ? '#4dffa6' : '#ffe27a';
  g.save(); g.lineCap = 'round';
  g.strokeStyle = '#000a'; g.lineWidth = 6; g.setLineDash([2, 12]); g.beginPath(); g.moveTo(fx, fy); g.lineTo(x, y); g.stroke();
  g.strokeStyle = col; g.lineWidth = 3.5; g.setLineDash([2, 12]); g.lineDashOffset = -t * 26; g.beginPath(); g.moveTo(fx, fy); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
  g.shadowColor = col; g.shadowBlur = 14; g.lineWidth = 3.5; g.strokeStyle = col;
  g.beginPath(); g.arc(x, y, 15 + Math.sin(t * 5) * 1.2 + pop * pop * 6, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(x - 25, y); g.lineTo(x - 8, y); g.moveTo(x + 8, y); g.lineTo(x + 25, y); g.moveTo(x, y - 25); g.lineTo(x, y - 8); g.moveTo(x, y + 8); g.lineTo(x, y + 25); g.stroke();
  g.shadowBlur = 0; g.fillStyle = col; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); g.restore();
}
/** Ombre du projectile à l'endroit où il va tomber : petite au départ, elle grandit jusqu'au rayon d'impact r (u de 0 à 1). */
export function shadow(g, x, y, r, u) {
  const k = .4 + .6 * cl(u, 0, 1); g.save();
  const gr = g.createRadialGradient(x, y, 0, x, y, r * k); gr.addColorStop(0, 'rgba(10,2,0,.72)'); gr.addColorStop(.75, 'rgba(10,2,0,.55)'); gr.addColorStop(1, 'rgba(10,2,0,.08)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * k, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,84,112,' + (.45 + .5 * u) + ')'; g.lineWidth = 3; g.setLineDash([7, 6]); g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.setLineDash([]); g.restore();
}
/** Marque restée au sol là où un projectile est tombé (alpha faible pour les anciens lancers). */
export function mark(g, x, y, alpha, hit) {
  g.save(); g.globalAlpha = alpha; g.strokeStyle = hit ? '#27e0b3' : '#ffe9a0'; g.lineWidth = 3; g.lineCap = 'round';
  g.beginPath(); g.moveTo(x - 9, y - 9); g.lineTo(x + 9, y + 9); g.moveTo(x + 9, y - 9); g.lineTo(x - 9, y + 9); g.stroke();
  g.lineWidth = 2; g.beginPath(); g.arc(x, y, 13, 0, 7); g.stroke(); g.restore();
}

/** Écran « Comment ça marche » : une fenêtre commune (win.js) avec une carte illustrée par étape.
 *  o = { title, button, steps: [{ title, text, draw(g, w, h, t) }] } ; draw est appelé en boucle (t en secondes) sur un canvas de 330 x 124.
 *  Renvoie l'élément (ov.close() ferme) ; o.onClose() est appelé à la fermeture. */
export function howTo(game, o) {
  let raf = 0, done = false; const t0 = performance.now(), W = 330, H = 124, d = Math.min(2, window.devicePixelRatio || 1);
  const cards = o.steps.map((s, i) => {
    const cv = h('canvas', { width: W * d, height: H * d }); cv.getContext('2d').scale(d, d);
    return { s, cv, el: h('div', { class: 'vh-card' }, h('div', { class: 'vh-t' }, h('span', { class: 'num' }, String(i + 1)), h('span', {}, s.title)), cv, h('p', {}, s.text)) };
  });
  const ov = winOverlay(o.title || 'Comment ça marche', null, [{ label: o.button || 'J\'ai compris', onclick: () => ov.close() }], { over: 'howto' });
  ov.style.zIndex = 9; ov.style.background = '#050a1cf7'; ov.winBody.append(...cards.map(c => c.el));
  ov.close = () => { if (done) return; done = true; cancelAnimationFrame(raf); ov.remove(); o.onClose && o.onClose(); };
  game.sub && game.sub(() => { done = true; cancelAnimationFrame(raf); });
  const tick = () => {
    if (done || !ov.isConnected) { if (!done && !ov.isConnected) { done = true; } return; }
    const t = (performance.now() - t0) / 1000;
    for (const c of cards) { const g = c.cv.getContext('2d'); g.save(); g.clearRect(0, 0, W, H); try { c.s.draw(g, W, H, t); } catch (e) { console.error(e); } g.restore(); }
    raf = requestAnimationFrame(tick);
  };
  game.root.append(ov); tick();
  return ov;
}

// Lancer de hache : ton téléphone n'est plus une boussole. Tu vises avec un viseur lumineux sur l'arène (manette commune ou doigt),
// tu doses avec une jauge qui monte et descend (zone verte = bon dosage), tu lances au bouton « Lancer ! » ou d'un coup de bras.
// L'autre voit l'ombre de la hache grandir là où elle va tomber et a le temps d'esquiver. Tout est vu de dessus (arène, joueurs, hache, ombre).
// Honnêteté : la position réelle des téléphones n'est pas mesurée, c'est une simulation. Le système de visée est dans core/visee.js.
import { SensorDuo, brainFor, cl, avImg } from './pack_d_kit.js';
import { h, store } from '../core/util.js';
import { attachManette } from '../core/manette.js';
import { lerp } from '../core/level.js';
import { Visee, GAUGES, scatter, reticle, shadow, mark as markOld, howTo } from '../core/visee.js';
import { dessus, drawD } from '../core/dessus.js';
// Images vues de dessus (img/dessus) : sol de taverne, cible, joueurs, hache, hache plantée, marque d'impact
const SOL = dessus('img/dessus/pont.webp'), CIBLE = dessus('img/dessus/cible.webp'), J_ROUGE = dessus('img/dessus/hache_joueur_rouge.webp'), J_BLEU = dessus('img/dessus/hache_joueur_bleu.webp');
const HACHE = dessus('img/dessus/hache_0.webp'), PLANTEE = dessus('img/dessus/hache_plantee.webp'), IMPACT = dessus('img/dessus/impact.webp');
/** Planches de taverne : l'image est répétée (une ligne sur deux retournée pour que les bords se raccordent). */
const SOLC = {};
function sol(g, w, hh, tw) {
  if (!SOL.ok) return false; const key = w + 'x' + hh + 'x' + tw; let c = SOLC[key];
  if (!c) {   // plancher dessiné une seule fois dans un canvas caché, puis simplement recopié à chaque image
    const E = 9, sw = SOL.naturalWidth - 2 * E - 1, sh = SOL.naturalHeight - 2 * E - 1, th = tw * sh / sw;   // bords transparents rognés
    c = SOLC[key] = document.createElement('canvas'); c.width = w; c.height = hh; const k = c.getContext('2d');
    for (let y = 0, r = 0; y < hh; y += th, r++) for (let x = 0, q = 0; x < w; x += tw, q++) {
      k.save(); k.translate(x + (q % 2 ? tw : 0), y + (r % 2 ? th : 0)); k.scale(q % 2 ? -1 : 1, r % 2 ? -1 : 1); k.drawImage(SOL, E, E, sw, sh, 0, 0, tw, th); k.restore();
    }
    k.fillStyle = '#1a0d0433'; k.fillRect(0, 0, w, hh);
  }
  g.drawImage(c, 0, 0); return true;
}
/** Marque d'impact au sol (les anciens lancers sont plus pâles) ; l'anneau garde le code vert (touché) / jaune (raté). */
function mark(g, x, y, alpha, hit) {
  if (!IMPACT.ok) return markOld(g, x, y, alpha, hit);
  g.save(); g.globalAlpha = alpha; drawD(g, IMPACT, x, y, 46); g.strokeStyle = hit ? '#27e0b3' : '#ffe9a0'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 15, 0, 7); g.stroke(); g.restore();
}

const W = 360, H = 480, P = 40, ME = { x: 180, y: 380 }, OP = { x: 180, y: 90 };
const RAD = { f: 1.3, m: .9, d: .55 };
const FT = { f: 1.7, m: 1.4, d: 1.15 };                 // durée du vol de la hache (s) : plus court en Difficile
const WIN = 3;
const AREA = { x0: 24, y0: 34, x1: 336, y1: 312 };      // où le viseur peut aller (pixels de l'arène)
const BASE = D => .2 + .6 * cl((D - 1) / 5, 0, 1);      // place de la zone verte (0..1) pour viser l'autre, selon la distance choisie
export const zoneFor = (D, dist) => cl(BASE(D) * dist / (ME.y - OP.y), .12, .9);  // plus le viseur est loin de toi, plus il faut de force

/* Bruit de vent synthétisé : souffle filtré qui balaie, plus un battement de rotation. up = le son monte (arrivée). */
function whoosh(s, dur, up) {
  try {
    if (!store.get('sound', true)) return; s.beep(1, 1, 'sine', .001); const a = s.audio; if (!a) return; const n = a.sampleRate * dur | 0, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) { const u = i / n, rot = .55 + .45 * Math.sin(u * dur * 38); d[i] = (Math.random() * 2 - 1) * rot * Math.sin(Math.PI * u); }
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); src.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.4;
    const t = a.currentTime; f.frequency.setValueAtTime(up ? 300 : 1800, t); f.frequency.exponentialRampToValueAtTime(up ? 1800 : 260, t + dur); g.gain.value = .5;
    src.connect(f); f.connect(g); g.connect(a.destination); src.start(); src.stop(t + dur);
  } catch {}
}
function thud(s, big) { s.beep(big ? 90 : 140, 140, 'sawtooth', .4); setTimeout(() => s.beep(big ? 55 : 80, 160, 'square', .3), 40); }
const ZONES = ['Tête', 'Épaule', 'Ventre', 'Jambe'];

class Hache extends SensorDuo {
  constructor(ctx) {
    super(ctx); attachManette(this, { modes: ['tilt', 'stick', 'sticks', 'arrows', 'pad'] });
    this.rd = 0; this.pts = { me: 0, opp: 0 }; this.phase = 'idle'; this.fl = null; this.res = null; this.pos = { x: 0, y: 0 }; this.tgt = { x: 0, y: 0 }; this.opos = { x: 0, y: 0 };
    this.live = 0; this.drag = null; this.msgT = 0; this.sendT = 0; this.done = new Set(); this.marks = []; this.noteKey = '';
    this.hud(h('span', {}, 'Manche 1'), h('span', {}, ''));
    this.makeCanvas(W, H);
    this.vs = new Visee(this, {
      area: AREA, start: { x: OP.x, y: OP.y }, from: ME, speed: 230, ppm: P, label: 'Lancer !',
      diff: () => this.cfg.diff || 'm', rad: () => this.rad, zone: r => zoneFor(this.D, Math.hypot(r.x - ME.x, r.y - ME.y)), onFire: s => this.launch(s),
      onGreen: () => { if (store.get('sound', true)) this.s.beep(1320, 28, 'sine', .05); },   // petit « tic » discret quand le trait entre dans le vert
    });
    this.note = h('div', { class: 'pdbig', style: 'text-align:center;min-height:2.5em;padding:2px 8px;font-size:1em;line-height:1.2;display:flex;align-items:center;justify-content:center' }, '');
    this.root.insertBefore(this.note, this.cv);
    this.root.append(h('div', { class: 'controls', style: 'flex-direction:column;gap:8px;padding:8px 10px' }, this.vs.gauge, this.vs.btn));
    this.mo.cb = (t, m) => this.onMotion(t, m);
    this.cv.addEventListener('pointerdown', e => this.pd(e)); this.cv.addEventListener('pointermove', e => this.pm(e)); this.cv.addEventListener('pointerup', () => this.pu()); this.cv.addEventListener('pointercancel', () => this.pu());
    this.onRel('ax', m => this.gotAxe(m));
    this.onRel('hr', m => this.result(m.rd, !!m.hit, m.why));
    this.onNet('dp', m => { this.opos = { x: m.x, y: m.y }; });
    this.flow('Lancer de hache', 'Vise avec le viseur lumineux, lance quand la jauge est dans le vert.\nSi la hache tombe sur l\'autre, il perd la manche. Sinon, il la gagne.\nL\'autre voit l\'ombre de la hache et peut esquiver.\nPremier à 3 manches.', [
      { key: 'dist', label: 'Distance entre vous (mètres) : change la force à doser', choices: [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], def: 3 },
      { key: 'mode', label: 'Version (Adulte : humour noir, pour les grands, avec le code)', choices: [['n', 'Normale : cible'], ['a', 'Adulte : bonhomme dessiné']], def: 'n', grands: ['a'] },
      { key: 'diff', label: 'Difficulté (cercle d\'impact, zone verte, vitesse)', choices: [['f', 'Facile (grand)'], ['m', 'Moyen'], ['d', 'Difficile (petit)']], def: 'm' },
    ], false, () => this.newRound());
    this.showHow();
    this.loop(dt => this.update(dt));
  }
  get iThrow() { return (this.rd % 2 === 0) === this.isHost; }
  get D() { return +this.cfg.dist || 3; }
  get adult() { return this.cfg.mode === 'a'; }
  get rad() { return RAD[this.cfg.diff] || .9; }
  setNote(txt, col) { const k = txt + '|' + col; if (k === this.noteKey) return; this.noteKey = k; this.note.textContent = txt; this.note.style.color = col || '#fff'; }

  /* ----- Écran « Comment ça marche » (3 étapes dessinées avec les mêmes éléments que le jeu) ----- */
  showHow() {
    if (window.__noCountdown && !window.__forceHow) return;
    const self = this;
    this.how = howTo(this, { title: 'Comment ça marche', button: 'J\'ai compris', onClose: () => { const go = this.howGo; this.howGo = null; if (go) go(); }, steps: [
      { title: 'Viser', text: 'Déplace le viseur lumineux : incline le téléphone, utilise la manette ou glisse le doigt. Les pointillés montrent où ira la hache.', draw: (g, w, hh, t) => self.sceneAim(g, w, hh, t) },
      { title: 'Doser', text: 'La jauge monte et descend toute seule. Appuie sur « Lancer ! » (ou balance le bras) quand le trait est dans le vert.', draw: (g, w, hh, t) => self.sceneGauge(g, w, hh, t) },
      { title: 'Esquiver', text: 'Quand l\'autre lance, une ombre grandit là où la hache va tomber : sors du cercle avant qu\'elle arrive.', draw: (g, w, hh, t) => self.sceneDodge(g, w, hh, t) },
    ] });
  }
  /** Tant que la fenêtre d'explication est ouverte, je ne dis pas « prêt » à l'autre : la partie ne démarre pas sans moi. */
  rel(type, d = {}) { if (type === 'cal' && this.how && this.how.isConnected) { this.howGo = () => super.rel(type, d); return; } super.rel(type, d); }
  miniFloor(g, w, hh) {
    if (sol(g, w, hh, 150)) return;
    const fl = g.createLinearGradient(0, 0, 0, hh); fl.addColorStop(0, '#7a4f26'); fl.addColorStop(1, '#5b3a1b'); g.fillStyle = fl; g.fillRect(0, 0, w, hh);
    g.strokeStyle = '#3a2410'; g.lineWidth = 1.5; for (let y = 0; y < hh; y += 31) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let y = 0, k = 0; y < hh; y += 31, k++) for (let x = (k % 2) * 50 + 25; x < w; x += 100) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 31); g.stroke(); }
  }
  miniPawn(g, x, y, r, ring, im) {
    g.fillStyle = '#0a1a2f55'; g.beginPath(); g.ellipse(x + 2, y + 3, r, r * .8, 0, 0, 7); g.fill();
    g.strokeStyle = ring; g.lineWidth = 3; g.fillStyle = '#1b2a4a'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
    if (im) { g.save(); g.beginPath(); g.arc(x, y, r - 2, 0, 7); g.clip(); g.drawImage(im, x - r + 2, y - r + 2, 2 * r - 4, 2 * r - 4); g.restore(); }
  }
  sceneAim(g, w, hh, t) {
    const me = avImg(this.meA.avatar), op = avImg(this.oppA.avatar); this.miniFloor(g, w, hh); const T = 4, u = (t % T) / T, k = cl(u / .6, 0, 1), e = k * k * (3 - 2 * k), ox = 252, oy = 34, fx = 62, fy = 96;
    const rx = ox + (1 - e) * (-58 + Math.sin(t * 2) * 8), ry = oy + (1 - e) * (46 + Math.cos(t * 2.3) * 6), ok = Math.hypot(rx - ox, ry - oy) < 22;
    g.strokeStyle = '#ff547099'; g.lineWidth = 2.5; g.setLineDash([5, 5]); g.beginPath(); g.arc(ox, oy, 24, 0, 7); g.stroke(); g.setLineDash([]);
    this.miniPawn(g, ox, oy, 14, '#ff5470', op); this.miniPawn(g, fx, fy, 14, '#27e0b3', me);
    reticle(g, fx, fy - 14, rx, ry, t, ok);
  }
  sceneGauge(g, w, hh, t) {
    this.miniFloor(g, w, hh); const per = 2.2, v = Math.abs(((t % per) / per) * 2 - 1), v2 = 1 - v, zone = .5, half = .09, x0 = 22, gw = w - 44, gy = 16;
    g.fillStyle = '#150d06'; g.strokeStyle = '#b87333'; g.lineWidth = 3; g.beginPath(); g.roundRect(x0, gy, gw, 26, 13); g.fill(); g.stroke();
    g.save(); g.beginPath(); g.roundRect(x0, gy, gw, 26, 13); g.clip();
    const zg = g.createLinearGradient(0, gy, 0, gy + 26); zg.addColorStop(0, '#7dffb0'); zg.addColorStop(1, '#1fae5b'); g.fillStyle = zg; g.fillRect(x0 + (zone - half) * gw, gy, 2 * half * gw, 26);
    const mx = x0 + v2 * gw, ok = Math.abs(v2 - zone) <= half; g.fillStyle = ok ? '#ffe27a' : '#fff'; g.shadowColor = ok ? '#ffd24d' : '#fff'; g.shadowBlur = 8; g.fillRect(mx - 4, gy, 8, 26); g.restore();
    const press = ok ? 3 : 0, bx = 70, bw = 190, by = 62 + press;
    g.fillStyle = '#1f8f74'; g.beginPath(); g.roundRect(bx, 62 + 5, bw, 44, 18); g.fill();
    g.fillStyle = '#27e0b3'; g.beginPath(); g.roundRect(bx, by, bw, 44, 18); g.fill();
    g.fillStyle = '#04231c'; g.font = '800 20px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Lancer !', bx + bw / 2, by + 23);
    if (ok) this.axe(g, 296, 80 - Math.sin(t * 6) * 6, t * 9, .5);
  }
  sceneDodge(g, w, hh, t) {
    const me = avImg(this.meA.avatar); this.miniFloor(g, w, hh); const T = 3.6, u = (t % T) / T, f = cl(u / .78, 0, 1), lx = 140, ly = 64, rad = 30;
    const mv = cl((u - .12) / .35, 0, 1), em = mv * mv * (3 - 2 * mv), px = lx + em * 96;
    if (u < .95) shadow(g, lx, ly, rad, f);
    this.miniPawn(g, px, ly, 13, '#27e0b3', me);
    if (u < .78) { this.axe(g, lx - 6 * (1 - f), ly - 6 - (1 - f) * 44, f * 22, .45 + f * .35); }
    else { mark(g, lx, ly, .9, false); this.planted(g, lx, ly, .8); }
    g.strokeStyle = '#ffffffcc'; g.fillStyle = '#ffffffcc'; g.lineWidth = 2.5; g.setLineDash([4, 5]); g.beginPath(); g.moveTo(lx + 8, ly + 34); g.lineTo(lx + 92, ly + 34); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(lx + 98, ly + 34); g.lineTo(lx + 88, ly + 28); g.lineTo(lx + 88, ly + 40); g.closePath(); g.fill();
  }

  /* ----- Lancer : le viseur et la jauge décident, le geste ne décide que du moment ----- */
  onMotion(t, m) {
    if (this.paused || this.over || this.phase !== 'wait' || !this.iThrow || !this.started) return;
    this.live = m; this.vs.motion(t, m);
  }
  launch(s) {
    if (this.phase !== 'wait') return; this.phase = 'fly';
    const x = cl((s.aim.x - OP.x) / P + s.dx, -4.3, 4.3), d = cl((OP.y - s.aim.y) / P + s.dy, -6, 1.6), T = FT[this.cfg.diff] || 1.4;
    this.s.vibrate(s.inZone ? 40 : 70); whoosh(this.s, T * .8, false); this.s.beep(s.inZone ? 520 : 300, 60, 'triangle', .12);
    const msg = { rd: this.rd, x: +x.toFixed(2), d: +d.toFixed(2), T, e: +s.err.toFixed(3) };
    this.fl = { u: 0, T, mine: true, x, d, rd: this.rd, aim: s.aim }; this.rel('ax', msg); this.waitT = 0;
    this.setNote(s.inZone ? 'Bien dosé : la hache va où tu as visé !' : s.g < s.zone ? 'Trop faible : la hache part de travers.' : 'Trop fort : la hache part de travers.', s.inZone ? '#27e0b3' : '#ffb020');
  }
  /** Un doigt sur l'arène : à ton tour de lancer il déplace le viseur ; sinon il déplace ton personnage (esquive). */
  pd(e) {
    const q = this.vp(e);
    if (this.started && this.phase === 'wait' && this.iThrow && this.vs.on) { this.vs.dragStart(q); this.drag = { aim: true }; }
    else { this.drag = { aim: false }; this.pm(e); }
    try { this.cv.setPointerCapture(e.pointerId); } catch {}
  }
  pm(e) {
    const d = this.drag; if (!d) return; const q = this.vp(e);
    if (d.aim) this.vs.dragMove(q);
    else { this.tgt = { x: cl((q.x - ME.x) / P, -1.6, 1.6), y: cl((q.y - ME.y) / P, -1.3, 1.3) }; this.dragging = true; }
  }
  pu() { if (this.drag && this.drag.aim) this.vs.dragEnd(); this.drag = null; this.dragging = false; }
  vp(e) { const r = this.cv.getBoundingClientRect(), k = this.cv.width / r.width; return { x: ((e.clientX - r.left) * k - this.ox) / this.sc, y: ((e.clientY - r.top) * k - this.oy) / this.sc }; }

  newRound() {
    this.fl = null; this.res = null; this.phase = 'wait'; this.pos = { x: 0, y: 0 }; this.pv = { x: 0, y: 0 }; this.tgt = { x: 0, y: 0 }; this.msgT = performance.now();
    this.hudEl.children[0].textContent = 'Manche ' + (this.rd + 1); this.setStat(this.pts.me + ' / ' + WIN, this.pts.opp + ' / ' + WIN);
    this.vs.activate(this.iThrow, this.iThrow ? 'Lancer !' : 'À l\'autre de lancer');
    this.setNote(this.iThrow ? 'À toi ! Place le viseur sur l\'autre, puis lance quand le trait est dans le vert.' : this.oppA.name + ' va lancer. Prépare-toi à esquiver !', this.iThrow ? '#27e0b3' : '#ffb020');
    if (this.remi) this.net.send('rd', { rd: this.rd, thrower: this.iThrow ? 'me' : 'opp', cfg: this.cfg });
    if (this.iThrow) this.say('À toi de lancer !');
  }

  /* ----- Réception : l'ombre grandit, on esquive ----- */
  gotAxe(m) {
    if (m.rd !== this.rd || this.fl || this.over) return;
    this.phase = 'fly'; this.vs.stop();
    this.fl = { u: 0, T: m.T, mine: false, x: -m.x, d: m.d, rd: m.rd, lx: -m.x, ly: m.d };
    this.setNote('La hache arrive ! Sors de l\'ombre !', '#ff5470'); whoosh(this.s, m.T * .9, true); this.s.vibrate(90); this.say('Attention !');
  }
  result(rd, hit, why) {
    if (rd !== this.rd || this.done.has(rd) || this.over) return; this.done.add(rd);
    const f = this.fl; const imThrower = this.iThrow, myWin = imThrower ? hit : !hit;
    if (myWin) this.pts.me++; else this.pts.opp++;
    this.res = { hit, t: 0, mine: imThrower, why }; this.vs.stop();
    if (f) { f.u = Math.max(f.u, 1); if (imThrower) { this.marks.push({ x: OP.x + f.x * P, y: OP.y - f.d * P, rd, hit }); while (this.marks.length > 6) this.marks.shift(); } }
    if (hit) { this.s.vibrate(imThrower ? 80 : 400); thud(this.s, this.adult); } else this.s.sfx('block');
    if (hit && f) { const dy = imThrower ? -f.d - (-this.opos.y) : f.ly - this.pos.y, k = dy / this.rad; this.res.zone = k < -.5 ? 0 : k < -.1 ? 1 : k < .5 ? 2 : 3; if (this.res.zone === 0) this.s.beep(1200, 120, 'square', .2); }
    let txt = hit ? (imThrower ? 'Touché ! Tu gagnes la manche.' : 'Aïe, la hache t\'a eu. Manche perdue.') : (imThrower ? 'Raté ! ' + this.oppA.name + ' gagne la manche.' : 'Esquivé ! Tu gagnes la manche.');
    if (why === 'idle') txt = imThrower ? 'Trop long ! Manche perdue.' : this.oppA.name + ' n\'a pas lancé : manche pour toi.';
    this.setNote(txt, myWin ? '#27e0b3' : '#ff5470'); this.setStat(this.pts.me + ' / ' + WIN, this.pts.opp + ' / ' + WIN);
    if (this.remi) { const b = this.net; b.speak && b.speak(hit ? (imThrower ? 'hit' : 'gotHim') : 'block'); }
    this.phase = 'res'; this.resT = 0;
  }

  update(dt) {
    if (this.paused || this.over) { this.draw(); return; }
    if (this.started) {
      // déplacement de mon personnage (esquive) : manette commune (inclinaison, levier, flèches…) ou doigt ; au lancer il reste à sa place
      let t = this.tgt;
      if (this.iThrow && !(this.fl && !this.fl.mine)) t = this.tgt = { x: 0, y: 0 };
      else if (!this.dragging && this.s.orientSeen) t = { x: cl(this.s.tilt * 1.6, -1.6, 1.6), y: cl(this.s.tiltY * 1.2, -1.3, 1.3) };
      // déplacement souple : il accélère vers la place voulue et freine en arrivant (vitesse max 4 m/s), sans à-coup
      const pv = this.pv || (this.pv = { x: 0, y: 0 }), dx = t.x - this.pos.x, dy = t.y - this.pos.y;
      let wx = dx * 9, wy = dy * 9; const wn = Math.hypot(wx, wy); if (wn > 4) { wx *= 4 / wn; wy *= 4 / wn; }
      const ka = 1 - Math.exp(-dt * 16); pv.x += (wx - pv.x) * ka; pv.y += (wy - pv.y) * ka;
      this.pos.x += pv.x * dt; this.pos.y += pv.y * dt;
      if (Math.hypot(dx, dy) < 1e-3 && Math.hypot(pv.x, pv.y) < .02) { this.pos.x = t.x; this.pos.y = t.y; pv.x = pv.y = 0; }
      this.sendT += dt; if (this.sendT > .08 && !this.remi) { this.sendT = 0; this.net.send('dp', { x: +this.pos.x.toFixed(2), y: +this.pos.y.toFixed(2) }); }
      // visée : même manette commune que pour l'esquive
      if (this.vs.on && this.phase === 'wait') {
        this.vs.update(dt, this.s.orientSeen ? { x: this.s.tilt, y: this.s.tiltY } : null);
        const o = this.oppPx(); this.onTarget = Math.hypot(this.vs.r.x - o.x, this.vs.r.y - o.y) < this.rad * P;
        this.setNote(this.vs.inZone ? 'Dans le vert : lance !' : this.onTarget ? 'Sur la cible : attends le vert, puis lance.' : 'Place le viseur sur l\'autre, puis lance dans le vert.', this.vs.inZone ? '#27e0b3' : '#ffd24d');
      }
      const f = this.fl;
      if (f && this.phase === 'fly') {
        f.u += dt / f.T;
        if (!f.mine && f.u >= 1) { const dist2 = Math.hypot(this.pos.x - f.lx, this.pos.y - f.ly), hit = dist2 < this.rad; this.rel('hr', { rd: f.rd, hit }); this.result(f.rd, hit); }
        if (f.mine && f.u >= 1) { this.waitT = (this.waitT || 0) + dt; if (this.waitT > 3.5) { this.rel('hr', { rd: f.rd, hit: false }); this.result(f.rd, false); } }
      }
      if (this.phase === 'wait' && this.iThrow && performance.now() - this.msgT > 25000) { this.rel('hr', { rd: this.rd, hit: false, why: 'idle' }); this.result(this.rd, false, 'idle'); }
      if (this.phase === 'res') {
        this.resT += dt;
        if (this.resT > 2.2) {
          if (this.pts.me >= WIN || this.pts.opp >= WIN) { const w = this.pts.me >= WIN; this.phase = 'end'; this.finish(w, 'Manches : toi ' + this.pts.me + ' – ' + this.pts.opp + ' ' + this.oppA.name); }
          else { this.rd++; this.newRound(); }
        }
      }
    }
    this.draw();
  }
  /** Où je vois l'autre (en pixels de l'arène). */
  oppPx() { return { x: OP.x - this.opos.x * P, y: OP.y - this.opos.y * P }; }

  /* ----- Dessin : arène vue de dessus (toi en bas, l'autre en haut) ----- */
  axe(g, x, y, rot, sz) {
    if (HACHE.ok) { g.save(); g.translate(x, y); g.rotate(rot); g.scale(sz, sz); drawD(g, HACHE, -2, 14, 50); g.restore(); return; }
    g.save(); g.translate(x, y); g.rotate(rot); g.scale(sz, sz);
    const wd = g.createLinearGradient(-4, 0, 4, 0); wd.addColorStop(0, '#4a2a10'); wd.addColorStop(.45, '#a8692e'); wd.addColorStop(1, '#5a3314');
    g.fillStyle = wd; g.strokeStyle = '#25130a'; g.lineWidth = 1.6; g.beginPath(); g.roundRect(-3.5, -6, 7, 40, 3.5); g.fill(); g.stroke();
    g.strokeStyle = '#2b1708aa'; g.lineWidth = 1; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-2, 6 + i * 7); g.lineTo(2, 8 + i * 7); g.stroke(); }
    const gr = g.createLinearGradient(-26, -8, 0, 8); gr.addColorStop(0, '#5d6a80'); gr.addColorStop(.35, '#f2f7ff'); gr.addColorStop(.6, '#9fb0c8'); gr.addColorStop(1, '#6a7790');
    g.fillStyle = gr; g.strokeStyle = '#1d2433'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(-3, -9); g.quadraticCurveTo(-30, -16, -26, 8); g.quadraticCurveTo(-30, 18, -3, 14); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-22, -6); g.quadraticCurveTo(-25, 2, -22, 10); g.stroke();
    g.fillStyle = '#c9a227'; g.fillRect(-4.5, 12, 9, 4); g.restore();
  }
  /** Hache plantée dans le plancher (vue de dessus). */
  planted(g, x, y, sz) { if (!drawD(g, PLANTEE, x, y, 64 * sz)) this.axe(g, x, y, -.5, sz); }
  /** Cible à anneaux (version normale) */
  target(g, x, y, r) {
    if (drawD(g, CIBLE, x, y, r * 2.2)) return;
    const cols = ['#f4f1e8', '#d9323f', '#f4f1e8', '#d9323f', '#ffd24d']; g.save(); g.strokeStyle = '#2b1708'; g.lineWidth = 2;
    cols.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r * (1 - i * .2), 0, 7); g.fill(); g.stroke(); }); g.restore();
  }
  /** Bonhomme de dessin animé (version adulte) ; hurt = zone touchée ou -1 */
  char(g, x, y, id, hurt, t) {
    g.save(); g.translate(x, y); if (hurt >= 0) g.rotate(Math.sin(t * 30) * .08 * Math.max(0, 1 - t));
    g.fillStyle = '#0a1a2f55'; g.beginPath(); g.ellipse(0, 40, 26, 8, 0, 0, 7); g.fill();
    g.strokeStyle = '#1a1a1a'; g.lineWidth = 3; g.fillStyle = '#3a77d9'; g.beginPath(); g.roundRect(-16, -8, 32, 34, 8); g.fill(); g.stroke();
    g.fillStyle = '#2b3550'; g.beginPath(); g.roundRect(-14, 24, 12, 18, 4); g.roundRect(2, 24, 12, 18, 4); g.fill(); g.stroke();
    g.fillStyle = '#ffd7a8'; g.beginPath(); g.arc(0, -22, 17, 0, 7); g.fill(); g.stroke();
    const im = avImg(id); if (im) { g.save(); g.beginPath(); g.arc(0, -22, 15, 0, 7); g.clip(); g.drawImage(im, -15, -37, 30, 30); g.restore(); }
    else { g.fillStyle = '#111'; g.beginPath(); g.arc(-6, -24, 2.5, 0, 7); g.arc(6, -24, 2.5, 0, 7); g.fill(); }
    if (hurt >= 0) {
      const sy = [-30, -6, 8, 34][hurt]; g.fillStyle = '#d10f2a'; g.strokeStyle = '#7a0816'; g.lineWidth = 1.5;
      for (let i = 0; i < 9; i++) { const a = i * 0.7 + 1, d = 6 + (i * 7 % 15) * Math.min(1, t * 3); g.beginPath(); g.arc(Math.cos(a) * d, sy + Math.sin(a) * d, 3 + i % 3, 0, 7); g.fill(); }
      g.fillStyle = '#fff'; g.font = '900 14px system-ui'; g.textAlign = 'center'; g.fillText('SPLAT', 0, -52 - t * 10);
    }
    g.restore();
  }
  pawn(g, x, y, id, ring, name) {
    const hat = ring === '#ff5470' ? J_ROUGE : J_BLEU;
    if (hat.ok) { g.fillStyle = '#0a1a2f66'; g.beginPath(); g.ellipse(x + 3, y + 5, 22, 17, 0, 0, 7); g.fill(); drawD(g, hat, x, y, 50); g.fillStyle = '#fff'; g.strokeStyle = '#000b'; g.lineWidth = 3; g.font = '700 12px system-ui'; g.textAlign = 'center'; g.strokeText(name, x, y + 38); g.fillText(name, x, y + 38); return; }
    g.fillStyle = '#0a1a2f55'; g.beginPath(); g.ellipse(x + 3, y + 5, 22, 17, 0, 0, 7); g.fill();
    g.strokeStyle = ring; g.lineWidth = 4; g.fillStyle = '#1b2a4a'; g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill(); g.stroke();
    const im = avImg(id); if (im) { g.save(); g.beginPath(); g.arc(x, y, 19, 0, 7); g.clip(); g.drawImage(im, x - 19, y - 19, 38, 38); g.restore(); }
    g.fillStyle = '#fff'; g.font = '700 12px system-ui'; g.textAlign = 'center'; g.fillText(name, x, y + 38);
  }
  draw() {
    if (!this.cv.width) return; this.begin(); const g = this.g, now = performance.now() / 1000;
    if (!sol(g, W, H, 180)) {
      const fl = g.createLinearGradient(0, 0, 0, H); fl.addColorStop(0, '#7a4f26'); fl.addColorStop(1, '#5b3a1b'); g.fillStyle = fl; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#3a2410'; g.lineWidth = 2; for (let y = 0; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      for (let y = 0, k = 0; y < H; y += 40, k++) for (let x = (k % 2) * 60 + 30; x < W; x += 120) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 40); g.stroke(); }
    }
    g.strokeStyle = '#c9a22788'; g.setLineDash([8, 8]); g.beginPath(); g.moveTo(10, 235); g.lineTo(W - 10, 235); g.stroke(); g.setLineDash([]);
    const fle = this.fl, oppV = this.oppPx(), meV = { x: ME.x + this.pos.x * P, y: ME.y + this.pos.y * P };
    if (this.started && this.iThrow) {
      // cercle d'impact autour de l'adversaire (celui qu'on essaie de toucher)
      g.strokeStyle = '#ff547099'; g.lineWidth = 3; g.setLineDash([6, 6]); g.beginPath(); g.arc(oppV.x, oppV.y, this.rad * P, 0, 7); g.stroke(); g.setLineDash([]);
    }
    // marques des lancers précédents (plus pâles) : pour corriger la visée
    this.marks.forEach((m, i) => { if (m.rd === this.rd && fle && fle.mine) return; mark(g, m.x, m.y, i === this.marks.length - 1 ? .5 : .3, m.hit); });
    // ombre de la hache à l'endroit où elle va tomber : elle grandit pendant le vol (chez l'autre comme chez le lanceur)
    let land = null;
    if (fle) { land = fle.mine ? { x: OP.x + fle.x * P, y: OP.y - fle.d * P } : { x: ME.x + fle.lx * P, y: ME.y + fle.ly * P }; shadow(g, land.x, land.y, this.rad * P, Math.min(1, fle.u)); }
    const rs = this.res, hz = rs && rs.hit ? rs.zone : -1, tt = this.resT || 0;
    if (this.adult) {
      this.char(g, oppV.x, oppV.y, this.oppA.avatar, rs && rs.mine && rs.hit ? hz : -1, tt); this.char(g, meV.x, meV.y, this.meA.avatar, rs && !rs.mine && rs.hit ? hz : -1, tt);
    } else {
      this.target(g, oppV.x, oppV.y, 26); this.pawn(g, oppV.x, oppV.y + 40, this.oppA.avatar, '#ff5470', this.oppA.name); this.pawn(g, meV.x, meV.y, this.meA.avatar, '#27e0b3', 'Toi');
    }
    if (this.started && this.phase === 'wait' && this.iThrow) {
      const sw = Math.sin(performance.now() / 160) * .12 + Math.min(.6, this.live / 40); this.axe(g, ME.x + 82, ME.y + 52, -.3 - sw, 1.5);
      this.vs.draw(g, now, !!this.onTarget);
    }
    if (fle) {
      const u = Math.min(1, fle.u), lift = Math.sin(u * Math.PI);
      let x, y;
      if (fle.mine) {
        const hx = ME.x + 82, hy = ME.y + 52, b = .1;            // la hache part de la main : court recul (élan) puis elle file
        if (u < b) { const k = Math.sin(Math.PI * u / b); x = hx + 6 * k; y = hy + 12 * k; }
        else { const v = (u - b) / (1 - b), e = .45 * v + .55 * (1 - (1 - v) * (1 - v)); x = hx + (land.x - hx) * e; y = hy + (land.y - hy) * e; }
      }
      else { const sx = land.x + (180 - land.x) * .35, sy = 20; x = sx + (land.x - sx) * u; y = sy + (land.y - sy) * u; }
      if (u < 1) { g.fillStyle = '#0006'; g.beginPath(); g.ellipse(x, y, 11, 6, 0, 0, 7); g.fill(); }
      if (fle.mine && (this.res || fle.u >= 1)) { g.strokeStyle = this.res && this.res.hit ? '#27e0b3' : '#ffd24d'; g.lineWidth = 4; g.beginPath(); g.arc(land.x, land.y, 16, 0, 7); g.stroke(); }
      if (u >= 1) { mark(g, land.x, land.y, .55, false); this.planted(g, land.x, land.y, .9); }
      else if (fle.mine) {
        if (u < .1) this.axe(g, x, y, -.3 - .6 * Math.sin(Math.PI * u / .1), 1.5);
        else { const v = (u - .1) / .9, l2 = Math.sin(v * Math.PI); this.axe(g, x, y - l2 * 24, -.3 + v * 25, 1.5 - .6 * Math.min(1, v * 3) + l2 * .8); }
      } else this.axe(g, x, y - lift * 24, u * 28, .9 + lift * .8);
    }
    if (this.res) {
      const t = this.resT || 0, hit = this.res.hit; const tx = land ? land.x : OP.x, ty = land ? land.y : OP.y;
      g.save(); g.globalAlpha = Math.max(0, 1 - t / 2.2); g.fillStyle = hit ? '#ff9a1f' : '#cfe8ff'; g.font = '900 34px system-ui'; g.textAlign = 'center'; g.fillText(hit ? 'TOUCHÉ !' : 'RATÉ', 180, 235);
      g.strokeStyle = hit ? '#ff5470' : '#cfe8ff'; g.lineWidth = 5; g.beginPath(); g.arc(tx, ty, 10 + t * 40, 0, 7); g.stroke(); g.restore();
    }
    this.endDraw();
  }
}

/* Rémi : vise et dose avec le même système (erreur de visée + écart à la zone verte selon son niveau), esquive selon son niveau (se branche sans toucher à remi.js). */
function brain(b) {
  let cfg = { dist: 3, diff: 'm' }, rd = 0, run = false, pos = { x: 0, y: 0 };
  const rnd = (a, c) => a + Math.random() * (c - a), gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  let pz = false;
  b.recv = {
    pz: m => { pz = !!m.on; },
    cfg: m => { if (m.cfg) cfg = m.cfg; },
    rd: m => {
      rd = m.rd; if (m.cfg) cfg = m.cfg; run = true; pos = { x: 0, y: 0 };
      if (m.thrower === 'opp') b.after(rnd(2200, 4200), () => {
        if (!run || pz) return;
        const rad = RAD[cfg.diff] || .9, G = GAUGES[cfg.diff] || GAUGES.m;
        const ax = gauss() * lerp(.7, .12), ay = gauss() * lerp(.7, .12);          // erreur de visée (mètres) : il place son viseur à côté de toi
        const ge = Math.abs(gauss()) * lerp(.3, .05);                                // écart à la zone verte quand il lance
        const sc = scatter(ge, G.half, rad, rd * 131 + 7);
        const x = cl(ax + sc.dx, -4.3, 4.3), d = cl(ay + sc.dy, -6, 1.6);
        b.emit('ax', { rd, x, d, e: +ge.toFixed(3), T: FT[cfg.diff] || 1.4, _i: null });
      });
    },
    ax: m => {
      const lx = -m.x, ly = m.d, rad = RAD[cfg.diff] || .9, nominal = Math.hypot(lx, ly), dodge = Math.random() < lerp(.2, .8);
      const fin = dodge ? Math.max(nominal, rad * 1.45) : nominal; const ang = Math.atan2(-ly || 1, -lx || 1);
      if (dodge) { const tx = lx + Math.cos(ang) * rad * 1.5, ty = ly + Math.sin(ang) * rad * 1.5, t0 = performance.now(); const iv = setInterval(() => { const u = Math.min(1, (performance.now() - t0) / 600); pos = { x: tx * u, y: ty * u }; b.emit('dp', pos); if (u >= 1) clearInterval(iv); }, 70); b.timers.push(iv); }
      b.after(m.T * 1000 + 120, () => { if (pz) return; b.emit('hr', { rd: m.rd, hit: fin < rad, _i: null }); });
    },
    hr: () => { run = true; },
  };
}
export default {
  id: 'hache', name: 'Lancer de hache', short: 'Vise avec le viseur, dose avec la jauge : la hache vole vers l\'autre, qui doit l\'esquiver.',
  how: ['Choisissez la distance et la difficulté.', 'Viser : déplace le viseur lumineux (incline le téléphone, manette ou doigt) ; les pointillés montrent où ira la hache.', 'Doser : la jauge monte et descend ; appuie sur « Lancer ! » (ou balance le bras) quand le trait est dans le vert.', 'Esquiver : une ombre grandit là où la hache va tomber ; sors du cercle avant qu\'elle arrive.', 'Si la hache tombe dans le cercle, l\'autre perd la manche. Premier à 3 manches. Simulation : rien n\'est lancé pour de vrai.'],
  create: ctx => { brainFor(ctx.net, brain); return new Hache(ctx); },
};

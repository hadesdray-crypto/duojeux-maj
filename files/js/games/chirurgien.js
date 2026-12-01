// Main de chirurgien, façon « Docteur Maboule » : les deux joueurs font EXACTEMENT la même opération (même patient, mêmes pièces, mêmes couloirs, même ordre,
// tirés avec la graine commune), le plus vite possible. Règle unique : chaque erreur (toucher un bord) ajoute 3 secondes ; le plus petit temps gagne.
// La pince se pilote en vitesse : inclinaison (sensors.tilt / tiltY, ou une manette qui les écrit), boutons, ou doigt posé n'importe où (pavé tactile).
import { Duo } from '../core/kit.js';
import { h, store } from '../core/util.js';
import { seg, optRow } from '../core/win.js';
import { ready, sprC } from '../core/sprites.js';
import { winBadge } from '../core/winfx.js';
import { avatarSvg } from '../core/avatars.js';
import { level } from '../core/level.js';
import { registerBrain } from '../core/remi.js';
import { tiltSetup, calibPhase, gameMenu, rulesList } from '../core/calib.js';
import { BW, BH, VMAX, PENALTY, LEVELS, LEVEL_KEYS, makeCourse, Pince, planRemi } from '../core/chirurgien_course.js';
import { drawBoard, drawCourse, drawPiece, drawTweezers } from '../core/chirurgien_art.js';

const TOUCH_V = 260, TOUCH_GAIN = 1.25;   // doigt : déplacement relatif (comme un pavé tactile), mais jamais de saut : vitesse limitée
const curve = (x, y) => { const m = Math.hypot(x, y); if (m < .04) return [0, 0]; const k = Math.pow(Math.min(1, m), 1.35) / m; return [x * k, y * k]; }; // courbe sur la force de l'inclinaison (la direction reste exacte) : doux au centre, plein à fond
const r1 = v => Math.round(v * 10) / 10;
const fmt = v => v == null ? '—' : r1(v).toFixed(1).replace('.', ',') + ' s';
const errTxt = e => e + (e > 1 ? ' erreurs' : ' erreur');
const pips = (n, tot) => Array.from({ length: tot }, (_, i) => i < n ? '●' : '○').join('');

class Chir extends Duo {
  constructor(ctx) {
    super(ctx); tiltSetup(this); this.ownCountdown = true;
    this.lv = store.get('chir.lv', 'normal'); if (!LEVELS[this.lv]) this.lv = 'normal';
    this.course = null; this.pince = null; this.started = false; this.t = 0; this.myDone = null; this.man = { x: 0, y: 0 }; this.pend = { x: 0, y: 0 }; this.finger = null;
    this.alarm = 0; this.fx = []; this.trail = []; this.sendT = 0; this.waitT = 0; this.sig = '';
    this.opp = { n: 0, e: 0, t: 0, at: 0, done: null, dnf: false };
    this.pl.style.display = 'none';
    this.hud(h('span', {}, 'Chaque erreur : +' + PENALTY + ' s'));
    this.hudEl.style.fontSize = '.92em';
    this.panel = h('div', { style: 'display:flex;gap:6px;padding:4px 6px;background:#0008' }); this.pl.after(this.panel);
    this.makeCanvas(BW, BH);
    const pad = (l, dx, dy) => h('button', { class: 'btn sec', style: 'touch-action:none', onpointerdown: e => { e.preventDefault(); this.man = { x: dx, y: dy }; }, onpointerup: () => { this.man = { x: 0, y: 0 }; }, onpointerleave: () => { this.man = { x: 0, y: 0 }; }, onpointercancel: () => { this.man = { x: 0, y: 0 }; } }, l);
    this.pads = h('div', { class: 'controls' }, pad('Gauche', -.75, 0), pad('Bas', 0, .75), pad('Haut', 0, -.75), pad('Droite', .75, 0));
    this.root.append(this.pads);
    this.wireFinger();
    this.onNet('prog', m => { this.opp.n = m.n | 0; this.opp.e = m.e | 0; this.opp.t = +m.c || 0; this.opp.at = performance.now(); });
    this.onNet('done', m => { this.opp.done = +m.tt; this.opp.e = m.e | 0; this.opp.n = m.n == null ? (this.course ? this.course.pieces.length : 0) : m.n | 0; this.opp.c = m.c; this.conclude(); });
    this.onNet('dnf', m => { this.opp.dnf = true; this.opp.e = m.e | 0; this.opp.n = m.n | 0; this.opp.t = +m.c || this.opp.t; if (!this.over) this.end('win', this.oppA.name + ' n\'a pas pu te battre.'); });
    this.gate2();
    gameMenu(this);
    this.loop(dt => this.update(dt));
  }
  /* ----- départ commun : l'hôte choisit le niveau, la graine donne le même parcours aux deux ----- */
  gate2() {
    const lvTxt = h('div', { class: 'txt' }, LEVELS[this.lv].txt);
    const sg = seg(LEVEL_KEYS.map(k => [k, LEVELS[k].name]), this.lv, k => { if (!this.isHost) return; this.lv = k; store.set('chir.lv', k); lvTxt.textContent = LEVELS[k].txt; this.net.send('cfg', { lv: k }); }, { btnCls: 'pc-chip', disabled: !this.isHost, attrs: k => ({ 'data-k': k }) });
    const paint = () => sg.set(this.lv);
    const box = optRow(this.isHost ? 'Niveau (choisi par l\'hôte)' : 'Niveau choisi par l\'hôte', sg.el, lvTxt);
    this.onNet('cfg', m => { if (this.gone || this.isHost || !LEVELS[m.lv]) return; this.lv = m.lv; paint(); lvTxt.textContent = LEVELS[m.lv].txt; });
    this.onNet('goack', () => { this.acked = true; });
    this.onNet('go', m => { this.net.send('goack'); if (this.gone) return; this.gone = true; if (LEVELS[m.lv]) this.lv = m.lv; this.clearMessage(); this.prep(m.seed); });
    this.message('Main de chirurgien', 'Même opération pour les deux : le plus rapide gagne !', []);
    rulesList(this, ['Vous faites la même opération, dans le même ordre. La pince : incline le téléphone, ou glisse le doigt n\'importe où (comme un pavé tactile).',
      'Pose la pointe sur chaque pièce un instant pour la retirer, puis ramène tout au plateau.',
      'Toucher un bord : bzzz, le nez du patient devient rouge. Chaque erreur ajoute ' + PENALTY + ' secondes à ton temps.',
      'Le plus petit temps gagne : chrono + ' + PENALTY + ' s par erreur.']);
    this.msg.append(box); paint();
    if (this.isHost) this.msg.append(h('button', { class: 'btn', onclick: () => {
      if (this.gone) return; this.gone = true; const seed = (Math.random() * 1e9) | 0;
      this.net.send('cfg', { lv: this.lv }); this.net.send('go', { seed, lv: this.lv }); this.clearMessage(); this.prep(seed);
      if (!this.remi) { let n = 0; const iv = setInterval(() => { if (this.acked || ++n > 10 || !this.alive) clearInterval(iv); else this.net.send('go', { seed, lv: this.lv }); }, 1500); this.sub(() => clearInterval(iv)); }
    } }, 'Commencer'));
    else this.msg.append(h('p', { class: 'mut' }, 'Attends que l\'hôte lance.'));
  }
  prep(seed) {
    this.course = makeCourse(seed, this.lv); this.pince = new Pince(this.course); this.opp = { n: 0, e: 0, t: 0, at: 0, done: null, dnf: false };
    calibPhase(this, { title: 'Calibration', text: 'Prends ta position, puis appuie sur Prêt. Départ 3-2-1 quand les deux joueurs sont prêts.', go: () => { this.started = true; this.t = 0; this.t0 = this.lastNow = performance.now(); this.opp.at = performance.now(); this.say('Opération !'); } });
  }
  /* ----- commandes ----- */
  wireFinger() {
    const cv = this.cv, per = () => { const r = cv.getBoundingClientRect(); return (cv.width / Math.max(1, r.width)) / (this.sc || 1); };
    cv.addEventListener('pointerdown', e => { if (this.finger) return; e.preventDefault(); this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch {} });
    cv.addEventListener('pointermove', e => { const f = this.finger; if (!f || f.id !== e.pointerId) return; const k = per() * TOUCH_GAIN; this.pend.x += (e.clientX - f.x) * k; this.pend.y += (e.clientY - f.y) * k; f.x = e.clientX; f.y = e.clientY; });
    const up = e => { if (this.finger && this.finger.id === e.pointerId) this.finger = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('lostpointercapture', up);
  }
  /** Vitesse voulue (unités/s) : inclinaison ou manette quand elle est vue, sinon les boutons. */
  inputVel() {
    const s = this.s, tx = s.orientSeen ? s.tilt : this.man.x, ty = s.orientSeen ? s.tiltY : this.man.y;
    if (!s.orientSeen) return [tx * VMAX, ty * VMAX];
    const [cx, cy] = curve(tx, ty); return [cx * VMAX, cy * VMAX];
  }
  adj() { return this.t + PENALTY * this.pince.errors; }
  oppTime() { const o = this.opp; if (o.done != null) return o.done; if (!this.started || !o.at) return 0; return o.t + (performance.now() - o.at) / 1000 + PENALTY * o.e; }
  /* ----- partie ----- */
  update(dt) {
    this.alarm = Math.max(0, this.alarm - dt); this.fx = this.fx.filter(f => (f.t += dt) < f.life);
    this.pads.style.display = this.s.orientSeen ? 'none' : '';
    if (this.course && this.started && !this.over && this.myDone == null) {
      const P = this.pince, now = performance.now(); dt = Math.min(.12, (now - (this.lastNow || now)) / 1000); this.lastNow = now; this.t = (now - this.t0) / 1000; // chrono en temps réel (même sur un téléphone lent), mouvement par petits pas
      let [vx, vy] = this.inputVel(), dx = vx * dt, dy = vy * dt;
      const pm = Math.hypot(this.pend.x, this.pend.y); if (pm > 0.01) { const m = Math.min(pm, TOUCH_V * dt); dx += this.pend.x / pm * m; dy += this.pend.y / pm * m; this.pend.x -= this.pend.x / pm * m; this.pend.y -= this.pend.y / pm * m; }
      if (pm > 80) { this.pend.x *= 80 / pm; this.pend.y *= 80 / pm; }
      const hit0 = P.hit; P.move(dx, dy);
      const lt = this.trail[this.trail.length - 1]; if (!lt || Math.hypot(lt.x - P.x, lt.y - P.y) > 3) { this.trail.push({ x: P.x, y: P.y }); if (this.trail.length > 60) this.trail.shift(); }
      if (P.hit > hit0) this.onError();
      const ev = P.tickGrip(dt);
      if (ev === 'piece') { this.s.sfx('ok'); this.s.vibrate(35); const pc = this.course.pieces[P.k - 1]; this.fx.push({ k: 'spark', x: pc.x, y: pc.y, t: 0, life: .7 }, { k: 'txt', x: pc.x, y: pc.y - 18, t: 0, life: 1, s: 'Retiré !', c: '#7dffb0' }); this.sendProg(); }
      if (ev === 'fin') { this.finishMine(); return; }
      this.sendT += dt; if (this.sendT > .25) this.sendProg();
      if (this.opp.done != null && this.adj() > this.opp.done) { this.net.send('dnf', { n: Math.min(P.k, this.course.pieces.length), e: P.errors, c: r1(this.t) }); this.myDnf = true; this.end('lose', this.oppA.name + ' a fini plus vite : ' + fmt(this.opp.done) + '.'); return; }
    }
    this.syncPanel(); this.draw();
  }
  sendProg() { this.sendT = 0; const P = this.pince; this.net.send('prog', { n: Math.min(P.k, this.course.pieces.length), e: P.errors, c: r1(this.t) }); }
  onError() {
    this.alarm = .7; this.s.vibrate(140); this.s.beep(150, 150, 'sawtooth', .22); setTimeout(() => { if (this.alive) this.s.beep(105, 240, 'sawtooth', .22); }, 130);
    this.fx.push({ k: 'txt', x: this.pince.x, y: this.pince.y - 16, t: 0, life: 1.1, s: 'BZZZ ! +' + PENALTY + ' s', c: '#ff6a7e' }); this.sendProg();
  }
  finishMine() {
    const P = this.pince; this.myDone = r1(this.t + PENALTY * P.errors); this.s.sfx('win');
    this.net.send('done', { tt: this.myDone, c: r1(this.t), e: P.errors, n: this.course.pieces.length });
    this.conclude();
  }
  /** Quand les deux ont fini : on compare les temps (chrono + pénalités). */
  conclude() {
    if (this.over || this.myDone == null || this.opp.done == null) return;
    const a = this.myDone, b = this.opp.done;
    if (a === b) this.end('tie', 'Exactement le même temps !'); else this.end(a < b ? 'win' : 'lose', a < b ? 'Tu as été plus rapide.' : this.oppA.name + ' a été plus rapide.');
  }
  /** Écran de fin : les deux temps, les erreurs et les pénalités côte à côte. */
  end(kind, detail) {
    const P = this.pince, N = this.course.pieces.length, me = { n: Math.min(P.k, N), e: P.errors, c: this.myDone != null ? r1(this.t) : null, tt: this.myDone }, op = this.opp;
    const col = (name, d, tt, mineSide) => h('div', { style: 'flex:1;min-width:0;text-align:center' }, h('div', { style: 'font-weight:800' }, name),
      h('div', { class: 'mut' }, d.n + '/' + N + ' pièces'), h('div', {}, errTxt(d.e)), h('div', { class: 'mut' }, d.e ? '+' + d.e * PENALTY + ' s de pénalité' : 'aucune pénalité'),
      h('div', { style: 'font-size:1.5em;font-weight:900;margin-top:4px;color:' + (tt == null || (kind === 'win' && !mineSide) || (kind === 'lose' && mineSide) ? '#ff9a6a' : '#27e0b3') }, tt != null ? fmt(tt) : 'pas fini'));
    const table = h('div', { class: 'duel', style: 'display:flex;gap:10px;width:100%;margin:2px auto' },
      col('Toi', me, me.tt, true), h('div', { style: 'width:2px;background:#ffffff22' }), col(this.oppA.name, { n: op.n, e: op.e }, op.done, false));
    if (kind === 'tie') { this.over = true; this.record(false); this.s.sfx('ok'); this.message('Égalité !', detail, [{ label: 'Rejouer', onclick: () => this.askReplay() }, { label: 'Menu des jeux', cls: 'sec', onclick: () => this.ctx.exit() }]); }
    else this.finish(kind === 'win', detail);
    if (this.msg) this.msg.insertBefore(table, this.msg.querySelector('button'));
  }
  finish(win, d) { super.finish(win, d); winBadge(this, win, win ? null : 'n_alarm'); }
  /* ----- affichage ----- */
  syncPanel() {
    const c = this.course, P = this.pince, N = c ? c.pieces.length : 0, T = n => n.toFixed(1).replace('.', ',') + ' s';
    const mine = !c ? { t: '0,0 s', s: '' } : { t: this.myDone != null ? T(this.myDone) : T(this.started ? this.adj() : 0), s: pips(Math.min(P.k, N), N) + ' · ' + errTxt(P.errors) + (this.myDone != null ? ' · terminé' : '') };
    const o = this.opp, op = !c ? { t: '0,0 s', s: '' } : { t: T(o.dnf ? o.t + PENALTY * o.e : this.oppTime()), s: pips(o.done != null ? N : o.n, N) + ' · ' + errTxt(o.e) + (o.done != null ? ' · terminé' : o.dnf ? ' · éliminé' : '') };
    const sig = [mine.t, mine.s, op.t, op.s, this.meA.name, this.oppA.name, this.oppA.avatar].join('|'); if (sig === this.sig) return; this.sig = sig;
    const card = (a, d, me) => h('div', { style: 'flex:1;min-width:0;display:flex;gap:6px;align-items:center;padding:3px 6px;border-radius:12px;background:#0b1830;border:2px solid ' + (me ? '#27e0b3' : '#e08a2f') },
      h('div', { html: avatarSvg(a.avatar, 36), style: 'flex:none;line-height:0' }), h('div', { style: 'min-width:0;flex:1' },
        h('div', { style: 'font-weight:800;font-size:.8em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, a.name),
        h('div', { style: 'font-weight:900;font-size:1.15em;line-height:1.1;font-variant-numeric:tabular-nums' }, d.t),
        h('div', { class: 'mut', style: 'font-size:.68em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.5px' }, d.s)));
    this.panel.replaceChildren(card(this.meA, mine, true), card(this.oppA, op, false));
  }
  draw() {
    if (!this.cv.width) return; this.begin(); const g = this.g, c = this.course, tm = performance.now() / 1000;
    if (!c) { g.fillStyle = '#10303a'; g.fillRect(0, 0, BW, BH); this.endDraw(); return; }
    const P = this.pince, N = c.pieces.length, art = ready();
    drawBoard(g, c, this.alarm); drawCourse(g, c, this.started ? P.k : 0, tm);
    c.pieces.forEach((p, i) => { if (i >= P.k) drawPiece(g, p.key, p.x, p.y, p.r / 19 * 1.05, tm + i); });
    // cible actuelle : anneau doré qui pulse
    const T = P.k < N ? c.pieces[P.k] : c.tray; g.strokeStyle = '#ffd36b'; g.lineWidth = 3; g.setLineDash([6, 5]); g.beginPath(); g.arc(T.x, T.y, T.r - 3 + Math.sin(tm * 5) * 1.5, 0, 7); g.stroke(); g.setLineDash([]);
    // pièces déjà retirées : elles suivent la pointe, en petit
    for (let j = 0; j < Math.min(P.k, N); j++) { const tp = this.trail[Math.max(0, this.trail.length - 1 - 7 * (j + 1))] || P; drawPiece(g, c.pieces[j].key, tp.x - 4, tp.y - 14 - 2 * j, .5, tm + j); }
    drawTweezers(g, P.x, P.y, { err: this.alarm > .3, grip: P.grip });
    for (const f of this.fx) {
      const k = f.t / f.life;
      if (f.k === 'txt') { g.globalAlpha = 1 - k * k; g.fillStyle = f.c; g.strokeStyle = '#000b'; g.lineWidth = 4; g.font = 'bold 17px sans-serif'; g.textAlign = 'center'; g.strokeText(f.s, f.x, f.y - 26 * k); g.fillText(f.s, f.x, f.y - 26 * k); g.globalAlpha = 1; }
      else if (art) { g.globalAlpha = 1 - k; sprC(g, 'n_ok', f.x, f.y, 30 + 40 * k); g.globalAlpha = 1; }
    }
    if (this.alarm > 0) { const a = Math.min(1, this.alarm * 1.6), v = g.createRadialGradient(BW / 2, BH / 2, BH * .25, BW / 2, BH / 2, BH * .75); v.addColorStop(0, 'rgba(255,0,40,0)'); v.addColorStop(1, 'rgba(255,0,40,' + (.45 * a) + ')'); g.fillStyle = v; g.fillRect(0, 0, BW, BH); if (art) sprC(g, 'n_alarm', 304, 38, 44 + (Math.sin(tm * 30) > 0 ? 4 : 0)); }
    if (this.started && this.myDone == null) { g.fillStyle = '#1b2b33'; g.textAlign = 'left'; g.font = '11px sans-serif'; g.fillText(P.k < N ? 'Retire :' : 'Ramène tout', 40, 26); g.font = 'bold 12px sans-serif'; g.fillText(P.k < N ? c.pieces[P.k].name : 'au plateau !', 40, 42); }
    if (this.myDone != null && !this.over) { g.fillStyle = '#0b1830ee'; g.beginPath(); g.roundRect ? g.roundRect(40, 170, 280, 92, 16) : g.rect(40, 170, 280, 92); g.fill(); g.strokeStyle = '#27e0b3'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 19px sans-serif'; g.fillText('Opération terminée : ' + fmt(this.myDone), 180, 203); g.font = '15px sans-serif'; g.fillText('J\'attends ' + this.oppA.name + '…', 180, 232); }
    else if (this.opp.done != null && !this.over && this.started) { g.fillStyle = '#7a2a00dd'; g.beginPath(); g.rect(36, 392, 288, 26); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 13px sans-serif'; g.fillText(this.oppA.name + ' a fini en ' + fmt(this.opp.done) + ' : va vite !', 180, 410); }
    this.endDraw();
  }
}

/** Rémi opère aussi : même opération (même graine et même niveau que le joueur), vitesse et erreurs selon son niveau (rang 1 à 5). */
registerBrain('chirurgien', b => {
  let course = null, plan = null, on = false, el = 0, pi = 0, ei = 0, n = 0, e = 0, hb = 0, done = false, humanDone = null;
  b.recv = {
    go: m => { course = makeCourse(m.seed, m.lv); plan = planRemi(course, (level() - 1) / 4); b.speak('hello'); },
    rdy: () => b.after(1200 + Math.random() * 1800, () => b.emit('rdy')),
    cd: () => b.after(3000, () => { on = true; el = 0; }),
    done: m => { humanDone = +m.tt; },
    dnf: () => { on = false; done = true; b.speak('win'); },
  };
  b.every(100, dt => {
    if (!on || !plan || done) return; el += dt; hb += dt;
    let ch = false; while (pi < plan.pieceAt.length - 1 && plan.pieceAt[pi] <= el) { pi++; n = Math.min(n + 1, course.pieces.length); ch = true; }
    while (ei < plan.errAt.length && plan.errAt[ei] <= el) { ei++; e++; ch = true; }
    if (ch || hb >= .25) { hb = 0; b.emit('prog', { n, e, c: +el.toFixed(1) }); }
    if (el >= plan.end) { done = true; on = false; b.emit('done', { tt: +(plan.end + PENALTY * plan.errAt.length).toFixed(1), c: +plan.end.toFixed(1), e: plan.errAt.length, n: course.pieces.length }); return; }
    if (humanDone != null && el + PENALTY * e > humanDone) { done = true; on = false; b.emit('dnf', { n, e, c: +el.toFixed(1) }); b.speak('lose'); }
  });
});

export default { id: 'chirurgien', name: 'Main de chirurgien', short: 'Même opération pour les deux : retire les pièces sans toucher les bords, le plus rapide gagne.', how: ['Pose ton téléphone, appuie sur Prêt : calibration, puis décompte 3-2-1. L\'hôte choisit le niveau : Facile, Normal ou Expert.', 'Vous faites exactement la même opération, dans le même ordre. Incline le téléphone (ou glisse le doigt) pour guider la pince.', 'Pose la pointe sur chaque pièce un instant pour la retirer, puis ramène tout au plateau.', 'Toucher un bord : bzzz ! Chaque erreur ajoute 3 secondes à ton temps.', 'Le plus petit temps (chrono + 3 s par erreur) gagne.'], create: ctx => new Chir(ctx) };

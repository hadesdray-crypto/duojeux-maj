// 1, 2, 3, soleil : chaque appui sur l'écran = un pas. Au feu vert on avance ; au feu rouge (« Soleil ! ») on ne touche plus l'écran
// ET on ne bouge plus le téléphone (accéléromètre + gyroscope, seuil réglable, courte tolérance). Niveaux : plus long, feux plus rapides.
// Scène (canvas) : plage vue de côté, deux pontons de planches (une piste par joueur) avec ligne de départ et drapeau d'arrivée,
// un pirate qui marche pas à pas sous le médaillon de chaque joueur, et le Soleil qui se retourne (gros feu vert / rouge).
// Anti faux appuis : toute la scène est la zone « un appui = un pas », sans aucun bouton dedans ; Recommencer (en haut) demande
// confirmation ; les boutons de fin n'apparaissent qu'après 800 ms et restent bloqués 500 ms de plus.
import { Duo } from '../core/kit.js';
import { h, store, clamp, modal } from '../core/util.js';
import { spr, sprC, ready } from '../core/sprites.js';
import { css, winBadge } from '../core/winfx.js';
css('solfx', '.sol-hud{align-items:center;padding:4px 10px}.sol-hud .btn{min-height:36px!important;padding:2px 12px!important;font-size:.85em}.sol-tol{display:flex;align-items:center;gap:8px;font-size:14px;flex-wrap:wrap;justify-content:center;margin:4px 0}.sol-tol input{flex:1;min-width:110px;max-width:200px}.sol-tol .sol-lab{min-width:84px;text-align:left}.game .sol-cv{flex:1;min-height:0;width:100%;display:block;touch-action:none}');

export const MAXLVL = 8;
/** Réglages d'un niveau : distance, vitesse des feux, durée du feu vert (s) et du feu rouge (s). */
export const levelCfg = n => { const L = clamp(n | 0 || 1, 1, MAXLVL); return { lvl: L, goal: 24 + 6 * L, speed: 1 + .22 * (L - 1), green: [Math.max(.7, 2.6 - .25 * L), Math.max(1.4, 3.8 - .3 * L)], red: [1.6 + .1 * L, 2.2 + .25 * L] }; };
/** Seuils de mouvement selon la tolérance 1 (sévère) à 5 (large). */
export const thresholds = t => ({ acc: 1.2 + t * .8, gyro: 40 + t * 30 });
export const getLevel = () => clamp(Number(store.get('soleilLvl', 1)) || 1, 1, MAXLVL);
export const tolTxt = t => ['', 'très sévère', 'sévère', 'normale', 'large', 'très large'][t] || 'normale';
/** Délais anti faux appuis de l'écran de fin : apparition des boutons, puis durée où ils restent bloqués (ms). */
export const END_SHOW = 800, END_LOCK = 500;
const rr = ([a, b]) => a + Math.random() * (b - a);
const GREEN = '#2fbf71', RED = '#ff5470', GOLD = '#ffd24d';
const BG = new Image(); BG.onload = () => { BG.ok = true; }; BG.src = 'img/bg/island.webp';
const AV = {}; const avImg = id => { if (!AV[id]) { const i = new Image(); i.onload = () => { i.ok = true; }; i.src = 'img/av/' + id + '.webp'; AV[id] = i; } return AV[id]; };
const RUN = ['n_run0', 'n_run1', 'n_run2', 'n_run3', 'n_run4'];

class Soleil extends Duo {
  constructor(ctx) {
    super(ctx); this.cfg = levelCfg(getLevel()); this.goal = this.cfg.goal; this.pos = 0; this.opos = 0; this.green = true; this.redSince = 0; this.started = false; this.ltT = 0; this.cd = 0; this.faults = 0;
    this.tol = clamp(Number(store.get('soleilTol', 3)) || 3, 1, 5);
    this.t = 0; this.flash = 0; this.angry = 0; this.turn = 0; this.lampT = 0; this.me = { x: 0, step: 0, until: 0, fault: 0 }; this.op = { x: 0, step: 0, until: 0, fault: 0 };
    // En haut : niveau + Recommencer (petit, avec confirmation). Rien d'autre n'est cliquable : tout le reste de l'écran = un pas.
    this.lvlEl = h('span', {}, 'Niveau ' + this.cfg.lvl + ' · ' + this.goal + ' pas');
    this.restartBtn = h('button', { class: 'btn sec', onclick: () => this.askRestart() }, 'Recommencer');   // « Recommencer » est dans la Pause commune
    this.pauseExtra = () => [{ label: 'Recommencer', icon: 'ic_maj', cls: 'sec', onclick: () => { this.closePause(); this.askRestart(); } }];
    this.hud(this.lvlEl); this.hudEl.classList.add('sol-hud');
    this.pl.style.display = 'none';
    this.cv = h('canvas', { class: 'sol-cv', role: 'img', 'aria-label': 'Piste : touche n\'importe où sur l\'écran, 1 appui = 1 pas' }); this.root.append(this.cv); this.g = this.cv.getContext('2d');
    const fit = () => { const r = this.cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2); this.cv.width = Math.max(1, r.width * d); this.cv.height = Math.max(1, r.height * d); this.sc = this.cv.width / 360; this.W = 360; this.H = this.cv.height / this.sc; };
    fit(); const ro = new ResizeObserver(fit); ro.observe(this.cv); this.sub(() => ro.disconnect()); setTimeout(fit, 0);
    // un pas = un appui n'importe où dans le jeu (sauf la barre du haut, les boutons, les réglages et les fenêtres)
    const tap = e => { if (e.target.closest('button,input,.bigmsg,a,.hud,.modal')) return; if (document.querySelector('.modal')) return; e.preventDefault(); this.step(); };
    this.root.addEventListener('pointerdown', tap); this.sub(() => this.root.removeEventListener('pointerdown', tap));
    this.onNet('pg', m => { this.opos = m.n; this.walk(this.op, this.opos); this.draw(); });
    this.onNet('lt', m => this.setLight(m.g));
    this.onNet('lvl', m => { if (this.over) { store.set('soleilLvl', clamp(m.n, 1, MAXLVL)); return; } this.cfg = levelCfg(m.n); this.goal = m.goal || this.cfg.goal; this.lvlEl.textContent = 'Niveau ' + this.cfg.lvl + ' · ' + this.goal + ' pas'; this.draw(); });
    this.onNet('win', () => { if (!this.over) this.end(false, this.oppA.name + ' est arrivé avant toi.'); });
    this.draw(); this.gate('1, 2, 3, soleil — niveau ' + this.cfg.lvl, this.rules(), () => this.start()); this.addTol();
    this.loop(dt => this.update(dt));
  }
  rules() { return 'Objectif : arriver le premier au drapeau (' + this.goal + ' pas).\n1. Feu VERT : touche l\'écran n\'importe où, chaque appui = un pas.\n2. Feu ROUGE (« Soleil ! ») : ne touche plus l\'écran et ne bouge plus le téléphone.\n3. Si tu bouges ou si tu touches : tu recules de 6 pas.\nGagné = niveau suivant (piste plus longue, feux plus rapides).'; }
  /** Réglage de tolérance au mouvement, dans l'écran de règles (jamais dans la zone d'appui). */
  addTol() {
    const m = this.msg; if (!m) return;
    const lab = h('span', { class: 'sol-lab' }, tolTxt(this.tol));
    const sl = h('input', { type: 'range', min: 1, max: 5, step: 1, value: this.tol, 'aria-label': 'Tolérance au mouvement du téléphone', oninput: e => { this.tol = +e.target.value; store.set('soleilTol', this.tol); lab.textContent = tolTxt(this.tol); } });
    const row = h('div', { class: 'sol-tol' }, h('span', {}, 'Tolérance au mouvement :'), sl, lab);
    const p = m.querySelector('p'); if (p) p.after(row); else m.append(row);
  }
  askRestart() {
    if (this.over || document.querySelector('.modal')) return;
    modal('Recommencer la partie ?', [h('p', {}, this.remi ? 'La course en cours est abandonnée.' : 'L\'autre joueur devra accepter.')], [{ label: 'Continuer la course' }, { label: 'Recommencer', cls: 'warn', onclick: () => this.restart() }]);
  }
  restart() { if (this.remi) this.ctx.restart(); else this.askReplay(); }
  start() { this.started = true; if (this.isHost) { this.net.send('lvl', { n: this.cfg.lvl, goal: this.goal }); this.ltT = 2; this.setLight(true, true); } this.say('Un, deux, trois, soleil !'); }
  setLight(g, send) {
    this.green = g; this.redSince = 0; this.badFor = 0; this.turn = .25; this.lampT = 0; if (!g) this.flash = .35; else { this.angry = 0; this.whyT = 0; }
    if (send) this.net.send('lt', { g }); if (!g) { this.say('Soleil !'); this.s.sfx('block'); }
  }
  /** Lance l'animation de marche d'un coureur vers sa nouvelle case. */
  walk(r, pos) { const was = r.step; r.step = pos; r.until = this.t + .28; if (pos < was) r.fault = this.t + .9; }
  draw() { this.setStat(this.pos + ' / ' + this.goal, this.opos + ' / ' + this.goal); }
  step() {
    if (!this.started || this.over) return;
    if (!this.green) { if (this.redSince > .3) this.caught('Tu as touché l\'écran !'); return; }
    this.pos++; this.walk(this.me, this.pos); this.s.sfx('tick'); this.net.send('pg', { n: this.pos }); this.draw();
    if (this.pos >= this.goal) { this.net.send('win'); this.end(true, 'Tu es arrivé le premier au niveau ' + this.cfg.lvl + ' !'); }
  }
  caught(why) {
    if (this.cd > 0 || this.over) return; this.cd = 1; this.faults++; this.pos = Math.max(0, this.pos - 6); this.walk(this.me, this.pos); this.s.sfx('hit'); this.s.vibrate(200); this.net.send('pg', { n: this.pos }); this.draw();
    this.why = why; this.whyT = 1.6; this.angry = 1.2; this.badFor = 0;
  }
  /** Fin de course : le gagnant peut monter d'un niveau. */
  end(win, d) {
    this.started = false; if (win && getLevel() < MAXLVL) { store.set('soleilLvl', getLevel() + 1); this.nextLvl = true; }
    if (win) this.net.send('lvl', { n: getLevel(), goal: levelCfg(getLevel()).goal });
    this.finish(win, d + (win && this.nextLvl ? '\nProchain départ : niveau ' + getLevel() + '.' : ''));
    const m = this.msg; if (m) { const p = m.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line'; const b = [...m.querySelectorAll('button')].find(x => x.textContent === 'Rejouer'); if (b && win && this.nextLvl) b.textContent = 'Niveau suivant'; }
  }
  /** Écran de fin : les boutons arrivent après END_SHOW ms et restent bloqués END_LOCK ms (un dernier appui « pas » ne peut rien déclencher). */
  finish(win, d) {
    super.finish(win, d); winBadge(this, win, win ? null : 'n_alarm'); this.restartBtn.disabled = true;
    const m = this.msg, bs = m ? [...m.querySelectorAll('button')] : [];
    bs.forEach(b => { b.disabled = true; b.style.visibility = 'hidden'; b.style.pointerEvents = 'none'; });
    const t1 = setTimeout(() => { bs.forEach(b => { b.style.visibility = ''; b.style.opacity = '.55'; }); }, END_SHOW);
    const t2 = setTimeout(() => { bs.forEach(b => { b.disabled = false; b.style.pointerEvents = ''; b.style.opacity = ''; }); }, END_SHOW + END_LOCK);
    this.sub(() => { clearTimeout(t1); clearTimeout(t2); });
  }
  /** Mouvement du téléphone : 0 (immobile) à 1 (au seuil). */
  motion() { const t = thresholds(this.tol), s = this.s; if (!s.motionSeen) return 0; return Math.max((s.accel || 0) / t.acc, (s.gyro || 0) / t.gyro); }
  update(dt) {
    this.cd = Math.max(0, this.cd - dt); this.t += dt; this.flash = Math.max(0, this.flash - dt); this.angry = Math.max(0, this.angry - dt); this.turn = Math.max(0, this.turn - dt); this.lampT += dt; if (this.whyT > 0) this.whyT -= dt;
    this.mo = this.motion();
    if (this.started && !this.over) {
      if (!this.green) {
        this.redSince += dt;
        // tolérance courte : on laisse .5 s pour s'arrêter, puis le seuil doit être dépassé 0,12 s de suite
        if (this.redSince > .5 && this.mo >= 1) { this.badFor = (this.badFor || 0) + dt; if (this.badFor > .12) this.caught('Tu as bougé le téléphone !'); } else this.badFor = 0;
      }
      if (this.isHost) {
        this.ltT -= dt;
        if (this.ltT <= 0) { const c = this.cfg; if (this.green) { this.ltT = rr(c.red); this.setLight(false, true); } else { this.ltT = rr(c.green); this.setLight(true, true); } }
      }
    }
    this.render();
  }
  /* ---------- Scène ---------- */
  render() {
    const g = this.g, cv = this.cv; if (!g || !cv.width) return; const W = 360, H = this.H, sc = this.sc;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    // fond : la plage (image couvrante) + voile sombre pour la lisibilité
    if (BG.ok) { const k = Math.max(cv.width / BG.width, cv.height / BG.height), w = BG.width * k, hh = BG.height * k; g.drawImage(BG, (cv.width - w) / 2, (cv.height - hh) / 2, w, hh); } else { g.fillStyle = '#1d2a5a'; g.fillRect(0, 0, cv.width, cv.height); }
    g.setTransform(sc, 0, 0, sc, 0, 0);
    g.fillStyle = 'rgba(5,10,28,.38)'; g.fillRect(0, 0, W, H);
    g.font = '700 14px system-ui, sans-serif'; g.textBaseline = 'middle';
    const compact = H < 560;
    this.lamp(g, 8, compact ? 96 : 112);
    const top = (compact ? 112 : 130), bottom = H - (compact ? 50 : 60), laneH = (bottom - top) / 2;
    this.lane(g, top, laneH, this.meA, this.me, this.pos, true);
    this.lane(g, top + laneH, laneH, this.oppA, this.op, this.opos, false);
    this.footer(g, bottom, H - bottom);
    if (this.flash > 0) { g.fillStyle = 'rgba(255,84,112,' + (this.flash * .8).toFixed(2) + ')'; g.fillRect(0, 0, W, H); }
  }
  /** Le Soleil : panneau en haut. Vert = il regarde ailleurs (VAS-Y) ; rouge = il se retourne (SOLEIL !) ; fâché après une faute. */
  lamp(g, y, hh) {
    const W = 360, green = this.green, col = green ? GREEN : RED;
    rrect(g, 8, y, W - 16, hh, 18); g.fillStyle = 'rgba(8,12,30,.82)'; g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke();
    // le soleil se retourne (retournement horizontal animé)
    const cx = 62, cy = y + hh / 2, size = hh - 16, k = this.turn > 0 ? Math.cos((1 - this.turn / .25) * Math.PI) * -1 : 1;
    g.save(); g.translate(cx, cy); g.scale(k || .01, 1); const spt = this.angry > 0 ? 'n_sun2' : green ? 'n_sun0' : 'n_sun1'; if (!sprC(g, spt, 0, 0, size)) { g.fillStyle = GOLD; g.beginPath(); g.arc(0, 0, size / 2.4, 0, 7); g.fill(); } g.restore();
    // gros feu rond, très lisible, qui respire
    const lx = W - 52, r = Math.min(26, hh / 2 - 14) + (green ? 0 : Math.sin(this.lampT * 9) * 1.5);
    g.beginPath(); g.arc(lx, cy, r + 8, 0, 7); g.fillStyle = green ? 'rgba(47,191,113,.28)' : 'rgba(255,84,112,.34)'; g.fill();
    g.beginPath(); g.arc(lx, cy, r, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 3; g.strokeStyle = '#ffffffcc'; g.stroke();
    g.beginPath(); g.arc(lx - r * .3, cy - r * .35, r * .3, 0, 7); g.fillStyle = 'rgba(255,255,255,.45)'; g.fill();
    // texte central
    g.textAlign = 'center'; g.fillStyle = col; const mx = (cx + size / 2 + lx - r - 8) / 2;
    if (green) { g.font = '900 ' + (hh > 100 ? 40 : 34) + 'px system-ui, sans-serif'; g.fillText('VAS-Y', mx, cy - 8); g.font = '700 14px system-ui, sans-serif'; g.fillStyle = '#f2f5ff'; g.fillText('1 appui = 1 pas', mx, cy + 24); }
    else { g.font = '900 ' + (hh > 100 ? 34 : 28) + 'px system-ui, sans-serif'; g.fillText('SOLEIL !', mx, cy - 12); g.font = '900 22px system-ui, sans-serif'; g.fillText('STOP', mx, cy + 18); }
  }
  /** Une piste : ponton de planches vu de côté, ligne de départ, drapeau d'arrivée, coureur et médaillon du joueur. */
  lane(g, y, hh, who, r, pos, mine) {
    const W = 360, x0 = 34, x1 = W - 44, dy = y + hh - 22, plankH = Math.min(30, hh * .3);
    // ponton
    let ok = false; if (ready()) { for (let x = 10; x < W - 10; x += 60) ok = spr(g, 'n_trackS', x, dy - plankH, 62, plankH) || ok; }
    if (!ok) { g.fillStyle = '#7a5530'; g.fillRect(10, dy - plankH, W - 20, plankH); g.fillStyle = '#4b3118'; for (let x = 10; x < W - 10; x += 30) g.fillRect(x, dy - plankH, 2, plankH); }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(10, dy, W - 20, 4);
    // ligne de départ (blanche) et ligne d'arrivée (damier) + drapeau
    g.fillStyle = '#ffffffdd'; g.fillRect(x0 - 2, dy - plankH - 2, 4, plankH + 4);
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#fff' : '#1b1f33'; g.fillRect(x1 - 3, dy - plankH - 2 + i * (plankH + 4) / 4, 6, (plankH + 4) / 4); }
    if (!sprC(g, 'n_flag', x1 + 14, dy - plankH - 22, 42)) { g.fillStyle = GOLD; g.fillRect(x1 + 2, dy - plankH - 44, 4, 44); }
    g.font = '700 11px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = '#f2f5ff'; g.fillText('Départ', x0, dy + 12); g.fillText('Arrivée', x1, dy + 12);
    // coureur : glisse vers sa case, pied levé pendant 0,28 s après chaque pas (frames de marche)
    const tx = x0 + Math.min(1, pos / this.goal) * (x1 - x0 - 10); r.x = r.x || tx; r.x += (tx - r.x) * .25;
    const walking = this.t < r.until, frame = walking ? RUN[1 + (r.step % 4)] : RUN[0], runH = Math.max(16, Math.min(hh - plankH - 34, 84)), bob = walking ? -4 : 0;
    const rx = r.x, ry = dy - plankH - runH / 2 + bob;
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(rx, dy - plankH + 1, runH * .28, 5, 0, 0, 7); g.fill();
    if (!sprC(g, frame, rx, ry, runH)) { g.fillStyle = mine ? GREEN : GOLD; g.fillRect(rx - 10, ry - runH / 2, 20, runH); }
    // médaillon du joueur au-dessus de la tête, avec son nom et sa position
    const av = avImg(who.avatar), ar = 15, ay = ry - runH / 2 - ar - 4;
    g.beginPath(); g.arc(rx, ay, ar + 2.5, 0, 7); g.fillStyle = mine ? GREEN : GOLD; g.fill();
    g.save(); g.beginPath(); g.arc(rx, ay, ar, 0, 7); g.clip(); if (av.ok) g.drawImage(av, rx - ar, ay - ar, ar * 2, ar * 2); else { g.fillStyle = '#151c33'; g.fillRect(rx - ar, ay - ar, ar * 2, ar * 2); } g.restore();
    const label = who.name + ' · ' + pos + ' / ' + this.goal; g.font = '800 13px system-ui, sans-serif';
    const tw = g.measureText(label).width + 14, lx = clamp(rx, tw / 2 + 4, W - tw / 2 - 4), ly = y + 10;
    rrect(g, lx - tw / 2, ly - 9, tw, 20, 10); g.fillStyle = 'rgba(8,12,30,.78)'; g.fill(); g.fillStyle = mine ? GREEN : GOLD; g.fillText(label, lx, ly + 1);
    if (this.t < r.fault) { g.font = '900 20px system-ui, sans-serif'; g.fillStyle = RED; g.fillText('−6', rx + 34, ry - 10 - (r.fault - this.t) * 10); }
  }
  /** Bandeau du bas : consigne courte + jauge de mouvement du téléphone. */
  footer(g, y, hh) {
    const W = 360, cy = y + hh / 2;
    rrect(g, 8, y + 4, W - 16, hh - 8, 14); g.fillStyle = 'rgba(8,12,30,.72)'; g.fill();
    let txt, col = '#f2f5ff';
    if (this.whyT > 0) { txt = this.why + ' Recule de 6.'; col = RED; }
    else if (!this.started) txt = this.over ? 'Course terminée' : 'Touche l\'écran n\'importe où : 1 appui = 1 pas';
    else if (this.green) txt = 'Avance : touche l\'écran n\'importe où';
    else { txt = 'Ne touche plus, ne bouge plus !'; col = RED; }
    g.textAlign = 'center'; g.font = '800 ' + (hh > 54 ? 16 : 14) + 'px system-ui, sans-serif'; g.fillStyle = col; g.fillText(txt, W / 2, cy - (hh > 54 ? 8 : 6));
    // jauge : mouvement du téléphone (vide = immobile, pleine = seuil dépassé)
    const gw = W - 120, gx = 60, gy = cy + (hh > 54 ? 12 : 9), mo = Math.min(1, this.mo || 0);
    rrect(g, gx, gy, gw, 8, 4); g.fillStyle = 'rgba(0,0,0,.5)'; g.fill(); if (mo > 0) { rrect(g, gx, gy, gw * mo, 8, 4); g.fillStyle = mo >= 1 ? RED : '#27e0b3'; g.fill(); }
    g.font = '700 10px system-ui, sans-serif'; g.fillStyle = '#9aa6cf'; g.textAlign = 'right'; g.fillText('calme', gx - 6, gy + 4); g.textAlign = 'left'; g.fillText('bouge', gx + gw + 6, gy + 4);
  }
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

export default { id: 'soleil', name: '1, 2, 3, soleil', short: 'Chaque appui = un pas. Au feu rouge : ne touche plus et ne bouge plus le téléphone !',
  how: ['Feu VERT (le Soleil regarde ailleurs) : touche l\'écran n\'importe où, chaque appui est un pas sur ta piste.', 'Feu ROUGE (« Soleil ! », il se retourne) : ne touche plus l\'écran ET ne bouge plus le téléphone.', 'Si tu bouges ou touches, tu recules de 6 pas. Le réglage « Tolérance » (écran de départ) ajuste la sensibilité.', 'Le premier au drapeau gagne et passe au niveau suivant : piste plus longue, feux plus rapides.', 'Pendant la course, seuls « Quitter » et « Recommencer » tout en haut sont des boutons (avec confirmation) : impossible d\'ouvrir un menu par erreur.'],
  create: ctx => new Soleil(ctx) };

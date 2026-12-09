// Bataille navale pirate : chacun place sa flotte en secret, puis on tire au canon chacun son tour. Vue de dessus.
import { GAME_HOW } from '../core/models.js';
import { TurnGame, pick, frame, plOk, plUrl } from '../core/boardkit.js';
import { saves, oppOf, resumeProtocol, newId } from '../core/saves.js';
import { N, SHIPS, canPlace, cellsOf, randomFleet, resolve, fleetValid, aiShot } from './navale_engine.js';
import { h, toast, modal } from '../core/util.js';
import { level } from '../core/level.js';
import { css } from '../core/winfx.js';
import { uiEl } from '../core/uisprites.js';

css('navale', `
.nv-wrap{--nb:min(calc(100vw - 40px),max(170px,calc(100dvh - 500px)),520px);--fp:8px;display:flex;flex-direction:column;align-items:center;gap:6px;width:100%}
.nv-wrap .bk-frame{border-radius:10px}
.nv-wrap .bk-frame.mini{--fp:5px}
.nv-box{position:relative;overflow:hidden;background:radial-gradient(ellipse at 30% 20%,#2e86c8,#0f4f8c 60%,#0a3768);isolation:isolate}
.nv-box::before{content:"";position:absolute;left:0;top:0;width:200%;height:100%;z-index:0;opacity:.5;pointer-events:none;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='40'%3E%3Cpath d='M0 10q10-8 20 0t20 0 20 0 20 0M0 30q10-8 20 0t20 0 20 0 20 0' fill='none' stroke='%23ffffff' stroke-opacity='.35' stroke-width='1.6'/%3E%3C/svg%3E") 0 0/calc(var(--nb) / 5) calc(var(--nb) / 10);animation:nvwave 9s linear infinite}
@keyframes nvwave{to{transform:translateX(-50%)}}
.nv-ships{position:absolute;inset:0;width:100%;height:100%;z-index:1;pointer-events:none;filter:drop-shadow(1px 2px 1.5px #0009)}
.nv-grid{position:relative;z-index:2;display:grid;grid-template-columns:repeat(10,1fr);grid-template-rows:repeat(10,1fr);width:var(--nb);height:var(--nb);user-select:none;-webkit-user-select:none}
.nv-grid.mini{width:min(150px,38vw);height:min(150px,38vw)}
.nv-c{position:relative;box-shadow:inset 0 0 0 .5px #ffffff30;touch-action:manipulation;cursor:pointer}
.nv-c.s.pv::after{content:"";position:absolute;inset:0;background:#27e0b333}
.nv-c.prev{background:#27e0b366}.nv-c.bad{background:#ff547066}
.nv-c .miss{position:absolute;inset:30%;border-radius:50%;border:2.5px solid #ffffffd0;box-shadow:0 0 0 3px #ffffff44;animation:nvring .6s ease-out both}
@keyframes nvring{from{transform:scale(.3);opacity:0}60%{opacity:1}to{transform:scale(1);opacity:1}}
.nv-c .hit{position:absolute;inset:8%;border-radius:50%;background:radial-gradient(circle,#fffbb0 0,#ffb020 30%,#f0401f 58%,#8a0f20 78%,#8a0f2000 100%);animation:nvfire .5s ease-in-out infinite alternate}
@keyframes nvfire{from{transform:scale(.88) rotate(-4deg);opacity:.85}to{transform:scale(1.08) rotate(4deg);opacity:1}}
.nv-c.sunk{background:radial-gradient(circle,#0008,#000c)}
.nv-c.sunk .hit{background:radial-gradient(circle,#ff9a4a 0,#a8201f 45%,#3a0a10 70%,#0000 100%)}
.nv-c.last{box-shadow:inset 0 0 0 3px #ffe45a}
.i-eclaboussure .nv-c .miss{inset:-14%;border:0;border-radius:0;box-shadow:none;background:url(img/plateaux/eclaboussure.webp) center/contain no-repeat;filter:drop-shadow(0 1px 1px #0006);z-index:3}
.i-explosion .nv-c .hit{inset:-34%;border-radius:0;background:url(img/plateaux/explosion.webp) center/contain no-repeat;filter:drop-shadow(0 0 4px #ff8a2a99);z-index:4}
.i-explosion .nv-c.sunk .hit{background:url(img/plateaux/explosion.webp) center/contain no-repeat;filter:brightness(.62) saturate(.8)}
.nv-grid.mini .nv-c .hit{inset:-45%}
.nv-lab{font-weight:800;font-size:.85em;color:var(--mut)}
.nv-tray{display:flex;gap:4px;width:min(calc(100vw - 16px),520px);justify-content:center;flex-wrap:nowrap}
.nv-ship{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:48px;min-width:0;flex:1 1 0;padding:4px 3px;border-radius:12px;border:3px solid #7a5a10;background:#f3dfa8 var(--tx-p) center/cover;color:#3e2410;font-weight:800;font-size:.64em;box-sizing:border-box;overflow-wrap:anywhere;hyphens:auto;text-align:center}
.nv-ship.on{border-color:#27e0b3;box-shadow:0 0 10px #27e0b3}.nv-ship.done{opacity:.45}
.nv-ship i{display:flex;gap:1px}.nv-ship i b{width:9px;height:9px;background:#7a4a22;border-radius:2px}
.nv-btns{display:flex;gap:6px;width:var(--nb)}.nv-btns .btn{flex:1;min-width:0;min-height:50px;padding:6px 4px;font-size:.9em;white-space:nowrap}
.nv-ship img{display:block;height:15px;max-width:96%;object-fit:contain;filter:drop-shadow(0 1px 1px #0008)}
`);

/** Bateau vu de dessus : image fournie (navire2 à navire5, tournée de 90 degrés pour la verticale) ; si elle manque, coque dessinée en code. */
const SHIP_IMG = { 2: 'navire2', 3: 'navire3', 4: 'navire4', 5: 'navire5' };
function shipSvg(sh, k = 0) {
  const L = sh.len, W = L * 10, r0 = (sh.cells[0] / N) | 0, c0 = sh.cells[0] % N, masts = L <= 2 ? 1 : L <= 4 ? 2 : 3, nm = L === 3 && k ? 'navire3b' : SHIP_IMG[L];
  let g;
  if (nm && plOk(nm)) g = `<image href="${plUrl(nm)}" x="0" y="0" width="${W}" height="10" preserveAspectRatio="xMidYMid meet"/>`;
  else {
    const hull = `M1.2 2.2Q.3 5 1.2 7.8L${W - 7} 9.2Q${W - 1.6} 7.4 ${W - .6} 5Q${W - 1.6} 2.6 ${W - 7} .8Z`, deck = `M2.4 3Q1.8 5 2.4 7L${W - 7.4} 8.1Q${W - 3} 6.8 ${W - 2.2} 5Q${W - 3} 3.2 ${W - 7.4} 1.9Z`;
    g = `<path d="${hull}" fill="#5a3516" stroke="#25120a" stroke-width=".9"/><path d="${deck}" fill="#c8924f" stroke="#7a4a22" stroke-width=".5"/>`;
    for (let q = 1; q < 4; q++) g += `<path d="M2.6 ${2 + q * 1.5}H${W - 5}" stroke="#8a5a2b" stroke-width=".35" opacity=".8"/>`;
    g += `<rect x="3" y="3.6" width="${L > 2 ? 4.2 : 2.6}" height="2.8" rx=".8" fill="#6b4220" stroke="#25120a" stroke-width=".5"/>`;
    for (let m = 0; m < masts; m++) { const mx = L <= 2 ? W * .55 : 9 + (W - 22) * (masts === 1 ? .5 : m / (masts - 1)) + 4;
      g += `<path d="M${mx - 1} 1.6Q${mx + 1.6} 5 ${mx - 1} 8.4Z" fill="#f6ecd2" stroke="#8c7a55" stroke-width=".5"/><circle cx="${mx - .5}" cy="5" r="1" fill="#3a2410" stroke="#e0b34c" stroke-width=".4"/>`; }
  }
  return sh.horiz ? `<g transform="translate(${c0 * 10},${r0 * 10})">${g}</g>` : `<g transform="translate(${c0 * 10 + 10},${r0 * 10}) rotate(90)">${g}</g>`;
}
const shipLayer = (fleet, sunkCells, dim = .45) => { let n3 = 0; return `<svg class="nv-ships" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${fleet.map(s => { const k = s.len === 3 ? n3++ : 0; return `<g${sunkCells && s.cells.every(x => sunkCells.has(x)) ? ` opacity="${dim}"` : ''}>${shipSvg(s, k)}</g>`; }).join('')}</svg>`; };
/** Boîte « mer » : fond animé + bateaux sous la grille cliquable. */
const seaBox = (grid, cls = '') => { const box = h('div', { class: 'nv-box ' + cls }); box.append(grid); return box; };
const setShips = (grid, fleet, sunk, dim) => { const box = grid.parentNode; let el = box.querySelector('.nv-ships'); const html = shipLayer(fleet, sunk, dim); if (el) el.outerHTML = html; else grid.insertAdjacentHTML('beforebegin', html); };

const HOW = GAME_HOW.navale;
const NOENG = { init: () => ({ t: 0 }), turn: s => s.t, moves: () => [], apply: s => s, result: () => null, ai: () => null, key: () => '' };

class Navale extends TurnGame {
  constructor(ctx) {
    super(ctx, { title: 'Bataille navale', tex: ['f', 'p'], sideNames: ['Flotte', 'Flotte'], engine: NOENG, how: HOW });
    this.onNet('rdy', () => { this.oppReady = true; this.seen(); this.tryStartBattle(); });
    this.onNet('shot', m => this.recvShot(m));
    this.onNet('res', m => this.recvRes(m));
  }
  begin(seed, opt, gid) {
    this.opt = opt; this.seed = seed; this.seen(); this.gid = gid || newId(); this.created = Date.now(); this.mySide = (this.isHost === (seed % 2 === 0)) ? 0 : 1; this.state = { t: 0 };
    this.phase = 'place'; this.fleet = []; this.horiz = true; this.selLen = -1; this.ready = false; this.oppReady = this.oppReady || false; this.battle = false;
    this.view = new Array(100).fill(0); this.inc = new Array(100).fill(0); this.shots = new Set(); this.myShots = new Set(); this.done = new Map(); this.nShot = 0; this.pending = null; this.waiting = false;
    this.oppSunk = []; this.oppShips = []; this.mySunk = 0; this.stage.replaceChildren(); this.buildPlace(); this.update(true);
    if (this.remi) { this.oppReady = true; this.remiFleet = randomFleet(); this.remiShots = new Set(); }
  }
  /* ---------- Sauvegarde et reprise (la flotte reste secrète : chaque téléphone ne garde que la sienne) ---------- */
  gameLabel() { return 'Bataille en mer'; }
  hasProgress() { return !!this.battle; }
  saveNow() {
    if (!this.battle || this.over || !this.gid) return;
    saves.put({ id: this.gid, game: 'navale', kind: 'navale', opp: oppOf(this), mySide: this.mySide, seed: this.seed, opt: this.opt, created: this.created || Date.now(),
      fleet: this.fleet, view: this.view, inc: this.inc, shots: [...this.shots], myShots: [...this.myShots], done: [...this.done], nShot: this.nShot, oppSunk: this.oppSunk, oppShips: this.oppShips, pending: this.pending, t: this.state.t,
      turn: this.state.t === this.mySide ? 'me' : 'opp', label: (this.nShot + this.shots.size) + ' tirs', remi: this.remi ? { fleet: this.remiFleet, view: this.rView || null, sunk: this.rSunk || [] } : null,
      n: this.nShot + this.shots.size, h: '' });
  }
  initResume() {
    this.rp = resumeProtocol(this, {
      mine: rec => ({ fired: rec.nShot, recv: rec.shots.length, side: rec.mySide }),
      decide: (rec, info) => {
        if (this.remi) return { ok: true, final: {} };
        if (info.side === rec.mySide) return { ok: false, why: 'side' };
        const d1 = rec.nShot - info.recv, d2 = info.fired - rec.shots.length;
        if (d1 < 0 || d1 > 1 || d2 < 0 || d2 > 1) return { ok: false, why: 'far' };
        return { ok: true, final: {}, note: (d1 || d2) ? 'Un tir était en route quand la partie s\'est arrêtée : il est renvoyé.' : '' };
      },
      load: (rec, final, note) => this.loadResume(rec, final, note),
    });
  }
  loadResume(rec, final, note) {
    if (this.gone) return; this.gone = true; this.clearMessage(); this.seen();
    this.opt = rec.opt; this.seed = rec.seed; this.mySide = rec.mySide; this.gid = rec.id; this.created = rec.created; this.state = { t: rec.t };
    this.fleet = rec.fleet; this.view = rec.view; this.inc = rec.inc; this.shots = new Set(rec.shots); this.myShots = new Set(rec.myShots); this.done = new Map(rec.done); this.nShot = rec.nShot; this.oppSunk = rec.oppSunk || []; this.oppShips = rec.oppShips || [];
    this.mySunk = 0; this.ready = true; this.oppReady = true; this.battle = true; this.phase = 'battle'; this.pending = null; this.waiting = false; this.horiz = true;
    if (this.remi) { this.remiFleet = rec.remi.fleet; this.remiShots = new Set(this.myShots); this.rView = rec.remi.view || undefined; this.rSunk = rec.remi.sunk; }
    this.stage.replaceChildren(); this.buildBattle(); this.update(true);
    if (rec.pending && !this.remi) { const { i, n } = rec.pending; this.waiting = true; this.pending = { i, n }; this.lastShot = i; this.net.send('shot', { i, n });
      const iv = setInterval(() => { if (!this.pending || this.pending.n !== n || !this.alive || this.over) clearInterval(iv); else this.net.send('shot', { i, n }); }, 2500); this.sub(() => clearInterval(iv)); }
    this.setStatus(); this.afterTurnChange(); toast('Partie reprise.'); if (note) modal('Partie reprise', [h('p', {}, note)], [{ label: 'On continue' }]);
  }
  update(first) { super.update(first); if (this.battle) this.saveNow(); }
  /* ---------- Placement ---------- */
  buildPlace() {
    this.grid = h('div', { class: 'nv-grid', role: 'grid' }); for (let i = 0; i < 100; i++) this.grid.append(h('div', { class: 'nv-c', 'data-i': i, onclick: () => this.placeAt(i) }));
    this.tray = h('div', { class: 'nv-tray' });
    this.btnRot = h('button', { class: 'btn sec', onclick: () => { this.horiz = !this.horiz; this.paintPlace(); } });
    this.btnRnd = h('button', { class: 'btn sec', onclick: () => { this.fleet = randomFleet(); this.selLen = -1; this.s.sfx('tick'); this.paintPlace(); } }, 'Au hasard');
    this.btnClr = h('button', { class: 'btn sec', onclick: () => { this.fleet = []; this.selLen = SHIPS[0].len; this.paintPlace(); } }, 'Effacer');
    this.btnGo = h('button', { class: 'btn', onclick: () => this.setReady() }, 'Prêt !');
    this.wrapP = h('div', { class: 'nv-wrap' }, h('div', { class: 'nv-lab' }, 'Ta flotte (secrète)'), frame(seaBox(this.grid)), this.tray, h('div', { class: 'nv-btns' }, this.btnRot, this.btnRnd), h('div', { class: 'nv-btns' }, this.btnClr, this.btnGo));
    this.stage.append(this.wrapP); this.selLen = SHIPS[0].len; this.selIdx = 0; this.paintPlace();
  }
  placed() { return this.fleet.length; }
  nextShip() { const used = this.fleet.map(s => s.len).slice(); for (let k = 0; k < SHIPS.length; k++) { const j = used.indexOf(SHIPS[k].len); if (j >= 0) used.splice(j, 1); else return k; } return -1; }
  placeAt(i) {
    if (this.ready || this.over) return; const r = (i / N) | 0, c = i % N;
    const hit = this.fleet.findIndex(s => s.cells.includes(i)); // toucher un bateau posé le reprend
    if (hit >= 0) { const sh = this.fleet.splice(hit, 1)[0]; this.selIdx = SHIPS.findIndex(x => x.len === sh.len && !this.fleet.some(f => f.len === x.len && SHIPS.filter(y => y.len === x.len).length < 2)); if (this.selIdx < 0) this.selIdx = SHIPS.findIndex(x => x.len === sh.len); this.horiz = sh.horiz; this.s.sfx('tick'); this.paintPlace(); return; }
    if (this.selIdx < 0) return;
    const len = SHIPS[this.selIdx].len; let rr = r, cc = c;
    if (this.horiz && cc + len > N) cc = N - len; if (!this.horiz && rr + len > N) rr = N - len;
    if (!canPlace(this.fleet, len, rr, cc, this.horiz)) { this.s.sfx('warn'); toast(rr < 0 ? 'Ici ça ne rentre pas.' : 'Il y a déjà un bateau ici, ou ça sort de la mer.'); return; }
    this.fleet.push({ len, cells: cellsOf(rr, cc, len, this.horiz), horiz: this.horiz }); this.s.sfx('ok'); this.selIdx = this.nextShip(); this.paintPlace();
  }
  paintPlace() {
    if (!this.grid) return; const mark = new Map(); this.fleet.forEach(s => s.cells.forEach((x, k) => mark.set(x, { f: k === 0, e: k === s.len - 1, hz: s.horiz })));
    [...this.grid.children].forEach((c, i) => { c.className = 'nv-c' + (mark.has(i) ? ' s' : ''); }); setShips(this.grid, this.fleet);
    const used = this.fleet.map(s => s.len).slice();
    this.tray.replaceChildren(...SHIPS.map((sh, k) => { const j = used.indexOf(sh.len); const done = j >= 0; if (done) used.splice(j, 1); return h('button', { class: 'nv-ship' + (this.selIdx === k ? ' on' : '') + (done ? ' done' : ''), 'data-ship': k, onclick: () => { if (done || this.ready) return; this.selIdx = k; this.paintPlace(); } }, (() => { const nm = sh.len === 3 && k === 3 ? 'navire3b' : SHIP_IMG[sh.len]; return plOk(nm) ? h('img', { src: plUrl(nm), alt: '' }) : h('i', {}, ...Array.from({ length: sh.len }, () => h('b'))); })(), sh.name); }));
    this.btnRot.replaceChildren(uiEl('ic_refresh', '', 20), h('span', { style: 'display:flex;flex-direction:column;line-height:1.1;text-align:left' }, 'Tourner', h('small', { style: 'font-size:.78em;opacity:.8;font-weight:600' }, this.horiz ? 'à plat' : 'debout')));
    this.btnGo.disabled = this.fleet.length !== SHIPS.length || this.ready; this.btnGo.style.opacity = this.btnGo.disabled ? .5 : 1;
    [this.btnRot, this.btnRnd, this.btnClr].forEach(b => { b.disabled = this.ready; });
  }
  setReady() {
    if (this.ready || !fleetValid(this.fleet)) return; this.ready = true; this.paintPlace(); this.btnGo.textContent = 'Flotte prête';
    const send = () => { if (!this.battle && this.alive) this.net.send('rdy'); }; send(); if (!this.remi) { const iv = setInterval(() => { if (this.battle || !this.alive) clearInterval(iv); else send(); }, 2000); this.sub(() => clearInterval(iv)); }
    this.tryStartBattle(); this.setStatus();
  }
  tryStartBattle() {
    if (this.battle || !this.ready || !this.oppReady || !this.state) return; this.battle = true; this.phase = 'battle'; this.net.send('rdy');
    this.stage.replaceChildren(); this.buildBattle(); this.update(true); this.afterTurnChange();
  }
  /* ---------- Combat ---------- */
  buildBattle() {
    this.att = h('div', { class: 'nv-grid', role: 'grid' }); for (let i = 0; i < 100; i++) this.att.append(h('div', { class: 'nv-c', 'data-i': i, onclick: () => this.fire(i) }));
    this.mini = h('div', { class: 'nv-grid mini' }); for (let i = 0; i < 100; i++) this.mini.append(h('div', { class: 'nv-c' }));
    this.miniFrame = frame(seaBox(this.mini)); this.miniFrame.classList.add('mini');
    this.stage.append(h('div', { class: 'nv-wrap' }, h('div', { class: 'nv-lab' }, 'Mer ennemie : touche pour tirer'), frame(seaBox(this.att)), h('div', { class: 'nv-lab' }, 'Ta flotte'), this.miniFrame));
  }
  myTurn() { return this.battle && !this.waiting && super.myTurn(); }
  extraStat(side) { if (!this.battle) return ''; const alive = side === this.mySide ? this.fleet.filter(s => !s.cells.every(x => this.shots.has(x))).length : SHIPS.length - this.oppSunk.length; return ' · ' + alive; }
  turnText() { return 'À toi : touche la mer ennemie'; }
  flash(txt, kind = 0) { this.news = { txt, kind }; clearTimeout(this.newsT); this.newsT = setTimeout(() => { this.news = null; this.alive && this.setStatus(); }, 1800); }
  setStatus() {
    if (this.news && !this.over && this.battle && !this.paused) { this.statusEl.textContent = this.news.txt; this.statusEl.className = 'bk-status' + (this.news.kind === 2 ? ' bad' : this.news.kind === 1 ? '' : ' wait'); return; }
    if (this.state && this.phase === 'place' && !this.over && !this.paused) { this.statusEl.textContent = this.ready ? 'Flotte prête. J\'attends l\'autre joueur…' : 'Place ta flotte'; this.statusEl.className = 'bk-status' + (this.ready ? ' wait' : ''); return; }
    super.setStatus();
  }
  whyText(r) { return r.why === 'sunk' ? (r.w === this.mySide ? 'Tous les bateaux ennemis sont coulés !' : 'Ta flotte est coulée.') : r.why === 'resign' ? 'Abandon.' : ''; }
  paintBoard() {
    if (this.phase === 'place') { this.paintPlace(); return; } if (!this.att) return;
    const mark = new Map(); this.fleet.forEach(s => s.cells.forEach((x, k) => mark.set(x, { f: k === 0, e: k === s.len - 1, hz: s.horiz })));
    [...this.att.children].forEach((c, i) => { const v = this.view[i]; c.className = 'nv-c' + (v === 3 ? ' sunk' : '') + (this.lastShot === i ? ' last' : ''); c.innerHTML = v === 1 ? '<i class="miss"></i>' : v >= 2 ? '<i class="hit"></i>' : ''; });
    { const sk = new Set(); (this.oppShips || []).forEach(s => s.cells.forEach(x => sk.add(x))); setShips(this.att, this.oppShips || [], sk, .7); }
    this.paintShips();
    [...this.mini.children].forEach((c, i) => { const m = mark.get(i), v = this.inc[i]; c.className = 'nv-c' + (m ? ' s' : '') + (v === 3 ? ' sunk' : ''); c.innerHTML = v === 1 ? '<i class="miss"></i>' : v >= 2 ? '<i class="hit"></i>' : ''; });
  }
  paintShips() { const sunk = new Set(); this.inc.forEach((v, i) => { if (v === 3) sunk.add(i); }); setShips(this.mini, this.fleet, sunk); }
  fire(i) {
    if (!this.myTurn() || this.view[i]) return; this.lastShot = i; const n = this.nShot++; this.myShots.add(i);
    if (this.remi) { const res = resolve(this.remiFleet, new Set([...this.myShots].filter(x => x !== i)), i); this.gotResult({ i, n, ...res }); return; }
    this.waiting = true; this.pending = { i, n }; this.saveNow(); this.net.send('shot', { i, n }); this.setStatus(); this.s.sfx('fire');
    const iv = setInterval(() => { if (!this.pending || this.pending.n !== n || !this.alive || this.over) clearInterval(iv); else this.net.send('shot', { i, n }); }, 2500); this.sub(() => clearInterval(iv));
  }
  recvRes(m) { this.seen(); if (!this.pending || m.n !== this.pending.n) return; this.pending = null; this.gotResult(m); }
  gotResult(m) {
    this.waiting = false; const i = m.i;
    if (m.r === 'miss') { this.view[i] = 1; this.s.sfx('tick'); this.flash('À l\'eau !'); }
    else if (m.r === 'hit') { this.view[i] = 2; this.s.sfx('hit'); this.flash('Touché !', 1); }
    else { m.cells.forEach(x => { this.view[x] = 3; }); this.oppSunk.push(m.len); { const cs = m.cells.slice().sort((a, b) => a - b); this.oppShips.push({ len: m.len, cells: cs, horiz: cs.length < 2 || cs[1] - cs[0] === 1 }); } this.s.sfx('hit'); this.s.sfx('win'); this.flash('Coulé ! Un bateau de moins.', 1); }
    this.state = { t: 1 - this.mySide }; this.update(); this.setStatus();
    if (m.all) { this.ending = true; setTimeout(() => this.alive && this.endGame({ w: this.mySide, why: 'sunk' }), 700); return; }
    this.afterTurnChange();
  }
  recvShot(m) {
    this.seen(); if (!this.battle || this.over) return; const n = m.n | 0;
    if (this.done.has(n)) { this.net.send('res', this.done.get(n)); return; }
    if (this.state.t === this.mySide || this.shots.has(m.i) || !(m.i >= 0 && m.i < 100)) return;
    const res = resolve(this.fleet, this.shots, m.i); this.shots.add(m.i);
    const out = { i: m.i, n, ...res }; this.done.set(n, out); this.net.send('res', out); this.applyIncoming(out);
  }
  applyIncoming(r) {
    const i = r.i; if (r.r === 'miss') this.inc[i] = 1; else if (r.r === 'hit') this.inc[i] = 2; else r.cells.forEach(x => { this.inc[x] = 3; });
    this.s.sfx(r.r === 'miss' ? 'tick' : 'warn'); if (r.r !== 'miss') this.s.vibrate && this.s.vibrate(60);
    this.flash(r.r === 'miss' ? 'Son tir tombe à l\'eau.' : r.r === 'hit' ? 'Un de tes bateaux est touché !' : 'Un de tes bateaux est coulé !', r.r !== 'miss' ? 2 : 0);
    this.state = { t: this.mySide }; this.update();
    if (r.all) { this.ending = true; setTimeout(() => this.alive && this.endGame({ w: 1 - this.mySide, why: 'sunk' }), 700); return; }
    this.afterTurnChange();
  }
  afterTurnChange() {
    if (!this.battle || this.over) return;
    if (this.remi && this.state.t !== this.mySide) this.remiShoot();
  }
  remiShoot() {
    if (this.thinking) return; this.thinking = true; this.setStatus(); const tok = this.tk = (this.tk || 0) + 1;
    const go = () => {
      if (!this.alive || this.over || tok !== this.tk) { this.thinking = false; return; }
      if (this.paused) { setTimeout(go, 300); return; }
      const rl = SHIPS.map(s => s.len); for (const l of this.rSunk || []) { const j = rl.indexOf(l); if (j >= 0) rl.splice(j, 1); }
      const i = aiShot(this.rView ||= new Array(100).fill(0), rl, level());
      const res = resolve(this.fleet, this.shots, i); this.shots.add(i);
      if (res.r === 'miss') this.rView[i] = 1; else if (res.r === 'hit') this.rView[i] = 2; else { res.cells.forEach(x => { this.rView[x] = 3; }); (this.rSunk ||= []).push(res.len); }
      this.thinking = false; this.applyIncoming({ i, ...res });
    };
    setTimeout(go, 900 + Math.random() * 500);
  }
}
export default { id: 'navale', name: 'Bataille navale', short: 'Cache ta flotte et coule celle de l\'autre au canon.', how: HOW, create: ctx => new Navale(ctx) };

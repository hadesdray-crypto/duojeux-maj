// Morpion pirate sur carte au trésor : 3x3 (3 alignés) ou 9x9 (5 alignés). Croix rouge contre pièce d'or.
import { GAME_HOW } from '../core/models.js';
import { TurnGame, frame, addDefs, plOk, plUrl } from '../core/boardkit.js';
import { engine } from './morpion_engine.js';
import { h } from '../core/util.js';
import { css } from '../core/winfx.js';

css('morpion', `
.mo-board{display:grid;width:var(--bs);height:var(--bs);background:#f0dca4 var(--tx-p) center/cover;box-shadow:inset 0 0 26px #7a4a0aaa,inset 0 0 0 2px #5a3a1055;user-select:none;-webkit-user-select:none}
.mo-c{position:relative;display:flex;align-items:center;justify-content:center;touch-action:manipulation;cursor:pointer;border-right:2px solid #4a2c10bb;border-bottom:2px solid #4a2c10bb;border-radius:0 0 2px 0}
.mo-c.n3{border-right-width:4px;border-bottom-width:4px}
.mo-c.er{border-right:0}.mo-c.eb{border-bottom:0}
.mo-c svg{position:relative;z-index:1;width:84%;height:84%;overflow:visible}
.mo-c.n9 svg{width:90%;height:90%}
.mo-x path{stroke-dasharray:1;stroke-dashoffset:0;animation:mox .28s ease-out both}
.mo-x path+path{animation-delay:.14s}
@keyframes mox{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.mo-o{animation:bkpop .3s ease-out both;filter:drop-shadow(0 2px 2px #0007)}
.mo-c.last::before{content:"";position:absolute;inset:6%;border-radius:40%;background:radial-gradient(circle,#ffd22e66 0,#ffd22e00 72%)}
.mo-c.win::before{content:"";position:absolute;inset:0;background:#27e0b355;box-shadow:inset 0 0 0 2px #27e0b3;animation:bkpulse .7s infinite}
.mo-c img{position:relative;z-index:1;width:92%;height:92%;object-fit:contain;filter:drop-shadow(0 2px 2px #0008);animation:bkpop .3s ease-out both;pointer-events:none}
.mo-c.n9 img{width:98%;height:98%}
.mo-c.free:active::before{content:"";position:absolute;inset:8%;border-radius:30%;background:#27e0b333}
`);
const DEFS = '<radialGradient id="mog" cx=".35" cy=".3"><stop offset="0" stop-color="#fff6c0"/><stop offset=".55" stop-color="#f0b81c"/><stop offset="1" stop-color="#9a6508"/></radialGradient>';
/** Croix peinte au pinceau : le tracé varie un peu d'une case à l'autre (graine = numéro de la case). */
const jit = (i, k) => (((i * 9301 + k * 49297 + 233) % 233280) / 233280 - .5);
const X = i => { const a = [7 + jit(i, 1) * 3, 7 + jit(i, 2) * 3, 33 + jit(i, 3) * 3, 33 + jit(i, 4) * 3], b = [33 + jit(i, 5) * 3, 7 + jit(i, 6) * 3, 7 + jit(i, 7) * 3, 33 + jit(i, 8) * 3];
  const d1 = `M${a[0]} ${a[1]}Q${20 + jit(i, 9) * 5} ${20 + jit(i, 10) * 5} ${a[2]} ${a[3]}`, d2 = `M${b[0]} ${b[1]}Q${20 + jit(i, 11) * 5} ${20 + jit(i, 12) * 5} ${b[2]} ${b[3]}`;
  return `<svg class="mo-x" viewBox="0 0 40 40"><g fill="none" stroke-linecap="round"><path d="${d1}" pathLength="1" stroke="#4a0a16" stroke-width="9" stroke-opacity=".85"/><path d="${d2}" pathLength="1" stroke="#4a0a16" stroke-width="9" stroke-opacity=".85"/><path d="${d1}" pathLength="1" stroke="#d8243f" stroke-width="6.2"/><path d="${d2}" pathLength="1" stroke="#d8243f" stroke-width="6.2"/><path d="${d1}" pathLength="1" stroke="#ff8a98" stroke-width="1.6" stroke-opacity=".7" transform="translate(-1,-1)"/></g></svg>`; };
const O = '<svg class="mo-o" viewBox="0 0 40 40"><circle cx="20" cy="20.8" r="15" fill="#6b4108"/><circle cx="20" cy="20" r="15" fill="url(#mog)" stroke="#7a4a08" stroke-width="1.6"/><circle cx="20" cy="20" r="11.2" fill="none" stroke="#9a6508" stroke-width="1.4"/><circle cx="20" cy="20" r="11.2" fill="none" stroke="#fff6c0" stroke-width=".8" stroke-opacity=".6" transform="translate(.7,.7)"/><path d="M20 12.5l2.1 5.3 5.6.4-4.3 3.6 1.4 5.5-4.8-3-4.8 3 1.4-5.5-4.3-3.6 5.6-.4z" fill="#d79a12" stroke="#8a5a06" stroke-width=".9"/></svg>';

/** Marque peinte (image fournie) avec une légère inclinaison propre à chaque case, comme posée à la main. */
const mark = (n, i) => `<img src="${plUrl(n)}" alt="" draggable="false" style="rotate:${(jit(i, 21) * 12).toFixed(1)}deg">`;
const HOW = GAME_HOW.morpion;
class Morpion extends TurnGame {
  constructor(ctx) {
    super(ctx, { title: 'Morpion', undo: true, tex: ['f', 'p'], sideNames: ['Sabres', 'Cordage'], engine, how: HOW, options: [{ key: 'size', label: 'Taille du plateau', def: 3, choices: [[3, 'Petit : 3 alignés'], [9, 'Grand : 5 alignés']] }] });
  }
  buildBoard(stage) {
    addDefs('morpion', DEFS); const n = this.state.n; this.boardEl = h('div', { class: 'mo-board', role: 'grid', style: `grid-template-columns:repeat(${n},1fr);grid-template-rows:repeat(${n},1fr)` });
    for (let i = 0; i < n * n; i++) this.boardEl.append(h('div', { class: 'mo-c n' + n + (i % n === n - 1 ? ' er' : '') + (i >= n * (n - 1) ? ' eb' : ''), 'data-i': i, onclick: () => this.tap(i) }));
    stage.append(frame(this.boardEl));
  }
  whyText(r) { return r.why === 'line' ? (r.w === this.mySide ? 'Alignement réussi !' : 'L\'autre a aligné ses marques.') : r.why === 'full' ? 'Plus aucune case libre. Égalité.' : r.why === 'resign' ? 'Abandon.' : ''; }
  paintBoard() {
    const s = this.state, r = this.over ? this.E.result(s) : null, line = r && r.line || [], lm = this.lastMove;
    [...this.boardEl.children].forEach((c, i) => {
      const v = s.b[i]; c.className = 'mo-c n' + s.n + (i % s.n === s.n - 1 ? ' er' : '') + (i >= s.n * (s.n - 1) ? ' eb' : '') + (v < 0 ? ' free' : '') + (lm && lm.i === i ? ' last' : '') + (line.includes(i) ? ' win' : '');
      const cur = c.dataset.v; if (String(v) !== cur) { c.dataset.v = v; c.innerHTML = v === 0 ? (plOk('morpion_x') ? mark('morpion_x', i) : X(i)) : v === 1 ? (plOk('morpion_o') ? mark('morpion_o', i) : O) : ''; }
    });
  }
  onApplied(prev, m, byMe) { this.s.sfx(byMe ? 'tick' : 'hit'); }
  tap(i) { if (!this.myTurn() || this.state.b[i] >= 0) return; this.tryMove({ i }); }
}
export default { id: 'morpion', name: 'Morpion', short: 'Aligne 3 marques, ou 5 sur le grand plateau.', how: HOW, create: ctx => new Morpion(ctx) };

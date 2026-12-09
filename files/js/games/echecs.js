// Échecs à deux : toutes les règles (roque, prise en passant, promotion, échec, mat, pat, nulles), coups légaux surlignés.
import { GAME_HOW } from '../core/models.js';
import { TurnGame, slide, ghost, addDefs, ensureCells } from '../core/boardkit.js';
import { engine, moves, inCheck, posKey, sqName } from './echecs_engine.js';
import { h } from '../core/util.js';
import { css } from '../core/winfx.js';

css('echecs', `
.ch-board{position:relative;display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr);width:var(--bs);height:var(--bs);max-width:100%;user-select:none;-webkit-user-select:none}
.ch-sq{position:relative;display:flex;align-items:center;justify-content:center;touch-action:manipulation;cursor:pointer;background-size:var(--cz,800% 800%);background-position:var(--cp,calc(var(--cx) * 100% / 7) calc(var(--cy) * 100% / 7))}
.ch-sq.l{background-color:#efbf8a;background-image:var(--tx-cl,var(--tx-l,linear-gradient(135deg,#f0d49c,#dfb877)))}.ch-sq.d{background-color:#59361f;background-image:var(--tx-cd,var(--tx-d,linear-gradient(135deg,#a8703a,#855227)))}
.ch-sq::after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 0 .5px #0003,inset 0 1px 2px #0002;pointer-events:none}
.ch-sq.last::before{content:"";position:absolute;inset:0;background:linear-gradient(135deg,#ffe27acc,#ffc83d88);mix-blend-mode:normal;box-shadow:inset 0 0 0 2px #ffe9a0aa}
.ch-sq.sel::before{content:"";position:absolute;inset:0;background:radial-gradient(circle,#7cf5d599 0,#27e0b377 85%);box-shadow:inset 0 0 0 3px #27e0b3,inset 0 0 14px #27e0b3}
.ch-sq.chk::before{content:"";position:absolute;inset:0;background:radial-gradient(circle,#ff1e3cdd 0,#ff1e3c88 38%,#ff1e3c00 74%);animation:bkpulse .9s infinite}
.ch-sq .dot{position:absolute;width:30%;height:30%;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffe9a0cc,#ffc83dcc);box-shadow:0 0 0 2px #3a1c0a99,0 0 9px #ffc83d;z-index:2}
.ch-sq .ring{position:absolute;inset:3px;border-radius:50%;box-shadow:inset 0 0 0 4px #ff3a58e6,0 0 9px #ff3a58;animation:bkpulse 1.1s infinite;z-index:2}
.ch-sq .pcs{width:100%;height:100%;position:relative;z-index:1;filter:drop-shadow(0 3px 2px #000b);pointer-events:none;transition:transform .15s}
.ch-sq.sel .pcs{transform:translateY(-7%) scale(1.07);filter:drop-shadow(0 7px 4px #000c)}
.ch-wrap{--ow:min(calc(100vw - 6px),calc(100dvh - 290px),640px);position:relative;width:var(--ow);height:var(--ow);flex:0 0 auto;margin:0 auto;padding:6.14%;box-sizing:border-box;background:url(img/echecs/plateau.webp) center/100% 100% no-repeat;filter:drop-shadow(0 10px 14px #000c)}
.ch-wrap .ch-board{width:100%;height:100%}
.ch-wrap .ch-sq.l,.ch-wrap .ch-sq.d{background:none}.ch-wrap .ch-sq::after{display:none}
.ch-wrap .ch-sq.last::before{background:#fff0a055;box-shadow:inset 0 0 0 2px #ffd75acc,inset 0 0 10px #ffd75a88}
.ch-wrap .ch-sq.sel::before{background:url(img/echecs/cadre.webp) center/100% 100%;box-shadow:none}
.ch-wrap .ch-sq .dot{width:34%;height:34%;background:url(img/echecs/point.webp) center/contain no-repeat;box-shadow:none;filter:drop-shadow(0 0 5px #ffc83d)}
.ch-sq img.pcs{object-fit:contain;filter:drop-shadow(0 4px 3px #000a)}
.ch-co{position:absolute;inset:0;pointer-events:none}.ch-co span{position:absolute;font:800 clamp(8px,2.4vw,12px)/1 Georgia,serif;color:#ffe3a3;text-shadow:0 1px 1px #000c;transform:translate(-50%,-50%)}
.ch-promo button img{width:100%;height:64px;object-fit:contain}
.ch-promo{position:absolute;inset:0;background:#050a1cdd;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px}
.ch-promo .row{width:92%;gap:8px}.ch-promo button{background:var(--tx-cl,var(--tx-l,#e8c88a)) center/cover;border:3px solid #7a5a10;border-radius:14px;min-height:76px;padding:2px;box-shadow:0 4px 0 #5a3d10}
.ch-promo svg{width:100%;height:64px}
`);

/* Pièces de style Staunton : volumes dessinés en vectoriel, dégradés partagés (définis une seule fois dans la page). */
const PARTS = {
  p: ['<circle cx="22.5" cy="12" r="5.4"/>', '<rect x="16.3" y="17.2" width="12.4" height="3.2" rx="1.6"/>', '<path d="M18.2 20.2c0 4.5-1.3 8-3.2 11.3-.6 1.1-1.3 2.4-1.5 3.7h18c-.2-1.3-.9-2.6-1.5-3.7-1.9-3.3-3.2-6.8-3.2-11.3z"/>'],
  r: ['<path d="M16 35.2l1.2-14.6h10.6l1.2 14.6z"/>', '<rect x="13.8" y="18.4" width="17.4" height="3.6" rx=".9"/>', '<path d="M13.5 18.6V8h4.2v2.7h2.7V8h4.2v2.7h2.7V8h4.2v10.6z"/>'],
  n: ['<path d="M13 37.6C13 32.6 14.4 28.2 17.6 23.2 15 23.3 12.4 25.6 11 27.4L8.2 24.2C9 20.4 11.8 16.2 15.4 12.2L17 10l1.8 1.2L20.4 6l2.8 2.6C28.6 10.2 33.4 16 33.4 25c0 5-1.2 8.4-1.2 12.6z"/>'],
  b: ['<circle cx="22.5" cy="5.4" r="2.3"/>', '<path d="M22.5 7c4.7 3.3 8 7.2 8 11.3 0 3.2-1.8 5.2-4.2 6.4.6.9 1.2 1.7 1.2 2.6h-10c0-.9.6-1.7 1.2-2.6-2.4-1.2-4.2-3.2-4.2-6.4 0-4.1 3.3-8 8-11.3z"/>', '<rect x="15.8" y="26.4" width="13.4" height="3.2" rx="1.6"/>', '<path d="M17.7 29.6h9.6c.5 2.6 2.3 4.6 3.8 6.6H13.9c1.5-2 3.3-4 3.8-6.6z"/>'],
  q: ['<path d="M13.2 27L9.8 12.8l6 7.2 1-9.4 4.2 8.6 1.5-10.6 1.5 10.6 4.2-8.6 1 9.4 6-7.2L31.8 27z"/>', '<circle cx="9.8" cy="11.4" r="2"/><circle cx="16.8" cy="9.2" r="2"/><circle cx="22.5" cy="7" r="2.1"/><circle cx="28.2" cy="9.2" r="2"/><circle cx="35.2" cy="11.4" r="2"/>', '<rect x="14.2" y="25.6" width="16.6" height="3.2" rx="1.6"/>', '<path d="M16.8 28.8h11.4c.4 3 1.8 5.4 3.2 7.4H13.6c1.4-2 2.8-4.4 3.2-7.4z"/>'],
  k: ['<rect x="21.2" y="1.8" width="2.6" height="9.4" rx=".8"/>', '<rect x="18.1" y="4.7" width="8.8" height="2.6" rx=".8"/>', '<path d="M13.6 26.6c-1.9-8.2 2.8-15 8.9-15s10.8 6.8 8.9 15z"/>', '<rect x="13.8" y="25.4" width="17.4" height="3.3" rx="1.65"/>', '<path d="M16.6 28.7h11.8c.5 2.6 2 4.9 3.4 7.4H13.2c1.4-2.5 2.9-4.8 3.4-7.4z"/>'],
};
const BASE = '<rect x="12.4" y="34.8" width="20.2" height="3.6" rx="1.8"/><rect x="9.8" y="37.8" width="25.4" height="4" rx="2"/>';
const DETAIL = {
  p: '', r: '<path d="M16.4 26h12.2M17 31h11M13.8 14h17.4" fill="none"/>', n: '<path d="M26 12.5c3.5 3 5.6 7.2 6 13M21.5 17.5c1.8 1.6 3.2 3.6 3.6 6" fill="none"/>',
  b: '<path d="M24.3 11.4l-4.6 6.6" fill="none" stroke-width="1.6"/>', q: '<path d="M18.5 32.5h8" fill="none"/>', k: '<path d="M18.6 17.5h7.8M18.4 21h8.2" fill="none"/>',
};
let defsOn = false;
function defs() {
  if (defsOn) return; defsOn = true;
  const lin = (id, st, x2 = 38) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="7" y1="0" x2="${x2}" y2="0">${st.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  addDefs('chess', lin('chI', [[0, '#fffef6'], [.32, '#f6ead0'], [.72, '#d6bf88'], [1, '#9d8450']]) + lin('chE', [[0, '#8890b4'], [.28, '#3d4466'], [.7, '#161a30'], [1, '#05070f']])
    + lin('chG', [[0, '#fff0'], [.22, '#fff0'], [.36, '#ffffffaa'], [.47, '#ffffff1a'], [.6, '#fff0'], [.85, '#0000'], [1, '#0004']], 38));
}
/** Pièces illustrées (planche 9) ; le dessin vectoriel reste en secours si l'image manque. */
export function pieceSvg(p) {
  const k = (p === p.toUpperCase() ? 'w' : 'b') + p.toUpperCase();
  return `<img class="pcs" src="img/echecs/${k}.webp" alt="" draggable="false" onerror="this.outerHTML=window.__chSvg&&window.__chSvg('${p}')||''">`;
}
function pieceVec(p) {
  defs(); const w = p === p.toUpperCase(), u = p.toLowerCase(), shapes = PARTS[u].join('') + BASE;
  const fill = w ? 'url(#chI)' : 'url(#chE)', st = w ? '#4d3a0e' : '#04050c';
  const halo = w ? '' : `<g fill="none" stroke="#f3dc9a" stroke-opacity=".6" stroke-width="2.8" stroke-linejoin="round">${shapes}</g>`;
  const det = DETAIL[u] ? `<g stroke="${w ? '#7a6128' : '#9aa3cc'}" stroke-opacity=".85" stroke-width="1" stroke-linecap="round" fill="none">${DETAIL[u]}</g>` : '';
  const eye = u === 'n' ? `<circle cx="20" cy="16.2" r="1.25" fill="${w ? '#3a2a08' : '#e3ecff'}"/><path d="M11.6 25.6l1.5-1.3" stroke="${w ? '#3a2a08' : '#cfd8ff'}" stroke-width="1.2" stroke-linecap="round"/>` : '';
  return `<svg class="pcs" viewBox="0 0 45 45" aria-hidden="true">${halo}<g fill="${fill}" stroke="${st}" stroke-width="1.15" stroke-linejoin="round">${shapes}</g><g fill="url(#chG)">${shapes}</g>${det}${eye}</svg>`;
}
window.__chSvg = pieceVec;
const NAMES = { q: 'dame', r: 'tour', b: 'fou', n: 'cavalier' };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

class Echecs extends TurnGame {
  constructor(ctx) {
    super(ctx, {
      title: 'Échecs', undo: true, tex: ['f'], fp: 18, sideNames: ['Blancs', 'Noirs'], engine,
      how: GAME_HOW.echecs,
    });
    this.counts = {};
  }
  buildBoard(stage) {
    this.sel = -1; this.targets = [];
    this.boardEl = h('div', { class: 'ch-board', role: 'grid' });
    for (let k = 0; k < 64; k++) this.boardEl.append(h('div', { class: 'ch-sq ' + (((k >> 3) + (k & 7)) % 2 ? 'd' : 'l'), 'data-k': k, style: `--cx:${k & 7};--cy:${k >> 3}`, onclick: () => this.tap(this.sqOf(k)) }));
    const files = [...'abcdefgh'], ranks = [8, 7, 6, 5, 4, 3, 2, 1]; if (this.mySide) { files.reverse(); ranks.reverse(); }
    ensureCells(); const co = h('div', { class: 'ch-co', 'aria-hidden': 'true' }), E = 4.75;
    files.forEach((t, i) => co.append(h('span', { style: `left:${6.14 + (i + .5) * 87.72 / 8}%;top:${100 - E}%` }, t)));
    ranks.forEach((t, i) => co.append(h('span', { style: `top:${6.14 + (i + .5) * 87.72 / 8}%;left:${E}%` }, String(t))));
    stage.append(h('div', { class: 'ch-wrap' }, this.boardEl, co));
    if (!this.resuming) { this.counts = {}; this.note(this.state); }
  }
  onReplayStart(s) { this.counts = {}; this.note(s); }
  onReplayStep(s) { this.note(s); }
  /** Position affichée k → case du plateau (le joueur noir voit le plateau retourné). */
  sqOf(k) { return this.mySide === 0 ? k : 63 - k; }
  kOf(sq) { return this.mySide === 0 ? sq : 63 - sq; }
  note(s) { const key = posKey(s); this.counts[key] = (this.counts[key] || 0) + 1; }
  extraResult(s) { return this.counts[posKey(s)] >= 3 ? { w: 'd', why: 'rep' } : null; }
  whyText(r) {
    return { mat: 'Échec et mat !', pat: 'Pat : le roi n\'est pas attaqué mais plus aucun coup n\'est possible. Égalité.', mat_insuf: 'Il ne reste pas assez de pièces pour gagner. Égalité.', 50: 'Cinquante coups sans prise ni pion. Égalité.', rep: 'La même position trois fois. Égalité.', resign: 'Abandon.' }[r.why] || '';
  }
  turnText() { return inCheck(this.state) ? 'Ton roi est en échec !' : 'À toi de jouer !'; }
  extraStat(side) {
    let w = 0, b = 0; for (const p of this.state.b) { if (!p || p.toLowerCase() === 'k') continue; if (p === p.toUpperCase()) w += VAL[p.toLowerCase()]; else b += VAL[p.toLowerCase()]; }
    const d = (side === 0 ? w - b : b - w); return d > 0 ? '  (+' + d + ')' : '';
  }
  paintBoard() {
    const s = this.state, el = this.boardEl; if (!el) return; const lm = this.lastMove, kc = inCheck(s) ? s.b.indexOf(s.t === 0 ? 'K' : 'k') : -1;
    [...el.children].forEach((c, k) => {
      const sq = this.sqOf(k), p = s.b[sq]; c.className = 'ch-sq ' + (((k >> 3) + (k & 7)) % 2 ? 'd' : 'l') + (lm && (sq === lm.f || sq === lm.t) ? ' last' : '') + (sq === this.sel ? ' sel' : '') + (sq === kc ? ' chk' : '');
      c.setAttribute('aria-label', sqName(sq) + (p ? ' ' + p : '')); c.dataset.sq = sq;
      c.innerHTML = (p ? pieceSvg(p) : '') + (this.targets.includes(sq) ? (p ? '<i class="ring"></i>' : '<i class="dot"></i>') : '');
    });
  }
  onApplied(prev, m, byMe) {
    this.sel = -1; this.targets = []; this.note(this.state);
    const mp = prev.b[m.f], ep = mp.toLowerCase() === 'p' && m.t === prev.ep && !prev.b[m.t] && (m.f & 7) !== (m.t & 7);
    const cap = prev.b[m.t] || ep; this.s.sfx(inCheck(this.state) ? 'warn' : cap ? 'hit' : 'tick'); if (cap && !byMe) this.s.vibrate(40);
    const capSq = ep ? (m.f >> 3) * 8 + (m.t & 7) : m.t, a = { f: m.f, t: m.t, cap: cap ? { sq: capSq, p: ep ? prev.b[capSq] : prev.b[m.t] } : null };
    if (mp.toLowerCase() === 'k' && Math.abs(m.t - m.f) === 2) a.rook = m.t > m.f ? { f: m.f + 3, t: m.f + 1 } : { f: m.f - 4, t: m.f - 1 };
    this.anim = a;
  }
  glide(f, t) { const fk = this.kOf(f), tk = this.kOf(t), el = this.boardEl.children[tk], pe = el && el.querySelector('.pcs'); if (pe) { const sz = this.boardEl.clientWidth / 8; slide(pe, ((fk & 7) - (tk & 7)) * sz, ((fk >> 3) - (tk >> 3)) * sz); } }
  update(first) {
    super.update(first);
    if (this.anim && this.boardEl) {
      const a = this.anim; this.anim = null; this.glide(a.f, a.t); if (a.rook) this.glide(a.rook.f, a.rook.t);
      if (a.cap) ghost(this.boardEl.children[this.kOf(a.cap.sq)], pieceSvg(a.cap.p));
    }
  }
  tap(sq) {
    if (!this.myTurn()) return; const s = this.state, p = s.b[sq], mine = p && ((p === p.toUpperCase()) === (this.mySide === 0));
    if (this.sel >= 0 && this.targets.includes(sq)) {
      const cand = moves(s).filter(m => m.f === this.sel && m.t === sq);
      if (cand.length > 1) { this.askPromo(cand); return; }
      this.tryMove(cand[0]); return;
    }
    if (mine && sq !== this.sel) { this.sel = sq; this.targets = moves(s).filter(m => m.f === sq).map(m => m.t); this.s.sfx('tick'); }
    else { this.sel = -1; this.targets = []; }
    this.paintBoard();
  }
  askPromo(cand) {
    const white = this.mySide === 0; const box = h('div', { class: 'ch-promo' }, h('div', { style: 'font-weight:800;font-size:1.2em' }, 'Choisis ta nouvelle pièce'),
      h('div', { class: 'row' }, ...['q', 'r', 'b', 'n'].map(q => h('button', { 'aria-label': NAMES[q], 'data-promo': q, html: pieceSvg(white ? q.toUpperCase() : q), onclick: () => { box.remove(); this.tryMove(cand.find(m => m.p === q)); } }))));
    this.stage.parentNode.style.position = 'relative'; this.root.append(box);
  }
}
export default { id: 'echecs', name: 'Échecs', short: 'Le grand classique : mets le roi de l\'autre échec et mat.', how: GAME_HOW.echecs, create: ctx => new Echecs(ctx) };

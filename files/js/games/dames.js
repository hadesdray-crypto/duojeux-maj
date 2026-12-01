// Dames françaises pirate : prise obligatoire (la plus longue), dames volantes, 10x10 ou 8x8.
import { GAME_HOW } from '../core/models.js';
import { TurnGame, slide, slidePath, ghost, addDefs } from '../core/boardkit.js';
import { engine, moves } from './dames_engine.js';
import { h } from '../core/util.js';
import { css } from '../core/winfx.js';

css('dames', `
.dm-wrap{--ow:min(calc(100vw - 6px),calc(100dvh - 290px),640px);--bs:calc(var(--ow) * .85414);position:relative;width:var(--ow);height:var(--ow);flex:0 0 auto;margin:0 auto;padding:calc(var(--ow) * .07293);box-sizing:border-box;background:var(--bg) center/100% 100% no-repeat;filter:drop-shadow(0 10px 14px #000c)}
.dm-wrap .dm-sq.l,.dm-wrap .dm-sq.d{background:none}.dm-wrap .dm-sq::after{display:none}
.dm-co{position:absolute;inset:0;pointer-events:none}.dm-co span{position:absolute;font:800 clamp(7px,2vw,11px)/1 Georgia,serif;color:#ffe3a3;text-shadow:0 1px 1px #000c;transform:translate(-50%,-50%)}
.dm-board{--cs:calc(var(--bs) / var(--n));--t:calc(var(--cs) * .075);display:grid;width:var(--bs);height:var(--bs);user-select:none;-webkit-user-select:none}
.dm-sq{position:relative;display:flex;align-items:center;justify-content:center;touch-action:manipulation;cursor:pointer;background-size:var(--cz,calc(var(--n) * 100%) calc(var(--n) * 100%));background-position:var(--cp,calc(var(--cx) * 100% / (var(--n) - 1)) calc(var(--cy) * 100% / (var(--n) - 1)))}
.dm-sq.l{background-color:#efbf8a;background-image:var(--tx-cl,var(--tx-l,linear-gradient(135deg,#f0d49c,#dfb877)))}.dm-sq.d{background-color:#59361f;background-image:var(--tx-cd,var(--tx-d,linear-gradient(135deg,#8a5430,#65381a)))}
.dm-sq::after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 0 .5px #0003,inset 0 1px 2px #0002;pointer-events:none}
.dm-sq.last::before{content:"";position:absolute;inset:0;background:linear-gradient(135deg,#ffe27acc,#ffc83d88);box-shadow:inset 0 0 0 2px #ffe9a0aa}
.dm-sq.sel::before{content:"";position:absolute;inset:0;background:radial-gradient(circle,#7cf5d599,#27e0b377 85%);box-shadow:inset 0 0 0 3px #27e0b3,inset 0 0 14px #27e0b3}
.dm-sq.path::before{content:"";position:absolute;inset:0;background:#27e0b355;box-shadow:inset 0 0 0 2px #27e0b3aa}
.dm-p{position:relative;z-index:1;width:84%;height:84%;border-radius:50%;transform:translateY(-4%);display:flex;align-items:center;justify-content:center;transition:transform .15s}
.dm-p.w{background:radial-gradient(circle at 34% 28%,#fffbe6 0,#f5de97 38%,#d8ae4a 78%,#b98a22);box-shadow:0 calc(var(--t) * .34) 0 #c79c3a,0 calc(var(--t) * .67) 0 #a87c25,0 var(--t) 0 #7d5a14,0 calc(var(--t) + 2px) 5px 1px #000b,inset 0 1px 1px #fff9,inset 0 -2px 4px #7d5a1488}
.dm-p.b{background:radial-gradient(circle at 34% 28%,#8a93b8 0,#3c4468 36%,#1a1f3a 72%,#0a0d1e);box-shadow:0 calc(var(--t) * .34) 0 #12162c,0 calc(var(--t) * .67) 0 #080a18,0 var(--t) 0 #030510,0 calc(var(--t) + 2px) 5px 1px #000c,inset 0 1px 1px #fff5,inset 0 -2px 4px #0008}
.dm-p::before{content:"";position:absolute;inset:11%;border-radius:50%;box-shadow:inset 0 1px 2px #0007,0 1px 0 #fff7}
.dm-p.b::before{box-shadow:inset 0 1px 2px #000b,0 1px 0 #ffffff33}
.dm-p::after{content:"";position:absolute;inset:27%;border-radius:50%;box-shadow:inset 0 1px 2px #0006,0 1px 0 #fff6}
.dm-p.b::after{box-shadow:inset 0 1px 2px #000b,0 1px 0 #ffffff2a}
.dm-p.k{transform:translateY(-9%);box-shadow:0 calc(var(--t) * .5) 0 #c79c3a,0 var(--t) 0 #a87c25,0 calc(var(--t) * 1.5) 0 #7d5a14,0 calc(var(--t) * 2) 0 #5e420e,0 calc(var(--t) * 2 + 3px) 6px 1px #000b,inset 0 1px 1px #fff9}
.dm-p.k.b{box-shadow:0 calc(var(--t) * .5) 0 #12162c,0 var(--t) 0 #080a18,0 calc(var(--t) * 1.5) 0 #050712,0 calc(var(--t) * 2) 0 #02030a,0 calc(var(--t) * 2 + 3px) 6px 1px #000c,inset 0 1px 1px #fff5}
.dm-p svg{position:relative;z-index:2;width:66%;height:66%;filter:drop-shadow(0 1px 1px #0009)}
.dm-p.can{outline:3px solid #27e0b3;outline-offset:2px;animation:bkpulse 1s infinite}
.dm-sq.sel .dm-p{transform:translateY(-12%) scale(1.06)}.dm-sq.sel .dm-p.k{transform:translateY(-16%) scale(1.06)}
.dm-dot{position:absolute;z-index:2;width:30%;height:30%;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffe9a0cc,#ffc83dcc);box-shadow:0 0 0 2px #3a1c0a99,0 0 9px #ffc83d;animation:bkpulse 1.1s infinite}
/* Pions vus du dessus (img/dessus) : ils remplacent le dessin de secours dès que les images sont chargées */
.i-dessus_dames .dm-p.w,.i-dessus_dames .dm-p.b{width:90%;height:90%;background:var(--pi) center/contain no-repeat;box-shadow:none;filter:drop-shadow(0 calc(var(--t) * .5) calc(var(--t) * .6) #000d)}
.i-dessus_dames .dm-p::before,.i-dessus_dames .dm-p::after,.i-dessus_dames .dm-p.k svg{display:none}
.i-dessus_dames .dm-p.w{--pi:url(img/dessus/dame_or.webp)}.i-dessus_dames .dm-p.w.k{--pi:url(img/dessus/dame_or_roi.webp)}
.i-dessus_dames .dm-p.b{--pi:url(img/dessus/dame_argent.webp)}.i-dessus_dames .dm-p.b.k{--pi:url(img/dessus/dame_argent_roi.webp)}
.i-dessus_dames .dm-p,.i-dessus_dames .dm-p.k{transform:translateY(-3%)}.i-dessus_dames .dm-sq.sel .dm-p,.i-dessus_dames .dm-sq.sel .dm-p.k{transform:translateY(-8%) scale(1.08)}
.i-dessus_dames .dm-sq.last::before{background:url(img/dessus/anneau.webp) center/94% 94% no-repeat;box-shadow:none;filter:drop-shadow(0 0 3px #ffc83d) drop-shadow(0 0 6px #ffc83d)}
.dm-p.can{outline:0;filter:drop-shadow(0 0 5px #27e0b3) drop-shadow(0 0 2px #27e0b3)}
`);
{ let n = 0; const ok = () => { if (++n === 5) document.documentElement.classList.add('i-dessus_dames'); }; ['dame_or', 'dame_or_roi', 'dame_argent', 'dame_argent_roi', 'anneau'].forEach(f => { const i = new Image(); i.onload = ok; i.src = 'img/dessus/' + f + '.webp'; }); }
const CROWN = '<svg viewBox="0 0 40 40"><path d="M5 31L3 11l9.5 8L20 6l7.5 13L37 11l-2 20z" fill="url(#dmcg)" stroke="#6b4608" stroke-width="2" stroke-linejoin="round"/><rect x="5" y="31" width="30" height="5.5" rx="2.2" fill="url(#dmcg)" stroke="#6b4608" stroke-width="2"/><circle cx="20" cy="22" r="2.6" fill="#e63946" stroke="#6b4608" stroke-width="1"/><circle cx="12" cy="26" r="1.7" fill="#3b86d6"/><circle cx="28" cy="26" r="1.7" fill="#3b86d6"/></svg>';
const HOW = GAME_HOW.dames;
const DEFS = '<linearGradient id="dmcg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1a8"/><stop offset=".55" stop-color="#ffc928"/><stop offset="1" stop-color="#b9780a"/></linearGradient>';

class Dames extends TurnGame {
  constructor(ctx) {
    super(ctx, { title: 'Dames', undo: true, tex: ['f', 'l', 'd'], fp: 18, sideNames: ['Or', 'Argent'], engine, how: HOW, options: [{ key: 'size', label: 'Taille du plateau', def: 10, choices: [[10, 'Grand : 10 x 10'], [8, 'Petit : 8 x 8']] }] });
  }
  buildBoard(stage) {
    addDefs('dames', DEFS); const n = this.state.n; this.n = n; this.sel = -1; this.pfx = [];
    this.boardEl = h('div', { class: 'dm-board', role: 'grid', style: `--n:${n};grid-template-columns:repeat(${n},1fr);grid-template-rows:repeat(${n},1fr)` });
    for (let k = 0; k < n * n; k++) this.boardEl.append(h('div', { class: 'dm-sq', 'data-k': k, style: `--cx:${k % n};--cy:${(k / n) | 0}`, onclick: () => this.tap(this.sqOf(k)) }));
    const cols = Array.from({ length: n }, (_, i) => i + 1), rows = Array.from({ length: n }, (_, i) => n - i); if (this.mySide) { cols.reverse(); rows.reverse(); }
    const co = h('div', { class: 'dm-co', 'aria-hidden': 'true' }), E = 3.6, M = 7.293, W = 85.414;
    cols.forEach((t, i) => co.append(h('span', { style: `left:${M + (i + .5) * W / n}%;top:${E}%` }, t), h('span', { style: `left:${M + (i + .5) * W / n}%;top:${100 - E}%` }, t)));
    rows.forEach((t, i) => co.append(h('span', { style: `top:${M + (i + .5) * W / n}%;left:${E}%` }, t), h('span', { style: `top:${M + (i + .5) * W / n}%;left:${100 - E}%` }, t)));
    stage.append(h('div', { class: 'dm-wrap', style: `--bg:url(img/dessus/dames${n}.webp)` }, this.boardEl, co));
  }
  sqOf(k) { return this.mySide === 0 ? k : this.n * this.n - 1 - k; }
  kOf(sq) { return this.sqOf(sq); }
  extraStat(side) { if (!this.state) return ''; const c = this.state.b.filter(p => p && ((side === 0) === (p === 'w' || p === 'W'))).length; return ' · ' + c; }
  whyText(r) { return r.why === 'blocked' ? 'Plus aucun coup possible : la partie est perdue pour lui.' : r.why === 'quiet' ? 'Trop de coups de dame sans prise. Égalité.' : r.why === 'resign' ? 'Abandon.' : ''; }
  cands() { return moves(this.state).filter(m => m.f === this.sel && this.pfx.every((x, i) => m.path[i] === x)); }
  turnText() { const mv = moves(this.state); return mv.length && mv[0].caps.length ? 'Prise obligatoire !' : 'À toi de jouer !'; }
  paintBoard() {
    const s = this.state, n = this.n, el = this.boardEl; if (!el) return; const lm = this.lastMove, mv = this.myTurn() ? moves(s) : [];
    const forced = mv.length && mv[0].caps.length ? new Set(mv.map(m => m.f)) : new Set();
    const tg = this.sel >= 0 ? new Set(this.cands().map(m => m.path[this.pfx.length])) : new Set();
    [...el.children].forEach((c, k) => {
      const sq = this.sqOf(k), r = (sq / n) | 0, cc = sq % n, p = s.b[sq], dark = (r + cc) % 2 === 1;
      c.className = 'dm-sq ' + (dark ? 'd' : 'l') + (lm && (sq === lm.f || sq === lm.path[lm.path.length - 1]) ? ' last' : '') + (sq === this.sel ? ' sel' : '') + (this.pfx.includes(sq) ? ' path' : '');
      c.dataset.sq = sq; c.innerHTML = ''; if (p) { const king = p === 'W' || p === 'B'; c.append(h('div', { class: 'dm-p ' + p.toLowerCase() + (king ? ' k' : '') + (forced.has(sq) && this.sel < 0 ? ' can' : ''), html: king ? CROWN : '' })); }
      if (tg.has(sq)) c.append(h('i', { class: 'dm-dot' }));
    });
  }
  onApplied(prev, m, byMe) {
    this.sel = -1; this.pfx = []; this.s.sfx(m.caps.length ? 'hit' : 'tick'); if (this.state.promoted) this.s.sfx('ok');
    this.anim = { f: m.f, path: m.path.slice(), caps: m.caps.map(c => ({ sq: c, p: prev.b[c] })) };
  }
  update(first) {
    super.update(first);
    if (this.anim && this.boardEl) {
      const a = this.anim; this.anim = null; const n = this.n; const sz = this.boardEl.clientWidth / n, last = a.path[a.path.length - 1], pe = this.boardEl.children[this.kOf(last)].querySelector('.dm-p');
      const pos = sq => { const k = this.kOf(sq); return [(k % n) * sz, ((k / n) | 0) * sz]; }, L = pos(last);
      if (pe) { const pts = [a.f, ...a.path].map(q => { const P = pos(q); return [P[0] - L[0], P[1] - L[1]]; }); a.path.length > 1 ? slidePath(pe, pts, 220) : slide(pe, pts[0][0], pts[0][1], 300); }
      a.caps.forEach((c, i) => ghost(this.boardEl.children[this.kOf(c.sq)], `<div class="dm-p ${c.p.toLowerCase()}${c.p === 'W' || c.p === 'B' ? ' k' : ''}">${c.p === 'W' || c.p === 'B' ? CROWN : ''}</div>`, '', 140 + i * 180));
    }
  }
  tap(sq) {
    if (!this.myTurn()) return; const s = this.state, p = s.b[sq], all = moves(s);
    if (this.sel >= 0) {
      const tg = this.cands().filter(m => m.path[this.pfx.length] === sq);
      if (tg.length) {
        this.pfx.push(sq); const done = tg.find(m => m.path.length === this.pfx.length);
        if (done) { this.tryMove(done); return; }
        this.s.sfx('tick'); this.paintBoard(); return;
      }
    }
    if (p && all.some(m => m.f === sq)) { this.sel = sq; this.pfx = []; this.s.sfx('tick'); }
    else { this.sel = -1; this.pfx = []; if (p && (s.t === 0) === (p === 'w' || p === 'W') && all[0] && all[0].caps.length) this.s.sfx('warn'); }
    this.paintBoard();
  }
}
export default { id: 'dames', name: 'Dames', short: 'Dames françaises : prise obligatoire et dames volantes.', how: HOW, create: ctx => new Dames(ctx) };

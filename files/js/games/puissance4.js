// Puissance 4 pirate : aligne 4 pièces (rubis contre doublons d'or) dans la coque du navire.
import { GAME_HOW } from '../core/models.js';
import { TurnGame, frame } from '../core/boardkit.js';
import { engine, moves, dropRow, W, H } from './puissance4_engine.js';
import { h } from '../core/util.js';
import { css } from '../core/winfx.js';

css('p4', `
.p4-board{position:relative;display:grid;grid-template-columns:repeat(7,1fr);grid-template-rows:repeat(6,1fr);width:var(--bs);aspect-ratio:7/6;background:radial-gradient(ellipse at 50% 30%,#2a1608,#0a0503);overflow:hidden;user-select:none;-webkit-user-select:none}
.p4-board::after{content:"";position:absolute;inset:0;z-index:3;pointer-events:none;background:var(--tx-m,#8a5428) center/cover;-webkit-mask-image:radial-gradient(circle closest-side at 50% 50%,#0000 0 83%,#000 85%);mask-image:radial-gradient(circle closest-side at 50% 50%,#0000 0 83%,#000 85%);-webkit-mask-size:calc(100% / 7) calc(100% / 6);mask-size:calc(100% / 7) calc(100% / 6);box-shadow:inset 0 0 0 1px #0006}
.p4-board::before{content:"";position:absolute;inset:0;z-index:4;pointer-events:none;background:radial-gradient(circle closest-side at 50% 50%,#0000 0 78%,#000b 83%,#0000 84.5%,#ffe0a066 85.5%,#0000 90%) 0 0/calc(100% / 7) calc(100% / 6)}
.p4-cell{position:relative;display:flex;align-items:center;justify-content:center;touch-action:manipulation;cursor:pointer}
.p4-coin{position:relative;z-index:1;width:80%;height:80%;border-radius:50%;box-shadow:inset 0 -3px 5px #0007,inset 0 3px 4px #fff8,0 1px 3px #000}
.p4-coin.c0{background:radial-gradient(circle at 36% 30%,#ffa0b0,#e0203f 52%,#7a0a1f);border:2px solid #ffc2cc}
.p4-coin.c1{background:radial-gradient(circle at 36% 30%,#fff6bc,#f0b81c 52%,#8f5d06);border:2px solid #fff0b0}
.p4-coin::before{content:"";position:absolute;inset:16%;border-radius:50%;box-shadow:inset 0 2px 3px #0006,0 1px 0 #fff6}
.p4-coin::after{content:"";position:absolute;inset:34%;border-radius:50%;background:radial-gradient(circle at 40% 35%,#ffffff55,#0002);box-shadow:inset 0 1px 2px #0005}
.p4-coin.win{animation:bkpulse .6s infinite;box-shadow:0 0 0 3px #27e0b3,0 0 14px 3px #27e0b3,inset 0 -3px 5px #0007,inset 0 3px 4px #fff8}
.p4-hint{display:none}
.i-p4_rouge .p4-coin.c0{background:url(img/plateaux/p4_rouge.webp) center/contain no-repeat;border:0;box-shadow:none;filter:drop-shadow(0 2px 2px #000c)}
.i-p4_jaune .p4-coin.c1{background:url(img/plateaux/p4_jaune.webp) center/contain no-repeat;border:0;box-shadow:none;filter:drop-shadow(0 2px 2px #000c)}
.i-p4_rouge .p4-coin.c0::before,.i-p4_rouge .p4-coin.c0::after,.i-p4_jaune .p4-coin.c1::before,.i-p4_jaune .p4-coin.c1::after{display:none}
.p4-coin.win{animation:bkpulse .6s infinite;filter:drop-shadow(0 0 6px #27e0b3) drop-shadow(0 0 3px #27e0b3)!important}
.p4-coin{width:86%;height:86%}
`);

class P4 extends TurnGame {
  constructor(ctx) {
    super(ctx, { title: 'Puissance 4', undo: true, tex: ['f', 'm'], sideNames: ['Rouge', 'Jaune'], engine, how: GAME_HOW.puissance4 });
  }
  buildBoard(stage) {
    this.hint = h('div', { class: 'p4-hint' }, ...Array.from({ length: W }, () => h('i')));
    this.boardEl = h('div', { class: 'p4-board', role: 'grid' });
    for (let k = 0; k < W * H; k++) this.boardEl.append(h('div', { class: 'p4-cell', 'data-c': k % W, 'data-k': k, onclick: () => this.tap(k % W) }));
    stage.append(frame(this.boardEl)); this.winLine = null;
  }
  turnText() { return 'À toi : touche une colonne'; }
  whyText(r) { return r.why === 'four' ? (r.w === this.mySide ? 'Quatre pièces alignées !' : 'Quatre pièces alignées par l\'autre.') : r.why === 'full' ? 'Le plateau est plein. Égalité.' : r.why === 'resign' ? 'Abandon.' : ''; }
  paintBoard() {
    const b = this.state.b, r = this.over ? this.E.result(this.state) : null, line = r && r.line || [];
    [...this.boardEl.children].forEach((c, k) => {
      const v = b[k]; const had = c.firstChild; const want = v >= 0 ? 'p4-coin c' + v + (line.includes(k) ? ' win' : '') : '';
      if (!want) { c.replaceChildren(); return; }
      if (!had) c.replaceChildren(h('div', { class: want })); else had.className = want;
    });
    this.boardEl.classList.toggle('myturn', this.myTurn());
  }
  onApplied(prev, m, byMe) {
    this.dropCell = this.state.last; this.s.sfx(byMe ? 'tick' : 'hit');
  }
  update(first) {
    super.update(first);
    if (this.dropCell != null) {
      const k = this.dropCell; this.dropCell = null; const coin = this.boardEl.children[k] && this.boardEl.children[k].firstChild;
      if (coin) { const sz = this.boardEl.clientWidth / 7, dist = ((k / W) | 0) + 1, bo = sz * Math.min(.34, .08 + dist * .035), T = 150 + dist * 85;
        try { coin.animate([{ transform: `translateY(${-dist * sz}px)`, easing: 'cubic-bezier(.5,0,.9,.6)' }, { transform: 'translateY(0)', offset: .62, easing: 'cubic-bezier(.2,.6,.4,1)' }, { transform: `translateY(${-bo}px)`, offset: .76, easing: 'cubic-bezier(.6,0,.9,.6)' }, { transform: 'translateY(0)', offset: .88, easing: 'ease-out' }, { transform: `translateY(${-bo * .3}px)`, offset: .94, easing: 'ease-in' }, { transform: 'none' }], { duration: T + 380 }); } catch {} }
    }
  }
  tap(c) {
    if (!this.myTurn()) return; if (dropRow(this.state, c) < 0) { this.s.sfx('warn'); return; }
    this.tryMove({ c });
  }
}
export default { id: 'puissance4', name: 'Puissance 4', short: 'Aligne 4 pièces avant l\'autre.', how: GAME_HOW.puissance4, create: ctx => new P4(ctx) };

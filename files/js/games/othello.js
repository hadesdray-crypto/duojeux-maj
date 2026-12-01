// Othello pirate : encadre les jetons de l'autre pour les retourner. Jetons d'ébène contre jetons d'ivoire.
import { GAME_HOW } from '../core/models.js';
import { TurnGame } from '../core/boardkit.js';
import { engine, moves, count } from './othello_engine.js';
import { h, toast } from '../core/util.js';
import { css } from '../core/winfx.js';

css('othello', `
.ot-wrap{--ow:min(calc(100vw - 6px),calc(100dvh - 290px),640px);--bs:calc(var(--ow) * .85734);position:relative;width:var(--ow);height:var(--ow);flex:0 0 auto;margin:0 auto;padding:calc(var(--ow) * .07133);box-sizing:border-box;background:url(img/dessus/othello8.webp) center/100% 100% no-repeat;filter:drop-shadow(0 10px 14px #000c)}
.ot-wrap .ot-board{background:none;box-shadow:none}.ot-wrap .ot-c{box-shadow:none}.ot-wrap .ot-c::after{display:none}
.ot-board{--cs:calc(var(--bs) / 8);--t:calc(var(--cs) * .08);display:grid;grid-template-columns:repeat(8,1fr);grid-template-rows:repeat(8,1fr);width:var(--bs);height:var(--bs);background:#214a2b var(--tx-o,var(--tx-g));user-select:none;-webkit-user-select:none;box-shadow:inset 0 0 26px #00150ccc,inset 0 0 0 1px #0008}
.ot-c{position:relative;display:flex;align-items:center;justify-content:center;box-shadow:inset 0 0 0 .5px #d8b25acc;touch-action:manipulation;cursor:pointer}
.ot-c::after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 30% 25%,#ffffff0d,#0000 60%);pointer-events:none}
.ot-c.last::before{content:"";position:absolute;inset:1px;background:radial-gradient(circle,#ffe45a55 0,#ffe45a1c 80%);box-shadow:inset 0 0 0 2px #ffe45acc}
.ot-d{position:relative;z-index:1;width:84%;height:84%;border-radius:50%;transform:translateY(-3%)}
.ot-d.k0{background:radial-gradient(circle at 34% 28%,#8a93b8 0,#3c4468 36%,#1a1f3a 72%,#0a0d1e);box-shadow:0 calc(var(--t) * .4) 0 #12162c,0 calc(var(--t) * .8) 0 #070916,0 var(--t) 0 #02030a,0 calc(var(--t) + 2px) 5px 1px #000c,inset 0 1px 1px #fff5,inset 0 -2px 4px #0008}
.ot-d.k1{background:radial-gradient(circle at 34% 28%,#ffffff 0,#f4ead0 40%,#d9c595 78%,#b9a36a);box-shadow:0 calc(var(--t) * .4) 0 #cdb982,0 calc(var(--t) * .8) 0 #a89259,0 var(--t) 0 #7b6735,0 calc(var(--t) + 2px) 5px 1px #000b,inset 0 1px 1px #fff,inset 0 -2px 4px #7b673566}
.ot-d::before{content:"";position:absolute;inset:14%;border-radius:50%;box-shadow:inset 0 1px 2px #0006,0 1px 0 #ffffff55}
.ot-d.k0::before{box-shadow:inset 0 1px 2px #000b,0 1px 0 #ffffff2a}
.i-dessus_othello .ot-d{width:90%;height:90%;box-shadow:none;filter:drop-shadow(0 calc(var(--t) * .6) calc(var(--t) * .6) #000d)}
.i-dessus_othello .ot-d.k0{background:url(img/dessus/perle_noire.webp) center/contain no-repeat}
.i-dessus_othello .ot-d.k1{background:url(img/dessus/perle_blanche.webp) center/contain no-repeat}
.i-dessus_othello .ot-d::before{display:none}
.i-dessus_othello .ot-c.last::before{inset:0;background:url(img/dessus/anneau.webp) center/96% 96% no-repeat;box-shadow:none;filter:drop-shadow(0 0 3px #ffe45a) drop-shadow(0 0 6px #ffe45a)}
.ot-hint{position:absolute;z-index:2;width:26%;height:26%;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff6b8,#ffd84a);box-shadow:0 0 0 2px #0005,0 0 10px #ffe45acc;animation:bkpulse 1.1s infinite}
@keyframes otdrop{0%{transform:translateY(-70%) scale(1.5);opacity:0}60%{transform:translateY(-3%) scale(.96);opacity:1}100%{transform:translateY(-3%) scale(1)}}
.ot-d.drop{animation:otdrop .32s ease-out both}
`);
{ let n = 0; const ok = () => { if (++n === 3) document.documentElement.classList.add('i-dessus_othello'); }; ['perle_noire', 'perle_blanche', 'anneau'].forEach(f => { const i = new Image(); i.onload = ok; i.src = 'img/dessus/' + f + '.webp'; }); }
const HOW = GAME_HOW.othello;
class Othello extends TurnGame {
  constructor(ctx) { super(ctx, { title: 'Othello', tex: ['f', 'o'], fp: 14, sideNames: ['Ébène', 'Ivoire'], engine, how: HOW }); }
  buildBoard(stage) {
   
    this.boardEl = h('div', { class: 'ot-board', role: 'grid' });
    for (let i = 0; i < 64; i++) this.boardEl.append(h('div', { class: 'ot-c', 'data-i': i, onclick: () => this.tap(i) }));
    stage.append(h('div', { class: 'ot-wrap' }, this.boardEl));
  }
  extraStat(side) { return this.state ? ' · ' + count(this.state.b)[side] : ''; }
  whyText(r) { return r.why === 'resign' ? 'Abandon.' : r.score ? `Score final : ${r.score[0]} contre ${r.score[1]}.` + (r.w === 'd' ? ' Égalité.' : '') : ''; }
  paintBoard() {
    const s = this.state, mv = this.myTurn() ? moves(s) : [], lm = this.lastMove, fl = this.flipAnim || [], drop = this.dropAnim; this.flipAnim = null; this.dropAnim = null;
    const pr = drop != null ? [(drop / 8) | 0, drop % 8] : null;
    [...this.boardEl.children].forEach((c, i) => {
      const v = s.b[i]; c.className = 'ot-c' + (lm && lm.i === i ? ' last' : ''); const k = fl.indexOf(i);
      if (k >= 0 && v >= 0) {
        const d = h('div', { class: 'ot-d k' + (1 - v) }); c.replaceChildren(d); const dist = pr ? Math.max(Math.abs(((i / 8) | 0) - pr[0]), Math.abs(i % 8 - pr[1])) : 1, delay = 120 + dist * 90;
        try { d.animate([{ transform: 'translateY(-3%) scaleX(1) scale(1)' }, { transform: 'translateY(-26%) scaleX(.04) scale(1.18)', offset: .5 }, { transform: 'translateY(-3%) scaleX(1) scale(1)' }], { duration: 440, delay, easing: 'ease-in-out', fill: 'backwards' }); } catch {}
        setTimeout(() => { d.className = 'ot-d k' + v; }, delay + 220);
      } else c.replaceChildren(...(v >= 0 ? [h('div', { class: 'ot-d k' + v + (drop === i ? ' drop' : '') })] : mv.some(m => m.i === i) ? [h('i', { class: 'ot-hint' })] : []));
    });
  }
  onApplied(prev, m, byMe) { this.flipAnim = this.state.flipped; this.dropAnim = m.pass ? null : m.i; this.s.sfx(m.pass ? 'warn' : 'tick'); }
  update(first) {
    super.update(first);
    if (!this.over && this.myTurn()) { const mv = moves(this.state); if (mv.length === 1 && mv[0].pass) { toast('Tu ne peux pas jouer : ton tour passe.'); setTimeout(() => this.alive && this.myTurn() && this.tryMove({ pass: 1 }), 1100); } }
    else if (!this.over && this.state && this.E.turn(this.state) !== this.mySide && !this.remi) { const mv = moves(this.state); if (mv.length === 1 && mv[0].pass) toast('L\'autre ne peut pas jouer : son tour passe.'); }
  }
  tap(i) { if (!this.myTurn() || !moves(this.state).some(m => m.i === i)) return; this.tryMove({ i }); }
}
export default { id: 'othello', name: 'Othello', short: 'Retourne les jetons de l\'autre et prends le plateau.', how: HOW, create: ctx => new Othello(ctx) };

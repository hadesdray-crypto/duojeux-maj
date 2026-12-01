// Simon à deux : retiens la suite de couleurs et sons, puis refais-la. Même suite pour les deux ; celui qui va le plus loin gagne.
import { Duo, rng } from '../core/kit.js';
import { h } from '../core/util.js';
import { winBadge, css } from '../core/winfx.js';
import { gemButton } from '../core/gems.js';
// Quatre pierres : rubis rond, émeraude triangle, saphir carré, topaze losange (la forme aide aussi les daltoniens).
const PADS = [{ g: 'rubis', f: 262 }, { g: 'emeraude', f: 330 }, { g: 'saphir', f: 392 }, { g: 'topaze', f: 523 }];
css('sm', '.sm-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:min(100%,370px,58vh);margin:4px auto;padding:0 6px;box-sizing:border-box}');
const MAX = 12;
class Simon extends Duo {
  constructor(ctx) {
    super(ctx); this.seq = []; this.n = 1; this.i = 0; this.input = false; this.mine = null; this.theirs = null;
    this.hud(h('span', {}, 'Tour : 0'), h('span', {}, ''));
    this.note = this.big('');
    this.grid = h('div', { class: 'sm-grid' });
    this.pads = PADS.map((p, k) => { const b = gemButton(p.g, { rest: .12 }); b.setAttribute('aria-label', 'Couleur ' + (k + 1)); b.onpointerdown = e => { e.preventDefault(); this.tap(k); }; this.grid.append(b); return b; });
    this.root.append(this.note, this.grid);
    this.onNet('sd', m => { this.theirs = m.n; this.fin(); });
    this.gate('Simon à deux', 'Regarde la suite de couleurs, puis refais-la.\nElle s\'allonge à chaque tour.\nCelui qui va le plus loin gagne.', seed => { const r = rng(seed); this.seq = Array.from({ length: MAX + 1 }, () => (r() * 4) | 0); setTimeout(() => this.play(), 600); });
  }
  flash(k, ms = 420) { const b = this.pads[k]; b.setPress(true); b.setLit(1, 70); this.s.beep(PADS[k].f, ms - 80, 'triangle', .2); setTimeout(() => b.setPress(false), Math.min(160, ms - 100)); setTimeout(() => b.setLit(b.rest, 140), ms - 60); }
  async play() {
    if (this.over || this.mine != null) return; this.input = false; this.hudEl.children[0].textContent = 'Tour : ' + this.n; this.note.textContent = 'Regarde…'; this.note.style.color = '#ffb020';
    for (let k = 0; k < this.n; k++) { await this.sleep(650); if (!this.alive) return; this.flash(this.seq[k]); }
    await this.sleep(450); this.i = 0; this.input = true; this.note.textContent = 'À toi !'; this.note.style.color = '#27e0b3';
  }
  tap(k) {
    if (!this.input || this.over) return; this.flash(k, 260);
    if (k !== this.seq[this.i]) {   // erreur : vibration, puis la bonne couleur s'allume pour qu'on comprenne ce qu'il fallait toucher
      this.input = false; this.s.vibrate(160); this.note.textContent = 'Raté ! Regarde la bonne couleur.'; this.note.style.color = '#ff5470'; const ok = this.seq[this.i]; setTimeout(() => { if (this.alive) this.flash(ok, 700); }, 320);
      this.sleep(1100).then(() => { if (this.alive) this.done(this.n - 1); }); return;
    }
    this.i++; if (this.i >= this.n) { this.input = false; if (this.n >= MAX) { this.done(MAX); return; } this.n++; this.sleep(800).then(() => this.play()); }
  }
  done(n) { this.mine = n; this.s.sfx(n >= MAX ? 'win' : 'lose'); this.net.send('sd', { n }); this.note.textContent = (n >= MAX ? 'Bravo ! Tu as réussi ' : 'Raté ! Tu as réussi ') + n + ' tour(s).'; this.note.style.color = '#ff5470'; this.message('Fini !', 'Tu as réussi ' + n + ' tour(s).\nJ\'attends ' + this.oppA.name + '…', []); this.msg.querySelector('p').style.whiteSpace = 'pre-line'; this.fin(); }
  finish(win, d) { super.finish(win, d); winBadge(this, win, null); }
  fin() { if (this.mine != null && this.theirs != null) { this.clearMessage(); this.compare(this.mine, this.theirs, v => v + ' tour(s)'); } }
}
export default { id: 'simon', name: 'Simon à deux', short: 'Retiens la suite de couleurs et de sons.', how: ['Regarde les couleurs qui s\'allument.', 'Refais la même suite.', 'Elle s\'allonge à chaque tour.', 'Celui qui va le plus loin gagne.'], create: ctx => new Simon(ctx) };

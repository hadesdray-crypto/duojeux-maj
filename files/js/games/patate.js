// Patate chaude : le téléphone est une patate brûlante. Une JAUGE de temps avant l'explosion, visible par les deux, descend sans arrêt ;
// elle REMONTE à chaque passe (+15 %). Celui qui tient la patate peut la faire BAISSER en secouant le téléphone ou en faisant des traits
// rapides sur l'écran (la passe devient plus dangereuse pour l'autre). Pour la passer il faut un vrai geste de LANCER : un mouvement arrondi
// du bas vers le haut avec le téléphone (capteurs), ou un grand glissement du doigt vers le haut, ou le bouton « Lancer ». La patate part en arc
// de ton écran et arrive en rebondissant chez l'autre. Quand la jauge est à zéro : BOUM, celui qui la tient perd.
import { GAME_HOW } from '../core/models.js';
import { Duo } from '../core/kit.js';
import { h, clamp } from '../core/util.js';
import { sprEl, sprSet, ready } from '../core/sprites.js';
import { css, winBadge } from '../core/winfx.js';
import { boom } from '../core/boom.js';
css('patfx', '@keyframes pshake{0%,100%{transform:translate(0,0)}10%{transform:translate(-14px,8px)}20%{transform:translate(12px,-10px)}30%{transform:translate(-12px,-8px)}40%{transform:translate(10px,10px)}50%{transform:translate(-8px,6px)}60%{transform:translate(8px,-6px)}80%{transform:translate(-4px,3px)}}'
  + '@keyframes pfly{0%{transform:translate(0,0) rotate(0) scale(1);opacity:1}40%{transform:translate(40px,-120px) rotate(160deg) scale(.85);opacity:1}100%{transform:translate(110px,-320px) rotate(420deg) scale(.4);opacity:0}}'
  + '@keyframes pland{0%{transform:translateY(-320px) rotate(-200deg) scale(.5);opacity:0}30%{transform:translateY(0) rotate(0) scale(1.05);opacity:1}45%{transform:translateY(-70px) rotate(20deg) scale(.95)}62%{transform:translateY(0) scale(1.08,.9)}75%{transform:translateY(-26px) rotate(-8deg)}88%{transform:translateY(0) scale(1.03,.96)}100%{transform:translateY(0) rotate(0) scale(1)}}'
  + '@keyframes pflash{0%{opacity:.95}100%{opacity:0}}.pflash{position:absolute;inset:0;background:radial-gradient(circle,#fff,#ffb020 45%,#ff5470 80%);z-index:4;pointer-events:none;animation:pflash .9s ease-out both}'
  + '.pmenu{display:flex;gap:8px;margin:4px 8px}.pmenu .btn{flex:1;min-height:44px}.phint{text-align:center;margin:0 8px;font-size:14px;min-height:2.6em}'
  + '@keyframes ptrem{0%,100%{transform:translate(0,0) rotate(0)}25%{transform:translate(-4px,2px) rotate(-3deg)}75%{transform:translate(4px,-2px) rotate(3deg)}}@keyframes pboom{0%{transform:scale(.3);opacity:0}40%{transform:scale(1.15);opacity:1}100%{transform:scale(1)}}'
  + '@keyframes pfloat{0%{transform:translateY(0);opacity:1}100%{transform:translateY(-46px);opacity:0}}.pfloat{position:absolute;left:50%;top:14%;transform:translateX(-50%);font-weight:900;font-size:26px;pointer-events:none;animation:pfloat .9s ease-out both;text-shadow:0 2px 4px #000c}'
  + '.ppot{display:flex;justify-content:center;transition:filter .3s,opacity .3s}.pwrap{position:relative;display:flex;justify-content:center;min-height:180px;align-items:center;border:3px solid #5b6384;border-radius:18px;margin:6px 8px;overflow:hidden;background:#0b123055}.pwrap.mine{border-color:#ff5470;box-shadow:0 0 18px #ff547088 inset}'
  + '.pgauge{margin:4px 10px 0;background:#000a;border:2px solid #34407a;border-radius:12px;height:30px;position:relative;overflow:hidden}.pgauge .pfill{height:100%;background:#2fbf71;transition:width .35s ease-out,background .35s}.pgauge .plab{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;text-shadow:0 1px 3px #000}'
  + '.pwho{display:flex;gap:6px;margin:4px 10px 0}.pwho>div{flex:1;text-align:center;font-weight:800;padding:5px 4px;border-radius:10px;border:2px solid #34407a;background:#0b1230aa;font-size:14px}.pwho>div.on{border-color:#ff5470;background:#ff547033;color:#fff}');

const GAIN = 15, SHAKE = 5, STROKE = 4;      // % de jauge : + à chaque passe ; − par secousse ; − par trait sur l'écran
const bomb = (c, size = 170) => `<svg viewBox="0 0 120 120" width="${size}" height="${size}"><circle cx="58" cy="70" r="40" fill="${c}" stroke="#000" stroke-opacity=".4" stroke-width="4"/><rect x="50" y="22" width="16" height="14" rx="3" fill="#7d8499"/><path d="M62 22 Q72 8 86 14" stroke="#cfa56a" stroke-width="4" fill="none"/><circle cx="88" cy="14" r="6" fill="#ffb020"/><ellipse cx="44" cy="56" rx="9" ry="6" fill="#fff" opacity=".35"/></svg>`;
class Patate extends Duo {
  constructor(ctx) {
    super(ctx); this.started = false; this.gauge = 100; this.rate = 100 / 26; this.lastPass = 0; this.beepT = 0; this.passes = 0; this.shakes = 0; this.lastStrike = 0; this.strikeN = 0;
    this.pl.style.display = 'none'; this.hud(h('span', {}, 'Patate chaude'), h('span', {}, 'Passes : 0'));
    // jauge de temps avant l'explosion + qui l'a
    this.fill = h('div', { class: 'pfill', style: 'width:100%' }); this.glab = h('div', { class: 'plab' }, ''); this.gaugeEl = h('div', { class: 'pgauge', role: 'progressbar', 'aria-label': 'Temps avant l\'explosion' }, this.fill, this.glab);
    this.whoMe = h('div', {}, 'Chez toi'); this.whoOpp = h('div', {}, 'Chez ' + this.oppA.name); this.who = h('div', { class: 'pwho' }, this.whoMe, this.whoOpp);
    this.pic = h('div', { class: 'pwrap', style: 'touch-action:none' }); this.pot = sprEl('n_pot0', 150); this.potBox = h('div', { class: 'ppot' }, this.pot); this.pic.append(this.potBox); this.note = this.big('');
    this.hint = h('p', { class: 'mut phint' }, '');
    this.throwBtn = h('button', { class: 'btn big', style: 'min-height:72px;touch-action:manipulation', onpointerdown: e => { e.preventDefault(); this.pass(); } }, 'Lancer la patate');
    this.lowBtn = h('button', { class: 'btn sec', style: 'min-height:72px;touch-action:manipulation', onpointerdown: e => { e.preventDefault(); this.lower(SHAKE, 'secousse'); } }, 'Faire baisser le temps');
    this.root.append(this.gaugeEl, this.who, this.pic, this.note, this.hint, h('div', { class: 'controls' }, this.throwBtn, this.lowBtn));
    this.pauseExtra = () => [{ label: 'Recommencer', icon: 'ic_maj', cls: 'sec', onclick: () => { this.closePause(); this.restart(); } }];
    this.wireTouch(); this.wireMotion();
    this.onNet('pass', () => { if (this.over || this.exploding) return; this.holder = this.role; this.countPass(); this.land(); });
    this.onNet('g', m => { if (!this.isHost) { this.gauge = m.v; this.rate = m.r; } });
    this.onNet('low', m => { if (this.isHost && this.started && this.holder === this.other()) this.applyLow(m.n || SHAKE); });
    this.onNet('boom', m => this.boom(m.loser));
    this.gate('Patate chaude', 'But : ne pas avoir la patate quand elle explose !\n1. La jauge du haut = temps avant le BOUM. Elle descend sans arrêt et remonte de +' + GAIN + ' % à chaque passe.\n2. Pour la passer : un vrai geste de LANCER avec le téléphone (arrondi, du bas vers le haut), ou glisse le doigt vers le haut sur la patate, ou le bouton « Lancer la patate ».\n3. Avant de lancer, tu peux FAIRE BAISSER le temps : secoue le téléphone ou fais des petits traits rapides sur la patate. Plus dangereux pour l\'autre !\n4. Jauge à zéro : BOUM, celui qui la tient perd.', seed => this.start(seed));
    this.loop(dt => this.update(dt)); this.show();
  }
  restart() { if (this.remi) this.ctx.restart(); else this.askReplay(); }
  other() { return this.role === 'host' ? 'guest' : 'host'; }
  mine() { return this.started && this.holder === this.role; }
  start(seed) { this.started = true; this.holder = seed % 2 === 0 ? 'host' : 'guest'; this.gauge = 100; this.rate = 100 / 26; this.passes = 0; this.shakes = 0; this.say('Attention, ça va exploser !'); this.show(); }
  /* ---- Gestes du doigt : grand glissement vers le haut = lancer ; petits traits rapides = faire baisser ---- */
  wireTouch() {
    let p0 = null, t0 = 0, pts = [];
    this.pic.addEventListener('pointerdown', e => { p0 = [e.clientX, e.clientY]; t0 = performance.now(); pts = [p0]; });
    this.pic.addEventListener('pointermove', e => { if (p0) pts.push([e.clientX, e.clientY]); });
    const end = e => {
      if (!p0) return; const dx = e.clientX - p0[0], dy = e.clientY - p0[1], len = Math.hypot(dx, dy), dur = performance.now() - t0; p0 = null;
      if (len < 24) return;
      // lancer : glissement vers le haut assez long (≥ 110 px), droit ou arrondi
      if (-dy >= 110 && -dy > Math.abs(dx) * .8) { this.pass(true); return; }
      // trait : glissement court et rapide (≤ 110 px vertical, < 350 ms)
      if (dur < 350) this.lower(STROKE, 'trait');
    };
    this.pic.addEventListener('pointerup', end); this.pic.addEventListener('pointercancel', () => { p0 = null; });
  }
  /* ---- Gestes du téléphone : un seul coup net vers le haut (et pas une suite de secousses) = lancer ; secousses = faire baisser ---- */
  wireMotion() {
    this.onSense('strike', e => {
      const now = performance.now(); if (!this.mine()) return;
      if (now - this.lastStrike < 600) this.strikeN++; else this.strikeN = 1;          // coups rapprochés = on secoue
      this.lastStrike = now;
      if (this.strikeN >= 2) { this.lower(SHAKE, 'secousse'); clearTimeout(this.strikeT); return; }
      const up = e.dir && (e.dir.y > .35 || e.dir.z > .55), force = e.force || 0;
      clearTimeout(this.strikeT);
      this.strikeT = setTimeout(() => { if (this.strikeN === 1 && up && force >= .35) this.pass(true); }, 240);   // isolé et vers le haut = lancer
    });
    this.onSense('circle', () => { if (this.mine()) this.pass(true); });
    this.onSense('shake', () => { if (performance.now() - this.lastStrike > 1000) this.lower(SHAKE, 'secousse'); });   // clavier/téléphones sans détail de coup
    this.sub(() => clearTimeout(this.strikeT));
  }
  /* ---- Jauge ---- */
  countPass() { this.passes++; this.hudEl.children[1].textContent = 'Passes : ' + this.passes; if (this.isHost && this.started) { this.gauge = Math.min(100, this.gauge + GAIN); this.rate *= 1.05; this.sendGauge(); } this.float('+' + GAIN + ' %', '#2fbf71'); }
  lower(n, why) {
    if (!this.mine() || this.over || this.exploding) return; const now = performance.now(); if (now - (this.lastLow || 0) < 140) return; this.lastLow = now;
    this.shakes++; if (this.isHost) this.applyLow(n); else this.net.send('low', { n });
    this.float('−' + n + ' %', '#ffb020'); this.s.sfx('tick'); this.s.vibrate(25);
    if (this.pot) { this.pot.style.animation = 'none'; void this.pot.offsetWidth; this.pot.style.animation = 'ptrem .12s linear 2'; }
  }
  applyLow(n) { this.gauge = Math.max(0, this.gauge - n); this.sendGauge(); this.paintGauge(); }
  sendGauge() { this.net.send('g', { v: +this.gauge.toFixed(1), r: +this.rate.toFixed(3) }); }
  secs() { return this.gauge / this.rate; }
  paintGauge() {
    const gph = clamp(this.gauge, 0, 100); this.fill.style.width = gph + '%'; this.fill.style.background = gph > 50 ? '#2fbf71' : gph > 25 ? '#ffb020' : '#ff5470';
    this.glab.textContent = this.exploding || this.over ? 'BOUM ! (0 %)' : !this.started ? 'Temps avant l\'explosion' : 'Explosion dans ' + Math.ceil(this.secs()) + ' s (' + Math.round(gph) + ' %)';
    this.gaugeEl.setAttribute('aria-valuenow', Math.round(gph));
  }
  float(txt, col) { const f = h('div', { class: 'pfloat', style: 'color:' + col }, txt); this.pic.append(f); setTimeout(() => f.remove(), 950); }
  /* ---- Passe : part en arc de mon écran, arrive en rebondissant chez l'autre ---- */
  pass(gesture) {
    if (!this.mine() || this.over || this.exploding) return; const n = performance.now(); if (n - this.lastPass < 800) return; this.lastPass = n;
    this.holder = this.other(); this.countPass(); this.net.send('pass'); this.s.whoosh(420, 300, 1800, .2); this.s.vibrate(40);
    if (this.potBox) { this.potBox.style.animation = 'pfly .5s ease-in both'; setTimeout(() => { if (this.potBox) this.potBox.style.animation = 'none'; this.show(); }, 520); }
    this.show(); this.hint.textContent = 'Lancée ! Elle vole vers ' + this.oppA.name + '…';
  }
  land() {
    this.lastPass = performance.now(); this.show();
    if (this.potBox) { this.potBox.style.animation = 'pland .9s cubic-bezier(.3,.9,.4,1) both'; setTimeout(() => { if (this.potBox) this.potBox.style.animation = 'none'; }, 950); }
    boom.thud(this.s); setTimeout(() => this.alive && boom.thud(this.s), 400); setTimeout(() => this.alive && boom.splash(this.s), 680);
    try { navigator.vibrate ? navigator.vibrate([120, 80, 70, 60, 40]) : this.s.vibrate(150); } catch { this.s.vibrate(150); }
    this.s.sfx('atk');
  }
  show() {
    const mine = this.mine(), g = clamp(this.gauge, 0, 100), hh = 1 - g / 100;
    if (ready() && this.potBox) {
      const k = hh < .25 ? 'n_pot0' : hh < .5 ? 'n_pot1' : hh < .75 ? 'n_pot2' : 'n_pot3'; sprSet(this.pot, k, 150);
      this.potBox.style.filter = mine ? 'drop-shadow(0 0 18px #ff5470)' : 'grayscale(.7) brightness(.7)'; this.potBox.style.opacity = mine ? 1 : .75;
      if (!this.pot.style.animation.startsWith('ptrem .12')) this.pot.style.animation = mine && this.started ? 'ptrem ' + (.5 - hh * .35).toFixed(2) + 's linear infinite' : 'none';
    } else if (this.potBox) { this.potBox.innerHTML = bomb(mine ? '#ff5470' : '#5b6384', 170); }
    this.pic.classList.toggle('mine', mine); this.whoMe.classList.toggle('on', mine); this.whoOpp.classList.toggle('on', this.started && !mine);
    this.whoOpp.textContent = 'Chez ' + this.oppA.name;
    this.note.textContent = !this.started ? '' : mine ? 'ELLE EST CHEZ TOI !' : 'Elle est chez ' + this.oppA.name + '.'; this.note.style.color = mine ? '#ff5470' : '#9aa6cf';
    this.hint.textContent = !this.started ? '' : mine ? 'Secoue ou fais des traits pour faire baisser le temps, puis LANCE : geste arrondi du bas vers le haut (ou glisse le doigt vers le haut).' : 'Attends : tu ne peux pas la lancer. Prépare-toi à la recevoir !';
    this.throwBtn.disabled = !mine; this.lowBtn.disabled = !mine; this.throwBtn.style.opacity = this.lowBtn.style.opacity = mine ? 1 : .5;
    this.paintGauge();
  }
  boom(loser) {
    if (this.over || this.exploding) return; this.exploding = true; this.started = false; const lose = loser === this.role; this.gauge = 0; this.paintGauge();
    if (ready()) this.pic.replaceChildren(sprEl('n_boom1', 230, 'animation:pboom .5s ease-out both')); else this.pic.innerHTML = '<svg viewBox="0 0 120 120" width="200" height="200"><circle cx="60" cy="60" r="50" fill="#ffb020"/><circle cx="60" cy="60" r="30" fill="#ff5470"/></svg>';
    this.flash = h('div', { class: 'pflash' }); this.root.append(this.flash); boom.big(this.s);
    this.note.textContent = 'BOUM !'; this.note.style.color = '#ffb020'; this.hint.textContent = '';
    try { if (lose) { this.s.vibrate(700); navigator.vibrate && navigator.vibrate([150, 60, 300, 60, 400]); } else this.s.vibrate(150); } catch {}
    if (lose) { const t = this.ctx.root || this.root; t.style.animation = 'pshake .9s ease-in-out 1'; setTimeout(() => { t.style.animation = ''; }, 1000); }
    setTimeout(() => { if (!this.alive) return; if (this.flash) this.flash.remove(); this.finish(!lose, lose ? 'BOUM ! La patate a explosé chez toi.' : 'BOUM ! Elle a explosé chez ' + this.oppA.name + '.'); winBadge(this, !lose, lose ? 'n_bomb1' : null); }, 1600);
  }
  update(dt) {
    if (!this.started || this.over || this.exploding) return;
    if (this.isHost) {
      this.gauge -= this.rate * dt; this.hs = (this.hs || 0) + dt; if (this.hs > .25) { this.hs = 0; this.sendGauge(); }
      if (this.gauge <= 0) { this.gauge = 0; this.net.send('boom', { loser: this.holder }); this.boom(this.holder); return; }
    }
    if ((this.shT = (this.shT || 0) + dt) > .25) { this.shT = 0; this.show(); }
    const heat = 1 - clamp(this.gauge, 0, 100) / 100;
    this.beepT -= dt; if (this.beepT <= 0) { this.beepT = 1 - heat * .8; if (this.mine()) this.s.beep(500 + heat * 700, 60, 'square', .12); }
  }
}
export default { id: 'patate', name: 'Patate chaude', short: 'Jauge avant le BOUM : elle remonte à chaque passe ; secoue pour la faire baisser, puis lance la patate d\'un vrai geste !', how: GAME_HOW.patate, create: ctx => new Patate(ctx) };

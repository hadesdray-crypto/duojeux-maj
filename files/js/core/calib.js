// Briques communes aux jeux de précision : écran de calibration (« Pose ton téléphone… Prêt »), départ commun 3-2-1 quand
// les DEUX joueurs sont prêts, et petit menu de jeu (reprendre / recommencer / options / quitter).
// Utilisation : tiltSetup(jeu) au début (retrouve la position enregistrée pour ce jeu et branche la manette choisie), calibPhase(jeu, {title, text, go}) quand le jeu a reçu le départ,
// levelDialog(jeu) pour régler l'horizontale depuis un autre jeu à capteurs, gameMenu(jeu) pour le menu.
import { h, store, clamp } from './util.js';
import { css } from './winfx.js';
import { levelBubble, precisionPicker } from './sensorui.js';
import { attachManette, manettePicker } from './manette.js';
import { winOverlay, rulesBlock } from './win.js';

css('calibfx', '@keyframes cdpop{0%{transform:scale(2.2);opacity:0}30%{transform:scale(1);opacity:1}100%{transform:scale(.9);opacity:.2}}.cdown{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:7;font-size:150px;font-weight:900;color:#27e0b3;text-shadow:0 4px 18px #000c,0 0 4px #000}.cdown span{animation:cdpop .95s ease-out}.lvlblock{display:flex;flex-direction:column;align-items:center;gap:8px;width:100%;max-width:360px}.lvlblock .row{gap:8px}.lvlblock .row .btn{min-width:0;padding-left:8px;padding-right:8px}.rulelist{display:flex;flex-direction:column;gap:6px;text-align:left;max-width:340px;margin:0 auto}.rulelist .stepline{margin:2px 0}');

/** Garde la calibration de l'utilisateur : on remet ce qu'il avait en quittant le jeu (la nôtre ne doit pas gêner les autres jeux). */
export function keepCal(g) {
  const s = g.s, prev = { zs: s.zeroSide, zf: s.zeroFwd };
  const d = g.destroy.bind(g);
  g.destroy = () => { try { s.zeroSide = prev.zs; s.zeroFwd = prev.zf; s._fs = {}; s._ff = {}; } catch {} d(); };
}

/** Remplace le paragraphe d'un message par une liste numérotée (écran de règles). */
export function rulesList(g, lines) {
  if (!g.msg) return; const p = g.msg.querySelector('p'); if (!p) return;
  const box = rulesBlock(lines);
  p.after(box);
}

/** Décompte 3-2-1 affiché au centre du jeu, puis cb(). */
export function countdown(g, cb) {
  let n = 3; const el = h('div', { class: 'cdown' }); g.root.append(el);
  const tick = () => {
    if (!g.alive) { el.remove(); return; }
    if (n > 0) { el.replaceChildren(h('span', {}, String(n))); g.s.sfx('tick'); n--; const id = setTimeout(tick, 1000); g.sub(() => clearTimeout(id)); }
    else { el.replaceChildren(h('span', { style: 'font-size:68px' }, 'Partez !')); g.s.sfx('ok'); cb(); const id = setTimeout(() => el.remove(), 700); g.sub(() => clearTimeout(id)); }
  };
  tick();
}

/** Bloc « Manette + Position + Précision » partagé : le choix de la manette (boutons) ; en mode « pencher le téléphone » seulement, la grande bulle, le cercle cible,
 *  le bouton « C'est ma position » (prend le zéro à N'IMPORTE QUEL angle : à plat, penché ou droit, l'enregistre pour ce jeu, bulle au centre + vibration courte),
 *  « Remettre à zéro », et le réglage Précision avec aperçu en direct sur la bulle. */
export function levelBlock(g, o = {}) {
  const s = g.s, id = g.ctx && g.ctx.gameId, bub = levelBubble(s, o.size || 200), live = h('p', { class: 'mut', style: 'min-height:2.6em;margin:0' });
  let taken = s.hasCal(id) && s.calAt > 0;
  const isTilt = () => !g.mnt || g.mnt.mode === 'tilt';
  const status = () => {
    if (o.status && o.status(taken)) return;
    if (!s.sensorSeen) live.textContent = 'Ce téléphone n\'a pas de capteur d\'inclinaison : choisis une autre manette ci-dessus.';
    else if (taken) live.textContent = bub.ok ? 'Position prise : la bulle est au centre dans ta position de jeu.' : 'Position prise. Si la bulle n\'est pas au centre quand tu joues, reprends-la.';
    else live.textContent = 'Tiens le téléphone comme tu veux jouer : à plat, penché ou droit. Puis appuie sur « C\'est ma position ».';
  };
  const take = () => { s.calibrate(); s.saveCal(id); g.hzCal = true; taken = true; bub.flash(); s.vibrate(40); s.sfx('ok'); status(); o.onTake && o.onTake(); };
  const reset = () => { s.clearCal(id); g.hzCal = false; taken = false; status(); o.onReset && o.onReset(); };
  const bTake = h('button', { class: 'btn', onclick: take }, 'C\'est ma position');
  const bReset = h('button', { class: 'btn sec', onclick: reset }, 'Remettre à zéro');
  const prec = precisionPicker(s, () => { o.onPrec && o.onPrec(); });
  const cal = h('div', { class: 'lvlblock' }, bub.el, live, h('div', { class: 'row', style: 'width:100%;max-width:360px' }, bTake, bReset), prec.el);
  const pick = g.mnt ? manettePicker(g, s, () => { show(); o.onMode && o.onMode(); }) : null;
  const el = h('div', { class: 'lvlblock' }, pick ? pick.el : null, cal);
  const show = () => { const t = isTilt(); cal.style.display = t ? '' : 'none'; if (pick) pick.refresh(); };
  const iv = setInterval(() => { if (!g.alive || !el.isConnected) return; show(); if (isTilt()) { bub.draw(); status(); } }, 50); g.sub(() => clearInterval(iv));
  status(); bub.draw(); show();
  return { el, get taken() { return taken; }, get tiltMode() { return isTilt(); }, take, reset, status, bub, prec, pick, stop: () => clearInterval(iv) };
}

/** Prépare un jeu à capteurs : on retrouve la position enregistrée pour ce jeu (ou celle des Réglages) et on remettra l'ancienne en quittant.
 *  Branche aussi la manette choisie (levier, flèches, manette Bluetooth…) ; o = { manette: false } pour ne pas la brancher, ou { manette: { modes, active } }. */
export function tiltSetup(g, o = {}) {
  keepCal(g);
  try { if (g.s.loadCal(g.ctx && g.ctx.gameId)) g.hzCal = true; } catch {}
  if (o.manette !== false) { try { attachManette(g, o.manette || {}); } catch (e) { console.error(e); } }
}

/** Fenêtre « Régler l'horizontale » (par-dessus le jeu, défilante) : même bloc que la calibration, bouton « C'est bon » pour revenir. */
export function levelDialog(g, onDone) {
  const close = () => { if (g.lvlEl) { g.lvlEl.remove(); g.lvlEl = null; } blk.stop(); onDone && onDone(); };
  const blk = levelBlock(g, { size: 200 });
  g.lvlEl = winOverlay(g.mnt ? 'Manette et position' : 'Position et précision', null, [{ label: 'C\'est bon', onclick: close }]);
  g.lvlEl.style.zIndex = 9; g.lvlEl.winBody.append(blk.el);
  g.root.append(g.lvlEl);
  return g.lvlEl;
}

/** Calibration puis départ commun : chacun règle son horizontale et appuie sur « Prêt » ; quand les DEUX sont prêts, 3-2-1 puis go(). */
export function calibPhase(g, o) {
  const s = g.s; let mine = false, theirs = false, begun = false, timers = [];
  const later = (f, ms) => { const id = setTimeout(f, ms); timers.push(id); return id; };
  g.sub(() => timers.forEach(clearTimeout));
  g.phase = 'calib';
  try { if (s.loadCal(g.ctx && g.ctx.gameId)) g.hzCal = true; } catch {}
  const wait = h('p', { class: 'mut', style: 'min-height:1.4em;margin:0;font-weight:700' });
  const blk = levelBlock(g, { size: 200, status: taken => {
    if (!mine) return false;
    wait.textContent = theirs ? 'Les deux sont prêts !' : 'Prêt. J\'attends ' + g.oppA.name + '…'; return false;
  }, onTake: () => show(), onReset: () => show(), onMode: () => show() });
  const needCal = () => s.sensorSeen && blk.tiltMode && !blk.taken;
  const show = () => {
    if (begun) return;
    const btns = mine ? [{ label: 'Changer mon réglage', cls: 'sec', onclick: unready }] : [{ label: needCal() ? 'Prêt sans régler' : 'Prêt', cls: needCal() ? 'sec' : '', onclick: press }];
    g.message(o.title, o.text, btns); const p = g.msg.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line';
    const first = g.msg.querySelector('button'); g.msg.insertBefore(blk.el, first); g.msg.insertBefore(wait, first);
    if (mine) { blk.el.querySelectorAll('button,input').forEach(b => { b.disabled = true; }); wait.textContent = theirs ? 'Les deux sont prêts !' : 'Prêt. J\'attends ' + g.oppA.name + '…'; }
    else wait.textContent = needCal() ? 'Prends ta position, puis appuie sur Prêt.' : '';
  };
  const ready = () => { mine = true; g.net.send('rdy'); show(); check(); };
  const press = () => { if (mine) return; ready(); };
  const unready = () => { mine = false; g.net.send('unrdy'); show(); };
  const check = () => {
    if (!(mine && theirs) || begun) return;
    if (g.isHost) { g.net.send('cd'); launch(); }
    else later(() => { if (!begun) launch(); }, 4000); // secours si le « 3-2-1 » de l'hôte se perd
  };
  const launch = () => {
    if (begun) return; begun = true; g.phase = 'count'; g.clearMessage(); blk.stop();
    countdown(g, () => { g.phase = 'play'; o.go(); });
  };
  g.onNet('rdy', () => { theirs = true; if (mine) wait.textContent = 'Les deux sont prêts !'; check(); });
  g.onNet('unrdy', () => { theirs = false; if (mine) wait.textContent = 'Prêt. J\'attends ' + g.oppA.name + '…'; });
  g.onNet('cd', () => { if (mine && !begun) launch(); });
  show();
}

/** Menu de jeu : il vit dans l'écran Pause commun (bouton Pause de la barre) — Reprendre, Recommencer (avec l'accord de l'autre), Manette et position, Règles, Quitter.
 *  Un seul menu par fonction : plus de bouton « Menu » en plus de la pause. */
export function gameMenu(g) {
  const close = () => { if (g.menuEl) { g.menuEl.remove(); g.menuEl = null; } };
  const overlay = (title, text, buttons) => { close(); g.menuEl = winOverlay(title, text, buttons); g.menuEl.style.zIndex = 9; g.root.append(g.menuEl); return g.menuEl; };
  g.pauseExtra = () => [
    { label: 'Recommencer', icon: 'ic_maj', cls: 'sec', onclick: () => { g.closePause(); g.askReplay(); } },
    { label: g.mnt ? 'Manette et position' : 'Position et précision', icon: 'ic_manette', cls: 'sec', pad: true, onclick: () => levelDialog(g) },
  ];
  // Recommencer en cours de partie : attente de l'accord de l'autre joueur (avec bouton Annuler) ; l'autre voit la demande.
  g.askReplay = () => {
    g.replayMine = true; g.net.send('replay');
    overlay('On recommence ?', 'J\'attends ' + g.oppA.name + '…', [{ label: 'Annuler', cls: 'sec', onclick: () => { g.replayMine = false; close(); } }]);
    g.checkReplay();
  };
  g.onNet('replay', () => {
    if (g.over || g.replayMine || g.menuEl) return;
    overlay(g.oppA.name + ' veut recommencer', null, [{ label: 'D\'accord', onclick: () => { close(); g.askReplay(); } }, { label: 'Non, on continue', cls: 'sec', onclick: () => { g.replayTheirs = false; close(); } }]);
  });
}

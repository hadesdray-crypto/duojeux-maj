// Composants COMMUNS de tous les écrans (accueil, menus, règles, réglages, pause, fin, fenêtres) : un seul modèle par élément.
// Fenêtre = panneau cuir (titre, corps qui défile, boutons toujours visibles). Choix = onglets (seg). Réglage = ligne (optRow).
// Les images sont dans img/menus/ ; le style est dans css/style.css (classes .win, .win-body, .win-foot, .tab, .seg, .opt, .parch).
import { h } from './util.js';
import { ico } from './ui.js';

/** Bouton d'une fenêtre : {label, cls, icon, onclick} ; l'icône bijou (facultative) vient de img/menus ou de l'atlas. */
export function winBtn(b, onclick) {
  const lab = h('span', {}, b.label);
  return h('button', { class: 'btn ' + (b.cls || ''), ...(b.attrs || {}), onclick: onclick || b.onclick }, b.icon ? h('span', { class: 'bi' }, ico(b.icon, 38), lab) : lab);
}

const isBtn = x => x && x.nodeType === 1 && x.tagName === 'BUTTON';

/** Fenêtre commune. Renvoie { box, body, foot }. */
export function makeWin(title, text, buttons = [], o = {}) {
  const body = h('div', { class: 'win-body' }, text ? h('p', { class: text.length > 110 ? 'long' : '' }, text) : null);
  const foot = h('div', { class: 'win-foot' }, ...buttons.map(b => winBtn(b)));
  const fit = () => foot.classList.toggle('duo', foot.children.length === 2 && foot.textContent.length < 18);
  fit();
  const box = h('div', { class: 'win ' + (o.cls || ''), role: 'dialog' }, title ? h('h2', { class: 'win-title' }, title) : null, body, foot);
  return { box, body, foot, fit };
}

/** Écran de message plein jeu (début, pause, fin…) : voile sombre + fenêtre commune. L'élément renvoyé accepte append / insertBefore / prepend
 *  comme avant : les boutons vont dans le pied (toujours visible), le reste dans le corps qui défile. */
export function winOverlay(title, text, buttons = [], o = {}) {
  const w = makeWin(title, text, buttons, o);
  const ov = h('div', { class: 'bigmsg' + (o.over ? ' ' + o.over : '') }, w.box);
  Object.assign(ov, { win: w.box, winBody: w.body, winFoot: w.foot });
  const put = (x, before) => {
    const tgt = isBtn(x) ? w.foot : w.body;
    if (before && before.parentNode === tgt) tgt.insertBefore(x, before); else tgt.append(x);
    w.fit();
  };
  ov.append = (...n) => n.forEach(x => x && put(x.nodeType ? x : document.createTextNode(String(x))));
  ov.insertBefore = (x, ref) => { put(x, ref); return x; };
  ov.prepend = (...n) => n.reverse().forEach(x => w.box.prepend(x));
  return ov;
}

/** Choix par onglets : choices = [[valeur, texte], …] ; renvoie { el, set(v), get() }. Le même modèle partout (réglages, catégories, difficulté…). */
export function seg(choices, value, onPick, o = {}) {
  let cur = value;
  const el = h('div', { class: 'seg' + (o.cls ? ' ' + o.cls : ''), role: 'tablist' });
  const paint = () => [...el.children].forEach((b, i) => { const on = choices[i][0] === cur; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
  choices.forEach(([v, t]) => el.append(h('button', { class: 'tab' + (o.btnCls ? ' ' + o.btnCls : ''), role: 'tab', 'data-v': String(v), ...(o.attrs ? o.attrs(v) : {}), disabled: o.disabled, onclick: () => { if (o.disabled) return; cur = v; paint(); onPick && onPick(v); } }, t)));
  paint();
  return { el, get: () => cur, set(v) { cur = v; paint(); } };
}

/** Ligne de réglage : libellé + choix (seg, interrupteur, curseur…). */
export const optRow = (label, ...ctl) => h('div', { class: 'opt' }, label ? h('div', { class: 'lab' }, label) : null, ...ctl);

/** Règles en liste numérotée sur parchemin (texte sombre lisible). */
export const rulesBlock = lines => h('div', { class: 'parch rulelist' }, ...lines.map((t, i) => h('div', { class: 'stepline' }, h('span', { class: 'num' }, String(i + 1)), h('span', {}, t))));

/** Portrait dans un médaillon (cadre bijou) ; node = l'avatar. */
export const medal = (node, label) => h('div', { class: 'medal' }, h('div', { class: 'medal-in' }, node), label ? h('div', { class: 'medal-lab' }, label) : null);

// Outils communs : création d'éléments, stockage sûr, fenêtres, messages.
export const $ = (s, r = document) => r.querySelector(s);

/** Crée un élément : h('div', {class:'card', onclick:fn}, 'texte', autreElement) */
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}

export const store = {
  get(k, d = null) { try { const v = localStorage.getItem('duo.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('duo.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem('duo.' + k); } catch {} },
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Message court qui ne recouvre JAMAIS un bouton ni un texte : il prend la place du titre de la barre du haut
 *  pendant quelques secondes (puis le titre revient) ; sans barre, il s'insère en haut de l'écran et pousse le contenu. */
export function toast(msg, ms = 2200, icon = null) {
  const bars = [...document.querySelectorAll('.bar h1')].filter(e => e.offsetParent !== null);
  const t1 = bars[bars.length - 1];
  if (t1) {
    if (t1._toastT) clearTimeout(t1._toastT); else t1._title = [...t1.childNodes];
    if (icon) t1.replaceChildren(icon, msg); else t1.replaceChildren(msg); t1.classList.add('toasting'); ms = Math.max(ms, 1500 + msg.length * 45);
    t1._toastT = setTimeout(() => { t1.replaceChildren(...t1._title); t1.classList.remove('toasting'); t1._toastT = null; }, ms);
    return;
  }
  const t = h('div', { class: 'toast' }, icon, msg), app = document.getElementById('app');
  if (app) app.prepend(t); else document.body.prepend(t);
  setTimeout(() => t.remove(), ms);
}

/** Chargement en cours : seulement un petit rond qui tourne, à la place du bouton « ? » (coin en haut à droite),
 *  jamais sur un bouton ni sur un texte. busy(true) / busy(false) — les appels s'empilent. */
let busyN = 0, busyEl = null;
export function busy(on) {
  busyN = Math.max(0, busyN + (on ? 1 : -1));
  if (busyN && !busyEl) { busyEl = h('div', { class: 'busyring', role: 'status', 'aria-label': 'Chargement' }); document.body.append(busyEl); document.body.classList.add('isbusy'); }
  if (!busyN && busyEl) { busyEl.remove(); busyEl = null; document.body.classList.remove('isbusy'); }
}

/** Fenêtre qui défile et garde toujours ses boutons visibles. buttons: [{label, cls, onclick}] */
export const modalStack = [];
export function modal(title, bodyNodes, buttons = [{ label: 'OK' }]) {
  const close = () => { ov.remove(); const i = modalStack.indexOf(api); if (i >= 0) modalStack.splice(i, 1); };
  const api = { close };
  const foot = h('div', { class: 'win-foot' + (buttons.length === 2 && buttons.map(b => b.label).join('').length < 18 ? ' duo' : '') }, ...buttons.map(b => h('button', {
    class: 'btn ' + (b.cls || ''), onclick: async () => { const r = b.onclick ? await b.onclick() : null; if (r !== false) close(); },
  }, b.label)));
  // Même fenêtre que les écrans de jeu (core/win.js) : titre, corps qui défile, boutons toujours visibles.
  const ov = h('div', { class: 'modal' }, h('div', { class: 'box win', role: 'dialog' }, h('h2', { class: 'win-title' }, title), h('div', { class: 'win-body body' }, ...[].concat(bodyNodes)), foot));
  document.body.append(ov); api.el = ov; modalStack.push(api);
  return api;
}

/** Code à 4 chiffres pour appairer les deux téléphones. */
export const newCode = () => String(Math.floor(1000 + Math.random() * 9000));

/** Plugin natif Android « Duo » (null dans un navigateur). */
export function duo() {
  const C = window.Capacitor; if (!C) return null;
  if (C.Plugins && C.Plugins.Duo) return C.Plugins.Duo;
  try { if (C.isNativePlatform && C.isNativePlatform() && C.registerPlugin) { C.Plugins = C.Plugins || {}; return (C.Plugins.Duo = C.registerPlugin('Duo')); } } catch {}
  return null;
}

/** Plugin natif Capacitor par son nom (null dans un navigateur). */
export function nativePlugin(name) {
  const C = window.Capacitor; if (!C) return null;
  if (C.Plugins && C.Plugins[name]) return C.Plugins[name];
  try { if (C.isNativePlatform && C.isNativePlatform() && C.registerPlugin) { C.Plugins = C.Plugins || {}; return (C.Plugins[name] = C.registerPlugin(name)); } } catch {}
  return null;
}

// « Rémi, explique-moi » : Rémi lit les règles d'un jeu pas à pas, dans une fenêtre qui défile (boutons toujours visibles).
// On réutilise les éléments existants : Rémi peint (remiPose), la bulle des écrans d'accueil (.hero .bubble) et la voix de l'appli
// (tts.speak, respect des réglages « Voix qui lit les consignes » et « Rémi parle à voix haute », comme la bulle de Rémi en jeu).
import { h, modal, store } from './util.js';
import { remiPose } from './ui.js';
import { rulesBlock } from './win.js';

/** Lignes que Rémi dit pour un jeu : une présentation, puis chaque ligne des règles, puis une fin. */
export function remiLines(g) {
  const how = Array.isArray(g.how) ? g.how : [String(g.how || '')];
  return ['On joue à « ' + g.name + ' ». ' + (g.short || ''), ...how.map((t, i) => (i === 0 ? 'D\'abord : ' : i === how.length - 1 ? 'Pour finir : ' : 'Ensuite : ') + t), 'Voilà, tu sais tout. Bonne partie !'];
}

/** Ouvre la fenêtre où Rémi explique le jeu g ({name, short, how}). tts : la voix de l'appli (facultatif). */
export function remiExplain(g, tts) {
  const lines = remiLines(g); let i = 0;
  const bubble = h('div', { class: 'bubble', style: 'max-width:100%;flex:1' }, lines[0]);
  const where = h('p', { class: 'mut', style: 'text-align:center;margin:0' }, '');
  const speak = () => { if (tts && store.get('remiVoice', true)) { try { tts.speak(lines[i]); } catch {} } };
  const paint = () => { bubble.textContent = lines[i]; where.textContent = 'Étape ' + (i + 1) + ' sur ' + lines.length; prev.disabled = i === 0; next.textContent = i === lines.length - 1 ? 'Terminé' : 'Suivant'; speak(); };
  const prev = h('button', { class: 'btn sec', onclick: () => { if (i > 0) { i--; paint(); } } }, 'Précédent');
  const next = h('button', { class: 'btn', onclick: () => { if (i < lines.length - 1) { i++; paint(); } else m.close(); } }, 'Suivant');
  const m = modal('Rémi explique : ' + g.name, [
    h('div', { class: 'hero', style: 'align-items:flex-start' }, remiPose('r_p1', 110), bubble), where,
    h('div', { class: 'row' }, prev, next),
    h('p', { class: 'mut', style: 'margin:0' }, 'Toutes les règles :'),
    rulesBlock(Array.isArray(g.how) ? g.how : []),
  ], [{ label: 'Fermer', cls: 'sec', onclick: () => { try { speechSynthesis.cancel(); } catch {} } }]);
  m.explain = true; paint();
  return m;
}

// Écran « Sons et musique » (Réglages) : musique de fond, ambiance, volumes séparés, interrupteurs, essai des bruits d'interface.
// Tout est enregistré tout de suite (store) et appliqué en direct par audio.apply().
import { h, store } from './util.js';
import { ico } from './ui.js';
import { audio, soundSettings as S, MUSIC_MODES, AMBIENCES, SONG_LIST } from './audio.js';

const title = (icon, txt) => h('h3', { class: 'bi', style: 'justify-content:flex-start' }, ico(icon, 34), txt);
const toggle = (key, label, onchange) => {
  const c = h('input', { type: 'checkbox', checked: !!S.get(key), style: 'width:28px;height:28px', 'aria-label': label, onchange: e => { S.set(key, e.target.checked); onchange && onchange(); } });
  return h('label', { class: 'row', style: 'align-items:center' }, h('span', { style: 'flex:3' }, label), c);
};
/** Curseur de volume 0 à 100 %, avec la valeur affichée. */
const slider = (key, label) => {
  const val = h('span', { class: 'mut', style: 'flex:0 0 52px;text-align:right' }, Math.round(S.get(key) * 100) + ' %');
  const r = h('input', { type: 'range', min: 0, max: 100, value: Math.round(S.get(key) * 100), style: 'flex:1;height:40px', 'aria-label': label, oninput: e => { S.set(key, +e.target.value / 100); val.textContent = e.target.value + ' %'; } });
  return h('div', {}, h('p', { style: 'margin:0 0 2px' }, label), h('div', { class: 'row', style: 'align-items:center' }, r, val));
};
const choice = (key, label, list, onchange) => h('label', { style: 'display:flex;flex-direction:column;gap:4px' }, h('span', {}, label),
  h('select', { 'aria-label': label, onchange: e => { S.set(key, e.target.value); audio.unlock(); onchange && onchange(); } }, ...list.map(([v, t]) => h('option', { value: v, selected: v === S.get(key) }, t))));

export function soundPanel() {
  const master = h('input', { type: 'checkbox', checked: store.get('sound', true), style: 'width:28px;height:28px', 'aria-label': 'Sons du jeu', onchange: e => { store.set('sound', e.target.checked); audio.apply(); } });
  const songNow = h('p', { class: 'mut', 'aria-live': 'polite', style: 'font-weight:700' }), showSong = () => { const n = audio.currentSong(); songNow.textContent = n ? 'Morceau en cours : ' + n : 'Aucun morceau ne joue pour le moment.'; };
  showSong();
  const test = (label, name) => h('button', { class: 'btn sec', style: 'min-height:48px;flex:1 1 40%', onclick: () => { audio.unlock(); audio.ui(name); } }, label);
  return h('div', { style: 'display:flex;flex-direction:column;gap:12px' },
    h('div', { class: 'card' }, title('ic_speaker', 'Général'), h('label', { class: 'row', style: 'align-items:center' }, h('span', { style: 'flex:3' }, 'Sons du jeu (tout couper ou tout remettre)'), master),
      h('p', { class: 'mut' }, 'Les sons démarrent après ton premier appui sur l\'écran.')),
    h('div', { class: 'card' }, title('ic_music', 'Musique de fond'),
      choice('music', 'Quelle musique ?', MUSIC_MODES, () => setTimeout(showSong, 150)),
      h('p', { class: 'mut' }, 'Auto : calme dans les menus, plus vive dans la liste des jeux, excitée pendant une partie. ' + SONG_LIST.length + ' morceaux style pirate (3 par ambiance), joués par le téléphone : ils s\'enchaînent tout seuls, sans jamais répéter le même deux fois de suite.'),
      songNow, h('button', { class: 'btn sec', style: 'min-height:48px', onclick: () => { audio.unlock(); audio.nextSong(); setTimeout(showSong, 150); } }, 'Morceau suivant'),
      slider('volMusic', 'Volume de la musique')),
    h('div', { class: 'card' }, title('j_sound', 'Son d\'ambiance'),
      toggle('ambOn', 'Ambiance allumée'),
      choice('ambience', 'Quelle ambiance ?', AMBIENCES),
      slider('volAmb', 'Volume de l\'ambiance')),
    h('div', { class: 'card' }, title('ic_bell', 'Bruits de l\'interface'),
      toggle('uiSounds', 'Sons de l\'interface (boutons, fenêtres, victoire…)'),
      slider('volFx', 'Volume des effets (interface et jeux)'),
      h('p', { class: 'mut' }, 'Essayer :'),
      h('div', { class: 'row', style: 'flex-wrap:wrap' }, test('Appui sur un bouton', 'tap'), test('Fenêtre', 'open'), test('Changement de page', 'page'), test('Victoire', 'win'), test('Défaite', 'lose'), test('Décompte', 'count'), test('Erreur', 'error'))),
    h('div', { class: 'card' }, title('ic_voice', 'Voix'),
      slider('volVoice', 'Volume de la voix (consignes et Rémi)'),
      h('p', { class: 'mut' }, 'Le choix de la voix se fait dans Réglages, cadre « Voix ».')));
}

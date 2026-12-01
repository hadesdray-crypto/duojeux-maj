// Petits outils visuels partagés par les mini-jeux : styles injectés depuis le JS, couronne/confettis de victoire.
import { sprEl } from './sprites.js';
import { ico } from './ui.js';
export function css(id, text) { if (document.getElementById(id)) return; const s = document.createElement('style'); s.id = id; s.textContent = text; document.head.append(s); }
css('winfx', '@keyframes wfpop{0%{transform:scale(.2) rotate(-20deg);opacity:0}60%{transform:scale(1.15) rotate(6deg);opacity:1}100%{transform:scale(1) rotate(0)}}@keyframes wffloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}.wfwin{display:flex;align-items:center;justify-content:center;gap:6px;min-height:80px;margin:-6px 0 -2px}.wfwin>*{animation:wfpop .5s ease-out both}.laurel{position:relative;display:flex;align-items:center;justify-content:center}.laurel>.mico{position:absolute;left:50%;top:50%;transform:translate(-50%,-56%)}');
/** Couronne + confettis en haut du message de fin, si c'est gagné. */
export function winBadge(game, win, lose) {
  const m = game.msg; if (!m) return; m.classList.remove('fin-win', 'fin-lose'); if (win) m.classList.add('fin-win'); else if (lose) m.classList.add('fin-lose'); const old = m.querySelector('.wfwin'); if (old) old.remove();
  const box = document.createElement('div'); box.className = 'wfwin';
  // Victoire : laurier + icône bijou ; défaite : sceau de cire (ou l'illustration propre au jeu, si elle est donnée).
  const pic = (f, w, h) => { const i = new Image(); i.src = 'img/menus/' + f + '.webp'; i.alt = ''; i.style.cssText = 'height:' + h + 'px;width:auto'; return i; };
  if (win) { const l = document.createElement('div'); l.className = 'laurel'; l.append(pic('laurier', 0, 88), ico('ic_victoire', 46)); box.append(l); }
  else if (lose) box.append(sprEl(lose, 84));
  else box.append(pic('sceau', 0, 76));
  m.prepend(box);
}

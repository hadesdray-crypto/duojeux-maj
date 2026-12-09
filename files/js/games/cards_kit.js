// Briques communes aux jeux de cartes à deux : cartes dessinées en code (dos pirate, faces), jeu piloté par l'hôte, pause, fin, Rémi.
// Principe : l'HÔTE possède le moteur (paquet, mains cachées). Il envoie à l'autre joueur une « vue » faite pour lui (jamais les cartes cachées).
// L'invité envoie ses actions. Rémi se branche comme l'invité (il ne voit que sa vue, comme un vrai joueur).
import { h, modal, toast } from '../core/util.js';
import { Duo } from '../core/kit.js';
import { css } from '../core/winfx.js';
import { seg, optRow } from '../core/win.js';
import { level, lerp } from '../core/level.js';
import { iconSvg } from './cards_icons.js';
import { winBadge } from '../core/winfx.js';
import { ensureTex } from '../core/boardkit.js';
import { saves, svCss, pidLink, oppOf, resumeProtocol, openSaves, hash, newId } from '../core/saves.js';
svCss(css);

export { lerp, level, iconSvg };
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];

/** Mélange déterministe (graine). */
export function shuffled(arr, rand) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

css('cardkit', `
.cg{display:flex;flex-direction:column;flex:1;min-height:0;position:relative;overflow:hidden}
.cg-top{display:flex;gap:8px;padding:4px 8px;align-items:center}
.cg-top .btn{min-height:44px;padding:4px 14px;font-size:.95em}
.cg-top .grow{flex:1;text-align:center;font-weight:700;opacity:.9}
.cg-board{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:4px 6px;position:relative;margin:2px 4px;border:8px solid transparent;border-radius:20px;background:radial-gradient(ellipse at 50% 36%,#3dbd7e88,#0000 70%) padding-box,radial-gradient(ellipse at 50% 50%,#0000 52%,#02150d99 100%) padding-box,var(--tx-g,#0e6a47) padding-box,var(--tx-f,#5a2f14) border-box;box-shadow:inset 0 0 40px #000c,inset 0 0 0 2px #000a,0 0 0 1.5px #e0b34c88,0 6px 14px #000b;overflow:hidden}
.cg-board::before{content:"";position:absolute;inset:3px;border-radius:12px;box-shadow:inset 0 0 0 1.5px #e0b34c77,inset 0 0 0 3px #0004;pointer-events:none}
.cg-log{min-height:2.6em;text-align:center;font-weight:700;padding:2px 10px;color:#ffd98a;font-size:1.02em;line-height:1.25}
.cg-act{display:flex;gap:8px;padding:8px;background:var(--card,#16224f);flex-wrap:wrap;justify-content:center}
.cg-act .btn{flex:1 1 40%;min-height:64px;touch-action:manipulation}
.pc{width:var(--cw,64px);height:calc(var(--cw,64px) * 1.34);perspective:800px;flex:none;position:relative;user-select:none;-webkit-user-select:none;border-radius:calc(var(--cw,64px) * .075);filter:drop-shadow(0 3px 3px #0009)}
.pcin{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .55s cubic-bezier(.3,.7,.3,1)}
.pc.down .pcin{transform:rotateY(180deg)}
.pcf,.pcb{position:absolute;inset:0;border-radius:calc(var(--cw,64px) * .075);backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.pcf{background:radial-gradient(ellipse at 32% 18%,#fffbea,#f6e8c6 58%,#ecd9ab);border:1px solid #a98a4e;color:#1b2340}
.pcf::before{content:"";position:absolute;inset:calc(var(--cw,64px) * .032);border:1px solid #c49a3a;border-radius:calc(var(--cw,64px) * .05);box-shadow:inset 0 0 0 1px #fff9,0 0 0 1px #c49a3a33;pointer-events:none;z-index:4}
.pcf::after{content:"";position:absolute;inset:0;background:linear-gradient(125deg,#ffffff55 0,#fff0 32%);pointer-events:none;z-index:5}
.pcf.raw{background:none;border:0}.pcf.raw::before,.pcf.raw::after{display:none}
.asimg{position:absolute;inset:0;background-repeat:no-repeat;background-size:102.4% 102.2%;background-position:50% 40%}
.pcb{transform:rotateY(180deg);border:calc(var(--cw,64px) * .035) solid #f3f0e6;outline:1.5px solid #0006;outline-offset:-1.5px;background:repeating-linear-gradient(45deg,#e0b34c33 0 1.5px,#0000 1.5px 7px),repeating-linear-gradient(-45deg,#e0b34c33 0 1.5px,#0000 1.5px 7px),radial-gradient(circle at 50% 50%,#33479c 0,#14205a 55%,#0a1030)}
.pcb::before{content:"";position:absolute;inset:calc(var(--cw,64px) * .045);border:1.5px solid #e0b34ccc;border-radius:calc(var(--cw,64px) * .07);box-shadow:inset 0 0 0 1.5px #0a103099,inset 0 0 0 2.5px #e0b34c55}
.pcb .em{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.pcb .em .med{width:62%;aspect-ratio:1;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 40% 32%,#3b52b0,#0f1a52);border:2px solid #e0b34c;box-shadow:0 0 0 2px #0a103099,inset 0 0 8px #000a,0 1px 0 #fff3}
.cg.hasdos .pcb{background:var(--dosbg) center/100% 100% no-repeat;border:0;outline:0}
.cg.hasdos .pcb::before,.cg.hasdos .pcb .em{display:none}
.pc.deal{animation:cgdeal .38s ease-out both}
.pc.ok .pcin{filter:saturate(.75) brightness(.82)}
.pc.ok{filter:drop-shadow(0 0 1.5px var(--oc,#27e0b3)) drop-shadow(0 0 2px var(--oc,#27e0b3)) drop-shadow(0 3px 3px #0009)}
.pc.sel{transform:translateY(-14px) scale(1.04);transition:transform .16s;animation:cgglow 1.1s ease-in-out infinite}
.pc.dis{opacity:.4}
.pc.tap{cursor:pointer;touch-action:manipulation}
.pc.tap:active{transform:scale(.96)}
.pc.glow{animation:cgglow 1.1s ease-in-out infinite}
.pc.stack::before,.pc.stack::after{content:"";position:absolute;inset:0;border-radius:calc(var(--cw,64px) * .075);background:#14205a;border:calc(var(--cw,64px) * .035) solid #f3f0e6;z-index:-1}
.cg.hasdos .pc.stack::before,.cg.hasdos .pc.stack::after{background:var(--dosbg) center/100% 100% no-repeat;border:0}
.pc.stack::before{transform:translate(3px,3px)}.pc.stack::after{transform:translate(6px,6px)}.pc.stack.s1::after{display:none}.pc.stack.s0::before,.pc.stack.s0::after{display:none}
@keyframes cgdeal{from{transform:translateY(-40px) scale(.6);opacity:0}to{transform:none;opacity:1}}
@keyframes cgpop{0%{transform:scale(.7);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
@keyframes cgglow{0%,100%{filter:drop-shadow(0 0 2px #ffd24d) drop-shadow(0 0 5px #ffb02099) drop-shadow(0 3px 3px #0009)}50%{filter:drop-shadow(0 0 3px #fff2a8) drop-shadow(0 0 11px #ffc23a) drop-shadow(0 3px 3px #0009)}}
@media (prefers-reduced-motion:reduce){.pc.glow,.pc.sel{animation:none;filter:drop-shadow(0 0 5px #ffd24d) drop-shadow(0 3px 3px #0009)}}
.sf{position:absolute;inset:0;font-weight:800;font-family:Georgia,'Times New Roman',serif}
.sf .tl,.sf .br{position:absolute;line-height:1;text-align:center;font-size:calc(var(--cw,64px) * .22);z-index:6}
.sf .tl{left:calc(var(--cw,64px) * .075);top:calc(var(--cw,64px) * .06)}
.sf .br{right:calc(var(--cw,64px) * .075);bottom:calc(var(--cw,64px) * .06);transform:rotate(180deg)}
.sf .tl svg,.sf .br svg{display:block;margin:calc(var(--cw,64px) * .012) auto 0;width:.74em;height:.74em}
.sf .mid{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:2%}
.sf .pips{position:absolute;left:36%;right:36%;top:22%;bottom:22%}.sf .pips i{position:absolute;transform:translate(-50%,-50%);display:flex;line-height:0}
.sf .court{position:absolute;left:24%;right:24%;top:20%;bottom:20%;border:1.5px solid;border-radius:calc(var(--cw,64px) * .05);background:linear-gradient(160deg,#fff4c9,#efd78f);display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;box-shadow:inset 0 0 0 1px #fff8}.sf .court .cin{display:flex;line-height:0}
.sf .por{position:absolute;left:13%;right:13%;top:13%;bottom:13%;background-repeat:no-repeat;-webkit-mask-image:linear-gradient(90deg,#0000,#000 10%,#000 90%,#0000),linear-gradient(180deg,#0000,#000 9%,#000 91%,#0000);-webkit-mask-composite:source-in;mask-image:linear-gradient(90deg,#0000,#000 10%,#000 90%,#0000),linear-gradient(180deg,#0000,#000 9%,#000 91%,#0000);mask-composite:intersect}
.sf .por i{position:absolute;background:#f3e3bd;box-shadow:0 0 calc(var(--cw,64px) * .11) calc(var(--cw,64px) * .06) #f3e3bd}
.sf .rule{position:absolute;left:30%;right:30%;height:0;border-top:1px solid #c49a3a;opacity:.8;z-index:3}
.fam{position:absolute;inset:calc(var(--cw,64px) * .05);border-radius:calc(var(--cw,64px) * .04);overflow:hidden;display:flex;flex-direction:column;align-items:center;font-family:system-ui,sans-serif}
.fam .hd{background-image:linear-gradient(#ffffff33,#0003);width:100%;text-align:center;color:#fff;font-weight:800;font-size:calc(var(--cw,64px) * .125);line-height:1.15;padding:calc(var(--cw,64px) * .04) 2px;min-height:2.3em;display:flex;align-items:center;justify-content:center}
.fam .ic{flex:1;width:100%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 45%,#fffbe8,#ecd9a4)}
.fam .nm{width:100%;text-align:center;font-weight:800;font-size:calc(var(--cw,64px) * .15);line-height:1.1;padding:2px 2px calc(var(--cw,64px) * .06);min-height:2.3em;display:flex;align-items:center;justify-content:center;color:#1b2340;background:#f6e9c6}
.memf{position:absolute;inset:calc(var(--cw,64px) * .07);border-radius:calc(var(--cw,64px) * .06);display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 50% 40%,#fff9e4,#ecd9a4);box-shadow:inset 0 0 0 1.5px #c9a227,inset 0 0 8px #7a5a1055}
.cg-pause{position:absolute;inset:0;background:#050a1cdd;z-index:20;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center}
.cg-pause .btn{width:100%;max-width:300px}
.cg-chip{display:inline-flex;align-items:center;justify-content:center;min-width:2.4em;border-radius:50px;background:#16224f;border:2px solid #d9a441;padding:2px 10px;font-weight:800}
.cg-chimg{display:inline-block;flex:none;vertical-align:middle;filter:drop-shadow(0 1px 1px #000a)}
.cg-top .btn.dosb{padding:4px 10px;min-width:56px}
`);

export const SUITS = ['pique', 'cœur', 'carreau', 'trèfle'];
const SUIT_PATH = [
  'M12 2C9 7 3 9.5 3 14.5a4.5 4.5 0 0 0 7.5 3.2C10.2 19.5 9.5 21 8 22h8c-1.5-1-2.2-2.5-2.5-4.3A4.5 4.5 0 0 0 21 14.5C21 9.5 15 7 12 2z',
  'M12 21C5 15 2 11.5 2 8a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 3.5-3 7-10 13z',
  'M12 2l8 10-8 10-8-10z',
  'M12 3a4 4 0 0 0-3.5 6A4.5 4.5 0 1 0 11 15.2C10.8 18.5 10 20.5 8.5 22h7c-1.5-1.5-2.3-3.5-2.5-6.8A4.5 4.5 0 1 0 15.5 9 4 4 0 0 0 12 3z'];
export const suitColor = s => (s === 1 || s === 2) ? '#c8302f' : '#1b2340';
export const suitSvg = (s, size = '1em') => `<svg viewBox="0 0 24 24" style="width:${size};height:${size};flex:none" fill="${suitColor(s)}"><path d="${SUIT_PATH[s]}"/></svg>`;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'V', 'D', 'R'];
export const rankName = r => ['As', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valet', 'Dame', 'Roi'][r];
export const cardName = id => rankName(id % 13) + ' de ' + SUITS[Math.floor(id / 13)];

const PP = { 2: [[.5, 0], [.5, 1]], 3: [[.5, 0], [.5, .5], [.5, 1]], 4: [[0, 0], [1, 0], [0, 1], [1, 1]], 5: [[0, 0], [1, 0], [.5, .5], [0, 1], [1, 1]], 6: [[0, 0], [1, 0], [0, .5], [1, .5], [0, 1], [1, 1]],
  7: [[0, 0], [1, 0], [.5, .25], [0, .5], [1, .5], [0, 1], [1, 1]], 8: [[0, 0], [1, 0], [.5, .25], [0, .5], [1, .5], [.5, .75], [0, 1], [1, 1]], 9: [[0, 0], [1, 0], [0, .33], [1, .33], [.5, .5], [0, .67], [1, .67], [0, 1], [1, 1]],
  10: [[0, 0], [1, 0], [.5, .17], [0, .33], [1, .33], [0, .67], [1, .67], [.5, .83], [0, 1], [1, 1]] };
/* ---------- Images de l'utilisateur (img/cartes/*.webp), préchargées ; si une image manque, le dessin de secours prend le relais ---------- */
const IMGB = 'img/cartes/';
export const DOS = ['dos_boussole', 'dos_crane', 'dos_carte', 'dos_navire'];
export const DOS_NOM = ['Boussole', 'Crâne', 'Carte au trésor', 'Navire'];
const ASES = ['as_pique', 'as_coeur', 'as_carreau', 'as_trefle'];
/** Portraits : [couleur][Valet, Dame, Roi] -> image. Taille d'origine (px) et fenêtre de recadrage [x, y, largeur, hauteur] en fractions de l'image (hors coins d'index et hors cadre). */
const FIG_IMG = [['A_pique_valet', 'B_femme_violette', 'B_vieux_bleu2'], ['B_coeur_valet', 'B_coeur_dame', 'B_coeur_roi'], ['A_carreau_valet', 'B_femme_bordeaux', 'A_carreau_roi'], ['B_garcon_bleu', 'A_trefle_dame', 'B_vieux_bleu1']];
const FIG_SZ = { A_pique_valet: [176, 168], A_carreau_valet: [176, 182], A_carreau_roi: [176, 169], A_trefle_dame: [176, 168], B_coeur_valet: [186, 249], B_coeur_dame: [185, 249], B_coeur_roi: [186, 254], B_femme_bordeaux: [184, 255], B_femme_violette: [186, 249], B_garcon_bleu: [183, 249], B_vieux_bleu1: [183, 255], B_vieux_bleu2: [186, 255] };
const FIG_CROP = {   // [centre horizontal du personnage, haut du recadrage, largeur voulue]
  A_pique_valet: [.51, .05, .8], A_carreau_valet: [.53, .05, .8], A_carreau_roi: [.54, .05, .8], A_trefle_dame: [.55, .05, .8],
  B_coeur_valet: [.55, .05, .84], B_coeur_dame: [.54, .045, .84], B_coeur_roi: [.53, .05, .84], B_femme_bordeaux: [.52, .05, .84], B_femme_violette: [.56, .05, .84], B_garcon_bleu: [.54, .05, .84], B_vieux_bleu1: [.55, .05, .84], B_vieux_bleu2: [.55, .05, .84],
};
const WIN_ASPECT = 0.75;   // largeur/hauteur de la fenêtre de portrait (identique pour les 12 figures)
export const IMG = {};
const ALL_IMG = [...DOS, ...ASES, ...Object.keys(FIG_SZ), 'jeton_or', 'jeton_argent', 'jeton_bronze', 'jeton_perle'];
export const dosIndex = () => { let i = 0; try { i = +localStorage.getItem('duo_dos') || 0; } catch {} return DOS[i] ? i : 0; };
/** Pose (ou retire) le dos peint sur un conteneur de jeu. */
export function applyDos(root) {
  const n = DOS[dosIndex()]; if (IMG[n]) { root.classList.add('hasdos'); root.style.setProperty('--dosbg', `url(${IMGB + n}.webp)`); } else root.classList.remove('hasdos');
}
if (typeof Image !== 'undefined') ALL_IMG.forEach(n => { const i = new Image(); i.onload = () => { IMG[n] = 1; if (DOS.includes(n)) document.querySelectorAll('.cg').forEach(applyDos); }; i.onerror = () => { IMG[n] = 0; }; i.src = IMGB + n + '.webp'; });
/** Jeton de mise peint (or, argent, bronze, perle) ; repli : la pièce dessinée. */
export function chipHtml(kind, px = 22) {
  return IMG['jeton_' + kind] ? `<img class="cg-chimg" src="${IMGB}jeton_${kind}.webp" width="${px}" height="${px}" alt="" draggable="false">` : `<span class="cg-chimg" style="width:${px}px;height:${px}px">${iconSvg('coin', px)}</span>`;
}
const CREAM = '#f3e3bd';
function figFace(id, corner) {
  const r = id % 13, s = Math.floor(id / 13), k = FIG_IMG[s][r - 10];
  if (!IMG[k]) return null;
  const [iw, ih] = FIG_SZ[k], [mx, cy, cw0] = FIG_CROP[k]; let cw = cw0, ch = cw * iw / ih / WIN_ASPECT;      // hauteur de recadrage imposée par le format de la fenêtre
  if (ch > .91) { ch = .91; cw = ch * WIN_ASPECT * ih / iw; }
  const cx = Math.min(Math.max(mx - cw / 2, .07), .925 - cw), sy = Math.min(Math.max(cy, .04), .96 - ch), bx = cx / (1 - cw) * 100, by = sy / (1 - ch) * 100;
  // les lettres d'index imprimées sur l'image sont fausses : on les masque (coins haut-gauche 22 % x 25 % et bas-droite) par un aplat crème fondu
  const pt = [];
  const tw = (.25 - cx) / cw, th = (.28 - sy) / ch; if (tw > 0 && th > 0) pt.push(`<i style="left:-2%;top:-2%;width:${Math.min(1, tw) * 100 + 2}%;height:${Math.min(1, th) * 100 + 2}%"></i>`);
  const bl = (.8 - cx) / cw, bt = (.77 - sy) / ch; if (bl < 1 && bt < 1) pt.push(`<i style="left:${Math.max(0, bl) * 100}%;top:${Math.max(0, bt) * 100}%;right:-2%;bottom:-2%"></i>`);
  return `<div class="sf"><div class="tl">${corner}</div><div class="por" style="background-image:url(${IMGB + k}.webp);background-size:${100 / cw}% ${100 / ch}%;background-position:${bx}% ${by}%">${pt.join('')}</div><div class="br">${corner}</div></div>`;
}
/** Face d'une carte ordinaire (id 0..51 : rang = id % 13, couleur = id / 13). As et figures : images de l'utilisateur ; 2 à 10 : dessinées. */
export function stdFace(id) {
  const r = id % 13, s = Math.floor(id / 13), col = suitColor(s);
  if (r === 0 && IMG[ASES[s]]) return `<div class="asimg" style="background-image:url(${IMGB + ASES[s]}.webp)"></div>`;
  const corner = `<div style="color:${col}${r === 9 ? ';font-size:.8em;letter-spacing:-.06em' : ''}">${RANKS[r]}${suitSvg(s, '.7em')}</div>`;
  if (r >= 10) { const f = figFace(id, corner); if (f) return f; }
  let mid = '';
  if (r >= 10) mid = `<div class="court" style="border-color:${col}"><div class="cin">${iconSvg(['sword', 'heart', 'crown'][r - 10], 'calc(var(--cw,64px) * .33)')}</div>${suitSvg(s, 'calc(var(--cw,64px) * .17)')}</div>`;
  else if (r === 0) mid = `<div class="mid">${suitSvg(s, 'calc(var(--cw,64px) * .6)')}</div>`;
  else mid = `<div class="pips">${PP[r + 1].map(([x, y]) => `<i style="left:${x * 100}%;top:${y * 100}%${y > .5 ? ';transform:translate(-50%,-50%) rotate(180deg)' : ''}">${suitSvg(s, 'calc(var(--cw,64px) * ' + (r + 1 <= 3 ? .27 : r + 1 >= 9 ? .18 : r + 1 >= 7 ? .2 : .22) + ')')}</i>`).join('')}</div>`;
  return `<div class="sf"><div class="tl">${corner}</div>${mid}<div class="br">${corner}</div></div>`;
}
const backHtml = () => `<div class="em"><div class="med">${iconSvg('anchor', 'calc(var(--cw,64px) * .42)')}</div></div>`;

/** Élément carte. face = html de la face ; down = dos visible. */
export function cardEl(face, down, cls = '') {
  const e = h('div', { class: 'pc ' + (down ? 'down ' : '') + cls });
  e.innerHTML = `<div class="pcin"><div class="pcf${String(face || '').startsWith('<div class="asimg"') ? ' raw' : ''}">${face || ''}</div><div class="pcb">${backHtml()}</div></div>`;
  if (face) e.querySelector('.pcf').dataset.k = String(face);
  return e;
}
/** Met à jour une carte déjà dans le DOM (retournement animé en 3D, la carte se soulève pendant qu'elle se retourne). */
export function setCard(e, face, down) {
  const f = e.querySelector('.pcf'); if (face != null && f.dataset.k !== String(face)) { f.innerHTML = face; f.dataset.k = String(face); f.classList.toggle('raw', String(face).startsWith('<div class="asimg"')); }
  const was = e.classList.contains('down'); e.classList.toggle('down', !!down);
  if (was !== !!down && e.isConnected) { try { e.animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-9px) scale(1.1)', offset: .45 }, { transform: 'none' }], { duration: 520, easing: 'ease-in-out' }); } catch {} }
}
/** Carte distribuée : elle glisse depuis un point de l'écran (centre {x,y} en pixels de la fenêtre) jusqu'à sa place. */
export function dealIn(e, from, delay = 0, ms = 420) {
  try { const r = e.getBoundingClientRect(); if (!r.width) return; const dx = from.x - (r.left + r.width / 2), dy = from.y - (r.top + r.height / 2);
    e.animate([{ transform: `translate(${dx}px,${dy}px) rotate(-16deg) scale(.7)`, opacity: 0 }, { opacity: 1, offset: .2 }, { transform: 'none', opacity: 1 }], { duration: ms, delay, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }); } catch {}
}
/** Point de départ des cartes distribuées : haut et milieu du plateau. */
export const dealPoint = board => { const r = board.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top - 10 }; };
/** Règle --cw pour qu'une grille cols x rows tienne dans l'espace du plateau. */
export function fitGrid(board, cols, rows, gap = 8, maxW = 92) {
  const f = () => { const W = board.clientWidth - gap * (cols + 1), H = board.clientHeight - gap * (rows + 1); if (W <= 0 || H <= 0) return; board.style.setProperty('--cw', Math.max(34, Math.min(maxW, W / cols, H / rows / 1.34)) + 'px'); };
  f(); const ro = new ResizeObserver(f); ro.observe(board); return () => ro.disconnect();
}

export class CardGame extends Duo {
  /** cfg : { title, how, options?: { label, choices:[{label,val}] } } */
  constructor(ctx, cfg) {
    super(ctx); this.cfg = cfg; this.root.classList.add('cg'); ensureTex('g', 'f', 'p'); this.view = null; this.eng = null; this.paused = false; this.endShown = false;
    this.tbar = h('div', { class: 'cg-top' }, h('button', { class: 'btn sec', style: 'display:none', onclick: () => this.pause(true) }, 'Pause'), h('button', { class: 'btn sec dosb', 'data-act': 'dos', onclick: () => this.nextDos() }, 'Dos'), h('div', { class: 'grow' }, ''), h('button', { class: 'btn sec', onclick: () => this.rules() }, 'Règles'));
    applyDos(this.root);
    this.board = h('div', { class: 'cg-board' }); this.logEl = h('div', { class: 'cg-log' }); this.actEl = h('div', { class: 'cg-act' });
    this.root.append(this.tbar, this.board, this.logEl, this.actEl);
    this.hs = 0; this.log = []; this.lh = ''; this.gid = null;
    this.onNet('st', m => { this.gotView = true; if (m.gid) this.gid = m.gid; this.apply(m.v); if (!this.isHost && m.gid) this.saveGuest(m); });
    this.onNet('act', m => { if (this.eng) this.doAct(1 - this.hs, m.a); });
    this.onNet('sync', () => { if (this.eng) this.broadcast(true); });
    this.onNet('pz', m => { if (m.on) this.pause(true, true); else this.resume(true); });
    pidLink(this); this.initResume();
    this.startGate();
  }
  /** Passe au dos suivant (boussole, crâne, carte, navire) ; le choix est gardé sur l'appareil. */
  nextDos() { const n = (dosIndex() + 1) % DOS.length; try { localStorage.setItem('duo_dos', String(n)); } catch {} applyDos(this.root); toast('Dos des cartes : ' + DOS_NOM[n]); }
  rules() { modal(this.cfg.title, [h('p', { style: 'white-space:pre-line;text-align:left' }, this.cfg.how)], [{ label: 'Compris' }]); }
  /** Départ commun : l'hôte choisit (taille…) puis lance ; l'autre attend. */
  startGate() {
    this.onNet('go', m => { this.net.send('goack'); if (this.gone) return; this.gone = true; this.clearMessage(); this.begin2(m.seed, m.opt, m.gid); });
    this.onNet('goack', () => { this.acked = true; });
    const o = this.cfg.options;
    const go = opt => () => { if (this.gone) return; this.gone = true; const seed = (Math.random() * 1e9) | 0; const gid = newId(); this.net.send('go', { seed, opt, gid }); this.clearMessage(); this.begin2(seed, opt, gid);
      if (!this.remi) { let n = 0; const iv = setInterval(() => { if (this.acked || ++n > 10 || !this.alive) clearInterval(iv); else this.net.send('go', { seed, opt, gid }); }, 1500); this.sub(() => clearInterval(iv)); } };
    if (this.isHost) {
      let pick = o ? o.choices[0].val : null;
      this.message(this.cfg.title, this.cfg.how, [{ label: 'Commencer', onclick: () => go(pick)() }]);   // (message() ajoute déjà le compte à rebours à tout bouton « Commencer »)
      if (o) this.msg.append(optRow(o.label.replace(/\s*:\s*$/, ''), seg(o.choices.map(c => [c.val, c.label]), pick, v => { pick = v; }, { attrs: v => ({ 'data-opt': 'val=' + v }) }).el));
    } else this.message(this.cfg.title, this.cfg.how + '\nAttends que l\'autre lance.', []);
    this.gateSaves();
  }
  gateSaves() {
    if (!this.msg) return; const n = saves.list(this.ctx.gameId).length;
    const b = h('button', { class: 'btn sec', 'data-gate': 'saves', onclick: () => openSaves(this, () => this.gateSaves()) }, n ? 'Parties en cours (' + n + ')' : 'Parties en cours et résultats');
    if (this.gateBtn) this.gateBtn.remove(); this.gateBtn = b; this.msg.append(b);
  }
  onOppPid() { if (this.msg && !this.eng && !this.gone) this.gateSaves(); }
  /* ---------- Sauvegarde et reprise : l'hôte garde la partie complète (graine + actions), l'invité garde son numéro d'action et son empreinte ---------- */
  logOp(op) { this.log.push(op); this.lh = hash(this.lh + JSON.stringify(op)); }
  prefixHash(log, k) { let x = ''; for (let i = 0; i < k; i++) x = hash(x + JSON.stringify(log[i])); return x; }
  saveHost() {
    if (!this.eng || !this.gid || this.over || !this.log.length) return; const v = this.view;
    saves.put({ id: this.gid, game: this.ctx.gameId, kind: 'log', opp: oppOf(this), seat: this.hs, seed: this.seed, opt: this.opt, log: this.log.slice(), n: this.log.length, h: this.lh,
      turn: v && v.turn === 'opp' ? 'opp' : 'me', label: this.log.filter(o => o[0] === 'a').length + ' actions', created: this.created || Date.now() });
  }
  saveGuest(m) {
    if (this.over || !m.v || m.v.over) return; if (!(m.n > 0)) return;
    saves.put({ id: this.gid, game: this.ctx.gameId, kind: 'view', opp: oppOf(this), seat: m.seat, n: m.n, h: m.lh, view: null, turn: m.v.turn === 'opp' ? 'opp' : 'me', label: m.n + ' étapes', created: this.created || Date.now() });
  }
  dropSave() { if (this.gid) saves.del(this.gid); }
  initResume() {
    this.rp = resumeProtocol(this, {
      mine: rec => ({ n: rec.n, h: rec.h, seat: rec.seat }),
      decide: (rec, info) => {
        if (this.remi) return { ok: true, final: {} };
        if (info.seat === rec.seat) return { ok: false, why: 'side' };
        if (info.n > rec.n) return { ok: false, why: 'far' };
        if (this.prefixHash(rec.log, info.n) !== info.h) return { ok: false, why: 'diff' };
        return { ok: true, final: {}, note: info.n < rec.n ? 'L\'autre téléphone avait ' + (rec.n - info.n) + ' étape(s) de retard : il est remis à jour.' : '' };
      },
      load: (rec, final, note) => this.loadResume(rec, note),
    });
  }
  askResume(rec) { this.rp.ask(rec); }
  resumeFail(text) { modal('Reprise impossible', [h('p', {}, text)], [{ label: 'Compris' }]); }
  loadResume(rec, note) {
    if (this.gone) return; this.gone = true; this.clearMessage(); this.gid = rec.id; this.created = rec.created;
    if (this.isHost) {
      this.hs = rec.seat; this.seed = rec.seed; this.opt = rec.opt; this.eng = this.makeEngine(rec.seed, rec.opt);
      for (const op of rec.log) { if (op[0] === 'a') this.eng.act(op[1], op[2]); else this.eng.autoStep(); }
      this.log = rec.log.slice(); this.lh = rec.h; this.broadcast();
    } else {
      this.hs = 1 - rec.seat; this.net.send('sync'); const iv = setInterval(() => { if (this.gotView || !this.alive) clearInterval(iv); else this.net.send('sync'); }, 1500); this.sub(() => clearInterval(iv));
    }
    toast('Partie reprise.'); if (note) modal('Partie reprise', [h('p', {}, note)], [{ label: 'On continue' }]);
  }
  saveQuit() { if (this.log.length || this.view) { if (this.isHost) this.saveHost(); toast('Partie enregistrée : vous pourrez la reprendre plus tard.'); this.ctx.exit(); } }
  begin2(seed, opt, gid) {
    this.opt = opt; this.seed = seed; this.gid = gid || newId(); this.created = Date.now();
    if (this.isHost) { this.hs = 0; this.eng = this.makeEngine(seed, opt); this.broadcast(); }
    else { this.net.send('sync'); const iv = setInterval(() => { if (this.gotView || !this.alive) clearInterval(iv); else this.net.send('sync'); }, 1500); this.sub(() => clearInterval(iv)); }
  }
  doAct(p, a) { if (this.paused || !this.eng) return; if (this.eng.act(p, a)) { this.logOp(['a', p, a]); this.broadcast(); } }
  /** Action du joueur local. */
  act(a) { if (this.paused || this.over) return; if (this.isHost) this.doAct(this.hs, a); else this.net.send('act', { a }); }
  broadcast(resendOnly) {
    const v0 = this.eng.view(this.hs); this.apply(v0); this.saveHost(); this.net.send('st', { v: this.eng.view(1 - this.hs), n: this.log.length, lh: this.lh, seat: 1 - this.hs, gid: this.gid });
    if (resendOnly || !this.eng.auto) return;
    clearTimeout(this.autoT); const d = this.eng.auto(); if (d) this.autoT = setTimeout(() => { if (!this.alive) return; const wait = () => { if (!this.alive) return; if (this.paused) { this.autoT = setTimeout(wait, 300); return; } this.eng.autoStep(); this.logOp(['s']); this.broadcast(); }; wait(); }, d);
  }
  apply(v) {
    this.view = v; this.stat = { me: v.sm || '', opp: v.so || '' }; this.paint(); this.render(v);
    if (v.over && !this.endShown) { this.endShown = true; setTimeout(() => this.endGame(v.over), v.overDelay || 900); }
  }
  endGame(o) {
    if (!this.alive || this.over) return; this.dropSave(); saves.result(this.ctx.gameId, oppOf(this), o.w === 'draw' ? 'd' : o.w === 'me' ? 'w' : 'l');
    if (o.w === 'draw') { this.over = true; this.record(false); this.s.sfx('ok'); this.message('Égalité !', o.t, [{ label: 'Rejouer', onclick: () => this.askReplay() }, { label: 'Menu des jeux', cls: 'sec', onclick: () => this.ctx.exit() }]); }
    else { this.finish(o.w === 'me', o.t); winBadge(this, o.w === 'me', null); }
    const p = this.msg && this.msg.querySelector('p'); if (p) p.style.whiteSpace = 'pre-line';
  }
  ownPause() { this.pause(true); }
  pause(on, remote) {
    if (this.paused || this.over || this.msg) return; this.paused = true; if (!remote) this.net.send('pz', { on: true });
    this.pz = h('div', { class: 'cg-pause' }, h('h2', {}, 'Partie en pause'), h('p', {}, remote ? this.oppA.name + ' a mis la partie en pause.' : 'Reprends quand tu veux.'),
      h('button', { class: 'btn big', onclick: () => this.resume() }, 'Reprendre'), h('button', { class: 'btn sec', onclick: () => this.rules() }, 'Règles'),
      h('button', { class: 'btn sec', 'data-act': 'savequit', onclick: () => this.saveQuit() }, 'Enregistrer et quitter'),
      h('button', { class: 'btn warn', onclick: () => modal('Quitter la partie ?', [h('p', {}, this.remi ? 'On arrête de jouer avec Rémi.' : 'L\'autre joueur sera prévenu.')], [{ label: 'Rester' }, { label: 'Quitter', cls: 'warn', onclick: () => this.ctx.exit() }]) }, 'Quitter la partie'),
      h('button', { class: 'btn sec', onclick: () => modal('Retour au menu ?', [h('p', {}, 'La partie en cours sera arrêtée.')], [{ label: 'Rester' }, { label: 'Menu des jeux', cls: 'warn', onclick: () => this.ctx.exit() }]) }, 'Retour au menu des jeux'));
    this.root.append(this.pz);
  }
  resume(remote) { if (!this.paused) return; this.paused = false; if (this.pz) { this.pz.remove(); this.pz = null; } if (!remote) this.net.send('pz', { on: false }); }
  destroy() { clearTimeout(this.autoT); super.destroy(); }
  /* à définir par les jeux : makeEngine(seed, opt) et render(view) */
}

/** Rémi : se comporte comme l'invité. think(view, mem, level) -> { ms, a } ou null. */
export function cardBrain(think, newMem = () => ({})) {
  return b => {
    let tok = 0; const mem = newMem(); let over = false;
    b.recv = {
      st: m => {
        const t = ++tok; if (m.v.over) { over = true; return; }
        let r = null; try { r = think(m.v, mem); } catch (e) { console.error(e); }
        if (r) setTimeout(() => { if (t === tok && !over) b.emit('act', { a: r.a }); }, r.ms);
      },
      sync: () => {}, pz: () => {}, act: () => {},
    };
  };
}
/** Délai de réflexion de Rémi selon le niveau (rang 1 lent, rang 5 vif). */
export const thinkMs = (slow = 1900, fast = 650) => lerp(slow, fast) + rnd(0, 500);

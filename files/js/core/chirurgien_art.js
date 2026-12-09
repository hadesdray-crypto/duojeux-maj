// Main de chirurgien : tout est dessiné vu de DESSUS (table d'opération, patient allongé, couloirs, pièces, pince). Aucun texte ici sauf les étiquettes du plateau.
import { BW, BH, TRAY } from './chirurgien_course.js';
import { dessus, drawD } from './dessus.js';
// Objets à retirer : images vues de dessus (img/dessus) ; si l'une manque, l'ancien dessin au trait prend le relais.
const OBJ = { coeur: dessus('img/dessus/obj_coeur.webp'), os: dessus('img/dessus/obj_os.webp'), papillon: dessus('img/dessus/obj_papillon.webp'), poisson: dessus('img/dessus/obj_poisson2.webp'), cle: dessus('img/dessus/obj_cle.webp'), etoile: dessus('img/dessus/obj_etoile.webp') };

const mix = (a, b, t) => { const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const line = (g, ax, ay, bx, by, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); };

/** La table, le patient (nez qui rougit à chaque erreur), le drap vert et le plateau d'instruments. */
export function drawBoard(g, c, alarm) {
  const bg = g.createLinearGradient(0, 0, 0, BH); bg.addColorStop(0, '#1d5560'); bg.addColorStop(1, '#0f2f38'); g.fillStyle = bg; g.fillRect(0, 0, BW, BH);
  // table d'opération en métal brossé
  const tb = g.createLinearGradient(0, 0, BW, 0); tb.addColorStop(0, '#9fb0ba'); tb.addColorStop(.5, '#e6edf1'); tb.addColorStop(1, '#9fb0ba');
  g.fillStyle = '#0006'; rr(g, 34, 12, 300, 424, 24); g.fill(); g.fillStyle = tb; rr(g, 30, 6, 300, 424, 24); g.fill(); g.strokeStyle = '#66767f'; g.lineWidth = 3; g.stroke();
  g.strokeStyle = '#ffffff55'; g.lineWidth = 1; rr(g, 37, 13, 286, 410, 18); g.stroke();
  const cx = 180; g.save();
  // oreiller et tête
  g.fillStyle = '#f5f8fa'; g.beginPath(); g.ellipse(cx, 54, 46, 38, 0, 0, 7); g.fill(); g.strokeStyle = '#c7d2d8'; g.lineWidth = 2; g.stroke();
  // bras (manches de la chemise, puis avant-bras et mains)
  for (const s of [-1, 1]) {
    line(g, cx + s * 66, 112, cx + s * 80, 158, 36, c.gown); line(g, cx + s * 80, 158, cx + s * 90, 252, 32, c.skin);
    g.fillStyle = c.skin; g.beginPath(); g.arc(cx + s * 91, 266, 15, 0, 7); g.fill(); g.strokeStyle = mix(c.skin, '#000000', .25); g.lineWidth = 1.5; g.stroke();
    for (let i = -1; i <= 1; i++) line(g, cx + s * (91 + i * 6), 274, cx + s * (92 + i * 7), 286, 4.5, c.skin);
  }
  // torse : champ opératoire (peau teintée d'antiseptique)
  g.fillStyle = mix(c.skin, '#000000', .18); rr(g, cx - 70, 92, 140, 184, 30); g.fill();
  g.fillStyle = c.skin; rr(g, cx - 66, 94, 132, 178, 28); g.fill();
  const iod = g.createRadialGradient(cx, 180, 10, cx, 180, 100); iod.addColorStop(0, '#e0892a55'); iod.addColorStop(1, '#e0892a00'); g.fillStyle = iod; rr(g, cx - 66, 94, 132, 178, 28); g.fill();
  // col de la chemise
  g.fillStyle = c.gown; g.beginPath(); g.moveTo(cx - 70, 100); g.quadraticCurveTo(cx, 128, cx + 70, 100); g.lineTo(cx + 70, 92); g.lineTo(cx - 70, 92); g.closePath(); g.fill();
  g.fillStyle = mix(c.skin, '#000000', .1); g.beginPath(); g.moveTo(cx - 12, 84); g.lineTo(cx + 12, 84); g.lineTo(cx + 9, 106); g.lineTo(cx - 9, 106); g.closePath(); g.fill();
  // tête vue de dessus : oreilles, visage, cheveux, yeux fermés, nez, bouche
  g.fillStyle = mix(c.skin, '#000000', .1); for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 29, 54, 6, 10, 0, 0, 7); g.fill(); }
  g.fillStyle = c.skin; g.beginPath(); g.ellipse(cx, 54, 28, 32, 0, 0, 7); g.fill();
  g.fillStyle = c.hair; g.beginPath(); g.ellipse(cx, 36, 29, 15, 0, Math.PI, 0); g.lineTo(cx + 22, 38); g.quadraticCurveTo(cx, 28, cx - 22, 38); g.closePath(); g.fill();
  g.strokeStyle = '#3a2a24'; g.lineWidth = 2; g.lineCap = 'round'; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 11, 52, 6, .15 * Math.PI, .85 * Math.PI); g.stroke(); }
  g.fillStyle = '#ff7a7a33'; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 17, 64, 6, 0, 7); g.fill(); }
  if (alarm > 0) { const a = Math.min(1, alarm * 2.2), gl = g.createRadialGradient(cx, 62, 2, cx, 62, 34); gl.addColorStop(0, 'rgba(255,40,60,' + (.85 * a) + ')'); gl.addColorStop(1, 'rgba(255,40,60,0)'); g.fillStyle = gl; g.beginPath(); g.arc(cx, 62, 34, 0, 7); g.fill(); }
  g.fillStyle = alarm > 0 ? mix(mix(c.skin, '#000000', .12), '#ff1f3a', Math.min(1, alarm * 2.4)) : mix(c.skin, '#000000', .12); g.beginPath(); g.ellipse(cx, 62, 6, 5, 0, 0, 7); g.fill();
  g.strokeStyle = '#8a4a40'; g.lineWidth = 2; g.beginPath(); g.arc(cx, 74, 7, .2 * Math.PI, .8 * Math.PI); g.stroke();
  // drap vert sur les jambes
  const dr = g.createLinearGradient(0, 270, 0, 430); dr.addColorStop(0, '#3f9a78'); dr.addColorStop(1, '#2d7a60');
  g.fillStyle = dr; g.beginPath(); g.moveTo(cx - 78, 276); g.quadraticCurveTo(cx, 262, cx + 78, 276); g.lineTo(cx + 84, 424); g.lineTo(cx - 84, 424); g.closePath(); g.fill();
  g.strokeStyle = '#ffffff33'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 78, 276); g.quadraticCurveTo(cx, 262, cx + 78, 276); g.stroke();
  g.strokeStyle = '#1f5a4666'; g.lineWidth = 3; line(g, cx - 2, 300, cx - 2, 424, 3, '#1f5a4655');
  g.restore();
  // plateau d'instruments par-dessus le drap
  g.fillStyle = '#0005'; rr(g, 122, 336, 124, 98, 14); g.fill();
  const tr = g.createLinearGradient(0, 336, 0, 420); tr.addColorStop(0, '#f1f5f7'); tr.addColorStop(1, '#b4c1c8');
  g.fillStyle = tr; rr(g, 118, 330, 124, 98, 14); g.fill(); g.strokeStyle = '#6a7a84'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#4a5963'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('PLATEAU', TRAY.x, 424);
}

/** Les couloirs : tous les passages et cavités dessinés comme une seule forme, avec bords métalliques. Ce qu'on voit est exactement la zone permise. */
export function drawCourse(g, c, cur, tm) {
  const pass = (extra, col) => {
    g.strokeStyle = col; g.fillStyle = col; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const p of c.prims) { g.lineWidth = 2 * p.hw + extra; g.beginPath(); g.moveTo(p.ax, p.ay); g.lineTo(p.bx, p.by); g.stroke(); }
  };
  g.save();
  pass(10, '#00000044');           // ombre portée sur la peau
  pass(7, '#56626a');              // arête sombre du métal
  pass(4, '#e3ebf0');              // bord métallique brillant
  pass(0, '#33121c');              // fond du couloir
  pass(-10, '#431a26');            // reflet du fond
  for (const p of c.pieces) { const r = g.createRadialGradient(p.x, p.y, 2, p.x, p.y, p.r - 2); r.addColorStop(0, '#5e2a39'); r.addColorStop(1, '#431a26'); g.fillStyle = r; g.beginPath(); g.arc(p.x, p.y, p.r - 2, 0, 7); g.fill(); }
  g.restore();
  // chemin conseillé pour la prochaine pièce : pointillés qui défilent dans le sens du trajet
  if (cur != null && c.routes[cur]) {
    const pl = c.routes[cur].poly; g.save(); g.strokeStyle = '#ffd36bcc'; g.lineWidth = 2.5; g.setLineDash([2, 9]); g.lineDashOffset = -(tm * 22 % 11); g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); pl.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke(); g.restore();
  }
}

/** Une pièce, au repos dans sa cavité (taille s = 1 : environ 15 unités de rayon). */
export function drawPiece(g, key, x, y, s, tm) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#0006'; g.beginPath(); g.ellipse(2, 9, 12, 4, 0, 0, 7); g.fill();
  const im = OBJ[key];
  if (im && im.ok) {
    const k = key === 'coeur' ? 1 + .06 * Math.sin(tm * 6) : key === 'papillon' ? 1 + .05 * Math.sin(tm * 9) : 1;
    drawD(g, im, 0, -1, 36 * k, key === 'etoile' ? Math.sin(tm * 2) * .15 : key === 'poisson' ? Math.sin(tm * 7) * .12 : 0); g.restore(); return;
  }
  if (key === 'coeur') {
    const k = 1 + .06 * Math.sin(tm * 6); g.scale(k, k);
    g.fillStyle = '#e8283f'; g.beginPath(); g.moveTo(0, 12); g.bezierCurveTo(-18, -2, -12, -16, 0, -6); g.bezierCurveTo(12, -16, 18, -2, 0, 12); g.fill(); g.strokeStyle = '#8f1020'; g.lineWidth = 1.6; g.stroke();
    g.fillStyle = '#ffffff88'; g.beginPath(); g.ellipse(-6, -6, 3.5, 2.2, -.6, 0, 7); g.fill();
  } else if (key === 'os') {
    g.rotate(-.5); g.fillStyle = '#fbf3df'; g.strokeStyle = '#a89c80'; g.lineWidth = 1.5; rr(g, -11, -3.5, 22, 7, 3); g.fill(); g.stroke();
    for (const [bx, by] of [[-12, -4], [-12, 4], [12, -4], [12, 4]]) { g.beginPath(); g.arc(bx, by, 4.5, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = '#fbf3df'; rr(g, -11, -3, 22, 6, 3); g.fill();
  } else if (key === 'papillon') {
    const f = .55 + .45 * Math.abs(Math.sin(tm * 5));
    for (const s2 of [-1, 1]) {
      g.save(); g.scale(s2 * f, 1); g.fillStyle = '#ff9a3c'; g.strokeStyle = '#7a3a10'; g.lineWidth = 1.3;
      g.beginPath(); g.ellipse(8, -6, 9, 7, -.5, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#b05cf0'; g.beginPath(); g.ellipse(7, 7, 7, 5.5, .5, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#fff8'; g.beginPath(); g.arc(9, -7, 2.2, 0, 7); g.fill(); g.restore();
    }
    g.fillStyle = '#3a2a24'; g.beginPath(); g.ellipse(0, 0, 2.4, 9, 0, 0, 7); g.fill(); g.strokeStyle = '#3a2a24'; g.lineWidth = 1; g.beginPath(); g.moveTo(-1, -9); g.lineTo(-4, -14); g.moveTo(1, -9); g.lineTo(4, -14); g.stroke();
  } else if (key === 'poisson') {
    const w = Math.sin(tm * 7) * 2; g.fillStyle = '#ff7a1c'; g.strokeStyle = '#8a3a08'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(8, 0); g.lineTo(18, -8 + w); g.lineTo(18, 8 + w); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(-2, 0, 12, 8, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#ffd09a'; g.beginPath(); g.ellipse(-2, 3, 8, 3, 0, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(-8, -2, 2.8, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(-8.5, -2, 1.3, 0, 7); g.fill();
  } else if (key === 'cle') {
    g.rotate(-.7); g.fillStyle = '#ffc93c'; g.strokeStyle = '#8a6410'; g.lineWidth = 1.5; g.beginPath(); g.arc(-9, 0, 6, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#33121c'; g.beginPath(); g.arc(-9, 0, 2.2, 0, 7); g.fill();
    g.fillStyle = '#ffc93c'; rr(g, -4, -2, 18, 4, 1.5); g.fill(); g.stroke(); g.fillRect(8, 2, 3.5, 6); g.strokeRect(8, 2, 3.5, 6); g.fillRect(12.5, 2, 3, 4.5); g.strokeRect(12.5, 2, 3, 4.5);
  } else if (key === 'etoile') {
    g.rotate(Math.sin(tm * 2) * .15); g.fillStyle = '#ff7e5a'; g.strokeStyle = '#8f2f18'; g.lineWidth = 1.5; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 6 : 15; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffd1a8'; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 5; g.beginPath(); g.arc(Math.cos(a) * 7.5, Math.sin(a) * 7.5, 1.3, 0, 7); g.fill(); }
  }
  g.restore();
}

/** La pince vue de dessus, avec son ombre. (x,y) = la pointe, exactement le centre du cercle de contact. */
export function drawTweezers(g, x, y, o) {
  const body = (ox, oy, col, wide) => {
    g.strokeStyle = col; g.lineCap = 'round';
    g.lineWidth = wide ? 4.2 : 3.2; g.beginPath(); g.moveTo(x - 1.5 + ox, y + oy); g.lineTo(x + 9 + ox, y + 34 + oy); g.stroke();
    g.beginPath(); g.moveTo(x + 1.5 + ox, y + oy); g.lineTo(x + 19 + ox, y + 30 + oy); g.stroke();
    g.lineWidth = wide ? 11 : 9; g.beginPath(); g.moveTo(x + 14 + ox, y + 32 + oy); g.lineTo(x + 30 + ox, y + 86 + oy); g.stroke();
  };
  body(7, 10, '#00000055', true);
  body(0, 0, '#5d6b74', true); body(0, 0, '#cfd9df', false);
  g.strokeStyle = '#ffffffaa'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 13, y + 36); g.lineTo(x + 27, y + 80); g.stroke();
  // pointe : le cercle qui compte vraiment pour les contacts
  g.fillStyle = o.err ? '#ff3b55' : '#ffffffdd'; g.strokeStyle = o.err ? '#8f0f22' : '#233'; g.lineWidth = 1.6; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); g.stroke();
  if (o.grip > 0) { g.strokeStyle = '#2fe08a'; g.lineWidth = 3.5; g.beginPath(); g.arc(x, y, 11, -Math.PI / 2, -Math.PI / 2 + 6.2832 * Math.min(1, o.grip)); g.stroke(); }
}

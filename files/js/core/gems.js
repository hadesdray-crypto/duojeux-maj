// Boutons-bijoux : pierres précieuses taillées dessinées en vectoriel (canvas à la résolution exacte de l'écran, donc toujours nettes),
// sertissage cuivre et or, facettes, reflet, ombre portée. Une forme différente par pierre (utile pour les daltoniens).
// Utilisé par Simon à deux et le Jeu des couleurs. gemButton(nom, { wide, label, rest }) renvoie un <button> avec :
//   b.setLit(0..1, ms)  : la pierre s'illumine (halo, éclat) ; b.setPress(true/false) : bouton enfoncé ; b.redraw().
import { css } from './winfx.js';

css('gems', `.gem-btn{display:block;position:relative;width:100%;padding:0;border:0;margin:0;background:none;color:inherit;font:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;outline:0;transition:filter .15s}
.gem-btn canvas{display:block;width:100%;height:100%;pointer-events:none}
.gem-btn[disabled]{filter:saturate(.55) brightness(.75);pointer-events:none}`);

export const GEMS = {
  rubis: { nom: 'Rubis', forme: 'rond', c: ['#ffb3bf', '#e3142f', '#5e0415'], glow: '255,70,100' },
  emeraude: { nom: 'Émeraude', forme: 'triangle', c: ['#9dffc4', '#12b85c', '#04482a'], glow: '60,255,140' },
  saphir: { nom: 'Saphir', forme: 'carré', c: ['#a9d3ff', '#2062e8', '#091f66'], glow: '80,150,255' },
  topaze: { nom: 'Topaze', forme: 'losange', c: ['#fff6a8', '#f5b800', '#8a4f00'], glow: '255,210,60' },
};

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const rgb = (a, al = 1) => 'rgba(' + a.map(Math.round).join(',') + ',' + al + ')';
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

/** Sommets du contour de la pierre, centrés en (0,0), rayon ~1. */
function outline(shape) {
  if (shape === 'rond') return Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2 - Math.PI / 2; return [Math.cos(a), Math.sin(a)]; });
  if (shape === 'carré') { const s = .88, k = .3; return [[-s + k, -s], [s - k, -s], [s, -s + k], [s, s - k], [s - k, s], [-s + k, s], [-s, s - k], [-s, -s + k]]; }
  if (shape === 'triangle') { const t = .16, A = [0, -1.12], B = [1.08, .82], C = [-1.08, .82], L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; return [L(A, C), L(A, B), L(B, A), L(B, C), L(C, B), L(C, A)]; }
  const t = .14, A = [0, -1.12], B = [.84, 0], C = [0, 1.12], D = [-.84, 0], L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; // losange
  return [L(A, D), L(A, B), L(B, A), L(B, C), L(C, B), L(C, D), L(D, C), L(D, A)];
}
const poly = (g, pts) => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };

/** Dessine la pierre (centre cx,cy ; rayon r) dans l'état lit (0 = au repos, 1 = allumée). */
function drawGem(g, gem, cx, cy, r, lit) {
  const [L, M, D] = gem.c.map(hex), shape = gem.forme;
  const dim = .5 + .5 * lit, white = [255, 255, 255], black = [10, 6, 4];
  const tone = (t) => { let c = t < .5 ? mix(D, M, t * 2) : mix(M, L, (t - .5) * 2); c = mix(black, c, dim); return mix(c, white, .2 * lit * lit); };
  const out = outline(shape).map(p => [cx + p[0] * r, cy + p[1] * r]);
  const tbl = out.map(p => [cx + (p[0] - cx) * .52, cy + (p[1] - cy) * .52 - r * .02]);
  const n = out.length, light = -Math.PI * .75;
  // ombre portée de la pierre dans son logement
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = r * .18; g.shadowOffsetY = r * .07; poly(g, out); g.fillStyle = rgb(mix(black, M, dim * .6)); g.fill(); g.restore();
  // facettes de la couronne : chaque quadrilatère coupé en deux triangles, teinte selon l'angle par rapport à la lumière (haut gauche)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = Math.atan2((out[i][1] + out[j][1]) / 2 - cy, (out[i][0] + out[j][0]) / 2 - cx), t = (Math.cos(a - light) + 1) / 2, tt = Math.pow(t, 1.15);
    g.beginPath(); g.moveTo(out[i][0], out[i][1]); g.lineTo(out[j][0], out[j][1]); g.lineTo(tbl[j][0], tbl[j][1]); g.closePath(); g.fillStyle = rgb(tone(Math.min(1, tt * .92 + .06))); g.fill();
    g.beginPath(); g.moveTo(out[i][0], out[i][1]); g.lineTo(tbl[j][0], tbl[j][1]); g.lineTo(tbl[i][0], tbl[i][1]); g.closePath(); g.fillStyle = rgb(tone(Math.max(0, Math.min(1, tt * .8 + (i % 2 ? .02 : .16))))); g.fill();
  }
  // table (face plane du dessus) : dégradé du clair au foncé
  const tg = g.createLinearGradient(cx - r * .5, cy - r * .55, cx + r * .5, cy + r * .5);
  tg.addColorStop(0, rgb(tone(.92))); tg.addColorStop(.5, rgb(tone(.58))); tg.addColorStop(1, rgb(tone(.22)));
  poly(g, tbl); g.fillStyle = tg; g.fill();
  // arêtes nettes
  g.lineJoin = 'round'; g.lineWidth = Math.max(1, r * .018); g.strokeStyle = shape === 'rond' ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.34)';
  for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(out[i][0], out[i][1]); g.lineTo(tbl[i][0], tbl[i][1]); g.stroke(); }
  poly(g, tbl); g.stroke();
  g.lineWidth = Math.max(1.2, r * .035); g.strokeStyle = rgb(mix(D, black, .55), .95); poly(g, out); g.stroke();
  // reflets : bande claire sur la table, petit éclat, et étoile quand la pierre est allumée
  g.save(); poly(g, tbl); g.clip();
  const sg = g.createLinearGradient(cx - r * .5, cy - r * .5, cx + r * .05, cy + r * .1); sg.addColorStop(0, 'rgba(255,255,255,' + (.7 + .2 * lit) + ')'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sg; g.beginPath(); g.moveTo(cx - r * .55, cy - r * .55); g.lineTo(cx + r * .12, cy - r * .55); g.lineTo(cx - r * .38, cy + r * .12); g.lineTo(cx - r * .55, cy + r * .12); g.closePath(); g.fill(); g.restore();
  const sx = cx - r * .34, sy = cy - r * .36, sr = r * (.07 + .05 * lit);
  g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(sx, sy, sr, 0, 7); g.fill();
  if (lit > .35) { const k = r * (.2 + .22 * lit); g.fillStyle = 'rgba(255,255,255,' + (.5 + .45 * lit) + ')'; g.beginPath(); g.moveTo(sx, sy - k); g.quadraticCurveTo(sx, sy, sx + k, sy); g.quadraticCurveTo(sx, sy, sx, sy + k); g.quadraticCurveTo(sx, sy, sx - k, sy); g.quadraticCurveTo(sx, sy, sx, sy - k); g.fill(); }
  // petite gravure de la forme au centre (daltoniens), très discrète
  g.save(); g.translate(cx + r * .06, cy + r * .08); g.scale(.2, .2); g.lineWidth = r * .02 / .2; g.strokeStyle = 'rgba(0,0,0,.28)'; poly(g, outline(shape).map(p => [p[0] * r, p[1] * r])); g.stroke(); g.restore();
}

/** Dessine tout le bouton : sertissage cuivre et or, logement sombre, halo, pierre, nom gravé (mode large). */
export function drawButton(g, W, H, gem, o) {
  const lit = o.lit, press = o.press ? 1 : 0, wide = !!o.label, m = Math.max(4, Math.min(W, H) * .035), dy = press * Math.max(2, H * .018);
  const x = m, y = m + dy, w = W - 2 * m, h = H - 2 * m - Math.max(3, H * .02), R = Math.min(w, h) * (wide ? .26 : .2);
  g.clearRect(0, 0, W, H);
  const black = [10, 6, 4], M = hex(gem.c[1]);
  // ombre portée (plus courte quand on appuie)
  g.save(); g.shadowColor = 'rgba(0,0,0,' + (press ? .45 : .65) + ')'; g.shadowBlur = H * (press ? .03 : .06); g.shadowOffsetY = H * (press ? .012 : .035); rr(g, x, y, w, h, R); g.fillStyle = '#6b3a14'; g.fill(); g.restore();
  // cadre en cuivre
  let gr = g.createLinearGradient(x, y, x + w * .3, y + h); gr.addColorStop(0, '#f6c28a'); gr.addColorStop(.25, '#c97c3a'); gr.addColorStop(.6, '#8a4a1c'); gr.addColorStop(1, '#5a2d0f');
  rr(g, x, y, w, h, R); g.fillStyle = gr; g.fill();
  g.lineWidth = 1.5; g.strokeStyle = 'rgba(255,230,190,.65)'; rr(g, x + .75, y + .75, w - 1.5, h - 1.5, R); g.stroke();
  // liseré d'or
  const i1 = Math.min(w, h) * .07; gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#fff1a6'); gr.addColorStop(.35, '#d9a521'); gr.addColorStop(.7, '#a87412'); gr.addColorStop(1, '#f1cf62');
  rr(g, x + i1, y + i1, w - 2 * i1, h - 2 * i1, R * .78); g.lineWidth = Math.max(2, Math.min(w, h) * .028); g.strokeStyle = gr; g.stroke();
  // logement sombre (velours)
  const i2 = i1 + Math.min(w, h) * .045, ix = x + i2, iy = y + i2, iw = w - 2 * i2, ih = h - 2 * i2, ir = R * .62;
  g.save(); rr(g, ix, iy, iw, ih, ir); g.clip();
  const bg = g.createRadialGradient(ix + iw * (wide ? .27 : .5), iy + ih * .42, 2, ix + iw * (wide ? .27 : .5), iy + ih * .5, Math.max(iw * (wide ? .6 : .75), ih * .75)); bg.addColorStop(0, rgb(mix(black, M, .22 + .3 * lit))); bg.addColorStop(1, '#0b0705'); g.fillStyle = bg; g.fillRect(ix, iy, iw, ih);
  g.restore();
  g.lineWidth = Math.max(2, Math.min(w, h) * .02); g.strokeStyle = 'rgba(0,0,0,.75)'; rr(g, ix, iy, iw, ih, ir); g.stroke();
  // rivets aux quatre coins
  const rv = Math.min(w, h) * .03, off = i1 * .52;
  [[x + off, y + off], [x + w - off, y + off], [x + off, y + h - off], [x + w - off, y + h - off]].forEach(([px, py]) => { const q = g.createRadialGradient(px - rv * .3, py - rv * .3, 0, px, py, rv * 1.1); q.addColorStop(0, '#ffe7b8'); q.addColorStop(1, '#6b3a14'); g.fillStyle = q; g.beginPath(); g.arc(px, py, rv, 0, 7); g.fill(); });
  // pierre
  const gcx = wide ? ix + ih * .62 : x + w / 2, gcy = iy + ih / 2, gr0 = (wide ? ih : Math.min(iw, ih)) * (gem.forme === 'rond' ? .43 : .4) * (press ? .96 : 1);
  if (lit > .02) { g.save(); rr(g, ix, iy, iw, ih, ir); g.clip(); const hr = gr0 * (1.5 + .5 * lit), hg = g.createRadialGradient(gcx, gcy, gr0 * .3, gcx, gcy, hr); hg.addColorStop(0, 'rgba(' + gem.glow + ',' + (.85 * lit) + ')'); hg.addColorStop(.5, 'rgba(' + gem.glow + ',' + (.35 * lit) + ')'); hg.addColorStop(1, 'rgba(' + gem.glow + ',0)'); g.fillStyle = hg; g.fillRect(ix, iy, iw, ih); g.restore(); }
  drawGem(g, gem, gcx, gcy, gr0, lit);
  if (wide) {
    const tx = gcx + gr0 * 1.35, tw = ix + iw - tx - ih * .1; let fs = ih * .36; g.font = '800 ' + fs + 'px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; while (g.measureText(o.label).width > tw && fs > 8) { fs -= 1; g.font = '800 ' + fs + 'px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; }
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = 'rgba(0,0,0,.8)'; g.fillText(o.label, tx + 1, gcy + 1.5);
    const tg2 = g.createLinearGradient(0, gcy - fs / 2, 0, gcy + fs / 2); tg2.addColorStop(0, '#fff3b8'); tg2.addColorStop(1, '#d9a521'); g.fillStyle = tg2; g.fillText(o.label, tx, gcy);
  }
  // reflet de verre sur le haut du bouton quand il est enfoncé : léger assombrissement
  if (press) { rr(g, x, y, w, h, R); g.fillStyle = 'rgba(0,0,0,.12)'; g.fill(); }
}

/** Crée un bouton-bijou. nom : rubis, emeraude, saphir, topaze. opts : { label (mode large, pierre à gauche + nom), rest (éclat au repos 0..1) }. */
export function gemButton(nom, opts = {}) {
  const gem = GEMS[nom], wide = !!opts.label, b = document.createElement('button'), cv = document.createElement('canvas');
  b.type = 'button'; b.className = 'gem-btn'; b.style.aspectRatio = wide ? '2.1 / 1' : '1 / 1'; b.append(cv);
  b.rest = opts.rest == null ? .2 : opts.rest; b.lit = b.rest; b.pressed = false; b.gem = gem;
  let tw = 0, W = 0, H = 0, dpr = 0;
  b.redraw = () => {
    const w = cv.clientWidth, h = cv.clientHeight, d = Math.max(1, window.devicePixelRatio || 1); if (!w || !h) return;
    if (w !== W || h !== H || d !== dpr) { W = w; H = h; dpr = d; cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const g = cv.getContext('2d'); g.setTransform(cv.width / w, 0, 0, cv.height / h, 0, 0); drawButton(g, w, h, gem, { lit: b.lit, press: b.pressed, label: opts.label });
  };
  b.setLit = (v, ms = 0) => { cancelAnimationFrame(tw); if (!ms) { b.lit = v; b.redraw(); return; } const a = b.lit, t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / ms); b.lit = a + (v - a) * k; b.redraw(); if (k < 1) tw = requestAnimationFrame(f); }; tw = requestAnimationFrame(f); };
  b.setPress = p => { b.pressed = !!p; b.redraw(); };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => b.redraw()).observe(b); else setTimeout(b.redraw, 50);
  return b;
}

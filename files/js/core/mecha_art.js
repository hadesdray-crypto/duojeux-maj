// Mécha du désert : tous les dessins (vue de dessus STRICTE : on regarde le désert exactement du ciel, lumière en haut à gauche).
// Tout est dessiné par le code (cuivre et laiton peints, rivets, ombres). Images facultatives : si www/img/mecha/<nom>.webp existe, elle remplace le dessin
// (vue de dessus) ; avec VIEW = 'plongee', c'est www/img/mecha_plongee/<nom>.webp qui est cherché. Les noms sont les mêmes dans les deux dossiers.
export const VIEW = 'dessus';                         // réglage caché : 'dessus' (par défaut) ou 'plongee'
export const W = 360, H = 520, MY = 368, DOCK = 430, LY = 482, FTOP = 48;
export const FX = 40, EX = 320;                       // où le chargeur s'arrête pour la forge (bout gauche du quai) et l'établi (bout droit)
const NAMES = ['mecha_repos', 'mecha_marche1', 'mecha_marche2', 'mecha_tir', 'mecha_abime', 'mecha_bouclier', 'chargeur_debout', 'chargeur_course1', 'chargeur_course2', 'chargeur_porte', 'chargeur_charge',
  'caisse_obus', 'caisse_explosif', 'caisse_reparation', 'caisse_bouclier', 'obus', 'obus_explosif', 'ennemi_sabre', 'ennemi_tromblon', 'ennemi_scorpion', 'ennemi_crabe', 'ennemi_ver', 'ennemi_cheval',
  'ennemi_dirigeable', 'ennemi_golem', 'boss_capitaine', 'boss_kraken', 'fx_explosion', 'fx_impact', 'fx_vapeur', 'fx_bouclier', 'fx_reparation', 'sable', 'rocher1', 'rocher2', 'rocher3', 'epave', 'quai'];
const IMG = {};
let started = false;
/** Lance (une seule fois) le chargement facultatif des images : celles qui n'existent pas sont simplement ignorées. */
export function loadImages() {
  if (started) return; started = true;
  const dir = VIEW === 'plongee' ? 'img/mecha_plongee/' : 'img/mecha/';
  for (const n of NAMES) { const i = new Image(); i.onload = () => { IMG[n] = i; }; i.onerror = () => {}; i.src = dir + n + '.webp'; }
}
/** Dessine l'image n (centrée en x,y, largeur w, hauteur h, tournée de rot) si elle existe ; renvoie vrai si c'est fait. */
export function sprite(g, n, x, y, w, h, rot = 0) {
  const i = IMG[n]; if (!i) return false; if (!h) h = w * i.naturalHeight / i.naturalWidth;
  g.save(); g.translate(x, y); if (rot) g.rotate(rot); g.drawImage(i, -w / 2, -h / 2, w, h); g.restore(); return true;
}
/** Dessine l'image n à l'échelle k (1 = taille d'origine), centrée ; renvoie vrai si elle existe. */
export function spriteK(g, n, x, y, k, rot = 0) { const i = IMG[n]; return !!i && sprite(g, n, x, y, i.naturalWidth * k, i.naturalHeight * k, rot); }
export const hasImg = n => !!IMG[n];

/* ---------- petits outils de dessin ---------- */
const TAU = Math.PI * 2;
const ell = (g, x, y, rx, ry, fill, stroke, lw, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); } };
const rr = (g, x, y, w, h, r, fill, stroke, lw) => {
  r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
};
/** Dégradé rond avec reflet en haut à gauche : c0 clair, c1 moyen, c2 sombre. */
const ball = (g, x, y, r, c0, c1, c2) => { const q = g.createRadialGradient(x - r * .38, y - r * .38, r * .08, x, y, r * 1.05); q.addColorStop(0, c0); q.addColorStop(.5, c1); q.addColorStop(1, c2); return q; };
const COP = ['#f4be82', '#b87333', '#5e3210'], BRA = ['#fff0b0', '#d9b04a', '#7a5a14'], STE = ['#c9d0d6', '#7d8790', '#3a4249'], DRK = '#2a170a';
const rivet = (g, x, y, r = 1.5) => { ell(g, x, y, r, r, '#f6dca0'); ell(g, x + .4, y + .5, r * .6, r * .6, '#7a4a1a'); };
const shadow = (g, x, y, rx, ry, a = .3, rot = 0) => ell(g, x, y, rx, ry, 'rgba(70,40,10,' + a + ')', null, 0, rot);
const rnd32 = seed => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };

/* ---------- le sable : un grand carreau dessiné une fois (dunes, rides, rochers, épave) puis déroulé doucement vers le bas ---------- */
let SAND = null;
function buildSand() {
  const c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2; const g = c.getContext('2d'); g.scale(2, 2); const R = rnd32(7);
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#e6c88c'); gr.addColorStop(.5, '#dcba78'); gr.addColorStop(1, '#d3ae6c'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const wrap = f => { f(0); f(-H); f(H); };
  for (let i = 0; i < 520; i++) { const x = R() * W, y = R() * H; g.fillStyle = R() < .5 ? 'rgba(255,245,215,.35)' : 'rgba(150,100,40,.22)'; g.fillRect(x, y, 1.2, 1.2); }
  // dunes : crêtes courbes, côté éclairé (haut gauche) clair, côté ombré foncé
  const dunes = []; for (let i = 0; i < 9; i++) dunes.push({ x: R() * W, y: i * H / 9 + R() * 30, len: 90 + R() * 120, bend: (R() - .5) * 50, ang: -.25 + R() * .5 });
  for (const d of dunes) wrap(oy => {
    const p = (dx, dy) => { g.beginPath(); const x0 = d.x - d.len / 2, x1 = d.x + d.len / 2, yy = d.y + oy; g.moveTo(x0 + dx, yy + dy); g.bezierCurveTo(x0 + d.len * .3 + dx, yy + d.bend + dy, x0 + d.len * .7 + dx, yy - d.bend + dy, x1 + dx, yy + d.ang * 60 + dy); };
    g.lineCap = 'round'; p(4, 6); g.strokeStyle = 'rgba(140,92,34,.20)'; g.lineWidth = 16; g.stroke();
    p(0, 0); g.strokeStyle = 'rgba(205,160,92,.55)'; g.lineWidth = 11; g.stroke(); p(-2, -3); g.strokeStyle = 'rgba(255,240,200,.45)'; g.lineWidth = 5; g.stroke();
  });
  // rides de vent
  for (let i = 0; i < 34; i++) { const x = R() * W, y = R() * H, l = 30 + R() * 50; wrap(oy => { g.beginPath(); g.moveTo(x, y + oy); g.quadraticCurveTo(x + l / 2, y + oy + (R() - .5) * 8, x + l, y + oy + 1); g.strokeStyle = 'rgba(150,100,40,.16)'; g.lineWidth = 1; g.stroke(); }); }
  // rochers vus de dessus (polygones irréguliers, ombre en bas à droite) près des bords
  const rock = (x, y, r, v) => wrap(oy => {
    const pts = []; const n = 9; for (let i = 0; i < n; i++) { const a = i / n * TAU, k = .78 + R() * .4; pts.push([x + Math.cos(a) * r * k, y + oy + Math.sin(a) * r * k * (.8 + v * .1)]); }
    const path = () => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
    g.save(); g.translate(r * .35, r * .45); path(); g.fillStyle = 'rgba(90,55,20,.30)'; g.fill(); g.restore();
    path(); const q = g.createRadialGradient(x - r * .4, y + oy - r * .4, 2, x, y + oy, r * 1.2); q.addColorStop(0, '#b7a089'); q.addColorStop(.6, '#8a7461'); q.addColorStop(1, '#5d4b3c'); g.fillStyle = q; g.fill(); g.strokeStyle = '#4a3a2c'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.moveTo(x - r * .3, y + oy - r * .1); g.lineTo(x + r * .1, y + oy + r * .3); g.strokeStyle = 'rgba(60,45,30,.5)'; g.stroke();
  });
  rock(22, 150, 14, 1); rock(338, 90, 16, 2); rock(330, 270, 12, 0); rock(18, 330, 18, 2); rock(344, 400, 14, 1); rock(60, 60, 9, 0); rock(300, 190, 7, 1); rock(40, 235, 8, 2);
  // épave de bateau échoué vue de dessus (côte, au bord gauche)
  wrap(oy => {
    const x = 36, y = 440 + oy; g.save(); g.translate(x, y); g.rotate(.5);
    g.beginPath(); g.moveTo(-34, 0); g.quadraticCurveTo(-12, -16, 28, -8); g.lineTo(40, 0); g.lineTo(28, 8); g.quadraticCurveTo(-12, 16, -34, 0); g.closePath();
    g.fillStyle = 'rgba(70,40,10,.3)'; g.save(); g.translate(5, 6); g.fill(); g.restore(); g.fillStyle = '#7a5230'; g.fill(); g.strokeStyle = '#3d2610'; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = '#4b2f14'; g.lineWidth = 1.5; for (let i = -24; i < 30; i += 9) { g.beginPath(); g.moveTo(i, -9 + Math.abs(i) * .05); g.lineTo(i, 9 - Math.abs(i) * .05); g.stroke(); }
    g.beginPath(); g.moveTo(-34, 0); g.lineTo(38, 0); g.stroke(); g.restore();
  });
  // quelques buissons secs et pierres
  for (let i = 0; i < 12; i++) { const x = R() < .5 ? 8 + R() * 50 : 300 + R() * 50, y = R() * H; wrap(oy => { ell(g, x, y + oy, 3 + R() * 3, 2 + R() * 2, '#9a8a55', null); }); }
  return c;
}
export function drawSand(g, t) {
  if (IMG.sable) {                                              // vos images : carreau de sable raccordable qui défile, rochers et épave sur les bords
    const off = (t * 9) % (IMG.patH || 153); g.save(); g.translate(0, off); if (!IMG.pat) { const c = document.createElement('canvas'), w = IMG.sable.naturalWidth - 8, h = IMG.sable.naturalHeight - 8, q = c.getContext('2d'); c.width = w * 2; c.height = h * 2;   // carreau en miroir : jamais de raccord visible
      for (const [mx, my] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { q.save(); q.translate(mx ? w * 2 : 0, my ? h * 2 : 0); q.scale(mx ? -1 : 1, my ? -1 : 1); q.drawImage(IMG.sable, 4, 4, w, h, 0, 0, w, h); q.restore(); }
      IMG.pat = g.createPattern(c, 'repeat'); IMG.patH = h * 2; } g.fillStyle = IMG.pat; g.fillRect(0, -200, W, H + 200); g.restore();
    const o2 = (t * 9), place = (n, x, y0, k) => { const yy = ((y0 + o2) % (H + 140)) - 70; spriteK(g, n, x, yy, k); };
    place('rocher1', 34, 170, .5); place('rocher1', 336, 40, .42); place('rocher1', 330, 330, .55); place('rocher1', 26, 380, .38); place('epave', 52, 520, .6); place('rocher1', 312, 560, .4);
    return;
  }
  if (!SAND) SAND = buildSand();
  const off = (t * 9) % H; g.drawImage(SAND, 0, off, W, H); g.drawImage(SAND, 0, off - H, W, H);
}

/* ---------- le quai de chargement (bois et cuivre, vu de dessus) et la trappe d'ascenseur sous le mécha ---------- */
export function drawDock(g, t, mx, load) {
  const y0 = DOCK, qi = IMG.quai;
  g.fillStyle = 'rgba(70,40,10,.32)'; g.fillRect(0, y0 - 5, W, 8);                        // ombre portée sur le sable
  const wd = g.createLinearGradient(0, y0, 0, H); wd.addColorStop(0, '#9a6a36'); wd.addColorStop(1, '#6e4521'); g.fillStyle = wd; g.fillRect(0, y0, W, H - y0);
  for (let y = y0 + 8; y < H; y += 10) { g.fillStyle = 'rgba(40,22,8,.45)'; g.fillRect(0, y, W, 1.4); g.fillStyle = 'rgba(255,220,160,.12)'; g.fillRect(0, y + 1.4, W, 1); }
  for (let y = y0, k = 0; y < H; y += 10, k++) for (let x = (k % 2) * 40 + 12; x < W; x += 80) { g.fillStyle = 'rgba(40,22,8,.5)'; g.fillRect(x, y, 1.4, 10); ell(g, x + 6, y + 5, 1, 1, '#2a170a'); }
  rr(g, 0, y0 - 2, W, 8, 2, ball(g, 180, y0, 200, ...COP), '#3d2108', 1.2); for (let x = 8; x < W; x += 22) rivet(g, x, y0 + 2, 1.6);   // bordure de cuivre
  // bittes d'amarrage et cordages
  for (const x of [72]) { ell(g, x + 3, y0 + 18, 8, 8, 'rgba(40,22,8,.4)'); ell(g, x, y0 + 15, 8, 8, ball(g, x, y0 + 15, 8, ...STE), '#222', 1); ell(g, x, y0 + 15, 4, 4, '#555'); }
  g.strokeStyle = '#c9a76a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(72, y0 + 23); g.bezierCurveTo(100, y0 + 38, 110, y0 + 22, 140, y0 + 30); g.stroke();
  g.strokeStyle = 'rgba(90,60,20,.7)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.stroke(); g.setLineDash([]);
  // lampes à pétrole
  for (const x of [86, 274]) { ell(g, x, H - 14, 9, 9, 'rgba(255,200,90,.18)'); ell(g, x, H - 14, 4.5, 4.5, ball(g, x, H - 14, 5, ...BRA), '#3d2108', 1); ell(g, x, H - 14, 2, 2, '#fff6c8'); }
  // rails de l'ascenseur : du mécha jusqu'à la trappe
  const gx = Math.round(mx);
  if (qi) { g.fillStyle = 'rgba(40,22,8,.3)'; g.fillRect(gx - 17, MY + 36, 38, y0 - MY - 34); for (const dx of [-13, 13]) { g.fillStyle = '#4a4f55'; g.fillRect(gx + dx - 2, MY + 38, 4, y0 - MY - 36); g.fillStyle = '#aab3ba'; g.fillRect(gx + dx - 2, MY + 38, 1.5, y0 - MY - 36); } g.fillStyle = '#6a4a22'; for (let y = MY + 44; y < y0 - 2; y += 9) g.fillRect(gx - 13, y, 26, 2.5);
    g.fillStyle = 'rgba(30,16,6,.4)'; g.fillRect(gx - 40, y0 + 4, 86, 90); spriteK(g, 'quai', gx, y0 + 42, .66);
    for (let i = 0; i < 3; i++) { const p = (t * .6 + i / 3) % 1; g.globalAlpha = (1 - p) * .3 * (.6 + (load || 0)); ell(g, gx - 8 + i * 8, y0 + 40 - p * 16, 5 + p * 7, 4 + p * 6, '#fff'); } g.globalAlpha = 1; return; }
  g.fillStyle = 'rgba(40,22,8,.35)'; g.fillRect(gx - 17, MY + 36, 38, y0 - MY - 34);
  for (const dx of [-13, 13]) { g.fillStyle = '#4a4f55'; g.fillRect(gx + dx - 2, MY + 38, 4, y0 - MY - 36); g.fillStyle = '#aab3ba'; g.fillRect(gx + dx - 2, MY + 38, 1.5, y0 - MY - 36); }
  g.fillStyle = '#6a4a22'; for (let y = MY + 44; y < y0 - 2; y += 9) g.fillRect(gx - 13, y, 26, 2.5);
  // la trappe : cadre en laiton, grille d'acier, vapeur chaude qui sort
  rr(g, gx - 25, y0 + 4, 50, 34, 5, 'rgba(40,22,8,.4)'); rr(g, gx - 27, y0 + 2, 54, 34, 5, ball(g, gx, y0 + 18, 34, ...BRA), '#3d2108', 1.5);
  rr(g, gx - 21, y0 + 7, 42, 24, 3, '#1f1a16'); for (let i = -17; i <= 17; i += 6) { g.fillStyle = '#6a7078'; g.fillRect(gx + i, y0 + 8, 2.6, 22); }
  g.fillStyle = 'rgba(255,170,60,' + (.22 + .1 * Math.sin(t * 5) + (load || 0) * .4) + ')'; g.fillRect(gx - 21, y0 + 7, 42, 24);
  for (const dx of [-24, 24]) for (const dy of [5, 33]) rivet(g, gx + dx, y0 + dy, 1.6);
  for (let i = 0; i < 3; i++) { const p = (t * .6 + i / 3) % 1; g.globalAlpha = (1 - p) * .35; ell(g, gx - 8 + i * 8, y0 + 8 - p * 14, 5 + p * 7, 4 + p * 6, '#fff'); } g.globalAlpha = 1;
}

/* ---------- le mécha : vu de dessus, avant vers le haut. Épaules rondes, cheminées et chaudière derrière, canon à obus devant ---------- */
export function drawMech(g, x, y, o = {}) {
  const pose = o.shield && !o.hurt && IMG.mecha_bouclier ? 'bouclier' : o.hurt ? 'abime' : o.fire > .3 ? 'tir' : o.walk ? (Math.sin(o.ph) > 0 ? 'marche1' : 'marche2') : 'repos';
  const mi = IMG['mecha_' + pose] || IMG.mecha_repos;
  if (mi) {                                                    // vos images : toutes les poses à la même échelle, alignées par le bas des pieds et le centre (bouche du canon en haut au centre)
    const k = pose === 'bouclier' ? .36 : .33, bot = y + 50 + (o.shake || 0);
    ell(g, x + 7, y + 10, 24, 40, 'rgba(70,40,10,.20)');
    g.drawImage(mi, x - mi.naturalWidth * k / 2, bot - mi.naturalHeight * k, mi.naturalWidth * k, mi.naturalHeight * k); return;
  }
  const k = .86, ph = o.ph || 0, sw = o.walk ? Math.sin(ph) : 0, rec = (o.fire || 0) * 6, ov = o.ov > 0, dmg = o.hull != null && o.hull <= 3;
  g.save(); g.translate(x, y + (o.shake || 0)); g.scale(k, k);
  shadow(g, 9, 13, 44, 54, .30);
  // jambes : deux grands pieds de fer sous le corps, un pas en avant, un pas en arrière
  for (const s of [-1, 1]) { const fy = 18 - s * sw * 9; rr(g, s * 22 - 11, fy - 17, 22, 34, 5, ball(g, s * 22, fy, 20, ...STE), '#20262b', 1.4); for (let i = -10; i <= 10; i += 6) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(s * 22 - 10, fy + i, 20, 1.5); } rivet(g, s * 22 - 7, fy - 12); rivet(g, s * 22 + 7, fy - 12); }
  // chaudière : gros ballon de cuivre derrière, bandes rivetées, cadran de pression au centre
  ell(g, 0, 22, 27, 25, ball(g, 0, 22, 27, ...(ov ? ['#ffb090', '#d44a2a', '#5e1608'] : dmg ? ['#c89a70', '#8a5a2a', '#3a2010'] : COP)), '#3d2108', 1.6);
  for (const r of [21, 15]) { ell(g, 0, 22, r, r * .93, null, 'rgba(60,30,8,.55)', 1.6); }
  for (let a = 0; a < TAU; a += TAU / 10) rivet(g, Math.cos(a) * 24, 22 + Math.sin(a) * 22, 1.5);
  ell(g, 0, 22, 8.5, 8.5, ball(g, 0, 22, 9, ...BRA), '#3d2108', 1.2); ell(g, 0, 22, 6, 6, '#f5ecd2', '#5a3a14', .8);
  const heat = Math.max(0, Math.min(1, o.heat || 0)), ang = -2.4 + heat * 2.7; g.strokeStyle = heat > .75 ? '#c62018' : '#222'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 22); g.lineTo(Math.cos(ang) * 5.5, 22 + Math.sin(ang) * 5.5); g.stroke();
  // cheminées : deux tuyaux ronds sur le dos (la fumée est ajoutée par le jeu)
  for (const s of [-1, 1]) { ell(g, s * 19 + 2, 41, 8, 8, 'rgba(40,22,8,.35)'); ell(g, s * 19, 38, 8, 8, ball(g, s * 19, 38, 8, ...STE), '#20262b', 1.3); ell(g, s * 19, 38, 5, 5, ov ? '#ff7a30' : '#14100c'); ell(g, s * 19, 38, 5, 5, null, '#d9b04a', 1.4); }
  // bras et épaulières
  for (const s of [-1, 1]) {
    rr(g, s * 36 - 6, -34 + s * sw * 2, 12, 32, 5, ball(g, s * 36, -18, 20, ...STE), '#20262b', 1.2);
    ell(g, s * 33, -6 + s * sw * 2, 16, 16, ball(g, s * 33, -6, 16, ...(dmg ? ['#d0a070', '#9a6a30', '#3a2010'] : COP)), '#3d2108', 1.6); ell(g, s * 33, -6 + s * sw * 2, 9, 9, null, 'rgba(60,30,8,.6)', 1.3);
    for (let a = .3; a < TAU; a += TAU / 6) rivet(g, s * 33 + Math.cos(a) * 12.5, -6 + s * sw * 2 + Math.sin(a) * 12.5, 1.3);
    rr(g, s * 36 - 8, -44 + s * sw * 2, 16, 12, 4, ball(g, s * 36, -40, 12, ...BRA), '#3d2108', 1.2);       // poing
  }
  // canon à obus au centre devant : culasse en laiton, long tube d'acier, bouche renforcée
  const bar = [o.twin ? -8 : 0].concat(o.twin ? [8] : []);
  for (const bx of bar) {
    const by = -rec;
    rr(g, bx - 3, by - 52, 12, 44, 3, 'rgba(40,22,8,.3)');
    const q = g.createLinearGradient(bx - 6, 0, bx + 6, 0); q.addColorStop(0, '#e8edf0'); q.addColorStop(.35, '#8d979f'); q.addColorStop(1, '#30383e'); rr(g, bx - 5.5, by - 54, 11, 46, 3, q, '#1b2024', 1.2);
    rr(g, bx - 8, by - 57, 16, 9, 3, ball(g, bx, by - 53, 9, ...BRA), '#3d2108', 1.3); ell(g, bx, by - 57, 4, 2, '#0c0806');
    for (const yy of [-30, -18]) { g.fillStyle = '#d9b04a'; g.fillRect(bx - 6.5, by + yy, 13, 2.6); }
  }
  ell(g, 0, -6, 14, 13, ball(g, 0, -6, 14, ...BRA), '#3d2108', 1.6); for (let a = .5; a < TAU; a += TAU / 5) rivet(g, Math.cos(a) * 10.5, -6 + Math.sin(a) * 10, 1.2);
  // casque du pilote : petit dôme avec la fente de la visière qui regarde vers le haut
  ell(g, 0, 4, 10, 9, ball(g, 0, 4, 10, ...COP), '#3d2108', 1.4); g.beginPath(); g.ellipse(0, 0, 7, 2.8, 0, Math.PI, 0); g.fillStyle = ov ? '#ff5030' : '#ffd070'; g.fill(); g.strokeStyle = '#3d2108'; g.lineWidth = 1; g.stroke();
  if (dmg) { g.strokeStyle = 'rgba(20,10,4,.85)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-40, -14); g.lineTo(-33, -6); g.lineTo(-37, 2); g.moveTo(28, -10); g.lineTo(34, -2); g.lineTo(30, 6); g.moveTo(-8, 18); g.lineTo(0, 24); g.lineTo(-4, 32); g.stroke(); }
  g.restore();
}

/* ---------- le chargeur : petit mousse vu de dessus, bandana rouge, qui regarde dans le sens où il court ---------- */
export function drawLoader(g, x, y, o = {}) {
  if (IMG.chargeur_course1) {                                    // vos images : le mousse vu de dos qui monte vers le mécha
    const pose = o.loading && o.carry ? 'charge' : o.carry ? 'porte' : (o.run ? (Math.sin(o.ph) > 0 ? 'course1' : 'course2') : 'course1');
    shadow(g, x + 3, y + 5, 11, 8, .3); g.save(); g.translate(x, y); g.rotate((o.face || 0) * .3); const i = IMG['chargeur_' + pose] || IMG.chargeur_course1, k = .37, hh = i.naturalHeight * k;
    g.drawImage(i, -i.naturalWidth * k / 2, -(o.carry ? hh * .62 : hh * .5), i.naturalWidth * k, hh); g.restore(); return;
  }
  const pose = o.carry ? 'porte' : o.run ? (Math.sin(o.ph) > 0 ? 'course1' : 'course2') : 'debout';
  if (sprite(g, 'chargeur_' + pose, x, y, 40, 40)) return;
  const face = o.face || 0, sw = o.run ? Math.sin(o.ph) : 0;
  g.save(); g.translate(x, y); shadow(g, 3, 4, 12, 10, .3); g.rotate(face);
  for (const s of [-1, 1]) ell(g, s * 4.5, 8 + s * sw * 4, 3.4, 5, '#2b2118', '#120c08', .8);                           // pieds
  ell(g, 0, 1, 11, 7.5, '#e8e0d0', '#3a3026', 1);                                                                      // marinière
  g.save(); g.beginPath(); g.ellipse(0, 1, 11, 7.5, 0, 0, TAU); g.clip(); g.fillStyle = '#2a4a8a'; for (let yy = -6; yy < 9; yy += 4.6) g.fillRect(-12, yy, 24, 2.2); g.restore();
  if (!o.carry) for (const s of [-1, 1]) { rr(g, s * 10.5 - 2.4, -4 - s * sw * 3, 4.8, 9, 2.4, '#e8e0d0', '#3a3026', .8); ell(g, s * 10.5, -6 - s * sw * 3, 2.6, 2.6, '#e8b890'); }   // bras et mains
  ell(g, 0, -1, 6.8, 6.4, ball(g, 0, -1, 7, '#f6d0a8', '#e0a878', '#a8703c'), '#5a3a1a', 1);                            // tête
  g.beginPath(); g.ellipse(0, -1, 6.9, 6.5, 0, Math.PI * 1.02, Math.PI * 2.0); g.fillStyle = '#c4281c'; g.fill(); g.strokeStyle = '#6a120c'; g.lineWidth = 1; g.stroke();   // bandana
  g.beginPath(); g.moveTo(-2, 5); g.lineTo(2, 5); g.lineTo(5, 10); g.lineTo(0, 8); g.lineTo(-5, 10); g.closePath(); g.fillStyle = '#c4281c'; g.fill();                       // nœud
  ell(g, -6.5, 0, 1.2, 1.2, '#e0b040');                                                                                 // boucle d'oreille
  if (o.carry) { g.save(); g.translate(0, -5); drawCrate(g, o.carry - 1, 0, 0, .78, o.t, true); g.restore(); for (const s of [-1, 1]) ell(g, s * 9, -4, 2.6, 2.6, '#e8b890'); }
  g.restore();
}

/* ---------- caisses de munitions vues de dessus, chacune avec son couvercle de couleur ---------- */
export const CRATE_NAMES = ['Obus', 'Obus explosif', 'Clé de réparation', 'Bouclier de vapeur', 'Seau d\'eau', 'Obus perçants', 'Gros lot d\'explosifs'];
const CRATE_IMG = ['caisse_obus', 'caisse_explosif', 'caisse_reparation', 'caisse_bouclier', null, null, null];
export function drawCrate(g, k, x, y, s = 1, t = 0, noShadow) {
  if (CRATE_IMG[k] && IMG[CRATE_IMG[k]]) { if (!noShadow) rr(g, x - 9, y - 6, 24, 24, 3, 'rgba(60,35,10,.3)'); spriteK(g, CRATE_IMG[k], x, y, .36 * s); return; }
  g.save(); g.translate(x, y); g.scale(s, s);
  if (!noShadow) rr(g, -11 + 4, -11 + 5, 24, 24, 3, 'rgba(60,35,10,.35)');
  const lid = ['#b08040', '#a82a22', '#4a8a6a', '#3a74b8', '#4a86c0', '#5d6b76', '#7a1810'][k];
  if (k >= 5) { rr(g, -14, -14, 28, 28, 4, ball(g, 0, 0, 22, ...BRA), '#3d2108', 1.4); }          // caisses de l'établi : cadre de laiton tout autour
  rr(g, -12, -12, 24, 24, 3, ball(g, 0, 0, 20, '#d09a58', '#8a5a26', '#4a2c10'), '#2a170a', 1.3);
  rr(g, -9, -9, 18, 18, 2, lid, '#2a170a', 1); g.fillStyle = 'rgba(255,240,200,.25)'; g.fillRect(-9, -9, 18, 4);
  for (const [cx, cy] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) { ell(g, cx, cy, 2.3, 2.3, '#e0a060', '#3d2108', .8); }
  if (k === 0) { ell(g, 0, 1, 4.2, 4.2, ball(g, 0, 1, 5, ...BRA), '#3d2108', 1); ell(g, 0, 1, 1.6, 1.6, '#3a2810'); g.fillStyle = '#3a2810'; g.fillRect(-5, -4.5, 10, 1.2); }
  else if (k === 1) { ell(g, -1, 2, 4.6, 4.6, ball(g, -1, 2, 5, '#777', '#2a2a2a', '#000'), '#000', 1); g.strokeStyle = '#d9b04a'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(1, -1); g.quadraticCurveTo(4, -5, 6, -4); g.stroke(); const f = .5 + .5 * Math.sin(t * 20); ell(g, 6.2, -4.2, 2 + f, 2 + f, '#ffd040'); ell(g, 6.2, -4.2, 1, 1, '#fff'); }
  else if (k === 2) { g.strokeStyle = '#f0e8d0'; g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(-5, 5); g.lineTo(4, -4); g.stroke(); ell(g, 5.5, -5.5, 3.2, 3.2, null, '#f0e8d0', 2.2); g.fillStyle = '#4a8a6a'; g.fillRect(4, -9, 4, 3.2); }
  else if (k === 3) { g.strokeStyle = '#eaf6ff'; g.lineWidth = 1.8; g.lineCap = 'round'; for (const r of [6.5, 3.2]) { g.beginPath(); g.arc(0, 0, r, -.5, 3.8); g.stroke(); } }
  else if (k === 4) { ell(g, 0, 0, 6, 6, ball(g, 0, 0, 7, ...STE), '#20262b', 1); ell(g, 0, 0, 4.4, 4.4, '#7fc4f0'); ell(g, -1.2, -1.4, 1.5, 1, 'rgba(255,255,255,.8)'); }
  else if (k === 5) { for (const dx of [-5, 0, 5]) { g.beginPath(); g.moveTo(dx, -8); g.lineTo(dx + 2.2, -3); g.lineTo(dx + 2.2, 7); g.lineTo(dx - 2.2, 7); g.lineTo(dx - 2.2, -3); g.closePath(); g.fillStyle = ball(g, dx, 0, 6, ...STE); g.fill(); g.strokeStyle = '#1b2024'; g.lineWidth = .8; g.stroke(); g.fillStyle = '#d9b04a'; g.fillRect(dx - 2.2, 4, 4.4, 1.6); } }
  else { for (const [dx, dy] of [[-4, 3], [4, -2]]) { ell(g, dx, dy, 4.2, 4.2, ball(g, dx, dy, 5, '#ff9a6a', '#c8301c', '#5a0e08'), '#2a0804', 1); } const f = .5 + .5 * Math.sin(t * 20); ell(g, 7, -6, 1.6 + f, 1.6 + f, '#ffd040'); g.strokeStyle = '#ffd040'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-9, -8); g.lineTo(9, 8); g.moveTo(9, -8); g.lineTo(-9, 8); g.globalAlpha = .35; g.stroke(); g.globalAlpha = 1; }
  g.restore();
}

/* ---------- ferraille : un engrenage tordu et une plaque rivetée, vus de dessus, qui roulent jusqu'au quai ---------- */
export function drawScrap(g, x, y, rot = 0, s = 1) {
  g.save(); g.translate(x, y); g.scale(s, s);
  ell(g, 2, 3, 8, 6, 'rgba(60,35,10,.3)'); g.rotate(rot);
  rr(g, -1, -7, 9, 7, 1.5, ball(g, 3, -4, 6, '#c08a5a', '#8a5426', '#4a2a10'), '#2a170a', .8); rivet(g, 5, -4, 1);        // plaque de cuivre arrachée
  g.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, r = i % 2 ? 6.6 : 4.9; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath();
  g.fillStyle = ball(g, 0, 0, 7, ...STE); g.fill(); g.strokeStyle = '#1b2024'; g.lineWidth = .8; g.stroke();                 // engrenage d'acier
  ell(g, 0, 0, 2.2, 2.2, '#2a170a'); ell(g, 0, 0, 2.2, 2.2, null, '#d9b04a', .9); g.restore();
}

/* ---------- la forge (bout gauche du quai) : foyer de braises à gauche, enclume d'acier à droite, repère de rythme autour de l'enclume.
   o = { n: ferrailles posées, p: avancement 0..1, beat: 0..1 dans la mesure, near: chargeur devant } ---------- */
export function drawForge(g, t, o = {}) {
  const hx = 17, hy = 458, ax = 16, ay = 503, n = o.n || 0;
  rr(g, 2, 436, 34, 84, 5, 'rgba(40,22,8,.35)');                                                       // dalle de pierre le long du bord
  rr(g, 0, 434, 34, 86, 5, ball(g, 12, 470, 70, '#b0a290', '#7a6a58', '#4a3c30'), '#2c2118', 1.2);
  for (let y = 446; y < 520; y += 14) { g.fillStyle = 'rgba(40,30,20,.3)'; g.fillRect(1, y, 32, 1.2); }
  // foyer : couronne de briques, braises qui palpitent, ferraille posée dedans, 9 voyants autour
  ell(g, hx + 3, hy + 3, 16, 16, 'rgba(30,16,6,.45)'); ell(g, hx, hy, 16, 16, ball(g, hx, hy, 16, '#c0704a', '#8a4428', '#3a1608'), '#2a0c04', 1.4);
  for (let a = 0; a < TAU; a += TAU / 10) { g.strokeStyle = 'rgba(40,12,4,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(hx + Math.cos(a) * 12, hy + Math.sin(a) * 12); g.lineTo(hx + Math.cos(a) * 16, hy + Math.sin(a) * 16); g.stroke(); }
  const glow = .65 + .35 * Math.sin(t * 7) * Math.sin(t * 3.1); const q = g.createRadialGradient(hx, hy, 1, hx, hy, 11.5); q.addColorStop(0, '#fff2b0'); q.addColorStop(.4, 'rgba(255,150,40,' + glow + ')'); q.addColorStop(1, '#5a1406');
  ell(g, hx, hy, 11.5, 11.5, q); for (let i = 0; i < Math.min(n, 9); i++) { const a = i * 2.4, r = 2 + (i % 3) * 2.6; drawScrap(g, hx + Math.cos(a) * r, hy + Math.sin(a) * r, a, .5); }
  for (let i = 0; i < 9; i++) { const a = Math.PI * (.2 + i * .075); ell(g, hx + Math.cos(a) * 19.5, hy + Math.sin(a) * 19.5, 2, 2, i < n ? '#ffb040' : '#3a2a1a', '#1a0c04', .6); }
  for (let i = 0; i < 2; i++) { const p = (t * .5 + i / 2) % 1; g.globalAlpha = (1 - p) * .3; ell(g, hx - 3 + i * 6, hy - 6 - p * 26, 3 + p * 7, 3 + p * 6, '#e8e0d8'); } g.globalAlpha = 1;
  // enclume vue de dessus : bloc d'acier sur son billot, pointe (bigorne) tournée vers le chargeur
  ell(g, ax + 2, ay + 3, 15, 13, 'rgba(30,16,6,.35)'); ell(g, ax, ay, 14, 12, ball(g, ax, ay, 14, '#9a6a40', '#6a4420', '#3a220c'), '#2a170a', 1.2);
  g.save(); g.translate(ax, ay);
  g.beginPath(); g.moveTo(-11, -7); g.lineTo(6, -7); g.quadraticCurveTo(17, -3.5, 19, 0); g.quadraticCurveTo(17, 3.5, 6, 7); g.lineTo(-11, 7); g.closePath();
  g.fillStyle = ball(g, 0, 0, 16, ...STE); g.fill(); g.strokeStyle = '#1b2024'; g.lineWidth = 1.3; g.stroke(); g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(-10, -6, 15, 2.2);
  const p = o.p || 0; if (n >= 3 || p > 0) { rr(g, -8, -2.6, 15, 5.2, 2.4, 'rgba(255,' + Math.round(120 + 100 * p) + ',40,' + (.65 + .35 * p) + ')', '#5a1406', .8); }   // le métal chaud sur l'enclume
  g.restore();
  // rythme : un anneau doré se resserre sur l'enclume, il faut frapper quand il touche le repère
  if (o.near && n >= 3) {
    const b = o.beat || 0, hit = b < .14 || b > .9, r2 = 13 + (1 - b) * 24;
    ell(g, ax + 3, ay, 13, 13, null, hit ? '#fff6c0' : '#ffd070', hit ? 3.6 : 2.2);
    g.globalAlpha = .35 + .65 * b; ell(g, ax + 3, ay, r2, r2, null, '#ffe070', 2.2); g.globalAlpha = 1;
  }
  if (p > 0) { g.strokeStyle = 'rgba(30,17,9,.6)'; g.lineWidth = 5; g.beginPath(); g.arc(ax + 3, ay, 17, 0, TAU); g.stroke(); g.strokeStyle = '#ffe070'; g.lineWidth = 3.4; g.beginPath(); g.arc(ax + 3, ay, 17, -Math.PI / 2, -Math.PI / 2 + p * TAU); g.stroke(); }
}

/* ---------- l'établi (bout droit du quai) : long plateau de bois le long du bord, étau de laiton, deux places pour poser des caisses. wk = caisses posées, p = assemblage 0..1 ---------- */
export function drawBench(g, t, wk = [], p = 0) {
  rr(g, 330, 437, 34, 84, 3, 'rgba(40,22,8,.35)');
  rr(g, 327, 434, 33, 86, 3, ball(g, 336, 460, 70, '#c8925a', '#9a6834', '#5a3814'), '#2a170a', 1.3);
  for (let x = 333; x < 360; x += 6.5) { g.fillStyle = 'rgba(40,22,8,.35)'; g.fillRect(x, 435, 1, 84); }
  rr(g, 334, 434, 18, 8, 2, ball(g, 343, 437, 9, ...BRA), '#3d2108', 1); g.fillStyle = '#5a6068'; g.fillRect(341, 431, 3, 13);        // étau
  for (const [i, cy] of [[0, 462], [1, 500]]) {
    if (wk[i] != null) drawCrate(g, wk[i], 344, cy, .95, t);
    else { g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,240,200,.6)'; g.lineWidth = 1.4; g.strokeRect(333, cy - 11, 22, 22); g.setLineDash([]); }
  }
  if (p > 0) { g.strokeStyle = 'rgba(30,17,9,.6)'; g.lineWidth = 5; g.beginPath(); g.arc(344, 481, 30, 0, TAU); g.stroke(); g.strokeStyle = '#ffe070'; g.lineWidth = 3.4; g.beginPath(); g.arc(344, 481, 30, -Math.PI / 2, -Math.PI / 2 + p * TAU); g.stroke(); }
}

/* ---------- petit scorpion voleur sur le quai (vu de dessus, il marche de côté vers dir = -1 gauche / 1 droite), avec la caisse volée dans ses pinces ---------- */
export function drawPest(g, x, y, dir, carry, t) {
  const rot = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
  if (carry >= 0) drawCrate(g, carry, x + dir * 13, y, .62, t);
  if (IMG.ennemi_scorpion) { shadow(g, x + 2, y + 3, 10, 8, .3); spriteK(g, 'ennemi_scorpion', x, y, .31, rot + Math.PI + Math.sin(t * 14) * .06); return; }
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(.55, .55); enemyBody(g, 2, { ph: t }); g.restore();
}

/* ---------- clé de mécanicien vue de dessus (coup de clé du chargeur, réparation des jambes) ---------- */
export function drawWrench(g, x, y, ang, s = 1) {
  g.save(); g.translate(x, y); g.rotate(ang); g.scale(s, s);
  rr(g, -1.8, 0, 3.6, 15, 1.6, ball(g, 0, 6, 8, ...STE), '#1b2024', .8);
  g.beginPath(); g.arc(0, 0, 4.4, 0, TAU); g.fillStyle = ball(g, 0, 0, 5, ...STE); g.fill(); g.strokeStyle = '#1b2024'; g.lineWidth = .8; g.stroke();
  g.fillStyle = '#2a170a'; g.fillRect(-1.6, -5, 3.2, 4.5); g.restore();
}
/** Parachute vu de dessus : grande voile ronde à quartiers au-dessus de la caisse, avec son ombre sur le sable. */
export function drawChute(g, x, y, t) {
  const sw = Math.sin(t * 2 + x) * 1.5, cy = y - 27;
  ell(g, x + 8, cy + 14, 17, 15, 'rgba(60,35,10,.14)');
  g.strokeStyle = 'rgba(90,60,30,.7)'; g.lineWidth = 1; for (const a of [-1.2, -.4, .4, 1.2]) { g.beginPath(); g.moveTo(x + sw + Math.sin(a) * 15, cy + Math.cos(a) * 15 * .3); g.lineTo(x + Math.sin(a) * 6, y - 6); g.stroke(); }
  g.save(); g.translate(x + sw, cy); g.globalAlpha = .92;
  for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 17, i / 8 * TAU, (i + 1) / 8 * TAU); g.closePath(); g.fillStyle = i % 2 ? '#f2ead8' : '#c4281c'; g.fill(); }
  g.strokeStyle = 'rgba(60,30,10,.6)'; g.lineWidth = 1; g.beginPath(); g.arc(0, 0, 17, 0, TAU); g.stroke(); ell(g, 0, 0, 2.4, 2.4, '#5a3a1a'); g.globalAlpha = 1; g.restore();
}

/* ---------- ennemis vus de dessus, tournés vers le bas (vers le mécha). o = {ph, hit, id} ---------- */
const bob = (o, s = 1) => Math.sin((o.ph || 0) * 6) * s;
const EN_IMG = ['ennemi_sabre', 'ennemi_tromblon', 'ennemi_scorpion', 'ennemi_crabe', 'ennemi_ver', 'ennemi_cheval', 'ennemi_dirigeable', 'ennemi_golem'];
export const EN_NAMES = ['Pirate à sabre', 'Pirate à tromblon', 'Scorpion géant', 'Crabe mécanique', 'Ver des sables', 'Pirate à cheval mécanique', 'Dirigeable', 'Golem de pierre'];
function pirate(g, o, hat, weapon) {
  const sw = bob(o, 1);
  for (const s of [-1, 1]) ell(g, s * 4, -8 - s * sw * 3.5, 3.4, 5, '#3a2a1e', '#140c06', .8);
  ell(g, 0, 0, 12, 8.5, ball(g, 0, 0, 12, '#d8c8a0', '#a88c58', '#5a4220'), '#3a2810', 1.1);                         // manteau
  g.fillStyle = '#6a2018'; g.fillRect(-12, 1, 24, 2.4);                                                              // ceinture
  for (const s of [-1, 1]) ell(g, s * 11, 3 + s * sw * 2, 3.2, 3.2, '#d8a070');
  weapon(g, sw);
  ell(g, 0, 3, 7.4, 7, ball(g, 0, 3, 8, '#e8b890', '#c08850', '#7a4a20'), '#4a2810', 1);
  hat(g);
}
const hatTri = (c1, c2) => g => { g.beginPath(); g.moveTo(-11, 5); g.quadraticCurveTo(0, -4, 11, 5); g.quadraticCurveTo(0, 14, -11, 5); g.fillStyle = c1; g.fill(); g.strokeStyle = c2; g.lineWidth = 1.4; g.stroke(); ell(g, 0, 5, 4.2, 3.6, null, c2, 1); ell(g, 0, 5, 1.3, 1.3, '#e8e0d0'); };
function enemyBody(g, k, o) {
  const sw = bob(o, 1), t = o.ph || 0;
  if (k === 0) pirate(g, o, hatTri('#1c1c28', '#d9b04a'), (g2, s) => { g2.save(); g2.translate(13, 6 + s * 2); g2.rotate(.25); rr(g2, -1.6, 0, 3.2, 20, 1.5, '#e8eef2', '#59636b', .8); rr(g2, -3.5, -1, 7, 3, 1.5, '#b8862a', '#3d2108', .8); g2.restore(); });
  else if (k === 1) pirate(g, o, hatTri('#1a2a4c', '#c8a040'), g2 => { rr(g2, -2.2, 2, 4.4, 20, 2, ball(g2, 0, 10, 6, ...COP), '#3d2108', 1); g2.beginPath(); g2.moveTo(-2.2, 22); g2.lineTo(-6.5, 27); g2.lineTo(6.5, 27); g2.lineTo(2.2, 22); g2.closePath(); g2.fillStyle = '#b8862a'; g2.fill(); g2.strokeStyle = '#3d2108'; g2.lineWidth = 1; g2.stroke(); ell(g2, 0, 27, 6.5, 1.8, '#1a100a'); });
  else if (k === 2) {                                                          // scorpion : pinces devant, queue recourbée sur le dos
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const ly = -8 + i * 5.5, w = Math.sin(t * 8 + i * 1.3 + s) * 2.5; g.strokeStyle = '#4a2c14'; g.lineWidth = 2; g.beginPath(); g.moveTo(s * 6, ly); g.lineTo(s * 14, ly + w + 3); g.lineTo(s * 19, ly + w + 7); g.stroke(); }
    ell(g, 0, 6, 8.5, 11, ball(g, 0, 6, 11, '#c88a50', '#8a5a2c', '#3a2010'), '#2a170a', 1.2); for (let i = 0; i < 4; i++) { g.strokeStyle = 'rgba(40,20,8,.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-7, -2 + i * 5); g.quadraticCurveTo(0, 0 + i * 5, 7, -2 + i * 5); g.stroke(); }
    ell(g, 0, 14, 5, 5, '#6a4020', '#2a170a', 1); g.strokeStyle = '#7a4a22'; g.lineWidth = 4.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -6); g.bezierCurveTo(-3, -18, 4, -22, 0, -28); g.stroke(); g.strokeStyle = '#a86a36'; g.lineWidth = 2; g.stroke(); ell(g, 0, -28, 2.2, 2.2, '#d8302a');
    for (const s of [-1, 1]) { g.save(); g.translate(s * 9, 17); g.rotate(s * .35 + sw * .08); ell(g, 0, 5, 3.8, 7, '#8a5a2c', '#2a170a', 1); ell(g, s * 2, 11, 3.2, 3.8, '#b2763a', '#2a170a', 1); g.restore(); }
    ell(g, -3, 20, 1.2, 1.2, '#ff4030'); ell(g, 3, 20, 1.2, 1.2, '#ff4030');
  } else if (k === 3) {                                                        // crabe mécanique en cuivre : grosse carapace ronde, deux pinces d'acier
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const w = Math.sin(t * 6 + i * 2 + s) * 2; g.strokeStyle = '#4a2c14'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(s * 10, -6 + i * 7); g.lineTo(s * 19, -2 + i * 7 + w); g.lineTo(s * 24, 3 + i * 7 + w); g.stroke(); }
    for (const s of [-1, 1]) { g.save(); g.translate(s * 15, 15); g.rotate(-s * .25 + sw * .05); rr(g, -3, 0, 6, 12, 3, ball(g, 0, 6, 8, ...STE), '#20262b', 1); ell(g, 0, 15, 7, 7, ball(g, 0, 15, 8, ...STE), '#20262b', 1.2); g.beginPath(); g.moveTo(-1.6, 17); g.lineTo(0, 24); g.lineTo(1.6, 17); g.fillStyle = '#1a1e22'; g.fill(); g.restore(); }
    ell(g, 0, 0, 17, 15, ball(g, 0, 0, 17, ...COP), '#3d2108', 1.6); ell(g, 0, 0, 11, 9.5, null, 'rgba(60,30,8,.6)', 1.4); for (let a = .2; a < TAU; a += TAU / 8) rivet(g, Math.cos(a) * 14, Math.sin(a) * 12, 1.4);
    ell(g, 0, 0, 5.5, 5.5, ball(g, 0, 0, 6, ...BRA), '#3d2108', 1); ell(g, -6, 11, 2.2, 2.2, '#7ae0ff'); ell(g, 6, 11, 2.2, 2.2, '#7ae0ff');
  } else if (k === 4) {                                                        // ver des sables : anneau de dents, corps en anneaux qui ondule vers l'arrière
    for (let i = 7; i >= 1; i--) { const sx = Math.sin(t * 5 - i * .8) * 5 * (i / 7), r = 12 - i * .75; ell(g, sx, -i * 8.5, r, r * .9, ball(g, sx, -i * 8.5, r, '#d8a890', '#a86a58', '#4a2820'), '#3a1810', 1); }
    ell(g, 0, 2, 15, 14, 'rgba(90,50,20,.4)'); ell(g, 0, 1, 13, 12, ball(g, 0, 1, 13, '#e4b8a0', '#b4705c', '#4a2820'), '#3a1810', 1.3);
    ell(g, 0, 4, 8.5, 8, '#2a0c0c'); for (let a = 0; a < TAU; a += TAU / 12) { g.beginPath(); g.moveTo(Math.cos(a) * 8.5, 4 + Math.sin(a) * 8); g.lineTo(Math.cos(a + .13) * 4.2, 4 + Math.sin(a + .13) * 4); g.lineTo(Math.cos(a - .13) * 4.2, 4 + Math.sin(a - .13) * 4); g.closePath(); g.fillStyle = '#f4ead0'; g.fill(); }
  } else if (k === 5) {                                                        // cheval mécanique : corps de cuivre allongé, tête de laiton devant, cavalier pirate sur le dos
    for (const s of [-1, 1]) for (const yy of [-12, 6]) { const w = Math.sin(t * 9 + yy + s) * 3.5; g.strokeStyle = '#3a3f45'; g.lineWidth = 3; g.beginPath(); g.moveTo(s * 7, yy); g.lineTo(s * 14, yy + w); g.stroke(); ell(g, s * 15, yy + w, 3, 4, '#6a7078', '#20262b', 1); }
    ell(g, 0, -2, 9, 18, ball(g, 0, -2, 18, ...COP), '#3d2108', 1.4); for (let i = -1; i <= 1; i++) { g.fillStyle = 'rgba(60,30,8,.5)'; g.fillRect(-9, -2 + i * 9, 18, 1.4); } for (let i = -1; i <= 1; i++) { rivet(g, -6, -2 + i * 9 - 3); rivet(g, 6, -2 + i * 9 - 3); }
    rr(g, -4, 14, 8, 14, 3, ball(g, 0, 20, 8, ...BRA), '#3d2108', 1.2); ell(g, 0, 28, 5, 3.6, ball(g, 0, 28, 5, ...BRA), '#3d2108', 1.2); ell(g, -2, 28.5, .9, .9, '#222'); ell(g, 2, 28.5, .9, .9, '#222'); ell(g, -3, 20, 1.6, 1.6, '#7ae0ff'); ell(g, 3, 20, 1.6, 1.6, '#7ae0ff');
    ell(g, 0, -14, 4, 4, '#4a4f55', '#20262b', 1);                                    // tuyau de vapeur à l'arrière
    ell(g, 0, -1, 7, 5.5, ball(g, 0, -1, 7, '#d8c8a0', '#a88c58', '#5a4220'), '#3a2810', 1); ell(g, 0, 3, 5, 4.8, ball(g, 0, 3, 5, '#e8b890', '#c08850', '#7a4a20'), '#4a2810', 1);
  } else if (k === 6) {                                                        // dirigeable : grande enveloppe de toile à bandes, ailerons et hélices à l'arrière
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 10, -26); g.lineTo(s * 26, -36); g.lineTo(s * 26, -22); g.lineTo(s * 12, -14); g.closePath(); g.fillStyle = '#a82a22'; g.fill(); g.strokeStyle = '#3a0c08'; g.lineWidth = 1.2; g.stroke(); }
    for (const s of [-1, 1]) { ell(g, s * 20, 4, 3, 3, '#444'); g.save(); g.translate(s * 20, 4); g.rotate((o.ph || 0) * 30); g.fillStyle = 'rgba(40,40,40,.55)'; g.fillRect(-9, -1.2, 18, 2.4); g.restore(); }
    ell(g, 0, 0, 20, 40, ball(g, 0, 0, 36, '#f4ecd8', '#cdb88a', '#7a6234'), '#4a3a1a', 1.6);
    g.save(); g.beginPath(); g.ellipse(0, 0, 20, 40, 0, 0, TAU); g.clip(); for (let i = -4; i <= 4; i++) { g.fillStyle = i % 2 ? 'rgba(168,42,34,.0)' : 'rgba(168,42,34,.8)'; g.fillRect(-22, i * 9 - 4, 44, 4.6); } g.restore();
    g.strokeStyle = 'rgba(70,40,10,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -38); g.lineTo(0, 38); g.stroke(); for (let i = -3; i <= 3; i++) rivet(g, 0, i * 11, 1.3);
    rr(g, -7, 10, 14, 24, 5, ball(g, 0, 22, 12, ...COP), '#3d2108', 1.3); ell(g, 0, 33, 3.2, 3.2, '#1a100a'); ell(g, 0, 33, 3.2, 3.2, null, '#d9b04a', 1);
  } else {                                                                     // golem de pierre : gros corps de roche, poings énormes, tête enfoncée, fissures orange
    for (const s of [-1, 1]) { ell(g, s * 21, 6 + s * sw * 2, 9, 10, ball(g, s * 21, 6, 10, '#bba58f', '#857060', '#4a3c30'), '#2c2118', 1.4); ell(g, s * 18, -6, 6, 9, ball(g, s * 18, -6, 9, '#bba58f', '#857060', '#4a3c30'), '#2c2118', 1.2); }
    ell(g, 0, -2, 17, 21, ball(g, 0, -2, 22, '#c4b09a', '#8a7562', '#463a2e'), '#2c2118', 1.6);
    g.strokeStyle = '#ff8a2a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-8, -12); g.lineTo(-3, -4); g.lineTo(-9, 4); g.moveTo(7, -14); g.lineTo(4, -6); g.lineTo(9, 3); g.moveTo(-2, 8); g.lineTo(2, 15); g.stroke(); g.strokeStyle = 'rgba(40,25,14,.7)'; g.lineWidth = 1; g.stroke();
    ell(g, 0, 11, 8, 7, ball(g, 0, 11, 8, '#c4b09a', '#8a7562', '#463a2e'), '#2c2118', 1.3); ell(g, -3, 13, 1.8, 1.8, '#ffb040'); ell(g, 3, 13, 1.8, 1.8, '#ffb040');
  }
}
export function drawEnemy(g, k, x, y, o = {}) {
  const r = [12, 12, 14, 18, 14, 16, 28, 24][k];
  if (IMG[EN_IMG[k]]) {                                          // vos images, à une seule échelle (les ennemis restent plus petits que le mécha)
    const K = [.5, .5, .5, .55, .46, .6, .75, .62][k], flip = (k === 1 || k === 2 || k === 5) ? Math.PI : 0, sw = Math.sin((o.ph || 0) * 6) * (k === 4 ? .04 : .06);
    if (k === 6) ell(g, x + 14, y + 20, 18, 36, 'rgba(60,35,10,.16)'); else shadow(g, x + 4, y + 5, r * 1, r * 1.1, .26);
    if (k === 4) { g.globalAlpha = .9; }
    spriteK(g, EN_IMG[k], x, y, K, flip + sw); g.globalAlpha = 1;
    if (o.hit) { g.globalAlpha = .5; ell(g, x, y, r * 1.1, r * 1.1, '#fff'); g.globalAlpha = 1; } return;
  }
  const s = k === 6 ? 1 : k === 7 ? 1.05 : k === 3 ? 1 : 1;
  if (k === 6) { ell(g, x + 15, y + 20, 22, 44, 'rgba(60,35,10,.16)'); } else shadow(g, x + 4, y + 5, r * 1.1, r * 1.2, .26);
  g.save(); g.translate(x, y); g.scale(s, s);
  if (o.hit) { g.shadowColor = '#fff'; g.shadowBlur = 8; }
  enemyBody(g, k, o);
  if (k === 5) hatTri('#4a1c1c', '#d9b04a')(g);
  g.restore();
  if (o.hit) { g.globalAlpha = .45; ell(g, x, y, r * 1.1, r * 1.1, '#fff'); g.globalAlpha = 1; }
}

/* ---------- les deux gros boss, vus de dessus. Les parties à viser brillent quand c'est leur tour ---------- */
function bossMarks(g, b, t) {
  // contour doré des parties à viser (clignote)
  for (const p of b.parts) if (p.act && p.hp > 0) { const pu = .6 + .4 * Math.sin(t * 8); g.strokeStyle = 'rgba(255,224,100,' + pu + ')'; g.lineWidth = 3; g.setLineDash([6, 4]); ell(g, p.x, p.y, p.r + 5, p.r + 5, null, 'rgba(255,224,100,' + pu + ')', 3); g.setLineDash([]); ell(g, p.x, p.y, 3, 3, 'rgba(255,224,100,' + pu + ')'); }
  for (const p of b.parts) if (p.hf) { g.globalAlpha = .6; ell(g, p.x, p.y, p.r, p.r, '#fff'); g.globalAlpha = 1; } else if (p.hp <= 0 && IMG['boss_' + (b.k ? 'kraken' : 'capitaine')]) ell(g, p.x, p.y, p.r * .6, p.r * .6, 'rgba(30,20,12,.55)');
}
export function drawBoss(g, b, t) {
  const x = b.x, y = b.y;
  if (b.k === 0) {
    if (IMG.boss_capitaine) { shadow(g, x + 10, y + 14, 46, 60, .28); spriteK(g, 'boss_capitaine', x, y, 1.5); bossMarks(g, b, t); return; }
    shadow(g, x + 9, y + 12, 70, 56, .28);
    g.save(); g.translate(x, y);
    for (const s of [-1, 1]) rr(g, s * 26 - 9, -34, 18, 24, 6, ball(g, s * 26, -22, 20, '#3a2a2a', '#241818', '#0e0808'), '#0a0606', 1.2);   // bottes
    ell(g, 0, 0, 50, 38, ball(g, 0, 0, 50, '#b04a3a', '#7a2a22', '#3a0e0a'), '#2a0a08', 2.2); ell(g, 0, 4, 38, 26, null, 'rgba(230,190,90,.7)', 2);          // manteau rouge à galons
    for (let a = 0; a < TAU; a += TAU / 12) rivet(g, Math.cos(a) * 44, Math.sin(a) * 32, 1.8);
    ell(g, 0, 18, 12, 8, ball(g, 0, 18, 12, ...BRA), '#3d2108', 1.4);                                                  // boucle de ceinture
    for (const s of [-1, 1]) ell(g, s * 42, 2, 15, 14, ball(g, s * 42, 2, 15, ...BRA), '#3d2108', 1.6);               // épaulettes dorées
    ell(g, 0, 8, 17, 16, ball(g, 0, 8, 17, '#f0c8a0', '#c8905c', '#7a4a20'), '#4a2810', 1.4);                          // tête
    g.beginPath(); g.moveTo(-34, 14); g.quadraticCurveTo(0, -26, 34, 14); g.quadraticCurveTo(0, 36, -34, 14); g.fillStyle = '#14141e'; g.fill(); g.strokeStyle = '#d9b04a'; g.lineWidth = 2.4; g.stroke();   // énorme tricorne
    ell(g, 0, 12, 9, 7, null, '#d9b04a', 1.6); ell(g, 0, 12, 2.6, 2.6, '#f4ecd8'); g.fillStyle = '#f4ecd8'; g.fillRect(-6, 17, 12, 1.8);
    g.restore();
  } else {
    if (IMG.boss_kraken) { ell(g, x + 6, y + 8, 100, 80, 'rgba(60,35,10,.30)'); ell(g, x, y + 4, 92, 72, 'rgba(120,80,36,.45)'); spriteK(g, 'boss_kraken', x, y, 2.1); bossMarks(g, b, t); return; }
    g.save(); g.translate(x, y);
    ell(g, 0, 8, 76, 64, 'rgba(60,35,10,.35)'); ell(g, 0, 6, 70, 58, ball(g, 0, 6, 70, '#9a7440', '#7a5628', '#3a2610'), '#2a170a', 2);          // fosse de sable
    g.restore();
    for (let i = 0; i < b.parts.length - 1; i++) {                                                                   // tentacules (parties 0 à 3), dessinées avant la tête
      const p = b.parts[i]; if (p.hp <= 0) { ell(g, p.x, p.y, 9, 9, '#4a3220'); continue; }
      const sx = x + (i < 2 ? -1 : 1) * 14, sy = y + 18, wv = Math.sin(t * 2.4 + i * 1.7) * 7;
      g.lineCap = 'round'; g.strokeStyle = '#2a1030'; g.lineWidth = 17; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + p.x) / 2 + wv, (sy + p.y) / 2 - 10, p.x, p.y); g.stroke();
      g.strokeStyle = ball(g, p.x, p.y, 40, '#b878d8', '#7a3a98', '#3a1450'); g.lineWidth = 13; g.stroke();
      for (let q = .2; q < 1; q += .2) { const px = sx + (p.x - sx) * q + wv * Math.sin(q * 3.14) * .5, py = sy + (p.y - sy) * q - 5 * Math.sin(q * 3.14); ell(g, px, py, 2.2, 2.2, '#e8c8f4'); }
      ell(g, p.x, p.y, 10, 10, p.act ? '#b878d8' : '#7a3a98', p.act ? '#ffe070' : '#2a1030', p.act ? 2.4 : 1);
    }
    const hp = b.parts[b.parts.length - 1]; g.save(); g.translate(hp.x, hp.y);
    ell(g, 6, 8, 36, 32, 'rgba(40,10,50,.3)'); ell(g, 0, 0, 36, 32, ball(g, 0, 0, 36, '#c890e0', '#7a3a98', '#2a1038'), '#1c0a28', 2);
    for (let a = 0; a < 6; a++) { g.fillStyle = 'rgba(40,10,60,.45)'; ell(g, Math.cos(a * 1.05) * 20, Math.sin(a * 1.05) * 18 - 4, 3.4, 3.4, 'rgba(230,200,250,.5)'); }
    for (const s of [-1, 1]) { ell(g, s * 13, 10, 8, 8.5, '#f6e8a0', '#1c0a28', 1.8); ell(g, s * 13, 11, 2.2, 5.6, '#1c0a28'); }
    g.restore();
  }
  bossMarks(g, b, t);
  if (b.k === 0) {
    for (const p of b.parts) {
      if (p.hp <= 0) { ell(g, p.x, p.y, p.r * .8, p.r * .8, 'rgba(30,20,12,.7)'); continue; }
      if (p.id === 'ancre') { g.strokeStyle = '#2c3238'; g.lineWidth = 5; g.beginPath(); g.moveTo(p.x, p.y - 14); g.lineTo(p.x, p.y + 14); g.moveTo(p.x - 10, p.y - 8); g.lineTo(p.x + 10, p.y - 8); g.arc(p.x, p.y + 6, 12, .15 * Math.PI, .85 * Math.PI); g.stroke(); g.strokeStyle = '#8a949c'; g.lineWidth = 2; g.stroke(); ell(g, p.x, p.y - 16, 4, 4, null, '#8a949c', 2); }
      else if (p.id === 'bras') { g.save(); g.translate(p.x, p.y); g.rotate(-.15); rr(g, -5, -10, 10, 46, 4, ball(g, 0, 10, 20, ...STE), '#20262b', 1.4); rr(g, -14, -12, 28, 8, 3, ball(g, 0, -8, 14, ...BRA), '#3d2108', 1.3); ell(g, 0, 36, 4, 4, '#e8eef2'); g.restore(); ell(g, p.x, p.y - 6, 12, 11, ball(g, p.x, p.y - 6, 12, ...BRA), '#3d2108', 1.5); }
      else { ell(g, p.x, p.y, 17, 17, ball(g, p.x, p.y, 17, ...COP), '#3d2108', 2); const gl = .55 + .45 * Math.sin(t * 6); ell(g, p.x, p.y, 10, 10, 'rgba(255,60,30,' + gl + ')', '#ffd070', 1.4); ell(g, p.x - 2, p.y - 3, 3, 2, 'rgba(255,255,255,.7)'); for (let a = 0; a < TAU; a += TAU / 6) rivet(g, p.x + Math.cos(a) * 14, p.y + Math.sin(a) * 14, 1.3); }
    }
  }
}

/* ---------- projectiles ---------- */
export function drawShell(g, s, t) {
  const ex = s.k === 1;
  if (s.k === 2) {                                                // obus perçant : long dard d'acier, traînée bleutée, il traverse plusieurs ennemis
    g.save(); g.translate(s.x, s.y); g.rotate(Math.atan2(s.vx, -s.vy));
    const q = g.createLinearGradient(0, 4, 0, 40); q.addColorStop(0, 'rgba(200,235,255,.8)'); q.addColorStop(1, 'rgba(200,235,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(-3.5, 4); g.lineTo(0, 40); g.lineTo(3.5, 4); g.fill();
    rr(g, 3, 4, 6, 15, 3, 'rgba(60,35,10,.3)');
    g.beginPath(); g.moveTo(0, -13); g.lineTo(3.4, -4); g.lineTo(3.4, 9); g.lineTo(-3.4, 9); g.lineTo(-3.4, -4); g.closePath(); g.fillStyle = ball(g, 0, -2, 9, '#ffffff', '#9fb4c4', '#3a4a58'); g.fill(); g.strokeStyle = '#1b2024'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#d9b04a'; g.fillRect(-3.4, 5, 6.8, 2); ell(g, 0, -10, 1.4, 2, '#eaf8ff'); g.restore(); return;
  }
  if (sprite(g, ex ? 'obus_explosif' : 'obus', s.x, s.y, 18, 24, Math.atan2(s.vx, -s.vy))) return;
  const a = Math.atan2(s.vx, -s.vy);
  g.save(); g.translate(s.x, s.y); g.rotate(a);
  g.fillStyle = 'rgba(255,240,210,.35)'; g.beginPath(); g.moveTo(-3, 6); g.lineTo(0, 30); g.lineTo(3, 6); g.fill();
  rr(g, 4, 3, 7, 14, 3, 'rgba(60,35,10,.3)');
  if (ex) { ell(g, 0, 0, 8, 8, 'rgba(255,150,40,.35)'); rr(g, -4.5, -8, 9, 17, 4, ball(g, 0, 0, 10, '#ff9a6a', '#c8301c', '#5a0e08'), '#2a0804', 1.1); ell(g, 0, -8, 3, 2, '#ffe070'); }
  else { rr(g, -3.5, -8, 7, 16, 3.4, ball(g, 0, 0, 9, ...BRA), '#3d2108', 1); g.fillStyle = '#3a2810'; g.fillRect(-3.5, 2, 7, 1.6); ell(g, 0, -8, 2, 1.4, '#fff4c0'); }
  g.restore();
}
export function drawEnemyShot(g, e, t) {
  const big = e.big, r = big ? 7.5 : 5;
  g.globalAlpha = .4; ell(g, e.x - e.vx * .03, e.y - e.vy * .03, r * .9, r * .9, '#6a5a4a'); g.globalAlpha = 1;
  ell(g, e.x + 3, e.y + 4, r, r, 'rgba(60,35,10,.3)'); ell(g, e.x, e.y, r, r, ball(g, e.x, e.y, r, '#8a929a', '#2e343a', '#0a0c0e'), '#000', 1);
  if (big) { g.strokeStyle = '#d9b04a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(e.x - 4, e.y - 4); g.lineTo(e.x + 4, e.y + 4); g.stroke(); }
}

// Main de chirurgien : l'opération (patient, pièces à retirer, couloirs) tirée d'une graine commune, et le calcul exact des contacts.
// Fichier sans écran : il sert au jeu, à Rémi et aux tests. Même graine + même niveau = exactement la même opération sur les deux téléphones.
export const BW = 360, BH = 440;        // taille du plan de travail (le dessus de la table d'opération)
export const TIP_R = 4.5;               // rayon de la pointe de la pince : ce qu'on voit = ce qui compte
export const PENALTY = 3;               // règle unique : chaque erreur ajoute 3 secondes au temps
export const GRIP = .7, GRIP_TRAY = .6; // secondes à rester sur une pièce (ou sur le plateau) pour la saisir
export const TRAY = { x: 180, y: 380, r: 30 };
export const VMAX = 120;                // vitesse maximale de la pince (unités par seconde)

/** Trois niveaux choisis par l'hôte : le nombre de pièces et la largeur des couloirs (larges au début, plus étroits à la fin). */
export const LEVELS = {
  facile: { name: 'Facile', n: 3, w0: 38, w1: 30, txt: '3 pièces, couloirs larges' },
  normal: { name: 'Normal', n: 4, w0: 30, w1: 22, txt: '4 pièces, couloirs moyens' },
  expert: { name: 'Expert', n: 5, w0: 23, w1: 16, txt: '5 pièces, couloirs étroits' },
};
export const LEVEL_KEYS = ['facile', 'normal', 'expert'];

/** Les pièces drôles, chacune à sa place dans le corps (vu de dessus). */
export const PIECES = {
  coeur: { name: 'le cœur', where: 'poitrine', x: 152, y: 130, r: 19 },
  etoile: { name: 'l\'étoile de mer', where: 'poitrine', x: 208, y: 126, r: 18 },
  papillon: { name: 'le papillon', where: 'estomac', x: 181, y: 182, r: 20 },
  poisson: { name: 'le poisson', where: 'ventre', x: 150, y: 232, r: 19 },
  cle: { name: 'la clé', where: 'ventre', x: 212, y: 234, r: 18 },
  os: { name: 'l\'os', where: 'bras', x: 86, y: 214, r: 17 },
};
const SKINS = ['#f2c9a0', '#e5ae86', '#c98c63', '#a96b45', '#f6d7b8'];
const HAIRS = ['#3b2a1e', '#7a4a21', '#d9a441', '#1d1d24', '#b5502a'];
const GOWNS = ['#5bb8d4', '#8ac48a', '#e29ac0', '#f0c060'];

/** Générateur déterministe (même algorithme que kit.js, recopié pour rester sans dépendance). */
export const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

const clampv = (v, a, b) => Math.max(a, Math.min(b, v));

/** L'opération complète. Pièces dans l'ordre à retirer ; routes[k] va de la pièce k-1 (ou du plateau) à la pièce k ; la dernière revient au plateau. */
export function makeCourse(seed, lv) {
  const L = LEVELS[lv] || LEVELS.normal, R = rng(((seed >>> 0) ^ 0x9e3779b9) >>> 0);
  const keys = Object.keys(PIECES);
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  const pick = keys.slice(0, L.n), pieces = pick.map(k => ({ key: k, ...PIECES[k] }));
  const skin = SKINS[Math.floor(R() * SKINS.length)], hair = HAIRS[Math.floor(R() * HAIRS.length)], gown = GOWNS[Math.floor(R() * GOWNS.length)];
  const pts = [TRAY, ...pieces, TRAY], routes = [], prims = [], lens = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const A = pts[k], B = pts[k + 1], w = L.w0 + (L.w1 - L.w0) * (k / (pts.length - 2 || 1));
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
    const nm = d > 150 || R() < .4 ? 2 : 1, side = R() < .5 ? 1 : -1, poly = [{ x: A.x, y: A.y }];
    for (let i = 1; i <= nm; i++) {
      const f = i / (nm + 1), off = side * (i % 2 ? 1 : -1) * (24 + R() * 34);
      poly.push({ x: clampv(A.x + dx * f + nx * off, 66, 294), y: clampv(A.y + dy * f + ny * off, 100, 345) });
    }
    poly.push({ x: B.x, y: B.y });
    let len = 0; for (let i = 0; i < poly.length - 1; i++) { const a = poly[i], b = poly[i + 1]; prims.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, hw: w / 2, k }); len += Math.hypot(b.x - a.x, b.y - a.y); }
    routes.push({ poly, w }); lens.push(len);
  }
  prims.push({ ax: TRAY.x, ay: TRAY.y, bx: TRAY.x, by: TRAY.y, hw: TRAY.r, k: -1 });
  for (const p of pieces) prims.push({ ax: p.x, ay: p.y, bx: p.x, by: p.y, hw: p.r, k: -1 });
  return { seed, lv: LEVELS[lv] ? lv : 'normal', L, pieces, routes, prims, lens, skin, hair, gown, tray: TRAY };
}

/** Point le plus proche de (x,y) dans la zone permise (couloirs + cavités) pour le CENTRE de la pointe.
 *  ex = distance dont on sort (0 = dedans), clear = marge jusqu'au bord le plus proche (≥ 0 dedans). */
export function nearest(c, x, y) {
  let best = 1e9, bx = x, by = y, clear = -1e9;
  for (const p of c.prims) {
    const R = p.hw - TIP_R, vx = p.bx - p.ax, vy = p.by - p.ay, l2 = vx * vx + vy * vy;
    const t = l2 ? clampv(((x - p.ax) * vx + (y - p.ay) * vy) / l2, 0, 1) : 0, cx = p.ax + vx * t, cy = p.ay + vy * t, d = Math.hypot(x - cx, y - cy);
    if (R - d > clear) clear = R - d;
    let qx = x, qy = y, e = 0; if (d > R) { e = d - R; qx = cx + (x - cx) / d * R; qy = cy + (y - cy) / d * R; }
    if (e < best) { best = e; bx = qx; by = qy; }
  }
  return { x: bx, y: by, ex: best, clear };
}

/** Une instance de la pince sur une opération : mêmes règles pour le joueur, Rémi et les tests. */
export class Pince {
  constructor(course) { this.c = course; this.x = TRAY.x; this.y = TRAY.y; this.latched = false; this.errors = 0; this.k = 0; this.grip = 0; this.hit = 0; }
  /** Déplace la pointe de (dx,dy) par petits pas ; chaque contact avec un bord compte UNE erreur, tant qu'on ne s'est pas décollé du bord. Renvoie le nombre de nouvelles erreurs. */
  move(dx, dy) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2)); let errs = 0;
    for (let i = 0; i < n; i++) {
      const q = nearest(this.c, this.x + dx / n, this.y + dy / n);
      if (q.ex > .01) { this.x = q.x; this.y = q.y; if (!this.latched) { this.latched = true; this.errors++; this.hit++; errs++; } }
      else { this.x += dx / n; this.y += dy / n; }
    }
    if (this.latched && nearest(this.c, this.x, this.y).clear >= 2) this.latched = false;
    return errs;
  }
  /** La pointe est-elle sur la cible actuelle (la pièce k, puis le plateau) ? */
  onTarget() {
    const c = this.c, T = this.k < c.pieces.length ? c.pieces[this.k] : c.tray;
    return Math.hypot(this.x - T.x, this.y - T.y) <= (this.k < c.pieces.length ? T.r - 5 : T.r - 8);
  }
  /** Fait avancer la saisie ; renvoie 'piece' quand une pièce vient d'être retirée, 'fin' quand tout est revenu au plateau. */
  tickGrip(dt) {
    const need = this.k < this.c.pieces.length ? GRIP : GRIP_TRAY;
    if (this.onTarget()) this.grip += dt / need; else this.grip = Math.max(0, this.grip - 2 * dt);
    if (this.grip >= 1) { this.grip = 0; this.k++; return this.k > this.c.pieces.length ? 'fin' : 'piece'; }
    return null;
  }
}

/** Plan d'une partie de Rémi : à quels moments il retire chaque pièce et fait ses erreurs. skill : 0 (lent, maladroit) … 1 (rapide, précis).
 *  Rend { pieceAt:[s], errAt:[s], end } avec end = instant où tout est revenu au plateau (sans pénalités). */
export function planRemi(course, skill, rand = Math.random) {
  const v = (48 + (105 - 48) * skill) * (.92 + rand() * .16), tight = { facile: .55, normal: 1, expert: 1.7 }[course.lv] || 1;
  const perHundred = (.55 - .48 * skill) * tight, pieceAt = [], errAt = []; let t = 0;
  course.lens.forEach((len, k) => {
    const t0 = t, dur = len / v + .2 + rand() * .5; let chunks = len / 100;
    for (let i = 0; i < Math.ceil(chunks); i++) if (rand() < perHundred * Math.min(1, chunks - i)) errAt.push(t0 + dur * (i + .3 + rand() * .5) / Math.ceil(chunks));
    t += dur + (k < course.pieces.length ? GRIP + rand() * .5 : GRIP_TRAY); pieceAt.push(t);
  });
  errAt.sort((a, b) => a - b);
  return { pieceAt, errAt, end: t };
}

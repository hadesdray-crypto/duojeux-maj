// Billard du capitaine : un billard sur le pont d'un bateau pirate qui tangue (8 balles : pleines 1-7, rayées 9-15, la noire 8).
// Vue de dessus un peu en perspective. La houle (roulis + tangage, somme de sinus) incline la table : la gravité fait rouler les billes vers le côté qui descend.
// Réseau : chacun simule le coup avec EXACTEMENT les mêmes calculs (pas de temps fixe, sinus maison, même graine de houle). Celui qui tire envoie son tir
// (angle, force, instant de houle, positions de départ) ; à la fin du coup il envoie aussi les positions finales et le résultat, qui corrigent toute dérive.
// Rémi (solo) joue comme un invité : il calcule vraiment ses tirs (bille fantôme + essais sur le simulateur aux niveaux élevés, pour tenir compte de la houle).
import { Duo, rng } from '../core/kit.js';
import { GAME_HOW } from '../core/models.js';
import { h, modal, clamp, toast } from '../core/util.js';
import { css } from '../core/winfx.js';
import { seg, optRow } from '../core/win.js';
import { level } from '../core/level.js';
import { saves, pidLink, oppOf } from '../core/saves.js';

/* ============================== PHYSIQUE (aucun import : testée seule) ============================== */
export const W = 100, L = 234.5, R = 3.2;                 // table (1 unité ≈ 0,95 cm) et rayon des billes (même rayon, même masse)
export const D2 = 2 * R, H2 = L / 2, HP = L * 0.4918;   // HP : place des poches du milieu (mesurée sur l'image de la table)
export const DT = 1 / 240;                              // pas de temps fixe : même résultat sur les deux téléphones
export const G = 1030, ROLL = 5 / 7;                    // gravité (unités/s²) ; une bille pleine qui roule accélère de 5/7·g·sin(angle)
export const FRIC = 20, VISC = 0.55;                    // frottement de roulement : constant + proportionnel à la vitesse
export const E_RAIL = 0.74, T_RAIL = 0.04;              // la bande garde 74 % de la vitesse normale et freine un peu le glissement
export const V_REST = 5;                                // en dessous (bande ou choc), la bille « colle » : pas de petits rebonds sans fin
export const VMAX = 520, MAXT = 12 * 240, MINT = 150;   // vitesse du tir à fond ; durée max d'un coup ; durée mini avant l'arrêt
export const MC = 7.0, MS = 6.95;                        // gueule des poches : recul des coins, demi-ouverture des poches du milieu
const PI = 3.141592653589793, TAU = 6.283185307179586;
const prng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

/** Sinus calculé avec des additions et des multiplications seulement : identique sur tous les appareils (Math.sin ne l'est pas toujours). */
export function dsin(x) {
  x -= TAU * Math.floor(x / TAU + 0.5);
  if (x > PI / 2) x = PI - x; else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return x * (1 + q * (-1 / 6 + q * (1 / 120 + q * (-1 / 5040 + q * (1 / 362880 + q * (-1 / 39916800 + q * (1 / 6227020800 + q * (-1 / 1307674368000 + q * (1 / 355687428096000)))))))));
}
export const dcos = x => dsin(x + PI / 2);

/** Houle : angles de la table (radians) à l'instant t. tx > 0 : le côté droit descend ; ty > 0 : le bas de l'écran descend. mer 0 calme, 1 houle, 2 tempête. */
export const AMP = [0.021, 0.044, 0.078];
export function makeSea(seed, mer) { const r = prng(seed ^ 0x5eaf00d), p = []; for (let i = 0; i < 4; i++) p.push(r() * TAU); return { amp: AMP[mer] || 0, p }; }
export function seaAt(sea, t) {
  return [sea.amp * (0.72 * dsin(TAU * t / 6.4 + sea.p[0]) + 0.28 * dsin(TAU * t / 2.9 + sea.p[1])),
    sea.amp * 0.62 * (0.7 * dsin(TAU * t / 4.3 + sea.p[2]) + 0.3 * dsin(TAU * t / 7.9 + sea.p[3]))];
}
/** Accélération des billes due à la pente (selon les deux axes) à l'instant t. */
export function slopeAcc(sea, t) { const a = seaAt(sea, t); return [ROLL * G * dsin(a[0]), ROLL * G * dsin(a[1])]; }

export const POCKETS = [[0, 0], [W, 0], [0, L], [W, L], [0, HP], [W, HP]];
const KN = [[0, MC], [0, HP - MS], [0, HP + MS], [0, L - MC], [W, MC], [W, HP - MS], [W, HP + MS], [W, L - MC], [MC, 0], [W - MC, 0], [MC, L], [W - MC, L]];
const yRail = y => (y >= MC && y <= HP - MS) || (y >= HP + MS && y <= L - MC);
const xRail = x => x >= MC && x <= W - MC;
const CORNERS = [[0, 0, 1, 1], [W, 0, -1, 1], [0, L, 1, -1], [W, L, -1, -1]];

export class Sim {
  constructor() { this.x = new Float64Array(16); this.y = new Float64Array(16); this.vx = new Float64Array(16); this.vy = new Float64Array(16); this.al = new Uint8Array(16); this.tick = 0; this.ev = []; this.pot = []; this.rec = true; }
  /** pos : 16 entrées [x, y] ou null (bille tombée). */
  load(pos) { for (let i = 0; i < 16; i++) { const p = pos[i]; this.al[i] = p ? 1 : 0; this.x[i] = p ? p[0] : 0; this.y[i] = p ? p[1] : 0; this.vx[i] = 0; this.vy[i] = 0; } this.tick = 0; this.pot = []; this.ev = []; }
  save() { const o = []; for (let i = 0; i < 16; i++) o.push(this.al[i] ? [this.x[i], this.y[i]] : null); return o; }
  /** Coup de queue : la blanche part à la vitesse pw·VMAX dans la direction ang. */
  strike(ang, pw) { this.vx[0] = dcos(ang) * pw * VMAX; this.vy[0] = dsin(ang) * pw * VMAX; }
  maxV2() { let m = 0; for (let i = 0; i < 16; i++) if (this.al[i]) { const v = this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i]; if (v > m) m = v; } return m; }
  ended() { return this.tick >= MAXT || (this.tick >= MINT && this.maxV2() < 64); }
  freeze() { this.vx.fill(0); this.vy.fill(0); }
  energy() { let e = 0; for (let i = 0; i < 16; i++) if (this.al[i]) e += this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i]; return e * 0.5; }
  momentum() { let a = 0, b = 0; for (let i = 0; i < 16; i++) if (this.al[i]) { a += this.vx[i]; b += this.vy[i]; } return [a, b]; }
  capture(i) {
    const x = this.x[i], y = this.y[i]; this.al[i] = 0; this.vx[i] = 0; this.vy[i] = 0;
    let bp = 0, bd = 1e9; for (let k = 0; k < 6; k++) { const d = (x - POCKETS[k][0]) ** 2 + (y - POCKETS[k][1]) ** 2; if (d < bd) { bd = d; bp = k; } }
    this.pot.push({ n: i, tick: this.tick, p: bp, x, y }); if (this.rec) this.ev.push({ k: 'pot', i, x, y, p: bp });
  }
  /** Un pas de temps. (ax, ay) : accélération de pente. Les chocs sont traités à l'instant exact du contact (aucun chevauchement, aucune traversée). */
  step(ax, ay) {
    const x = this.x, y = this.y, vx = this.vx, vy = this.vy, al = this.al;
    for (let i = 0; i < 16; i++) {
      if (!al[i]) continue;
      let ux = vx[i] + ax * DT, uy = vy[i] + ay * DT; const s = Math.sqrt(ux * ux + uy * uy);
      if (s > 0) { const dec = (FRIC + VISC * s) * DT; if (s <= dec) { ux = 0; uy = 0; } else { const k = (s - dec) / s; ux *= k; uy *= k; } }
      vx[i] = ux; vy[i] = uy;
    }
    let rem = DT;
    for (let it = 0; it < 64 && rem > 1e-10; it++) {
      let bt = rem, kind = 0, A = 0, B = 0;
      for (let i = 0; i < 16; i++) {
        if (!al[i]) continue;
        const px = x[i], py = y[i], ux = vx[i], uy = vy[i], mv = ux !== 0 || uy !== 0;
        if (mv) {
          let t, yy, xx;
          if (ux < 0) { t = Math.max(0, (px - R) / -ux); if (t < bt) { yy = py + uy * t; if (yRail(yy)) { bt = t; kind = 2; A = i; B = 0; } } t = Math.max(0, px / -ux); if (t < bt) { yy = py + uy * t; if (yy > HP - MS && yy < HP + MS) { bt = t; kind = 4; A = i; } } }
          else if (ux > 0) { t = Math.max(0, (W - R - px) / ux); if (t < bt) { yy = py + uy * t; if (yRail(yy)) { bt = t; kind = 2; A = i; B = 1; } } t = Math.max(0, (W - px) / ux); if (t < bt) { yy = py + uy * t; if (yy > HP - MS && yy < HP + MS) { bt = t; kind = 4; A = i; } } }
          if (uy < 0) { t = Math.max(0, (py - R) / -uy); if (t < bt) { xx = px + ux * t; if (xRail(xx)) { bt = t; kind = 2; A = i; B = 2; } } }
          else if (uy > 0) { t = Math.max(0, (L - R - py) / uy); if (t < bt) { xx = px + ux * t; if (xRail(xx)) { bt = t; kind = 2; A = i; B = 3; } } }
          for (let c = 0; c < 4; c++) {
            const C = CORNERS[c], s = C[2] * (px - C[0]) + C[3] * (py - C[1]), ds = C[2] * ux + C[3] * uy;
            if (s <= MC) { if (C[2] * (px - C[0]) > -2 && C[3] * (py - C[1]) > -2) { bt = 0; kind = 4; A = i; } }
            else if (ds < 0) { t = (s - MC) / -ds; if (t < bt) { bt = t; kind = 4; A = i; } }
          }
          const a = ux * ux + uy * uy;
          for (let k = 0; k < 12; k++) {
            const dx = px - KN[k][0], dy = py - KN[k][1], b = dx * ux + dy * uy; if (b >= 0) continue;
            const c = dx * dx + dy * dy - R * R, disc = b * b - a * c; if (disc < 0) continue;
            const t2 = c <= 0 ? 0 : (-b - Math.sqrt(disc)) / a; if (t2 < bt) { bt = t2; kind = 3; A = i; B = k; }
          }
        }
        for (let j = i + 1; j < 16; j++) {
          if (!al[j]) continue; if (!mv && vx[j] === 0 && vy[j] === 0) continue; const wx = vx[j] - ux, wy = vy[j] - uy;
          const dx = x[j] - px, dy = y[j] - py, b = dx * wx + dy * wy; if (b >= 0) continue;
          const a = wx * wx + wy * wy, c = dx * dx + dy * dy - D2 * D2, disc = b * b - a * c; if (disc < 0) continue;
          const t = c <= 0 ? 0 : (-b - Math.sqrt(disc)) / a; if (t < bt) { bt = t; kind = 1; A = i; B = j; }
        }
      }
      if (kind === 0) break;
      if (bt > 0) { for (let i = 0; i < 16; i++) if (al[i]) { x[i] += vx[i] * bt; y[i] += vy[i] * bt; } rem -= bt; }
      if (kind === 1) {
        const i = A, j = B; let dx = x[j] - x[i], dy = y[j] - y[i], d = Math.sqrt(dx * dx + dy * dy); if (d < 1e-9) { dx = 1; dy = 0; d = 1; }
        const nx = dx / d, ny = dy / d, rel = (vx[i] - vx[j]) * nx + (vy[i] - vy[j]) * ny;
        if (rel > 0) { const e = rel < V_REST ? 0 : 1, imp = (1 + e) * 0.5 * rel; vx[i] -= imp * nx; vy[i] -= imp * ny; vx[j] += imp * nx; vy[j] += imp * ny; if (this.rec && rel > 12) this.ev.push({ k: 'bb', v: rel, x: x[i] + dx * 0.5, y: y[i] + dy * 0.5 }); }
      } else if (kind === 2) {
        const i = A; let vn;
        if (B === 0) { vn = -vx[i]; x[i] = R; vx[i] = vn < V_REST ? 0 : vn * E_RAIL; vy[i] *= 1 - T_RAIL; }
        else if (B === 1) { vn = vx[i]; x[i] = W - R; vx[i] = vn < V_REST ? 0 : -vn * E_RAIL; vy[i] *= 1 - T_RAIL; }
        else if (B === 2) { vn = -vy[i]; y[i] = R; vy[i] = vn < V_REST ? 0 : vn * E_RAIL; vx[i] *= 1 - T_RAIL; }
        else { vn = vy[i]; y[i] = L - R; vy[i] = vn < V_REST ? 0 : -vn * E_RAIL; vx[i] *= 1 - T_RAIL; }
        if (this.rec && vn > 14) this.ev.push({ k: 'rail', v: vn, x: x[i], y: y[i] });
      } else if (kind === 3) {
        const i = A, K = KN[B]; let nx = x[i] - K[0], ny = y[i] - K[1]; const d = Math.sqrt(nx * nx + ny * ny) || 1; nx /= d; ny /= d; x[i] = K[0] + nx * R; y[i] = K[1] + ny * R;
        const vn = vx[i] * nx + vy[i] * ny;
        if (vn < 0) { const e = -vn < V_REST ? 0 : E_RAIL, k = (1 + e) * vn; vx[i] -= k * nx; vy[i] -= k * ny; const tx = -ny, ty = nx, vt = (vx[i] * tx + vy[i] * ty) * T_RAIL; vx[i] -= vt * tx; vy[i] -= vt * ty; if (this.rec && -vn > 14) this.ev.push({ k: 'rail', v: -vn, x: x[i], y: y[i] }); }
      } else this.capture(A);
    }
    if (rem > 1e-10) for (let i = 0; i < 16; i++) if (al[i]) { x[i] += vx[i] * rem; y[i] += vy[i] * rem; }
    this.fix(); this.tick++;
  }
  /** Retouche numérique de fin de pas : jamais de chevauchement (billes, bandes, pointes des poches), jamais hors de la table. */
  fix() {
    const x = this.x, y = this.y, al = this.al;
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (let i = 0; i < 16; i++) { if (!al[i]) continue; for (let j = i + 1; j < 16; j++) {
        if (!al[j]) continue; const dx = x[j] - x[i], dy = y[j] - y[i], d2 = dx * dx + dy * dy; if (d2 >= (D2 - 1e-6) * (D2 - 1e-6) || d2 === 0) continue;
        const d = Math.sqrt(d2), m = (D2 - d) * 0.5, nx = dx / d, ny = dy / d; x[i] -= nx * m; y[i] -= ny * m; x[j] += nx * m; y[j] += ny * m; moved = true;
      } }
      for (let i = 0; i < 16; i++) {
        if (!al[i]) continue; let px = x[i], py = y[i];
        for (let k = 0; k < 12; k++) { const dx = px - KN[k][0], dy = py - KN[k][1], d2 = dx * dx + dy * dy; if (d2 < (R - 1e-6) * (R - 1e-6) && d2 > 0) { const d = Math.sqrt(d2); px = KN[k][0] + dx / d * R; py = KN[k][1] + dy / d * R; moved = true; } }
        if (px < R && yRail(py)) px = R; else if (px > W - R && yRail(py)) px = W - R;
        if (py < R && xRail(px)) py = R; else if (py > L - R && xRail(px)) py = L - R;
        x[i] = px; y[i] = py;
      }
      if (!moved) break;
    }
    for (let i = 0; i < 16; i++) {
      if (!al[i]) continue; let inn = x[i] < 0 || x[i] > W || y[i] < 0 || y[i] > L;
      for (let c = 0; c < 4 && !inn; c++) { const C = CORNERS[c]; if (C[2] * (x[i] - C[0]) + C[3] * (y[i] - C[1]) < MC) inn = true; }
      if (inn) this.capture(i);
    }
  }
}

/** Joue un coup en entier (sans affichage) : sim déjà chargée, tir appliqué. n0 : instant de houle (en pas de temps) au départ du coup. */
export function runShot(sim, sea, n0, maxTicks = MAXT) {
  const rec = sim.rec; sim.rec = false;
  while (!sim.ended() && sim.tick < maxTicks) { const a = slopeAcc(sea, (n0 + sim.tick) * DT); sim.step(a[0], a[1]); }
  sim.rec = rec; return sim.tick;
}
/** Distance parcourue par une bille lancée à la vitesse v avant de s'arrêter (frottement constant + proportionnel), et la vitesse qui donne une distance. */
export const stopDist = v => v / VISC - FRIC / (VISC * VISC) * Math.log(1 + VISC * v / FRIC);
export function speedFor(d) { let a = 0, b = 1500; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (stopDist(m) < d) a = m; else b = m; } return (a + b) / 2; }
/* ============================== FIN PHYSIQUE ============================== */

/* ============================== RÈGLES : billes, rack, résultat d'un coup ============================== */
const CW = 360, CH = 500;
const typeOf = n => n === 0 ? null : n === 8 ? '8' : n < 8 ? 's' : 'r';
const colIdx = n => n < 8 ? n : n === 8 ? 8 : n - 8;
const COL = ['#f3efe2', '#f2c200', '#1f4fbf', '#d42a2a', '#6a2a9a', '#f07a10', '#13803f', '#8a1c1c', '#161616'];
const HEAD = [W / 2, L * 0.75];                         // place de la blanche au départ
const RACK_Y = L * 0.27;                                // pointe du triangle (côté de la blanche)
const GNAME = { s: 'pleines', r: 'rayées' };

/** Position de départ : blanche, puis le triangle de 15 billes (la noire au milieu, une pleine et une rayée aux deux coins du fond). */
export function rackPos(seed) {
  const r = prng(seed), nums = []; for (let i = 1; i <= 15; i++) if (i !== 8) nums.push(i);
  for (let i = nums.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [nums[i], nums[j]] = [nums[j], nums[i]]; }
  const slots = []; for (let row = 0; row < 5; row++) for (let c = 0; c <= row; c++) slots.push([W / 2 + (c - row / 2) * D2 * 1.002, RACK_Y - row * D2 * 0.8661 * 1.002]);
  const order = []; let k = 0; for (let s = 0; s < 15; s++) order.push(s === 4 ? 8 : nums[k++]);
  if (typeOf(order[10]) === typeOf(order[14])) { const j = order.findIndex((n, s) => s > 4 && s < 10 && typeOf(n) !== typeOf(order[10])); if (j >= 0) [order[14], order[j]] = [order[j], order[14]]; }
  const pos = Array(16).fill(null); pos[0] = [HEAD[0], HEAD[1]]; for (let s = 0; s < 15; s++) pos[order[s]] = slots[s]; return pos;
}
const enc = pos => pos.map(p => p ? [Math.round(p[0] * 100), Math.round(p[1] * 100)] : 0);
const dec = a => a.map(p => p ? [p[0] / 100, p[1] / 100] : null);
const quant = pos => pos.map(p => p ? [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100] : null);
const near = (pos, x, y, skip = -1) => pos.every((p, i) => !p || i === skip || (p[0] - x) ** 2 + (p[1] - y) ** 2 >= (D2 + 0.05) ** 2);
/** Endroit libre le plus proche de (x, y) pour remettre une bille. */
function freeSpot(pos, x, y, skip = -1) {
  if (near(pos, x, y, skip)) return [x, y];
  for (let d = 1; d < 120; d += 1) for (let a = 0; a < 16; a++) { const px = clamp(x + Math.cos(a * TAU / 16) * d, R + 1, W - R - 1), py = clamp(y + Math.sin(a * TAU / 16) * d, R + 1, L - R - 1); if (near(pos, px, py, skip)) return [px, py]; }
  return [x, y];
}
/** Décide la suite d'un coup (règles simplifiées). st : { g: groupes [a, b], turn, brk, before: billes sur la table avant le coup (numéros) } ; pot : numéros tombés, dans l'ordre. */
export function judge(pot, st) {
  const me = st.turn, g = st.g.slice(), cue = pot.includes(0), has8 = pot.includes(8), balls = pot.filter(n => n > 0 && n !== 8);
  const res = { g, nt: 1 - me, h: false, ov: false, w: -1, why: '', re8: false };
  if (has8 && !st.brk) {
    const own = g[me], left = own ? st.before.filter(n => typeOf(n) === own).length : 99;
    res.ov = true; res.w = left === 0 && !cue ? me : 1 - me;
    res.why = left === 0 && !cue ? 'noire' : cue && left === 0 ? 'noire-blanche' : 'noire-trop-tot'; return res;
  }
  if (has8) res.re8 = true;
  if (!st.brk && !g[0] && !g[1] && balls.length) { const t = typeOf(balls[0]); g[me] = t; g[1 - me] = t === 's' ? 'r' : 's'; }
  if (cue) { res.nt = 1 - me; res.h = true; }
  else if (st.brk) res.nt = balls.length ? me : 1 - me;
  else res.nt = balls.some(n => typeOf(n) === g[me]) ? me : 1 - me;
  return res;
}
/** Billes à viser pour le joueur : les siennes, ou la noire s'il a tout fini, ou n'importe laquelle si la table est ouverte. */
export function targetsOf(alive, g, me) {
  const own = g[me]; if (!own) return alive.filter(n => n !== 8 && n > 0);
  const mine = alive.filter(n => typeOf(n) === own); return mine.length ? mine : alive.filter(n => n === 8);
}

/* ============================== RENDU (images du pont, billes dessinées en 3D) ============================== */
// L'image de la table (879x423, vue de dessus) est tournée d'un quart de tour : le bord intérieur des bandes est le rectangle de jeu (physique = image).
const SC = 1.58, CX = 180, CY = 291, IMG_K = SC * W / 339;      // pixels par unité de table ; pixels par pixel d'image
const IM = {}; const loadImg = n => { if (!IM[n]) { const i = new Image(); i.src = 'img/billard/' + n + '.webp'; IM[n] = i; } return IM[n]; };
const imgOk = n => { const i = loadImg(n); return i.complete && i.naturalWidth > 0 ? i : null; };
/** Table (X, Y) vers l'écran : [x, y, échelle]. La vue est strictement de dessus. */
function pj(X, Y) { return [CX + (X - W / 2) * SC, CY + (Y - H2) * SC, 1]; }
/** Écran vers table. */
function unpj(sx, sy) { return [W / 2 + (sx - CX) / SC, H2 + (sy - CY) / SC]; }
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
const qnorm = q => { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; };
/** Axes du corps de la bille (numéro, côté, pôle) dans le repère de la vue : X droite, Y haut, Z vers nous. */
function axes(q) { const [w, x, y, z] = q; return [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]]; }

css('billard', `
.bd-hud{display:flex;gap:6px;padding:3px 8px;background:#0008;align-items:center;font-weight:800;font-size:.9em}
.bd-hud .pl{display:flex;flex-direction:column;min-width:0;flex:1 1 0;gap:2px}.bd-hud .pl.r{text-align:right;align-items:flex-end}
.bd-hud .pl b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.bd-hud .pl span{color:var(--mut);font-weight:700;font-size:.82em;white-space:nowrap}
.bd-hud .pl.on b{color:#27e0b3}
.bd-dots{display:flex;gap:2px;min-height:11px;flex-wrap:nowrap}.bd-dots i{display:block;width:10px;height:10px;border-radius:50%;border:2px solid #fffc;box-sizing:border-box}
.bd-dots i.out{opacity:.22}.bd-dots i.st{box-shadow:inset 0 0 0 2px #fff}
.bd-cli{flex:0 0 auto;width:48px;height:48px}
.bd-status{text-align:center;font-weight:800;padding:2px 8px;min-height:1.5em;color:#27e0b3;font-size:.95em}.bd-status.wait{color:#ffb020}
.bd-ctl{display:flex;flex-direction:column;gap:6px;padding:6px 8px 8px;background:var(--card)}
.bd-force{position:relative;height:46px;border-radius:12px;border:3px solid #7a5a10;background:#2a1a0c;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none}
.bd-force i{position:absolute;left:0;top:0;bottom:0;width:0;background:linear-gradient(90deg,#27e0b3,#ffb020,#ff5470)}
.bd-force span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.9em;color:#fff;text-shadow:0 1px 3px #000;pointer-events:none}
.bd-force.off{opacity:.5}
.bd-row{display:flex;gap:6px}.bd-row .btn{flex:1 1 0;min-width:0;min-height:44px;padding:4px 6px;font-size:.9em}.bd-row .btn.sm{flex:0 0 44px;font-size:1.3em;padding:0}
`);
const RULES = GAME_HOW.billard;

let breakN = 0;                                         // qui casse : on alterne d'une partie à l'autre

class Billard extends Duo {
  constructor(ctx) {
    super(ctx); this.seat = this.isHost ? 0 : 1; this.pl.remove();
    this.sim = new Sim(); this.started = false; this.state = 'intro'; this.turn = 0; this.grp = [null, null]; this.brk = true; this.mer = 1; this.sea = makeSea(1, 1);
    this.wt = 0; this.n0 = 0; this.acc = 0; this.shotN = 0; this.gotN = 0; this.gotFin = 0; this.cur = null; this.fin = null; this.fx = []; this.falls = []; this.sndT = {}; this.hand = false;
    this.aim = { a: -Math.PI / 2, p: 0 }; this.opAim = null; this.drag = null; this.pulling = false; this.clock = 0; this.waitT = 0; this.oriQ = []; this.last = performance.now(); this.lastSea = 0;
    for (let i = 0; i < 16; i++) this.oriQ.push(qnorm([1 + Math.sin(i * 7.3), Math.sin(i * 3.1) * 2, Math.cos(i * 5.7) * 2, Math.sin(i * 1.7) * 2]));
    this.px = new Float64Array(16); this.py = new Float64Array(16);
    this.hudL = h('div', { class: 'pl', 'data-who': 'me' }); this.hudR = h('div', { class: 'pl r', 'data-who': 'opp' });
    this.cli = h('canvas', { class: 'bd-cli', width: 96, height: 96, 'aria-label': 'Niveau à bulle : la pente de la table' });
    this.hud(this.hudL, this.cli, this.hudR); this.hudEl.className = 'bd-hud';
    this.status = h('div', { class: 'bd-status' }); this.root.append(this.status);
    this.makeCanvas(CW, CH);
    this.buildCtl(); pidLink(this);
    this.onNet('bgo', m => { this.net.send('bgoack'); if (this.gone) return; this.gone = true; this.clearMessage(); this.startMatch(m); });
    this.onNet('bgoack', () => { this.acked = true; });
    this.onNet('bsh', m => this.recvShot(m));
    this.onNet('bshack', m => { this.shAck = Math.max(this.shAck || 0, m.n); });
    this.onNet('bfin', m => this.recvFin(m));
    this.onNet('bfinack', m => { this.finAck = Math.max(this.finAck || 0, m.n); });
    this.onNet('bneed', m => { if (this.lastFin && this.lastFin.n === m.n) this.net.send('bfin', this.lastFin); });
    this.onNet('baim', m => { this.opAim = { a: m.a / 10000, p: m.p / 100, at: performance.now() }; });
    this.onNet('bpl', m => { if (this.state === 'place' && this.turn !== this.seat) { this.sim.x[0] = m.x / 100; this.sim.y[0] = m.y / 100; } });
    this.onNet('bplok', m => { if (this.state === 'place' && this.turn !== this.seat) this.placed(m.x / 100, m.y / 100); });
    this.wirePointer(); this.startGate(); this.loop(dt => this.update(dt));
    window.__billard = this;
  }
  paint() { if (this.hudL && this.started) this.paintHud(); }
  names() { return [this.seat === 0 ? 'Toi' : this.oppA.name, this.seat === 1 ? 'Toi' : this.oppA.name]; }
  /* ---------- Départ ---------- */
  startGate() {
    const text = 'Empoche toutes tes billes (pleines ou rayées), puis la noire en dernier.\nLe bateau tangue : les billes roulent vers le côté qui descend.\nViser : pose le doigt sur la table. Tirer : appuie sur la barre de force, tire vers le bas, puis lâche.\nRègles complètes : bouton « Règles ».' /* intro courte : règles complètes dans Pause > Règles du jeu */; this.opt = { mer: 1 };
    const style = () => { const p = this.msg.querySelector('p'); if (p) { p.style.whiteSpace = 'pre-line'; p.style.fontSize = '.9em'; p.style.textAlign = 'left'; } };
    if (this.isHost) {
      this.message('Billard du capitaine', text, [{ label: 'Commencer', onclick: () => this.hostGo() }]); style();
      this.msg.append(optRow('Comment est la mer ?', seg([[0, 'Mer calme'], [1, 'Houle'], [2, 'Tempête']], this.opt.mer, v => { this.opt.mer = v; }, { attrs: v => ({ 'data-opt': 'mer=' + v }) }).el));
    } else { this.message('Billard du capitaine', text + '\nAttends que l\'autre lance.', []); style(); }
  }
  hostGo() {
    if (this.gone) return; this.gone = true; const m = { seed: (Math.random() * 1e9) | 0, mer: this.opt.mer, first: breakN++ % 2 };
    this.net.send('bgo', m); this.clearMessage(); this.startMatch(m);
    if (!this.remi) { let n = 0; const iv = setInterval(() => { if (this.acked || ++n > 10 || !this.alive) clearInterval(iv); else this.net.send('bgo', m); }, 1500); this.sub(() => clearInterval(iv)); }
  }
  startMatch(m) {
    this.mer = m.mer; this.sea = makeSea(m.seed, m.mer); this.sim.load(quant(rackPos(m.seed))); this.turn = m.first; this.grp = [null, null]; this.brk = true; this.started = true; this.over = false;
    this.wt = 0; this.hand = false; this.falls = []; this.fx = []; for (let i = 0; i < 16; i++) { this.px[i] = this.sim.x[i]; this.py[i] = this.sim.y[i]; }
    this.beginAim(); this.paintHud();
  }
  /** Début du tour de `turn` : la visée part vers la bille la plus proche qu'on peut viser. */
  beginAim() {
    this.state = 'aim'; this.pulling = false; this.drag = null; this.opAim = null; this.rp = null; this.aim.p = 0;
    const al = []; for (let i = 1; i < 16; i++) if (this.sim.al[i]) al.push(i);
    const tg = targetsOf(al, this.grp, this.turn); let best = null, bd = 1e9; const cx = this.sim.x[0], cy = this.sim.y[0];
    for (const n of tg) { const d = (this.sim.x[n] - cx) ** 2 + (this.sim.y[n] - cy) ** 2; if (d < bd) { bd = d; best = n; } }
    this.aim.a = best ? Math.atan2(this.sim.y[best] - cy, this.sim.x[best] - cx) : -Math.PI / 2; this.aim.a = Math.round(this.aim.a * 10000) / 10000;
    this.setStatus(); this.paintCtl();
  }
  /* ---------- Commandes ---------- */
  buildCtl() {
    this.force = h('div', { class: 'bd-force off', 'data-act': 'force' }, h('i'), h('span', {}, 'Force'));
    const rep = (btn, d) => { let iv = 0; const go = () => { if (this.canAim()) { this.aim.a = Math.round((this.aim.a + d) * 10000) / 10000; this.sendAim(true); } };
      btn.addEventListener('pointerdown', e => { e.preventDefault(); go(); clearInterval(iv); let k = 0; iv = setInterval(() => { if (++k > 5) go(); }, 60); });
      const up = () => clearInterval(iv); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('pointerleave', up); this.sub(up); };
    this.bL = h('button', { class: 'btn sec sm', 'data-act': 'left', 'aria-label': 'Tourner la visée à gauche' }, '‹'); this.bR = h('button', { class: 'btn sec sm', 'data-act': 'right', 'aria-label': 'Tourner la visée à droite' }, '›');
    rep(this.bL, -0.004); rep(this.bR, 0.004);
    this.bCancel = h('button', { class: 'btn sec', 'data-act': 'cancel', onclick: () => this.cancelAim() }, 'Annuler la visée');
    this.bPlace = h('button', { class: 'btn', 'data-act': 'place', style: 'display:none', onclick: () => this.confirmPlace() }, 'Poser la blanche ici');
    this.ctl = h('div', { class: 'bd-ctl' }, this.force, h('div', { class: 'bd-row' }, this.bL, this.bCancel, this.bPlace, this.bR),
      h('div', { class: 'bd-row' }, h('button', { class: 'btn sec', 'data-act': 'rules', onclick: () => this.showRules() }, 'Règles')));
    // Un seul menu : la Pause de la barre du haut (Reprendre, Recommencer, Règles, Quitter) ; plus de bouton « Menu » en double.
    this.pauseExtra = () => [{ label: 'Recommencer', icon: 'ic_maj', cls: 'sec', onclick: () => { this.closePause(); if (this.remi) this.ctx.restart(); else this.askReplay(); } }];
    this.root.append(this.ctl);
    const f = this.force; let y0 = 0;
    f.addEventListener('pointerdown', e => { if (!this.canAim()) return; e.preventDefault(); try { f.setPointerCapture(e.pointerId); } catch {} y0 = e.clientY; this.pulling = true; this.aim.p = 0; });
    f.addEventListener('pointermove', e => { if (!this.pulling) return; this.aim.p = clamp((e.clientY - y0) / 110, 0, 1); this.sendAim(); });
    const up = () => { if (!this.pulling) return; this.pulling = false; const p = this.aim.p; this.aim.p = 0; if (p > 0.06 && this.canAim()) this.fireMine(p); };
    f.addEventListener('pointerup', up); f.addEventListener('pointercancel', () => { this.pulling = false; this.aim.p = 0; });
  }
  canAim() { return this.started && !this.over && this.state === 'aim' && this.turn === this.seat && !this.pauseLock; }
  paintCtl() {
    const a = this.canAim(), pl = this.state === 'place' && this.turn === this.seat;
    this.force.classList.toggle('off', !a); this.bPlace.style.display = pl ? '' : 'none'; this.bCancel.style.display = pl ? 'none' : ''; this.bL.disabled = this.bR.disabled = !a; this.bCancel.disabled = !a;
    this.force.querySelector('span').textContent = a ? 'Appuie ici, tire vers le bas, lâche : tir !' : 'Force';
  }
  cancelAim() { if (!this.canAim()) return; this.pulling = false; this.drag = null; this.beginAim(); toast('Visée annulée.'); }
  sendAim(force) { const n = performance.now(); if (!force && n - (this.aimSent || 0) < 100) return; this.aimSent = n; if (this.state === 'aim') this.net.send('baim', { a: Math.round(this.aim.a * 10000), p: Math.round(this.aim.p * 100) }); }
  wirePointer() {
    const pos = e => { const r = this.cv.getBoundingClientRect(); const sx = ((e.clientX - r.left) * this.cv.width / r.width - this.ox) / this.sc, sy = ((e.clientY - r.top) * this.cv.height / r.height - this.oy) / this.sc; return unpj(sx, sy); };
    this.cv.addEventListener('pointerdown', e => {
      const p = pos(e);
      if (this.state === 'place' && this.turn === this.seat) { e.preventDefault(); try { this.cv.setPointerCapture(e.pointerId); } catch {} this.drag = { k: 'place' }; this.movePlace(p); return; }
      if (!this.canAim()) return; e.preventDefault(); try { this.cv.setPointerCapture(e.pointerId); } catch {}
      const cx = this.sim.x[0], cy = this.sim.y[0];
      this.drag = Math.hypot(p[0] - cx, p[1] - cy) < 9 ? { k: 'sling', a0: this.aim.a } : { k: 'steer' }; this.dragMove(p);
    });
    this.cv.addEventListener('pointermove', e => { if (this.drag) this.dragMove(pos(e)); });
    const up = () => {
      const d = this.drag; this.drag = null; if (!d) return;
      if (d.k === 'sling') { const p = this.aim.p; this.aim.p = 0; if (p > 0.07 && this.canAim()) this.fireMine(p); else this.aim.a = d.a0; }
    };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', () => { if (this.drag && this.drag.k === 'sling') { this.aim.a = this.drag.a0; this.aim.p = 0; } this.drag = null; });
  }
  dragMove(p) {
    const d = this.drag; if (!d) return;
    if (d.k === 'place') { this.movePlace(p); return; }
    if (!this.canAim()) return; const cx = this.sim.x[0], cy = this.sim.y[0], dx = p[0] - cx, dy = p[1] - cy, len = Math.hypot(dx, dy);
    if (d.k === 'steer') { if (len > 3) this.aim.a = Math.round(Math.atan2(dy, dx) * 10000) / 10000; }
    else { this.aim.p = clamp((len - 5) / 36, 0, 1); if (len > 5) this.aim.a = Math.round(Math.atan2(-dy, -dx) * 10000) / 10000; }
    this.sendAim();
  }
  movePlace(p) {
    const s = this.sim, pos = s.save(); pos[0] = null; const q = freeSpot(pos, clamp(p[0], R + 1, W - R - 1), clamp(p[1], R + 1, L - R - 1));
    s.x[0] = Math.round(q[0] * 100) / 100; s.y[0] = Math.round(q[1] * 100) / 100; this.net.send('bpl', { x: Math.round(s.x[0] * 100), y: Math.round(s.y[0] * 100) });
  }
  confirmPlace() { if (this.state !== 'place' || this.turn !== this.seat) return; const x = Math.round(this.sim.x[0] * 100), y = Math.round(this.sim.y[0] * 100); this.net.send('bplok', { x, y }); this.placed(x / 100, y / 100); }
  placed(x, y) { this.sim.x[0] = x; this.sim.y[0] = y; this.px[0] = x; this.py[0] = y; this.hand = false; this.beginAim(); }
  fireMine(p) { this.fire(this.seat, this.aim.a, p); }
  /* ---------- Le coup : départ identique chez les deux ---------- */
  fire(seat, ang, pw, wOverride) {
    if (this.state !== 'aim' || this.turn !== seat) return;
    ang = Math.round(ang * 10000) / 10000; pw = Math.round(clamp(pw, 0.05, 1) * 1000) / 1000;
    const m = { n: ++this.shotN, a: ang, p: pw, w: wOverride || Math.round(this.wt / DT), s: seat, pos: enc(quant(this.sim.save())) };
    this.sendShot(m); this.beginShot(m);
  }
  sendShot(m) {
    if (this.remi) return; this.net.send('bsh', m); let k = 0;
    const iv = setInterval(() => { if (!this.alive || (this.shAck || 0) >= m.n || ++k > 8) clearInterval(iv); else this.net.send('bsh', m); }, 900); this.sub(() => clearInterval(iv));
  }
  recvShot(m) {
    this.net.send('bshack', { n: m.n }); if (m.n <= this.gotN) return; this.gotN = m.n;
    if (this.state === 'roll') { this.fastForward(); }
    if (m.s === this.seat) return;
    this.shotN = m.n; this.beginShot(m);
  }
  beginShot(m) {
    this.cur = { n: m.n, s: m.s, brk: this.brk, before: [] }; this.fin = null;
    const pos = dec(m.pos); this.sim.load(pos); for (let i = 1; i < 16; i++) if (this.sim.al[i]) this.cur.before.push(i);
    for (let i = 0; i < 16; i++) { this.px[i] = this.sim.x[i]; this.py[i] = this.sim.y[i]; }
    this.turn = m.s; this.n0 = m.w; this.wt = m.w * DT; this.acc = 0; this.sim.rec = true; this.sim.strike(m.a, m.p); this.state = 'roll'; this.opAim = null; this.hand = false; this.cueAnim = { a: m.a, p: m.p, t: 0 };
    this.snd('hit', m.p); this.setStatus(); this.paintCtl();
  }
  /** Joue vite le reste du coup en cours (le coup suivant est déjà arrivé). */
  fastForward() { const s = this.sim; s.rec = false; while (!s.ended()) { const a = slopeAcc(this.sea, (this.n0 + s.tick) * DT); s.step(a[0], a[1]); } s.rec = true; this.endShot(true); }
  /** Fin du coup : tout le monde calcule le résultat ; le tireur l'envoie, l'autre l'attend (et s'aligne dessus). */
  endShot(quick) {
    const s = this.sim, cur = this.cur; if (!cur || this.state !== 'roll') return; s.freeze();
    const pot = s.pot.slice().sort((a, b) => a.tick - b.tick).map(p => p.n);
    const o = judge(pot, { g: this.grp, turn: cur.s, brk: cur.brk, before: cur.before });
    const pos = s.save(); if (o.re8) pos[8] = freeSpot(pos, W / 2, RACK_Y - D2 * 0.8661 * 2 * 1.002, 8);
    if (o.h && !o.ov) pos[0] = freeSpot(pos, HEAD[0], HEAD[1], 0);
    const mine = cur.s === this.seat || (this.remi && cur.s === 1);
    this.local = { n: cur.n, pos: enc(quant(pos)), o, pot };
    if (mine) { this.lastFin = { n: cur.n, pos: this.local.pos, o, pot }; this.sendFin(this.lastFin); this.applyFin(this.lastFin); }
    else if (this.pendFin && this.pendFin.n === cur.n) this.applyFin(this.pendFin);
    else if (quick) this.applyFin(this.local);
    else { this.state = 'wait'; this.waitT = 0; this.setStatus(); }
  }
  sendFin(f) {
    if (this.remi) return; this.net.send('bfin', f); let k = 0;
    const iv = setInterval(() => { if (!this.alive || (this.finAck || 0) >= f.n || ++k > 8) clearInterval(iv); else this.net.send('bfin', f); }, 900); this.sub(() => clearInterval(iv));
  }
  recvFin(m) {
    this.net.send('bfinack', { n: m.n }); if (m.n <= this.gotFin) return;
    if (this.state === 'wait' && this.cur && this.cur.n === m.n) { this.gotFin = m.n; this.applyFin(m); } else if (this.cur && this.cur.n === m.n && this.state === 'roll') { this.pendFin = m; this.gotFin = m.n; }
    else if (m.n > this.shotN) { this.pendFin = m; }
  }
  applyFin(f) {
    const o = f.o, s = this.sim; this.pendFin = null; this.sim.load(dec(f.pos)); s.rec = true;
    for (let i = 0; i < 16; i++) { this.px[i] = s.x[i]; this.py[i] = s.y[i]; }
    this.grp = o.g; this.brk = false; this.turn = o.nt; this.hand = !!(o.h && !o.ov); this.paintHud();
    if (o.ov) { this.state = 'over'; this.showEnd(o); return; }
    if (this.hand) { this.state = 'place'; this.opAim = null; this.setStatus(); this.paintCtl(); toast(this.turn === this.seat ? 'La blanche est tombée : pose-la où tu veux.' : 'La blanche est tombée : l\'autre la replace.'); return; }
    this.beginAim();
  }
  showEnd(o) {
    const win = o.w === this.seat, nm = this.names();
    const why = { 'noire': win ? 'Tu as empoché la noire en dernier !' : nm[o.w] + ' a empoché la noire en dernier.', 'noire-blanche': o.w === this.seat ? nm[1 - this.seat] + ' a empoché la noire avec la blanche.' : 'La noire est tombée avec la blanche : perdu.',
      'noire-trop-tot': o.w === this.seat ? 'La noire est tombée trop tôt chez ' + nm[1 - this.seat] + '.' : 'La noire est tombée avant la fin de tes billes.' }[o.why] || '';
    saves.result(this.ctx.gameId, oppOf(this), win ? 'w' : 'l'); this.finish(win, why); this.setStatus();
  }
  menu() {
    modal('Menu', [h('p', {}, 'Que veux-tu faire ?')], [{ label: 'Continuer', cls: '' }, { label: 'Règles', cls: 'sec', onclick: () => { this.showRules(); return false; } },
      { label: 'Recommencer', cls: 'sec', onclick: () => { if (this.remi) this.ctx.restart(); else this.askReplay(); } }, { label: 'Quitter la partie', cls: 'warn', onclick: () => this.ctx.exit() }]);
  }
  showRules() { modal('Billard du capitaine', RULES.map((t, i) => h('div', { class: 'stepline' }, h('span', { class: 'num' }, String(i + 1)), h('span', {}, t))), [{ label: 'OK' }]); }
  /* ---------- Textes et bandeau ---------- */
  setStatus() {
    if (!this.status) return; const me = this.turn === this.seat, who = this.remi ? 'Rémi' : this.oppA.name; let t = '', cls = '';
    if (!this.started) t = ''; else if (this.over) t = ''; else if (this.state === 'roll') { t = 'Les billes roulent…'; cls = 'wait'; }
    else if (this.state === 'wait') { t = 'Les billes roulent…'; cls = 'wait'; }
    else if (this.state === 'place') { t = me ? 'Pose la blanche : glisse-la, puis « Poser »' : who + ' replace la blanche…'; if (!me) cls = 'wait'; }
    else if (me) { const al = []; for (let i = 1; i < 16; i++) if (this.sim.al[i]) al.push(i); const tg = targetsOf(al, this.grp, this.seat); t = this.brk ? 'À toi : casse le triangle !' : tg.length === 1 && tg[0] === 8 ? 'À toi : vise la noire (8) !' : 'À toi : vise et tire'; }
    else { t = who + ' vise…'; cls = 'wait'; }
    this.status.textContent = t; this.status.className = 'bd-status ' + cls;
  }
  paintHud() {
    const nm = this.names(), mk = (seat) => {
      const g = this.grp[seat], dots = []; if (g) { for (let k = 1; k <= 7; k++) { const n = g === 's' ? k : k + 8; dots.push(h('i', { class: (this.sim.al[n] ? '' : 'out ') + (g === 'r' ? 'st' : ''), style: 'background:' + (g === 'r' ? '#f3efe2' : COL[k]) + (g === 'r' ? ';border-color:' + COL[k] : '') })); } }
      return [h('b', {}, nm[seat]), h('span', {}, g ? GNAME[g] : (this.started ? 'table ouverte' : '')), h('div', { class: 'bd-dots' }, ...dots)];
    };
    this.hudL.replaceChildren(...mk(this.seat)); this.hudR.replaceChildren(...mk(1 - this.seat));
    this.hudL.classList.toggle('on', this.turn === this.seat); this.hudR.classList.toggle('on', this.turn !== this.seat);
  }
  /* ---------- Sons et vibration ---------- */
  snd(k, v = 0) {
    const n = performance.now(); if (n - (this.sndT[k] || 0) < 40) return; this.sndT[k] = n; const s = this.s;
    if (k === 'bb') s.beep(clamp(780 + v * 1.5, 700, 1500), 30, 'triangle', clamp(v / 450, .05, .22));
    else if (k === 'rail') s.beep(clamp(150 + v * 0.3, 150, 300), 55, 'triangle', clamp(v / 400, .05, .18));
    else if (k === 'hit') { s.beep(520, 40, 'square', .1 + v * .1); }
    else if (k === 'pot') { s.beep(250, 140, 'sine', .22); s.whoosh(260, 900, 150, .12); s.vibrate(40); }
    else if (k === 'wave') s.whoosh(1500, 220, 700, [.03, .05, .09][this.mer] || .04);
  }
  /* ---------- Boucle ---------- */
  update(dt) {
    if (!this.started) { this.draw(); return; }
    this.clock += dt; const s = this.sim;
    if (this.state === 'roll') {
      this.acc += dt; let n = 0;
      while (this.acc >= DT && n < 14 && !s.ended()) { const a = slopeAcc(this.sea, (this.n0 + s.tick) * DT); s.step(a[0], a[1]); this.acc -= DT; n++; }
      this.wt = (this.n0 + s.tick) * DT; this.eat();
      if (s.ended()) this.endShot();
    } else this.wt += dt;
    if (this.state === 'wait') { this.waitT += dt; if (this.waitT > (this.waitN || 0) + 1 && this.waitN < 4 && this.cur) { this.waitN = (this.waitN || 0) + 1; this.net.send('bneed', { n: this.cur.n }); } if (this.waitT > 5 && this.local) this.applyFin(this.local); }
    else this.waitN = 0;
    const sg = seaAt(this.sea, this.wt)[0] >= 0 ? 1 : -1; if (sg !== this.lastSea) { if (this.lastSea) this.snd('wave'); this.lastSea = sg; }
    if (this.canAim() && !this.drag && !this.pulling && this.s.orientSeen && Math.abs(this.s.tilt) > 0.3) { this.aim.a = Math.round((this.aim.a + this.s.tilt * dt * 0.5) * 10000) / 10000; this.sendAim(); }
    if (this.opAim && performance.now() - this.opAim.at > 1500 && this.state !== 'aim') this.opAim = null;
    if (this.remi) this.remiThink(dt);
    this.fx = this.fx.filter(f => (f.t += dt) < f.d); this.falls = this.falls.filter(f => (f.t += dt) < 0.4);
    if (this.cueAnim) { this.cueAnim.t += dt; if (this.cueAnim.t > 0.35) this.cueAnim = null; }
    this.spin(); this.draw();
  }
  /** Les billes tournent selon leur roulement (orientation 3D : le numéro suit le mouvement). */
  spin() {
    const s = this.sim;
    for (let i = 0; i < 16; i++) {
      if (!s.al[i]) continue; const dx = s.x[i] - this.px[i], dy = -(s.y[i] - this.py[i]), d = Math.hypot(dx, dy); this.px[i] = s.x[i]; this.py[i] = s.y[i];
      if (d < 1e-5 || d > 40) continue; const a = d / R / 2, sn = Math.sin(a) / d;
      this.oriQ[i] = qnorm(qmul([Math.cos(a), -dy * sn, dx * sn, 0], this.oriQ[i]));
    }
  }
  /** Sons, éclaboussures et chutes des billes pendant le coup. */
  eat() {
    const s = this.sim; for (const e of s.ev) {
      if (e.k === 'bb') { this.snd('bb', e.v); this.fx.push({ k: 'spark', x: e.x, y: e.y, t: 0, d: 0.18 }); }
      else if (e.k === 'rail') this.snd('rail', e.v);
      else if (e.k === 'pot') { this.snd('pot'); this.falls.push({ i: e.i, x: e.x, y: e.y, p: e.p, t: 0 }); this.paintHud(); }
    }
    s.ev.length = 0;
  }
  /* ---------- Dessin ---------- */
  draw() {
    this.begin(); const g = this.g;
    this.drawBack(g); this.drawTable(g);
    if (this.started) this.drawBalls(g);
    if (this.started && this.state === 'aim') this.drawAim(g);
    this.endDraw(); this.drawClino();
  }
  drawBack(g) {
    // mer vue du DESSUS (même point de vue que le pont et la table) : eau profonde, crêtes d'écume qui défilent, reflets ; la houle décale et incline les vagues
    const [tx, ty] = seaAt(this.sea, this.wt), t = this.clock, sh = tx * 60, dy = ty * 20;
    g.save(); g.beginPath(); g.rect(0, 0, CW, 64); g.clip();
    let gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, '#0b3f6e'); gr.addColorStop(1, '#14609a'); g.fillStyle = gr; g.fillRect(0, 0, CW, 64);
    g.lineCap = 'round';
    for (let k = 0; k < 7; k++) { const y0 = ((k * 11 + t * 9 + dy) % 77 + 77) % 77 - 8; g.strokeStyle = 'rgba(220,240,255,' + (0.18 + 0.1 * (k % 3)) + ')'; g.lineWidth = 1.4 + (k % 2);
      g.beginPath(); for (let x = -10; x <= CW + 10; x += 8) { const yy = y0 + Math.sin(x * 0.045 + k * 1.7 + t * 0.8) * 3 + (x - CX) * tx * 0.15; x === -10 ? g.moveTo(x + sh * 0.1, yy) : g.lineTo(x + sh * 0.1, yy); } g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.55)'; for (let k = 0; k < 14; k++) { const x = ((k * 53 + t * 14 + sh) % (CW + 20) + CW + 20) % (CW + 20) - 10, y = (k * 29) % 60 + 2; if (Math.sin(t * 3 + k) > 0.6) { g.beginPath(); g.arc(x, y, 1.3, 0, TAU); g.fill(); } }
    gr = g.createLinearGradient(0, 50, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(235,248,255,.55)'); g.fillStyle = gr; g.fillRect(0, 50, CW, 14);
    g.restore();
    gr = g.createLinearGradient(0, 62, 0, 84); gr.addColorStop(0, '#9a6a3a'); gr.addColorStop(1, '#4a2a12'); g.fillStyle = gr; g.fillRect(0, 62, CW, 22);
    g.fillStyle = '#c28a52'; g.fillRect(0, 62, CW, 3); g.strokeStyle = '#2a160a'; g.lineWidth = 1.2; for (let x = 12; x < CW; x += 38) { g.beginPath(); g.moveTo(x, 65); g.lineTo(x, 84); g.stroke(); }
    g.strokeStyle = '#d8c08a'; g.lineWidth = 2.2; g.beginPath(); for (let x = 0; x <= CW; x += 6) { const y = 74 + Math.sin(x * 0.09) * 1.5; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
    // pont : planches raccordables, dans le sens de la table
    g.save(); g.beginPath(); g.rect(0, 84, CW, CH - 84); g.clip(); const pl = imgOk('planches');
    if (pl) { if (!Billard.deck) { const c = document.createElement('canvas'); c.width = pl.naturalHeight; c.height = pl.naturalWidth; const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(pl, 0, 0); Billard.deck = c; } const pat = g.createPattern(Billard.deck, 'repeat'); g.save(); g.scale(0.62, 0.62); g.fillStyle = pat; g.fillRect(0, 130, CW / 0.62, CH / 0.62); g.restore(); } else { g.fillStyle = '#6d4526'; g.fillRect(0, 84, CW, CH); }
    g.fillStyle = '#00000022'; g.fillRect(0, 84, CW, 6); g.restore();
  }
  /** Décor posé sur le pont, à côté de la table (jamais dessus) ; puis la table elle-même. */
  drawTable(g) {
    const dec = (n, x, y, w, rot = 0, a = 1) => { const i = imgOk(n); if (!i) return; g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha = a; g.shadowColor = '#0008'; g.shadowBlur = 5; g.shadowOffsetX = 2; g.shadowOffsetY = 3; g.drawImage(i, -w / 2, -w * i.naturalHeight / i.naturalWidth / 2, w, w * i.naturalHeight / i.naturalWidth); g.restore(); };
    dec('corde', 40, 330, 58, -0.3); dec('boussole', 321, 128, 36, 0.2); dec('mouette', 328, 402, 17, 0.5); dec('craie', 38, 150, 21, 0.4);
    const ti = imgOk('table');
    if (ti) { g.save(); g.shadowColor = '#0009'; g.shadowBlur = 12; g.shadowOffsetX = 4; g.shadowOffsetY = 6; g.translate(CX, CY); g.rotate(Math.PI / 2); g.scale(IMG_K, IMG_K); g.drawImage(ti, -ti.naturalWidth / 2, -ti.naturalHeight / 2); g.restore(); }
    else { g.fillStyle = '#1f7a3a'; g.fillRect(CX - W / 2 * SC, CY - H2 * SC, W * SC, L * SC); }
    // la pente se voit aussi sur le tapis : le côté qui monte est un peu plus éclairé
    const [tx, ty] = seaAt(this.sea, this.wt), a = Math.min(0.2, Math.hypot(tx, ty) * 2.6); if (a > 0.01) { const x0 = CX - W / 2 * SC, x1 = CX + W / 2 * SC, y0 = CY - H2 * SC, y1 = CY + H2 * SC; const gr = g.createLinearGradient(CX - tx * 4000, CY - ty * 4000 * 0.5, CX + tx * 4000, CY + ty * 4000 * 0.5); gr.addColorStop(0, `rgba(255,255,220,${a})`); gr.addColorStop(1, `rgba(0,20,10,${a})`); g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, y1 - y0); }
  }
  circle(g, cx, cy, r) { const q = pj(cx, cy); g.beginPath(); g.arc(q[0], q[1], r * SC, 0, TAU); }
  /** Une bille : sphère ombrée, numéro (deux pastilles opposées), bande des rayées, reflet. q : orientation. */
  ball(g, cx, cy, rr, n, q, dark = 0) {
    const [ex, ey, ez] = axes(q), col = COL[colIdx(n)];
    g.save(); g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.clip();
    const sp = (v) => v[2] >= 0 ? [cx + rr * v[0], cy - rr * v[1]] : (() => { const l = Math.hypot(v[0], v[1]) || 1; return [cx + rr * v[0] / l, cy - rr * v[1] / l]; })();
    if (n === 0) g.fillStyle = COL[0]; else if (n > 8) g.fillStyle = '#f3efe2'; else g.fillStyle = col; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
    if (n > 8) {
      g.fillStyle = col; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); g.fillStyle = '#f3efe2'; const hh = 0.56, sq = Math.sqrt(1 - hh * hh);
      for (const sg of [1, -1]) { const pts = []; let vis = 0; for (let k = 0; k < 28; k++) { const th = k / 28 * TAU, c = Math.cos(th) * sq, s = Math.sin(th) * sq, P = [ez[0] * sg * hh + ex[0] * c + ey[0] * s, ez[1] * sg * hh + ex[1] * c + ey[1] * s, ez[2] * sg * hh + ex[2] * c + ey[2] * s]; if (P[2] > 0) vis++; pts.push(sp(P)); }
        if (vis) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill(); } }
    }
    const disc = (d, eu, ev, txt, dot) => {
      if (d[2] <= 0.03) return; const k = rr / 40; g.save(); g.transform(k * eu[0], -k * eu[1], k * ev[0], -k * ev[1], cx + rr * d[0], cy - rr * d[1]);
      if (dot) { g.fillStyle = '#c8281e'; g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fill(); }
      else { g.fillStyle = n === 8 ? '#f3efe2' : '#fffdf2'; g.beginPath(); g.arc(0, 0, 19, 0, TAU); g.fill(); g.scale(1, -1); g.fillStyle = '#111'; g.font = 'bold 23px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 0, 1.5); }
      g.restore();
    };
    const neg = v => [-v[0], -v[1], -v[2]];
    if (n === 0) { disc(ex, ey, ez, '', true); disc(neg(ex), neg(ey), ez, '', true); disc(ey, neg(ex), ez, '', true); disc(neg(ey), ex, ez, '', true); }
    else { disc(ex, ey, ez, String(n)); disc(neg(ex), neg(ey), ez, String(n)); }
    let gr = g.createRadialGradient(cx - rr * .35, cy - rr * .4, rr * .1, cx, cy, rr * 1.05); gr.addColorStop(0, '#ffffff00'); gr.addColorStop(0.55, '#00000000'); gr.addColorStop(1, '#000000a8'); g.fillStyle = gr; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
    gr = g.createRadialGradient(cx - rr * .38, cy - rr * .42, 0, cx - rr * .38, cy - rr * .42, rr * .5); gr.addColorStop(0, '#ffffffd0'); gr.addColorStop(1, '#ffffff00'); g.fillStyle = gr; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
    if (dark) { g.fillStyle = '#000'; g.globalAlpha = dark; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); }
    g.restore();
  }
  drawBalls(g) {
    const s = this.sim, ids = []; for (let i = 0; i < 16; i++) if (s.al[i]) ids.push(i);
    for (const i of ids) { const q = pj(s.x[i] + 1.1, s.y[i] + 1.4, 0), r = R * q[2]; const rg = g.createRadialGradient(q[0], q[1], 0, q[0], q[1], r * 1.25); rg.addColorStop(0, '#000000a0'); rg.addColorStop(1, '#00000000'); g.fillStyle = rg; g.beginPath(); g.ellipse(q[0], q[1], r * 1.25, r * 1.1, 0, 0, TAU); g.fill(); }
    ids.sort((a, b) => s.y[a] - s.y[b]);
    for (const i of ids) { const q = pj(s.x[i], s.y[i], R); this.ball(g, q[0], q[1], R * q[2], i, this.oriQ[i]); }
    for (const f of this.falls) {
      const k = f.t / 0.4, P = POCKETS[f.p], tx = f.p < 4 ? (f.p % 2 ? W + 2.1 : -2.1) : (f.p === 5 ? W + 5 : -5), ty = f.p < 4 ? (f.p < 2 ? -2.1 : L + 2.1) : HP;
      const q = pj(f.x + (tx - f.x) * k, f.y + (ty - f.y) * k, R * (1 - k * 0.9)); this.ball(g, q[0], q[1], R * q[2] * (1 - k * 0.55), f.i, this.oriQ[f.i], k * 0.85);
    }
    for (const f of this.fx) { if (f.k === 'spark') { const q = pj(f.x, f.y, R), u = f.t / f.d; g.globalAlpha = (1 - u) * .8; g.fillStyle = '#fff6c8'; g.beginPath(); g.arc(q[0], q[1], (2 + u * 5) * q[2] / 2, 0, TAU); g.fill(); g.globalAlpha = 1; } }
    // queue : celle du joueur qui vise, ou le coup de queue qui part
    if (this.cueAnim && s.al[0]) { const c = this.cueAnim, u = Math.min(1, c.t / 0.1); this.cue(g, c.a, c.p * 30 * (1 - u) + 0, 1 - c.t / 0.35, true); }
    else if (this.state === 'aim' && s.al[0]) {
      if (this.turn === this.seat) this.cue(g, this.aim.a, this.aim.p * 30, 1);
      else if (this.opAim) this.cue(g, this.opAim.a, this.opAim.p * 30, 1);
    }
    if (this.state === 'place' && this.turn === this.seat && s.al[0]) { const q = pj(s.x[0], s.y[0], R), r = R * q[2] + 4 + Math.sin(this.clock * 6) * 1.5; g.strokeStyle = '#ffd24d'; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.arc(q[0], q[1], r, 0, TAU); g.stroke(); g.setLineDash([]); }
  }
  /** La queue (image, vue de dessus, embout bleu vers la blanche) : elle tourne autour de la blanche et recule avec la force. */
  cue(g, a, pull, alpha) {
    const s = this.sim, im = imgOk('queue'); if (!im) return; const d0 = R + 1.6 + pull, q = pj(s.x[0] - Math.cos(a) * d0, s.y[0] - Math.sin(a) * d0), k = 0.5;
    g.save(); g.globalAlpha = alpha; g.translate(q[0], q[1]); g.rotate(a + Math.PI / 2);
    g.shadowColor = '#0007'; g.shadowBlur = 3; g.shadowOffsetX = 2; g.shadowOffsetY = 3; g.drawImage(im, -im.naturalWidth * k / 2, 0, im.naturalWidth * k, im.naturalHeight * k); g.restore();
  }
  /** Où ira la blanche si on tire dans la direction a, sans tenir compte de la houle : [premier choc]. */
  predict(a) {
    const s = this.sim, ux = Math.cos(a), uy = Math.sin(a), cx = s.x[0], cy = s.y[0]; let bt = 1e9, hit = -1, rail = -1;
    for (let i = 1; i < 16; i++) { if (!s.al[i]) continue; const dx = s.x[i] - cx, dy = s.y[i] - cy, b = dx * ux + dy * uy; if (b <= 0) continue; const c = dx * dx + dy * dy - D2 * D2, disc = b * b - c; if (disc < 0) continue; const t = b - Math.sqrt(disc); if (t >= 0 && t < bt) { bt = t; hit = i; } }
    const tr = (p, v, lim) => v > 1e-9 ? (lim - p) / v : v < -1e-9 ? (lim - p) / v : 1e9;
    const cand = [[tr(cx, ux, W - R), 1], [tr(cx, ux, R), 1], [tr(cy, uy, L - R), 0], [tr(cy, uy, R), 0]]; let rt = 1e9, rv = 0; for (const [t, v] of cand) if (t > 0 && t < rt) { rt = t; rv = v; }
    if (rt < bt) return { t: rt, bounce: rv ? [-ux, uy] : [ux, -uy], x: cx + ux * rt, y: cy + uy * rt };
    if (hit < 0) return { t: 80, x: cx + ux * 80, y: cy + uy * 80 };
    const gx = cx + ux * bt, gy = cy + uy * bt, nx = (s.x[hit] - gx) / D2, ny = (s.y[hit] - gy) / D2, dn = ux * nx + uy * ny; let tx = ux - dn * nx, ty = uy - dn * ny; const tl = Math.hypot(tx, ty);
    return { t: bt, hit, x: gx, y: gy, ob: [nx, ny], cb: tl > 0.02 ? [tx / tl, ty / tl, tl] : null };
  }
  drawAim(g) {
    if (this.turn !== this.seat || this.pauseLock) return; const s = this.sim, P = this.predict(this.aim.a), cx = s.x[0], cy = s.y[0], Z = R;
    const L1 = (x0, y0, x1, y1) => { const a = pj(x0, y0, Z), b = pj(x1, y1, Z); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); };
    g.save(); g.lineCap = 'round'; g.setLineDash([7, 6]); g.lineWidth = 2; g.strokeStyle = '#ffffffd8'; L1(cx, cy, P.x, P.y); g.setLineDash([]);
    if (P.hit) {
      this.circle(g, P.x, P.y, R, Z); g.lineWidth = 1.6; g.strokeStyle = '#ffffffcc'; g.stroke();
      g.lineWidth = 2.4; g.strokeStyle = '#ffd24d'; L1(s.x[P.hit], s.y[P.hit], s.x[P.hit] + P.ob[0] * 34, s.y[P.hit] + P.ob[1] * 34);
      if (P.cb) { g.strokeStyle = '#ffffffaa'; g.lineWidth = 1.6; L1(P.x, P.y, P.x + P.cb[0] * 20 * P.cb[2], P.y + P.cb[1] * 20 * P.cb[2]); }
    } else if (P.bounce) { g.setLineDash([4, 6]); g.lineWidth = 1.6; g.strokeStyle = '#ffffff99'; L1(P.x, P.y, P.x + P.bounce[0] * 50, P.y + P.bounce[1] * 50); g.setLineDash([]); }
    g.restore();
  }
  /** Petit niveau à bulle : la flèche montre où roulent les billes, la bulle va du côté qui monte. */
  drawClino() {
    const c = this.cli, x = c.getContext('2d'), [tx, ty] = seaAt(this.sea, this.wt), a = slopeAcc(this.sea, this.wt), ratio = Math.hypot(a[0], a[1]) / FRIC;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 96, 96); x.translate(48, 48);
    let gr = x.createRadialGradient(0, 0, 4, 0, 0, 44); gr.addColorStop(0, '#2a6a52'); gr.addColorStop(1, '#0b2a20'); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 44, 0, TAU); x.fill();
    x.lineWidth = 6; x.strokeStyle = '#c9803f'; x.stroke(); x.lineWidth = 1.5; x.strokeStyle = '#e6b878'; x.beginPath(); x.arc(0, 0, 40.5, 0, TAU); x.stroke();
    x.strokeStyle = '#ffffff40'; x.lineWidth = 1; x.beginPath(); x.moveTo(-34, 0); x.lineTo(34, 0); x.moveTo(0, -34); x.lineTo(0, 34); x.stroke(); x.beginPath(); x.arc(0, 0, 11, 0, TAU); x.stroke();
    const m = 0.08, bx = clamp(-tx / m, -1, 1) * 26, by = clamp(-ty / m, -1, 1) * 26;
    x.fillStyle = '#d8f6ffcc'; x.beginPath(); x.arc(bx, by, 8, 0, TAU); x.fill(); x.fillStyle = '#ffffffcc'; x.beginPath(); x.arc(bx - 2.5, by - 2.5, 2.5, 0, TAU); x.fill();
    const L2 = Math.hypot(tx, ty); if (L2 > 0.002) { const k = clamp(L2 / m, 0.18, 1) * 30, dx = tx / L2 * k, dy = ty / L2 * k, col = ratio < 0.7 ? '#27e0b3' : ratio < 1 ? '#ffb020' : '#ff5470'; x.strokeStyle = col; x.fillStyle = col; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); x.moveTo(0, 0); x.lineTo(dx, dy); x.stroke(); const an = Math.atan2(dy, dx); x.beginPath(); x.moveTo(dx + Math.cos(an) * 8, dy + Math.sin(an) * 8); x.lineTo(dx + Math.cos(an + 2.5) * 8, dy + Math.sin(an + 2.5) * 8); x.lineTo(dx + Math.cos(an - 2.5) * 8, dy + Math.sin(an - 2.5) * 8); x.fill(); }
  }
  /* ---------- Rémi : il calcule vraiment ses tirs ---------- */
  remiThink(dt) {
    if (!this.started || this.over || this.turn !== 1 || this.pauseLock) return;
    if (this.state === 'place') {
      this.rpT = (this.rpT || 0) + dt; if (this.rpT < 1) return; this.rpT = 0;
      const pos = this.sim.save(); pos[0] = null; const al = []; for (let i = 1; i < 16; i++) if (pos[i]) al.push(i); const tg = targetsOf(al, this.grp, 1); let best = null, bs = -1e9;
      for (const [fx, fy] of [[0.25, 0.62], [0.5, 0.62], [0.75, 0.62], [0.25, 0.78], [0.5, 0.78], [0.75, 0.78], [0.35, 0.92], [0.65, 0.92]]) {
        const sp = freeSpot(pos, W * fx, L * fy, 0), p2 = pos.slice(); p2[0] = sp; const c = candidates(p2, tg)[0], sc = c ? c.score : -50; if (sc > bs || (sc === bs && Math.random() < .3)) { bs = sc; best = sp; }
      }
      const q = best || HEAD; this.placed(Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100); return;
    }
    if (this.state !== 'aim') return;
    if (!this.rp) { const pl = this.remiPlan(); this.rp = { t: 0, a0: this.aim.a, plan: pl, hold: 1.0 + Math.random() * 0.6, w: 0 }; this.opAim = { a: this.aim.a, p: 0, at: performance.now() }; }
    const r = this.rp; r.t += dt; const turnT = 0.9, pullT = 0.6;
    if (r.t < r.hold) { const k = Math.min(1, r.t / turnT), e = k * k * (3 - 2 * k); let da = r.plan.a - r.a0; da = Math.atan2(Math.sin(da), Math.cos(da)); this.opAim = { a: r.a0 + da * e, p: 0, at: performance.now() }; this.aim.a = this.opAim.a; }
    else if (r.t < r.hold + pullT) { const k = (r.t - r.hold) / pullT; this.opAim = { a: r.plan.a, p: r.plan.p * k, at: performance.now() }; }
    else { const pl = r.plan; this.opAim = null; this.aim.a = pl.a; this.fire(1, pl.a, pl.p, r.w); }
  }
  remiPlan() {
    const lv = level(), s = this.sim, pos = s.save(), sig = [0.11, 0.07, 0.035, 0.013, 0.003][lv - 1], rnd = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    const w0 = Math.round((this.wt + 3) / DT); if (this.rp) this.rp.w = w0;
    if (this.brk) { const dx = W / 2 - pos[0][0], dy = RACK_Y - D2 - pos[0][1]; return { a: Math.atan2(dy, dx) + rnd() * sig, p: 0.78 + lv * 0.04 }; }
    const al = []; for (let i = 1; i < 16; i++) if (pos[i]) al.push(i); const tg = targetsOf(al, this.grp, 1), cs = candidates(pos, tg);
    if (!cs.length) { let b = null, bd = 1e9; for (const n of tg) { const d = Math.hypot(pos[n][0] - pos[0][0], pos[n][1] - pos[0][1]); if (d < bd) { bd = d; b = n; } } const t = pos[b || al[0]]; return { a: Math.atan2(t[1] - pos[0][1], t[0] - pos[0][0]) + rnd() * sig, p: 0.35 }; }
    let pick = cs[0];
    if (lv >= 4) {
      const K = lv === 5 ? 6 : 3, offs = lv === 5 ? [0, 0.006, -0.006, 0.012, -0.012, 0.024, -0.024] : [0, 0.012, -0.012]; let bs = -1e9;
      for (const c of cs.slice(0, K)) for (const o of offs) {
        const a = Math.round((c.a + o) * 10000) / 10000, p = Math.round(c.p * 1000) / 1000, sc = this.trial(pos, a, p, c.n, w0) + c.score * 0.05 - Math.abs(o) * 20;
        if (sc > bs) { bs = sc; pick = { a, p, n: c.n }; }
      }
    } else if (lv <= 2 && cs.length > 1 && Math.random() < 0.5 - lv * 0.2) pick = cs[Math.min(cs.length - 1, 1 + Math.floor(Math.random() * 3))];
    return { a: pick.a + rnd() * sig, p: clamp(pick.p * (1 + rnd() * (0.18 - lv * 0.03)), 0.15, 1) };
  }
  /** Essai sur le simulateur (houle comprise) : le tir empoche-t-il la bille visée sans faute ? */
  trial(pos, a, p, n, w0) {
    const sim = new Sim(); sim.rec = false; sim.load(pos); sim.strike(a, p); runShot(sim, this.sea, w0, 1800);
    const pot = sim.pot.map(q => q.n); let sc = 0; if (pot.includes(n)) sc += 100; if (pot.includes(0)) sc -= 120; if (pot.includes(8) && n !== 8) sc -= 300;
    for (const k of pot) if (k && k !== n && k !== 8 && typeOf(k) === typeOf(n)) sc += 12; else if (k && k !== 8 && k !== n) sc -= 6; return sc;
  }
}

const segDist = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0; return Math.hypot(px - ax - dx * t, py - ay - dy * t); };
const PKT = [[2, 2], [W - 2, 2], [2, L - 2], [W - 2, L - 2], [1, HP], [W - 1, HP]];
/** Tirs possibles : pour chaque bille visée et chaque poche, la bille fantôme (là où la blanche doit toucher), les chemins libres, la force utile. Meilleurs d'abord. */
export function candidates(pos, targets) {
  const C = pos[0], out = [];
  for (const n of targets) {
    const B = pos[n]; if (!B) continue;
    for (const P of PKT) {
      const dx = P[0] - B[0], dy = P[1] - B[1], dbp = Math.hypot(dx, dy); if (dbp < 1) continue; const ux = dx / dbp, uy = dy / dbp, gx = B[0] - ux * D2, gy = B[1] - uy * D2;
      if (gx < R || gx > W - R || gy < R || gy > L - R) continue;
      const cx = gx - C[0], cy = gy - C[1], dcg = Math.hypot(cx, cy); if (dcg < 0.5) continue; const vx = cx / dcg, vy = cy / dcg, cosT = vx * ux + vy * uy; if (cosT < 0.2) continue;
      let ok = true; for (let k = 1; k < 16 && ok; k++) { if (k === n || !pos[k]) continue; if (segDist(pos[k][0], pos[k][1], C[0], C[1], gx, gy) < D2 - 0.2 || segDist(pos[k][0], pos[k][1], B[0], B[1], P[0], P[1]) < D2 - 0.2) ok = false; }
      if (!ok) continue;
      const vb = speedFor(dbp + 25), vc = vb / cosT, v0 = speedFor(stopDist(vc) + dcg);
      out.push({ n, a: Math.atan2(vy, vx), p: clamp(v0 / VMAX, 0.18, 1), score: cosT * 100 - dcg * 0.25 - dbp * 0.2, cosT });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

export default { id: 'billard', name: 'Billard du capitaine', short: 'Un billard sur le pont d\'un bateau qui tangue : la pente fait rouler les billes !', how: RULES, create: ctx => new Billard(ctx) };

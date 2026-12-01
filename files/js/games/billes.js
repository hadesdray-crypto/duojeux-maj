// Course de billes : un long parcours en bois vu en perspective qui défile. Incline en avant pour rouler, de côté pour diriger.
// Les montées te ralentissent, les descentes t'accélèrent, les virages te poussent vers l'extérieur. Sortir de la piste = tu réapparais
// au même endroit après une pause. Chacun a son propre parcours (même longueur, même difficulté) ; tu vois l'avancement de l'autre.
import { Duo, rng } from '../core/kit.js';
import { h, clamp } from '../core/util.js';
import { winBadge } from '../core/winfx.js';
import { tiltSetup, calibPhase, gameMenu, rulesList } from '../core/calib.js';

const STEP = 4, W = 360, H = 520, HY = 196, F = 300, HC = 5.6, CB = 7, EV = 2.2, ZNEAR = 4.7, SEGZ = 3, NS = 90, TAIL = 140;
const smooth = (a, n) => { const o = a.slice(); for (let i = 0; i < a.length; i++) { let t = 0, c = 0; for (let j = -n; j <= n; j++) { const q = a[i + j]; if (q != null) { t += q; c++; } } o[i] = t / c; } return o; };

// --- Bille 3D : orientation = matrice 3x3 (corps -> écran : x droite, y haut, z vers le regard) ---
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** Compose la rotation courante avec un roulement (ax autour de l'axe gauche-droite, az autour de l'axe avant-arrière), angles en radians. */
function spin(M, ax, az) {
  M = M || I3; const ca = Math.cos(ax), sa = Math.sin(ax), cz = Math.cos(az), sz = Math.sin(az);
  // R = Rz(az) * Rx(ax) ; nouvelle M = R * M
  const Rx = [1, 0, 0, 0, ca, -sa, 0, sa, ca], Rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1], mul = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
  const N = mul(mul(Rz, Rx), M);
  // renormalisation (évite la dérive numérique)
  let x = [N[0], N[1], N[2]], y = [N[3], N[4], N[5]]; const nx = Math.hypot(...x); x = x.map(v => v / nx); const d = x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; y = y.map((v, i) => v - d * x[i]); const ny = Math.hypot(...y); y = y.map(v => v / ny);
  return [x[0], x[1], x[2], y[0], y[1], y[2], x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
}
const PAL_ME = { core: '#073f4a', base: '#0fa797', lite: '#7ff3dc', sw: ['#27e0b3', '#e9fffb', '#0b6f7e'], spot: '#ffd37a' };
const PAL_OP = { core: '#4a1424', base: '#c93a58', lite: '#ffa6b8', sw: ['#ff7a90', '#ffeef1', '#7d1a34'], spot: '#ffd37a' };
// motif intérieur en repère de la bille : trois spirales de verre d'un pôle à l'autre, un anneau clair incliné, quelques taches
const MOTIF = (() => {
  const sp = [], N = 30;
  for (let j = 0; j < 3; j++) { const a = []; for (let i = 0; i <= N; i++) { const t = i / N, ph = Math.PI * (.06 + .88 * t), ps = j * 2.0944 + t * 12.2; a.push([Math.sin(ph) * Math.cos(ps), Math.cos(ph), Math.sin(ph) * Math.sin(ps)]); } sp.push(a); }
  const ring = []; for (let i = 0; i <= N; i++) { const t = i / N * 6.2832, x = Math.cos(t), y = Math.sin(t) * .5, z = Math.sin(t) * .866; ring.push([x, y, z]); }
  const spots = [[.6, .5, .62], [-.7, .3, .65], [.1, -.8, .59], [-.3, .85, .43], [.85, -.3, .43]].map(p => { const n = Math.hypot(...p); return p.map(v => v / n); });
  return { sp, ring, spots };
})();
/** Dessine une bille de verre en 3D de rayon r centrée en (x, y) ; M = orientation ; n = nombre de points par spirale (qualité). */
function marble(g, x, y, r, M, pal, n) {
  const st = Math.max(1, Math.round(30 / n)), pr = p => { const vx = M[0] * p[0] + M[1] * p[1] + M[2] * p[2], vy = M[3] * p[0] + M[4] * p[1] + M[5] * p[2], vz = M[6] * p[0] + M[7] * p[1] + M[8] * p[2]; return [x + vx * r, y - vy * r, vz, vx, vy]; };
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
  const bs = g.createRadialGradient(x - r * .3, y - r * .35, r * .05, x, y, r); bs.addColorStop(0, pal.lite); bs.addColorStop(.35, pal.base); bs.addColorStop(1, pal.core); g.fillStyle = bs; g.fillRect(x - r, y - r, r * 2, r * 2);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const ribbon = (a, front, wide, cs) => {
    const q = []; for (let i = 0; i < a.length; i += st) q.push(pr(a[i])); if ((a.length - 1) % st) q.push(pr(a[a.length - 1]));
    for (let i = 1; i < q.length; i++) {
      const p0 = q[i - 1], p1 = q[i], z = (p0[2] + p1[2]) / 2; if (front ? z < .02 : z > -.02) continue;
      const az = Math.abs(z), k = front ? .3 + .7 * Math.pow(az, .6) : .45, f = front ? 1 : .72;
      g.globalAlpha = (front ? .92 : .2) * clamp(az * 2.5, 0, 1); g.strokeStyle = cs; g.lineWidth = r * wide * k;
      g.beginPath(); g.moveTo(x + (p0[0] - x) * f, y + (p0[1] - y) * f); g.lineTo(x + (p1[0] - x) * f, y + (p1[1] - y) * f); g.stroke();
    }
  };
  for (let j = 0; j < 3; j++) ribbon(MOTIF.sp[j], false, .2, pal.sw[2]);
  ribbon(MOTIF.ring, false, .1, pal.sw[1]);
  for (let j = 0; j < 3; j++) ribbon(MOTIF.sp[j], true, .24, pal.sw[j === 1 ? 2 : 0]);
  for (let j = 0; j < 3; j++) ribbon(MOTIF.sp[j], true, .08, pal.sw[1]);
  ribbon(MOTIF.ring, true, .09, pal.sw[1]);
  g.globalAlpha = 1;
  for (const s of MOTIF.spots) { const p = pr(s); if (p[2] < .05) continue; g.save(); g.translate(p[0], p[1]); g.rotate(Math.atan2(p[4], p[3])); g.scale(Math.max(.15, p[2]), 1); g.fillStyle = pal.spot; g.globalAlpha = .85 * clamp(p[2] * 2, 0, 1); g.beginPath(); g.arc(0, 0, r * .1, 0, 7); g.fill(); g.restore(); }
  g.globalAlpha = 1;
  // assombrissement vers le bord (seule la moitié avant est visible) + ombrage sphérique
  const ed = g.createRadialGradient(x - r * .15, y - r * .2, r * .3, x, y, r); ed.addColorStop(0, '#00141800'); ed.addColorStop(.7, '#00141855'); ed.addColorStop(1, '#001418cc'); g.fillStyle = ed; g.fillRect(x - r, y - r, r * 2, r * 2);
  const sd = g.createLinearGradient(x - r * .6, y - r * .7, x + r * .8, y + r * .9); sd.addColorStop(0, '#ffffff10'); sd.addColorStop(.5, '#00000000'); sd.addColorStop(1, '#00000066'); g.fillStyle = sd; g.fillRect(x - r, y - r, r * 2, r * 2);
  // reflet de la piste en bois, en bas de la bille
  const rf = g.createRadialGradient(x + r * .05, y + r * .95, 0, x + r * .05, y + r * .95, r * .75); rf.addColorStop(0, '#ffc77866'); rf.addColorStop(1, '#ffc77800'); g.fillStyle = rf; g.fillRect(x - r, y, r * 2, r);
  // reflet spéculaire fixe (lumière en haut à gauche)
  g.save(); g.translate(x - r * .36, y - r * .42); g.rotate(-.7); g.scale(1, .55); const sp = g.createRadialGradient(0, 0, 0, 0, 0, r * .36); sp.addColorStop(0, '#ffffffee'); sp.addColorStop(.5, '#ffffff66'); sp.addColorStop(1, '#ffffff00'); g.fillStyle = sp; g.beginPath(); g.arc(0, 0, r * .36, 0, 7); g.fill(); g.restore();
  g.fillStyle = '#fff'; g.globalAlpha = .9; g.beginPath(); g.arc(x - r * .42, y - r * .5, Math.max(.7, r * .06), 0, 7); g.fill(); g.globalAlpha = 1;
  g.restore();
  g.strokeStyle = '#00101466'; g.lineWidth = Math.max(.6, r * .05); g.beginPath(); g.arc(x, y, r - g.lineWidth / 2, 0, 7); g.stroke();
  // fine lueur claire au bord bas-droit (lumière de la piste)
  g.strokeStyle = '#a8ffee44'; g.lineWidth = Math.max(.6, r * .06); g.beginPath(); g.arc(x, y, r - r * .1, .2, 1.3); g.stroke();
}

/** Parcours : mêmes morceaux pour tous (donc même longueur et même difficulté), mais dans un ordre et avec des sens tirés au sort. */
export function makeTrack(seed) {
  const r = rng(seed), sg = () => (r() < .5 ? -1 : 1), tp = [];
  const kinds = ['curve', 'curve', 'curve', 'chicane', 'chicane', 'bump', 'bump', 'dip', 'hillcurve', 'long'];
  for (let i = kinds.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const keys = [{ len: 60, k: 0, g: 0 }];
  for (const t of kinds) {
    const s1 = sg(), m = .8 + r() * .5;
    if (t === 'curve') keys.push({ len: 90, k: s1 * m / 62, g: 0 }, { len: 30, k: 0, g: 0 });
    else if (t === 'chicane') keys.push({ len: 55, k: s1 * m / 48, g: 0 }, { len: 55, k: -s1 * m / 48, g: 0 }, { len: 20, k: 0, g: 0 });
    else if (t === 'bump') keys.push({ len: 60, k: 0, g: .09 }, { len: 60, k: 0, g: -.09 }, { len: 20, k: 0, g: 0 });
    else if (t === 'dip') keys.push({ len: 60, k: 0, g: -.09 }, { len: 60, k: 0, g: .09 }, { len: 20, k: 0, g: 0 });
    else if (t === 'hillcurve') keys.push({ len: 90, k: s1 * m / 70, g: .07 }, { len: 70, k: -s1 * m / 70, g: -.07 }, { len: 20, k: 0, g: 0 });
    else keys.push({ len: 130, k: 0, g: .06 }, { len: 60, k: 0, g: 0 }, { len: 110, k: s1 / 80, g: -.07 });
  }
  keys.push({ len: 80, k: 0, g: 0 });
  const L = keys.reduce((a, q) => a + q.len, 0), n = Math.ceil((L + TAIL) / STEP) + 8; let kap = [], slo = []; let acc = 0, ki = 0;
  for (let i = 0; i < n; i++) { const s = i * STEP; while (ki < keys.length - 1 && s >= acc + keys[ki].len) { acc += keys[ki].len; ki++; } const q = s < L ? keys[ki] : { k: 0, g: 0 }; kap.push(q.k * (1 + .5 * Math.min(1, s / L))); slo.push(q.g); }
  kap = smooth(smooth(kap, 4), 3); slo = smooth(smooth(slo, 4), 3);
  const el = [0]; for (let i = 1; i < n; i++) el.push(el[i - 1] + slo[i - 1] * STEP);
  const at = (a, s) => { const x = clamp(s / STEP, 0, a.length - 1.001), i = x | 0; return a[i] + (a[i + 1] - a[i]) * (x - i); };
  return { L, kap: s => at(kap, s), slo: s => at(slo, s), el: s => at(el, s), half: s => 3.6 - 1.3 * clamp(s / L, 0, 1) };
}
/** Un pas de physique (m, m/s). tx = inclinaison de côté (-1..1), ty = inclinaison avant/arrière (négatif = en avant). */
export function stepBall(T, b, tx, ty, dt) {
  const k = T.kap(b.s), gr = T.slo(b.s);
  const a = -ty * 7.5 - 30 * gr - .10 * b.v - .0016 * b.v * Math.abs(b.v);
  b.v = clamp(b.v + a * dt, -10, 40); if (Math.abs(b.v) < .15 && Math.abs(a) < .6) b.v = 0;
  b.s = Math.max(0, b.s + b.v * dt);
  const au = tx * 11 - k * b.v * b.v * .55 - 1.3 * b.uv;
  b.uv += au * dt; b.u += b.uv * dt;
}

class Billes extends Duo {
  constructor(ctx) {
    super(ctx); tiltSetup(this); this.ownCountdown = true; // la calibration se termine par son propre 3-2-1 (pas de double décompte)
    this.started = false; this.falls = 0; this.man = { x: 0, y: 0 }; this.opp = { p: 0, v: 0, f: 0 }; this.T = makeTrack(1); this.L = this.T.L; this.t = 0; this.b = { s: 0, v: 0, u: 0, uv: 0 }; this.fall = 0; this.fallAt = 0; this.sendT = 0; this.rot = 0;
    this.hud(h('span', {}, 'Vitesse 0'), h('span', {}, 'Plat'), h('span', {}, 'Chutes 0'));
    this.hudEl.style.fontSize = '.92em'; this.hudEl.style.whiteSpace = 'nowrap'; this.makeCanvas(W, H);
    const pad = (l, dx, dy) => h('button', { class: 'btn sec', style: 'touch-action:none', onpointerdown: e => { e.preventDefault(); this.man = { x: dx, y: dy }; }, onpointerup: () => { this.man = { x: 0, y: 0 }; }, onpointerleave: () => { this.man = { x: 0, y: 0 }; }, onpointercancel: () => { this.man = { x: 0, y: 0 }; } }, l);
    this.pads = h('div', { class: 'controls' }, pad('Gauche', -1, 0), pad('Freiner', 0, 1), pad('Avancer', 0, -1), pad('Droite', 1, 0)); this.root.append(this.pads);
    this.onNet('bp', m => { this.opp = { p: m.p, v: m.v, f: m.f || 0 }; });
    this.onNet('win', () => { if (!this.over) this.finish(false, this.oppA.name + ' est arrivé avant toi.'); });
    this.gate('Course de billes', 'Les règles :', seed => this.prep(seed));
    rulesList(this, ['Incline le téléphone en avant pour rouler, en arrière pour freiner, de côté pour diriger.', 'Les montées te ralentissent, les descentes t\'accélèrent. Dans un virage, la bille file vers l\'extérieur : incline vers l\'intérieur.', 'Sors de la piste et tu réapparais au même endroit, mais tu perds du temps.', 'Chacun a son propre parcours ; tu vois l\'avancement de l\'autre en haut. Premier à l\'arrivée gagne.']);
    gameMenu(this);
    this.loop(dt => this.update(dt));
  }
  prep(seed) {
    this.T = makeTrack((seed ^ (this.isHost ? 0x1234567 : 0x7654321)) >>> 0); this.L = this.T.L;
    calibPhase(this, { title: 'Calibration', text: 'Choisis ta manette (ou tiens le téléphone comme tu veux jouer et appuie sur « C\'est ma position »), puis appuie sur Prêt. Départ 3-2-1 quand les deux joueurs sont prêts.', go: () => { this.started = true; this.t = 0; this.b = { s: 0, v: 0, u: 0, uv: 0 }; this.say('Roule !'); } });
  }
  update(dt) {
    this.pads.style.display = this.s.orientSeen ? 'none' : '';
    if (!this.started || this.over) { this.draw(); return; }
    const s = this.s, b = this.b, T = this.T; this.t += dt;
    if (this.fall > 0) {
      this.fall -= dt; b.u += b.uv * dt; b.v = 0;
      if (this.fall <= 0) { b.u = 0; b.uv = 0; b.v = 0; }
    } else {
      const tx = (s.orientSeen ? s.tilt : 0) + this.man.x, ty = (s.orientSeen ? s.tiltY : 0) + this.man.y;
      const n = 2; for (let i = 0; i < n; i++) stepBall(T, b, clamp(tx, -1.3, 1.3), clamp(ty, -1.3, 1.3), dt / n);
      this.M = spin(this.M, -b.v * dt / .55, -b.uv * dt / .55);
      if (Math.abs(b.u) > T.half(b.s) + .3) { this.falls++; this.fall = 2; this.fallAt = this.t; b.uv = Math.sign(b.u) * Math.max(2, Math.abs(b.uv)); this.s.sfx('hit'); this.s.vibrate(150); this.hudEl.children[2].textContent = 'Chutes ' + this.falls; }
    }
    const gr = T.slo(b.s); this.hudEl.children[0].textContent = 'Vitesse ' + Math.round(Math.max(0, b.v) * 2); this.hudEl.children[1].textContent = gr > .025 ? 'Montée' : gr < -.025 ? 'Descente' : 'Plat';
    { const a = Math.round(clamp(b.s / this.L, 0, 1) * 100) + ' %', o = Math.round(clamp(this.opp.p, 0, 1) * 100) + ' %'; if (a !== this._a || o !== this._o) { this._a = a; this._o = o; this.setStat(a, o); } }
    this.sendT += dt; if (this.sendT > .2) { this.sendT = 0; this.net.send('bp', { p: +(b.s / this.L).toFixed(4), v: Math.round(Math.max(0, b.v) * 2), f: this.falls }); }
    if (b.s >= this.L) { this.net.send('bp', { p: 1, v: 0, f: this.falls }); this.net.send('win'); this.finish(true, 'Temps : ' + this.t.toFixed(1).replace('.', ',') + ' s, chutes : ' + this.falls); return; }
    this.draw();
  }
  draw() {
    if (!this.cv.width) return; this.begin(); const g = this.g, T = this.T, b = this.b;
    if (!this.phase) { this.bgFill(g, 0); this.stripe(g); this.endDraw(); return; }
    const sb = F / CB, yb = HY + HC * sb, now = performance.now(), dtr = Math.min(.05, (now - (this._tp || now)) / 1000); this._tp = now;
    // roulis de caméra dans les virages : 4 degrés au maximum, horizon incliné selon la courbure
    const rt = clamp(T.kap(b.s) * (this.started ? 1 : 0) / .028, -1, 1) * clamp(Math.abs(b.v) / 8, 0, 1) * .0698; this._roll = (this._roll || 0) + (rt - (this._roll || 0)) * Math.min(1, dtr * 4);
    g.save(); g.translate(W / 2, yb); g.rotate(-this._roll); g.scale(1.07, 1.07); g.translate(-W / 2, -yb);
    this.bgFill(g, 1);
    const sc = b.s - CB, Ec = T.el(b.s), camX = b.u * .8, P = [];
    let X = 0, th = 0;
    for (let k = 0; k <= NS; k++) {
      const z = Math.max(.01, k * SEGZ), s = sc + z; if (k > 0) { th += T.kap(s - SEGZ / 2) * SEGZ * .6; X += th * SEGZ; }
      if (z < ZNEAR - SEGZ) { P.push(null); continue; }
      const zz = Math.max(z, ZNEAR), sc2 = F / zz, y = HY + (HC - (T.el(Math.max(0, s)) - Ec) * EV) * sc2, hw = T.half(Math.max(0, s));
      P.push({ s, z: zz, y, cx: W / 2 + (X - camX) * sc2, hw: hw * sc2, sc2, gr: T.slo(Math.max(0, s)), half: hw });
    }
    for (let k = NS - 1; k >= 0; k--) {
      const a = P[k], c = P[k + 1]; if (!a || !c) continue; // a = proche, c = loin
      if (a.y <= c.y - .5 || c.y > H) continue;
      const par = Math.floor(Math.max(0, a.s) / 6) % 2, shade = clamp(1 - a.gr * 6, .55, 1.4), fog = clamp(a.z / 330, 0, 1), fk = 1 - fog * .55;
      const col = (r, gg, bb, m = 1) => `rgb(${Math.round(r * shade * fk * m)},${Math.round(gg * shade * fk * m)},${Math.round(bb * shade * fk * m)})`;
      const cf = (r, gg, bb) => `rgb(${Math.round(r * fk)},${Math.round(gg * fk)},${Math.round(bb * fk)})`; // sans effet de pente (rebords)
      g.fillStyle = par ? col(52, 36, 20) : col(44, 30, 16); g.fillRect(-60, c.y, W + 120, a.y - c.y + 1);
      const quad = (x1, y1, x2, y2, x3, y3, x4, y4, f) => { g.fillStyle = f; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4); g.closePath(); g.fill(); };
      const ay = a.y + .6, hr = .5, ya = a.y - hr * a.sc2, yc = c.y - hr * c.sc2, e1 = a.hw * 1.14, e2 = c.hw * 1.14, sh1 = a.hw * 1.14 + a.sc2 * .45, sh2 = c.hw * 1.14 + c.sc2 * .45;
      // ombre portée des rebords sur la table
      quad(a.cx - e1, ay, a.cx - sh1, ay, c.cx - sh2, c.y, c.cx - e2, c.y, '#0000003a'); quad(a.cx + e1, ay, a.cx + sh1, ay, c.cx + sh2, c.y, c.cx + e2, c.y, '#0000003a');
      // planches de la piste
      quad(a.cx - a.hw, ay, a.cx + a.hw, ay, c.cx + c.hw, c.y, c.cx - c.hw, c.y, par ? col(154, 114, 64) : col(138, 99, 53));
      // veinage : fils clairs et sombres dans le sens de la piste, joint entre les planches
      if (a.z < 200) {
        const fs = par ? [-.68, -.2, .35, .7] : [-.45, .1, .55, -.85], lw = Math.max(.5, a.sc2 * .035);
        g.lineWidth = lw; g.strokeStyle = `rgba(70,40,15,${.3 * fk})`; g.beginPath();
        for (let i = 0; i < 4; i++) { g.moveTo(a.cx + a.hw * fs[i], a.y); g.lineTo(c.cx + c.hw * fs[i], c.y); } g.stroke();
        g.strokeStyle = `rgba(255,225,160,${.14 * fk})`; g.beginPath();
        for (let i = 0; i < 3; i++) { const f = fs[i] + .08; g.moveTo(a.cx + a.hw * f, a.y); g.lineTo(c.cx + c.hw * f, c.y); } g.stroke();
        if (!((Math.floor(Math.max(0, a.s) / 3)) & 1)) { g.strokeStyle = `rgba(30,15,5,${.35 * fk})`; g.lineWidth = Math.max(.6, a.sc2 * .05); g.beginPath(); g.moveTo(a.cx - a.hw, a.y); g.lineTo(a.cx + a.hw, a.y); g.stroke(); }
      }
      // pente : voile clair sur la montée (face au regard), sombre sur la descente
      if (Math.abs(a.gr) > .02) { g.fillStyle = a.gr > 0 ? `rgba(255,230,170,${clamp(a.gr * 1.6, 0, .16) * fk})` : `rgba(0,0,0,${clamp(-a.gr * 2.4, 0, .22)})`; g.fillRect(a.cx - a.hw, c.y, a.hw * 2, a.y - c.y + 1); }
      // rebords en bois : face intérieure (gauche dans l'ombre, droite éclairée), puis le dessus, épaisseur visible
      quad(a.cx - a.hw, ay, a.cx - a.hw, ya, c.cx - c.hw, yc, c.cx - c.hw, c.y, cf(104, 72, 38));
      quad(a.cx + a.hw, ay, a.cx + a.hw, ya, c.cx + c.hw, yc, c.cx + c.hw, c.y, cf(196, 150, 86));
      quad(a.cx - a.hw, ya, a.cx - e1, ya, c.cx - e2, yc, c.cx - c.hw, yc, cf(226, 189, 118)); quad(a.cx + a.hw, ya, a.cx + e1, ya, c.cx + e2, yc, c.cx + c.hw, yc, cf(205, 165, 96));
      if (a.z < 160) { g.strokeStyle = `rgba(255,240,200,${.35 * fk})`; g.lineWidth = Math.max(.5, a.sc2 * .04); g.beginPath(); g.moveTo(a.cx - a.hw, ya); g.lineTo(c.cx - c.hw, yc); g.moveTo(a.cx + a.hw, ya); g.lineTo(c.cx + c.hw, yc); g.stroke(); }
      if (a.s >= this.L - 1 && a.s < this.L + 5) quad(a.cx - a.hw, ay, a.cx + a.hw, ay, c.cx + c.hw, c.y, c.cx - c.hw, c.y, Math.floor(a.s) % 2 ? '#f4f4f4' : '#1b1f33');
      if (Math.abs(a.gr) > .035 && k % 5 === 0 && a.s < this.L - 6) { // chevrons : montée (pointe en haut) ou descente (pointe en bas)
        const w2 = a.hw * .45, d = Math.max(3, (a.y - c.y) * 1.6), up = a.gr > 0; g.strokeStyle = '#f5d58acc'; g.lineWidth = Math.max(1, a.sc2 * .22); g.beginPath();
        g.moveTo(a.cx - w2, up ? a.y - 1 : a.y - d); g.lineTo(a.cx, up ? a.y - d : a.y - 1); g.lineTo(a.cx + w2, up ? a.y - 1 : a.y - d); g.stroke();
      }
    }
    // voile de brume à l'horizon
    const fg = g.createLinearGradient(0, HY - 6, 0, HY + 70); fg.addColorStop(0, '#4a3520'); fg.addColorStop(1, '#4a352000'); g.fillStyle = fg; g.fillRect(-60, HY - 6, W + 120, 76);
    // ligne d'arrivée : portique
    const fa = P.find(q => q && q.s >= this.L);
    if (fa && fa.y > HY + 2) { const pw = fa.hw * 1.25, ph = 60 * fa.sc2 / 10 * 2; g.fillStyle = '#8b6a3a'; g.fillRect(fa.cx - pw - 3, fa.y - ph, 5, ph); g.fillRect(fa.cx + pw - 2, fa.y - ph, 5, ph); g.fillStyle = '#2fbf71'; g.fillRect(fa.cx - pw, fa.y - ph, pw * 2, Math.max(6, ph * .28)); g.fillStyle = '#06241c'; g.font = 'bold ' + Math.max(7, Math.round(ph * .22)) + 'px sans-serif'; g.textAlign = 'center'; g.fillText('ARRIVÉE', fa.cx, fa.y - ph + Math.max(5, ph * .22)); }
    // bille 3D : ombre de contact, puis sphère en rotation ; chute par-dessus le rebord
    const R = .55 * sb, xb = W / 2 + (b.u - camX) * sb, hw0 = T.half(b.s), fell = this.fall > 0, e = fell ? 2 - this.fall : 0;
    if (!fell && this._pf) this._resp = now; this._pf = fell;
    let bx = xb, by = yb - R, rr = R, al = 1, sd = 1;
    if (fell) {
      sd = Math.sign(b.u) || 1; const over = clamp((Math.abs(b.u) - hw0) / .5, 0, 1);
      by -= Math.sin(over * Math.PI) * R * .55 * (e < .6 ? 1 : 0); // elle monte sur le rebord
      const td = Math.max(0, e - .3); by += td * td * 150; rr = R * clamp(1 - td * .45, .25, 1); al = clamp(1 - Math.max(0, e - 1) / .8, 0, 1);
      this.M = spin(this.M, 0, -b.uv * dtr / .55 * .5 - .06);
    } else if (this._resp && now - this._resp < 350) { const q = (now - this._resp) / 350; rr = R * (.4 + .6 * q); by += R * (1 - q) * .6; al = q; }
    const sh = fell ? clamp(1 - Math.max(0, e - .3) * 1.6, 0, 1) : 1;
    if (sh > 0) { g.fillStyle = `rgba(0,0,0,${.42 * sh * al})`; g.beginPath(); g.ellipse(fell ? xb : bx + 3, yb + 2, R * 1.0 * sh, R * .34 * sh, 0, 0, 7); g.fill(); g.fillStyle = `rgba(0,0,0,${.3 * sh * al})`; g.beginPath(); g.ellipse(fell ? xb : bx + 1, yb + 1, R * .62 * sh, R * .2 * sh, 0, 0, 7); g.fill(); }
    g.globalAlpha = al; marble(g, bx, by, rr, this.M || I3, PAL_ME, 26); g.globalAlpha = 1;
    g.restore();
    if (b.v > 20) { g.strokeStyle = '#ffffff' + Math.round(clamp((b.v - 20) / 40, 0, .5) * 255).toString(16).padStart(2, '0'); g.lineWidth = 1.5; const tt = performance.now() / 90; for (let i = 0; i < 8; i++) { const a = i * .8 + 1, f = ((tt + i * 3) % 10) / 10, x0 = W / 2 + Math.cos(a) * (60 + f * 200), y0 = HY + 40 + Math.abs(Math.sin(a)) * (30 + f * 150); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * 14 * f, y0 + Math.abs(Math.sin(a)) * 14 * f); g.stroke(); } }
    if (this.fall > 0) { g.fillStyle = '#ff5470'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.fillText('Tombé ! Pause : ' + this.fall.toFixed(1).replace('.', ',') + ' s', W / 2, 118); g.font = '14px sans-serif'; g.fillStyle = '#fff'; g.fillText('Tu repars au même endroit', W / 2, 140); }
    this.stripe(g); this.endDraw();
  }
  /** Fond : table en bois qui s'assombrit vers l'horizon (large pour couvrir le roulis). */
  bgFill(g, big) {
    const x0 = big ? -70 : 0, w = big ? W + 140 : W, bg = g.createLinearGradient(0, 0, 0, HY); bg.addColorStop(0, '#120c06'); bg.addColorStop(1, '#4a3520'); g.fillStyle = bg; g.fillRect(x0, big ? -70 : 0, w, HY + 1 + (big ? 70 : 0));
    const gb = g.createLinearGradient(0, HY, 0, H); gb.addColorStop(0, '#3a2816'); gb.addColorStop(1, '#2d2012'); g.fillStyle = gb; g.fillRect(x0, HY, w, H - HY + (big ? 90 : 0));
  }
  /** Bandeau du haut : avancement de chacun (mini-billes 3D, même style que la bille) ; le parcours de l'autre reste secret. */
  stripe(g) {
    g.fillStyle = '#000b'; g.fillRect(0, 0, W, 66); const x0 = 26, x1 = W - 26, y = 24, me = clamp(this.b.s / this.L, 0, 1), op = clamp(this.opp.p, 0, 1);
    g.fillStyle = '#ffffff22'; g.fillRect(x0, y - 3, x1 - x0, 6); g.fillStyle = '#2fbf71'; g.fillRect(x0, y - 3, (x1 - x0) * me, 6);
    g.fillStyle = '#fff'; g.font = 'bold 10px sans-serif'; g.textAlign = 'center'; g.fillText('DÉPART', x0, 8); g.fillText('ARRIVÉE', x1, 8);
    const ball = (p, M, pal) => { const x = x0 + (x1 - x0) * p; g.fillStyle = '#0006'; g.beginPath(); g.ellipse(x + 1, y + 10, 8, 2.6, 0, 0, 7); g.fill(); marble(g, x, y, 10, M, pal, 12); };
    ball(op, spin(null, -op * this.L / .55, 0), PAL_OP); ball(me, this.M || I3, PAL_ME);
    g.font = 'bold 12px sans-serif'; g.textAlign = 'left'; g.fillStyle = '#27e0b3'; g.fillText('Toi : ' + Math.round(me * 100) + ' %', 10, 52);
    g.textAlign = 'right'; g.fillStyle = '#ff7a90'; g.fillText(this.oppA.name + ' : ' + Math.round(op * 100) + ' %, vitesse ' + this.opp.v + ', chutes ' + this.opp.f, W - 10, 52);
  }
  finish(win, d) { super.finish(win, d); winBadge(this, win, win ? null : 'n_mar0'); }
}
export default { id: 'billes', name: 'Course de billes', short: 'Long parcours en bois : montées, descentes, virages.', how: ['Pose ton téléphone à plat, appuie sur Prêt : calibration, puis décompte 3-2-1 quand vous êtes prêts tous les deux.', 'Incline en avant pour rouler, en arrière pour freiner, de côté pour diriger. Pas de capteur ? Utilise les 4 boutons.', 'Les montées ralentissent, les descentes accélèrent, les virages poussent la bille vers l\'extérieur.', 'Si tu sors de la piste, tu repars au même endroit après une pause.', 'Chacun a son parcours ; en haut tu vois l\'avancement de l\'autre. Le premier à l\'arrivée gagne.'], create: ctx => new Billes(ctx) };

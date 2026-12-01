// Écran « Capteurs en direct » : niveau à bulle, boussole, jauge de secousse, précision et horizontale. Sert à régler et à vérifier le téléphone.
// Les briques levelBubble() et precisionPicker() sont partagées avec l'écran de calibration des jeux (calib.js) : un seul menu, le même partout.
import { h, store } from './util.js';
import { PRECS } from './sensors.js';

function css() {
  if (document.getElementById('sensorui-css')) return;
  const s = document.createElement('style'); s.id = 'sensorui-css';
  s.textContent = '.sx-row{display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap}.sx-row canvas,.game .sx-row canvas{flex:none;height:auto;background:#0b1e2bcc;border-radius:14px;max-width:46%}.sx-gauge{height:22px;border-radius:11px;background:#0b1e2b;overflow:hidden;margin:6px 0}.sx-gauge i{display:block;height:100%;width:0;background:linear-gradient(90deg,#27e0b3,#ffd24a,#ff5470)}'
    + '.lvl-bub{display:block;margin:2px auto;border-radius:50%;background:radial-gradient(circle at 50% 45%,#13204a,#070c22 70%);border:2px solid #ffffff44;flex:none}'
    + '.prec{width:100%;max-width:360px;margin:0 auto;display:flex;flex-direction:column;gap:4px;text-align:center}.prec input{width:100%;height:40px;margin:0}.prec .ends{display:flex;justify-content:space-between;font-size:.82em;color:var(--mut)}.prec .lab{font-weight:800}.prec .txt{font-size:.85em;color:var(--mut);min-height:2.4em}';
  document.head.append(s);
}

/** Grand niveau à bulle : cercle cible, croix, bulle qui suit l'inclinaison ; verte quand elle est au centre. Renvoie { el, draw(), flash() }. */
export function levelBubble(S, size = 200) {
  css();
  const cv = h('canvas', { class: 'lvl-bub', width: size, height: size, 'aria-label': 'Niveau à bulle', style: 'width:min(' + size + 'px,30vh);height:min(' + size + 'px,30vh)' });
  let flashT = 0; const R = size / 2, tgt = size * .17, run = size * .40, rb = size * .085;
  const draw = () => {
    const c = cv.getContext('2d'); c.clearRect(0, 0, size, size);
    const seen = S.orientSeen, x = seen ? Math.max(-1, Math.min(1, S.tilt)) * run : 0, y = seen ? Math.max(-1, Math.min(1, S.tiltY || 0)) * run : 0;
    const ok = seen && Math.abs(S.tilt) < .07 && Math.abs(S.tiltY || 0) < .07, hot = flashT > performance.now();
    // croix et graduations
    c.strokeStyle = '#ffffff2e'; c.lineWidth = 1; c.beginPath(); c.moveTo(R, 6); c.lineTo(R, size - 6); c.moveTo(6, R); c.lineTo(size - 6, R); c.stroke();
    c.beginPath(); c.arc(R, R, run, 0, 7); c.stroke();
    // cercle cible : vert quand la bulle est dedans, doré sinon ; éclair blanc à la prise de l'horizontale
    c.strokeStyle = hot ? '#ffffff' : ok ? '#2fdc8a' : '#e0a526'; c.lineWidth = hot ? 6 : 4; c.beginPath(); c.arc(R, R, tgt, 0, 7); c.stroke();
    // bulle
    const g = c.createRadialGradient(R + x - rb * .35, R + y - rb * .4, rb * .1, R + x, R + y, rb);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.35, ok ? '#7dffc0' : '#ffe08a'); g.addColorStop(1, ok ? '#17a86a' : '#d08a10');
    c.fillStyle = g; c.beginPath(); c.arc(R + x, R + y, rb, 0, 7); c.fill();
    c.strokeStyle = '#0b1230aa'; c.lineWidth = 1.5; c.stroke();
    if (!seen) { c.fillStyle = '#cfe9d9'; c.font = 'bold ' + Math.round(size * .07) + 'px sans-serif'; c.textAlign = 'center'; c.fillText('Pas de capteur', R, size - 12); }
    return ok;
  };
  return { el: cv, draw, flash() { flashT = performance.now() + 700; }, get ok() { return S.orientSeen && Math.abs(S.tilt) < .07 && Math.abs(S.tiltY || 0) < .07; } };
}

/** Réglage « Précision » : 5 crans, de Tolérant à Très précis (zone morte + sensibilité + lissage à la fois). Renvoie { el, refresh() }. */
export function precisionPicker(S, onChange) {
  css();
  const lab = h('div', { class: 'lab' }), txt = h('div', { class: 'txt' });
  const rg = h('input', { type: 'range', min: 1, max: 5, step: 1, value: S.precision, 'aria-label': 'Précision des capteurs' });
  const refresh = () => { const p = S.precProfile(); rg.value = p.n; lab.textContent = 'Précision : ' + p.n + '/5 — ' + p.label; txt.textContent = p.txt; };
  rg.addEventListener('input', () => { S.precision = +rg.value; refresh(); onChange && onChange(S.precision); });
  refresh();
  const el = h('div', { class: 'prec' }, lab, rg, h('div', { class: 'ends' }, h('span', {}, PRECS[0].label), h('span', {}, PRECS[4].label)), txt);
  return { el, refresh, input: rg };
}

/** Construit le panneau. Renvoie { el, stop } : stop() arrête l'animation quand on quitte l'écran. */
export function sensorPanel(S) {
  css();
  const bub = levelBubble(S, 200), cmp = h('canvas', { width: 160, height: 160, 'aria-label': 'Boussole' });
  const gauge = h('i'), info = h('p', { class: 'mut', style: 'text-align:center' }, 'Bouge le téléphone : les instruments suivent en direct.');
  const peak = h('p', { class: 'bigtxt', style: 'text-align:center' }, 'Plus gros coup : 0');
  const hz = h('p', { class: 'mut', style: 'text-align:center;min-height:2.4em' }, S.hasCal() ? 'Une position est enregistrée pour tous les jeux.' : 'Tiens le téléphone comme tu veux jouer (à plat, penché ou droit), puis appuie sur « C\'est ma position ».');
  let best = 0;
  const prec = precisionPicker(S);
  const off = S.on('strike', d => { best = Math.max(best, Math.round(d.force * 100)); peak.textContent = 'Plus gros coup : ' + best + ' (dernier : ' + Math.round(d.force * 100) + ')'; });
  const el = h('div', { class: 'card' },
    h('h3', {}, 'Ma position'), bub.el, hz,
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => { S.calibrate(); S.saveCal(); S.sfx('ok'); S.vibrate(40); bub.flash(); hz.textContent = 'Position prise : la position actuelle est le centre. Elle sert dans tous les jeux (chaque jeu peut avoir la sienne).'; } }, 'C\'est ma position'),
      h('button', { class: 'btn sec', onclick: () => { S.clearCal(); hz.textContent = 'Remis à zéro : téléphone à plat = centre.'; } }, 'Remettre à zéro')),
    h('h3', {}, 'Précision'), h('p', { class: 'mut' }, 'Le même réglage sert à tous les jeux à capteurs (billes, bateaux, canonnier, chirurgien…). Regarde la bulle bouger pour essayer.'), prec.el,
    h('h3', {}, 'Capteurs en direct'), h('div', { class: 'sx-row' }, cmp),
    h('p', { class: 'mut' }, 'Secousse'), h('div', { class: 'sx-gauge' }, gauge), peak, info,
    h('button', { class: 'btn sec', onclick: () => { S.clearCal(); S.precision = 3; prec.refresh(); best = 0; peak.textContent = 'Plus gros coup : 0'; hz.textContent = 'Valeurs de départ : précision Normal, pas de position enregistrée.'; } }, 'Valeurs de départ'));
  S.start(); let raf = 0, alive = true;
  const draw = () => {
    if (!alive) return; raf = requestAnimationFrame(draw);
    bub.draw();
    const g = cmp.getContext('2d'); g.clearRect(0, 0, 160, 160); g.strokeStyle = '#9bd4ff'; g.lineWidth = 2; g.beginPath(); g.arc(80, 80, 70, 0, 7); g.stroke();
    g.fillStyle = '#9bd4ff'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.fillText('N', 80, 24);
    if (S.heading != null) { const a = -S.heading * Math.PI / 180; g.save(); g.translate(80, 80); g.rotate(a); g.fillStyle = '#ff5470'; g.beginPath(); g.moveTo(0, -56); g.lineTo(9, 6); g.lineTo(-9, 6); g.fill(); g.fillStyle = '#cfe9d9'; g.beginPath(); g.moveTo(0, 56); g.lineTo(9, 6); g.lineTo(-9, 6); g.fill(); g.restore(); g.fillStyle = '#fff'; g.fillText(Math.round(S.heading) + '°', 80, 150); }
    else { g.fillStyle = '#cfe9d9'; g.fillText('Pas de boussole', 80, 84); }
    gauge.style.width = Math.min(100, (S.accel || 0) / 30 * 100) + '%';
    const p = S.probe(); if (S.orientSeen || S.motionSeen) info.textContent = 'Capteurs : ' + (p.rate || '?') + ' mesures par seconde. Inclinaison ' + Math.round(S.tilt * 100) + ' %.';
  };
  draw();
  return { el, stop() { alive = false; cancelAnimationFrame(raf); off(); } };
}

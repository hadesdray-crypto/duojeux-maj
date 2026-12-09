// Manettes au choix pour les jeux à inclinaison : pencher le téléphone, un levier, deux leviers, quatre flèches, glisser le doigt,
// manette Bluetooth (API Gamepad). Le clavier marche toujours (flèches ou ZQSD ; Espace / Entrée = premier bouton du jeu).
// Branchement : en mode autre que « pencher », la manette écrit sensors.tilt / sensors.tiltY (-1..1, mêmes signes que l'inclinaison :
// tiltY négatif = en avant) à chaque image, et l'inclinaison réelle ne les écrase plus (sensors.ext). sensors.virtual rend orientSeen vrai.
// Le choix est enregistré par jeu (store 'ctrl.<jeu>') ; 'ctrl.default' sert de réglage de départ (Réglages > Capteurs).
import { h, store, clamp } from './util.js';
import { css } from './winfx.js';
import { seg, optRow } from './win.js';

export const MODES = [
  ['tilt', 'Pencher le téléphone', 'Incline le téléphone pour diriger.'],
  ['stick', 'Un levier', 'Pousse le levier dans la direction où tu veux aller.'],
  ['sticks', 'Deux leviers', 'Levier de gauche : avant et arrière. Levier de droite : gauche et droite.'],
  ['arrows', 'Flèches', 'Quatre boutons : avancer, reculer, gauche, droite.'],
  ['swipe', 'Glisser le doigt', 'Pose le doigt sur le jeu et glisse : plus tu t\'éloignes de ton point de départ, plus tu penches.'],
  ['pad', 'Manette Bluetooth', 'Leviers et croix de la manette pour bouger ; boutons A, B, X, Y et gâchettes pour les boutons du jeu.'],
];
const OK = new Set(MODES.map(m => m[0]));

css('mnt', '.mnt{display:flex;align-items:center;justify-content:space-around;gap:10px;padding:6px 10px;min-height:128px;flex:none;background:linear-gradient(180deg,#2c1d10,#1b1109);border-top:3px solid #b87333;touch-action:none}'
  + '.game.mnt-on .controls .btn.dir,.game.mnt-on .controls .dirrow{display:none}'
  + '.mnt.slim{min-height:64px}.mnt .mnt-txt{flex:1;text-align:center;font-weight:700;font-size:.9em;line-height:1.3;color:#f3dcb8;text-shadow:0 1px 2px #000a}'
  + '.mnt-stick{position:relative;flex:none;touch-action:none;background:radial-gradient(circle at 50% 40%,#6b4220,#3a2410 75%);border:4px solid #b87333;box-shadow:inset 0 3px 10px #000b,0 2px 0 #0008}'
  + '.mnt-stick.xy{width:116px;height:116px;border-radius:50%}.mnt-stick.y{width:66px;height:116px;border-radius:33px}.mnt-stick.x{width:116px;height:66px;border-radius:33px}'
  + '.mnt-stick:after{content:"";position:absolute;left:50%;top:50%;width:8px;height:8px;margin:-4px;border-radius:50%;background:#0006}'
  + '.mnt-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffd9a0,#d98b3a 55%,#7a4310);border:2px solid #fff5;box-shadow:0 4px 8px #000a;pointer-events:none;z-index:1}'
  + '@media (max-height:700px){.mnt{min-height:104px;padding:4px 10px}.mnt-stick.xy{width:94px;height:94px}.mnt-stick.y{width:56px;height:94px}.mnt-stick.x{width:94px;height:56px}.mnt-knob{width:44px;height:44px;margin:-22px 0 0 -22px}.mnt-key{min-height:44px}}'
  + '.mnt-arrows{display:grid;grid-template-columns:1fr 1fr 1fr;grid-template-rows:1fr 1fr;gap:6px;width:100%;max-width:360px}'
  + '.mnt-key{appearance:none;font:inherit;font-weight:800;font-size:.95em;color:#f8e6c8;min-height:54px;min-width:0;padding:4px 2px;border-radius:16px;border:3px solid #b87333;background:linear-gradient(#6b4220,#3f2812);box-shadow:0 4px 0 #1a0f06;touch-action:none;cursor:pointer}'
  + '.mnt-key.held{transform:translateY(3px);box-shadow:0 1px 0 #1a0f06;filter:brightness(1.3)}'
  + '.mnt-ring{position:absolute;z-index:4;width:80px;height:80px;margin:-40px 0 0 -40px;border-radius:50%;border:3px solid #ffd24d99;pointer-events:none;display:none}.mnt-ring i{position:absolute;left:50%;top:50%;width:26px;height:26px;margin:-13px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffd9a0,#d98b3a);box-shadow:0 2px 6px #000a}'
  + '.mnt-offer{position:absolute;left:8px;right:8px;top:44px;z-index:8;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:16px;background:#1b1109f2;border:2px solid #b87333;color:#f3dcb8;font-weight:700}.mnt-offer span{flex:1;font-size:.95em}.mnt-offer .btn{min-height:44px;min-width:0;padding:4px 14px}'
  + '.mnt-pick{width:100%;max-width:380px;text-align:left}.mnt-pick .lab{text-align:center}.mnt-pick .seg{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px}.mnt-pick .seg .tab{padding:6px 4px;font-size:.86em;line-height:1.12;overflow-wrap:normal;word-break:keep-all;min-height:52px}.mnt-pick .txt{min-height:2.6em}');

/** Choix de la manette pour un jeu : réglage du jeu, sinon réglage par défaut, sinon inclinaison si le téléphone a le capteur, sinon un levier. */
export function modeFor(id, s, modes) {
  const ok = m => OK.has(m) && (!modes || modes.includes(m));
  let m = id ? store.get('ctrl.' + id) : null; if (!ok(m)) m = store.get('ctrl.default'); if (!ok(m)) m = null;
  if (!m) m = s && s.sensorSeen ? 'tilt' : 'stick';
  if (!ok(m)) m = modes && modes.length ? modes[0] : 'stick';
  return m;
}
export function setMode(id, m) { if (!OK.has(m)) return; if (id) store.set('ctrl.' + id, m); else store.set('ctrl.default', m); if (active) active.refresh(); }
export const modeLabel = m => (MODES.find(x => x[0] === m) || MODES[0])[1];

let active = null; // la manette du jeu en cours

/** Le sélecteur « Manette » : boutons segmentés. g = le jeu (réglage de ce jeu) ou null (réglage par défaut des Réglages). */
export function manettePicker(g, s, onChange) {
  const id = g ? g.ctx && g.ctx.gameId : null, modes = g && g.mnt ? g.mnt.modes : null;
  const txt = h('div', { class: 'txt' });
  const list = MODES.filter(m => !modes || modes.includes(m[0]));
  const sg = seg(list.map(([v, label]) => [v, label]), null, v => { setMode(id, v); paint(); onChange && onChange(v); }, { attrs: v => ({ 'data-mode': v }), cls: 'mode' });
  const paint = () => {
    const cur = g ? modeFor(id, s, modes) : (store.get('ctrl.default') || (s.sensorSeen ? 'tilt' : 'stick'));
    sg.set(cur);
    const m = MODES.find(x => x[0] === cur) || MODES[0]; let t = m[2];
    if (cur === 'tilt' && !s.sensorSeen) t = 'Ce téléphone n\'a pas de capteur d\'inclinaison : choisis plutôt un levier ou les flèches.';
    if (cur === 'pad') t += padName() ? ' Manette trouvée : ' + padName() + '.' : ' Aucune manette trouvée : allume-la et appuie sur un bouton.';
    txt.textContent = t;
  };
  paint();
  const el = h('div', { class: 'mnt-pick opt' }, h('div', { class: 'lab' }, g ? 'Manette' : 'Manette par défaut'), sg.el, txt);
  return { el, refresh: paint };
}

/* ---------- Manette Bluetooth (API Gamepad) ---------- */
function pads() { try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(p => p && p.connected !== false); } catch { return []; } }
export function padName() { const p = pads()[0]; return p ? String(p.id || 'Manette').replace(/\s*\(.*$/, '').replace(/\s*Vendor:.*$/i, '').trim().slice(0, 28) || 'Manette' : ''; }
const dead = v => { const a = Math.abs(v || 0); return a < .18 ? 0 : Math.sign(v) * Math.min(1, (a - .18) / .78); };

/** Un levier à l'écran. kind : 'xy' (rond), 'y' (fente verticale), 'x' (fente horizontale). */
function stick(kind, label) {
  const knob = h('i', { class: 'mnt-knob' }), el = h('div', { class: 'mnt-stick ' + kind, role: 'slider', 'aria-label': label }, knob);
  const st = { el, x: 0, y: 0, id: null };
  const trav = () => { const k = knob.offsetWidth || 52; return [Math.max(12, (el.clientWidth - k) / 2), Math.max(12, (el.clientHeight - k) / 2)]; }; // course du bouton : jusqu'au bord de la fente
  const put = () => { const [tx, ty] = trav(); knob.style.transform = 'translate(' + Math.round(st.x * tx) + 'px,' + Math.round(st.y * ty) + 'px)'; };
  const move = e => {
    const r = el.getBoundingClientRect(), [tx, ty] = trav(); let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    if (kind === 'x') dy = 0; if (kind === 'y') dx = 0;
    let vx = dx / tx, vy = dy / ty; const m = Math.hypot(vx, vy); if (m > 1) { vx /= m; vy /= m; }
    st.x = vx; st.y = vy; put();
  };
  const end = e => { if (st.id !== e.pointerId) return; st.id = null; st.x = st.y = 0; put(); el.classList.remove('held'); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); if (st.id != null) return; st.id = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch {} el.classList.add('held'); move(e); });
  el.addEventListener('pointermove', e => { if (st.id === e.pointerId) move(e); });
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  el.addEventListener('contextmenu', e => e.preventDefault());
  st.reset = () => { st.id = null; st.x = st.y = 0; put(); };
  return st;
}

class Manette {
  constructor(g, o = {}) {
    this.g = g; this.s = g.s; this.id = g.ctx && g.ctx.gameId; this.modes = o.modes || null; this.activeFn = o.active || (() => true);
    this.mode = 'tilt'; this.k = { l: 0, r: 0, u: 0, d: 0 }; this.held = new Set(); this.alive = true; this.padPrev = []; this.sw = { x: 0, y: 0, id: null }; this.asked = false; this.pollT = 0;
    this.row = h('div', { class: 'mnt', style: 'display:none' }); this.ring = h('div', { class: 'mnt-ring' }, h('i'));
    this.axes = { x: 0, y: 0 }; this.virtual = false;
    this.onKeyDown = e => this.key(e, true); this.onKeyUp = e => this.key(e, false);
    addEventListener('keydown', this.onKeyDown, true); addEventListener('keyup', this.onKeyUp, true);
    this.onBlur = () => { this.k = { l: 0, r: 0, u: 0, d: 0 }; this.releaseAll(); }; addEventListener('blur', this.onBlur);
    // Glisser le doigt : écoute en capture sur le jeu (remplace les doigts propres au jeu, seulement dans ce mode)
    this.onDown = e => this.swDown(e); this.onMove = e => this.swMove(e); this.onUp = e => this.swUp(e);
    g.root.addEventListener('pointerdown', this.onDown, true);
    g.root.append(this.ring);
    this.refresh(); this.place();
    const loop = () => { if (!this.alive) return; this.tick(); this.raf = requestAnimationFrame(loop); }; this.raf = requestAnimationFrame(loop);
    this.pl = setInterval(() => this.place(), 400);
    g.sub(() => this.destroy());
  }
  /** Met la rangée juste sous le canvas du jeu (jamais par-dessus ses boutons). */
  place() {
    const g = this.g, r = this.row; if (!this.alive) return;
    const want = g.cv && g.cv.parentNode === g.root ? g.cv : null;
    if (want) { if (r.previousSibling !== want || r.parentNode !== g.root) want.after(r); } else if (r.parentNode !== g.root) g.root.append(r);
  }
  isActive() { try { return !!this.activeFn(); } catch { return true; } }
  /** Relit le choix enregistré et reconstruit la rangée. */
  refresh() {
    const m = modeFor(this.id, this.s, this.modes), changed = m !== this.mode || !this.built;
    this.mode = m; this.apply();
    if (changed) { this.built = true; this.build(); }
  }
  apply() {
    const on = this.isActive() && this.mode !== 'tilt', s = this.s;
    this.virtual = on; if (s._mnt === this || !s._mnt || !s._mnt.alive) { s._mnt = this; s.virtual = on; }
    this.row.style.display = on ? '' : 'none';
    // Pas de commandes en double : avec un levier, des flèches, le doigt ou une manette Bluetooth, les boutons de direction du jeu (.dir) se cachent ;
    // en mode « pencher le téléphone », ils restent (ils servent d'appoint au toucher).
    this.g.root.classList.toggle('mnt-on', on);
    if (!on) { this.releaseAll(); this.swEnd(); }
  }
  build() {
    const m = this.mode, row = this.row; this.releaseAll(); this.swEnd(); row.replaceChildren(); row.className = 'mnt'; row.dataset.mode = m; this.w = {};
    this.g.root.removeEventListener('pointermove', this.onMove, true);
    if (m === 'stick') { this.w.a = stick('xy', 'Levier'); row.append(this.w.a.el); }
    else if (m === 'sticks') {
      this.w.l = stick('y', 'Levier de gauche : avant et arrière'); this.w.r = stick('x', 'Levier de droite : gauche et droite');
      row.append(this.w.l.el, h('div', { class: 'mnt-txt' }, 'Gauche : avant et arrière', h('br'), 'Droite : gauche et droite'), this.w.r.el);
    } else if (m === 'arrows') {
      const key = (k, label, col, rw) => { const b = h('button', { class: 'mnt-key', 'data-k': k, style: 'grid-column:' + col + ';grid-row:' + rw }, label); const set = v => { this.k[k] = v ? 1 : 0; b.classList.toggle('held', !!v); };
        b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} set(true); });
        const up = e => { e.preventDefault(); set(false); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', () => set(false)); b.addEventListener('contextmenu', e => e.preventDefault()); return b; };
      row.append(h('div', { class: 'mnt-arrows' }, key('u', 'Avancer', 2, 1), key('l', 'Gauche', 1, 2), key('d', 'Reculer', 2, 2), key('r', 'Droite', 3, 2)));
    } else if (m === 'swipe') {
      row.classList.add('slim'); row.append(h('div', { class: 'mnt-txt' }, 'Glisse le doigt sur le jeu pour diriger.'));
      this.g.root.addEventListener('pointermove', this.onMove, true); this.g.root.addEventListener('pointerup', this.onUp, true); this.g.root.addEventListener('pointercancel', this.onUp, true);
    } else if (m === 'pad') { row.classList.add('slim'); this.padTxt = h('div', { class: 'mnt-txt' }); row.append(this.padTxt); this.padShown = null; }
  }
  /* ----- glisser le doigt ----- */
  swDown(e) {
    if (this.mode !== 'swipe' || !this.virtual || e.target !== this.g.cv || this.sw.id != null) return;
    e.stopPropagation(); e.preventDefault(); const r = this.g.root.getBoundingClientRect();
    this.sw = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 }; try { this.g.cv.setPointerCapture(e.pointerId); } catch {}
    this.ring.style.left = (e.clientX - r.left) + 'px'; this.ring.style.top = (e.clientY - r.top) + 'px'; this.ring.style.display = 'block'; this.ring.firstChild.style.transform = '';
  }
  swMove(e) {
    const w = this.sw; if (w.id !== e.pointerId) return;
    w.x = clamp((e.clientX - w.x0) / 60, -1, 1); w.y = clamp((e.clientY - w.y0) / 60, -1, 1);
    this.ring.firstChild.style.transform = 'translate(' + Math.round(w.x * 40) + 'px,' + Math.round(w.y * 40) + 'px)';
  }
  swUp(e) { if (this.sw.id === e.pointerId) this.swEnd(); }
  swEnd() { this.sw = { x: 0, y: 0, id: null }; this.ring.style.display = 'none'; }
  /* ----- clavier ----- */
  key(e, down) {
    if (!this.alive || !this.isActive()) return; const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
    const k = (e.key || '').toLowerCase(), d = { arrowleft: 'l', q: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', z: 'u', w: 'u', arrowdown: 'd', s: 'd' }[k];
    if (d) { if (e.ctrlKey || e.metaKey || e.altKey) return; this.kb = this.kb || { l: 0, r: 0, u: 0, d: 0 }; this.kb[d] = down ? 1 : 0; if (down) e.preventDefault(); return; }
    if (k === ' ' || k === 'enter') {
      if (tag === 'BUTTON' || tag === 'A') return; // un bouton qui a le focus se déclenche déjà tout seul
      if (down && !e.repeat) { e.preventDefault(); this.press('kbd', 0, true); } else if (!down) { this.press('kbd', 0, false); }
    }
  }
  /** Boutons visibles de .controls du jeu courant, dans l'ordre. */
  buttons() { return [...this.g.root.querySelectorAll('.controls button, .km-ctl button')].filter(b => b.offsetParent !== null && !b.closest('.bigmsg')); }
  press(src, i, down) {
    const key = src + i; if (down === this.held.has(key)) return;
    const b = this.buttons()[i]; if (!b) { if (!down) this.held.delete(key); return; }
    const ev = (type, extra) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 77, pointerType: 'touch', isPrimary: true, ...extra });
    if (down) { this.held.add(key); this.heldBtn = this.heldBtn || {}; this.heldBtn[key] = b; b.setPointerCapture = () => {}; b.dispatchEvent(ev('pointerdown')); b.classList.add('held'); }
    else { this.held.delete(key); const bb = (this.heldBtn && this.heldBtn[key]) || b; b.setPointerCapture = () => {}; bb.dispatchEvent(ev('pointerup')); bb.classList.remove('held'); bb.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); delete this.heldBtn[key]; }
  }
  releaseAll() { for (const k of [...this.held]) { const i = +k.replace(/^\D+/, ''); this.press(k.replace(/\d+$/, ''), i, false); } }
  /* ----- boucle ----- */
  tick() {
    const s = this.s; this.pollT += 1;
    if (this.pollT % 12 === 1) this.refresh(); // relit le choix (changé ailleurs) et le rôle (pilote ou non)
    if (!this.isActive()) { if (s._mnt === this) { s.ext = false; } return; }
    let x = 0, y = 0; const m = this.mode;
    // Manette Bluetooth : relevée à chaque image dans ce mode, de temps en temps sinon (pour la proposer)
    const gp = (m === 'pad' || this.pollT % 30 === 0) ? pads()[0] : null;
    if (gp && m !== 'pad' && !this.asked) this.offer();
    if (m === 'pad') {
      if (gp) {
        const ax = gp.axes || [], b = gp.buttons || [], pr = i => !!(b[i] && (b[i].pressed || b[i].value > .5));
        x = dead(ax[0]) || dead(ax[2]); y = dead(ax[1]) || dead(ax[3]);
        if (pr(14)) x = -1; if (pr(15)) x = 1; if (pr(12)) y = -1; if (pr(13)) y = 1;
        for (let i = 0; i < 8; i++) this.press('pad', i, pr(i));
      } else this.releaseAll();
      const t = gp ? 'Manette : ' + padName() + '.' + '\nLeviers et croix pour bouger, A B X Y pour les boutons.' : 'Allume ta manette Bluetooth\net appuie sur un de ses boutons.';
      if (this.padTxt && this.padShown !== t) { this.padShown = t; this.padTxt.style.whiteSpace = 'pre-line'; this.padTxt.textContent = t; }
    } else if (m === 'stick') { x = this.w.a.x; y = this.w.a.y; }
    else if (m === 'sticks') { y = this.w.l.y; x = this.w.r.x; }
    else if (m === 'arrows') { x = this.k.r - this.k.l; y = this.k.d - this.k.u; }
    else if (m === 'swipe') { x = this.sw.x; y = this.sw.y; }
    const kb = this.kb, kx = kb ? kb.r - kb.l : 0, ky = kb ? kb.d - kb.u : 0, kon = !!(kx || ky);
    if (kon) { x = kx; y = ky; }
    const on = this.virtual || kon; s.ext = on;
    if (on) { s.tilt = clamp(x, -1, 1); s.tiltY = clamp(y, -1, 1); this.wasOn = true; }
    else if (this.wasOn) { this.wasOn = false; s.tilt = 0; s.tiltY = 0; }
    if (m !== 'pad' && this.held.size && ![...this.held].some(k => k.startsWith('kbd'))) this.releaseAll();
  }
  /** Une manette Bluetooth est branchée : on la propose (une seule fois par jeu). */
  offer() {
    this.asked = true; if (!this.alive) return; const g = this.g;
    const box = h('div', { class: 'mnt-offer' }, h('span', {}, 'Manette détectée : ' + padName() + '. L\'utiliser ?'),
      h('button', { class: 'btn', onclick: () => { setMode(this.id, 'pad'); box.remove(); } }, 'Oui'), h('button', { class: 'btn sec', onclick: () => box.remove() }, 'Non'));
    g.root.append(box); const id = setTimeout(() => box.remove(), 12000); g.sub(() => { clearTimeout(id); box.remove(); });
  }
  destroy() {
    if (!this.alive) return; this.alive = false; cancelAnimationFrame(this.raf); clearInterval(this.pl);
    this.releaseAll(); removeEventListener('keydown', this.onKeyDown, true); removeEventListener('keyup', this.onKeyUp, true); removeEventListener('blur', this.onBlur);
    try { const r = this.g.root; r.removeEventListener('pointerdown', this.onDown, true); r.removeEventListener('pointermove', this.onMove, true); r.removeEventListener('pointerup', this.onUp, true); r.removeEventListener('pointercancel', this.onUp, true); } catch {}
    this.row.remove(); this.ring.remove();
    const s = this.s; if (s._mnt === this) { s._mnt = null; s.virtual = false; s.ext = false; if (this.wasOn || this.virtual) { s.tilt = 0; s.tiltY = 0; } }
    if (active === this) active = null; if (this.g.mnt === this) this.g.mnt = null;
  }
}

/** Branche la manette choisie sur un jeu à inclinaison. Options : modes (liste des modes permis), active (fonction : la manette sert-elle en ce moment ?). Idempotent. */
export function attachManette(g, o = {}) {
  if (g.mnt) return g.mnt;
  const m = new Manette(g, o); g.mnt = m; active = m; return m;
}

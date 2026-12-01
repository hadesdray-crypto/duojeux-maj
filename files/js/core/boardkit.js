// Briques communes des jeux de plateau à tour par tour (échecs, dames, puissance 4, morpion, othello…).
// Un jeu fournit : un « moteur » pur (sans écran) + un dessin du plateau. Ce fichier s'occupe de tout le reste :
// départ commun avec options, tours, validation des coups de l'autre, rattrapage si un message se perd,
// Rémi (en local, avec 5 niveaux), pause, abandon, quitter avec confirmation, perte de connexion, fin et revanche.
import { h, modal, toast } from './util.js';
import { Duo } from './kit.js';
import { seg, optRow } from './win.js';
import { css } from './winfx.js';
import { level } from './level.js';
import { uiEl } from './uisprites.js';
import { avatarSvg } from './avatars.js';
import { saves, svCss, pidLink, oppOf, resumeProtocol, openSaves, hash, newId, commonPrefix } from './saves.js';
svCss(css);

css('boardkit', `
.bk-wrap{display:flex;flex-direction:column;flex:1;min-height:0;--fp:12px;--bs:min(calc(100vw - 8px - 2 * var(--fp)),calc(100dvh - 312px),560px)}
.bk-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 10px}
.bk-pl{display:flex;align-items:center;gap:8px;min-width:0;flex:1;padding:4px 8px;border-radius:16px;border:2px solid transparent;transition:background .2s,border-color .2s}
.bk-pl.on{background:#27e0b322;border-color:#27e0b3}
.bk-pl.r{flex-direction:row-reverse;text-align:right}
.bk-pl .nm{font-weight:800;font-size:.95em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bk-pl .st{color:var(--mut);font-size:.8em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bk-status{text-align:center;font-weight:800;font-size:1.1em;padding:4px 10px;min-height:1.6em;color:#27e0b3}
.bk-status.wait{color:#ffb020}.bk-status.bad{color:#ff5470}
.bk-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:flex-start;flex-direction:column;gap:8px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
.bk-stage>:first-child{margin-top:auto}.bk-stage>:last-child{margin-bottom:auto}.bk-stage>*{flex:0 0 auto}
.bk-bar{display:flex;gap:10px;padding:8px 10px 10px;background:var(--card);flex:0 0 auto;position:relative;z-index:2}
.bk-bar .btn{flex:1 1 0;min-width:0;min-height:56px;padding:8px 6px;display:flex;align-items:center;justify-content:center;gap:8px;overflow-wrap:anywhere}
.bk-bar.three{gap:6px}.bk-bar.three .btn{font-size:.82em;padding:6px 3px;overflow-wrap:normal;word-break:keep-all;gap:4px}.bk-bar.three .btn>:first-child{display:none}
.bk-frame{position:relative;padding:var(--fp,9px);border-radius:12px;background:var(--tx-f,#5a2f14) center/cover,linear-gradient(145deg,#6b3a18,#3a1c0a);box-shadow:0 12px 24px #000b,0 2px 3px #000a,inset 0 2px 0 #ffd9a044,inset 0 -2px 0 #0008,inset 0 0 0 1px #0009;flex:0 0 auto}
.bk-frame::before{content:"";position:absolute;inset:calc(var(--fp,9px) - 3px);border-radius:5px;box-shadow:0 0 0 1.5px #e0b34ccc,0 0 0 2.5px #3a1c0acc,inset 0 0 0 1px #0008;pointer-events:none}
.bk-frame::after{content:"";position:absolute;inset:0;border-radius:12px;background:linear-gradient(118deg,#ffffff30 0,#ffffff08 26%,#ffffff00 42%,#ffffff00 74%,#ffffff1c 100%);pointer-events:none;z-index:5}
.bk-frame.imgf{background:none;border-radius:4px;box-shadow:0 12px 24px #000b,0 2px 3px #000a}
.bk-frame.imgf::before{display:none}.bk-frame.imgf::after{border-radius:4px;background:linear-gradient(118deg,#ffffff1c 0,#ffffff05 26%,#ffffff00 42%,#ffffff00 74%,#ffffff12 100%)}
.bk-fcv{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
.bk-frame.imgf .bk-in{border-radius:1px;box-shadow:0 0 0 1px #000c,0 0 5px 1px #0009}
.bk-ghost{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:1}
.bk-in{position:relative;border-radius:3px;box-shadow:0 0 0 1px #000a,inset 0 0 10px #0007}
.bk-co{position:absolute;inset:var(--fp,9px);pointer-events:none}
.bk-co span{position:absolute;font:800 8.5px/1 Georgia,serif;color:#f1d27acc;text-shadow:0 1px 0 #000a;transform:translate(-50%,-50%)}
.bk-banner{position:absolute;left:8px;right:8px;top:8px;z-index:6;background:#2a1a05;border:2px solid #ffb020;border-radius:16px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;text-align:center;font-weight:700}
.bk-banner .row{gap:8px}.bk-banner .btn{min-height:48px;padding:6px 8px}
@keyframes bkpop{0%{transform:scale(.5);opacity:0}70%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}
@keyframes bkpulse{0%,100%{opacity:.55}50%{opacity:1}}
`);


/* ---------- Textures de bois et de feutre : dessinées une seule fois (procédural), gardées en cache ---------- */
const sr = seed => { let a = seed | 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
function woodCanvas(S, base, dk, lt, seed, n = 120) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = sr(seed);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const band = x.createLinearGradient(0, 0, 0, S); for (let i = 0; i <= 8; i++) band.addColorStop(i / 8, i % 2 ? dk + '22' : lt + '33'); x.fillStyle = band; x.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) {
    const y0 = r() * S, a1 = 2 + r() * 10, f1 = .004 + r() * .008, p1 = r() * 6.3, a2 = 1 + r() * 3, f2 = .02 + r() * .03, p2 = r() * 6.3;
    x.beginPath(); for (let xx = 0; xx <= S; xx += 16) { const yy = y0 + Math.sin(xx * f1 + p1) * a1 + Math.sin(xx * f2 + p2) * a2; xx ? x.lineTo(xx, yy) : x.moveTo(xx, yy); }
    x.strokeStyle = (r() < .62 ? dk : lt) + Math.floor(10 + r() * 38).toString(16).padStart(2, '0'); x.lineWidth = (.5 + r() * 2.4) * S / 512; x.stroke();
  }
  for (let k = 0; k < 2; k++) { const cx = r() * S, cy = r() * S; for (let q = 1; q < 7; q++) { x.beginPath(); x.ellipse(cx, cy, q * 9 * S / 512, q * 4.5 * S / 512, 0, 0, 6.3); x.strokeStyle = dk + '1c'; x.lineWidth = 1.4 * S / 512; x.stroke(); } }
  for (let i = 0; i < S * 1.2; i++) { const px = r() * S, py = r() * S; x.fillStyle = dk + '26'; x.fillRect(px, py, 2 + r() * 7, 1); }
  return c;
}
function parchCanvas(S, seed) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = sr(seed);
  x.fillStyle = '#f0dca4'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) { const g = x.createRadialGradient(0, 0, 0, 0, 0, 1), px = r() * S, py = r() * S, rad = 30 + r() * 120; x.save(); x.translate(px, py); x.scale(rad, rad * (.6 + r() * .6)); const gg = x.createRadialGradient(0, 0, 0, 0, 0, 1); gg.addColorStop(0, (r() < .5 ? '#b9873c' : '#fff4c8') + '2a'); gg.addColorStop(1, '#0000'); x.fillStyle = gg; x.beginPath(); x.arc(0, 0, 1, 0, 6.3); x.fill(); x.restore(); void g; }
  for (let i = 0; i < 400; i++) { x.strokeStyle = '#8a5a1c' + Math.floor(6 + r() * 18).toString(16).padStart(2, '0'); x.lineWidth = .8; const px = r() * S, py = r() * S; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 26, py + (r() - .5) * 26); x.stroke(); }
  return c;
}
function feltCanvas(S, seed, hue) {
  const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = sr(seed); x.fillStyle = hue; x.fillRect(0, 0, S, S);
  for (let i = 0; i < S * S / 5; i++) { const v = r(); x.fillStyle = v < .5 ? '#0000001c' : '#ffffff14'; x.fillRect(r() * S, r() * S, 1.4, 1.4); }
  return c;
}
const TEX = {
  l: () => woodCanvas(768, '#efcf97', '#a97a3c', '#fbe9bd', 11), d: () => woodCanvas(768, '#8c5631', '#3f200c', '#b47a45', 23),
  f: () => woodCanvas(512, '#5b2f15', '#27110a', '#8c5532', 37, 90), m: () => woodCanvas(768, '#8a5428', '#3a1e0a', '#b97c43', 41, 140),
  p: () => parchCanvas(512, 5), g: () => feltCanvas(160, 9, '#0e6a47'), h: () => woodCanvas(512, '#6a3d1c', '#2a1308', '#95602f', 53, 100), o: () => feltCanvas(200, 17, '#214a2b'),
};
const texDone = {};
/** Prépare les textures demandées (une seule fois) : variables --tx-l, --tx-d, --tx-f, --tx-m, --tx-p, --tx-g, --tx-h. */
export function ensureTex(...names) {
  for (const k of names) {
    if (texDone[k]) continue; texDone[k] = 1;
    try { document.documentElement.style.setProperty('--tx-' + k, 'url("' + TEX[k]().toDataURL(k === 'p' || k === 'g' || k === 'o' ? 'image/png' : 'image/jpeg', .9) + '")'); } catch { /* sans texture : les dégradés de secours restent */ }
  }
}
/** Définitions SVG partagées (dégradés) : ajoutées une seule fois dans la page, utilisables par tous les dessins en ligne. */
export function addDefs(id, inner) {
  if (document.getElementById('defs-' + id)) return;
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.id = 'defs-' + id; s.setAttribute('width', '0'); s.setAttribute('height', '0'); s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  s.innerHTML = '<defs>' + inner + '</defs>'; document.body.appendChild(s);
}


/* ---------- Images fournies (img/plateaux) : préchargées une fois ; si l'une manque, les dessins de secours restent ---------- */
const PLIMG = {}, PLWAIT = {};
const PLNAMES = ['dames_plateau', 'othello_plateau', 'pion_or', 'pion_argent', 'dame_or', 'dame_argent', 'othello_blanc', 'othello_noir', 'p4_rouge', 'p4_jaune', 'morpion_x', 'morpion_o', 'navire2', 'navire3', 'navire3b', 'navire4', 'navire5', 'eclaboussure', 'explosion'];
function loadPl(n) {
  if (PLIMG[n]) return PLIMG[n]; const i = new Image(); PLIMG[n] = i;
  i.onload = () => { i.ok = true; try { document.documentElement.classList.add('i-' + n); } catch {} (PLWAIT[n] || []).forEach(f => { try { f(i); } catch (e) { console.error(e); } }); PLWAIT[n] = []; };
  i.onerror = () => { i.ok = false; }; i.src = 'img/plateaux/' + n + '.webp'; return i;
}
/** Image prête ? (les classes « i-nom » sur la page permettent aussi de le savoir côté CSS). */
export const plOk = n => !!loadPl(n).ok;
export const plUrl = n => 'img/plateaux/' + n + '.webp';
/** Appelle fn(image) dès que l'image est chargée (tout de suite si déjà prête ; jamais si elle manque). */
export function whenImg(n, fn) { const i = loadPl(n); if (i.ok) fn(i); else (PLWAIT[n] ||= []).push(fn); }
PLNAMES.forEach(loadPl);
/** Découpe du cadre (rectangles source x,y,l,h) : coins, bords. Le milieu n'est pas utilisé : la grille est redessinée par le jeu. */
const FRAMES = {
  dames_plateau: { tl: [0, 0, 28, 28], tr: [311, 0, 28, 28], bl: [0, 273, 28, 28], br: [311, 273, 28, 28], top: [28, 2, 283, 19], bottom: [28, 278, 283, 23], left: [2, 28, 19, 245], right: [316, 28, 21, 245], cap: 1.4 },
  othello_plateau: { tl: [1, 1, 12, 12], tr: [307, 1, 12, 12], bl: [1, 294, 12, 12], br: [307, 294, 12, 12], top: [13, 1, 294, 11], bottom: [13, 295, 294, 11], left: [1, 13, 11, 281], right: [308, 13, 11, 281], cap: 1 },
};
function drawFrame(cv, f, img, D) {
  const dpr = window.devicePixelRatio || 1, W = f.clientWidth, H = f.clientHeight; if (!W || !H) return;
  if (cv._k === W + 'x' + H + 'x' + dpr) return; cv._k = W + 'x' + H + 'x' + dpr;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.imageSmoothingQuality = 'high';
  const S = FRAMES[img.nm], c = D * S.cap, d = (r, a, b, w, h) => x.drawImage(img, r[0], r[1], r[2], r[3], a, b, w, h);
  d(S.left, 0, c, D, H - 2 * c); d(S.right, W - D, c, D, H - 2 * c); d(S.top, c, 0, W - 2 * c, D); d(S.bottom, c, H - D, W - 2 * c, D);
  d(S.tl, 0, 0, c, c); d(S.tr, W - c, 0, c, c); d(S.bl, 0, H - c, c, c); d(S.br, W - c, H - c, c, c);
}
/** Cases claires et sombres tirées du plateau de dames (tissu et bois), préparées une seule fois : --tx-cl / --tx-cd. */
let cellDone = false;
export function ensureCells() {
  if (cellDone) return; cellDone = true;
  whenImg('dames_plateau', img => {
    try {
      const mk = (sx, sy, sw, sh) => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, sx, sy, sw, sh, 0, 0, 96, 96); return c.toDataURL('image/png'); };
      const st = document.documentElement.style; st.setProperty('--tx-cl', `url("${mk(52, 25, 18, 18)}")`); st.setProperty('--tx-cd', `url("${mk(25, 25, 18, 18)}")`); st.setProperty('--cz', '100% 100%'); st.setProperty('--cp', '0 0');
    } catch { /* secours : textures de bois dessinées */ }
  });
}

export const pick = a => a[Math.floor(Math.random() * a.length)];
/** Petit utilitaire : mélange avec un tirage donné. */
export const shuffle = (a, r = Math.random) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Délai de réflexion de Rémi (budget en ms) selon le rang de difficulté 1..5. */
export const budgetFor = (lv, table = [150, 350, 700, 1300, 2200]) => table[Math.max(0, Math.min(4, lv - 1))];
/** Ne pas dépasser le budget : renvoie une fonction « c'est l'heure ? ». */
export const clock = ms => { const end = performance.now() + ms; let n = 0; return () => (++n & 255) === 0 && performance.now() > end; };

/**
 * cfg : {
 *  title, how:[...], sideNames:['Blancs','Noirs'], options:[{key,label,def,choices:[[valeur,libellé]]}],
 *  engine:{ init(opt), turn(s), moves(s), apply(s,m), result(s)->null|{w:0|1|'d',why}, ai(s,lvl,ms)->coup, key(m) }
 * }
 * Le jeu hérite de TurnGame et définit : buildBoard(stage), paint(), onApplied(prev,m,byMe).
 */
export class TurnGame extends Duo {
  constructor(ctx, cfg) {
    super(ctx); this.cfg = cfg; this.E = cfg.engine; this.state = null; this.hist = []; this.mySide = 0; this.paused = false; this.lastSeen = performance.now();
    this.keyOf = cfg.engine.key || (m => JSON.stringify(m)); this.thinking = false; this.opt = {};
    this.root.classList.add('bk-game'); ensureTex(...(cfg.tex || ['f']));
    // On remplace l'en-tête de Duo par une ligne compacte : les deux joueurs, celui qui joue est entouré.
    this.pl.remove();
    this.top = h('div', { class: 'bk-top' }); this.statusEl = h('div', { class: 'bk-status' }); this.stage = h('div', { class: 'bk-stage' });
    this.pause = h('button', { class: 'btn sec', style: 'display:none', onclick: () => this.openPause() }, 'Pause');
    this.giveUp = h('button', { class: 'btn sec', onclick: () => this.askResign() }, uiEl('ic_flag', '', 26), 'Abandonner');
    this.undoBtn = h('button', { class: 'btn sec', 'data-act': 'undo', style: 'display:none', onclick: () => this.askUndo() }, 'Annuler le coup');
    this.bar = h('div', { class: 'bk-bar' }, this.pause, this.undoBtn, this.giveUp);
    this.wrap = h('div', { class: 'bk-wrap' }, this.top, this.statusEl, this.stage, this.bar); if (cfg.fp) this.wrap.style.setProperty('--fp', cfg.fp + 'px'); this.root.append(this.wrap);
    this.onNet('mv', m => this.recvMove(m)); this.onNet('need', m => this.resendFrom(m.n));
    this.onNet('rsg', () => { if (!this.over && this.state) this.endGame({ w: this.mySide, why: 'resign' }); });
    this.handlesPause = true; this.onNet('paus', m => { this.oppPaused = !!m.p; this.setStatus(); });
    this.onNet('hb', () => { this.seen(); });
    this.onNet('go2', m => { this.net.send('go2ack'); if (this.gone) return; this.gone = true; this.clearMessage(); this.begin(m.seed, m.opt || {}, m.gid); });
    this.onNet('go2ack', () => { this.acked = true; });
    if (!this.remi) {
      const iv = setInterval(() => this.net.send('hb'), 3000); this.sub(() => clearInterval(iv));
      const chk = setInterval(() => this.checkAlive(), 2000); this.sub(() => clearInterval(chk));
    }
    // Le bouton « Quitter » du haut de l'écran demande d'abord confirmation tant qu'une partie est en cours.
    try { const qb = this.ctx.root.parentNode && this.ctx.root.parentNode.querySelector('.bar button'); if (qb) qb.addEventListener('click', e => { if (this.state && !this.over && this.alive) { e.stopImmediatePropagation(); e.preventDefault(); this.askQuit(); } }, true); } catch {}
    this.gid = null; pidLink(this); this.initResume();
    this.onNet('uq', m => this.recvUndoAsk(m)); this.onNet('ua', m => this.recvUndoAns(m));
    this.paintPlayers(); this.startGate();
  }
  /* ---------- Sauvegarde et reprise ---------- */
  gameLabel() { return (this.hist ? this.hist.length : 0) + ' coups'; }
  /** Ce que ce téléphone garde de la partie (rien tant qu'aucun coup n'est joué). */
  saveNow() {
    if (!this.state || this.over || !this.gid || !this.hist || !this.hist.length) return;
    saves.put({ id: this.gid, game: this.ctx.gameId, kind: 'moves', opp: oppOf(this), mySide: this.mySide, seed: this.seed, opt: this.opt, hist: this.hist.slice(), n: this.hist.length, h: hash(this.hist.map(this.keyOf)),
      turn: this.E.turn(this.state) === this.mySide ? 'me' : 'opp', label: this.gameLabel(), created: this.created || Date.now() });
  }
  hasProgress() { return !!(this.hist && this.hist.length); }
  dropSave() { if (this.gid) saves.del(this.gid); }
  initResume() {
    const K = m => this.keyOf(m);
    this.rp = resumeProtocol(this, {
      mine: rec => ({ n: rec.hist.length, hist: rec.hist, side: rec.mySide, opt: rec.opt, seed: rec.seed }),
      decide: (rec, info) => {
        if (this.remi) return { ok: true, final: { hist: rec.hist, opt: rec.opt, seed: rec.seed } };
        if (info.side === rec.mySide) return { ok: false, why: 'side' };
        if (JSON.stringify(info.opt) !== JSON.stringify(rec.opt) || info.seed !== rec.seed) return { ok: false, why: 'diff' };
        const a = rec.hist, b = info.hist, cp = commonPrefix(a.map(K), b.map(K)); let hist, note = '';
        if (cp === a.length && cp === b.length) hist = a;
        else if (cp === Math.min(a.length, b.length)) { hist = a.length > b.length ? a : b; note = 'Un des deux téléphones avait un coup de retard : on reprend avec la partie la plus avancée (' + hist.length + ' coups).'; }
        else { hist = a.slice(0, cp); note = 'Les deux sauvegardes se séparaient au coup ' + (cp + 1) + ' : on reprend au dernier coup commun (' + cp + ' coups).'; }
        return { ok: true, final: { hist, opt: rec.opt, seed: rec.seed }, note };
      },
      load: (rec, final, note) => this.loadResume(rec, final, note),
    });
  }
  askResume(rec) { this.rp.ask(rec); }
  resumeFail(text) { modal('Reprise impossible', [h('p', {}, text)], [{ label: 'Compris' }]); }
  resumeAsked(rec) { if (!this.gone) toast(this.oppA.name + ' veut reprendre votre partie enregistrée.'); }
  /** Rejoue les coups depuis le début : s'arrête au premier coup illégal. */
  replay(opt, hist) {
    let s = this.E.init(opt); const ok = []; this.onReplayStart && this.onReplayStart(s);
    for (const m of hist) { const k = this.keyOf(m); const legal = this.E.moves(s).find(x => this.keyOf(x) === k); if (!legal) break; this.lastMove = legal; s = this.E.apply(s, legal); ok.push(legal); this.onReplayStep && this.onReplayStep(s); }
    return { state: s, hist: ok };
  }
  loadResume(rec, final, note) {
    if (this.gone) return; this.gone = true; this.clearMessage(); this.seen();
    this.opt = final.opt; this.seed = final.seed; this.mySide = rec.mySide; this.gid = rec.id; this.created = rec.created;
    this.resuming = true; const r = this.replay(final.opt, final.hist); this.state = r.state; this.hist = r.hist; this.lastMove = r.hist.length ? r.hist[r.hist.length - 1] : null;
    this.stage.replaceChildren(); this.buildBoard(this.stage); this.resuming = false; this.update(true); this.saveNow(); this.afterTurnChange();
    toast('Partie reprise au coup ' + this.hist.length + '.'); if (note) modal('Partie reprise', [h('p', {}, note)], [{ label: 'On continue' }]);
  }
  /* ---------- Annuler le dernier coup (si l'autre accepte) ---------- */
  undoCount() {
    if (!this.cfg.undo || !this.state || this.over || this.ending || !this.hist.length) return 0;
    const n = this.hist.length; const lastMine = (this.mySide === 0) === (n % 2 === 1) && this.E.turn(this.state) !== this.mySide;
    if (lastMine) return 1; return n >= 2 ? 2 : 0;
  }
  askUndo() {
    const k = this.undoCount(); if (!k || this.paused) return;
    if (this.remi) { this.tk++; this.thinking = false; this.doUndo(k); return; }
    this.undoWait = { n: this.hist.length, k }; this.net.send('uq', { n: this.hist.length, k }); this.s.sfx('tick'); toast('Demande envoyée à ' + this.oppA.name + '…');
    setTimeout(() => { if (this.undoWait && this.undoWait.n === this.hist.length) { this.undoWait = null; } }, 15000);
  }
  recvUndoAsk(m) {
    if (!this.state || this.over || !this.cfg.undo) return; const ok = (m.n | 0) === this.hist.length && (m.k === 1 || m.k === 2);
    if (!ok) { this.net.send('ua', { n: m.n, ok: false }); return; }
    const ans = v => { this.net.send('ua', { n: m.n, k: m.k, ok: v }); if (v) this.doUndo(m.k); };
    if (this.undoDlg) this.undoDlg.close();
    this.undoDlg = modal('Annuler un coup ?', [h('p', {}, this.oppA.name + ' demande à reprendre ' + (m.k === 1 ? 'son dernier coup' : 'son dernier coup et le tien') + '. Tu es d\'accord ?')],
      [{ label: 'Non', cls: 'sec', onclick: () => ans(false) }, { label: 'Oui, annuler', onclick: () => ans(true) }]);
  }
  recvUndoAns(m) {
    if (!this.undoWait || (m.n | 0) !== this.undoWait.n) return; const w = this.undoWait; this.undoWait = null;
    if (m.ok) this.doUndo(w.k); else modal('Refusé', [h('p', {}, this.oppA.name + ' préfère continuer comme ça.')], [{ label: 'OK' }]);
  }
  doUndo(k) {
    if (!this.state || this.over || this.hist.length < k) return; const hist = this.hist.slice(0, this.hist.length - k);
    const r = this.replay(this.opt, hist); this.state = r.state; this.hist = r.hist; this.lastMove = r.hist.length ? r.hist[r.hist.length - 1] : null; this.ending = false;
    this.sel = -1; this.targets = []; this.pfx = []; this.update(); this.saveNow(); this.s.sfx('ok'); toast('Coup annulé.'); this.afterTurnChange();
  }
  seen() { this.lastSeen = performance.now(); if (this.lostEl) { this.lostEl.remove(); this.lostEl = null; } }
  /** Pas de nouvelles de l'autre téléphone depuis longtemps : message clair, au choix attendre ou quitter. */
  checkAlive() {
    if (this.over || this.remi || !this.alive) return;
    if (performance.now() - this.lastSeen > 14000 && !this.lostEl) {
      this.lostEl = h('div', { class: 'bk-banner' }, h('div', {}, 'Je n\'entends plus l\'autre joueur. Sa connexion est peut-être coupée.'),
        h('div', { class: 'row' }, h('button', { class: 'btn sec', onclick: () => { this.lostEl.remove(); this.lostEl = null; this.lastSeen = performance.now(); } }, 'Attendre encore'),
          h('button', { class: 'btn warn', onclick: () => this.ctx.exit() }, 'Quitter la partie')));
      this.root.append(this.lostEl);
    }
  }

  /* ---------- Départ commun ---------- */
  startGate() {
    const c = this.cfg; this.opt = {}; (c.options || []).forEach(o => { this.opt[o.key] = o.def; });
    const text = c.how.join('\n');
    if (this.isHost) {
      this.message(c.title, text, [{ label: 'Commencer', onclick: () => this.hostGo() }]);
      (c.options || []).forEach(o => this.msg.append(optRow(o.label, seg(o.choices, this.opt[o.key], v => { this.opt[o.key] = v; }, { attrs: v => ({ 'data-opt': o.key + '=' + v }) }).el)));
    } else { this.message(c.title, text + '\nAttends que l\'autre lance.', []); }
    this.gateSaves();
  }
  gateSaves() {
    if (!this.msg) return; const n = saves.list(this.ctx.gameId).length;
    const b = h('button', { class: 'btn sec', 'data-gate': 'saves', onclick: () => openSaves(this, () => this.gateSaves()) }, n ? 'Parties en cours (' + n + ')' : 'Parties en cours et résultats');
    if (this.gateBtn) this.gateBtn.remove(); this.gateBtn = b; this.msg.append(b);
  }
  onOppPid() { if (this.msg && !this.state) this.gateSaves(); }
  hostGo() {
    if (this.gone) return; this.gone = true; const seed = (Math.random() * 1e9) | 0; const opt = { ...this.opt }; const gid = newId();
    this.net.send('go2', { seed, opt, gid }); this.clearMessage(); this.begin(seed, opt, gid);
    if (!this.remi) { let n = 0; const iv = setInterval(() => { if (this.acked || ++n > 10 || !this.alive) clearInterval(iv); else this.net.send('go2', { seed, opt, gid }); }, 1500); this.sub(() => clearInterval(iv)); }
  }
  begin(seed, opt, gid) {
    this.opt = opt; this.seed = seed; this.seen(); this.gid = gid || newId(); this.created = Date.now();
    this.mySide = (this.isHost === (seed % 2 === 0)) ? 0 : 1; // le tirage décide qui commence
    this.state = this.E.init(opt); this.hist = []; this.stage.replaceChildren(); this.buildBoard(this.stage); this.update(true);
    this.afterTurnChange();
  }

  /* ---------- Joueurs, état, affichage ---------- */
  sideName(s) { return (this.cfg.sideNames || ['Joueur 1', 'Joueur 2'])[s]; }
  paintPlayers() { this.paint(); }
  paint() {
    if (!this.top) return;
    const turn = this.state && !this.over ? this.E.turn(this.state) : -1;
    const one = (a, mine, side) => h('div', { class: 'bk-pl' + (mine ? '' : ' r') + (turn === side ? ' on' : ''), 'data-who': mine ? 'me' : 'opp' }, h('div', { html: avatarSvg(a.avatar, 40) }),
      h('div', { style: 'min-width:0' }, h('div', { class: 'nm' }, mine ? 'Toi' : a.name), h('div', { class: 'st' }, this.state ? this.sideName(side) + (this.extraStat ? this.extraStat(side) : '') : '')));
    this.top.replaceChildren(one(this.meA, true, this.mySide), one(this.oppA, false, 1 - this.mySide));
  }
  myTurn() { return !!this.state && !this.over && !this.ending && !this.paused && !this.thinking && this.E.turn(this.state) === this.mySide; }
  setStatus() {
    if (!this.state) return; let t, cls = '';
    if (this.over) t = ''; else if (this.paused) { t = 'Partie en pause'; cls = 'wait'; }
    else if (this.oppPaused && !this.remi) { t = this.oppA.name + ' est en pause…'; cls = 'wait'; }
    else if (this.E.turn(this.state) === this.mySide) t = this.turnText ? this.turnText() : 'À toi de jouer !';
    else { t = this.remi ? 'Rémi réfléchit…' : 'Au tour de ' + this.oppA.name + '…'; cls = 'wait'; }
    this.statusEl.textContent = t; this.statusEl.className = 'bk-status ' + cls;
  }
  update(first) { this.paint(); this.paintBoard(first); this.setStatus(); if (this.undoBtn) { const u = this.undoCount(); this.undoBtn.style.display = u ? '' : 'none'; this.bar.classList.toggle('three', !!u); } }

  /* ---------- Jouer un coup ---------- */
  /** Appelé par le dessin du plateau quand le joueur a choisi un coup. */
  tryMove(m) {
    if (!this.myTurn()) return false; const k = this.keyOf(m); const legal = this.E.moves(this.state).find(x => this.keyOf(x) === k); if (!legal) return false;
    this.net.send('mv', { m: legal, n: this.hist.length }); this.commit(legal, true); return true;
  }
  commit(m, byMe) {
    const prev = this.state; this.state = this.E.apply(prev, m); this.hist.push(m); this.lastMove = m;
    if (this.onApplied) this.onApplied(prev, m, byMe); this.update(); this.saveNow(); this.afterTurnChange();
  }
  recvMove(msg) {
    this.seen(); if (!this.state || this.over) return; const n = msg.n | 0;
    if (n < this.hist.length) return; // déjà reçu
    if (n > this.hist.length) { this.net.send('need', { n: this.hist.length }); return; } // il en manque : on les redemande
    if (this.E.turn(this.state) === this.mySide) return; // pas son tour : on ignore
    const k = this.keyOf(msg.m); const legal = this.E.moves(this.state).find(x => this.keyOf(x) === k);
    if (!legal) { this.net.send('need', { n: this.hist.length }); return; }
    this.commit(legal, false);
  }
  resendFrom(n) { for (let i = Math.max(0, n | 0); i < this.hist.length; i++) this.net.send('mv', { m: this.hist[i], n: i }); }
  afterTurnChange() {
    if (!this.state || this.over) return;
    const r = this.E.result(this.state); const x = this.extraResult && this.extraResult(this.state);
    if (r || x) { this.ending = true; setTimeout(() => this.alive && this.endGame(r || x), 650); return; }
    if (this.remi && this.E.turn(this.state) !== this.mySide) this.remiPlay();
  }
  remiPlay() {
    if (this.thinking || this.over) return; this.thinking = true; this.setStatus();
    if (!this.hist.length && this.net && this.net.say) this.net.say('Je commence !');
    const tok = ++this.tk || (this.tk = 1);
    setTimeout(() => setTimeout(() => {
      if (!this.alive || this.over || tok !== this.tk) { this.thinking = false; return; }
      let m; try { m = this.E.ai(this.state, level(), this.aiBudget ? this.aiBudget() : budgetFor(level())); } catch (e) { console.error(e); m = pick(this.E.moves(this.state)); }
      this.thinking = false; if (this.paused) { this.pendingAi = m; return; } this.commit(m, false);
    }, 30), 420);
  }

  /* ---------- Fin ---------- */
  endGame(r) {
    if (this.over) return; this.dropSave();
    { const res = r.w === 'd' ? 'd' : r.w === this.mySide ? 'w' : 'l'; saves.result(this.ctx.gameId, oppOf(this), res); }
    const why = this.whyText ? this.whyText(r) : ({ resign: 'Abandon.', mat: 'Échec et mat.', pat: 'Pat : plus aucun coup possible.', full: 'Plateau plein.', blocked: 'Plus aucun coup possible.' }[r.why] || '');
    if (r.w === 'd') {
      this.over = true; this.paint(); this.setStatus(); this.record(false); this.s.sfx('ok'); this.clearMessage();
      this.message('Égalité !', why, [{ label: 'Rejouer', onclick: () => this.askReplay() }, { label: 'Menu des jeux', cls: 'sec', onclick: () => this.ctx.exit() }]); return;
    }
    const win = r.w === this.mySide; this.finish(win, why); this.paint(); this.setStatus();
  }

  /* ---------- Pause, abandon, quitter ---------- */
  openPause() {
    if (this.over || !this.state) return; this.paused = true; this.net.send('paus', { p: 1 }); this.setStatus();
    this.message('Pause', 'La partie est suspendue.', [
      { label: 'Reprendre', onclick: () => this.closePause() },
      { label: 'Règles du jeu', cls: 'sec', onclick: () => this.showRules() },
      { label: 'Recommencer', cls: 'sec', onclick: () => { this.closePause(); this.askRestart(); } },
      { label: 'Abandonner', cls: 'sec', onclick: () => { this.closePause(); this.askResign(); } },
      { label: 'Enregistrer et quitter', cls: 'sec', onclick: () => this.saveQuit() },
      { label: 'Quitter la partie', cls: 'warn', onclick: () => { this.askQuit(); } },
    ]);
    this.msg.querySelectorAll('button').forEach(b => { b.style.minHeight = '58px'; });
  }
  closePause() { this.paused = false; this.net.send('paus', { p: 0 }); this.clearMessage(); this.setStatus(); if (this.pendingAi) { const m = this.pendingAi; this.pendingAi = null; this.commit(m, false); } }
  showRules() { modal(this.cfg.title, [...this.cfg.how.map((t, i) => h('div', { class: 'stepline' }, h('span', { class: 'num' }, String(i + 1)), h('span', {}, t)))], [{ label: 'OK' }]); }
  askResign() {
    if (this.over || !this.state) return; modal('Abandonner ?', [h('p', {}, 'Tu perds la partie. ' + (this.remi ? 'Rémi' : this.oppA.name) + ' gagne.')],
      [{ label: 'Continuer à jouer' }, { label: 'Abandonner', cls: 'warn', onclick: () => { this.net.send('rsg'); this.endGame({ w: 1 - this.mySide, why: 'resign' }); } }]);
  }
  askRestart() {
    if (this.remi) { this.ctx.restart(); return; }
    modal('Recommencer ?', [h('p', {}, 'On demande à ' + this.oppA.name + ' s\'il est d\'accord.')], [{ label: 'Non' }, { label: 'Demander', onclick: () => { this.askReplay(); } }]);
  }
  saveQuit() {
    if (this.hasProgress()) { this.saveNow(); toast('Partie enregistrée : vous pourrez la reprendre plus tard.'); this.ctx.exit(); }
    else modal('Rien à enregistrer', [h('p', {}, 'Aucun coup n\'a encore été joué.')], [{ label: 'OK' }]);
  }
  askQuit() {
    const keep = this.hasProgress() && !this.over;
    modal('Quitter la partie ?', [h('p', {}, (this.remi ? 'On arrête de jouer avec Rémi.' : 'L\'autre joueur sera prévenu.') + (keep ? ' La partie reste enregistrée : vous pourrez la reprendre plus tard.' : ''))],
      [{ label: 'Rester' }, { label: keep ? 'Quitter (garder la partie)' : 'Quitter', cls: 'warn', onclick: () => this.ctx.exit() }, ...(keep ? [{ label: 'Quitter et supprimer', cls: 'sec', onclick: () => { this.dropSave(); this.ctx.exit(); } }] : [])]);
  }
  destroy() { this.tk = -1; super.destroy(); }
}

/** Anime une pièce qui glisse d'une case à l'autre : elle se soulève un peu en route (dx, dy = écart de départ en pixels). */
export function slide(el, dx, dy, ms = 260) { try { el.animate([{ transform: `translate(${dx}px,${dy}px) scale(1)`, offset: 0 }, { transform: `translate(${dx * .5}px,${dy * .5}px) scale(1.12)`, offset: .5 }, { transform: 'none', offset: 1 }], { duration: ms, easing: 'cubic-bezier(.3,.7,.3,1)' }); el.style.zIndex = 4; setTimeout(() => { el.style.zIndex = ''; }, ms + 30); } catch {} }
/** Glisse le long d'un chemin (liste d'écarts [dx,dy] par rapport à l'arrivée, le dernier étant [0,0]). */
export function slidePath(el, pts, ms = 260) {
  if (pts.length < 2) return; try { const per = pts.length - 1; el.animate(pts.map((p, i) => ({ transform: `translate(${p[0]}px,${p[1]}px) scale(${i === 0 || i === per ? 1 : 1.1})`, offset: i / per })), { duration: ms * per * .75 + ms * .25, easing: 'ease-in-out' }); el.style.zIndex = 4; setTimeout(() => { el.style.zIndex = ''; }, ms * per + 60); } catch {}
}
/** Pièce prise : une copie de la pièce s'efface en fondu sur sa case. */
export function ghost(cell, html, cls = '', delay = 120, ms = 420) {
  if (!cell) return; const g = h('div', { class: 'bk-ghost ' + cls, html }); cell.append(g);
  try { g.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.55) translateY(-14%)' }], { duration: ms, delay, easing: 'ease-in', fill: 'both' }); } catch {}
  setTimeout(() => g.remove(), ms + delay + 80);
}

/** Cadre en bois verni autour du plateau. coords = { cols:[..], rows:[..] } : lettres et chiffres discrets sur le cadre. */
export function frame(inner, extra = '', coords = null, img = null) {
  inner.classList.add('bk-in');
  const f = h('div', { class: 'bk-frame', style: extra }, inner);
  if (img && FRAMES[img]) whenImg(img, im => {
    im.nm = img; const cv = h('canvas', { class: 'bk-fcv', 'aria-hidden': 'true' }); f.prepend(cv); f.classList.add('imgf');
    const go = () => drawFrame(cv, f, im, parseFloat(getComputedStyle(f).getPropertyValue('--fp')) || 15); go();
    try { const ro = new ResizeObserver(go); ro.observe(f); } catch { addEventListener('resize', go); }
  });
  if (coords) {
    const box = h('div', { class: 'bk-co' }), nc = coords.cols.length, nr = coords.rows.length, M = 'calc(var(--fp,9px) * -.5 - 1.5px)';
    coords.cols.forEach((t, i) => { const x = ((i + .5) / nc * 100) + '%'; box.append(h('span', { style: `left:${x};top:${M}` }, t), h('span', { style: `left:${x};bottom:calc(var(--fp,9px) * -.5 - 1.5px);transform:translate(-50%,50%)` }, t)); });
    coords.rows.forEach((t, i) => { const y = ((i + .5) / nr * 100) + '%'; box.append(h('span', { style: `top:${y};left:${M}` }, t), h('span', { style: `top:${y};right:calc(var(--fp,9px) * -.5 - 1.5px);transform:translate(50%,-50%)` }, t)); });
    f.append(box);
  }
  return f;
}

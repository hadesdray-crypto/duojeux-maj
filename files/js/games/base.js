// Briques communes aux jeux : canvas, boucle, écran de fin, aide courte, abonnements à nettoyer.
import { h } from '../core/util.js';
import { profile } from '../core/profile.js';
import { audio } from '../core/audio.js';
import { manettePicker } from '../core/manette.js';
import { winOverlay } from '../core/win.js';

/* Horloge des jeux : pendant une pause, le temps des jeux s'arrête (performance.now() reprend là où il en était). */
const realNow = performance.now.bind(performance); let skipped = 0, pausedAt = 0;
performance.now = () => (pausedAt || realNow()) - skipped;
const clockPause = () => { if (!pausedAt) pausedAt = realNow(); };
const clockResume = () => { if (pausedAt) { skipped += realNow() - pausedAt; pausedAt = 0; } };

/** Compte à rebours commun avant chaque départ : « Prêt ? 3, 2, 1, C'est parti ! » puis la partie (et Rémi) commence. */
export function countdown(host, fn, n = 3) {
  const el = h('div', { class: 'bigmsg countdown' }, h('h2', {}, 'Prêt ?'), h('div', { class: 'cd-num' }, String(n)));
  host.append(el); const num = el.querySelector('.cd-num'); let k = n;
  try { const G = window.__game; G && G.ctx && G.ctx.tts && G.ctx.tts.speak('Prêt ? ' + n); } catch {}
  const tick = () => {
    k--; if (k > 0) { num.textContent = String(k); try { audio.ui('count'); } catch {} setTimeout(tick, 1000); return; }
    num.textContent = 'C\'est parti !'; try { audio.ui('go'); } catch {}
    setTimeout(() => { el.remove(); fn(); }, 650);
  };
  try { audio.ui('count'); } catch {}
  setTimeout(tick, 1000);
  return el;
}

/** Messages réseau qui passent même en pause (la pause elle-même, la présentation, le départ, la fin). */
const PAUSE_OK = new Set(['paus', 'who', 'go', 'go2', 'goack', 'cfg', 'exit', 'replay', 'bye', 'rsg', 'avsave', 'avget', 'pid']);

export class GameBase {
  constructor(ctx) {
    this.ctx = ctx; this.net = ctx.net; this.s = ctx.sensors; this.role = ctx.role; window.__game = this;
    this.subs = []; this.alive = true; this.over = false; this.raf = 0; this.last = performance.now(); this.paused = false;
    this.root = h('div', { class: 'game' });
    ctx.root.append(this.root);
    this.onNet('paus', m => { if (this.handlesPause || (this.net && this.net.remi)) return; if (m.p) this.remotePause(); else this.remoteResume(); });
  }
  /* ---------- Pause (tous les jeux) ---------- */
  /** Peut-on mettre en pause ? Pas avant le départ, pas après la fin, pas déjà en pause. */
  canPause() { return this.alive && !this.over && !this.paused && !this.pauseLock && !this.msg && !this.counting; }
  /** Bouton Pause de la barre du haut : le jeu qui a sa propre pause (plateaux, cartes, pack D) l'utilise, les autres la pause commune. */
  pauseFromBar() { if (this.ownPause) return this.ownPause(); this.openPause(); }
  openPause() {
    if (!this.canPause()) return; this.paused = true; this.pauseLock = true; clockPause(); if (this.net && this.net.remi) this.net.paused = true; else if (this.net) this.net.send('paus', { p: 1 });
    this.pauseScreen();
  }
  /** L'écran de pause (et son sous-écran « Manette », avec retour). */
  pauseScreen() {
    const ex = this.pauseExtra ? this.pauseExtra() : [];
    this.message('Pause', 'La partie est suspendue.', [
      { label: 'Reprendre', icon: 'j_play', onclick: () => this.closePause() },
      ...ex,
      ...(this.mnt && !ex.some(e => e.pad) ? [{ label: 'Manette', icon: 'ic_manette', cls: 'sec', onclick: () => this.padScreen() }] : []),
      { label: 'Règles du jeu', icon: 'ic_regles', cls: 'sec', onclick: () => { try { window.__duoRules && window.__duoRules(); } catch {} } },
      { label: 'Quitter la partie', icon: 'ic_quitter', cls: 'bad', onclick: () => { try { window.__duoAskQuit && window.__duoAskQuit(); } catch {} } },
    ]);
    this.msg.classList.add('pause');
  }
  padScreen() {
    this.message('Manette', null, [{ label: 'Retour à la pause', onclick: () => this.pauseScreen() }]);
    this.msg.classList.add('pause'); this.msg.winBody.append(manettePicker(this, this.s).el);
  }
  closePause() {
    if (!this.pauseLock) return; this.paused = false; this.pauseLock = false; clockResume(); this.last = performance.now(); if (this.net && this.net.remi) this.net.paused = false; else if (this.net) this.net.send('paus', { p: 0 });
    this.clearMessage(); this.flushNet(); if (this.onResume) this.onResume();
  }
  remotePause() { if (this.over || this.pauseLock) return; this.paused = true; this.pauseLock = true; this.remotePaused = true; clockPause(); const keep = this.msg; if (keep) { keep.remove(); this.msg = null; } this.message('Pause', 'L\'autre joueur a mis la partie en pause.', []); this.msg.classList.add('pause'); this.keptMsg = keep; }
  remoteResume() { if (!this.remotePaused) return; this.remotePaused = false; this.paused = false; this.pauseLock = false; clockResume(); this.last = performance.now(); this.clearMessage(); if (this.keptMsg) { this.msg = this.keptMsg; this.keptMsg = null; this.root.append(this.msg); } this.flushNet(); if (this.onResume) this.onResume(); }
  /** Abonnement automatiquement retiré à la fin. */
  sub(off) { this.subs.push(off); return off; }
  onNet(type, fn) { this.sub(this.net.on(type, PAUSE_OK.has(type) ? fn : m => { if (this.pauseLock) (this.pq ||= []).push([fn, m]); else fn(m); })); }
  /** Rejoue les messages reçus pendant la pause. */
  flushNet() { const q = this.pq || []; this.pq = []; for (const [fn, m] of q) { if (!this.alive || this.pauseLock) break; try { fn(m); } catch (e) { console.error(e); } } }
  /** Attente qui ne compte pas le temps passé en pause (horloge des jeux). */
  sleep(ms) { return new Promise(res => { const t0 = performance.now(); const f = () => { if (!this.alive) return; const left = ms - (performance.now() - t0); if (left <= 0) res(); else setTimeout(f, Math.min(60, left)); }; setTimeout(f, Math.min(60, ms)); }); }
  onSense(type, fn) { this.sub(this.s.on(type, m => { if (!this.pauseLock) fn(m); })); }

  makeCanvas(W = 360, H = 560) {
    this.W = W; this.H = H;
    this.cv = h('canvas'); this.root.append(this.cv);
    this.g = this.cv.getContext('2d');
    const fit = () => {
      const r = this.cv.getBoundingClientRect(); const d = Math.min(window.devicePixelRatio || 1, 2);
      this.cv.width = Math.max(1, r.width * d); this.cv.height = Math.max(1, r.height * d);
      this.sc = Math.min(this.cv.width / W, this.cv.height / H);
      this.ox = (this.cv.width - W * this.sc) / 2; this.oy = (this.cv.height - H * this.sc) / 2;
    };
    this.fit = fit; new ResizeObserver(fit).observe(this.cv); setTimeout(fit, 0);
  }
  begin() { const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.cv.width, this.cv.height); g.setTransform(this.sc, 0, 0, this.sc, this.ox, this.oy); g.save(); g.beginPath(); g.rect(0, 0, this.W, this.H); g.clip(); }
  endDraw() { this.g.restore(); }

  loop(update) {
    const tick = now => {
      if (!this.alive) return;
      if (this.pauseLock) { this.last = now; this.raf = requestAnimationFrame(tick); return; }
      const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
      try { update(dt); } catch (e) { console.error(e); }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  hud(...nodes) { this.hudEl = h('div', { class: 'hud' }, ...nodes); this.root.prepend(this.hudEl); return this.hudEl; }

  /** Gros message plein écran (début, fin…). */
  message(title, text, buttons) {
    this.clearMessage();
    this.msg = winOverlay(title, text, (buttons || []).map(b => ({ ...b, cls: (b.cls || '').replace(/\bbig\b/g, '').trim(), onclick: b.label === 'Commencer' ? () => this.startWithCountdown(b.onclick) : b.onclick })));
    this.root.append(this.msg);
  }
  clearMessage() { if (this.msg) { this.msg.remove(); this.msg = null; } }
  /** « Commencer » : le compte à rebours d'abord, le départ (et Rémi) ensuite. */
  startWithCountdown(fn) { if (this.counting || !this.alive) return; if (window.__noCountdown || this.ownCountdown) { fn(); return; } this.counting = true; this.clearMessage(); countdown(this.root, () => { this.counting = false; if (this.alive) fn(); }); }

  /** Compte la partie dans les statistiques du personnage et en envoie une copie à l'ami (sauvegarde). */
  record(win) {
    try { profile.record(this.ctx.gameId, win); if (this.net && !this.net.remi) this.net.send('avsave', { av: profile.summary() }); } catch {}
  }
  finish(win, detail = '') {
    if (this.over) return; this.over = true; this.record(win);
    this.s.sfx(win ? 'win' : 'lose'); this.s.vibrate(win ? 60 : 250);
    this.message(win ? 'Bravo, tu as gagné !' : 'Perdu… ', detail, [
      { label: 'Rejouer', onclick: () => this.askReplay() },
      { label: 'Menu des jeux', cls: 'sec', onclick: () => this.ctx.exit() },
    ]);
    this.ctx.tts && this.ctx.tts.speak(win ? 'Bravo, tu as gagné !' : 'Perdu. On rejoue ?');
  }
  askReplay() { this.net.send('replay'); this.replayMine = true; this.message('On rejoue ?', 'J\'attends l\'autre joueur…', []); this.checkReplay(); }
  checkReplay() { if (this.replayMine && this.replayTheirs) { this.replayMine = this.replayTheirs = false; this.ctx.restart(); } }
  wireReplay() { this.onNet('replay', () => { this.replayTheirs = true; this.checkReplay(); }); }

  destroy() {
    this.alive = false; cancelAnimationFrame(this.raf); if (this.pauseLock) { this.pauseLock = false; this.paused = false; clockResume(); }
    this.subs.forEach(f => { try { f(); } catch {} }); this.subs = [];
    this.root.remove();
  }
}

/** Bouton « maintenu » (appui long) fiable au toucher et à la souris. */
export function holdButton(label, cls, onChange) {
  const b = h('button', { class: 'btn ' + (cls || '') }, label);
  const set = v => { b.classList.toggle('held', v); onChange(v); };
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture && b.setPointerCapture(e.pointerId); set(true); });
  const up = e => { e.preventDefault(); set(false); };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', () => set(false));
  b.addEventListener('contextmenu', e => e.preventDefault());
  return b;
}

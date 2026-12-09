// Liaison entre les deux téléphones, en CASCADE :
//   1) « nearby »  : Bluetooth + Wi-Fi direct (plugin natif Android) — hors connexion, à courte distance
//   2) « peer »    : internet (WebRTC via PeerJS) avec le même code à 4 chiffres — longue distance
//   3) « local »   : même appareil / même navigateur (BroadcastChannel) — sert aux tests
//   4) « lan »     : ami SANS internet — l'appli de l'hôte sert la page d'invité par Wi-Fi (plugin natif ; deux serveurs natifs possibles, voir plus bas)
// Même code à 4 chiffres pour tous : l'enfant n'a qu'une chose à comprendre.
import { sleep, duo } from './util.js';
import { putInviteFiles } from './lanfiles.js';

const nativeDuo = () => duo();

class Emitter {
  constructor() { this.h = {}; }
  on(t, f) { (this.h[t] ||= new Set()).add(f); return () => this.h[t].delete(f); }
  emit(t, d) { (this.h[t] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } }); }
}

/* ---------- Transport local (tests, ou deux onglets) ---------- */
class LocalTransport extends Emitter {
  constructor() { super(); this.name = 'local'; }
  static available() { return typeof BroadcastChannel !== 'undefined'; }
  async open(role, code, timeoutMs = 40000) {
    this.id = Math.random().toString(36).slice(2);
    this.ch = new BroadcastChannel('duo-' + code);
    this.role = role; this.peerSeen = false;
    this.ch.onmessage = ev => {
      const m = ev.data; if (!m || m.from === this.id) return;
      if (m.k === 'hello') { if (!this.peerSeen) { this.peerSeen = true; this.ch.postMessage({ k: 'hello', from: this.id }); this.emit('connected'); } return; }
      if (m.k === 'bye') { this.peerSeen = false; this.emit('disconnected'); return; }
      if (m.k === 'msg') this.emit('message', m.d);
    };
    // Annonce répétée jusqu'à ce que l'autre réponde.
    for (let i = 0; i < timeoutMs / 100 && !this.peerSeen; i++) { this.ch.postMessage({ k: 'hello', from: this.id }); await sleep(100); if (this.closed) return; }
    if (!this.peerSeen) throw new Error('Personne n\'a répondu.');
  }
  send(d) { this.ch && this.ch.postMessage({ k: 'msg', from: this.id, d }); }
  close() { this.closed = true; try { this.ch && this.ch.postMessage({ k: 'bye', from: this.id }); this.ch && this.ch.close(); } catch {} }
}

/* ---------- Transport Nearby (plugin natif) ---------- */
class NearbyTransport extends Emitter {
  constructor() { super(); this.name = 'nearby'; this.subs = []; }
  static available() { return !!nativeDuo(); }
  async open(role, code, timeoutMs = 15000) {
    const P = nativeDuo();
    let done;
    const ready = new Promise((res, rej) => { done = { res, rej }; });
    const L = async (evt, fn) => { this.subs.push(await P.addListener(evt, fn)); };
    await L('duoConnected', () => { this.connected = true; this.emit('connected'); done.res(); });
    await L('duoDisconnected', () => { this.connected = false; this.emit('disconnected'); });
    await L('duoMessage', e => { try { this.emit('message', JSON.parse(e.data)); } catch {} });
    await L('duoError', e => done.rej(new Error(e.message || 'Erreur Bluetooth')));
    if (role === 'host') await P.startHosting({ code }); else await P.startJoining({ code });
    const to = setTimeout(() => done.rej(new Error('Délai dépassé : l\'autre téléphone n\'a pas été trouvé.')), timeoutMs);
    try { await ready; } finally { clearTimeout(to); }
  }
  send(d) { const P = nativeDuo(); P && P.sendMessage({ data: JSON.stringify(d) }).catch(() => {}); }
  close() { const P = nativeDuo(); this.subs.forEach(s => { try { s.remove(); } catch {} }); P && P.disconnect().catch(() => {}); }
}

/* ---------- Transport internet (PeerJS) ---------- */
class PeerTransport extends Emitter {
  constructor() { super(); this.name = 'peer'; }
  static available() { return typeof window.Peer === 'function' && navigator.onLine !== false; }
  async open(role, code, timeoutMs = 20000) {
    const base = 'duojeux-' + code;
    await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error('Délai internet dépassé.')), timeoutMs);
      const wire = c => {
        this.conn = c;
        c.on('open', () => { clearTimeout(to); this.emit('connected'); resolve(); });
        c.on('data', d => this.emit('message', d));
        c.on('close', () => this.emit('disconnected'));
        c.on('error', e => { clearTimeout(to); reject(e); });
      };
      if (role === 'host') {
        this.peer = new window.Peer(base);
        this.peer.on('connection', wire);
      } else {
        this.peer = new window.Peer();
        this.peer.on('open', () => wire(this.peer.connect(base, { reliable: false })));
      }
      this.peer.on('error', e => { clearTimeout(to); reject(new Error(e.type || 'Erreur internet')); });
    });
  }
  send(d) { try { this.conn && this.conn.open && this.conn.send(d); } catch {} }
  close() { try { this.conn && this.conn.close(); this.peer && this.peer.destroy(); } catch {} }
}

/* ---------- Transport « lan » : invité sans internet, par Wi-Fi local ----------
   Deux serveurs natifs existent (deux générations d'APK) ; le web sait parler aux DEUX :
   - « sse » (APK avec startLocalHost) : l'invité ouvre un flux EventSource (hôte -> invité) et envoie par fetch POST. Lien : /invite.html?t=JETON#code
   - « ws »  (APK avec startLan / lanPutFiles, déjà installé chez l'utilisateur) : liaison WebSocket /ws?t=JETON. Lien : /invite.html?via=lan#code.JETON
   Côté invité, le protocole se lit dans l'adresse de la page (via=lan : WebSocket ; sinon t=JETON : flux). */
/** Jeton de session aléatoire à usage unique (protocole « ws » : c'est le web qui le crée). */
export const newToken = () => { const a = new Uint8Array(8); (window.crypto || crypto).getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); };
const NOT_IMPL = /not implemented|non impl|unimplemented|n'existe pas|not a function/i;
let protoCache = null;
/** Quel serveur natif a l'APK installé : 'ws' (startLan), 'sse' (startLocalHost) ou 'none'. Un ancien APK répond « non implémenté ». */
export async function lanProtocol() {
  const P = nativeDuo(); if (!P) return 'none';
  if (protoCache) return protoCache;
  if (typeof P.lanInfo === 'function') {
    try { const r = await P.lanInfo(); if (r && r.api >= 2 && typeof P.startLan === 'function') return (protoCache = 'ws'); } catch {}
  }
  return typeof P.startLocalHost === 'function' ? 'sse' : 'none';
}
export const resetLanProtocol = () => { protoCache = null; };
const guestWs = () => /[?&]via=lan(&|$)/.test(location.search);
class LanTransport extends Emitter {
  constructor(opts = {}) { super(); this.name = 'lan'; this.token = opts.token || ''; this.onInfo = opts.onInfo || (() => {}); this.code = opts.code; this.q = []; this.busy = false; this.subs = []; this.proto = null; }
  static available(o = {}) {
    if (o.role === 'host') { const P = nativeDuo(); return !!(P && (P.startLocalHost || P.startLan)); }
    if (guestWs()) return typeof WebSocket === 'function' && !!o.token;
    return typeof EventSource !== 'undefined' && !!o.token;
  }
  async open(role, code, timeoutMs = 20000) {
    this.role = role;
    if (role === 'host') return this._openHost(code, timeoutMs);
    return guestWs() ? this._openGuestWs(timeoutMs) : this._openGuest(timeoutMs);
  }
  async _openHost(code, timeoutMs) {
    const P = nativeDuo();
    this.proto = await lanProtocol();
    if (this.proto === 'none') { const e = new Error('Cette fonction demande la nouvelle version de l\'appli.'); e.old = true; throw e; }
    const ws = this.proto === 'ws';
    let done;
    const ready = new Promise((res, rej) => { done = { res, rej }; });
    this._done = done; ready.catch(() => {});
    const L = async (evt, fn) => { this.subs.push(await P.addListener(evt, fn)); };
    await L(ws ? 'lanConnected' : 'localJoined', () => { this.joined = true; this.emit('connected'); done.res(); });
    await L(ws ? 'lanClosed' : 'localLeft', () => { this.joined = false; this.emit('disconnected'); });
    await L(ws ? 'lanMessage' : 'localMessage', e => { try { [].concat(JSON.parse(e.data)).forEach(m => this.emit('message', m)); } catch {} });
    let info;
    try {
      if (ws) {
        const token = this.token || newToken(); this.token = token;
        const r = await P.startLan({ token });
        if (!r || r.ok === false) throw new Error('Le serveur local n\'a pas démarré.');
        this.started = true;
        try { await putInviteFiles(P, 'lanPutFiles'); } catch {}   // page d'invité à jour (mise à jour sur place comprise)
        info = { ip: r.ip, port: r.port, token, url: 'http://' + r.ip + ':' + r.port + '/invite.html?via=lan#' + code + '.' + token };
        if (r.hotspot && r.ssid) info.hotspot = { ssid: r.ssid, pass: r.password == null ? '' : r.password };
      } else {
        info = await P.startLocalHost({ code });
        this.started = true;
        try { await putInviteFiles(P, 'putLocalFiles'); } catch {}   // APK sans cette méthode : on garde les fichiers de l'APK
      }
    } catch (e) {
      const m = String((e && e.message) || e);
      if (NOT_IMPL.test(m)) { const o = new Error('Cette fonction demande la nouvelle version de l\'appli.'); o.old = true; throw o; }
      throw new Error(m || 'Impossible de préparer la liaison sans internet.');
    }
    if (this.closed) { this._stopHost(); throw new Error('Annulé.'); }
    this.onInfo(info);
    const to = setTimeout(() => done.rej(new Error('Délai dépassé : ton ami n\'est pas arrivé.')), timeoutMs);
    try { await ready; } finally { clearTimeout(to); }
  }
  _stopHost() { const P = nativeDuo(); if (!P) return; const f = this.proto === 'ws' ? P.stopLan : P.stopLocalHost; try { f && f.call(P).catch(() => {}); } catch {} }
  _openGuest(timeoutMs) {
    const t = encodeURIComponent(this.token);
    return new Promise((resolve, reject) => {
      let opened = false;
      const es = this.es = new EventSource('flux?t=' + t);
      const to = setTimeout(() => { try { es.close(); } catch {} reject(new Error('Délai dépassé : le téléphone de ton ami ne répond pas.')); }, timeoutMs);
      es.onopen = () => { opened = true; clearTimeout(to); this.emit('connected'); resolve(); };
      es.onmessage = ev => { try { this.emit('message', JSON.parse(ev.data)); } catch {} };
      es.onerror = async () => {
        if (!opened) {   // jamais ouvert : lien déjà pris / périmé, ou ami introuvable
          clearTimeout(to); try { es.close(); } catch {}
          let used = false;
          try { const r = await fetch('etat?t=' + t, { cache: 'no-store' }); used = r.status === 403 || r.status === 409; } catch {}
          reject(new Error(used ? 'lien-utilise' : 'Le téléphone de ton ami est introuvable.')); return;
        }
        if (es.readyState === 2) this.emit('disconnected');   // fermé pour de bon ; sinon le navigateur se reconnecte tout seul
      };
    });
  }
  /** Invité sur la page servie par l'APK à WebSocket : première trame {"_p":"ok"} (entré) ou {"_p":"gone"} (jeton déjà pris). */
  _openGuestWs(timeoutMs) {
    return new Promise((resolve, reject) => {
      let opened = false;
      const to = setTimeout(() => { try { this.ws && this.ws.close(); } catch {} reject(new Error('Délai dépassé : le téléphone de ton ami ne répond pas.')); }, Math.min(timeoutMs, 8000));
      const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?t=' + encodeURIComponent(this.token));
      ws.onmessage = ev => {
        let d; try { d = JSON.parse(ev.data); } catch { return; }
        if (!opened && d && d._p === 'ok') { opened = true; clearTimeout(to); this.emit('connected'); resolve(); return; }
        if (!opened && d && d._p === 'gone') { clearTimeout(to); try { ws.close(); } catch {} reject(new Error('lien-utilise')); return; }
        if (opened) this.emit('message', d);
      };
      ws.onclose = () => { clearTimeout(to); if (opened) { opened = false; this.emit('disconnected'); } else reject(new Error('Le téléphone de ton ami est introuvable.')); };
      ws.onerror = () => {};
    });
  }
  send(d) {
    if (this.role === 'host') { const P = nativeDuo(); if (!P) return; (this.proto === 'ws' ? P.lanSend({ data: JSON.stringify(d) }) : P.sendLocal({ data: JSON.stringify(d) })).catch(() => {}); return; }
    if (this.ws) { try { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(d)); } catch {} return; }
    this.q.push(d); this._flush();
  }
  async _flush() {   // messages de l'invité (protocole « sse ») : un paquet à la fois, dans l'ordre
    if (this.busy) return; this.busy = true;
    while (this.q.length && !this.closed) {
      const body = JSON.stringify(this.q.splice(0, 50));
      try { await fetch('envoi?t=' + encodeURIComponent(this.token), { method: 'POST', body, cache: 'no-store', keepalive: body.length < 60000, headers: { 'Content-Type': 'text/plain' } }); } catch {}
    }
    this.busy = false;
  }
  close() {
    if (this.closed) return; this.closed = true;
    if (this._done) this._done.rej(new Error('Annulé.'));
    this.subs.forEach(s => { try { s.remove(); } catch {} });
    if (this.role === 'host') { this.started && this._stopHost(); return; }
    if (this.ws) { const w = this.ws; this.ws = null; w.onclose = null; try { w.close(); } catch {} return; }
    try { this.es && this.es.close(); } catch {}
    if (this.q.length) { try { fetch('envoi?t=' + encodeURIComponent(this.token), { method: 'POST', body: JSON.stringify(this.q.splice(0)), keepalive: true, cache: 'no-store' }).catch(() => {}); } catch {} }
  }
}

/* ---------- Le « réseau » vu par les jeux ---------- */
export class Net extends Emitter {
  constructor() { super(); this.t = null; this.role = null; this.code = null; this.latency = null; this.pingTimer = null; this.lastRx = 0; this.gen = 0; this.pending = []; }

  /** Celui qui REJOINT essaie chaque méthode dans l'ordre. Celui qui CRÉE les ouvre toutes en même temps et garde la première qui répond. */
  async connect(role, code, { order = ['nearby', 'peer', 'local'], onStep = () => {}, token = '', onInfo = () => {} } = {}) {
    this.close();
    const gen = this.gen;   // close() annule aussi toute attente en cours : si ce numéro change, on nous a arrêtés
    this.role = role; this.code = code;
    const map = { nearby: NearbyTransport, peer: PeerTransport, local: LocalTransport, lan: LanTransport };
    const av = { role, token };
    const errors = [];
    const make = name => {
      const t = new map[name]({ token, onInfo, code });
      t.on('message', d => this._rx(d));
      t.on('disconnected', () => { if (this.t === t) this.emit('lost'); });
      return t;
    };
    const adopt = (name, t) => { this.t = t; this.method = name; onStep(name, 'ok'); this._startPing(); this.emit('ready', name); return name; };

    if (role === 'host') {
      const list = [];
      for (const n of order) { if (map[n] && map[n].available(av)) { onStep(n, 'essai'); list.push({ n, t: make(n) }); } else onStep(n, 'absent'); }
      this.pending = list.map(x => x.t);
      let old = false;   // l'APK n'a aucun serveur natif pour le jeu sans internet : on le dit clairement
      const attempts = list.map(x => x.t.open(role, code, 180000).then(() => x, e => { errors.push(x.n + ': ' + (e.message || e)); if (e && e.old) old = true; onStep(x.n, 'echec'); throw e; }));
      let win = null;
      try { win = await Promise.any(attempts); } catch { win = null; }
      this.pending = [];
      if (this.gen !== gen) { list.forEach(x => { try { x.t.close(); } catch {} }); const c = new Error('Annulé.'); c.cancelled = true; throw c; }
      list.forEach(x => { if (x !== win) { x.t.on('disconnected', () => {}); try { x.t.close(); } catch {} } });
      if (win) return adopt(win.n, win.t);
      throw Object.assign(new Error('Aucune liaison possible. ' + errors.join(' | ')), { old });
    }

    for (const name of order) {
      const T = map[name];
      if (!T || !T.available(av)) { onStep(name, 'absent'); continue; }
      onStep(name, 'essai');
      const t = make(name);
      try { await t.open(role, code); return adopt(name, t); }
      catch (e) { errors.push(name + ': ' + (e.message || e)); onStep(name, 'echec'); try { t.close(); } catch {} }
    }
    throw new Error('Aucune liaison possible. ' + errors.join(' | '));
  }

  _rx(d) {
    this.lastRx = performance.now();
    if (d && d._p === 'ping') { this.t && this.t.send({ _p: 'pong', ts: d.ts }); return; }
    if (d && d._p === 'pong') { this.latency = Math.round((performance.now() - d.ts) / 2); this.emit('latency', this.latency); return; }
    if (d && d.t) this.emit(d.t, d);
    this.emit('*', d);
  }
  _startPing() {
    clearInterval(this.pingTimer); this.lastRx = performance.now(); let k = 0;
    this.pingTimer = setInterval(() => {
      if (!this.t) return;
      if (k++ % 2 === 0) this.t.send({ _p: 'ping', ts: performance.now() });   // un ping par seconde
      if (performance.now() - this.lastRx > 5000) { this.lastRx = performance.now(); this.emit('lost'); }   // coupure vue en 5 s (contrôle toutes les 0,5 s)
    }, 500);
  }

  send(t, data = {}) { if (this.t) this.t.send({ t, ...data }); }
  get connected() { return !!this.t; }
  close() {
    this.gen++; const p = this.pending; this.pending = []; p.forEach(t => { try { t.close(); } catch {} });   // attente en cours (créer la partie) : on l'arrête et on libère le Wi-Fi / le serveur
    clearInterval(this.pingTimer); try { this.t && this.t.close(); } catch {} this.t = null; this.method = null;
  }
  /** Quitter pour de bon : on prévient l'autre (« bye »), puis on coupe un peu après pour que le message ait le temps de partir. */
  bye() { const t = this.t; if (!t) return; try { t.send({ t: 'bye' }); } catch {} clearInterval(this.pingTimer); this.t = null; this.method = null; t.on('disconnected', () => {}); setTimeout(() => { try { t.close(); } catch {} }, 400); }
}

export const net = new Net();
export const nativeAvailable = () => !!nativeDuo();

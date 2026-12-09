// Module invité : une petite page (sans installation) qui ne contient AUCUN jeu.
// Les jeux arrivent du téléphone de l'ami qui a l'application, restent en mémoire, et disparaissent à la fermeture.
import { h, sleep, toast } from './core/util.js';
import { net } from './core/net.js';
import { sensors } from './core/sensors.js';
import { tts } from './core/tts.js';
import { art } from './core/art.js';
import { preload as uiPreload, setBg, ico } from './core/ui.js';   // même habillage que l'application (classe « ui », images img/menus)
import { modal } from './core/util.js';
import { rulesBlock } from './core/win.js';
import { GAME_HOW } from './core/models.js';

const app = document.getElementById('app');
const show = (...n) => app.replaceChildren(h('div', { class: 'screen' }, ...n));
// Lien : #1234 (internet), ou #1234.jeton (APK « WebSocket » : page servie par le téléphone de l'ami, ?via=lan), ou ?t=jeton#1234 (APK « flux »).
const hm = (location.hash || '').match(/(\d{4})(?:[.\-]([a-z0-9]{6,40}))?/i);
const code = hm ? hm[1] : '';
const viaWs = /[?&]via=lan(&|$)/.test(location.search);
const tok = viaWs ? (hm && hm[2] ? hm[2].toLowerCase() : '') : (new URLSearchParams(location.search).get('t') || '');   // jeton du lien « sans internet »
const LAN = !!tok && location.protocol === 'http:';
let ended = false;   // la partie est finie pour de bon : plus rien à tenter avec ce lien
// Fin de partie : l'adresse de la page perd son code et son jeton (le lien ne peut plus resservir, même avec « Réessayer » ou l'historique).
const cleanUrl = () => { try { history.replaceState(null, '', location.pathname); } catch {} };
const base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
let mods = {};   // id -> {def, url} ou {parts, n, loading} — seulement en mémoire, jamais enregistré
let current = null;

/* ----- Effacement : rien ne reste chez l'invité (ni jeu reçu, ni cache, ni réglage) -----
   Appelé au démarrage, à la fin de chaque partie, quand l'ami quitte, à la coupure et à la fermeture de la page. */
function purge() {
  for (const id in mods) { try { mods[id].url && URL.revokeObjectURL(mods[id].url); } catch {} clearTimeout(mods[id].t); }
  mods = {};
  // Seulement ce qui est à Duo Jeux (le site peut héberger d'autres pages) : clés « duo. », caches « duo- », service worker de ce dossier.
  try { for (const st of [localStorage, sessionStorage]) Object.keys(st).filter(k => k.startsWith('duo.')).forEach(k => st.removeItem(k)); } catch {}
  try { window.caches && caches.keys().then(ks => ks.filter(k => k.startsWith('duo-')).forEach(k => caches.delete(k))); } catch {}
  try { navigator.serviceWorker && navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => { if (r.scope.startsWith(base)) r.unregister(); })); } catch {}
}
purge();
addEventListener('pagehide', () => { if (current) { try { current.destroy(); } catch {} current = null; } purge(); try { net.bye(); } catch {} });
addEventListener('hashchange', () => location.reload());
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });   // page revenue de l'historique rapide : elle avait été vidée, on repart de zéro   // nouveau lien (autre code) ouvert dans la même page : on repart de zéro
window.__invite = { mods: () => Object.keys(mods).filter(id => mods[id].def), count: () => Object.keys(mods).length };

function welcome() {
  setBg('accueil');
  show(h('div', { class: 'scroll' },
    h('div', { class: 'title', style: 'margin-top:6px' }, 'Duo Jeux'),
    h('div', { class: 'hero' }, h('div', { class: 'bob', html: art.mascot(110) }), h('div', { class: 'bubble' }, 'Un ami t\'invite à jouer !')),
    code ? h('div', { class: 'card' }, h('p', {}, 'Appuie sur le bouton. Les jeux se chargent tout seuls, sans rien installer.'), h('p', { class: 'mut' }, 'Partie ' + code))
         : h('div', { class: 'card' }, h('p', {}, 'Il manque le code de la partie. Demande à ton ami de t\'envoyer de nouveau le lien.')),
    h('button', { class: 'btn big', disabled: !code, onclick: join }, 'Accepter et jouer')));
  if (code && !(window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function')) setTimeout(join, 300);   // pas de permission à demander : on se connecte tout de suite (1 appui en moins)
}

const USED = 'Ce lien a déjà servi, demande un nouveau lien à ton ami.';
let joining = false;
async function join() {
  if (joining) return; joining = true;
  sensors.start();
  await sensors.askMotionPermission();
  const msg = h('p', { class: 'bigtxt' }, 'Je cherche ton ami…');
  show(h('div', { class: 'scroll' }, h('div', { class: 'hero' }, h('div', { class: 'bob', html: art.mascot(90) })), msg,
    h('p', { class: 'mut' }, LAN ? 'Garde cette page ouverte. Reste connecté au Wi-Fi de ton ami.' : 'Garde cette page ouverte. Il faut internet.')));
  for (let i = 1; i <= 5; i++) {
    try { await net.connect('guest', code, { order: LAN ? ['lan'] : (new URLSearchParams(location.search).get('order') || 'peer').split(','), token: tok, onStep: () => {} }); break; }
    catch (e) {
      const why = String((e && e.message) || e);
      if (why.includes('lien-utilise')) { ended = true; cleanUrl(); return fail(USED, true, 'Lien déjà utilisé'); }
      msg.textContent = 'Je cherche ton ami… essai ' + (i + 1) + ' sur 5';
      if (i === 5) return fail(why.includes('peer-unavailable') ? USED + ' (Ou ton ami a quitté la partie.)' : undefined);
      await sleep(1500);
    }
  }
  net.send('hello', { model: 'web', caps: sensors.caps, web: true, base, v: 2 });
  preload();
  waiting();
}
// Pendant que l'ami choisit le jeu, on chauffe le cache avec les fichiers communs (sans les exécuter).
function preload() {
  ['util', 'win', 'winfx', 'kit', 'sprites', 'level', 'boardkit', 'ui', 'atlas', 'models', 'walk', 'strokes', 'uisprites'].forEach(f => { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = base + 'js/core/' + f + '.js'; document.head.appendChild(l); });
  ['base', 'c_base'].forEach(f => { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = base + 'js/games/' + f + '.js'; document.head.appendChild(l); });
}
function fail(why, reload, title) {
  joining = false;
  show(h('div', { class: 'scroll' }, h('div', { class: 'hero' }, h('div', { class: 'bob', html: art.mascot(90) })), h('div', { class: 'card' }, h('h3', {}, title || (reload ? 'La partie est terminée' : 'Ça n\'a pas marché')),
    h('p', {}, why || (navigator.onLine === false ? 'Tu n\'as pas internet. Active le wifi ou les données, puis réessaie.' : 'La partie est introuvable : le lien a peut-être expiré, ou ton ami a quitté. Demande-lui de recréer la partie et de te renvoyer le lien.'))),
    h('button', { class: 'btn big', onclick: () => reload ? location.reload() : join() }, 'Réessayer'),
    reload ? h('button', { class: 'btn sec big', onclick: () => { purge(); cleanUrl(); try { window.close(); } catch {} toast('Tu peux fermer cette page.'); } }, 'Fermer') : null));
}
function waiting() {
  show(h('div', { class: 'scroll' }, h('div', { class: 'hero' }, h('div', { class: 'bob', html: art.mascot(110) }), h('div', { class: 'bubble' }, 'Connecté ! Ton ami choisit le jeu.')),
    h('p', { class: 'mut', style: 'text-align:center' }, 'Garde cet écran ouvert.')));
}

/* ----- Réception des jeux (par petits morceaux, renvoyés tant que tout n'est pas arrivé) ----- */
const unz = async b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); };
net.on('mod', m => {
  const e = mods[m.id] ||= { parts: [], n: m.n };
  if (e.def || e.loading) { if (e.def) net.send('mod_ok', { id: m.id }); return; }
  e.parts[m.i] = m.d; e.n = m.n; e.z = m.z;
  clearTimeout(e.t);
  const have = e.parts.filter(x => x != null).length;
  if (have < m.n) {   // il manque des morceaux : on ne redemande que ceux-là
    e.t = setTimeout(() => { const miss = []; for (let k = 0; k < e.n; k++) if (e.parts[k] == null) miss.push(k); if (miss.length && !e.def) net.send('mod_need', { id: m.id, miss }); }, 500);
    return;
  }
  e.loading = true;
  (async () => {
    let text = e.parts.join('');
    if (e.z) text = await unz(text);
    e.url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    const mod = await import(e.url);
    if (mods[m.id] !== e) throw new Error('effacé');   // la page a été purgée entre-temps : on ne garde rien
    e.def = mod.default; e.loading = false; net.send('mod_ok', { id: m.id }); e.ready && e.ready();
  })().catch(() => { e.parts = []; e.loading = false; net.send('mod_fail', { id: m.id }); });
});
net.on('start', async m => {
  const e = mods[m.id] ||= { parts: [], n: 0 };
  for (let i = 0; i < 100 && !e.def; i++) await sleep(150);
  if (e.def) launch(e.def); else { toast('Le jeu n\'est pas arrivé. Ton ami peut réessayer.'); purge(); }
});
net.on('used', () => { ended = true; if (current) { current.destroy(); current = null; } purge(); cleanUrl(); try { net.close(); } catch {} fail(USED, true, 'Lien déjà utilisé'); });
net.on('hello', m => { if (!m.re) net.send('hello', { model: 'web', caps: sensors.caps, web: true, base, v: 2, re: true }); });
net.on('stecho', m => net.send('stecho_r', { n: m.n }));
net.on('exit', () => { if (current) { current.destroy(); current = null; toast('Ton ami a quitté la partie.'); } purge(); waiting(); });
// Fin de la liaison : on efface tout et le bouton « Réessayer » recharge la page (mémoire vide, aucun jeu gardé).
const gone = (why, title, final) => { if (ended) return; if (final) { ended = true; cleanUrl(); } if (current) { current.destroy(); current = null; } purge(); try { net.close(); } catch {} fail(why, true, title); };
net.on('bye', () => gone('Ton ami a quitté la partie. Il n\'y a plus rien à jouer ici : demande-lui de relancer une partie et de te renvoyer le lien.', 'La partie est terminée', true));
net.on('lost', () => gone('La connexion avec ton ami est coupée. Si ton ami est toujours dans la partie, appuie sur Réessayer.', 'La liaison est coupée'));

function launch(def) {
  if (current) { current.destroy(); current = null; }
  const mk = () => {
    const root = h('div', { class: 'screen' });
    const bar = h('div', { class: 'bar' }, h('button', { class: 'btn sec', onclick: () => (current && !current.over ? askQuit() : quit()) }, 'Quitter'), h('h1', { class: def.name.length > 13 ? 'long' : '' }, def.name),
      h('button', { class: 'btn sec', 'data-act': 'pause', onclick: () => { if (current && current.pauseFromBar) current.pauseFromBar(); } }, 'Pause'));
    setBg(''); window.__duoRules = () => modal(def.name, [rulesBlock(GAME_HOW[def.id] || def.how || [])], [{ label: 'OK' }]); window.__duoAskQuit = () => askQuit();
    app.replaceChildren(h('div', { class: 'screen' }, bar, root));
    current = def.create({ root, net, sensors, role: 'guest', gameId: def.id, tts, exit: () => quit(), restart: () => { current && current.destroy(); current = null; mk(); } });
  };
  const quit = () => { if (current) { current.destroy(); current = null; } net.send('exit'); purge(); waiting(); };
  const askQuit = () => { if (modalStackHas()) return; modal('Quitter la partie ?', [h('p', {}, 'L\'autre joueur sera prévenu.')], [{ label: 'Rester' }, { label: 'Quitter', cls: 'bad', onclick: () => { quit(); } }]); };
  const modalStackHas = () => !!document.querySelector('.modal');
  mk();
}
uiPreload().then(() => { setBg('accueil'); welcome(); }, () => welcome());

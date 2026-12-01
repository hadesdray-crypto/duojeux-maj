// Liste EXACTE des fichiers dont la page d'invité a besoin, établie en suivant les « import » à partir de invite.html
// (puis les jeux, dont les fichiers communs sont chargés par l'invité depuis le téléphone de l'hôte), les « url() » des feuilles de style
// et les images citées en toutes lettres. Lus avec un fetch normal : c'est donc la version à jour (mise à jour sur place comprise).
const IMP = /(?:\bimport|\bexport)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
const IMG = /['"`(]((?:\.\.\/|\.\/)?(?:img|css|vendor)\/[\w\-./]+\.(?:png|webp|jpg|jpeg|svg|mp3|css|js))['"`)]/g;
// Images dont le nom est calculé : 'img/av/' + id + '.webp'  ou  `img/av/${id}.webp`  -> on retrouve le dossier et l'extension, puis les noms (voir dynamicFiles).
const DYN1 = /['"`]((?:\.\.\/|\.\/)?img\/[\w\-./]*\/)['"`]\s*\+\s*[\w.$\[\]()?:'"` ]*?\+\s*['"`](\.(?:png|webp|jpg|jpeg|svg|mp3))['"`]/g;
const DYN2 = /((?:\.\.\/|\.\/)?img\/[\w\-./]*\/)\$\{[^}]*\}(\.(?:png|webp|jpg|jpeg|svg|mp3))/g;
const URLS = /url\(\s*['"]?([^'")]+)['"]?\s*\)/g;
const dirOf = p => p.replace(/[^/]*$/, '');
const resolve = (from, spec) => new URL(spec, 'http://x/' + dirOf(from)).pathname.slice(1);

/** Fichiers en cache de la mise à jour sur place (si elle est active) : la liste exacte, dossier par dossier. */
async function liveKeys() {
  try {
    const meta = await caches.open('duo-meta'), r = await meta.match('/__active'); if (!r) return [];
    const c = await caches.open(await r.text()); return (await c.keys()).map(q => new URL(q.url).pathname.slice(1));
  } catch { return []; }
}
/** Images à nom calculé : liste exacte depuis la mise à jour sur place, sinon on essaie les mots écrits dans les fichiers qui citent le dossier. */
async function dynamicFiles(dyn, have) {
  const out = new Set(), live = await liveKeys();
  for (const [key, d] of dyn) {
    const [dir, ext] = key.split('|');
    const liv = live.filter(p => p.startsWith(dir) && p.endsWith(ext));
    if (liv.length) { liv.forEach(p => out.add(p)); continue; }
    const words = [...d.words].filter(w => !have.has(dir + w + ext));
    for (let i = 0; i < words.length; i += 16) {
      await Promise.all(words.slice(i, i + 16).map(async w => { try { const r = await fetch(dir + w + ext, { cache: 'no-store' }); if (r.ok) out.add(dir + w + ext); } catch {} }));
    }
  }
  return [...out];
}

/** Renvoie [{ p, buf }] : chemin relatif à la racine du site et contenu. */
export async function collectInviteFiles() {
  const seen = new Map(), todo = ['invite.html', 'js/games/index.js'], dyn = new Map();
  const add = p => { if (p && !seen.has(p) && !todo.includes(p)) todo.push(p); };
  while (todo.length) {
    const p = todo.shift(); if (seen.has(p)) continue;
    let buf; try { const r = await fetch(p, { cache: 'no-store' }); if (!r.ok) { seen.set(p, null); continue; } buf = await r.arrayBuffer(); } catch { seen.set(p, null); continue; }
    seen.set(p, buf);
    const ext = p.split('.').pop();
    if (!['html', 'js', 'css'].includes(ext)) continue;
    const txt = new TextDecoder().decode(buf); let m;
    if (ext === 'html') {
      const re = /(?:src|href)=["']([^"']+)["']/g; while ((m = re.exec(txt))) if (!/^(https?:|data:|#)/.test(m[1])) add(resolve(p, m[1]));
    } else if (ext === 'js') {
      IMP.lastIndex = 0; while ((m = IMP.exec(txt))) { const s = m[1] || m[2] || m[3]; if (s && s[0] === '.') add(resolve(p, s)); }
      for (const RX of [DYN1, DYN2]) { RX.lastIndex = 0; while ((m = RX.exec(txt))) { const dir = resolve('', m[1]) + '/', key = dir.replace(/\/\/$/, '/') + '|' + m[2]; const e = dyn.get(key) || dyn.set(key, { words: new Set() }).get(key); for (const q of txt.matchAll(/['"`]([a-z][a-z0-9_-]{1,24})['"`]|\b([a-z][a-z0-9_]{1,24})\s*:/g)) e.words.add(q[1] || q[2]); } }
      IMG.lastIndex = 0; while ((m = IMG.exec(txt))) add(resolve('', m[1]))   // chemins d'images écrits dans le code : relatifs à la page (racine du site);
    } else {
      URLS.lastIndex = 0; while ((m = URLS.exec(txt))) if (!/^(https?:|data:)/.test(m[1])) add(resolve(p, m[1]));
    }
  }
  for (const p of await dynamicFiles(dyn, seen)) { if (seen.has(p)) continue; try { const r = await fetch(p, { cache: 'no-store' }); if (r.ok) seen.set(p, await r.arrayBuffer()); } catch {} }
  return [...seen].filter(([, b]) => b).map(([p, buf]) => ({ p, buf }));
}

const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

/** Envoie les fichiers au plugin natif par lots d'environ 400 Ko (méthode « lanPutFiles » de l'APK installé, « putLocalFiles » de l'APK suivant).
 *  Ne casse rien si la méthode manque (ancien APK : il garde ses propres fichiers). Renvoie le nombre de fichiers envoyés. */
export async function putInviteFiles(P, method = 'lanPutFiles') {
  try {
    if (typeof P[method] !== 'function') return 0;
    const files = await collectInviteFiles(); let batch = [], size = 0, n = 0;
    const flush = async () => { if (batch.length) { await P[method]({ files: batch }); n += batch.length; batch = []; size = 0; } };
    for (const f of files) { const d = b64(f.buf); batch.push({ p: f.p, d }); size += d.length; if (size > 400000) await flush(); }
    await flush(); return n;
  } catch { return 0; }
}

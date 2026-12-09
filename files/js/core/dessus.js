// Images vues de dessus (img/dessus/*.webp), partagées par plusieurs jeux : chargées une fois, dessinées centrées (ou tournées).
// Les chemins sont écrits en toutes lettres dans les jeux (liste des fichiers envoyés à l'invité) : dessus('img/dessus/nom.webp').
const C = new Map();
export function dessus(path) { let i = C.get(path); if (!i) { i = new Image(); i.onload = () => { i.ok = true; }; i.onerror = () => { i.ok = false; }; i.src = path; C.set(path, i); } return i; }
/** Dessine l'image centrée sur (cx,cy), plus grand côté = size, tournée de rot (radians). Renvoie false si pas prête. */
export function drawD(g, im, cx, cy, size, rot = 0) {
  if (!im || !im.ok) return false; const k = size / Math.max(im.naturalWidth, im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
  if (rot) { g.save(); g.translate(cx, cy); g.rotate(rot); g.drawImage(im, -w / 2, -h / 2, w, h); g.restore(); } else g.drawImage(im, cx - w / 2, cy - h / 2, w, h);
  return true;
}

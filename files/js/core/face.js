// Images découpées de img/face/ (dessins à hauteur d'yeux) : face('tonneau') renvoie l'image une fois chargée, sinon null (le jeu garde son dessin de secours).
const C = {};
export function face(n) {
  let i = C[n]; if (!i) { i = new Image(); i.onload = () => { i.ok = true; }; i.src = 'img/face/' + n + '.webp'; C[n] = i; }
  return i.ok ? i : null;
}
/** Précharge une liste d'images. */
export function faceLoad(...ns) { ns.forEach(n => face(n)); }
/** Dessine l'image `n` dans le rectangle (x,y,w,h) ; renvoie false si elle n'est pas prête. */
export function faceDraw(g, n, x, y, w, h) { const i = face(n); if (!i) return false; g.drawImage(i, x, y, w, h); return true; }

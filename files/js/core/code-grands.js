// code-grands.ts
var EMPREINTE = "fd5c9718650c26acb6d27da3c3c01f25e033955067a383660bb810cd233a76a0";
var SEL = "hadesdray-code-des-grands-v1";
var TOURS = 12e4;
var LONGUEUR_CODE = 6;
var hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
var octets = (s) => new TextEncoder().encode(s);
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
function sha256(m) {
  const l = m.length;
  const n = l + 9 + 63 >> 6 << 6;
  const p = new Uint8Array(n);
  p.set(m);
  p[l] = 128;
  const dv = new DataView(p.buffer);
  dv.setUint32(n - 4, l * 8);
  const h2 = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]);
  const w = new Uint32Array(64);
  const r = (x, k) => x >>> k | x << 32 - k;
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ w[i - 15] >>> 3;
      const s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ w[i - 2] >>> 10;
      w[i] = w[i - 16] + s0 + w[i - 7] + s1 | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h2;
    for (let i = 0; i < 64; i++) {
      const t1 = hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0;
      const t2 = (r(a, 2) ^ r(a, 13) ^ r(a, 22)) + (a & b ^ a & c ^ b & c) | 0;
      hh = g;
      g = f;
      f = e;
      e = d + t1 | 0;
      d = c;
      c = b;
      b = a;
      a = t1 + t2 | 0;
    }
    h2[0] += a;
    h2[1] += b;
    h2[2] += c;
    h2[3] += d;
    h2[4] += e;
    h2[5] += f;
    h2[6] += g;
    h2[7] += hh;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  h2.forEach((x, i) => ov.setUint32(i * 4, x));
  return out;
}
function hmac(cle, msg) {
  const k = new Uint8Array(64);
  k.set(cle.length > 64 ? sha256(cle) : cle);
  const ip = new Uint8Array(64 + msg.length);
  const op = new Uint8Array(96);
  for (let i = 0; i < 64; i++) {
    ip[i] = k[i] ^ 54;
    op[i] = k[i] ^ 92;
  }
  ip.set(msg, 64);
  op.set(sha256(ip), 64);
  return sha256(op);
}
function pbkdf2Main(code) {
  const cle = octets(code);
  const s = octets(SEL);
  const s1 = new Uint8Array(s.length + 4);
  s1.set(s);
  s1[s.length + 3] = 1;
  let u = hmac(cle, s1);
  const t = u.slice();
  for (let i = 1; i < TOURS; i++) {
    u = hmac(cle, u);
    for (let j = 0; j < 32; j++) t[j] ^= u[j];
  }
  return hex(t);
}
async function empreinte(code) {
  var _a;
  try {
    const subtle = (_a = globalThis.crypto) == null ? void 0 : _a.subtle;
    if (subtle) {
      const base = await subtle.importKey("raw", octets(code), "PBKDF2", false, ["deriveBits"]);
      const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: octets(SEL), iterations: TOURS }, base, 256);
      return hex(new Uint8Array(bits));
    }
  } catch {
  }
  return pbkdf2Main(code);
}
async function bonCodeGrands(saisi) {
  const c = saisi.replace(/\D/g, "");
  if (c.length !== LONGUEUR_CODE) return false;
  return await empreinte(c) === EMPREINTE;
}

// jx-code.js
import { h, modal } from "./util.js";
var ouvertJusqua = 0;
var grandsOuvert = () => Date.now() < ouvertJusqua;
function demanderCodeGrands(ok) {
  if (grandsOuvert()) return ok();
  const inp = h("input", { type: "password", inputmode: "numeric", maxlength: "6", autocomplete: "off", "aria-label": "Code des grands, 6 chiffres", style: "display:block;margin:10px auto;width:12rem;font-size:1.6rem;text-align:center;letter-spacing:.4em;padding:10px;border-radius:12px" });
  const err = h("p", { class: "small" }, "");
  inp.oninput = () => {
    inp.value = inp.value.replace(/\D/g, "").slice(0, 6);
    err.textContent = "";
  };
  modal("Pour les grands", [h("p", {}, "Version adulte : code des grands (6 chiffres)."), inp, err], [
    { label: "Ouvrir", onclick: async () => {
      const bon = await bonCodeGrands(inp.value);
      if (!bon) {
        inp.value = "";
        err.textContent = "Ce n\u2019est pas le bon code.";
        return false;
      }
      ouvertJusqua = Date.now() + 10 * 60 * 1e3;
      ok();
    } },
    { label: "Retour", cls: "sec" }
  ]);
  setTimeout(() => inp.focus(), 50);
}
export {
  demanderCodeGrands,
  grandsOuvert
};

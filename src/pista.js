// Processamento do traçado (puro, sem DOM): suaviza a linha central, reamostra
// por distância, calcula direção, curvatura e um perfil de velocidade de
// referência (usado pelos carros da IA e pela dica de frenagem).
export const DS = 2;              // metros entre amostras
export const MEIA_LARGURA = 7.5;  // pista de 15 m
export const ZEBRA = 1.4;         // largura da zebra além da borda
export const MURO_RUA = 9.6;      // distância do muro ao centro, circuitos de rua
export const RAIO_MIN = 12;     // raio mínimo da linha central (o asfalto não "dobra")

const TAU = Math.PI * 2;
const angDif = (a, b) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };

// Catmull-Rom centrípeta fechada → polilinha densa
function catmull(pts, passo) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    const t01 = Math.pow(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), 0.5) || 1e-3;
    const t12 = Math.pow(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), 0.5) || 1e-3;
    const t23 = Math.pow(Math.hypot(p3[0] - p2[0], p3[1] - p2[1]), 0.5) || 1e-3;
    const m1 = [0, 1].map(k => (p2[k] - p1[k] + t12 * ((p1[k] - p0[k]) / t01 - (p2[k] - p0[k]) / (t01 + t12)))),
          m2 = [0, 1].map(k => (p2[k] - p1[k] + t12 * ((p3[k] - p2[k]) / t23 - (p3[k] - p1[k]) / (t12 + t23))));
    const seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const m = Math.max(2, Math.ceil(seg / passo));
    for (let j = 0; j < m; j++) {
      const t = j / m, t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      out.push([0, 1].map(k => h00 * p1[k] + h10 * m1[k] + h01 * p2[k] + h11 * m2[k]));
    }
  }
  return out;
}

// reamostra uma polilinha fechada em passos iguais de `ds`
function reamostrar(pts, ds) {
  const n = pts.length, acum = [0];
  for (let i = 1; i <= n; i++) { const a = pts[i - 1], b = pts[i % n]; acum.push(acum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = acum[n], m = Math.round(L / ds), out = [];
  let j = 0;
  for (let i = 0; i < m; i++) {
    const s = i * L / m;
    while (acum[j + 1] < s) j++;
    const a = pts[j], b = pts[(j + 1) % n], k = (s - acum[j]) / ((acum[j + 1] - acum[j]) || 1);
    out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
  }
  return out;
}

function curvaturas(pts) {
  const n = pts.length, th = new Float64Array(n), k = new Float64Array(n);
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; th[i] = Math.atan2(b[1] - a[1], b[0] - a[0]); }
  for (let i = 0; i < n; i++) k[i] = angDif(th[(i - 1 + n) % n], th[i]) / DS;
  return { th, k };
}

function mediaMovel(v, r) {
  const n = v.length, out = new Float64Array(n);
  let soma = 0;
  for (let j = -r; j <= r; j++) soma += v[(j + n) % n];
  for (let i = 0; i < n; i++) {
    out[i] = soma / (2 * r + 1);
    soma += v[(i + r + 1) % n] - v[(i - r + n) % n];
  }
  return out;
}

// suaviza só onde o raio é menor que RAIO_MIN (preserva o desenho do resto)
function limitarRaio(pts) {
  for (let it = 0; it < 3000; it++) {
    const k = mediaMovel(curvaturas(pts).k, 2), n = pts.length;
    let ruins = 0;
    const peso = new Float64Array(n);
    for (let i = 0; i < n; i++) if (Math.abs(k[i]) > 1 / RAIO_MIN) { ruins++; for (let j = -10; j <= 10; j++) peso[(i + j + n) % n] = 1; }
    if (!ruins) break;
    const novo = pts.map((p, i) => {
      if (!peso[i]) return p;
      const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
      return [p[0] * 0.5 + (a[0] + b[0]) * 0.25, p[1] * 0.5 + (a[1] + b[1]) * 0.25];
    });
    pts = novo;
  }
  return reamostrar(pts, DS);
}

// Perfil de velocidade: limite lateral nas curvas + frenagem/aceleração finitas.
export function perfilVelocidade(k, vmax, aLat, frenagem, acel) {
  const n = k.length, v = new Float64Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.min(vmax, Math.sqrt(aLat / Math.max(Math.abs(k[i]), 1e-5)));
  for (let volta = 0; volta < 3; volta++) {
    for (let i = n - 1; i >= 0; i--) { const prox = v[(i + 1) % n]; v[i] = Math.min(v[i], Math.sqrt(prox * prox + 2 * frenagem * DS)); }
    for (let i = 0; i < n; i++) { const ant = v[(i - 1 + n) % n]; v[i] = Math.min(v[i], Math.sqrt(ant * ant + 2 * acel * DS)); }
  }
  return v;
}

const cache = new Map();

export function construirPista(dados) {
  if (cache.has(dados.id)) return cache.get(dados.id);
  let pts = reamostrar(catmull(dados.pontos, 1), DS);
  // escala para o comprimento oficial (a projeção/simplificação perde alguns %)
  const Lbruto = pts.length * DS;
  const esc = dados.comprimento && Math.abs(dados.comprimento / Lbruto - 1) < 0.2 ? dados.comprimento / Lbruto : 1;
  pts = reamostrar(pts.map(p => [p[0] * esc, p[1] * esc]), DS);
  for (let r = 0; r < 6; r++) {
    pts = limitarRaio(pts);
    if (1 / Math.max(...mediaMovel(curvaturas(pts).k, 2).map(Math.abs)) > 9) break;
  }

  const n = pts.length, L = n * DS;
  const { th, k: kBruto } = curvaturas(pts);
  const k = mediaMovel(kBruto, 8);          // curvatura "sentida" (~±16 m)
  const x = new Float64Array(n), y = new Float64Array(n);
  pts.forEach((p, i) => { x[i] = p[0]; y[i] = p[1]; });
  const raioMin = 1 / Math.max(...mediaMovel(kBruto, 2).map(Math.abs));

  const pista = { ...dados, n, L, x, y, th, k, kBruto, raioMin, pontos: undefined };
  pista.amostra = s => amostra(pista, s);
  cache.set(dados.id, pista);
  return pista;
}

// posição/direção/curvatura numa distância s qualquer (dá voltas)
export function amostra(p, s) {
  const u = ((s % p.L) + p.L) % p.L / DS, i = Math.floor(u) % p.n, j = (i + 1) % p.n, f = u - Math.floor(u);
  return {
    i, x: p.x[i] + (p.x[j] - p.x[i]) * f, y: p.y[i] + (p.y[j] - p.y[i]) * f,
    th: p.th[i] + angDif(p.th[i], p.th[j]) * f, k: p.k[i] + (p.k[j] - p.k[i]) * f,
  };
}

// grade espacial: distância de um ponto (x, y) até a linha central mais próxima
export function gradeProximidade(p, celula = 25) {
  const grade = new Map(), chave = (cx, cy) => cx * 100003 + cy;
  for (let i = 0; i < p.n; i++) {
    const k = chave(Math.floor(p.x[i] / celula), Math.floor(p.y[i] / celula));
    if (!grade.has(k)) grade.set(k, []);
    grade.get(k).push(i);
  }
  return function distMin(x, y, alcance = 50) {
    const r = Math.ceil(alcance / celula), cx = Math.floor(x / celula), cy = Math.floor(y / celula);
    let m = Infinity;
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      const l = grade.get(chave(cx + a, cy + b));
      if (l) for (const i of l) { const dd = (p.x[i] - x) ** 2 + (p.y[i] - y) ** 2; if (dd < m) m = dd; }
    }
    return Math.sqrt(m);
  };
}

// valor de um array por amostra numa distância s
export function valorEm(p, arr, s) {
  const u = ((s % p.L) + p.L) % p.L / DS, i = Math.floor(u) % p.n, j = (i + 1) % p.n, f = u - Math.floor(u);
  return arr[i] + (arr[j] - arr[i]) * f;
}

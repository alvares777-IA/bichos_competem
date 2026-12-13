// Render 3D (three.js): monta o cenário de cada circuito a partir do traçado e
// desenha o estado da simulação a cada quadro.
// Coordenadas: pista (x leste, y norte) → three (X = x, Z = -y, Y para cima).
import * as THREE from 'three';
import { DS, MEIA_LARGURA, ZEBRA, MURO_RUA, amostra, gradeProximidade } from './pista.js';
import { MURO_FORA, DUR_LARGADA, VMAX, tempoParado, PENALIDADE_S } from './simulacao.js';
import { posePiloto, poseApresentacao, T_VIRA, T_VOLTA } from './piloto.js';
import { poseBicho, SONS } from './show.js';
import { poseLutador, poseBichoLuta, poseApresentadora } from './luta-poses.js';
import { CORREDORES } from './corredores.js';

const DESERTO = new Set(['bh-2002', 'qa-2004', 'ae-2009', 'sa-2021']);
const ARRANHA_CEU = new Set(['us-2023', 'sg-2008', 'az-2016', 'sa-2021', 'us-2022']);

const AMBIENTES = {
  seca:  { ceuTopo: 0x2f7fd8, ceuHorizonte: 0xcfe8ff, neblina: [260, 1500], hemi: [0xcfe8ff, 0x51643a, 1.1], sol: [0xfff1dc, 2.6], noite: false, chuva: false },
  chuva: { ceuTopo: 0x59636e, ceuHorizonte: 0xa7b1ba, neblina: [40, 520],   hemi: [0xb5c0cc, 0x3d4a3c, 1.5], sol: [0xdfe8f0, 0.7], noite: false, chuva: true },
  noite: { ceuTopo: 0x02040c, ceuHorizonte: 0x1b2340, neblina: [120, 950],  hemi: [0x3a4a70, 0x101418, 0.9], sol: [0xfff4e0, 1.9], noite: true,  chuva: false },
};

// ── texturas geradas em canvas ──
function canvasTex(w, h, desenhar, repetir = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  desenhar(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function texRedonda(cor = '#ffffff') {                         // mancha redonda e macia (fumaça, gotas, brilho)
  return canvasTex(64, 64, (g, w, h) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, cor); r.addColorStop(0.55, cor + 'cc'); r.addColorStop(1, cor + '00');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, false);
}
function texCoracao() {
  return canvasTex(64, 64, g => {
    g.fillStyle = '#ff4d7a'; g.beginPath(); g.moveTo(32, 56);
    g.bezierCurveTo(4, 36, 6, 8, 32, 20); g.bezierCurveTo(58, 8, 60, 36, 32, 56); g.fill();
  }, false);
}
function ruido(g, w, h, base, varia, n) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (Math.random() - 0.5) * varia;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}
const texAsfalto = () => canvasTex(256, 512, (g, w, h) => {
  ruido(g, w, h, '#4a4d52', 0.22, 26000);
  g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(w * 0.3, 0, w * 0.12, h); g.fillRect(w * 0.58, 0, w * 0.12, h);   // trilho de borracha
  g.fillStyle = '#f2f2f2'; g.fillRect(w * 0.012, 0, w * 0.018, h); g.fillRect(w * 0.97, 0, w * 0.018, h);       // linhas brancas da borda
});
const texGrama = cor => canvasTex(256, 256, (g, w, h) => {
  ruido(g, w, h, cor, 0.16, 14000);
  g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(0, 0, w / 2, h);   // faixas de corte
});
const texAreia = () => canvasTex(256, 256, (g, w, h) => ruido(g, w, h, '#cdb68a', 0.18, 16000));
const texConcreto = () => canvasTex(256, 256, (g, w, h) => ruido(g, w, h, '#77797c', 0.14, 12000));
// fachada + mapa de brilho com o MESMO sorteio de janelas acesas
function texPredio(noite) {
  const acesa = [];
  for (let y = 6; y < 250; y += 12) for (let x = 6; x < 122; x += 12) acesa.push([x, y, noite && Math.random() < 0.5, Math.random()]);
  const cor = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = noite ? '#2b313c' : '#d8d3c7'; g.fillRect(0, 0, w, h);
    for (const [x, y, on, r] of acesa) {
      g.fillStyle = on ? `hsl(${38 + r * 20},85%,${62 + r * 20}%)` : noite ? '#0c1018' : `hsl(210,${20 + r * 15}%,${38 + r * 22}%)`;
      g.fillRect(x, y, 7, 8);
    }
  });
  const brilho = canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (const [x, y, on, r] of acesa) if (on) { g.fillStyle = `hsl(${38 + r * 20},85%,${55 + r * 20}%)`; g.fillRect(x, y, 7, 8); }
  });
  return { cor, brilho };
}
const texTorcida = () => canvasTex(256, 64, (g, w, h) => {
  g.fillStyle = '#20242c'; g.fillRect(0, 0, w, h);
  for (let y = 2; y < h; y += 5) for (let x = 1; x < w; x += 3) {   // fileiras de cabeças/camisetas
    if (Math.random() < 0.25) continue;
    g.fillStyle = `hsl(${Math.random() * 360},${25 + Math.random() * 35}%,${35 + Math.random() * 30}%)`; g.fillRect(x, y, 2, 3);
  }
});
const texCerca = () => canvasTex(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(200,205,210,.55)'; g.lineWidth = 1;
  for (let i = -w; i < w * 2; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke(); g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke(); }
  g.fillStyle = 'rgba(160,165,170,.9)'; g.fillRect(0, 0, w, 2);
});
const texXadrez = () => canvasTex(64, 16, (g, w, h) => {
  for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f5f5f5'; g.fillRect(x * 4, y * 4, 4, 4); }
}, false);
const texMuro = (c1, c2) => canvasTex(128, 32, (g, w, h) => { g.fillStyle = c1; g.fillRect(0, 0, w, h); g.fillStyle = c2; g.fillRect(0, 0, w / 2, h); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, h - 4, w, 4); });
const texBrilho = () => canvasTex(64, 64, (g, w, h) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
}, false);
const texMorros = (cor) => canvasTex(1024, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.fillStyle = cor; g.beginPath(); g.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.55 - 30 * Math.sin(x * 0.012) - 18 * Math.sin(x * 0.037 + 1) - 8 * Math.sin(x * 0.11));
  g.lineTo(w, h); g.fill();
});

// ── carro (monoposto genérico, nariz apontando para +X) ──
const geoCaixa = new THREE.BoxGeometry(1, 1, 1);
const geoRoda = new THREE.CylinderGeometry(1, 1, 1, 18).rotateX(Math.PI / 2);
const geoEsfera = new THREE.SphereGeometry(1, 14, 10);
const geoHalo = new THREE.TorusGeometry(0.32, 0.035, 6, 14, Math.PI).rotateY(Math.PI / 2).rotateX(0);
const matPneu = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.85 });
const matFibra = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.45, metalness: 0.2 });
const matCache = new Map();
function matCor(cor) {
  if (!matCache.has(cor)) matCache.set(cor, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.35, metalness: 0.35 }));
  return matCache.get(cor);
}
function peca(g, mat, sx, sy, sz, x, y, z, sombra = true) {
  const m = new THREE.Mesh(geoCaixa, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z);
  m.castShadow = sombra; g.add(m); return m;
}
function construirCarro(cor, capacete) {
  const g = new THREE.Group(), corpo = matCor(cor);
  peca(g, matFibra, 4.9, 0.08, 1.4, 0, 0.1, 0);                       // assoalho
  peca(g, corpo, 2.6, 0.42, 0.72, 0.35, 0.42, 0);                     // monocoque
  peca(g, corpo, 1.5, 0.22, 0.34, 2.2, 0.33, 0);                      // bico
  peca(g, matFibra, 0.55, 0.05, 1.95, 2.85, 0.14, 0);                 // asa dianteira
  peca(g, corpo, 0.6, 0.18, 0.05, 2.85, 0.22, 0.97);
  peca(g, corpo, 0.6, 0.18, 0.05, 2.85, 0.22, -0.97);
  peca(g, corpo, 1.7, 0.42, 0.42, -0.15, 0.38, 0.6);                  // sidepods
  peca(g, corpo, 1.7, 0.42, 0.42, -0.15, 0.38, -0.6);
  peca(g, corpo, 1.8, 0.36, 0.42, -0.95, 0.72, 0);                    // tampa do motor
  peca(g, matFibra, 0.5, 0.42, 0.3, -0.3, 0.98, 0);                   // entrada de ar
  peca(g, corpo, 0.5, 0.07, 1.05, -2.3, 1.0, 0);                      // asa traseira
  peca(g, matFibra, 0.45, 0.06, 1.05, -2.25, 0.82, 0);
  peca(g, corpo, 0.7, 0.62, 0.04, -2.25, 0.8, 0.53);
  peca(g, corpo, 0.7, 0.62, 0.04, -2.25, 0.8, -0.53);
  peca(g, matFibra, 0.12, 0.5, 0.12, -2.05, 0.6, 0);
  const capa = new THREE.Mesh(geoEsfera, matCor(capacete)); capa.scale.setScalar(0.17); capa.position.set(0.2, 0.8, 0); g.add(capa);
  const halo = new THREE.Mesh(geoHalo, matFibra); halo.position.set(0.25, 0.88, 0); g.add(halo);
  peca(g, matFibra, 0.06, 0.22, 0.06, 0.6, 0.78, 0);
  const luz = new THREE.Mesh(geoCaixa, new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1010, emissiveIntensity: 0.3 }));
  luz.scale.set(0.06, 0.12, 0.2); luz.position.set(-2.55, 0.62, 0); g.add(luz);
  const rodas = [];
  for (const [x, z, r, w] of [[1.7, 0.82, 0.34, 0.3], [1.7, -0.82, 0.34, 0.3], [-1.6, 0.8, 0.36, 0.4], [-1.6, -0.8, 0.36, 0.4]]) {
    const piv = new THREE.Group(); piv.position.set(x, r, z);
    const roda = new THREE.Mesh(geoRoda, matPneu); roda.scale.set(r, r, w); roda.castShadow = true;
    piv.add(roda); g.add(piv); rodas.push({ piv, roda, r, frente: x > 0 });
  }
  g.userData = { rodas, luz, capacete: capa };
  return g;
}

// ── piloto (boneco articulado, olhando para +X) — anima a penalidade ──
// Ao tirar o capacete o piloto revela uma cabeça de bicho, sorteada a cada penalidade.
const matPreto = new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7 });
const geoCone = new THREE.ConeGeometry(1, 1, 10);
const geoCil = new THREE.CylinderGeometry(1, 1, 1, 10).rotateZ(Math.PI / 2);   // eixo em X
const matPelo = new Map();
function pelo(cor) {
  if (!matPelo.has(cor)) matPelo.set(cor, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.9 }));
  return matPelo.get(cor);
}
function esf(g, cor, sx, sy, sz, x, y, z) {
  const m = new THREE.Mesh(geoEsfera, pelo(cor)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}
function cone(g, cor, r, h, x, y, z, rx = 0, rz = 0) {
  const m = new THREE.Mesh(geoCone, pelo(cor)); m.scale.set(r, h, r); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m;
}
function olhos(g, x, y, z, r, iris = 0x15171b) {               // olhos arregalados, virados para +X
  for (const l of [1, -1]) {
    esf(g, 0xffffff, r * 0.8, r, r, x, y, z * l);
    esf(g, iris, r * 0.45, r * 0.6, r * 0.6, x + r * 0.55, y, z * l);
  }
}
function bigodes(g, x, y, z) {
  for (const l of [1, -1]) for (const a of [-0.25, 0.1]) {
    const m = new THREE.Mesh(geoCaixa, matPreto); m.scale.set(0.005, 0.005, 0.16); m.position.set(x, y, z * l + 0.07 * l); m.rotation.x = a * l; g.add(m);
  }
}
// corrente articulada (cauda, tromba): cada elo é um cilindro que sai para −X do anterior;
// dobra = rotação em Z entre elos (negativa curva para cima), afina = fator de raio por elo
function corrente(pai, cor, n, comp, raio, base, dobra, afina = 0.85, ponta = 0) {
  const raiz = new THREE.Group(); raiz.rotation.z = base; pai.add(raiz);
  let g = raiz, r = raio;
  const elos = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geoCil, pelo(cor)); m.scale.set(comp * 1.08, r, r); m.position.x = -comp / 2; m.castShadow = true; g.add(m);
    const prox = new THREE.Group(); prox.position.x = -comp; prox.rotation.z = dobra; g.add(prox);
    g = prox; r *= afina; elos.push(prox);
  }
  if (ponta) esf(g, ponta.cor ?? cor, ponta.r, ponta.r, ponta.r, -ponta.r * 0.6, 0, 0);
  raiz.userData.elos = elos; raiz.userData.ponta = g;          // para animar a curvatura e achar a ponta
  return raiz;
}

// cada bicho: cabeça (no pivô da cabeça, olhando +X), cauda (no quadril) e extras no tronco
const BICHOS = {
  cavalo(cab, quad, tron) {
    const c = 0x8b5a2b, crina = 0x2b1a10;
    esf(cab, c, 0.12, 0.13, 0.11, 0, 0.04, 0);
    const foc = new THREE.Group(); foc.position.set(0.08, 0.02, 0); foc.rotation.z = -0.45; cab.add(foc);
    esf(foc, c, 0.17, 0.085, 0.085, 0.12, 0, 0);
    esf(foc, 0x3a2414, 0.06, 0.07, 0.075, 0.26, 0, 0);
    for (const l of [1, -1]) esf(foc, 0x111111, 0.015, 0.02, 0.015, 0.31, 0.02, 0.04 * l);
    olhos(cab, 0.07, 0.08, 0.085, 0.03);
    for (const l of [1, -1]) cone(cab, c, 0.03, 0.1, -0.02, 0.19, 0.06 * l, 0.2 * l);
    for (let i = 0; i < 5; i++) peca(cab, pelo(crina), 0.07, 0.06, 0.035, -0.04 - i * 0.04, 0.15 - i * 0.05, 0, false);
    const cauda = corrente(quad, crina, 4, 0.13, 0.05, -0.35, 0.35, 1.05, { r: 0.07 });
    return { cauda, mao: c };
  },
  elefante(cab, quad, tron) {
    const c = 0x8a8d93;
    esf(cab, c, 0.16, 0.16, 0.15, 0, 0.04, 0);
    const orelhas = [1, -1].map(l => {                           // orelhas num pivô junto à cabeça, para abanar
      const o = new THREE.Group(); o.position.set(-0.03, 0.03, 0.12 * l); o.rotation.y = -0.35 * l; o.userData.lado = l; cab.add(o);
      esf(o, c, 0.03, 0.17, 0.15, 0, 0, 0.08 * l);
      esf(o, 0xc79a9a, 0.02, 0.13, 0.11, 0.03, 0, 0.08 * l);
      cone(cab, 0xf4f1e6, 0.025, 0.16, 0.16, -0.1, 0.07 * l, 0, -2.2);
      return o;
    });
    const suporteTromba = new THREE.Group(); suporteTromba.position.set(0.14, -0.02, 0); cab.add(suporteTromba);
    const tromba = corrente(suporteTromba, c, 6, 0.07, 0.055, 1.9, -0.22, 0.87, { r: 0.035 });
    olhos(cab, 0.12, 0.08, 0.08, 0.026);
    const cauda = corrente(quad, c, 3, 0.09, 0.016, 0.9, 0, 1, { r: 0.03, cor: 0x222222 });
    return { cauda, mao: c, tromba, orelhas };
  },
  rato(cab, quad, tron) {
    const c = 0x9a9a9a, rosa = 0xf0a0b0;
    esf(cab, c, 0.12, 0.1, 0.1, 0, 0.03, 0);
    cone(cab, c, 0.075, 0.18, 0.17, 0.0, 0, 0, -Math.PI / 2);
    esf(cab, rosa, 0.025, 0.025, 0.025, 0.26, 0.0, 0);
    for (const l of [1, -1]) {
      esf(cab, c, 0.02, 0.1, 0.1, -0.02, 0.15, 0.1 * l);
      esf(cab, rosa, 0.015, 0.075, 0.075, 0.0, 0.15, 0.1 * l);
    }
    peca(cab, pelo(0xffffff), 0.015, 0.03, 0.03, 0.2, -0.05, 0, false);
    olhos(cab, 0.09, 0.06, 0.06, 0.025);
    bigodes(cab, 0.22, 0.0, 0.03);
    const cauda = corrente(quad, rosa, 9, 0.09, 0.014, -0.1, 0.22, 0.95);
    return { cauda, mao: rosa };
  },
  camelo(cab, quad, tron) {
    const c = 0xc8a165;
    corrente(cab, c, 1, 0.22, 0.06, -2.3, 0);                      // pescoço comprido para a frente e para cima
    const h = new THREE.Group(); h.position.set(0.14, 0.17, 0); cab.add(h);
    esf(h, c, 0.11, 0.1, 0.09, 0, 0, 0);
    esf(h, c, 0.14, 0.075, 0.08, 0.13, -0.03, 0);
    const beico = esf(h, 0xa07c46, 0.05, 0.035, 0.07, 0.24, -0.08, 0);          // beiço caído
    for (const l of [1, -1]) cone(h, c, 0.025, 0.06, -0.04, 0.11, 0.06 * l, 0.5 * l);
    olhos(h, 0.07, 0.04, 0.075, 0.028);
    for (const l of [1, -1]) peca(h, pelo(0x5a3a1a), 0.05, 0.012, 0.03, 0.09, 0.075, 0.075 * l, false);   // sobrancelhas
    esf(tron, c, 0.2, 0.17, 0.17, -0.18, 0.5, 0);                // corcova saindo do macacão
    const cauda = corrente(quad, c, 2, 0.1, 0.025, 0.9, 0.1, 0.9, { r: 0.035, cor: 0x5a3a1a });
    return { cauda, mao: c, beico };
  },
  urso(cab, quad, tron) {
    const c = 0x5b3a21;
    esf(cab, c, 0.15, 0.14, 0.15, 0, 0.04, 0);
    esf(cab, 0xc49a6c, 0.08, 0.06, 0.08, 0.13, -0.01, 0);
    esf(cab, 0x111111, 0.03, 0.025, 0.04, 0.205, 0.02, 0);
    for (const l of [1, -1]) { esf(cab, c, 0.03, 0.05, 0.05, -0.01, 0.17, 0.1 * l); esf(cab, 0xc49a6c, 0.015, 0.03, 0.03, 0.01, 0.17, 0.1 * l); }
    olhos(cab, 0.12, 0.08, 0.065, 0.022);
    const cauda = new THREE.Group(); quad.add(cauda); esf(cauda, c, 0.06, 0.06, 0.06, -0.04, 0, 0);
    return { cauda, mao: c };
  },
  esquilo(cab, quad, tron) {
    const c = 0xb5652b, claro = 0xf0d2a8;
    esf(cab, c, 0.12, 0.11, 0.11, 0, 0.04, 0);
    const bochechas = [1, -1].map(l => esf(cab, claro, 0.07, 0.06, 0.06, 0.07, -0.02, 0.06 * l));   // bochechas cheias
    esf(cab, 0x111111, 0.02, 0.02, 0.025, 0.15, 0.02, 0);
    peca(cab, pelo(0xffffff), 0.012, 0.05, 0.04, 0.125, -0.07, 0, false);                 // dentões
    for (const l of [1, -1]) { cone(cab, c, 0.035, 0.1, -0.02, 0.17, 0.07 * l, 0.25 * l); cone(cab, 0x3a1d0a, 0.015, 0.06, -0.02, 0.24, 0.08 * l, 0.25 * l); }
    olhos(cab, 0.09, 0.08, 0.065, 0.03);
    const cauda = corrente(quad, c, 6, 0.11, 0.075, -1.45, 0.17, 1.1, { r: 0.12 });
    return { cauda, mao: c, bochechas };
  },
  cachorro(cab, quad, tron) {
    const c = 0xd4a056;
    esf(cab, c, 0.13, 0.13, 0.12, 0, 0.04, 0);
    esf(cab, 0xe8c48c, 0.1, 0.065, 0.075, 0.13, -0.01, 0);
    esf(cab, 0x111111, 0.03, 0.03, 0.035, 0.23, 0.02, 0);
    const lingua = peca(cab, pelo(0xe0607a), 0.06, 0.012, 0.04, 0.2, -0.08, 0, false); lingua.rotation.z = -0.6;   // língua de fora
    for (const l of [1, -1]) { const o = esf(cab, 0x7a4a1e, 0.05, 0.11, 0.025, -0.02, 0.0, 0.12 * l); o.rotation.x = 0.25 * l; }
    olhos(cab, 0.1, 0.08, 0.06, 0.026, 0x3a2210);
    const cauda = corrente(quad, c, 4, 0.08, 0.028, -0.9, -0.2, 0.85);
    cauda.userData.abana = 1;
    return { cauda, mao: c, lingua };
  },
  gato(cab, quad, tron) {
    const c = 0xe08a3c;
    esf(cab, c, 0.12, 0.11, 0.13, 0, 0.04, 0);
    esf(cab, 0xffffff, 0.06, 0.05, 0.07, 0.09, -0.02, 0);
    esf(cab, 0xf08aa0, 0.015, 0.015, 0.02, 0.15, 0.01, 0);
    for (const l of [1, -1]) { cone(cab, c, 0.05, 0.1, -0.01, 0.17, 0.08 * l, 0.3 * l); cone(cab, 0xf08aa0, 0.025, 0.06, 0.01, 0.16, 0.08 * l, 0.3 * l); }
    for (let i = 0; i < 3; i++) peca(cab, pelo(0x9a4a14), 0.08, 0.012, 0.02, -0.02, 0.15 - i * 0.03, (i - 1) * 0.035, false);   // listras
    olhos(cab, 0.09, 0.07, 0.065, 0.032, 0x3fa34d);
    bigodes(cab, 0.13, -0.01, 0.05);
    const cauda = corrente(quad, c, 7, 0.08, 0.024, -1.3, 0.15, 0.97);
    cauda.userData.abana = 0.5;
    return { cauda, mao: c };
  },
};
const NOMES_BICHOS = Object.keys(BICHOS);

// ── o bicho de verdade, de quatro (show da apresentação) ──
// Reaproveita a cabeça, a cauda e a corcova dos bípedes. Hierarquia: raiz (posição, yaw, escala) →
// rolo (giro de lado, na altura do quadril) → corpo (pivô no quadril traseiro: pitch ergue a frente).
const geoCilV = new THREE.CylinderGeometry(1, 1, 1, 10);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function osso(g, cor, a, b, r) {                                  // cilindro de a até b
  _a.set(...a); _b.set(...b).sub(_a);
  const m = new THREE.Mesh(geoCilV, pelo(cor)); m.scale.set(r, _b.length(), r);
  m.position.copy(_a).addScaledVector(_b, 0.5); m.quaternion.setFromUnitVectors(_up, _b.normalize()); g.add(m); return m;
}
// rx/ry/rz = raios do corpo · perna = altura do quadril · gr = grossura da perna · cab = escala da cabeça
// pesc = pescoço (para a frente, para cima) · r = grossura do pescoço · escala = tamanho geral (bichos pequenos ficam visíveis)
const QUADRUPEDES = {
  cavalo:   { rx: 0.58, ry: 0.26, rz: 0.22, perna: 0.85, gr: 0.06,  pata: 0x2b1a10, cab: 1.55, pesc: [0.26, 0.45], r: 0.1 },
  elefante: { rx: 0.72, ry: 0.5,  rz: 0.45, perna: 0.75, gr: 0.16,  pata: 0x5d6066, cab: 2.5, pesc: [0.12, 0.06], r: 0.3 },
  rato:     { rx: 0.22, ry: 0.12, rz: 0.12, perna: 0.1,  gr: 0.028, pata: 0xf0a0b0, cab: 1.1, pesc: [0.05, 0.02], r: 0.06, escala: 1.6, cor: 0x9a9a9a },
  camelo:   { rx: 0.55, ry: 0.28, rz: 0.24, perna: 1.1,  gr: 0.06,  pata: 0x8a6a3a, cab: 1.6, pesc: [0.25, 0.3],  r: 0.1, corcova: 1.3 },
  urso:     { rx: 0.5,  ry: 0.32, rz: 0.3,  perna: 0.45, gr: 0.1,   pata: 0x2a1a0e, cab: 1.7, pesc: [0.1, 0.08],  r: 0.18 },
  esquilo:  { rx: 0.17, ry: 0.11, rz: 0.1,  perna: 0.12, gr: 0.03,  pata: 0x7a3a12, cab: 1.0, pesc: [0.04, 0.04], r: 0.05, escala: 1.7 },
  cachorro: { rx: 0.36, ry: 0.16, rz: 0.14, perna: 0.38, gr: 0.045, pata: 0x7a4a1e, cab: 1.35, pesc: [0.1, 0.16], r: 0.06, escala: 1.3 },
  gato:     { rx: 0.32, ry: 0.13, rz: 0.12, perna: 0.3,  gr: 0.035, pata: 0xffffff, cab: 1.15, pesc: [0.08, 0.12], r: 0.05, escala: 1.3 },
};
function construirQuadrupede(id, corColeira = null) {
  const q = QUADRUPEDES[id];
  const cab = new THREE.Group(), quad = new THREE.Group(), tron = new THREE.Group();
  const ex = BICHOS[id](cab, quad, tron), cor = q.cor ?? ex.mao;
  const raiz = new THREE.Group(); raiz.scale.setScalar(q.escala || 1);
  const rolo = new THREE.Group(); rolo.position.y = q.perna; raiz.add(rolo);
  const hx = q.rx * 0.6, corpo = new THREE.Group(); corpo.position.x = -hx; rolo.add(corpo);
  const cx = hx, cy = q.ry * 0.35;                               // centro do corpo no referencial do corpo
  const barriga = esf(corpo, cor, q.rx, q.ry, q.rz, cx, cy, 0);
  const L1 = q.perna * 0.52, L2 = q.perna * 0.48;
  const pernas = [[1, 1], [1, -1], [0, 1], [0, -1]].map(([frente, l]) => {   // [dianteira esq., dianteira dir., traseira esq., traseira dir.]
    const coxa = new THREE.Group(); coxa.position.set(frente ? 2 * hx : 0, 0, l * q.rz * 0.55); corpo.add(coxa);
    osso(coxa, cor, [0, 0.02, 0], [0, -L1, 0], q.gr);
    const joelho = new THREE.Group(); joelho.position.y = -L1; coxa.add(joelho);
    osso(joelho, cor, [0, 0.01, 0], [0, -L2, 0], q.gr * 0.85);
    esf(joelho, q.pata, q.gr * 1.25, q.gr * 0.6, q.gr * 1.1, q.gr * 0.35, -L2, 0);
    return { coxa, joelho };
  });
  const pb = [cx + q.rx * 0.78, cy + q.ry * 0.3, 0], pt = [pb[0] + q.pesc[0], pb[1] + q.pesc[1], 0];
  osso(corpo, cor, pb, pt, q.r);
  if (corColeira) {                                              // coleira na cor do lutador (luta no ringue)
    const col = new THREE.Mesh(new THREE.TorusGeometry(q.r * 1.15, Math.max(0.025, q.r * 0.3), 8, 20), matCor(corColeira));
    _a.set(...pb); _b.set(...pt); col.position.copy(_a).lerp(_b, 0.35);
    col.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _b.sub(_a).normalize()); corpo.add(col);
  }
  cab.position.set(...pt); cab.scale.setScalar(q.cab); corpo.add(cab);
  quad.position.set(cx - q.rx * 0.95, cy + q.ry * 0.25, 0); corpo.add(quad);
  if (q.corcova) { tron.scale.setScalar(q.corcova); tron.position.set(cx + 0.18 * q.corcova, cy + q.ry - 0.5 * q.corcova, 0); corpo.add(tron); }
  raiz.traverse(o => { if (o.isMesh) o.castShadow = true; });
  ex.cauda.userData.base = ex.cauda.rotation.z;
  if (ex.bochechas) for (const b of ex.bochechas) b.userData.escala = b.scale.clone();
  raiz.visible = false;
  raiz.userData = { q, rolo, corpo, barriga, pernas, cab, ex };
  return raiz;
}
function aplicarQuadrupede(bicho, p, relogio) {
  const u = bicho.userData, q = u.q;
  bicho.position.set(p.x, p.y, p.z);
  bicho.rotation.y = p.yaw;
  u.rolo.rotation.x = p.roll;
  u.corpo.rotation.z = p.pitch;
  u.barriga.scale.set(q.rx, q.ry * p.barriga, q.rz * p.barriga);
  u.pernas.forEach((g, i) => { g.coxa.rotation.z = p.pernas[i].coxa - p.pitch; g.joelho.rotation.z = p.pernas[i].joelho; });
  const nivel = p.cabNivel ?? 0.85;                              // sentado/de pé a cabeça continua olhando para a frente
  u.cab.rotation.set(0, p.cab.yaw, p.cab.pitch - p.pitch * nivel, 'YZX');
  const ca = u.ex.cauda;
  ca.rotation.z = ca.userData.base - p.cauda.ergue - p.pitch * 0.7 * nivel;   // e a cauda não afunda no chão
  ca.rotation.y = Math.sin(relogio * p.cauda.freq) * p.cauda.abana;
  animarExtras(u.ex, p, relogio);
}
// partes que se mexem (tromba, orelhas, beiço, bochechas, língua) — também no bípede, em tiques discretos
function animarExtras(ex, p, relogio) {
  if (ex.tromba) { ex.tromba.rotation.z = p.tromba.base; for (const e of ex.tromba.userData.elos) e.rotation.z = p.tromba.dobra; }
  if (ex.orelhas) for (const o of ex.orelhas) o.rotation.y = (-0.35 - p.orelhas) * o.userData.lado;
  if (ex.beico) { ex.beico.position.z = 0.025 * p.boca; ex.beico.rotation.x = 0.3 * p.boca; }
  if (ex.bochechas) for (const b of ex.bochechas) b.scale.copy(b.userData.escala ?? (b.userData.escala = b.scale.clone())).multiplyScalar(p.bochecha);
  if (ex.lingua) ex.lingua.rotation.z = -0.6 - 0.35 * Math.abs(Math.sin(relogio * 9)) * (p.boca || 0);
}
// tique de cada bípede parado na fila: o elefante balança a tromba, o camelo mastiga, o esquilo enche a bochecha…
function tiqueBipede(ex, relogio, semente) {
  const w = relogio + semente;
  animarExtras(ex, {
    tromba: { base: 1.9 + 0.25 * Math.sin(w * 1.3), dobra: -0.22 + 0.12 * Math.sin(w * 1.7) },
    orelhas: 0.2 * Math.max(0, Math.sin(w * 2.1)) * Math.sin(w * 14),
    boca: Math.sin(w * 6), bochecha: 1 + 0.25 * Math.max(0, Math.sin(w * 0.9)) ** 4,
  }, relogio);
}

function construirPiloto(corMacacao, corCapacete) {
  const mac = matCor(corMacacao);
  const raiz = new THREE.Group();                               // quadril
  peca(raiz, mac, 0.22, 0.18, 0.34, 0, 0, 0);
  const tronco = new THREE.Group(); raiz.add(tronco);
  peca(tronco, mac, 0.24, 0.5, 0.4, 0, 0.32, 0);
  peca(tronco, matCor('#ffffff'), 0.245, 0.06, 0.41, 0, 0.42, 0, false);   // faixa branca
  const cabeca = new THREE.Group(); cabeca.position.set(0, 0.68, 0); tronco.add(cabeca);
  const capacete = new THREE.Group();
  const casco = new THREE.Mesh(geoEsfera, matCor(corCapacete)); casco.scale.set(0.155, 0.15, 0.15); casco.castShadow = true; capacete.add(casco);
  peca(capacete, matPreto, 0.04, 0.07, 0.2, 0.13, 0.01, 0, false);        // viseira
  cabeca.add(capacete);
  const membro = (pai, x, y, z, comp, larg, mat) => {           // pivô + segmento pendurado
    const piv = new THREE.Group(); piv.position.set(x, y, z); pai.add(piv);
    peca(piv, mat, larg, comp, larg, 0, -comp / 2, 0); return piv;
  };
  const bracos = [1, -1].map(lado => {                           // [esquerdo (+Z), direito (−Z)]
    const ombro = membro(tronco, 0, 0.53, 0.25 * lado, 0.3, 0.09, mac);
    const cotovelo = membro(ombro, 0, -0.3, 0, 0.28, 0.08, mac);
    const mao = new THREE.Group(); mao.position.set(0, -0.3, 0); cotovelo.add(mao);
    const luva = peca(mao, matPreto, 0.09, 0.09, 0.07, 0, 0, 0);
    return { ombro, cotovelo, mao, luva, lado };
  });
  const pernas = [1, -1].map(lado => {
    const coxa = membro(raiz, 0, -0.05, 0.1 * lado, 0.45, 0.13, mac);
    const joelho = membro(coxa, 0, -0.45, 0, 0.42, 0.11, mac);
    peca(joelho, matPreto, 0.24, 0.07, 0.11, 0.05, -0.45, 0);
    return { coxa, joelho };
  });
  // um conjunto de peças por bicho; só o sorteado fica visível
  const bichos = {};
  for (const [nome, fazer] of Object.entries(BICHOS)) {
    const cab = new THREE.Group(), quad = new THREE.Group(), tron = new THREE.Group();
    quad.position.set(-0.11, 0.02, 0);
    cabeca.add(cab); raiz.add(quad); tronco.add(tron);
    const r = fazer(cab, quad, tron);
    bichos[nome] = { cab, quad, tron, cauda: r.cauda, mao: pelo(r.mao), ex: r };
  }
  raiz.visible = false;
  raiz.userData = { tronco, cabeca, capacete, bracos, pernas, bichos, bicho: null };
  escolherBicho(raiz, NOMES_BICHOS[0]);
  return raiz;
}
function escolherBicho(piloto, nome) {
  const u = piloto.userData;
  u.bicho = u.bichos[nome];
  for (const [n, b] of Object.entries(u.bichos)) b.cab.visible = b.quad.visible = b.tron.visible = n === nome;
  for (const b of u.bracos) b.luva.material = u.bicho.mao;     // mãos de pelo/pata no lugar das luvas
}
const _cam = new THREE.Vector3();
function aplicarPose(piloto, p, lado, carro, camPos, t = 0) {
  const u = piloto.userData;
  piloto.position.set(p.x, p.y, p.z * lado);
  piloto.rotation.y = -p.yaw * lado;
  u.tronco.rotation.z = -p.inclina;
  u.cabeca.rotation.set(0, p.cabeca, 0);
  u.bracos.forEach((b, i) => {
    const q = p.bracos[i];
    b.ombro.rotation.set(q.abre * b.lado, (q.torce || 0) * b.lado, q.frente, 'XZY');
    b.cotovelo.rotation.z = q.cotovelo;
  });
  u.pernas.forEach((g, i) => { g.coxa.rotation.z = p.pernas[i].coxa; g.joelho.rotation.z = -p.pernas[i].joelho; });
  // olha para o jogador: mira a cabeça na câmera (no referencial do tronco)
  if (p.olhar > 0 && camPos) {
    piloto.updateWorldMatrix(true, true);
    _cam.copy(camPos); u.tronco.worldToLocal(_cam); _cam.sub(u.cabeca.position);
    const yaw = Math.max(-1.3, Math.min(1.3, Math.atan2(-_cam.z, _cam.x)));
    const pitch = Math.max(-0.5, Math.min(0.6, Math.atan2(_cam.y, Math.hypot(_cam.x, _cam.z))));
    u.cabeca.rotation.set(0, p.cabeca * (1 - p.olhar) + yaw * p.olhar, pitch * p.olhar + p.cabeca * 0.6 * p.olhar, 'YZX');
  }
  const ca = u.bicho.cauda;
  if (ca.userData.abana) ca.rotation.y = Math.sin(t * 14) * 0.5 * ca.userData.abana;
  // capacete: na cabeça, na mão direita, ou solto no chão (filho do carro); com ele na cabeça a cara do bicho some
  const c = p.capacete;
  u.bicho.cab.visible = c.onde !== 'cabeca';
  u.capacete.visible = c.onde !== 'fora';                       // luta no ringue: sem capacete
  if (c.onde === 'fora') return;
  if (c.onde === 'cabeca') { u.cabeca.add(u.capacete); u.capacete.position.set(0, 0.02, 0); u.capacete.rotation.set(0, 0, 0); }
  else if (c.onde === 'mao') { u.bracos[1].mao.add(u.capacete); u.capacete.position.set(0, -0.1, 0); u.capacete.rotation.set(0, 0, 0); }
  else { carro.add(u.capacete); u.capacete.position.set(c.x, c.y, c.z * lado); u.capacete.rotation.set(0, 0, -c.rot); }
}

// ── fábrica de faixas (ribbons) ao longo da pista ──
export function criarRender(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 4000);
  let scene = null, mundo = null, pista = null, amb = null, extras = null;
  const camPos = new THREE.Vector3(), camAlvo = new THREE.Vector3();
  let camIniciada = false, tremor = 0, ultimoBicho = null;
  let arena = null;                                 // ringue da luta (carregarRingue)

  const jogador = construirCarro('#e10600', '#ffd400');
  const piloto = construirPiloto('#e10600', '#ffd400');
  jogador.add(piloto);
  // bolha do escudo: acende a cada batida, na cor do nível
  const bolha = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({
    color: 0x22c55e, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
  bolha.scale.set(3.3, 1.25, 1.55); bolha.position.set(0, 0.55, 0); bolha.renderOrder = 5;
  jogador.add(bolha);
  const pool = [];
  const brilho = texBrilho();

  function redimensionar() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  function limpar() {
    if (!scene) return;
    scene.remove(jogador);                       // carros são reaproveitados entre pistas
    if (arena) { for (const a of arena.atores) a.cont.removeFromParent(); arena = null; }   // lutadores são reaproveitados
    for (const c of pool) scene.remove(c.obj);
    scene.traverse(o => {
      if (o.geometry && o.geometry !== geoCaixa && o.geometry !== geoRoda && o.geometry !== geoEsfera && o.geometry !== geoHalo && o.geometry !== geoCone && o.geometry !== geoCil) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { if (m.map !== brilho) m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); }
    });
  }

  function carregar(p, condicao) {
    limpar();
    pista = p; amb = AMBIENTES[condicao];
    scene = new THREE.Scene();
    mundo = new THREE.Group(); scene.add(mundo);
    scene.fog = new THREE.Fog(amb.ceuHorizonte, amb.neblina[0], amb.neblina[1]);
    scene.background = new THREE.Color(amb.ceuHorizonte);
    camIniciada = false;

    const n = p.n, distMin = gradeProximidade(p);
    const yPista = i => 0.06 + 0.05 * (i / n);    // sobe de leve: no cruzamento de Suzuka uma parte fica por cima
    const thv = new Float64Array(n);              // direção média nos vértices
    for (let i = 0; i < n; i++) { const a = p.th[(i - 1 + n) % n], b = p.th[i]; let d = b - a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; thv[i] = a + d / 2; }
    const ponto = (i, d) => { const t = thv[i % n]; return [p.x[i % n] - Math.sin(t) * d, p.y[i % n] + Math.cos(t) * d]; };
    const valido = (i, d) => { const [x, y] = ponto(i, d); return distMin(x, y, Math.abs(d) + 10) >= Math.abs(d) - 0.8; };

    // faixa horizontal entre os deslocamentos d0 e d1
    function faixa(d0, d1, dy, { cor, filtro, vEscala = 8, uEscala = 1, mat }) {
      const pos = [], uv = [], cores = [];
      for (let i = 0; i < n; i++) {
        if (filtro && !filtro(i)) continue;
        const j = i + 1, a0 = ponto(i, d0), a1 = ponto(i, d1), b0 = ponto(j, d0), b1 = ponto(j, d1);
        const ya = yPista(i) + dy, yb = (j === n ? yPista(n - 1) + 0.05 / n : yPista(j)) + dy;
        const v0 = (i * DS) / vEscala, v1 = (j * DS) / vEscala;
        // triângulos em sentido anti-horário vistos de cima (normal para cima)
        const esq = d0 > d1, L0 = esq ? a0 : a1, R0 = esq ? a1 : a0, L1 = esq ? b0 : b1, R1 = esq ? b1 : b0;
        const uL = esq ? 0 : uEscala, uR = esq ? uEscala : 0;
        pos.push(L0[0], ya, -L0[1], R0[0], ya, -R0[1], L1[0], yb, -L1[1], R0[0], ya, -R0[1], R1[0], yb, -R1[1], L1[0], yb, -L1[1]);
        uv.push(uL, v0, uR, v0, uL, v1, uR, v0, uR, v1, uL, v1);
        if (cor) { const c = cor(i); for (let k = 0; k < 6; k++) cores.push(c.r, c.g, c.b); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      if (cor) geo.setAttribute('color', new THREE.Float32BufferAttribute(cores, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
      mundo.add(m); return m;
    }
    // parede vertical no deslocamento d
    function parede(d, y0, h, mat, filtro, vEscala = 4) {
      const pos = [], uv = [];
      for (let i = 0; i < n; i++) {
        if (filtro && !filtro(i)) continue;
        const a = ponto(i, d), b = ponto(i + 1, d), ya = yPista(i) + y0, u0 = i * DS / vEscala, u1 = (i + 1) * DS / vEscala;
        pos.push(a[0], ya, -a[1], b[0], ya, -b[1], a[0], ya + h, -a[1], a[0], ya + h, -a[1], b[0], ya, -b[1], b[0], ya + h, -b[1]);
        uv.push(u0, 0, u1, 0, u0, 1, u0, 1, u1, 0, u1, 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; mundo.add(m); return m;
    }

    // limites
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) { minX = Math.min(minX, p.x[i]); maxX = Math.max(maxX, p.x[i]); minY = Math.min(minY, p.y[i]); maxY = Math.max(maxY, p.y[i]); }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, raio = Math.hypot(maxX - minX, maxY - minY) / 2;

    const deserto = DESERTO.has(p.id), cidade = p.rua;
    // chão
    const tamChao = raio * 2 + 1600;
    const texChao = cidade ? texConcreto() : deserto ? texAreia() : texGrama(amb.chuva ? '#3d6b37' : '#4f8a3c');
    texChao.repeat.set(tamChao / 14, tamChao / 14);
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(tamChao, tamChao), new THREE.MeshStandardMaterial({ map: texChao, roughness: 1 }));
    chao.rotation.x = -Math.PI / 2; chao.position.set(cx, 0, -cy); chao.receiveShadow = true; mundo.add(chao);
    if (cidade || deserto) {   // faixa de grama/areia ao redor da pista
      const t = deserto ? texGrama('#5c7f3e') : texGrama('#4a7a3a'); t.repeat.set(1, 1);
      faixa(MEIA_LARGURA + ZEBRA, MEIA_LARGURA + ZEBRA + (cidade ? 0.7 : 12), -0.04, { mat: new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), vEscala: 12, filtro: i => valido(i, MEIA_LARGURA + 12) });
      faixa(-MEIA_LARGURA - ZEBRA - (cidade ? 0.7 : 12), -MEIA_LARGURA - ZEBRA, -0.04, { mat: new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), vEscala: 12, filtro: i => valido(i, -MEIA_LARGURA - 12) });
    }

    // asfalto
    const tAsf = texAsfalto();
    const matAsf = new THREE.MeshStandardMaterial({ map: tAsf, roughness: amb.chuva ? 0.38 : 0.92, metalness: 0, color: amb.chuva ? 0xd4dae0 : 0xffffff });
    faixa(MEIA_LARGURA, -MEIA_LARGURA, 0, { mat: matAsf, vEscala: 14 });

    // zebras nas curvas
    const curva = i => Math.abs(p.k[i]) > 0.007;
    const vermelho = new THREE.Color('#d81e1e'), branco = new THREE.Color('#f2f2f2');
    const matZebra = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    const corZebra = i => (Math.floor(i / 2) % 2 ? vermelho : branco);
    faixa(MEIA_LARGURA + ZEBRA, MEIA_LARGURA, 0.012, { mat: matZebra, cor: corZebra, filtro: curva });
    faixa(-MEIA_LARGURA, -MEIA_LARGURA - ZEBRA, 0.012, { mat: matZebra, cor: corZebra, filtro: curva });

    // área de escape (brita) nas curvas dos autódromos
    if (!cidade) {
      const tBrita = texAreia(); const matBrita = new THREE.MeshStandardMaterial({ map: tBrita, roughness: 1, color: 0xe0d0b0 });
      const fora = i => Math.abs(p.k[i]) > 0.01;
      faixa(MEIA_LARGURA + ZEBRA + 12, MEIA_LARGURA + ZEBRA, -0.02, { mat: matBrita, filtro: i => fora(i) && p.k[i] < 0 && valido(i, MEIA_LARGURA + 14) });
      faixa(-MEIA_LARGURA - ZEBRA, -MEIA_LARGURA - ZEBRA - 12, -0.02, { mat: matBrita, filtro: i => fora(i) && p.k[i] > 0 && valido(i, -MEIA_LARGURA - 14) });
    }

    // linha de chegada e pórtico com as 5 luzes
    const xad = new THREE.Mesh(new THREE.PlaneGeometry(1.6, MEIA_LARGURA * 2), new THREE.MeshStandardMaterial({ map: texXadrez(), roughness: 0.7 }));
    const a0 = amostra(p, 0);
    xad.rotation.x = -Math.PI / 2; xad.rotation.z = a0.th; xad.position.set(a0.x, yPista(0) + 0.02, -a0.y); mundo.add(xad);
    const portico = new THREE.Group();
    const matPortico = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.5, metalness: 0.6 });
    peca(portico, matPortico, 0.4, 7.5, 0.4, 0, 3.75, MEIA_LARGURA + 1.2);
    peca(portico, matPortico, 0.4, 7.5, 0.4, 0, 3.75, -MEIA_LARGURA - 1.2);
    peca(portico, matPortico, 0.6, 1.1, MEIA_LARGURA * 2 + 2.8, 0, 7.2, 0);
    const luzes = [];
    for (let k = 0; k < 5; k++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.32, 16), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff0000, emissiveIntensity: 0 }));
      m.position.set(-0.31, 7.2, (k - 2) * 1.0); m.rotation.y = -Math.PI / 2; portico.add(m); luzes.push(m);
    }
    portico.position.set(a0.x, yPista(0), -a0.y); portico.rotation.y = a0.th; mundo.add(portico);

    // barreiras
    if (cidade) {
      const matM = new THREE.MeshStandardMaterial({ map: texMuro('#e8e8e8', '#1f4fbf'), roughness: 0.8, side: THREE.DoubleSide });
      const matC = new THREE.MeshStandardMaterial({ map: texCerca(), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, roughness: 1 });
      for (const lado of [1, -1]) {
        parede(lado * MURO_RUA, 0, 1.15, matM, i => valido(i, lado * MURO_RUA), 8);
        parede(lado * MURO_RUA, 1.15, 3.2, matC, i => valido(i, lado * MURO_RUA), 3);
      }
    } else {
      const matB = new THREE.MeshStandardMaterial({ map: texMuro('#dcdcdc', '#c42020'), roughness: 0.85, side: THREE.DoubleSide });
      const matC = new THREE.MeshStandardMaterial({ map: texCerca(), transparent: true, alphaTest: 0.1, side: THREE.DoubleSide, roughness: 1 });
      for (const lado of [1, -1]) {
        parede(lado * MURO_FORA, 0, 1.0, matB, i => valido(i, lado * MURO_FORA), 6);
        parede(lado * MURO_FORA, 1.0, 2.6, matC, i => valido(i, lado * MURO_FORA), 3);
      }
    }

    // arquibancadas: reta principal + curvas mais fechadas (lado de fora)
    const matEst = new THREE.MeshStandardMaterial({ color: 0x8a919c, roughness: 0.8 });
    const matTorcida = new THREE.MeshStandardMaterial({ map: texTorcida(), roughness: 1, side: THREE.DoubleSide });
    const matTeto = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: 0.6, side: THREE.DoubleSide });
    const recuo = cidade ? MURO_RUA + 3 : MURO_FORA + 4;
    function arquibancada(i, lado, comp) {
      const t = thv[i], dist = lado * recuo;
      for (const f of [-comp / 2, 0, comp / 2]) {   // o terreno todo precisa estar livre
        const ii = (i + Math.round(f / DS) + n) % n;
        if (!valido(ii, lado * (recuo + 14))) return false;
      }
      const g = new THREE.Group();
      for (let k = 0; k < 6; k++) peca(g, matEst, comp, 1.0 + k * 1.1, 2, 0, (1.0 + k * 1.1) / 2, 1 + k * 2, true);
      const torc = new THREE.Mesh(new THREE.PlaneGeometry(comp, 11.6), matTorcida);   // torcida sobre os degraus
      torc.rotation.x = Math.atan2(10, 5.5); torc.position.set(0, 4.1, 6); g.add(torc);
      const teto = new THREE.Mesh(new THREE.PlaneGeometry(comp + 2, 12), matTeto);
      teto.rotation.x = -Math.PI / 2 + 0.12; teto.position.set(0, 11.5, 6.5); teto.castShadow = true; g.add(teto);
      for (const x of [-comp / 2, comp / 2]) peca(g, matPortico, 0.3, 11.5, 0.3, x, 5.75, 12);
      const [px, py] = ponto(i, dist);
      g.position.set(px, 0, -py); g.rotation.y = lado < 0 ? t : t + Math.PI;
      mundo.add(g); return true;
    }
    for (const s of [-90, -20, 50]) arquibancada(Math.round(((s + p.L) % p.L) / DS) % n, -1, 60);
    const fechadas = [];
    for (let i = 0; i < n; i += 5) if (Math.abs(p.k[i]) > 0.02) fechadas.push(i);
    fechadas.sort((a, b) => Math.abs(p.k[b]) - Math.abs(p.k[a]));
    const usadas = [];
    for (const i of fechadas) {
      if (usadas.length >= 7) break;
      if (usadas.some(u => Math.min(Math.abs(u - i), n - Math.abs(u - i)) < 150)) continue;
      if (arquibancada(i, p.k[i] > 0 ? -1 : 1, 40)) usadas.push(i);
    }

    // vegetação / prédios
    const rnd = (a, b) => a + Math.random() * (b - a);
    const posicoes = [];
    const alvo = cidade ? 260 : deserto ? 260 : 900, minDist = cidade ? MURO_RUA + 8 : deserto ? 34 : 36;
    for (let t = 0; posicoes.length < alvo && t < alvo * 8; t++) {
      const i = Math.floor(Math.random() * n), lado = Math.random() < 0.5 ? -1 : 1;
      const off = minDist + Math.pow(Math.random(), 1.6) * (cidade ? 160 : 260);
      const [x, y] = ponto(i, lado * off);
      if (distMin(x, y, minDist + 30) < minDist) continue;
      posicoes.push({ x, y, t: thv[i] });
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), e = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    if (cidade) {
      const alto = ARRANHA_CEU.has(p.id);
      const tp = texPredio(amb.noite);
      const matPredio = new THREE.MeshStandardMaterial({ map: tp.cor, emissiveMap: tp.brilho, emissive: amb.noite ? 0xffffff : 0x000000, emissiveIntensity: amb.noite ? 1 : 0, roughness: 0.75 });
      const predios = new THREE.InstancedMesh(geoCaixa, matPredio, posicoes.length);
      posicoes.forEach((o, k) => {
        const h = alto ? rnd(18, 110) : rnd(12, 38), w = rnd(14, 30), d = rnd(14, 28);
        q.setFromAxisAngle(up, o.t); v.set(o.x, h / 2, -o.y); e.set(w, h, d);
        m4.compose(v, q, e); predios.setMatrixAt(k, m4);
        predios.setColorAt(k, new THREE.Color().setHSL(rnd(0.05, 0.62), rnd(0.05, 0.25), rnd(0.6, 0.95)));
      });
      predios.castShadow = true; predios.receiveShadow = true; mundo.add(predios);
    } else {
      const copa = deserto ? new THREE.ConeGeometry(2.6, 2.2, 7) : new THREE.ConeGeometry(2.4, 7, 7);
      const tronco = new THREE.CylinderGeometry(0.25, 0.35, deserto ? 7 : 2.6, 6);
      const matCopa = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
      const matTronco = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 });
      const ic = new THREE.InstancedMesh(copa, matCopa, posicoes.length), it = new THREE.InstancedMesh(tronco, matTronco, posicoes.length);
      posicoes.forEach((o, k) => {
        const s = rnd(0.7, 1.5);
        q.identity(); e.set(s, s, s);
        v.set(o.x, (deserto ? 7.6 : 5.6) * s, -o.y); m4.compose(v, q, e); ic.setMatrixAt(k, m4);
        v.set(o.x, (deserto ? 3.5 : 1.3) * s, -o.y); m4.compose(v, q, e); it.setMatrixAt(k, m4);
        ic.setColorAt(k, new THREE.Color().setHSL(rnd(0.22, 0.33), rnd(0.35, 0.6), amb.chuva ? rnd(0.16, 0.24) : rnd(0.2, 0.32)));
      });
      ic.castShadow = it.castShadow = true; mundo.add(ic, it);
    }

    // postes de iluminação (corridas noturnas)
    if (amb.noite) {
      const lista = [];
      for (let i = 0; i < n; i += 22) { const lado = (i / 22) % 2 ? 1 : -1, d = lado * (cidade ? MURO_RUA + 1.5 : 16); if (valido(i, d)) lista.push([i, d]); }
      const poste = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.2, 14, 6), matPortico, lista.length);
      const cabeca = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.4, 0.9), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 3 }), lista.length);
      lista.forEach(([i, d], k) => {
        const [x, y] = ponto(i, d); q.setFromAxisAngle(up, thv[i]); e.set(1, 1, 1);
        v.set(x, 7, -y); m4.compose(v, q, e); poste.setMatrixAt(k, m4);
        const [x2, y2] = ponto(i, d * 0.86); v.set(x2, 14, -y2); m4.compose(v, q, e); cabeca.setMatrixAt(k, m4);
      });
      mundo.add(poste, cabeca);
    }

    // céu
    const ceu = new THREE.Mesh(new THREE.SphereGeometry(3500, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { topo: { value: new THREE.Color(amb.ceuTopo) }, hor: { value: new THREE.Color(amb.ceuHorizonte) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 topo; uniform vec3 hor; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6, 0.0, 1.0); gl_FragColor = vec4(mix(hor, topo, pow(h, 0.7)), 1.0); }',
    }));
    ceu.renderOrder = -10;
    const morros = new THREE.Mesh(new THREE.CylinderGeometry(1900, 1900, 260, 64, 1, true), new THREE.MeshBasicMaterial({
      map: texMorros(amb.noite ? '#05070e' : amb.chuva ? '#6d7781' : deserto ? '#c9a77a' : '#6f8fa8'), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false,
    }));
    morros.material.map.repeat.set(3, 1); morros.position.y = 100; morros.renderOrder = -9;
    const fundo = new THREE.Group(); fundo.add(ceu, morros); scene.add(fundo);
    if (amb.noite) {
      const est = [];
      for (let k = 0; k < 900; k++) { const a = Math.random() * Math.PI * 2, b = Math.random() * 1.2 + 0.15; est.push(Math.cos(a) * Math.cos(b) * 3000, Math.sin(b) * 3000, Math.sin(a) * Math.cos(b) * 3000); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(est, 3));
      fundo.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false })));
    }
    if (!amb.chuva) {
      const sol = new THREE.Sprite(new THREE.SpriteMaterial({ map: brilho, color: amb.noite ? 0xdfe6ff : 0xfff3c0, fog: false, depthWrite: false }));
      sol.scale.setScalar(amb.noite ? 160 : 420); sol.position.set(-1600, 1300, -1800); fundo.add(sol);
    }

    // luzes
    scene.add(new THREE.HemisphereLight(...amb.hemi));
    const sol = new THREE.DirectionalLight(...amb.sol);
    sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048);
    Object.assign(sol.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 400 });
    sol.shadow.bias = -0.0005; sol.shadow.normalBias = 0.04;
    scene.add(sol, sol.target);

    // chuva
    let chuva = null;
    if (amb.chuva) {
      const N = 2600, pos = new Float32Array(N * 6);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      chuva = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc8d4e0, transparent: true, opacity: 0.45 }));
      chuva.frustumCulled = false;
      chuva.userData.gotas = Array.from({ length: N }, () => ({ x: rnd(-60, 60), y: rnd(0, 40), z: rnd(-60, 60) }));
      scene.add(chuva);
    }

    // carros
    scene.add(jogador);
    for (const c of pool) scene.add(c.obj);
    const spray = [];
    const matSpray = new THREE.SpriteMaterial({ map: brilho, color: 0xdfe6ee, transparent: true, opacity: 0.18, depthWrite: false });
    const poças = [];
    const matPoca = new THREE.MeshStandardMaterial({ color: 0x8394a6, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false });
    const geoPoca = new THREE.CircleGeometry(1, 20);

    extras = { sol, luzes, chuva, spray, matSpray, poças, matPoca, geoPoca, yPista, fundo };
    redimensionar();
  }

  function carroDoPool(k) {
    while (pool.length <= k) {
      const obj = construirCarro('#ffffff', '#ffffff'); obj.visible = false;
      pool.push({ obj, cor: null });
      if (scene) scene.add(obj);
    }
    return pool[k];
  }
  function pintar(c, cor) {
    if (c.cor === cor) return;
    c.cor = cor;
    const m = matCor(cor);
    c.obj.traverse(o => { if (o.isMesh && o.material !== matPneu && o.material !== matFibra && o !== c.obj.userData.luz && o.geometry === geoCaixa) o.material = m; });
  }

  // posiciona um objeto em (s, d) da pista
  const tmp = { x: 0, y: 0, z: 0, th: 0 };
  function local(s, d) {
    const a = amostra(pista, s);
    tmp.x = a.x - Math.sin(a.th) * d; tmp.z = -(a.y + Math.cos(a.th) * d); tmp.th = a.th;
    tmp.y = extras.yPista(a.i); return tmp;
  }
  function posicionarCarro(obj, s, d, yaw, vel, volante, dt) {
    const l = local(s, d);
    obj.position.set(l.x, l.y, l.z);
    obj.rotation.y = l.th + yaw;
    for (const r of obj.userData.rodas) {
      r.roda.rotation.z -= vel * dt / r.r;
      if (r.frente) r.piv.rotation.y = volante * 0.25;
    }
  }

  function desenhar(j, dt, opcoes = {}) {
    if (!scene) return;
    const t = performance.now() / 1000;
    // o carro aponta para onde vai (psi); escorregando, a traseira abre um pouco mais
    const slip = Math.max(-1.3, Math.min(1.3, (j.psi || 0) + Math.sign(j.psi || 0) * Math.min(0.3, (j.derrapagem || 0) * 0.2)));
    const volante = opcoes.volante || 0;
    posicionarCarro(jogador, j.s, j.d, slip, j.vel, volante, dt);
    const penal = !!j.emPenalidade;
    jogador.visible = penal || (opcoes.camera !== 'cockpit' && !(j.invul > 0 && Math.floor(j.invul * 14) % 2));
    const luzJ = jogador.userData.luz.material;
    luzJ.emissive.setHex(penal ? 0xff8a00 : 0xff1010);            // penalidade: pisca laranja (alerta)
    luzJ.emissiveIntensity = penal ? (Math.floor(t * 3) % 2 ? 4 : 0.2)
      : amb.chuva || amb.noite ? (Math.floor(t * 4) % 2 ? 3 : 0.4) : (opcoes.freando ? 2.5 : 0.3);

    // escudo
    const nivel = j.escudo ?? 100;
    bolha.material.color.setHex(nivel > 60 ? 0x22c55e : nivel > 30 ? 0xfacc15 : 0xef4444);
    bolha.material.opacity = penal ? 0 : Math.max(0, j.tEscudo || 0) * 0.5;
    bolha.visible = bolha.material.opacity > 0.01;

    // piloto fora do carro durante os 5 s parado
    const tp = penal ? tempoParado(j) : 0;
    const fora = penal && j.vel < 0.5 && tp > 0.03 && tp < PENALIDADE_S - 0.03;
    if (fora && !piloto.visible) {                                // nova saída do carro: o corredor escolhido, ou sorteia outro bicho
      const fixo = new URLSearchParams(location.search).get('bicho') || opcoes.corredor;   // &bicho=gato (depuração)
      const opcoesB = NOMES_BICHOS.filter(n => n !== ultimoBicho);
      ultimoBicho = BICHOS[fixo] ? fixo : opcoesB[Math.floor(Math.random() * opcoesB.length)];
      escolherBicho(piloto, ultimoBicho);
    }
    piloto.visible = fora;
    jogador.userData.capacete.visible = !fora;
    if (fora) aplicarPose(piloto, posePiloto(tp), j.d > 0 ? -1 : 1, jogador, camPos, t);
    else if (piloto.userData.capacete.parent !== piloto.userData.cabeca) aplicarPose(piloto, posePiloto(0), 1, jogador);

    // tráfego
    const visiveis = j.cars.filter(c => c.s - j.s > -80 && c.s - j.s < 900);
    visiveis.forEach((c, k) => {
      const pc = carroDoPool(k);
      pintar(pc, c.cor);
      pc.obj.visible = true;
      posicionarCarro(pc.obj, c.s, c.d, (c.td - c.d) * 0.04, c.vAtual, 0, dt);
      pc.obj.userData.luz.material.emissiveIntensity = amb.chuva || amb.noite ? (Math.floor(t * 4 + c.id) % 2 ? 3 : 0.4) : 0.3;
    });
    for (let k = visiveis.length; k < pool.length; k++) pool[k].obj.visible = false;

    // spray da chuva atrás dos carros
    if (amb.chuva) {
      const quem = [{ s: j.s, d: j.d, v: j.vel }, ...visiveis.filter(c => c.s - j.s < 250).map(c => ({ s: c.s, d: c.d, v: c.vAtual }))];
      quem.forEach((c, k) => {
        if (!extras.spray[k]) { const sp = new THREE.Sprite(extras.matSpray); extras.spray.push(sp); scene.add(sp); }
        const sp = extras.spray[k], l = local(c.s - 4.2, c.d), f = Math.min(1, c.v / 60);
        sp.visible = f > 0.15; sp.position.set(l.x, l.y + 0.9, l.z); sp.scale.set(5 * f + 1, 2.2 * f + 0.5, 1);
      });
      for (let k = quem.length; k < extras.spray.length; k++) extras.spray[k].visible = false;
    }
    // poças
    j.pocas.forEach((po, k) => {
      if (!extras.poças[k]) { const m = new THREE.Mesh(extras.geoPoca, extras.matPoca); m.rotation.x = -Math.PI / 2; extras.poças.push(m); scene.add(m); }
      const m = extras.poças[k], l = local(po.s, po.d);
      m.visible = true; m.position.set(l.x, l.y + 0.015, l.z); m.scale.set(po.r * 1.3, po.r * 0.8, 1); m.rotation.z = l.th;
    });
    for (let k = j.pocas.length; k < extras.poças.length; k++) extras.poças[k].visible = false;

    // luzes de largada
    const acesas = j.estado === 'largada' ? 5 - Math.max(0, Math.ceil((j.tEstado - 1.2) / 0.6)) : 0;
    extras.luzes.forEach((m, k) => { m.material.emissiveIntensity = k < acesas ? 4 : 0; });

    // câmera
    const cockpit = opcoes.camera === 'cockpit' && !penal;    // na penalidade a câmera sai para mostrar o piloto
    const atras = cockpit ? -0.2 : penal ? 11 : 9.5, alt = cockpit ? 1.05 : penal ? 4.4 : 3.1;
    const lc = local(j.s - atras, j.d * (cockpit ? 1 : 0.82));
    const desejada = new THREE.Vector3(lc.x, lc.y + alt, lc.z);
    const la = local(j.s + (cockpit ? 30 : 14), j.d * 0.6);
    const alvo = new THREE.Vector3(la.x, la.y + (cockpit ? 0.8 : 1.1), la.z);
    if (!camIniciada || cockpit) { camPos.copy(desejada); camAlvo.copy(alvo); camIniciada = true; }
    else { const k = 1 - Math.exp(-dt * 10); camPos.lerp(desejada, k); camAlvo.lerp(alvo, 1 - Math.exp(-dt * 14)); }
    if (j.flash > 0.25) tremor = 0.35;
    tremor = Math.max(0, tremor - dt);
    camera.position.copy(camPos);
    if (tremor > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * tremor, (Math.random() - 0.5) * tremor, (Math.random() - 0.5) * tremor));
    camera.lookAt(camAlvo);
    const fov = (cockpit ? 70 : 60) + 14 * (j.vel / VMAX);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }

    // sol/sombra acompanham o jogador; céu acompanha a câmera
    const s = extras.sol;
    s.position.set(jogador.position.x - 60, 120, jogador.position.z - 40);
    s.target.position.copy(jogador.position);
    extras.fundo.position.copy(camera.position);

    atualizarChuva(dt, j.vel);

    renderer.render(scene, camera);
  }

  function atualizarChuva(dt, vel = 0) {
    if (!extras.chuva) return;
    const arr = extras.chuva.geometry.attributes.position.array, g = extras.chuva.userData.gotas;
    const cpos = camera.position;
    for (let k = 0; k < g.length; k++) {
      const d = g[k];
      d.y -= (26 + vel * 0.1) * dt;
      if (d.y < -2) { d.y = 38; d.x = (Math.random() - 0.5) * 120; d.z = (Math.random() - 0.5) * 120; }
      const x = cpos.x + d.x, y = cpos.y + d.y - 10, z = cpos.z + d.z;
      arr.set([x, y, z, x + 0.05, y + 0.9, z], k * 6);
    }
    extras.chuva.geometry.attributes.position.needsUpdate = true;
  }

  // ── luta no ringue: o ringue é montado na reta principal do circuito do país escolhido ──
  // Referencial do ringue: x ao longo da reta (−R … R, onde os lutadores andam), y para cima a partir
  // da lona, z para a câmera (que fica do lado oposto às arquibancadas da reta).
  const PISO = 0.6, COR_LUTA = ['#1e6bff', '#e10600'];
  let lutadores = null;                                          // os dois bonecos, reaproveitados entre lutas
  const _lw = new THREE.Vector3(), _ld = new THREE.Vector3(), _lq = new THREE.Quaternion();
  function texTexto(w, h, fundo, linhas) {
    return canvasTex(w, h, (g) => {
      g.fillStyle = fundo; g.fillRect(0, 0, w, h);
      for (let [txt, tam, cor, y] of linhas) {
        const fonte = t => `900 ${t}px system-ui, "Segoe UI", Arial, sans-serif`;
        g.font = fonte(tam); g.textAlign = 'center'; g.textBaseline = 'middle';
        while (tam > 10 && g.measureText(txt).width > w * 0.94) g.font = fonte(tam -= 2);   // nome comprido: diminui a letra
        g.fillStyle = cor; g.fillText(txt, w / 2, y * h);
      }
    }, false);
  }
  function criarLutadores() {
    return COR_LUTA.map((cor, i) => {
      const cont = new THREE.Group();
      const boneco = construirPiloto(cor, cor); boneco.visible = true;
      boneco.traverse(o => { if (o.isMesh) o.castShadow = true; });
      cont.add(boneco);
      return { i, cont, boneco, bichos: new Map(), bicho: null, id: null, eraBicho: false };
    });
  }
  function carregarRingue(p, condicao, info = {}) {
    carregar(p, condicao);
    jogador.visible = false;
    for (const c of pool) c.obj.visible = false;
    if (!lutadores) lutadores = criarLutadores();
    const s0 = ((-20 % p.L) + p.L) % p.L, l0 = local(s0, 0);
    const ring = new THREE.Group();
    ring.position.set(l0.x, l0.y, l0.z); ring.rotation.y = l0.th + Math.PI;
    scene.add(ring);
    const M = 4.3, mat = (cor, extra = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.7, ...extra });
    // plataforma: lona clara com o nome do GP, saia azul-escura com letreiro
    const lona = texTexto(512, 512, '#e9edf3', [['GP ' + (info.gp || '').toUpperCase(), 54, 'rgba(20,40,90,.28)', 0.5], [(info.pais || '').toUpperCase(), 120, 'rgba(20,40,90,.12)', 0.28]]);
    const saia = texTexto(1024, 64, '#14204a', [['LUTA NO RINGUE  ·  GP ' + (info.gp || '').toUpperCase() + '  ·  ' + (info.nome || ''), 30, '#ffd400', 0.52]]);
    const mSaia = mat(0xffffff, { map: saia }), mLona = mat(0xffffff, { map: lona, roughness: 0.95 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(M * 2, PISO, M * 2), [mSaia, mSaia, mLona, mat(0x10182f), mSaia, mSaia]);
    base.position.y = PISO / 2; base.castShadow = true; base.receiveShadow = true; ring.add(base);
    // postes e cordas (sem as cordas do lado da câmera, para não tampar a luta)
    const corPoste = x => (x < 0 ? 0x1e6bff : 0xe10600);
    for (const x of [-M + 0.15, M - 0.15]) for (const z of [-M + 0.15, M - 0.15]) {
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.7, 10), mat(corPoste(x), { metalness: 0.4, roughness: 0.4 }));
      poste.position.set(x, PISO + 0.85, z); poste.castShadow = true; ring.add(poste);
      const almofada = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.05, 0.22), mat(corPoste(x)));
      almofada.position.set(x, PISO + 0.85, z); ring.add(almofada);
    }
    const corda = (a, b, cor) => { _a.set(...a); _b.set(...b); osso(ring, cor, a, b, 0.028).material = mat(cor, { roughness: 0.4 }); };
    for (const h of [0.45, 0.85, 1.25]) {
      const y = PISO + h, e = M - 0.15;
      corda([-e, y, -e], [e, y, -e], 0xf2f2f2);                  // fundo
      corda([-e, y, -e], [-e, y, e], 0x1e6bff);                  // canto azul
      corda([e, y, -e], [e, y, e], 0xe10600);                    // canto vermelho
    }
    // placa do GP atrás do ringue
    const placa = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.6), new THREE.MeshBasicMaterial({ map: texTexto(1024, 180, '#0b1020', [['GP ' + (info.gp || '').toUpperCase(), 92, '#ffffff', 0.42], [(info.nome || '') + (info.cidade ? ' · ' + info.cidade : ''), 38, '#ffd400', 0.82]]), side: THREE.DoubleSide }));
    placa.position.set(0, PISO + 2.75, -M - 1.2); ring.add(placa);
    for (const x of [-4.2, 4.2]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, PISO + 3.5, 8), mat(0x2a2f38, { metalness: 0.6 })); h.position.set(x, (PISO + 3.5) / 2, -M - 1.25); ring.add(h); }
    // refletores sobre o ringue (mais fortes à noite)
    const noite = condicao === 'noite', chuva = condicao === 'chuva';
    for (const x of [-2.5, 2.5]) {
      const sp = new THREE.SpotLight(0xfff2dd, noite ? 140 : chuva ? 60 : 25, 22, 0.75, 0.6, 1.2);
      sp.position.set(x, PISO + 9, 3); sp.target.position.set(x * 0.3, PISO, 0); ring.add(sp, sp.target);
    }
    // anéis coloridos sob os lutadores
    const aneis = COR_LUTA.map(cor => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.55, 32), new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.85, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; ring.add(m); return m;
    });
    // efeitos: nozes, perna arrancada, buracos, ciclone
    const matNoz = mat(0x7a4a1e, { roughness: 0.5 });
    const nozes = Array.from({ length: 6 }, () => { const n = new THREE.Mesh(geoEsfera, matNoz); n.scale.set(0.08, 0.1, 0.08); n.visible = false; n.castShadow = true; ring.add(n); return n; });
    const pernas = COR_LUTA.map(cor => {
      const g = new THREE.Group(); peca(g, matCor(cor), 0.14, 0.62, 0.14, 0, 0, 0); peca(g, matPreto, 0.26, 0.08, 0.13, 0.05, -0.33, 0);
      g.visible = false; ring.add(g); return g;
    });
    const matBuraco = new THREE.MeshBasicMaterial({ color: 0x120c08, transparent: true, opacity: 0.92, depthWrite: false });
    const buracos = Array.from({ length: 3 }, () => { const b = new THREE.Mesh(new THREE.CircleGeometry(0.45, 24), matBuraco); b.rotation.x = -Math.PI / 2; b.visible = false; ring.add(b); return b; });
    const texCiclone = canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let k = -8; k < 16; k++) { g.strokeStyle = `rgba(${200 + (k % 3) * 15},${190 + (k % 3) * 15},170,${0.25 + 0.2 * ((k + 8) % 2)})`; g.lineWidth = 14; g.beginPath(); g.moveTo(k * 24, h); g.lineTo(k * 24 + 120, 0); g.stroke(); }
    });
    const ciclone = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.25, 3.2, 28, 1, true), new THREE.MeshBasicMaterial({ map: texCiclone, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ciclone.visible = false; ring.add(ciclone);
    // partículas (mesmo sistema da apresentação)
    const texturas = { puf: texRedonda('#ffffff'), agua: texRedonda('#4fb3ff'), terra: texRedonda('#6b4a2a'), fogo: texRedonda('#ff9a2a'), poeira: texRedonda('#cbbfa8'), faisca: texRedonda('#fff4b0') };
    const particulas = [];
    for (let k = 0; k < 220; k++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); sp.visible = false; scene.add(sp); particulas.push({ sp, vida: 0, v: new THREE.Vector3() }); }
    ring.updateMatrixWorld(true);
    const P = { particulas, texturas, chao: ring.position.y + PISO };
    for (const a of lutadores) { ring.add(a.cont); a.eraBicho = false; }
    // placa do round (a apresentadora leva nas costas)
    const placaRound = new THREE.Group();
    const matPlaca = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const quadro = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.72), matPlaca); quadro.position.y = 0.95; placaRound.add(quadro);
    const moldura = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.82, 0.03), mat(0xff5fa2)); moldura.position.set(0, 0.95, -0.02); placaRound.add(moldura);
    const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), mat(0x8a5a2b)); haste.position.y = 0.3; placaRound.add(haste);
    placaRound.visible = false; ring.add(placaRound);
    arena = { ring, P, atores: lutadores, aneis, nozes, pernas, buracos, ciclone, camIni: false, camPos: new THREE.Vector3(), camAlvo: new THREE.Vector3(),
      atirados: new Map(), apres: { obj: null, id: null, placa: placaRound, matPlaca, texto: null } };
  }

  // objetos atirados na sequência ↓ → + soco (um modelinho para cada bicho)
  function objetoAtirado(tipo) {
    const g = new THREE.Group(), m = (cor, extra = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.5, ...extra });
    const bola = (cor, r, extra) => { const b = new THREE.Mesh(geoEsfera, m(cor, extra)); b.scale.setScalar(r); g.add(b); return b; };
    if (tipo === 'agua') bola(0x4fb3ff, 0.2, { transparent: true, opacity: 0.75, roughness: 0.1 });
    else if (tipo === 'noz') { const n = bola(0x7a4a1e, 0.1); n.scale.set(0.1, 0.13, 0.1); }
    else if (tipo === 'cuspe') bola(0xdfe8d0, 0.13, { transparent: true, opacity: 0.85, roughness: 0.1 });
    else if (tipo === 'novelo') { bola(0xd9304a, 0.15); const fio = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 6, 20), m(0xff7f95)); fio.rotation.x = 1; g.add(fio); }
    else if (tipo === 'osso') {
      const c = new THREE.Mesh(geoCil, m(0xf4efe0)); c.scale.set(0.36, 0.04, 0.04); g.add(c);
      for (const x of [-0.18, 0.18]) for (const y of [-0.04, 0.04]) { const b = new THREE.Mesh(geoEsfera, m(0xf4efe0)); b.scale.setScalar(0.055); b.position.set(x, y, 0); g.add(b); }
    } else if (tipo === 'ferradura') { const f = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 20, Math.PI * 1.4), m(0x9aa3ad, { metalness: 0.8, roughness: 0.3 })); f.rotation.z = -0.7 * Math.PI; g.add(f); }
    else if (tipo === 'mel') { const pote = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.2, 14), m(0xb5652b)); g.add(pote); const d = new THREE.Mesh(new THREE.CircleGeometry(0.1, 14), m(0xffb000, { emissive: 0x804000, emissiveIntensity: 0.4 })); d.rotation.x = -Math.PI / 2; d.position.y = 0.101; g.add(d); }
    else { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 14, 1, false, -Math.PI / 4, Math.PI / 2), m(0xffc93c)); q.rotation.x = Math.PI / 2; g.add(q); }   // queijo
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return g;
  }
  // a versão feminina do bicho: coleira rosa, laço na cabeça e saia de tule
  const ESCALA_APRES = { elefante: 0.6, cavalo: 0.8, camelo: 0.7, urso: 0.85 };
  function construirApresentadora(id) {
    const b = construirQuadrupede(id, '#ff5fa2'), u = b.userData, q = u.q, rosa = 0xff5fa2;
    const laco = new THREE.Group(); laco.position.set(id === 'camelo' ? 0.16 : 0.0, id === 'camelo' ? 0.31 : 0.19, 0); u.cab.add(laco);
    for (const l of [1, -1]) cone(laco, rosa, 0.045, 0.1, 0, 0, 0.055 * l, (Math.PI / 2) * l);
    esf(laco, 0xff2f7f, 0.03, 0.03, 0.03, 0, 0, 0);
    const r = Math.max(q.ry, q.rz);
    const saia = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.35, q.ry * 0.7, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xff9cc8, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    saia.rotation.z = Math.PI / 2; saia.position.set(q.rx * 0.6 - q.rx * 0.35, q.ry * 0.35, 0); u.corpo.add(saia);
    b.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return b;
  }
  function desenharApresentadora(l, A, rel) {
    const ap = A.apres, ativa = l.fase === 'intro' && !!l.apresentadora;
    if (!ativa) { if (ap.obj) ap.obj.visible = false; ap.placa.visible = false; return; }
    if (ap.id !== l.apresentadora) {
      if (ap.obj) A.ring.remove(ap.obj);
      ap.obj = construirApresentadora(l.apresentadora); ap.id = l.apresentadora; A.ring.add(ap.obj);
    }
    const texto = l.morteSubita ? 'MORTE SÚBITA' : 'ROUND ' + l.round;
    if (ap.texto !== texto) {
      ap.texto = texto; ap.matPlaca.map?.dispose();
      ap.matPlaca.map = texTexto(512, 284, '#fff6fb', [[texto, l.morteSubita ? 84 : 120, '#d81b60', 0.5]]); ap.matPlaca.needsUpdate = true;
    }
    const q = ap.obj.userData.q, esc = (q.escala || 1) * (ESCALA_APRES[ap.id] || 1);
    const p = poseApresentadora(l.tFase, rel, q.perna * esc);
    p.y += PISO;
    aplicarQuadrupede(ap.obj, p, rel);
    ap.obj.scale.setScalar(esc); ap.obj.visible = true;
    ap.placa.visible = true;
    ap.placa.position.set(p.x, PISO + p.y - PISO + (q.perna + q.ry * 1.3) * esc, p.z);
  }

  function desenharLuta(l, dt) {
    if (!arena || !scene) return;
    const A = arena, ring = A.ring, rel = l.relogio;
    ring.getWorldQuaternion(_lq);
    for (const a of A.atores) {
      const f = l.lut[a.i], o = l.lut[1 - a.i], cor = COR_LUTA[a.i];
      if (a.id !== f.id) {                                        // bicho trocado: cabeça do boneco e quadrúpede
        escolherBicho(a.boneco, f.id);
        if (a.bicho) a.cont.remove(a.bicho);
        if (!a.bichos.has(f.id)) a.bichos.set(f.id, construirQuadrupede(f.id, cor));
        a.bicho = a.bichos.get(f.id); a.cont.add(a.bicho); a.id = f.id;
      }
      a.cont.position.set(f.x, PISO + f.y, 0);
      a.cont.rotation.y = f.dir > 0 ? 0 : Math.PI;
      if (f.bicho !== a.eraBicho) {                               // puf! troca de forma
        a.cont.localToWorld(_lw.set(0, 0.2, 0)); emitir(A.P, 'puf', _lw, 26);
        a.eraBicho = f.bicho;
      }
      if (f.bicho) {
        const p = poseBichoLuta(f, o, rel), b = a.bicho, q = b.userData.q;
        a.boneco.visible = false; b.visible = !p.oculto;
        if (p.noRingue) { p.x = (p.noRingue.x - f.x) * f.dir; p.z = p.noRingue.z * f.dir; p.yaw = p.noRingue.yaw; }
        aplicarQuadrupede(b, p, rel);
        b.scale.setScalar((q.escala || 1) * p.escala);
        b.userData.cab.scale.setScalar(q.cab * p.cabEscala);
        if (f.id === 'elefante' && l.efeitos.some(e => e.tipo === 'jato' && e.dono === a.i) && dt > 0) {   // jato d'água da tromba
          b.userData.ex.tromba.userData.ponta.getWorldPosition(_lw);
          _ld.set(f.dir, 0.05, 0).applyQuaternion(_lq);
          emitir(A.P, 'agua', _lw, 7, _ld);
        }
      } else {
        const p = poseLutador(f, rel), bo = a.boneco, u = bo.userData;
        a.bicho.visible = false; bo.visible = true;
        aplicarPose(bo, p, 1, a.cont, null, rel);
        bo.position.x += p.tremor;
        bo.rotation.z = p.deitado; bo.rotation.y += p.giro;
        bo.scale.set(1, p.escalaY, 1);
        u.pernas[1].coxa.visible = !p.semPerna;
        tiqueBipede(u.bicho.ex, rel, a.i * 1.7);
      }
      const an = A.aneis[a.i];
      an.visible = !f.oculto;
      an.position.set(f.x, PISO + 0.012, 0); an.scale.setScalar(1 / (1 + f.y * 0.4));
    }
    // efeitos que duram
    let kn = 0, kb = 0, temCiclone = false;
    for (const p of A.pernas) p.visible = false;
    for (const e of l.efeitos) {
      if (e.tipo === 'noz' && kn < A.nozes.length) { const n = A.nozes[kn++]; n.visible = true; n.position.set(e.x, PISO + e.y, 0); n.rotation.z = -e.t * 20 * Math.sign(e.vx); }
      else if (e.tipo === 'perna') { const g = A.pernas[e.dono]; g.visible = true; g.position.set(e.x, PISO + e.y + 0.08, 0.35); g.rotation.z = e.rot; }
      else if (e.tipo === 'buraco' && kb < A.buracos.length) {
        const b = A.buracos[kb++], k = Math.min(1, e.t / 0.25) * Math.min(1, (e.dur - e.t) / 0.4);
        b.visible = true; b.position.set(e.x, PISO + 0.01 + kb * 0.002, 0); b.scale.setScalar(Math.max(0.01, k));
      } else if (e.tipo === 'ciclone') {
        temCiclone = true;
        const c = A.ciclone, k = Math.min(1, e.t / 0.3) * Math.min(1, (e.dur - e.t) / 0.3);
        c.visible = true; c.position.set(e.x, PISO + 1.6 * k, 0); c.scale.set(k, k, k); c.rotation.y += dt * 14;
        c.material.opacity = 0.85 * k;
      }
    }
    for (let k = kn; k < A.nozes.length; k++) A.nozes[k].visible = false;
    for (let k = kb; k < A.buracos.length; k++) A.buracos[k].visible = false;
    if (!temCiclone) A.ciclone.visible = false;
    // objetos atirados
    const vistos = new Set();
    for (const e of l.efeitos) {
      if (e.tipo !== 'arremesso') continue;
      vistos.add(e.id);
      let o = A.atirados.get(e.id);
      if (!o) { o = objetoAtirado(e.obj); A.atirados.set(e.id, o); ring.add(o); }
      o.position.set(e.x, PISO + e.y, 0);
      o.rotation.z -= dt * 14 * Math.sign(e.vx);
      if (e.obj === 'agua' && Math.random() < dt * 30) { ring.localToWorld(_lw.set(e.x, PISO + e.y, 0)); emitir(A.P, 'agua', _lw, 1); }
    }
    for (const [id, o] of A.atirados) if (!vistos.has(id)) { ring.remove(o); A.atirados.delete(id); }
    desenharApresentadora(l, A, rel);
    // efeitos instantâneos da simulação
    for (const fx of l.fx) {
      ring.localToWorld(_lw.set(fx.x, PISO + fx.y, 0));
      if (fx.tipo === 'explosao') { emitir(A.P, 'fogo', _lw, 22); emitir(A.P, 'puf', _lw, 8); }
      else if (fx.tipo === 'terra') emitir(A.P, 'terra', _lw, 5);
      else if (fx.tipo === 'poeira') emitir(A.P, 'poeira', _lw, 3);
      else if (fx.tipo === 'faisca') emitir(A.P, 'faisca', _lw, fx.cor === 'defesa' ? 5 : 10);
      else if (fx.tipo === 'puf') emitir(A.P, 'puf', _lw, 20);
      else if (fx.tipo === 'agua') emitir(A.P, 'agua', _lw, 14);
    }
    l.fx.length = 0;
    moverParticulas(A.P, dt);

    // câmera de lado, enquadrando os dois
    const [f0, f1] = l.lut, sep = Math.abs(f0.x - f1.x);
    const meio = Math.max(-1.6, Math.min(1.6, (f0.x + f1.x) / 2));
    const aspecto = camera.aspect || 1.6;
    const dist = (4.9 + sep * 0.65) * Math.max(1, 1.5 / aspecto);
    ring.localToWorld(_lw.set(meio, PISO + 1.45 + dist * 0.05, dist));
    ring.localToWorld(_ld.set(meio, PISO + 1.2, 0));
    if (!A.camIni) { A.camPos.copy(_lw); A.camAlvo.copy(_ld); A.camIni = true; }
    else { const k = 1 - Math.exp(-dt * 5); A.camPos.lerp(_lw, k); A.camAlvo.lerp(_ld, k); }
    camera.position.copy(A.camPos);
    const tr = l.tremor * 0.25;
    if (tr > 0) camera.position.add(_lw.set((Math.random() - 0.5) * tr, (Math.random() - 0.5) * tr, (Math.random() - 0.5) * tr));
    camera.lookAt(A.camAlvo);
    if (Math.abs(camera.fov - 50) > 0.05) { camera.fov = 50; camera.updateProjectionMatrix(); }
    const s = extras.sol;
    s.position.set(ring.position.x - 60, 120, ring.position.z - 40); s.target.position.copy(ring.position);
    extras.fundo.position.copy(camera.position);
    atualizarChuva(dt);
    renderer.render(scene, camera);
  }

  // ── palco da apresentação dos corredores (cena própria, mesmo renderer) ──
  let palco = null;
  const raio = new THREE.Raycaster(), _v = new THREE.Vector3();
  function montarPalco() {
    const sc = new THREE.Scene();
    sc.background = new THREE.Color(0x0a1020); sc.fog = new THREE.Fog(0x0a1020, 16, 34);
    sc.add(new THREE.HemisphereLight(0xc4d6ff, 0x1c2230, 1.3));
    const sol = new THREE.DirectionalLight(0xfff2e0, 2.0);
    sol.position.set(3, 9, 8); sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048);
    Object.assign(sol.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 }); sol.shadow.bias = -0.0005;
    sc.add(sol);
    const foco = new THREE.SpotLight(0xffe7b0, 0, 16, 0.3, 0.55, 1.2);
    foco.position.set(0, 8, 5); sc.add(foco, foco.target);
    const piso = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x1a2236, roughness: 0.85 }));
    piso.rotation.x = -Math.PI / 2; piso.receiveShadow = true; sc.add(piso);
    // faixa quadriculada de chegada atrás deles e o carro da equipe ao fundo
    const xadrez = canvasTex(256, 32, (g, w, h) => { for (let i = 0; i < 32; i++) for (let k = 0; k < 4; k++) { g.fillStyle = (i + k) % 2 ? '#e8edf5' : '#10141c'; g.fillRect(i * 8, k * 8, 8, 8); } });
    xadrez.repeat.set(3, 1);
    const faixa = new THREE.Mesh(new THREE.PlaneGeometry(16, 0.9), new THREE.MeshStandardMaterial({ map: xadrez, roughness: 0.8 }));
    faixa.rotation.x = -Math.PI / 2; faixa.position.set(0, 0.005, -1.3); faixa.receiveShadow = true; sc.add(faixa);
    const carro = construirCarro('#e10600', '#ffd400');
    carro.position.set(0, 0, -3.6); carro.rotation.y = 0.18; carro.userData.capacete.visible = false;
    carro.traverse(o => { if (o.isMesh) o.castShadow = true; });
    sc.add(carro);
    const matBase = new THREE.MeshStandardMaterial({ color: 0x2a3550, roughness: 0.6, metalness: 0.2 });
    const geoBase = new THREE.CylinderGeometry(0.46, 0.5, 0.06, 32);
    const geoToque = new THREE.CylinderGeometry(0.5, 0.5, 2.0, 12), matToque = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const atores = CORREDORES.map((c, i) => {
      const suporte = new THREE.Group(); suporte.position.set((i - (CORREDORES.length - 1) / 2) * 1.2, 0, 0); suporte.rotation.y = -Math.PI / 2;
      const base = new THREE.Mesh(geoBase, matBase.clone()); base.position.y = 0.03; base.receiveShadow = true; suporte.add(base);
      const boneco = construirPiloto('#e10600', '#ffd400'); boneco.visible = true; escolherBicho(boneco, c.id);
      boneco.traverse(o => { if (o.isMesh) o.castShadow = true; });
      const bicho = construirQuadrupede(c.id);
      // show espelhado na metade direita da fila: o bicho sempre se move para o centro da tela
      const espelho = new THREE.Group(); espelho.scale.z = i >= CORREDORES.length / 2 ? -1 : 1; espelho.add(bicho);
      suporte.add(boneco, espelho); sc.add(suporte);
      const toque = new THREE.Mesh(geoToque, matToque); toque.position.y = 1.0; suporte.add(toque);   // área de clique (invisível)
      suporte.userData.id = c.id;
      return { c, suporte, espelho, base, boneco, bicho, toque, t: null, avanco: 0, semente: i * 1.7 };
    });
    // acessórios do show (um de cada, levado para o corredor que está se apresentando)
    const mat = (cor, extra = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: 0.6, ...extra });
    const queijo = new THREE.Group();                             // fatia de queijo com furinhos
    { const f = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 16, 1, false, -Math.PI / 4, Math.PI / 2), mat(0xffc93c)); f.castShadow = true; f.position.y = 0.03; queijo.add(f);
      for (const [x, y, z, r] of [[0.12, 0.1, 0.02, 0.03], [0.17, 0.05, -0.05, 0.022], [0.08, 0.06, -0.03, 0.018]]) { const b = new THREE.Mesh(geoEsfera, mat(0xd9a21e)); b.scale.setScalar(r); b.position.set(x, y, z); queijo.add(b); } }
    const mel = new THREE.Group();
    { const pote = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.2, 18), mat(0xb5652b)); pote.position.y = 0.1; pote.castShadow = true;
      const borda = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 20), mat(0xb5652b)); borda.rotation.x = Math.PI / 2; borda.position.y = 0.2;
      const doce = new THREE.Mesh(new THREE.CircleGeometry(0.095, 18), mat(0xffb000, { emissive: 0x804000, emissiveIntensity: 0.4, roughness: 0.2 })); doce.rotation.x = -Math.PI / 2; doce.position.y = 0.205;
      const pinga = new THREE.Mesh(geoEsfera, doce.material); pinga.scale.set(0.03, 0.06, 0.03); pinga.position.set(0.1, 0.17, 0);
      mel.add(pote, borda, doce, pinga); }
    const laser = new THREE.Group();
    { const ponto = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), new THREE.MeshBasicMaterial({ color: 0xff2020 })); ponto.rotation.x = -Math.PI / 2;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texRedonda(), color: 0xff3030, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(0.22); halo.position.y = 0.02; laser.add(ponto, halo); laser.position.y = 0.008; }
    const noz = new THREE.Mesh(geoEsfera, mat(0x7a4a1e)); noz.scale.set(0.05, 0.065, 0.05);
    const cuspe = new THREE.Mesh(geoEsfera, new THREE.MeshStandardMaterial({ color: 0xdfe8d0, roughness: 0.1, transparent: true, opacity: 0.85 }));
    cuspe.visible = false; sc.add(cuspe);
    for (const o of [queijo, mel, laser, noz]) o.visible = false;
    const props = { queijo, mel, laser, noz, cuspe, origemCuspe: new THREE.Vector3() };
    // partículas: fumaça da transformação, água da tromba, coraçõezinhos do cachorro
    const texturas = { puf: texRedonda('#ffffff'), agua: texRedonda('#9fd8ff'), coracao: texCoracao() };
    const particulas = [];
    for (let i = 0; i < 160; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
      sp.visible = false; sc.add(sp); particulas.push({ sp, vida: 0, v: new THREE.Vector3() });
    }
    const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 80);
    return { sc, foco, atores, cam, relogio: 0, ativo: null, props, texturas, particulas };
  }
  // dir (opcional): direção do jato d'água, no mundo
  function emitir(P, tipo, pos, n, dir = null) {
    for (let k = 0; k < n; k++) {
      const pa = P.particulas.find(p => p.vida <= 0); if (!pa) return;
      const sp = pa.sp, m = sp.material;
      m.map = P.texturas[tipo]; m.needsUpdate = true; m.opacity = 1;
      m.blending = tipo === 'fogo' || tipo === 'faisca' ? THREE.AdditiveBlending : THREE.NormalBlending;
      sp.position.copy(pos); sp.visible = true; pa.tipo = tipo;
      const ang = Math.random() * Math.PI * 2;
      if (tipo === 'puf') { pa.v.set(Math.cos(ang) * 1.4, Math.random() * 1.2 + 0.2, Math.sin(ang) * 1.4).multiplyScalar(0.6 + Math.random() * 0.5); sp.position.y += Math.random() * 1.2; pa.vida = pa.total = 0.55 + Math.random() * 0.3; pa.tam = [0.25, 0.9]; }
      else if (tipo === 'agua' && dir) { pa.v.copy(dir).multiplyScalar(9 + Math.random() * 3); pa.v.x += (Math.random() - 0.5) * 0.8; pa.v.y += (Math.random() - 0.3) * 0.8; pa.v.z += (Math.random() - 0.5) * 0.8; pa.vida = pa.total = 0.6; pa.tam = [0.14, 0.5]; }
      else if (tipo === 'agua') { pa.v.set((Math.random() - 0.5) * 0.6, 2.2 + Math.random() * 0.8, (Math.random() - 0.5) * 0.6); pa.vida = pa.total = 0.9; pa.tam = [0.05, 0.09]; }
      else if (tipo === 'terra') { pa.v.set(Math.cos(ang) * 1.5, 3 + Math.random() * 2.5, Math.sin(ang) * 1.5); pa.vida = pa.total = 0.8; pa.tam = [0.12, 0.08]; }
      else if (tipo === 'fogo') { pa.v.set(Math.cos(ang) * 3, Math.random() * 3, Math.sin(ang) * 3).multiplyScalar(0.5 + Math.random() * 0.6); pa.vida = pa.total = 0.45 + Math.random() * 0.2; pa.tam = [0.3, 1.1]; }
      else if (tipo === 'poeira') { pa.v.set(Math.cos(ang) * 1.6, 0.4 + Math.random() * 0.8, Math.sin(ang) * 1.6); pa.vida = pa.total = 0.7 + Math.random() * 0.3; pa.tam = [0.2, 0.7]; }
      else if (tipo === 'faisca') { pa.v.set(Math.cos(ang) * 2.5, (Math.random() - 0.3) * 3, Math.sin(ang) * 2.5); pa.vida = pa.total = 0.25; pa.tam = [0.18, 0.04]; }
      else { pa.v.set((Math.random() - 0.5) * 0.4, 0.7 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4); pa.vida = pa.total = 1.3; pa.tam = [0.1, 0.2]; }
      sp.scale.setScalar(pa.tam[0]);
    }
  }
  function moverParticulas(P, dt) {
    for (const pa of P.particulas) {
      if (pa.vida <= 0) continue;
      pa.vida -= dt;
      if (pa.vida <= 0) { pa.sp.visible = false; continue; }
      const k = 1 - pa.vida / pa.total;
      if (pa.tipo === 'agua' || pa.tipo === 'terra') pa.v.y -= (pa.tipo === 'terra' ? 12 : 6) * dt;
      else if (pa.tipo === 'puf' || pa.tipo === 'fogo' || pa.tipo === 'poeira') pa.v.multiplyScalar(1 - 3 * dt);
      pa.sp.position.addScaledVector(pa.v, dt);
      if ((pa.tipo === 'agua' || pa.tipo === 'terra') && pa.sp.position.y < (P.chao ?? 0.02)) { pa.vida = 0; pa.sp.visible = false; continue; }
      pa.sp.scale.setScalar(pa.tam[0] + (pa.tam[1] - pa.tam[0]) * k);
      pa.sp.material.opacity = pa.tipo === 'coracao' ? 1 - k * k : 1 - k;
      if (pa.tipo === 'coracao') pa.sp.position.x += Math.sin(k * 12) * 0.004;
    }
  }
  const _w = new THREE.Vector3();
  // estado: { ativo: id apresentando (ou null), escolhido: id do corredor do jogador (ou null = aleatório) }
  // devolve { pos: posição na tela (px) dos pés de cada corredor (etiquetas), eventos: sons a tocar / 'cuspe-tela' }
  function apresentacao(dt, estado = {}) {
    if (!palco) palco = montarPalco();
    const P = palco, w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    P.relogio += dt;
    const cam = P.cam, eventos = [];
    cam.aspect = w / h;
    const meia = (CORREDORES.length * 1.2) / 2 + 0.4;                // cabe a fila inteira na largura
    const dist = Math.min(26, Math.max(8.5, meia / (Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect)));
    cam.position.set(0, 1.5 + dist * 0.12, dist); cam.lookAt(0, 1.0, 0); cam.updateProjectionMatrix();
    if (estado.ativo !== P.ativo) {                                  // outro corredor clicado: ele começa a apresentação
      P.ativo = estado.ativo;
      for (const a of P.atores) a.t = a.c.id === P.ativo ? 0 : null;
    } else if (estado.reiniciar) { const a = P.atores.find(a => a.c.id === P.ativo); if (a) a.t = 0; }
    if (estado.tFixo != null) for (const a of P.atores) if (a.t != null) { a.t = estado.tFixo - dt; a.avanco = 0.95; }   // foto congelada (depuração)
    const pos = [], pr = P.props;
    for (const o of [pr.queijo, pr.mel, pr.laser, pr.noz]) o.visible = false;
    let cuspindo = false;
    for (const a of P.atores) {
      const t0 = a.t;
      if (a.t != null) a.t += dt;
      const alvo = a.t != null ? 0.95 : 0, dif = alvo - a.avanco;
      a.avanco += Math.sign(dif) * Math.min(Math.abs(dif), dt * 1.7);
      // virou bicho? (entre T_VIRA e T_VOLTA)
      const eBicho = a.t != null && a.t >= T_VIRA && a.t < T_VOLTA;
      if (eBicho !== a.bicho.visible) {                             // puf! troca de forma
        _w.set(a.avanco, 0, 0); a.suporte.localToWorld(_w);
        if (estado.tFixo == null) { emitir(P, 'puf', _w, 26); eventos.push('puf'); }
        a.bicho.visible = eBicho; a.boneco.visible = !eBicho;
      }
      if (a.t != null && t0 != null) {                              // sons do show no instante certo
        for (const [ts, nome] of SONS[a.c.id] || []) if (t0 < T_VIRA + ts && a.t >= T_VIRA + ts) eventos.push(nome);
      }
      if (eBicho) {
        const p = poseBicho(a.c.id, a.t - T_VIRA);
        p.x += a.avanco;
        aplicarQuadrupede(a.bicho, p, P.relogio);
        mostrarProps(P, a, p, dt, eventos);
        if (p.props.cuspe != null) cuspindo = true;
      } else {
        const pose = poseApresentacao(a.t, P.relogio, a.semente, Math.abs(dif) > 0.01);
        pose.x += a.avanco;
        aplicarPose(a.boneco, pose, 1, a.suporte, cam.position, P.relogio);
        tiqueBipede(a.boneco.userData.bicho.ex, P.relogio, a.semente);
      }
      a.base.position.x = a.toque.position.x = a.avanco;
      const meu = a.c.id === estado.escolhido;
      a.base.material.color.setHex(meu ? 0xb8860b : a.t != null ? 0x3b4a70 : 0x2a3550);
      a.base.material.emissive.setHex(meu ? 0x5a3c00 : 0x000000);
      _v.set(a.avanco, 0, 0); a.suporte.localToWorld(_v); _v.project(cam);
      pos.push({ id: a.c.id, x: (_v.x + 1) / 2 * w, y: (1 - _v.y) / 2 * h });
    }
    if (!cuspindo) pr.cuspe.visible = false;
    moverParticulas(P, dt);
    const at = P.atores.find(a => a.t != null);
    P.foco.intensity = at ? 60 : 0;
    if (at) { at.suporte.localToWorld(P.foco.target.position.set(at.avanco, 0, 0)); P.foco.position.set(P.foco.target.position.x, 8, 5); }
    renderer.render(P.sc, cam);
    return { pos, eventos };
  }
  // acessórios e partículas do show do bicho que está se apresentando
  function mostrarProps(P, a, p, dt, eventos) {
    const pr = P.props, ex = a.bicho.userData.ex, pp = p.props;
    const noSuporte = (o, x, z, y = 0) => { if (o.parent !== a.espelho) a.espelho.add(o); o.position.set(x + a.avanco, y, z); o.visible = true; };   // x do show é relativo ao passo à frente
    if (pp.queijo) { noSuporte(pr.queijo, pp.queijo.x, pp.queijo.z, 0.05); pr.queijo.scale.setScalar(Math.max(0.01, pp.queijo.tam * pp.queijo.surge)); }
    if (pp.mel) { noSuporte(pr.mel, pp.mel.x, pp.mel.z); pr.mel.scale.setScalar(Math.max(0.01, pp.mel.surge)); }
    if (pp.laser) noSuporte(pr.laser, pp.laser.x, pp.laser.z, 0.008);
    if (pp.noz) {
      const cab = a.bicho.userData.cab;
      if (pr.noz.parent !== cab) cab.add(pr.noz);
      pr.noz.visible = true;
      if (pp.noz === 'mao') { pr.noz.position.set(0.13, -0.12, 0); pr.noz.rotation.y = P.relogio * 20; }
      else pr.noz.position.set(0.1, -0.05, 0);
    }
    if (pp.agua && ex.tromba) {                                   // banho de tromba
      ex.tromba.userData.ponta.getWorldPosition(_w);
      if (Math.random() < dt * 60) emitir(P, 'agua', _w, 2);
    }
    if (pp.coracoes && Math.random() < dt * 5) {
      a.bicho.userData.cab.getWorldPosition(_w); _w.y += 0.3; emitir(P, 'coracao', _w, 1);
    }
    if (pp.cuspe != null) {                                       // o cuspe voa da boca do camelo até a câmera
      const c = pr.cuspe;
      if (!c.visible) { a.bicho.userData.cab.localToWorld(pr.origemCuspe.set(0.38, 0.08, 0)); c.visible = true; }
      const k = pp.cuspe;
      c.position.lerpVectors(pr.origemCuspe, P.cam.position, k * 0.97); c.position.y += Math.sin(k * Math.PI) * 0.6;
      c.scale.set(0.05, 0.04, 0.05).multiplyScalar(1 + k * 1.5);
    }
  }
  // clique no palco (coordenadas da tela, px) → id do corredor tocado, ou null
  function tocarApresentacao(px, py) {
    if (!palco) return null;
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    raio.setFromCamera({ x: px / w * 2 - 1, y: -(py / h) * 2 + 1 }, palco.cam);
    const hit = raio.intersectObjects(palco.atores.map(a => a.toque), false)[0];
    for (let o = hit?.object; o; o = o.parent) if (o.userData.id) return o.userData.id;
    return null;
  }

  // ajusta o tamanho já ao abrir (sem isso o canvas fica no padrão 300×150 até o 1º resize)
  // e acompanha qualquer mudança: janela, zoom, monitor com outra densidade de pixels
  window.addEventListener('resize', redimensionar);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(redimensionar).observe(canvas);
  redimensionar();
  return { carregar, desenhar, redimensionar, renderer, apresentacao, tocarApresentacao, carregarRingue, desenharLuta, bichoAtual: () => ultimoBicho };
}

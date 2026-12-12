// Show dos bichos na apresentação (pura, sem three.js — testável no Node).
// No meio da apresentação o corredor vira o bicho de verdade, de quatro, e faz a sua
// característica; depois volta a ser bípede. poseBicho(id, u) descreve o quadrúpede no
// instante u (0 → DUR_SHOW s do show); SONS[id] diz quando tocar cada som.
//
// Referencial do suporte: x = para a frente (para a câmera), z = para o lado, y = para cima.
// yaw 0 = olhando para a câmera. pitch > 0 = ergue a frente (gira no quadril traseiro).
// pernas: [dianteira esq., dianteira dir., traseira esq., traseira dir.];
//   coxa = ângulo em relação à vertical (> 0 = pé para a frente), joelho = dobra (sinal livre).
// cab.pitch é relativo ao horizonte: o render desconta a inclinação do corpo (cabNivel, padrão 0,85).
// props (no referencial do suporte): queijo, mel, laser, noz, cuspe, agua, coracoes.
export const DUR_SHOW = 4.8;

const clamp01 = x => Math.max(0, Math.min(1, x));
const suave = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const fase = (t, a, b) => suave((t - a) / (b - a));
const sino = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(Math.PI * (t - a) / (b - a)));   // 0 → 1 → 0
const YAW = 0.55;                                     // três-quartos: mostra o corpo e a cara

export function base() {
  return {
    x: 0, z: 0, y: 0, yaw: YAW, pitch: 0, roll: 0,
    pernas: [0, 1, 2, 3].map(() => ({ coxa: 0, joelho: 0 })),
    cab: { yaw: 0, pitch: 0 },
    cauda: { abana: 0.15, freq: 3, ergue: 0 },
    tromba: { base: 1.9, dobra: -0.22 }, orelhas: 0, boca: 0, bochecha: 1, barriga: 1,
    props: {},
  };
}
// trote: pares diagonais juntos
export function trote(p, f, amp = 0.45) {
  const s = Math.sin(f);
  p.pernas[0].coxa += amp * s; p.pernas[3].coxa += amp * s;
  p.pernas[1].coxa -= amp * s; p.pernas[2].coxa -= amp * s;
  p.pernas[0].joelho -= amp * 1.4 * Math.max(0, -s); p.pernas[3].joelho += amp * 1.4 * Math.max(0, -s);
  p.pernas[1].joelho -= amp * 1.4 * Math.max(0, s); p.pernas[2].joelho += amp * 1.4 * Math.max(0, s);
  p.y += 0.02 * Math.abs(Math.cos(f));
}
// sentado nas patas de trás (ergue a frente k = 0 → 1)
export function sentar(p, k, alt) {
  p.pitch += 0.75 * k; p.y -= alt * 0.25 * k;
  for (const i of [2, 3]) { p.pernas[i].coxa += 1.5 * k; p.pernas[i].joelho -= 2.3 * k; }
  for (const i of [0, 1]) p.pernas[i].coxa += 0.1 * k;
}
// de pé nas patas de trás (k = 0 → 1)
export function emPe(p, k, ang = 1.3) {
  p.pitch += ang * k;
  for (const i of [0, 1]) { p.pernas[i].coxa += (ang + 0.6) * k; p.pernas[i].joelho -= 1.0 * k; }
}
// caminha em volta de um círculo de raio r começando e terminando na origem
function circulo(p, k, r, voltas = 1) {
  const a = 2 * Math.PI * voltas * k;
  p.x = r * Math.sin(a); p.z = r * (1 - Math.cos(a));
  p.yaw = YAW + a;
}

const SHOWS = {
  // festa de quando o dono chega em casa: pula, corre atrás do rabo, rola de barriga, pula no colo
  cachorro(p, u) {
    p.cauda = { abana: 0.9, freq: 20, ergue: 0.4 }; p.boca = 1; p.props.coracoes = true;
    if (u < 0.9) {                                              // pulinhos de alegria
      const h = Math.abs(Math.sin(u / 0.9 * 2 * Math.PI));
      p.y += 0.22 * h; p.pitch = 0.45 * h; p.yaw = lerp(YAW, 0.15, fase(u, 0, 0.3));
      for (const i of [0, 1]) { p.pernas[i].coxa = 0.4 * h + 0.5 * Math.sin(u * 30 + i * 2) * h; p.pernas[i].joelho = -0.9 * h; }
    } else if (u < 2.2) {                                       // corre atrás do próprio rabo
      const k = (u - 0.9) / 1.3;
      p.yaw = 0.15 + 4 * Math.PI * suave(k); p.x = 0.18 * Math.sin(4 * Math.PI * suave(k)); p.z = 0.18 * (1 - Math.cos(4 * Math.PI * suave(k)));
      trote(p, u * 26, 0.55 * fase(u, 0.9, 1.0) * (1 - fase(u, 2.1, 2.2))); p.cab.yaw = -0.6 * sino(u, 0.9, 2.2);
    } else if (u < 3.4) {                                       // rola de barriga para cima, patinhas mexendo
      const k = fase(u, 2.2, 2.5) * (1 - fase(u, 3.15, 3.4));
      p.yaw = 0.15; p.roll = Math.PI * k; p.y -= 0.22 * k;
      for (let i = 0; i < 4; i++) { p.pernas[i].coxa = (0.5 * Math.sin(u * 22 + i * 1.7) + (i < 2 ? 0.6 : -0.4)) * k; p.pernas[i].joelho = (i < 2 ? -1 : 1) * 0.9 * k; }
      p.cab.yaw = 0.4 * Math.sin(u * 9) * k;
    } else {                                                    // pulo no colo de quem chegou e senta abanando
      const pulo = sino(u, 3.5, 4.0);
      p.yaw = lerp(0.15, 0, fase(u, 3.4, 3.6)); p.x = 0.45 * fase(u, 3.5, 4.0); p.y += 0.45 * pulo; p.pitch = 0.9 * pulo;
      for (const i of [0, 1]) { p.pernas[i].coxa = 1.3 * pulo; p.pernas[i].joelho = -0.6 * pulo; }
      const s = fase(u, 4.0, 4.3);
      sentar(p, s, 0.38); p.cab.pitch = 0.3 * s; p.cab.yaw = 0.35 * s * Math.sin(Math.min(1, (u - 4.0) / 0.4) * Math.PI / 2);   // cabeça de lado
    }
  },
  // empina relinchando, cava o chão com a pata, sacode a crina e dá um galope em volta
  cavalo(p, u) {
    p.cauda = { abana: 0.3, freq: 5, ergue: 0.2 };
    if (u < 0.6) trote(p, u * 14, 0.3 * (1 - fase(u, 0.4, 0.6)));
    const e = fase(u, 0.6, 1.0) * (1 - fase(u, 1.7, 2.1));
    if (e > 0) {
      emPe(p, e, 0.85); p.cab.pitch = 0.4 * e; p.yaw = lerp(YAW, 0.9, e);
      for (const i of [0, 1]) { p.pernas[i].coxa += 0.5 * Math.sin(u * 16 + i * 2.5) * e; p.pernas[i].joelho -= 0.6 * e; }
      p.cauda.ergue = 0.6 * e;
    }
    if (u >= 2.1 && u < 3.3) {                                  // cava o chão e sacode a cabeça
      const c = sino(u, 2.1, 3.3);
      p.pernas[1].coxa = 0.55 * Math.max(0, Math.sin((u - 2.1) * 13)) * c; p.pernas[1].joelho = -1.3 * Math.max(0, Math.sin((u - 2.1) * 13)) * c;
      p.cab.yaw = 0.5 * Math.sin((u - 2.1) * 9) * c; p.cab.pitch = -0.25 * c;
    }
    if (u >= 3.3) {                                             // galope em volta e para de frente
      const k = fase(u, 3.3, 4.6);
      circulo(p, k, 0.55, 1); trote(p, u * 24, 0.7 * sino(u, 3.3, 4.6)); p.y += 0.06 * Math.abs(Math.sin(u * 24)) * sino(u, 3.3, 4.6);
      p.cauda.ergue = 0.5;
      if (u > 4.6) p.yaw = lerp(YAW + 2 * Math.PI, 2 * Math.PI, fase(u, 4.6, 4.8));
    }
  },
  // barrido de circo com a tromba para cima, banho de tromba e tchau com a tromba
  elefante(p, u) {
    p.cauda = { abana: 0.3, freq: 4, ergue: 0 };
    p.orelhas = 0.25 * Math.sin(u * 5);
    const e = fase(u, 0.4, 0.8) * (1 - fase(u, 1.6, 1.9));       // circo: ergue a pata e a tromba
    p.pitch = 0.22 * e; p.pernas[0].coxa = 0.75 * e; p.pernas[0].joelho = -1.1 * e; p.pernas[1].coxa = 0.25 * e;
    p.yaw = lerp(YAW, 0.25, fase(u, 0.2, 0.6));
    let ang = lerp(1.9, 4.35, e), dob = lerp(-0.22, 0.28, e);
    p.orelhas += 0.6 * e;
    const b = sino(u, 2.0, 3.7);                                 // banho: tromba para trás e esguicho
    if (b > 0) { ang = lerp(1.9, 4.9, Math.min(1, b * 1.8)); dob = lerp(-0.22, 0.12, Math.min(1, b * 1.8)); p.props.agua = u > 2.35 && u < 3.45; p.cab.pitch = 0.2 * b; }
    if (u > 3.8) {                                              // tchau com a ponta da tromba
      const t2 = fase(u, 3.8, 4.1) * (1 - fase(u, 4.55, 4.8));
      ang = lerp(1.9, 3.4, t2) + 0.25 * Math.sin(u * 12) * t2; dob = lerp(-0.22, 0.35 * Math.sin(u * 12), t2);
      p.orelhas = 0.9 * Math.abs(Math.sin(u * 9)) * t2 + p.orelhas * (1 - t2);
    }
    p.tromba = { base: ang, dobra: dob };
  },
  // fareja, corre em zigue-zague, rói um queijo inteiro e fica de barriga cheia
  rato(p, u) {
    p.cauda = { abana: 0.4, freq: 6, ergue: 0.1 };
    if (u < 1.0) { const f = 1 - fase(u, 0.85, 1.0); p.cab.pitch = (-0.2 + 0.12 * Math.sin(u * 40)) * f; p.cab.yaw = 0.4 * Math.sin(u * 5) * f; p.x = 0.08 * Math.floor(u * 4) / 4; }   // fareja
    else if (u < 1.6) {                                         // zigue-zague
      const k = (u - 1.0) / 0.6;
      p.x = 0.08 + 0.15 * k; p.z = 0.18 * Math.sin(k * 3 * Math.PI); p.yaw = YAW + 0.9 * Math.sin(k * 3 * Math.PI);
      trote(p, u * 45, 0.6 * sino(u, 1.0, 1.6));
    } else p.x = 0.23;
    if (u >= 1.6) {
      const lado = 1.25;                                          // come de lado, para o queijo não ficar escondido atrás dele
      p.props.queijo = { x: p.x + 0.7 * Math.cos(lado), z: p.z - 0.7 * Math.sin(lado), tam: 1 - 0.8 * fase(u, 1.9, 3.6), surge: fase(u, 1.6, 1.75) };
      p.yaw = lerp(YAW, lado, fase(u, 1.6, 1.8));
    }
    if (u >= 1.8) {                                             // rói o queijo; depois, barriga cheia, senta e lava o focinho
      const r = fase(u, 1.8, 2.0), f = fase(u, 3.7, 3.9);
      sentar(p, r * lerp(0.6, 1.2, f), 0.1);
      p.cab.pitch = lerp((-0.5 + 0.18 * Math.sin(u * 55)) * r, 0.15, f);
      for (const i of [0, 1]) { p.pernas[i].coxa = lerp(0.9 * r, 1.9 + 0.35 * Math.sin(u * 20 + i * Math.PI), f); p.pernas[i].joelho = lerp(-1.2 * r, -1.8, f); }
    }
    if (u >= 2.5) p.barriga = Math.max(p.barriga, lerp(1, 1.45, fase(u, 2.5, 3.6)));
  },
  // mastiga de lado, toma ar e cospe no jogador; depois se ajoelha satisfeito
  camelo(p, u) {
    p.cauda = { abana: 0.25, freq: 3, ergue: 0 };
    p.boca = Math.sin(u * 9);                                    // mastigando de lado
    p.yaw = lerp(YAW, 0.1, fase(u, 1.2, 1.6));
    const puxa = sino(u, 1.4, 2.05), cospe = sino(u, 1.95, 2.25);
    p.cab.pitch = 0.45 * puxa - 0.35 * cospe; p.pitch = 0.1 * puxa - 0.06 * cospe;
    if (u > 1.4 && u < 2.3) p.boca = 0;
    if (u >= 2.0 && u < 2.5) p.props.cuspe = (u - 2.0) / 0.5;    // voa até a câmera
    const a = fase(u, 3.0, 3.6) * (1 - fase(u, 4.4, 4.75));     // ajoelha (dobra as quatro pernas) e levanta no fim
    p.y -= 0.55 * a;
    for (const i of [0, 1]) { p.pernas[i].coxa += 1.3 * a; p.pernas[i].joelho -= 2.6 * a; }
    for (const i of [2, 3]) { p.pernas[i].coxa -= 1.2 * a; p.pernas[i].joelho += 2.5 * a; }
    if (u > 3.6) p.boca = Math.sin(u * 7);
  },
  // fica de pé e ruge, depois senta e come mel do pote com a pata
  urso(p, u) {
    p.cauda = { abana: 0.1, freq: 3, ergue: 0 };
    if (u < 0.4) trote(p, u * 12, 0.25 * (1 - fase(u, 0.25, 0.4)));
    const e = fase(u, 0.4, 0.9) * (1 - fase(u, 1.6, 2.0));
    if (e > 0) {
      emPe(p, e, 1.25); p.yaw = lerp(YAW, 0.1, e); p.cab.pitch = 0.3 * e * (1 + 0.3 * Math.sin(u * 30) * sino(u, 0.8, 1.4)); p.boca = sino(u, 0.8, 1.5);
      for (const i of [0, 1]) { p.pernas[i].coxa += 0.5 * e; p.pernas[i].joelho -= 0.5 * e; }
    }
    if (u >= 2.0) {
      p.props.mel = { x: 0.5 * Math.cos(YAW), z: -0.5 * Math.sin(YAW), surge: fase(u, 2.0, 2.15) };
      const s = fase(u, 2.1, 2.5);
      sentar(p, s, 0.45); p.yaw = YAW;
      const ciclo = (u - 2.5) / 0.85, c = u > 2.5 && u < 4.2 ? Math.sin(ciclo * 2 * Math.PI) : 0;  // pata no pote ↔ boca
      p.pernas[0].coxa = (0.6 + 0.9 * c) * s; p.pernas[0].joelho = (-0.5 - 0.9 * Math.max(0, c)) * s;
      p.pernas[1].coxa = 0.35 * s;
      p.cab.pitch = (-0.35 + 0.5 * Math.max(0, c)) * s; p.boca = Math.max(0, c);
      if (u > 4.2) { p.roll = 0.15 * Math.sin((u - 4.2) * 12); p.barriga = 1.15; }
    }
  },
  // noz: rói rapidinho, enfia a noz inteira na bochecha e dá um mortal para trás
  esquilo(p, u) {
    p.cauda = { abana: 0.5, freq: 14, ergue: 0.3 };
    if (u < 0.5) { const k = u / 0.5; p.x = 0.2 * k; p.z = 0.15 * Math.sin(k * 4 * Math.PI); p.yaw = YAW + 0.8 * Math.sin(k * 4 * Math.PI); trote(p, u * 40, 0.6 * sino(u, 0, 0.5)); }
    else p.x = 0.2;
    if (u >= 0.5 && u < 3.6) {
      const s = fase(u, 0.5, 0.75) * (1 - fase(u, 3.4, 3.6));
      sentar(p, s * 1.6, 0.1); p.yaw = lerp(YAW, 0.2, fase(u, 0.5, 0.75));
      for (const i of [0, 1]) { p.pernas[i].coxa = 2.0 * s; p.pernas[i].joelho = -1.6 * s; }
      if (u < 2.4) { p.props.noz = 'mao'; p.cab.pitch = -0.25 * s + 0.15 * Math.sin(u * 60) * s; }
      else if (u < 2.75) { p.props.noz = 'boca'; p.cab.pitch = lerp(-0.25, 0, fase(u, 2.4, 2.75)); }
      p.bochecha = 1 + 0.8 * fase(u, 2.55, 2.8);
      if (u < 2.75) p.cab.pitch *= Math.min(1, s * 4);
      if (u > 2.8) p.cab.yaw = 0.7 * Math.sin((u - 2.8) * 11) * sino(u, 2.8, 3.6);
    }
    if (u >= 3.6) {                                             // mortal para trás
      const k = fase(u, 3.7, 4.3), pulo = sino(u, 3.7, 4.3);
      p.yaw = 0.2; p.y += 0.55 * pulo; p.pitch = 2 * Math.PI * k; p.x = 0.2 - 0.15 * k;
      p.cabNivel = 0.85 * (1 - sino(u, 3.65, 4.35));              // no mortal a cabeça gira junto
      for (let i = 0; i < 4; i++) p.pernas[i].coxa = (i < 2 ? 0.6 : -0.6) * pulo;
      p.bochecha = lerp(1.8, 1, fase(u, 4.4, 4.8));
    }
  },
  // espreguiça, caça o ponto do laser, dá o bote, finge que nada aconteceu e lambe a pata
  gato(p, u) {
    p.cauda = { abana: 0.25, freq: 2, ergue: 0.9 };
    const e = sino(u, 0, 1.0);                                  // espreguiçada: frente baixa, bumbum para cima
    p.pitch = -0.3 * e; p.pernas[0].coxa = 1.0 * e; p.pernas[1].coxa = 1.0 * e; p.cab.pitch = 0.3 * e;
    p.boca = sino(u, 0.55, 1.0);                                // bocejo
    const laser = u >= 1.0 && u < 3.1;
    if (laser) {
      const k = u - 1.0;
      const lx = 0.55 + 0.25 * Math.sin(k * 3.1), lz = -0.15 + 0.35 * Math.sin(k * 2.3 + 1);
      p.props.laser = { x: lx, z: lz };
      const dx = lx - p.x, dz = lz - p.z, alvo = Math.atan2(-dz, dx);
      const ag = fase(u, 1.1, 1.4) * (1 - fase(u, 2.9, 3.1));     // agacha e rebola
      p.y -= 0.08 * ag; p.pitch = -0.12 * ag + 0.05 * Math.sin(u * 30) * fase(u, 2.0, 2.3);
      p.yaw = lerp(YAW, alvo, 0.5 * ag); p.cab.yaw = Math.max(-1, Math.min(1, alvo - p.yaw)) * ag; p.cab.pitch = -0.35 * ag;
      p.cauda = { abana: 0.6, freq: 9, ergue: 0.2 };
      if (u >= 2.45) {                                          // bote!
        const b = fase(u, 2.45, 2.9), h = sino(u, 2.45, 2.9);
        const px = lerp(0, 0.55 + 0.25 * Math.sin(1.45 * 3.1), b), pz = lerp(0, -0.15 + 0.35 * Math.sin(1.45 * 2.3 + 1), b);
        p.x = px; p.z = pz; p.y += 0.35 * h; p.pitch = lerp(p.pitch, 0.4 * h - 0.3 * sino(u, 2.75, 3.05), fase(u, 2.45, 2.55));
        for (const i of [0, 1]) { p.pernas[i].coxa = 1.2 * h; p.pernas[i].joelho = -0.4 * h; }
        if (b > 0.9) p.props.laser = null;
      }
    }
    if (u >= 2.9) {                                             // procura o ponto, desiste e lambe a pata
      p.x = 0.55 + 0.25 * Math.sin(1.45 * 3.1); p.z = -0.15 + 0.35 * Math.sin(1.45 * 2.3 + 1);
      const k = fase(u, 2.9, 3.1);
      p.cab.yaw = lerp(p.cab.yaw, 0.8 * Math.sin((u - 2.9) * 6) * sino(u, 2.9, 3.6), k);
      p.yaw = lerp(p.yaw, lerp(0.6, 0.2, fase(u, 3.4, 3.7)), k);
      const s = fase(u, 3.5, 3.8);
      sentar(p, s, 0.3);
      const l = sino(u, 3.8, 4.7);
      p.pernas[0].coxa = (0.1 + 1.6 * Math.min(1, l * 2)) * s; p.pernas[0].joelho = -1.9 * Math.min(1, l * 2) * s;
      p.cab.pitch = lerp(p.cab.pitch, (-0.2 - 0.15 * Math.sin(u * 22) * l) * s, k); if (l > 0) p.cab.yaw = 0.35 * l; p.boca = 0.5 * l;
      p.x = lerp(p.x, 0, fase(u, 4.55, 4.8)); p.z = lerp(p.z, 0, fase(u, 4.55, 4.8));
    }
  },
};

export function poseBicho(id, u) {
  const p = base();
  u = Math.max(0, Math.min(DUR_SHOW, u));
  (SHOWS[id] || (() => {}))(p, u);
  return p;
}

// [instante no show (s), som]; 'cuspe-tela' = o cuspe do camelo acerta a tela
export const SONS = {
  cachorro: [[0.05, 'latido'], [0.5, 'latido'], [1.3, 'ganido'], [2.6, 'latido'], [3.55, 'latido'], [3.85, 'latido']],
  cavalo: [[0.75, 'relincho'], [2.25, 'bufo'], [2.9, 'bufo'], [3.4, 'galope']],
  elefante: [[0.7, 'barrido'], [1.85, 'pisao'], [2.35, 'esguicho'], [3.9, 'barridoCurto']],
  rato: [[0.1, 'guincho'], [1.0, 'guincho'], [1.95, 'roer'], [2.55, 'roer'], [3.15, 'roer'], [4.0, 'guincho']],
  camelo: [[0.2, 'mastigar'], [1.45, 'pigarro'], [1.98, 'cuspe'], [2.5, 'cuspe-tela'], [3.7, 'mastigar']],
  urso: [[0.8, 'rugido'], [2.9, 'nham'], [3.75, 'nham']],
  esquilo: [[0.1, 'guincho'], [0.9, 'roer'], [1.5, 'roer'], [2.65, 'gulp'], [3.75, 'boing']],
  gato: [[0.5, 'miado'], [2.5, 'bote'], [3.9, 'ronrono']],
};

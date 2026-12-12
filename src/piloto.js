// Animação do piloto durante a penalidade (pura, sem three.js — testável no Node).
// posePiloto(t), t = segundos já cumpridos parado (0–5):
//   sai do cockpit → anda para o lado → tira o capacete → joga no chão (quica e rola) →
//   mãos na cintura balançando a cabeça → pega o capacete → encara o jogador → põe → volta e senta.
//   0–0,8 sai · 0,8–1,5 anda · 1,5–2,2 tira o capacete · 2,2–2,7 joga · 2,7–3,0 cintura ·
//   3,0–3,5 pega · 3,5–3,75 levanta e vira para a câmera · 3,75–4,15 encara o jogador ·
//   4,15–4,38 põe · 4,38–5,0 volta e senta
// Referencial do carro: x = para a frente, y = para cima, z = para FORA (lado longe do tráfego;
// o render espelha conforme o lado em que o carro encostou). yaw 0 = olhando para a frente do carro,
// yaw π/2 = olhando para fora, yaw π = olhando para trás (para a câmera).
// p.olhar (0–1): quanto a cabeça mira a câmera — o render calcula a direção exata.
import { DUR_SHOW } from './show.js';

export const DURACAO = 5;
const ALT_QUADRIL = 0.95, R_CAPACETE = 0.15;

const clamp01 = x => Math.max(0, Math.min(1, x));
const suave = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const fase = (t, a, b) => suave((t - a) / (b - a));      // 0 → 1 entre a e b

// pose neutra em pé
const EM_PE = () => ({
  x: 0.1, y: ALT_QUADRIL, z: 0, yaw: Math.PI / 2, inclina: 0,
  pernas: [{ coxa: 0, joelho: 0 }, { coxa: 0, joelho: 0 }],          // [esquerda, direita]; coxa + = para a frente
  bracos: [{ frente: 0, abre: 0.12, cotovelo: 0.15 }, { frente: 0, abre: 0.12, cotovelo: 0.15 }],
  cabeca: 0, olhar: 0, sentado: false, visivel: true,
  capacete: { onde: 'cabeca' },
});

function andar(p, t, ritmo = 9) {   // ciclo de passada
  const s = Math.sin(t * ritmo);
  p.pernas[0].coxa = 0.5 * s; p.pernas[1].coxa = -0.5 * s;
  p.pernas[0].joelho = 0.5 * Math.max(0, -s); p.pernas[1].joelho = 0.5 * Math.max(0, s);
  p.bracos[0].frente = -0.4 * s; p.bracos[1].frente = 0.4 * s;
}

// mão direita aproximada (cinemática direta simplificada) no referencial do carro
function maoDireita(p) {
  const b = p.bracos[1], L = 0.62;
  const ombro = { f: 0, l: -0.22, u: 0.55 };                           // relativo ao quadril, no referencial do corpo
  const f = ombro.f + Math.sin(b.frente) * L * Math.cos(b.abre), u = ombro.u - Math.cos(b.frente) * L, l = ombro.l - Math.sin(b.abre) * L;
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return { x: p.x + f * c - l * s, y: p.y + u, z: p.z + f * s + l * c };
}

// trajetória do capacete arremessado: balística, quica 2× e rola até parar (tabela pré-calculada)
const SOLTA = 2.35, QUEDA = [];
let ORIGEM = null;
function trajetoria(origem, yaw) {
  const pts = [];
  let x = origem.x, y = origem.y, z = origem.z, rot = 0, t = SOLTA, quiques = 0;
  const vel = 1.4, c = Math.cos(yaw), s = Math.sin(yaw);
  let vx = vel * c, vz = vel * s, vy = -3.5;                          // jogado para baixo, à frente dele
  const dt = 1 / 120;
  while (t < DURACAO + 0.5) {
    vy -= 9.8 * dt; x += vx * dt; y += vy * dt; z += vz * dt; rot += Math.hypot(vx, vz) * dt / R_CAPACETE;
    if (y < R_CAPACETE) {
      y = R_CAPACETE;
      if (quiques < 2 && Math.abs(vy) > 0.8) { vy = -vy * 0.33; vx *= 0.6; vz *= 0.6; quiques++; pts.quique ??= t; }
      else { vy = 0; vx *= Math.pow(0.002, dt); vz *= Math.pow(0.002, dt); }   // rolando com atrito
    }
    pts.push({ t, x, y, z, rot });
    t += dt;
  }
  return pts;
}

export function posePiloto(t) {
  t = Math.max(0, Math.min(DURACAO, t));
  const p = EM_PE();

  // 0,0–0,8 · levanta do cockpit e passa para fora
  if (t < 0.8) {
    const k = fase(t, 0, 0.45), k2 = fase(t, 0.4, 0.8);
    p.y = lerp(0.35, ALT_QUADRIL, k); p.inclina = lerp(-0.9, 0, k); p.yaw = lerp(0, Math.PI / 2, k);
    p.z = lerp(0, 1.0, k2); p.x = lerp(0.2, 0.1, k);
    p.pernas[0].coxa = lerp(1.5, 0, k) + 0.5 * Math.sin(k2 * Math.PI); p.pernas[1].coxa = lerp(1.5, 0, k);
    p.sentado = t < 0.05;
    return p;
  }
  // 0,8–1,5 · anda ~2 m para o lado e vira para a câmera
  if (t < 1.5) {
    const k = fase(t, 0.8, 1.5);
    p.z = lerp(1.0, 2.0, k); p.yaw = lerp(Math.PI / 2, Math.PI * 0.85, fase(t, 1.2, 1.5));
    andar(p, t);
    return p;
  }
  p.z = 2.0; p.yaw = Math.PI * 0.85;
  // 1,5–2,2 · tira o capacete com as duas mãos e ergue o braço direito
  if (t < 2.2) {
    const k = fase(t, 1.5, 1.8), k2 = fase(t, 1.85, 2.2);
    for (const b of p.bracos) { b.frente = lerp(0, 2.7, k); b.abre = lerp(0.12, 0.45, k); b.cotovelo = lerp(0.15, 1.9, k); }
    p.bracos[0].frente = lerp(2.7, 0.2, k2); p.bracos[0].cotovelo = lerp(1.9, 0.2, k2);
    p.bracos[1].cotovelo = lerp(1.9, 0.4, k2); p.bracos[1].frente = lerp(2.7, 2.9, k2);
    p.capacete = { onde: t < 1.85 ? 'cabeca' : 'mao' };
    return p;
  }
  // 2,2–2,7 · arremessa no chão
  if (t < 2.7) {
    const k = fase(t, 2.2, 2.4);
    p.bracos[1].frente = lerp(2.9, 0.6, k); p.bracos[1].cotovelo = 0.2; p.inclina = 0.35 * Math.sin(k * Math.PI);
    p.bracos[0].frente = 0.2;
    if (t < SOLTA) p.capacete = { onde: 'mao' };
    else p.capacete = capaceteSolto(t);
    return p;
  }
  const PEGA = 3.46, chao = capaceteSolto(PEGA);
  // 2,7–3,0 · mãos na cintura, balança a cabeça
  if (t < 3.0) {
    for (const b of p.bracos) { b.frente = 0.15; b.abre = 0.55; b.cotovelo = 1.7; }
    p.cabeca = 0.45 * Math.sin((t - 2.7) * 15) * Math.sin(fase(t, 2.7, 3.0) * Math.PI);
    p.capacete = capaceteSolto(t);
    return p;
  }
  // 3,0–3,5 · vai até o capacete, abaixa e pega
  const pertoX = chao.x - 0.45 * Math.cos(p.yaw), pertoZ = chao.z - 0.45 * Math.sin(p.yaw);
  if (t < 3.5) {
    const k = fase(t, 3.0, 3.24), k2 = fase(t, 3.22, 3.48);
    p.x = lerp(0.1, pertoX, k); p.z = lerp(2.0, pertoZ, k);
    if (k < 1) andar(p, t);
    p.inclina = 1.1 * k2; p.y = ALT_QUADRIL - 0.25 * k2;
    p.pernas[0].joelho = p.pernas[1].joelho = 0.8 * k2; p.pernas[0].coxa = p.pernas[1].coxa = 0.5 * k2;
    p.bracos[1].frente = lerp(0, 1.3, k2); p.bracos[1].cotovelo = 0.1;
    p.capacete = t < PEGA ? capaceteSolto(t) : { onde: 'mao' };
    return p;
  }
  p.x = pertoX; p.z = pertoZ;
  // 3,5–4,15 · levanta com o capacete debaixo do braço, vira para a câmera e encara o jogador
  if (t < 4.15) {
    const k = fase(t, 3.5, 3.75);
    p.inclina = lerp(1.1, -0.05, k); p.y = lerp(ALT_QUADRIL - 0.25, ALT_QUADRIL, k);
    p.pernas[0].joelho = p.pernas[1].joelho = 0.8 * (1 - k); p.pernas[0].coxa = p.pernas[1].coxa = 0.5 * (1 - k);
    p.yaw = lerp(Math.PI * 0.85, Math.PI * 1.02, k);
    p.bracos[1].frente = lerp(1.3, 0.2, k); p.bracos[1].abre = lerp(0.12, 0.7, k); p.bracos[1].cotovelo = lerp(0.1, 1.1, k);
    p.bracos[0].frente = 0.1; p.bracos[0].abre = 0.15;
    p.olhar = fase(t, 3.6, 3.8);
    p.cabeca = 0.12 * Math.sin(fase(t, 3.85, 4.1) * Math.PI);            // inclina a cabeça de leve, encarando
    p.capacete = { onde: 'mao' };
    return p;
  }
  // 4,15–4,38 · põe o capacete
  if (t < 4.38) {
    const k = fase(t, 4.15, 4.35);
    p.yaw = Math.PI * 1.02; p.inclina = -0.05 * (1 - k);
    for (const b of p.bracos) { b.frente = lerp(0.2, 2.7, k); b.cotovelo = lerp(1.1, 1.9, k); b.abre = 0.45; }
    p.bracos[0].frente = lerp(0.1, 2.7, k);
    p.olhar = 1 - fase(t, 4.15, 4.3);
    p.capacete = { onde: t < 4.32 ? 'mao' : 'cabeca' };
    return p;
  }
  // 4,38–5,0 · volta ao carro e senta
  const k = fase(t, 4.38, 4.78), k2 = fase(t, 4.72, 5.0);
  p.x = lerp(pertoX, 0.1, k); p.z = lerp(pertoZ, 1.0, k) * (1 - k2);
  p.yaw = lerp(Math.PI * 1.02, Math.PI * 1.5, k); if (k >= 1) p.yaw = lerp(Math.PI * 1.5, Math.PI * 2, k2);
  if (k < 1) andar(p, t, 12);
  p.y = lerp(ALT_QUADRIL, 0.35, k2); p.inclina = lerp(0, -0.9, k2);
  p.pernas[0].coxa = p.pernas[1].coxa = 1.5 * k2;
  p.x = lerp(p.x, 0.2, k2);
  p.sentado = t >= DURACAO - 0.02;
  return p;
}

function capaceteSolto(t) {
  if (!ORIGEM) {
    // pose no instante da soltura → posição da mão
    const p = EM_PE(); p.z = 2.0; p.yaw = Math.PI * 0.85;
    p.bracos[1].frente = lerp(2.9, 0.6, fase(SOLTA, 2.2, 2.4)); p.bracos[1].cotovelo = 0.2;
    ORIGEM = trajetoria(maoDireita(p), p.yaw);
  }
  const i = Math.max(0, Math.min(ORIGEM.length - 1, Math.round((t - SOLTA) * 120)));
  const q = ORIGEM[i];
  return { onde: q.y > R_CAPACETE + 0.01 ? 'voando' : 'chao', x: q.x, y: q.y, z: q.z, rot: q.rot };
}

// instante do primeiro quique (para o som do baque)
export function instanteQuique() { capaceteSolto(SOLTA); return ORIGEM.quique ?? SOLTA + 0.2; }

// ── apresentação dos corredores (tela inicial) ──
// poseApresentacao(t, relogio, semente, andando) — só a parte bípede:
//   t = segundos desde que o jogador clicou nele (null = parado esperando a vez);
//   relogio = tempo corrido da tela (respiração, olhar em volta); andando = o render o está deslocando.
//   0–0,6 anda para a frente · 0,6–1,5 acena · T_VIRA: puf! vira o bicho de quatro (show.js) ·
//   T_VOLTA: puf! volta a ser bípede, encara o jogador e acena com a cabeça
// Referencial: x = para a frente (para a câmera). Segura o capacete na mão direita.
export const T_VIRA = 1.55, T_VOLTA = T_VIRA + DUR_SHOW, DUR_APRESENTACAO = T_VOLTA + 0.6;
export function poseApresentacao(t, relogio = 0, semente = 0, andando = false) {
  const p = EM_PE();
  p.x = 0; p.z = 0; p.yaw = 0;
  p.capacete = { onde: 'mao' };
  const resp = Math.sin(relogio * 2.2 + semente);
  p.y = ALT_QUADRIL + 0.01 * resp;
  p.bracos[1].abre = -0.22; p.bracos[1].cotovelo = 0.15; p.bracos[1].frente = 0;       // braço baixo: abre < 0 = para fora
  p.bracos[0].frente = 0.06 * resp;
  if (andando) andar(p, relogio * 1.1);
  if (t == null) {                                              // esperando: olha em volta, de vez em quando para a câmera
    p.cabeca = 0.55 * Math.sin(relogio * 0.45 + semente * 3) * Math.sin(relogio * 0.21 + semente);
    p.olhar = suave((Math.sin(relogio * 0.37 + semente * 5) - 0.6) * 4);
    return p;
  }
  if (t < 0.6) { p.olhar = fase(t, 0.2, 0.6); return p; }
  if (t < T_VOLTA) {                                            // acena com a mão esquerda erguida (depois vira bicho)
    const k = fase(t, 0.6, 0.85) * (1 - fase(t, 1.3, 1.5)), b = p.bracos[0];
    // braço erguido: abre > 0 = para fora
    b.frente = lerp(b.frente, 2.5, k); b.abre = lerp(b.abre, 0.35 + 0.35 * Math.sin((t - 0.6) * 16), k); b.cotovelo = lerp(b.cotovelo, 0.35, k);
    p.cabeca = 0.15 * Math.sin((t - 0.6) * 6) * k;
    p.olhar = 1;
    return p;
  }
  // de volta a bípede · encara o jogador e faz um sinal com a cabeça
  p.olhar = 1;
  p.cabeca = 0.25 * Math.sin(fase(t, T_VOLTA + 0.1, T_VOLTA + 0.5) * Math.PI);
  return p;
}

// Poses da luta no ringue (pura, sem three.js — testável no Node).
// poseLutador(f, relogio): o bípede (formato de piloto.js / aplicarPose), olhando para +X (para o adversário).
//   extras: deitado (giro para trás, rad), giro (volta no eixo vertical), escalaY (achatado), tremor (m),
//   semPerna (esconde a perna direita).
// poseBichoLuta(f, o, relogio): o bicho de quatro (formato de show.js / aplicarQuadrupede) durante o poder.
//   extras: escala (urso cresce), cabEscala (careta do rato), oculto (gato debaixo da lona),
//   noRingue: { x, z } posição no referencial do ringue em vez da do lutador (cavalo dando voltas).
import { base, trote, sentar, emPe } from './show.js';

const clamp01 = x => Math.max(0, Math.min(1, x));
const suave = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const fase = (t, a, b) => suave((t - a) / (b - a));
const sino = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(Math.PI * (t - a) / (b - a)));

const COXA = 0.45, CANELA = 0.42, PE = 0.08;
// altura do quadril para os pés tocarem o chão
const quadril = pernas => Math.max(...pernas.map(p => COXA * Math.cos(p.coxa) + CANELA * Math.cos(p.coxa - p.joelho) + PE));

function emGuarda(relogio) {
  return {
    x: 0, y: 0.92, z: 0, yaw: 0, inclina: 0.08,
    pernas: [{ coxa: 0.28, joelho: 0.35 }, { coxa: -0.22, joelho: 0.2 }],
    bracos: [{ frente: 0.9, abre: 0.1, cotovelo: 1.75 }, { frente: 0.75, abre: 0.1, cotovelo: 1.85 }],
    cabeca: 0.05 * Math.sin(relogio * 1.3), olhar: 0, capacete: { onde: 'fora' },
    deitado: 0, giro: 0, escalaY: 1, tremor: 0, semPerna: false,
  };
}

export function poseLutador(f, relogio = 0) {
  const p = emGuarda(relogio);
  const balanco = Math.sin(relogio * 5 + f.i * 2);
  p.semPerna = f.semPerna > 0;
  p.escalaY = f.achatado > 0 ? lerp(1, 0.45, Math.min(1, f.achatado / 0.3)) : 1;
  const e = f.estado, t = f.t;

  if (e === 'livre' || e === 'golpe' || e === 'chute') {
    if (f.andando) {                                            // passada (para trás anda mais curto)
      const s = Math.sin(f.anim * 2.2), amp = f.andando > 0 ? 0.45 : 0.3;
      p.pernas[0].coxa = 0.1 + amp * s; p.pernas[1].coxa = 0.1 - amp * s;
      p.pernas[0].joelho = 0.2 + 0.6 * Math.max(0, -s); p.pernas[1].joelho = 0.2 + 0.6 * Math.max(0, s);
    }
    if (f.defendendo) {                                         // agacha e cobre o rosto
      p.pernas = [{ coxa: 0.85, joelho: 1.5 }, { coxa: 0.35, joelho: 1.25 }];
      p.bracos = [{ frente: 1.3, abre: -0.3, cotovelo: 2.15 }, { frente: 1.25, abre: -0.3, cotovelo: 2.2 }];
      p.inclina = 0.22; p.cabeca = 0;
    }
    if (f.y > 0.01) {                                           // no ar: encolhe as pernas
      p.pernas = [{ coxa: 0.9, joelho: 1.3 }, { coxa: 0.5, joelho: 1.1 }];
      p.bracos[0].frente = 1.4; p.bracos[1].frente = 1.2;
    }
    if (p.semPerna && f.y <= 0.01) {                            // pulando num pé só
      p.pernas[0] = { coxa: 0.05, joelho: 0.15 + 0.25 * Math.abs(Math.sin(relogio * 9)) };
      p.bracos[0].abre = 0.6 + 0.3 * Math.sin(relogio * 9); p.bracos[1].abre = 0.6 - 0.3 * Math.sin(relogio * 9);
      p.inclina = 0.1 * Math.sin(relogio * 4);
    }
    if (e === 'golpe') {                                        // soco: estica o braço da vez
      const k = sino(t, 0.02, 0.34), b = p.bracos[f.braco];
      b.frente = lerp(b.frente, 1.55, k); b.cotovelo = lerp(b.cotovelo, 0.05, k); b.abre = lerp(b.abre, -0.15, k);
      p.inclina += 0.25 * k; p.pernas[0].coxa += 0.15 * k;
    }
    if (e === 'chute') {
      const pe = p.pernas[0], apoio = p.pernas[1];
      if (f.chute === 'voadora') {                              // perna da frente esticada, a outra dobrada, corpo para trás
        const k = fase(t, 0, 0.12);
        p.pernas = [{ coxa: lerp(0.9, 1.55, k), joelho: lerp(1.3, 0.02, k) }, { coxa: 0.5, joelho: 1.6 }];
        p.inclina = -0.45 * k;
        p.bracos = [{ frente: 0.4, abre: 0.9, cotovelo: 0.6 }, { frente: 1.1, abre: 0.4, cotovelo: 1.4 }];
      } else if (f.chute === 'rasteira') {                     // agacha e varre o chão com a perna esticada
        const k = sino(t, 0, 0.55);
        p.pernas = [{ coxa: lerp(0.85, 1.5, k), joelho: lerp(1.5, 0.0, k) }, { coxa: 0.9, joelho: lerp(1.25, 2.2, k) }];
        p.inclina = 0.15 + 0.2 * k;
        p.bracos = [{ frente: 0.5, abre: 0.4, cotovelo: 0.3 }, { frente: 1.1, abre: 0.1, cotovelo: 1.7 }];
        p.giro = -0.5 * k;
      } else {                                                  // chute em pé: encolhe o joelho e estica (de lado, para trás)
        const enc = fase(t, 0, 0.1) * (1 - fase(t, 0.38, 0.5)), est = fase(t, 0.1, 0.2) * (1 - fase(t, 0.3, 0.44));
        pe.coxa = lerp(0.28, 1.6, enc); pe.joelho = lerp(0.35, lerp(1.6, 0.0, est), enc);
        apoio.coxa = -0.1 * enc; apoio.joelho = 0.1;
        p.inclina = -0.35 * enc;
        p.bracos = [{ frente: 0.6, abre: 0.6, cotovelo: 1.0 }, { frente: 1.0, abre: 0.2, cotovelo: 1.6 }];
      }
    }
    if (f.assustado > 0) {                                      // assustado: mãos para cima, tremendo
      p.bracos = [{ frente: 2.3, abre: 0.6, cotovelo: 0.9 }, { frente: 2.2, abre: 0.6, cotovelo: 0.9 }];
      p.inclina = -0.25; p.tremor = 0.025 * Math.sin(relogio * 70);
      p.cabeca = 0.2 * Math.sin(relogio * 31);
    }
    p.y = (e === 'chute' && f.chute === 'voadora' ? 0.95 : quadril(p.pernas)) + (f.y <= 0.01 && !f.andando && !f.defendendo && e !== 'chute' ? 0.012 * balanco : 0);
    if (p.semPerna && f.y <= 0.01) p.y += 0.09 * Math.abs(Math.sin(relogio * 9));
    return p;
  }
  if (e === 'especial') {                                      // golpes por sequência de teclas
    if (f.esp === 'arremesso') {                                // braço vai para trás e atira
      const volta = fase(t, 0, 0.2), joga = fase(t, 0.2, 0.32), b = p.bracos[1];
      b.frente = lerp(lerp(0.75, -0.9, volta), 2.0, joga); b.cotovelo = lerp(lerp(1.85, 1.2, volta), 0.2, joga); b.abre = 0.15;
      p.inclina = -0.15 * volta * (1 - joga) + 0.3 * joga;
      p.pernas = [{ coxa: 0.45, joelho: 0.4 }, { coxa: -0.35, joelho: 0.15 }];
    } else if (f.esp === 'investida') {                         // corre inclinado com o punho na frente
      const s = Math.sin(relogio * 20);
      p.pernas = [{ coxa: 0.2 + 0.6 * s, joelho: 0.3 + 0.7 * Math.max(0, -s) }, { coxa: 0.2 - 0.6 * s, joelho: 0.3 + 0.7 * Math.max(0, s) }];
      p.inclina = 0.4;
      p.bracos[f.braco] = { frente: 1.55, abre: -0.1, cotovelo: 0.05 };
    } else {                                                    // mortal: cambalhota para a frente chutando para cima
      const k = fase(t, 0, 0.55);
      p.deitado = -2 * Math.PI * k;
      p.pernas = [{ coxa: 1.6 + 0.6 * sino(t, 0.05, 0.4), joelho: 0.05 }, { coxa: 0.4, joelho: 1.4 }];
      p.bracos = [{ frente: 0.6, abre: 0.9, cotovelo: 0.6 }, { frente: 0.6, abre: 0.9, cotovelo: 0.6 }];
      p.y = 0.95;
      return p;
    }
    p.y = quadril(p.pernas);
    return p;
  }
  if (e === 'atingido') {
    const k = sino(t, 0, Math.max(0.2, f.dur));
    p.inclina = -0.45 * k; p.cabeca = 0.4 * k;
    p.bracos = [{ frente: 0.3 + 0.8 * k, abre: 0.5 * k, cotovelo: 0.6 }, { frente: 0.2 + 0.6 * k, abre: 0.6 * k, cotovelo: 0.5 }];
    p.pernas[0].coxa = 0.4 * k; p.y = quadril(p.pernas);
    return p;
  }
  if (e === 'voando' || e === 'girando') {
    p.bracos = [{ frente: 1.6, abre: 1.3, cotovelo: 0.3 }, { frente: 1.4, abre: 1.4, cotovelo: 0.3 }];
    p.pernas = [{ coxa: 0.6 + 0.5 * Math.sin(relogio * 20), joelho: 0.4 }, { coxa: -0.2 - 0.5 * Math.sin(relogio * 20), joelho: 0.4 }];
    p.y = 0.95;
    if (e === 'voando') p.deitado = Math.min(1.4, t * 3);
    else p.giro = t * 16;
    return p;
  }
  if (e === 'caido' || e === 'ko') {
    const levanta = e === 'caido' ? fase(t, Math.max(0, f.dur - 0.4), f.dur) : 0;
    p.deitado = (Math.PI / 2) * (1 - levanta);
    p.y = lerp(0.2, 0.9, levanta);
    p.pernas = [{ coxa: lerp(0.3, 0.2, levanta), joelho: lerp(0.5, 0.3, levanta) }, { coxa: 0.1, joelho: 0.2 }];
    p.bracos = [{ frente: lerp(2.6, 0.9, levanta), abre: 0.6, cotovelo: 0.2 }, { frente: lerp(2.4, 0.8, levanta), abre: 0.7, cotovelo: 0.2 }];
    p.cabeca = e === 'ko' ? 0.5 : 0;
    return p;
  }
  if (e === 'vitoria') {                                        // braços para cima, pulinhos
    p.bracos = [{ frente: 2.85, abre: 0.35 + 0.15 * Math.sin(relogio * 12), cotovelo: 0.2 }, { frente: 2.85, abre: 0.35 - 0.15 * Math.sin(relogio * 12), cotovelo: 0.2 }];
    p.pernas = [{ coxa: 0.05, joelho: 0.05 }, { coxa: -0.05, joelho: 0.05 }];
    p.inclina = -0.05; p.y = quadril(p.pernas) + 0.12 * Math.abs(Math.sin(relogio * 6));
    return p;
  }
  // 'poder': o bípede só aparece no começo e no fim (o resto é o bicho) — postura de quem vai virar bicho
  p.bracos = [{ frente: 2.2, abre: 0.5, cotovelo: 0.4 }, { frente: 2.2, abre: 0.5, cotovelo: 0.4 }];
  p.y = quadril(p.pernas);
  return p;
}

// ── o bicho fazendo o poder ── u = tempo desde que apertou o poder
export function poseBichoLuta(f, o, relogio = 0) {
  const p = base();
  p.yaw = 0; p.escala = 1; p.cabEscala = 1; p.oculto = !!f.oculto; p.noRingue = null;
  const u = f.t;
  p.cauda.abana = 0.3; p.cauda.freq = 6;
  switch (f.id) {
    case 'elefante': {                                          // tromba esticada para a frente, orelhas abertas
      const k = fase(u, 0.3, 0.5) * (1 - fase(u, 1.5, 1.7));
      p.tromba = { base: lerp(1.9, Math.PI + 0.12 + 0.04 * Math.sin(relogio * 30) * k, k), dobra: lerp(-0.22, 0.01, k) };
      p.orelhas = 0.6 * k + 0.15 * Math.sin(relogio * 18) * k;
      p.pernas[0].coxa += 0.25 * k; p.pernas[1].coxa += 0.25 * k; p.pernas[2].coxa -= 0.2 * k; p.pernas[3].coxa -= 0.2 * k;
      p.pitch = 0.05 * k; p.x = -0.08 * k * (1 + 0.3 * Math.sin(relogio * 25));
      break;
    }
    case 'esquilo': {                                           // senta, enche a bochecha e cospe
      sentar(p, fase(u, 0.2, 0.4) * (1 - fase(u, 1.35, 1.5)), 0.12);
      let b = 0;
      for (const ts of [0.55, 0.85, 1.15]) b = Math.max(b, fase(u, ts - 0.22, ts - 0.04) * (1 - fase(u, ts, ts + 0.05)));
      p.bochecha = 1 + 0.9 * b;
      p.cab.pitch = 0.25 * b - 0.15 * sino(u, 0.55, 0.65) - 0.15 * sino(u, 0.85, 0.95) - 0.15 * sino(u, 1.15, 1.25);
      p.cauda.ergue = 0.3; p.cauda.abana = 0.2;
      break;
    }
    case 'cachorro': {                                          // corre e morde
      if (u > 0.3 && u < 1.25) trote(p, u * 30, Math.abs(f.vx) > 1 ? 0.75 : 0.25);
      const morde = sino(u, 0.6, 1.1);
      p.cab.pitch = -0.35 * morde; p.boca = 1;
      p.cauda.abana = 0.7; p.cauda.freq = 16;
      p.pitch = 0.1 * morde;
      break;
    }
    case 'gato': {                                              // cava, some e sai por baixo do adversário
      const cava = fase(u, 0.25, 0.35) * (1 - fase(u, 0.75, 0.8));
      p.pitch = -0.25 * cava; p.y = -0.06 * cava;
      p.pernas[0].coxa = lerp(0, 0.7 + 0.7 * Math.sin(u * 32), cava); p.pernas[1].coxa = lerp(0, 0.7 - 0.7 * Math.sin(u * 32), cava);
      p.pernas[0].joelho = -0.8 * cava; p.pernas[1].joelho = -0.8 * cava;
      p.cab.pitch = -0.3 * cava;
      const sai = sino(u, 1.45, 2.05);
      if (sai > 0) { emPe(p, sai, 1.1); p.cauda.ergue = 0.6; p.cab.pitch = 0.2; }
      p.cauda.abana = 0.4; p.cauda.freq = 8;
      break;
    }
    case 'camelo': {                                            // pescoço baixa e arremessa
      const baixa = fase(u, 0.35, 0.62) * (1 - fase(u, 0.66, 0.74));
      const joga = fase(u, 0.66, 0.78) * (1 - fase(u, 1.2, 1.5));
      p.cab.pitch = -0.75 * baixa + 0.95 * joga;
      p.pitch = -0.08 * baixa + 0.08 * joga;
      p.pernas[0].coxa += 0.2 * baixa; p.pernas[1].coxa += 0.2 * baixa;
      p.boca = Math.sin(relogio * 6);
      break;
    }
    case 'urso': {                                              // fica de pé, cresce e soca de cima
      const pe = fase(u, 0.3, 0.7) * (1 - fase(u, 1.5, 1.75));
      emPe(p, pe, 1.25);
      const ergue = fase(u, 0.7, 1.0) * (1 - fase(u, 1.1, 1.22));
      p.pernas[0].coxa += 0.9 * ergue - 0.6 * sino(u, 1.15, 1.45);
      p.pernas[1].coxa += 0.4 * ergue;
      p.cab.pitch = -0.2 * sino(u, 1.1, 1.4);
      p.escala = f.escala;
      if (u > 0.9 && u < 1.2) trote(p, u * 18, 0.2);
      break;
    }
    case 'cavalo': {                                            // galopa em volta do adversário (ciclone)
      trote(p, u * 26, 0.6);
      p.cauda.ergue = 0.4; p.cauda.abana = 0.4; p.cauda.freq = 10;
      if (f.p?.preso || (u > 0.35 && u < 1.9 && f.p?.alvoX != null)) {
        const r = 1.35, a = 2 * Math.PI * 2 * fase(u, 0.35, 1.9), ax = f.p.alvoX;
        const entra = fase(u, 0.2, 0.4), sai = fase(u, 1.9, 2.2);
        const cx = ax - f.dir * r * Math.cos(a), cz = r * Math.sin(a);
        p.noRingue = { x: lerp(lerp(f.x, cx, entra), f.x, sai), z: lerp(cz * entra, 0, sai) };
        // tangente do círculo (no referencial do ringue) → yaw do bicho no referencial do lutador
        const vx = f.dir * Math.sin(a), vz = Math.cos(a);
        p.noRingue.yaw = sai > 0.5 || entra < 0.5 ? 0 : Math.atan2(-vz * f.dir, vx * f.dir);
      } else if (u > 0.35 && u < 1.9) emPe(p, sino(u, 0.35, 1.0), 1.0);
      break;
    }
    case 'rato': {                                              // careta horrível
      sentar(p, fase(u, 0.2, 0.4) * (1 - fase(u, 1.3, 1.5)), 0.1);
      const careta = fase(u, 0.4, 0.6) * (1 - fase(u, 1.15, 1.35));
      p.cabEscala = 1 + 1.6 * careta;
      p.cab.yaw = 0.35 * Math.sin(relogio * 28) * careta;
      p.cab.pitch = 0.1 * careta;
      p.cauda.abana = 0.6 * careta; p.cauda.freq = 20;
      break;
    }
  }
  return p;
}

// ── a apresentadora do round: atravessa a frente do ringue com a placa, para, senta e olha para a câmera ──
// u = segundos desde o começo da abertura (0 → DUR_APRESENTADORA). Devolve a pose do quadrúpede com
// x/z no referencial do ringue e yaw (0 = andando para +X; −π/2 = de frente para a câmera).
export function poseApresentadora(u, relogio = 0, perna = 0.5) {
  const p = base();
  const ANDA = 5.4, Z = 1.9;
  p.z = Z; p.yaw = 0; p.cauda.abana = 0.4; p.cauda.freq = 8;
  if (u < 1.5) { p.x = lerp(-ANDA, 0, u / 1.5); trote(p, u * 14, 0.45); }
  else if (u < 3.3) {
    p.x = 0;
    p.yaw = -Math.PI / 2 * fase(u, 1.5, 1.8) * (1 - fase(u, 3.0, 3.3));
    sentar(p, fase(u, 1.8, 2.1) * (1 - fase(u, 2.7, 3.0)), perna);
    p.cab.yaw = 0.25 * Math.sin(relogio * 2.5) * sino(u, 1.8, 3.0);
    p.cauda.abana = 0.7; p.cauda.freq = 12;
  } else { p.x = lerp(0, ANDA, Math.min(1, (u - 3.3) / 1.4)); trote(p, u * 14, 0.45); }
  return p;
}

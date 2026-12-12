// Simulação do jogo (pura, sem DOM nem three.js): tudo em "espaço de pista".
//   s = distância percorrida ao longo da linha central (metros, sem dar a volta)
//   d = deslocamento lateral (metros, + = esquerda)
// O carro segue a curva sozinho; a força centrífuga (v²·κ) empurra para fora e
// o jogador compensa no volante. Acima da aderência, o carro escorrega.
import { PISTAS } from './pistas-dados.js';
import { construirPista, perfilVelocidade, valorEm, MEIA_LARGURA, ZEBRA, MURO_RUA } from './pista.js';

export const VMAX = 92;                     // m/s (~330 km/h): velocidade de referência (câmera, IA)
export const V_TETO = 105;                  // m/s: só para perfis de velocidade (não limita o carro)

// Motor e aerodinâmica: não há velocidade máxima fixa. O carro para de ganhar velocidade
// quando o arrasto (∝ v²) iguala a potência. Potência ~760 kW (V6 + MGU-K), 800 kg.
export const POTENCIA = 760e3, MASSA = 800;
const K_ARRASTO = POTENCIA / MASSA / Math.pow(340 / 3.6, 3);   // fator 1,0 → máxima ~340 km/h
// fator de arrasto por circuito: asa baixa nas pistas de reta longa, ar rarefeito no México
// (2.240 m de altitude), asa alta nas pistas travadas
export const ARRASTO = {
  'it-1922': 0.88, 'us-2023': 0.9, 'az-2016': 0.9, 'sa-2021': 0.92, 'mx-1962': 0.8, 'be-1925': 0.95, 'ca-1978': 0.95,
  'mc-1929': 1.15, 'sg-2008': 1.1, 'hu-1986': 1.08, 'nl-1948': 1.05, 'es-1991': 1.03,
};
export const VACUO_MAX = 0.12;              // colado no carro da frente: até 12% menos arrasto (~+15 km/h)
// 8ª marcha a 12.000 rpm: acima disso o limitador corta (só se chega lá no México ou no vácuo)
export const V_LIMITADOR = 100.5;           // m/s (~362 km/h)
export function velocidadeMaxima(pistaId, vacuo = 0) {
  return Math.min(V_LIMITADOR, Math.cbrt(POTENCIA / MASSA / (K_ARRASTO * (ARRASTO[pistaId] || 1) * (1 - vacuo))));
}
export const KMH = 3.6;
export const FAIXAS = [-4.5, 0, 4.5];
export const MURO_FORA = 30;                // barreira dos circuitos permanentes
export const DUR_LARGADA = 4.2, DUR_FINAL = 3.2;
export const LARGADA_ATRAS = 130;           // o jogador larga 130 m antes da linha (atrás do grid)
export const CORES = ['#f5f5f5', '#1e5bff', '#ff8a00', '#00a19c', '#14243e', '#6b7280', '#00d2be', '#7b2ff7', '#ffd400', '#2b4562', '#9bd000', '#ff4fa3'];

export const CONDICOES = {
  seca:  { nome: 'Pista seca',      aderencia: 30, ganho: 9,   vlat: 9,   freio: 36, acel: 13, pocas: null,  troca: 0.12 },
  chuva: { nome: 'Pista molhada',   aderencia: 20, ganho: 3.2, vlat: 7.5, freio: 24, acel: 11, pocas: [2.5, 4.5], troca: 0.15 },
  noite: { nome: 'Corrida noturna', aderencia: 30, ganho: 9,   vlat: 9,   freio: 36, acel: 13, pocas: null,  troca: 0.3 },
};

export const pistaPorId = id => PISTAS.find(p => p.id === id);

// maior ângulo que o volante pede: dá ~vlat m/s de deslocamento lateral em qualquer velocidade
export const psiMax = (v, c) => Math.min(0.5, c.vlat / Math.max(v, 1));

// dificuldade cresce ao longo do calendário
export function paramsEtapa(etapa) {
  const e = Math.max(0, Math.min(23, etapa - 1)) / 23;
  return {
    quota: Math.round(16 + 9 * e),
    tempo: 90,
    vcar: [0.48 + 0.08 * e, 0.70 + 0.08 * e],
    intervalo: [1.15 - 0.35 * e, 1.7 - 0.45 * e],
  };
}

const perfis = new Map();
function perfilIA(p, cond) {
  const chave = p.id + cond;
  if (!perfis.has(chave)) { const c = CONDICOES[cond]; perfis.set(chave, perfilVelocidade(p.k, VMAX * 0.92, c.aderencia * 0.85, 22, 9)); }
  return perfis.get(chave);
}

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ── criação ──
export function novaEtapa({ modo = 'campeonato', pistaId, pontos = 0 } = {}) {
  const dados = pistaPorId(pistaId) || PISTAS[0];
  const pr = paramsEtapa(dados.etapa);
  return montarGrid({
    v: 2, modo, pistaId: dados.id, etapa: dados.etapa, condicao: dados.condicao, rua: dados.rua,
    pontos, pontosEtapa: 0, quota: pr.quota - (dados.condicao === 'chuva' ? 3 : 0),   // chuva: menos aderência, cota menor
     tempo: pr.tempo, tempoMax: pr.tempo, passados: 0,
    s: -LARGADA_ATRAS, d: FAIXAS[1], vd: 0, psi: 0, derrapagem: 0, vel: 0, deriva: 0,
    cars: [], pocas: [], tSpawn: 0.4, tPoca: 3, seq: 0,
    estado: 'largada', tEstado: DUR_LARGADA, invul: 0, perdeControle: 0, flash: 0,
    relogio: 0, inicioVolta: 0, voltas: 0, melhorVolta: null, ultimaVolta: null,
    resultado: null, eventos: [],
    escudo: 100, emPenalidade: false, penalidade: 0, tEscudo: 0,
  });
}

export const pistaDo = j => construirPista(pistaPorId(j.pistaId));

// ── escudo virtual ──
// Cada batida gasta escudo; zerou → penalidade: o carro para e fica PENALIDADE_S parado
// (o piloto sai e joga o capacete), depois volta com o escudo cheio.
export const ESCUDO_MAX = 100, PENALIDADE_S = 5;
export function danoEscudo(j, x) {
  if (j.emPenalidade || x <= 0) return;
  j.escudo = Math.max(0, j.escudo - x);
  j.tEscudo = 0.8;
  j.eventos.push('escudo');
  if (j.escudo <= 0) { j.emPenalidade = true; j.penalidade = PENALIDADE_S; j.eventos.push('penalidade'); }
}
export const danoMuro = (v, psi) => 10 + 60 * Math.min(1, 3 * Math.abs(Math.sin(psi))) * Math.min(1, v / 60);
export const danoCarro = (vJogador, vCarro) => 25 + 0.4 * Math.abs(vJogador - vCarro);
// segundos já cumpridos parado (0 enquanto ainda está freando)
export const tempoParado = j => (j.emPenalidade && j.vel < 0.5 ? PENALIDADE_S - j.penalidade : 0);

// grid: o jogador larga em último, com carros enfileirados à frente
function montarGrid(j) {
  if (j.modo === 'solo') return j;          // corrida solo: pista vazia
  const pr = paramsEtapa(j.etapa);
  for (let i = 0; i < 6; i++) {
    const d = i % 2 ? FAIXAS[0] : FAIXAS[2];
    j.cars.push({ id: ++j.seq, s: -LARGADA_ATRAS + 18 + i * 18, d, td: d, f: rnd(...pr.vcar), vAtual: 0, cor: pick(CORES), passou: false, contou: false, bateu: false, troca: 2 + i * 0.5 });
  }
  return j;
}

// ── passo da simulação ──
// controles: { cima, baixo, esq, dir } (booleanos) ou volante analógico (-1..1, + = esquerda)
export function passo(j, dt, ctl = {}) {
  const p = pistaDo(j), c = CONDICOES[j.condicao], pr = paramsEtapa(j.etapa);
  const ev = j.eventos;

  if (j.estado === 'largada') {
    const antes = Math.ceil((j.tEstado - 1.2) / 0.6);
    j.tEstado -= dt;
    const depois = Math.ceil((j.tEstado - 1.2) / 0.6);
    if (depois !== antes && depois >= 0 && depois < 5) ev.push('luz');
    if (j.tEstado <= 0) { j.estado = 'corrida'; ev.push('largou'); }
  } else if (j.estado === 'final') {
    j.tEstado -= dt;
    if (j.tEstado <= 0) { j.estado = 'fim'; ev.push('fim'); }
  }
  if (j.estado === 'fim') return;

  const corre = j.estado === 'corrida';
  const anda = corre || j.estado === 'final';
  const pk = valorEm(p, p.k, j.s + 2);
  if (!Number.isFinite(j.psi)) j.psi = 0;   // saves antigos não tinham o ângulo
  if (!Number.isFinite(j.escudo)) { j.escudo = ESCUDO_MAX; j.emPenalidade = false; j.penalidade = 0; j.tEscudo = 0; }
  const penal = j.emPenalidade && j.estado !== 'final';

  // ── longitudinal ──
  // vácuo: carro na mesma faixa 5–60 m à frente tira ar do caminho
  j.vacuo = 0; j.limitador = false;
  for (const car of j.cars) {
    const gap = car.s - j.s;
    if (gap > 5 && gap < 60 && Math.abs(car.d - j.d) < 2.2) j.vacuo = Math.max(j.vacuo, VACUO_MAX * (1 - (gap - 5) / 55));
  }
  const arrasto = K_ARRASTO * (ARRASTO[j.pistaId] || 1) * (1 - j.vacuo) * j.vel * j.vel;
  let a;
  if (j.estado === 'final') a = -9;
  else if (!corre) a = 0;
  else if (penal) a = -30 - arrasto;                                       // penalidade: para sozinho
  else if (ctl.cima && j.perdeControle <= 0) {
    a = Math.min(c.acel, POTENCIA / (MASSA * Math.max(j.vel, 1))) - arrasto;   // tração em baixa, potência em alta
    j.limitador = j.vel >= V_LIMITADOR - 0.05;
    if (j.limitador) a = Math.min(a, 0);                                     // limitador de rotação na 8ª
  }
  else if (ctl.baixo) a = -c.freio - arrasto;
  else a = -1.5 - arrasto;                                                                       // freio-motor + ar
  j.vel = clamp(j.vel + a * dt, 0, 120);
  if (penal && j.vel < 0.5) {                                              // conta só parado
    j.vel = 0;
    j.penalidade -= dt;
    if (j.penalidade <= 0) {
      j.emPenalidade = false; j.penalidade = 0; j.escudo = ESCUDO_MAX; j.invul = 1.5; j.psi = 0;
      ev.push('escudoVolta');
    }
  }

  // ── lateral (coordenadas de Frenet) ──
  // psi = ângulo do carro em relação à tangente da pista (+ = apontando para a esquerda).
  // A pista "gira por baixo" do carro a v·κ; o carro só consegue girar até ω = aderência / v.
  // Rápido demais na curva → não acompanha o giro, psi cresce para fora e ele sai pela tangente.
  // em penalidade o volante é automático: encosta na lateral mais próxima (|d| → 6 m)
  const volante = penal ? clamp(((Math.sign(j.d) || 1) * 6 - j.d) * 0.4, -1, 1)
    : ctl.volante != null ? clamp(ctl.volante, -1, 1) : (ctl.esq ? 1 : 0) - (ctl.dir ? 1 : 0);
  const v = j.vel;
  const fora = Math.abs(j.d) > MEIA_LARGURA + ZEBRA;
  const ader = c.aderencia * (fora ? 0.5 : 1);
  const escala = clamp(1 - pk * j.d, 0.5, 2);               // trilha interna é mais curta que a externa
  const kLocal = pk / escala;
  const psiAlvo = (j.estado === 'final' ? 0 : volante) * psiMax(v, c) * (j.perdeControle > 0 ? 0.3 : 1);
  // giro pedido = seguir a curva + corrigir a direção; a correção só usa a aderência que sobra
  const omegaMax = ader / Math.max(v, 4), omegaCurva = v * kLocal;
  const sobra = Math.max(0, omegaMax - Math.abs(omegaCurva));
  const omega = clamp(omegaCurva + clamp(c.ganho * (psiAlvo - j.psi), -sobra, sobra), -omegaMax, omegaMax) * Math.min(1, v / 4);
  j.derrapagem = Math.max(0, (Math.abs(omegaCurva) - omegaMax) * v / ader);   // 0 = com aderência
  const sPonto = v * Math.cos(j.psi) / escala;
  j.psi = clamp(j.psi + (omega - pk * sPonto) * dt, -1.2, 1.2);
  j.vd = v * Math.sin(j.psi);
  j.deriva = 0;
  j.d += j.vd * dt;
  // pneu arrastando de lado: perde velocidade proporcional ao ângulo e ao excesso
  j.vel = Math.max(0, j.vel - (Math.abs(Math.sin(j.psi)) * v * (j.derrapagem > 0 ? 0.35 : 0.04) + Math.min(j.derrapagem, 2) * 6) * dt);
  if (fora && j.vel > 22) j.vel = Math.max(22, j.vel - 26 * dt);

  const muro = j.rua ? MURO_RUA : MURO_FORA;
  if (Math.abs(j.d) > muro - 1) {
    const lado = Math.sign(j.d);
    j.d = lado * (muro - 1.05);
    if (j.vel > 8 && j.invul <= 0 && Math.sign(j.psi) === lado) {
      // bate e ricocheteia: perde velocidade conforme o ângulo da batida
      const impacto = Math.abs(Math.sin(j.psi));
      danoEscudo(j, danoMuro(j.vel, j.psi));
      j.vel *= 0.85 - 0.5 * Math.min(1, impacto * 3); j.psi = -lado * 0.08;
      j.perdeControle = 0.5; j.flash = 0.3; j.invul = 0.6; ev.push('muro');
    } else if (Math.sign(j.psi) === lado) j.psi = -lado * 0.03;   // raspando: endireita
  }

  const sAntes = j.s;
  j.s += sPonto * dt;
  j.relogio += dt;
  if (Math.floor(j.s / p.L) > Math.floor(sAntes / p.L)) {
    if (j.voltas > 0) {   // a primeira passagem pela linha só abre a volta 1
      const t = j.relogio - j.inicioVolta;
      j.ultimaVolta = t; j.melhorVolta = j.melhorVolta == null ? t : Math.min(j.melhorVolta, t);
      ev.push('volta');
    }
    j.voltas++; j.inicioVolta = j.relogio;
  }
  if (j.invul > 0) j.invul -= dt;
  if (j.perdeControle > 0) j.perdeControle -= dt;
  if (j.flash > 0) j.flash -= dt;
  if (j.tEscudo > 0) j.tEscudo -= dt;
  const solo = j.modo === 'solo';
  if (corre && !solo) j.tempo -= dt;

  // ── tráfego ──
  const perfil = perfilIA(p, j.condicao);
  if (anda) {
    j.tSpawn -= dt;
    if (j.tSpawn <= 0 && j.vel > 15 && !solo) gerarCarro(j, pr);
    if (c.pocas) {
      j.tPoca -= dt;
      if (j.tPoca <= 0 && j.vel > 20) { j.pocas.push({ s: j.s + rnd(330, 420), d: rnd(-6, 6), r: rnd(1.6, 2.6), usada: false }); j.tPoca = rnd(...c.pocas); }
    }
  }

  // ordena por s para o "não atravessar o carro da frente"
  j.cars.sort((a, b) => a.s - b.s);
  for (let i = 0; i < j.cars.length; i++) {
    const car = j.cars[i];
    let v = valorEm(p, perfil, car.s) * car.f;
    for (let k = i + 1; k < j.cars.length; k++) {   // carro da frente na mesma faixa
      const o = j.cars[k];
      if (o.s - car.s > 28) break;
      if (Math.abs(o.d - car.d) < 2.4 && o.vAtual < v) {
        // preso atrás de um mais lento: tenta a faixa vizinha livre, senão acompanha
        const livre = car.troca <= 0 && FAIXAS.find(l => Math.abs(l - car.td) > 1 && Math.abs(l - car.td) < 5
          && !j.cars.some(x => x !== car && Math.abs(x.s - car.s) < 22 && Math.abs(x.td - l) < 2.4)
          && !(Math.abs(j.s - car.s) < 12 && Math.abs(j.d - l) < 2.4)
          && !fechaTudo(j, car, l));
        if (livre != null && livre !== false) { car.td = livre; car.troca = 2.5; }
        else v = Math.min(v, o.vAtual * 0.98);
      }
    }
    car.vAtual = v;
    car.s += v * dt;
    if (c.troca && car.troca <= 0 && car.s - j.s > 120 && Math.random() < c.troca * dt) {
      const op = FAIXAS.filter(l => Math.abs(l - car.td) < 5 && Math.abs(l - car.td) > 1 && !fechaTudo(j, car, l));
      if (op.length) { car.td = pick(op); car.troca = 3; }
    }
    if (car.troca > 0) car.troca -= dt;
    car.d += clamp(car.td - car.d, -3 * dt, 3 * dt);

    const rel = car.s - j.s;
    if (!car.passou && rel < -3) {
      car.passou = true;
      if (!car.bateu && corre) { car.contou = true; j.passados++; j.pontos += 10; j.pontosEtapa += 10; ev.push('passou'); }
    } else if (car.passou && rel > 3) {                       // ele te ultrapassou de volta
      car.passou = false;
      if (car.contou && corre) { car.contou = false; j.passados = Math.max(0, j.passados - 1); j.pontos -= 10; j.pontosEtapa -= 10; ev.push('perdeu'); }
    }
    if (!car.bateu && j.estado !== 'final' && !j.emPenalidade && j.invul <= 0 && Math.abs(rel) < 4.8 && Math.abs(car.d - j.d) < 1.9) {
      danoEscudo(j, danoCarro(j.vel, v));
      car.bateu = true; j.invul = 1.3; j.perdeControle = 0.7; j.flash = 0.35;
      j.vel = Math.min(j.vel, v * 0.45); j.psi = clamp(j.psi + (j.d >= car.d ? 1 : -1) * 0.18, -1.2, 1.2);
      ev.push('bateu');
    }
  }
  j.cars = j.cars.filter(car => car.s - j.s > -150 && car.s - j.s < 800);

  for (const po of j.pocas) {
    if (!po.usada && j.estado !== 'final' && !j.emPenalidade && j.invul <= 0 && Math.abs(po.s - j.s) < po.r + 2 && Math.abs(po.d - j.d) < po.r + 0.8) {
      po.usada = true; j.psi = clamp(j.psi + (Math.random() < 0.5 ? -1 : 1) * rnd(0.1, 0.16), -1.2, 1.2); j.perdeControle = Math.max(j.perdeControle, 0.35); j.vel *= 0.9; ev.push('poca');
    }
  }
  j.pocas = j.pocas.filter(po => po.s - j.s > -40);

  if (corre && !solo) {
    if (j.passados >= j.quota) terminar(j, true);
    else if (j.tempo <= 0) { j.tempo = 0; terminar(j, false); }
  }
}

function terminar(j, venceu) {
  if (venceu) { j.pontos += 50; j.pontosEtapa += 50; }
  j.resultado = { venceu };
  j.estado = 'final'; j.tEstado = DUR_FINAL;
  j.eventos.push(venceu ? 'venceu' : 'perdeu-etapa');
}

// o carro indo para a faixa l deixaria as 3 faixas tapadas naquele trecho?
function fechaTudo(j, car, l) {
  const ocup = new Set([FAIXAS.indexOf(l)]);
  for (const x of j.cars) if (x !== car && Math.abs(x.s - car.s) < 35) ocup.add(FAIXAS.reduce((m, f, i) => (Math.abs(f - x.td) < Math.abs(FAIXAS[m] - x.td) ? i : m), 0));
  return ocup.size >= 3;
}

function faixaLivre(j, d, s) {
  const perto = j.cars.filter(c => Math.abs(c.s - s) < 70);
  const bloqueadas = FAIXAS.filter(l => Math.abs(l - d) > 1 && perto.some(c => Math.abs(c.td - l) < 1));
  return !perto.some(c => Math.abs(c.td - d) < 1) && bloqueadas.length < 2;
}

function gerarCarro(j, pr) {
  if (j.cars.filter(c => c.s > j.s).length >= 8) { j.tSpawn = 0.4; return; }
  const d = pick(FAIXAS), s = j.s + rnd(240, 290);
  if (!faixaLivre(j, d, s)) { j.tSpawn = 0.15; return; }
  j.cars.push({ id: ++j.seq, s, d, td: d, f: rnd(...pr.vcar), vAtual: 0, cor: pick(CORES), passou: false, contou: false, bateu: false, troca: 0 });
  j.tSpawn = rnd(...pr.intervalo);
}

// ── salvar / restaurar ──
export function instantaneo(j) { return JSON.parse(JSON.stringify({ ...j, eventos: [] })); }
export function restaurar(o) {
  if (!o || o.v !== 2 || !pistaPorId(o.pistaId) || !Array.isArray(o.cars)) return null;
  for (const k of ['s', 'd', 'vel', 'tempo', 'quota', 'passados', 'pontos']) if (!Number.isFinite(o[k])) return null;
  return { ...o, eventos: [] };
}

// ── guia da corrida solo: próxima curva, velocidade recomendada e ponto de frenagem ──
const perfisGuia = new Map();
function perfilGuia(p, cond) {
  const chave = p.id + cond;
  if (!perfisGuia.has(chave)) { const c = CONDICOES[cond]; perfisGuia.set(chave, perfilVelocidade(p.k, V_TETO, c.aderencia * 0.92, c.freio * 0.8, c.acel)); }
  return perfisGuia.get(chave);
}
const CURVA = 0.006;   // raio < ~170 m conta como curva
export function proximaCurva(j) {
  const p = pistaDo(j), c = CONDICOES[j.condicao], perfil = perfilGuia(p, j.condicao);
  let inicio = null;
  for (let x = 0; x <= 450; x += 2) {
    const k = valorEm(p, p.k, j.s + x);
    if (Math.abs(k) > CURVA) { inicio = x; break; }
  }
  if (inicio == null) return null;
  // percorre a curva: velocidade mínima e para que lado ela vira (soma da curvatura)
  let vMin = Infinity, soma = 0, x = inicio;
  for (; x < inicio + 400; x += 2) {
    const k = valorEm(p, p.k, j.s + x);
    if (Math.abs(k) < CURVA * 0.7 && x > inicio + 20) break;
    soma += k; vMin = Math.min(vMin, valorEm(p, perfil, j.s + x));
  }
  const dist = Math.max(0, inicio);
  // ponto de frenagem: a esta distância, a velocidade atual só dá para perder com frenagem firme
  const vPodeTer = Math.sqrt(vMin * vMin + 2 * c.freio * 0.8 * dist);
  return { dist, vMin, lado: soma > 0 ? 'esq' : 'dir', frear: j.vel > vPodeTer + 1, acima: j.vel > vMin * 1.02 };
}

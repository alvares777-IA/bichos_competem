// Luta no ringue (pura, sem three.js nem DOM — testável no Node).
// Visão lateral 2,5D: cada lutador anda no eixo x do ringue (−R … R), pula em y e sempre encara o outro.
// 3 rounds de 2 min; vence a luta quem ganhar 2. Força começa em 100% a cada round.
// O poder (barra de energia cheia) transforma o corredor no bicho de quatro, que faz o golpe especial
// e volta a ser bípede. PODERES[id] descreve cada um; um bicho novo precisa de uma entrada aqui
// (e da pose em luta-poses.js) para lutar.
//
// controles por lutador: { esq, dir, cima, baixo, golpe, poder } (booleanos; golpe, poder e cima
// valem na borda — segurar não repete).
// l.eventos: sons a tocar e avisos ('round', 'lutem', 'ko', 'tempo', 'fimLuta'…), esvaziado por quem chama.
// l.fx: efeitos visuais instantâneos ({ tipo, x, y }) para o render, esvaziado por quem chama.
// Treino (novaLuta({ treino: true })): sem relógio nem rounds; a força volta sozinha depois de 2 s
// sem apanhar (e enche de novo depois de um nocaute); o poder pode ficar sempre carregado; l.treino
// guarda as opções (boneco: 'parado' | 'defende' | 'pula' | 'luta', ou 'jogador' no treino a 2) e,
// em l.treino.s[i], as estatísticas do dano que cada lutador causou.

import { CORREDORES, corredorPorId } from './corredores.js';

export const R = 3.4;                 // meia largura útil do ringue (centro do lutador)
export const TEMPO_ROUND = 120, TEMPO_MORTE_SUBITA = 30, ROUNDS = 3;
export const RECARGA = 6;             // segundos para encher a energia do poder
const G = 22, PULO = 8, VEL = 3.2, SEP = 0.75;
const DUR_FIM_ROUND = 3.6;
// abertura do round: no treino é curta; na luta, a apresentadora atravessa o ringue com a placa (luta-poses.js)
export const DUR_APRESENTADORA = 4.8;
const durIntro = l => (l.treino ? 2.2 : DUR_APRESENTADORA);
const sorteiaApresentadora = () => CORREDORES[Math.floor(Math.random() * CORREDORES.length)].id;
const VOZ = { cavalo: 'relincho', elefante: 'barridoCurto', rato: 'guincho', camelo: 'mastigar', urso: 'nham', esquilo: 'guincho', cachorro: 'latido', gato: 'miado' };

// golpes por sequência de teclas (frente/trás relativos a quem o lutador encara), gastando energia:
//   ↓ → + soco = arremesso (o objeto do bicho: corredores.js → arremesso)
//   → → + soco = investida (corre e soca)          ↓ ↑ + chute = mortal (chute de baixo para cima)
// O computador pede direto com ctl.seq = 'arremesso' | 'investida' | 'mortal'.
export const ESPECIAIS = {
  arremesso: { custo: 35, dur: 0.6, botao: 'golpe', seq: ['baixo', 'frente'] },
  investida: { custo: 25, dur: 0.6, botao: 'golpe', seq: ['frente', 'frente'] },
  mortal:    { custo: 25, dur: 0.75, botao: 'chute', seq: ['baixo', 'cima'] },
};
const JANELA_SEQ = 0.6;                // as teclas da sequência precisam vir em até 0,6 s
const GOLPE = { dur: 0.38, acerto: 0.14, alcance: 1.15, dano: 4 };
// chutes: 'chute' (em pé, alcance maior), 'voadora' (no ar, a defesa só tira 2/3),
// 'rasteira' (↓ + chute: passa pela defesa e derruba, mas quem está no ar escapa)
export const CHUTES = {
  chute:    { dur: 0.5,  acerto: [0.2, 0.2],  alcance: 1.45, dano: 6, def: 0,       empurra: 3,   atordoa: 0.4,  dy: 1.0 },
  voadora:  { dur: 0.7,  acerto: [0.08, 0.4], alcance: 1.4,  dano: 7, def: 1 / 3,   empurra: 3.5, atordoa: 0.45, dy: 1.5 },
  rasteira: { dur: 0.55, acerto: [0.22, 0.22], alcance: 1.5, dano: 5, def: 1,       empurra: 1,   sobe: 3.5,     baixo: true },
};
const DEF_PODER = 1 / 3;               // defesa: o poder tira só um terço

const cruzou = (t0, t1, x) => t0 < x && t1 >= x;
const sinal = x => (x < 0 ? -1 : 1);

function novoLutador(i, id) {
  return {
    i, id, x: i ? 1.8 : -1.8, y: 0, vx: 0, vy: 0, dir: i ? -1 : 1,
    forca: 100, energia: 30, estado: 'livre', t: 0, dur: 0,
    defendendo: false, semPerna: 0, assustado: 0, achatado: 0, invul: 0,
    bicho: false, oculto: false, escala: 1, anim: 0, braco: 0, andando: 0,
    p: null,                           // memória do poder em andamento
    prev: {}, hist: [],                // hist: direções apertadas (sequências)
  };
}

const novasStats = () => ({ ultimo: 0, fonte: '', seq: 0, tSeq: 9, maior: 0, total: 0, golpes: 0 });
// treino: false, true (contra o boneco) ou 'dois' (2 jogadores treinando)
export function novaLuta({ bichoA, bichoB, arenaId = null, cpu = false, tempoRound = TEMPO_ROUND, treino = false } = {}) {
  const l = {
    treino: treino ? { boneco: treino === 'dois' ? 'jogador' : 'parado', poderInfinito: true, s: [novasStats(), novasStats()] } : null,
    lut: [novoLutador(0, bichoA), novoLutador(1, bichoB)],
    arenaId, cpu, tempoRound,
    round: 1, rounds: [], morteSubita: false,
    fase: 'intro', tFase: 0, tempo: tempoRound,
    vencedorRound: null, vencedor: undefined, motivo: null,
    efeitos: [], fx: [], eventos: [], ia: [{}, {}],
    relogio: 0, tremor: 0, dano: [0, 0], seq: 0,
    apresentadora: treino ? null : sorteiaApresentadora(),
  };
  l.eventos.push('round');
  return l;
}

const NOME_ESP = atk => (atk.esp === 'arremesso' ? corredorPorId(atk.id)?.arremesso?.nome || 'arremesso' : atk.esp);
export const vitorias = (l, i) => l.rounds.filter(r => r === i).length;
const REGENERA = 2, REGEN_VEL = 35;     // treino: depois de 2 s sem apanhar, a força volta a 35%/s

// toda força tirada passa por aqui (placar de dano e estatísticas do treino)
function tirarForca(l, alvo, atkI, d, origem = null) {
  d = Math.min(alvo.forca, d);
  if (d <= 0) return 0;
  alvo.forca -= d; l.dano[atkI] += d; alvo.semDano = 0;
  alvo.energia = Math.min(100, alvo.energia + d * 0.8);
  const T = l.treino;
  if (T) {
    const atk = origem?.esp ? { ...l.lut[atkI], estado: origem.estado, esp: origem.esp } : l.lut[atkI], S = T.s[atkI];
    const fonte = atk.estado === 'poder' ? (corredorPorId(atk.id)?.poder.nome || 'poder') : atk.estado === 'golpe' ? 'soco' : atk.estado === 'chute' ? atk.chute : atk.estado === 'especial' ? NOME_ESP(atk) : S.fonte || 'poder';
    if (S.tSeq > 1.2) { S.seq = 0; S.golpes = 0; }               // sequência: golpes com menos de 1,2 s entre eles
    if (S.tSeq > 0.3 || fonte !== S.fonte) { S.golpes++; S.ultimo = 0; }
    S.ultimo += d; S.seq += d; S.total += d; S.tSeq = 0; S.fonte = fonte;
    S.maior = Math.max(S.maior, S.seq);
  }
  return d;
}


function prepararRound(l) {
  const ids = l.lut.map(f => f.id);
  l.lut = [novoLutador(0, ids[0]), novoLutador(1, ids[1])];
  l.efeitos.length = 0;
  l.fase = 'intro'; l.tFase = 0; l.vencedorRound = null; l.motivo = null;
  l.tempo = l.morteSubita ? TEMPO_MORTE_SUBITA : l.tempoRound;
  if (!l.treino) l.apresentadora = sorteiaApresentadora();
  l.eventos.push('round');
}

// ── dano ──
// devolve 'acertou', 'defendeu', 'resistiu' (estava no meio do próprio poder) ou false (não pegou)
function ferir(l, alvo, atk, dano, { empurra = 0, sobe = 0, atordoa = 0.35, def = DEF_PODER, golpe = false, passaDefesa = false } = {}) {
  if (alvo.oculto || alvo.estado === 'ko' || l.fase !== 'luta') return false;
  if (golpe && (alvo.invul > 0 || alvo.estado === 'poder' || alvo.estado === 'caido')) return false;
  const tirar = d => tirarForca(l, alvo, atk.i, d, atk);
  if (alvo.estado === 'poder') { tirar(dano * 0.5); return 'resistiu'; }
  const defendeu = !passaDefesa && alvo.defendendo && alvo.estado === 'livre' && alvo.y < 0.05;
  if (defendeu) {
    tirar(dano * def);
    alvo.vx = atk.dir * empurra * 0.35;
    l.eventos.push('defesa');
    l.fx.push({ tipo: 'faisca', x: alvo.x - atk.dir * 0.3, y: alvo.y + 1.3, cor: 'defesa' });
    return 'defendeu';
  }
  tirar(dano);
  alvo.p = null; alvo.bicho = false; alvo.escala = 1;
  if (sobe > 0 || alvo.forca <= 0) {
    alvo.estado = 'voando'; alvo.t = 0;
    alvo.vy = Math.max(sobe, alvo.forca <= 0 ? 5 : 0); alvo.vx = atk.dir * Math.max(empurra, alvo.forca <= 0 ? 3 : 0);
    alvo.y = Math.max(alvo.y, 0.01);
  } else {
    alvo.estado = 'atingido'; alvo.t = 0; alvo.dur = atordoa;
    alvo.vx = atk.dir * empurra;
  }
  alvo.defendendo = false;
  l.tremor = Math.max(l.tremor, Math.min(0.5, dano / 30));
  l.fx.push({ tipo: 'faisca', x: alvo.x - atk.dir * 0.25, y: alvo.y + 1.2 });
  return 'acertou';
}
// dano contínuo (jato, ciclone): não reinicia o estado a cada quadro
function ferirAos(l, alvo, atk, dps, dt, empurra) {
  if (alvo.oculto || alvo.estado === 'ko' || l.fase !== 'luta') return false;
  const defendeu = alvo.defendendo && alvo.estado === 'livre' && alvo.y < 0.05;
  tirarForca(l, alvo, atk.i, dps * dt * (defendeu ? DEF_PODER : alvo.estado === 'poder' ? 0.5 : 1));
  if (alvo.estado === 'poder') return 'resistiu';
  alvo.vx = atk.dir * empurra * (defendeu ? 0.25 : 1);
  if (!defendeu && alvo.estado !== 'voando' && alvo.estado !== 'girando') {
    alvo.p = null; alvo.bicho = false; alvo.escala = 1;
    if (alvo.estado !== 'atingido') { alvo.estado = 'atingido'; alvo.t = 0; }
    alvo.dur = Math.max(alvo.dur, alvo.t + 0.25);
    alvo.defendendo = false;
  }
  if (alvo.forca <= 0 && alvo.estado !== 'voando') { alvo.estado = 'voando'; alvo.t = 0; alvo.vy = 5; alvo.vx = atk.dir * 3; alvo.y = Math.max(alvo.y, 0.01); }
  return defendeu ? 'defendeu' : 'acertou';
}

// ── poderes ── dur = duração; alcance = [mín, máx] para o computador saber quando usar;
// passo(l, f, o, t0, t1, dt) roda a cada quadro com o tempo do poder indo de t0 a t1.
export const PODERES = {
  elefante: {
    dur: 1.9, alcance: [0.5, 4.6], sons: [[0.25, 'barridoCurto']],
    passo(l, f, o, t0, t1, dt) {
      if (cruzou(t0, t1, 0.5)) { l.eventos.push('jato'); l.efeitos.push({ tipo: 'jato', dono: f.i, t: 0, dur: 1.0, id: ++l.seq }); }
      if (t1 > 0.5 && t1 < 1.5) {
        const dx = (o.x - f.x) * f.dir;
        if (dx > 0.2 && dx < 5.2 && o.y < 1.8) {
          const r = ferirAos(l, o, f, 15, dt, 5.5);
          if (r && !f.p.molhou) { f.p.molhou = true; l.eventos.push('soco'); }
        }
      }
    },
  },
  esquilo: {
    dur: 1.7, alcance: [1.2, 5.5], sons: [[0.25, 'guincho']],
    passo(l, f, o, t0, t1) {
      for (const ts of [0.55, 0.85, 1.15]) if (cruzou(t0, t1, ts)) {
        const dist = Math.abs(o.x - f.x);
        l.efeitos.push({ tipo: 'noz', dono: f.i, x: f.x + f.dir * 0.45, y: 0.75, vx: f.dir * Math.max(3.5, Math.min(9, dist * 1.35 + 1.5)), vy: 3.6, t: 0, id: ++l.seq });
        l.eventos.push('cuspe');
      }
    },
  },
  cachorro: {
    dur: 1.5, alcance: [0.4, 4.2], sons: [[0.2, 'latido']],
    passo(l, f, o, t0, t1) {
      const dx = Math.abs(o.x - f.x);
      if (t1 > 0.3 && t1 < 0.95 && !f.p.mordeu) {
        f.vx = dx > 0.95 ? f.dir * 9 : 0;
        if (dx <= 0.95 || t1 >= 0.9) {
          f.p.mordeu = true; f.vx = 0;
          if (dx <= 1.05 && o.y < 0.6) {
            l.eventos.push('mordida');
            const r = ferir(l, o, f, 14, { empurra: 1.5, atordoa: 0.6 });
            if (r === 'acertou' && !o.semPerna && o.forca > 0) {
              o.semPerna = 5;
              l.efeitos.push({ tipo: 'perna', dono: o.i, x: o.x, y: 0.5, vx: f.dir * 2.2, vy: 6, rot: 0, t: 0, dur: 5, id: ++l.seq });
              l.eventos.push('ploc');
            }
          } else l.eventos.push('whoosh');
        }
      } else if (t1 >= 0.95 && t1 < 1.25) f.vx = -f.dir * 2.5;
      else f.vx = 0;
    },
  },
  gato: {
    dur: 2.3, alcance: [0, 6.8], sons: [[0.2, 'miado']],
    passo(l, f, o, t0, t1, dt) {
      f.vx = 0;
      if (cruzou(t0, t1, 0.3)) { l.eventos.push('cavar'); l.efeitos.push({ tipo: 'buraco', x: f.x, t: 0, dur: 2.6, id: ++l.seq }); }
      if (t1 > 0.3 && t1 < 0.8 && Math.random() < dt * 30) l.fx.push({ tipo: 'terra', x: f.x, y: 0.05 });
      if (cruzou(t0, t1, 0.8)) f.oculto = true;
      if (t1 > 0.8 && t1 < 1.45) {                                       // anda por baixo da lona até o adversário
        const d = o.x - f.x; f.x += Math.sign(d) * Math.min(Math.abs(d), 7 * dt);
      }
      if (cruzou(t0, t1, 1.45)) {
        f.oculto = false; f.vy = 7; f.y = 0.01;
        l.efeitos.push({ tipo: 'buraco', x: f.x, t: 0, dur: 1.6, id: ++l.seq });
        for (let k = 0; k < 6; k++) l.fx.push({ tipo: 'terra', x: f.x, y: 0.05 });
        if (Math.abs(o.x - f.x) < 0.9 && o.y < 0.3) {
          l.eventos.push('bote');
          const r = ferir(l, o, f, 18, { empurra: 1.2, sobe: 9 });
          if (r === 'acertou') l.eventos.push('soco');
        } else l.eventos.push('whoosh');
      }
    },
  },
  camelo: {
    dur: 1.7, alcance: [0.3, 2.0], sons: [[0.25, 'pigarro']],
    passo(l, f, o, t0, t1) {
      f.vx = 0;
      if (cruzou(t0, t1, 0.7)) {
        if (Math.abs(o.x - f.x) < 2.1 && o.y < 1.2) {
          const r = ferir(l, o, f, 16, { empurra: 8, sobe: 6.5 });
          l.eventos.push(r === 'acertou' ? 'arremesso' : 'soco');
        } else l.eventos.push('whoosh');
      }
    },
  },
  urso: {
    dur: 1.9, alcance: [0.3, 2.6], sons: [[0.25, 'rugido']],
    passo(l, f, o, t0, t1) {
      if (cruzou(t0, t1, 0.3)) l.eventos.push('crescer');
      f.escala = 1 + 0.8 * Math.min(1, Math.max(0, (t1 - 0.3) / 0.6)) * (1 - Math.min(1, Math.max(0, (t1 - 1.5) / 0.3)));
      f.vx = t1 > 0.9 && t1 < 1.2 && Math.abs(o.x - f.x) > 1.4 ? f.dir * 3 : 0;
      if (cruzou(t0, t1, 1.2)) {
        if (Math.abs(o.x - f.x) < 2.0 && o.y < 1.6) {
          const r = ferir(l, o, f, 20, { empurra: 2, atordoa: 0.9 });
          l.eventos.push('soco', 'queda');
          if (r === 'acertou') o.achatado = 0.9;
          l.tremor = 0.6;
        } else { l.eventos.push('queda'); l.tremor = 0.3; }
      }
    },
  },
  cavalo: {
    dur: 2.5, alcance: [0.3, 3.0], sons: [[0.2, 'relincho']],
    passo(l, f, o, t0, t1, dt) {
      f.vx = 0;
      if (cruzou(t0, t1, 0.35)) {
        l.eventos.push('galope', 'ciclone');
        if (Math.abs(o.x - f.x) < 3.2 && !o.oculto && o.estado !== 'ko') {
          const defendeu = o.defendendo && o.estado === 'livre' && o.y < 0.05;
          if (defendeu || o.estado === 'poder') ferir(l, o, f, 15, { empurra: 2 });
          else { f.p.preso = true; o.p = null; o.bicho = false; o.escala = 1; o.estado = 'girando'; o.t = 0; o.defendendo = false; }
        }
        f.p.alvoX = o.x;
        l.efeitos.push({ tipo: 'ciclone', dono: f.i, x: o.x, t: 0, dur: 1.6, id: ++l.seq });
      }
      if (f.p.preso && o.estado === 'girando') {
        if (t1 < 1.9) {
          o.vx = 0; o.vy = 0; o.x += (f.p.alvoX - o.x) * Math.min(1, dt * 8);
          o.y += (1.5 - o.y) * Math.min(1, dt * 3);
          tirarForca(l, o, f.i, 10 * dt);
          if (Math.random() < dt * 20) l.fx.push({ tipo: 'poeira', x: o.x, y: 0.1 });
        } else {
          o.estado = 'voando'; o.t = 0; o.vx = f.dir * 4.5; o.vy = 2; f.p.preso = false;
        }
      }
    },
  },
  rato: {
    dur: 1.6, alcance: [0.3, 5.0], sons: [[0.25, 'guincho']],
    passo(l, f, o, t0, t1) {
      f.vx = 0;
      if (cruzou(t0, t1, 0.4)) l.eventos.push('careta');
      if (cruzou(t0, t1, 0.7) && Math.abs(o.x - f.x) < 5.2) {
        const r = ferir(l, o, f, 8, { empurra: 1, atordoa: 0.25 });
        if (r === 'acertou') { o.assustado = 3; l.eventos.push('susto'); }
        else if (r === 'defendeu') o.assustado = 1.5;
      }
    },
  },
};

// ── um quadro ──
export function passoLuta(l, dt, ctlA = {}, ctlB = {}) {
  if (dt <= 0) return;
  l.relogio += dt; l.tFase += dt;
  l.tremor = Math.max(0, l.tremor - dt);
  const ctl = [ctlA, ctlB];

  if (l.fase === 'intro' && cruzou(l.tFase - dt, l.tFase, durIntro(l) - 0.6)) l.eventos.push('lutem', 'gongo');
  if (l.fase === 'intro' && l.apresentadora && cruzou(l.tFase - dt, l.tFase, 2.0)) l.eventos.push(VOZ[l.apresentadora] || 'puf');
  if (l.fase === 'intro' && l.tFase >= durIntro(l)) { l.fase = 'luta'; l.tFase = 0; }
  const lutando = l.fase === 'luta';
  if (lutando && !l.treino) l.tempo = Math.max(0, l.tempo - dt);
  if (l.treino) for (const S of l.treino.s) S.tSeq += dt;

  for (const f of l.lut) {
    const o = l.lut[1 - f.i], c = lutando ? ctl[f.i] : {};
    const borda = k => !!c[k] && !f.prev[k];
    // histórico das direções (para as sequências)
    const agora = l.relogio;
    for (const [k, nome] of [['dir', f.dir > 0 ? 'frente' : 'tras'], ['esq', f.dir > 0 ? 'tras' : 'frente'], ['cima', 'cima'], ['baixo', 'baixo']]) {
      if (borda(k)) { f.hist.push({ d: nome, t: agora }); if (f.hist.length > 6) f.hist.shift(); }
    }
    const fezSeq = seq => {
      const h = f.hist.filter(e => agora - e.t <= JANELA_SEQ);
      return h.length >= seq.length && seq.every((d, k) => h[h.length - seq.length + k].d === d);
    };
    const especial = botao => {
      for (const [nome, E] of Object.entries(ESPECIAIS)) {
        if (E.botao !== botao || f.energia < E.custo) continue;
        if (c.seq === nome || fezSeq(E.seq)) return nome;
      }
      return null;
    };
    const t0 = f.t; f.t += dt;
    f.invul = Math.max(0, f.invul - dt);
    f.semPerna = Math.max(0, f.semPerna - dt);
    f.assustado = Math.max(0, f.assustado - dt);
    f.achatado = Math.max(0, f.achatado - dt);
    if (f.energia < 100 && f.estado !== 'poder') f.energia = Math.min(100, f.energia + (lutando ? 100 / RECARGA * dt : 0));
    if (l.treino && lutando) {
      f.semDano = (f.semDano ?? 0) + dt;
      if (f.semDano > REGENERA && f.forca > 0) f.forca = Math.min(100, f.forca + REGEN_VEL * dt);
      if (f.forca <= 0 && f.estado === 'livre') { f.forca = 100; l.eventos.push('restaurado'); }   // zerou no meio do próprio poder
      if (l.treino.poderInfinito && f.estado !== 'poder' && (f.i === 0 || l.treino.boneco === 'luta' || l.treino.boneco === 'jogador')) f.energia = 100;
    }
    const noChao = f.y <= 0 && f.vy <= 0;

    if (f.estado === 'livre') {
      if (noChao && Math.abs(o.x - f.x) > 0.05) f.dir = sinal(o.x - f.x);
      f.defendendo = !!c.baixo && noChao && f.assustado <= 0;
      let mov = (c.dir ? 1 : 0) - (c.esq ? 1 : 0);
      if (f.assustado > 0 && !mov) mov = -f.dir * 0.4;                    // assustado: vai recuando sozinho
      const vel = f.semPerna > 0 ? 1.5 : f.assustado > 0 ? 2 : VEL;
      const alvoVx = f.defendendo ? 0 : mov * vel * (mov * f.dir < 0 ? 0.8 : 1);
      f.vx += (alvoVx - f.vx) * Math.min(1, dt * (noChao ? 18 : 5));
      f.andando = noChao && Math.abs(f.vx) > 0.3 ? f.vx * f.dir : 0;
      f.anim += dt * Math.abs(f.vx) * 3;
      if (borda('cima') && noChao && f.semPerna <= 0 && !f.defendendo) { f.vy = PULO; f.y = 0.001; l.eventos.push('whoosh'); }
      if (f.assustado <= 0) {
        if (borda('poder') && f.energia >= 100 && PODERES[f.id]) {
          f.estado = 'poder'; f.t = 0; f.energia = 0; f.p = { molhou: false }; f.defendendo = false; f.vx = 0;
        } else if ((borda('golpe') && (f.esp = especial('golpe'))) || (borda('chute') && f.semPerna <= 0 && (f.esp = especial('chute')))) {
          const E = ESPECIAIS[f.esp];
          f.estado = 'especial'; f.t = 0; f.energia -= E.custo; f.acertou = false; f.defendendo = false; f.hist.length = 0;
          l.eventos.push('whoosh');
          if (f.esp === 'mortal') { f.vy = Math.max(f.vy, f.y > 0.01 ? 4 : 7.5); f.y = Math.max(f.y, 0.001); f.vx = f.dir * 1.5; }
        } else if (borda('golpe')) {
          f.estado = 'golpe'; f.t = 0; f.braco ^= 1; f.defendendo = false; l.eventos.push('whoosh');
        } else if (borda('chute') && f.semPerna <= 0) {                     // com uma perna só não dá para chutar
          f.chute = !noChao ? 'voadora' : c.baixo ? 'rasteira' : 'chute';
          f.estado = 'chute'; f.t = 0; f.acertou = false; f.defendendo = false; l.eventos.push('whoosh');
          if (f.chute === 'voadora') { f.vx = f.dir * 4.5; f.vy = Math.max(f.vy, 1.5); }
          else if (f.chute === 'rasteira') f.vx = f.dir * 2.5;
        }
      }
    } else if (f.estado === 'golpe') {
      f.vx *= Math.max(0, 1 - dt * 10);
      if (cruzou(t0, f.t, GOLPE.acerto) && Math.abs(o.x - f.x) < GOLPE.alcance && Math.abs(o.y - f.y) < 1.0) {
        const r = ferir(l, o, f, GOLPE.dano, { empurra: 1.8, atordoa: 0.3, def: 0, golpe: true });
        if (r === 'acertou' || r === 'resistiu') l.eventos.push('soco');
      }
      if (f.t >= GOLPE.dur) { f.estado = 'livre'; f.t = 0; }
    } else if (f.estado === 'especial') {
      const E = ESPECIAIS[f.esp], dx = Math.abs(o.x - f.x);
      if (f.esp === 'arremesso') {
        f.vx *= Math.max(0, 1 - dt * 10);
        if (cruzou(t0, f.t, 0.25)) {
          const obj = corredorPorId(f.id)?.arremesso?.obj || 'noz';
          l.efeitos.push({ tipo: 'arremesso', obj, dono: f.i, x: f.x + f.dir * 0.5, y: f.y + 1.3, vx: f.dir * 9, t: 0, dur: 1.2, id: ++l.seq });
        }
      } else if (f.esp === 'investida') {
        f.vx = f.t < 0.4 && !f.acertou && dx > 0.8 ? f.dir * 8.5 : f.vx * Math.max(0, 1 - dt * 10);
        if (!f.acertou && f.t > 0.08 && f.t < 0.45 && dx < 1.0 && Math.abs(o.y - f.y) < 1.0) {
          f.acertou = true; f.vx = 0;
          const r = ferir(l, o, f, 8, { empurra: 4, atordoa: 0.5, def: 1 / 3, golpe: true });
          if (r) l.eventos.push('soco');
        }
      } else if (f.esp === 'mortal') {
        if (!f.acertou && f.t > 0.05 && f.t < 0.4 && dx < 1.35 && o.y - f.y < 1.6 && o.y - f.y > -1.8) {
          f.acertou = true;
          const r = ferir(l, o, f, 9, { empurra: 1.5, sobe: 7, def: 1 / 3, golpe: true });
          if (r) l.eventos.push('chute');
        }
      }
      const fim = f.esp === 'mortal' ? (f.t > 0.2 && f.y <= 0 && f.vy <= 0) || f.t > 1.4 : f.t >= E.dur;
      if (fim) { f.estado = 'livre'; f.t = 0; }
    } else if (f.estado === 'chute') {
      const K = CHUTES[f.chute];
      if (f.chute !== 'voadora') f.vx *= Math.max(0, 1 - dt * 8);
      if (!f.acertou && f.t >= K.acerto[0] && t0 <= K.acerto[1] && Math.abs(o.x - f.x) < K.alcance) {
        const alcanca = K.baixo ? o.y < 0.15 : Math.abs(o.y - f.y) < K.dy;
        if (alcanca) {
          f.acertou = true;
          const r = ferir(l, o, f, K.dano, { empurra: K.empurra, atordoa: K.atordoa, sobe: K.sobe || 0, def: K.def, golpe: true, passaDefesa: !!K.baixo });
          if (r === 'acertou' || r === 'resistiu') l.eventos.push('chute');
        }
      }
      const fim = f.chute === 'voadora' ? (noChao && f.t > 0.1) || f.t > 1.2 : f.t >= K.dur;
      if (fim) { f.estado = 'livre'; f.t = 0; }
    } else if (f.estado === 'poder') {
      const P = PODERES[f.id];
      const vira = 0.2, volta = P.dur - 0.25;
      if (cruzou(t0, f.t, vira)) { f.bicho = true; l.eventos.push('puf'); }
      for (const [ts, som] of P.sons || []) if (cruzou(t0, f.t, ts)) l.eventos.push(som);
      P.passo(l, f, o, t0, f.t, dt);
      if (cruzou(t0, f.t, volta)) { f.bicho = false; f.oculto = false; l.eventos.push('puf'); }
      if (f.t >= P.dur) { f.estado = 'livre'; f.t = 0; f.p = null; f.bicho = false; f.oculto = false; f.escala = 1; }
    } else if (f.estado === 'atingido') {
      f.vx *= Math.max(0, 1 - dt * 5);
      if (f.t >= f.dur) { f.estado = 'livre'; f.t = 0; }
    } else if (f.estado === 'voando') {
      if (noChao && f.t > 0.05) {
        f.vy = 0; f.y = 0; l.eventos.push('queda'); l.tremor = Math.max(l.tremor, 0.25);
        for (let k = 0; k < 4; k++) l.fx.push({ tipo: 'poeira', x: f.x, y: 0.05 });
        if (f.forca <= 0 && !l.treino) { f.estado = 'ko'; f.t = 0; }
        else if (f.forca <= 0) { f.estado = 'caido'; f.t = 0; f.dur = 1.4; }        // treino: cai e levanta com a força cheia
        else { f.estado = 'caido'; f.t = 0; f.dur = 0.8; }
      }
    } else if (f.estado === 'caido') {
      f.vx *= Math.max(0, 1 - dt * 8);
      if (f.t >= f.dur) {
        f.estado = 'livre'; f.t = 0; f.invul = 0.6;
        if (f.forca <= 0) { f.forca = 100; l.eventos.push('restaurado'); l.fx.push({ tipo: 'puf', x: f.x, y: 0.8 }); }
      }
    } else if (f.estado === 'girando') {
      // o ciclone do cavalo segura (PODERES.cavalo); se o cavalo foi interrompido, cai
      if (o.estado !== 'poder' || !o.p?.preso) { f.estado = 'voando'; f.t = 0; f.vy = 0; }
    } else if (f.estado === 'ko') {
      f.vx *= Math.max(0, 1 - dt * 6);
    }

    // física
    if (f.estado !== 'girando') {
      if (!f.oculto && (f.y > 0 || f.vy > 0)) { f.vy -= G * dt; }
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.y < 0) { f.y = 0; if (f.vy < 0) f.vy = 0; }
    }
    if (Math.abs(f.x) > R) {                                             // cordas
      f.x = sinal(f.x) * R;
      if (f.estado === 'voando' && Math.abs(f.vx) > 1) { f.vx = -f.vx * 0.35; l.eventos.push('corda'); }
      else f.vx = 0;
    }
    f.prev = { ...c };
  }

  // não se atravessam no chão
  const [a, b] = l.lut;
  if (!a.oculto && !b.oculto && Math.abs(a.y - b.y) < 1.2 && a.estado !== 'girando' && b.estado !== 'girando') {
    const d = b.x - a.x, s = d === 0 ? (a.dir > 0 ? 1 : -1) : sinal(d);
    if (Math.abs(d) < SEP) {
      const empurra = (SEP - Math.abs(d)) / 2;
      a.x -= s * empurra; b.x += s * empurra;
      for (const f of l.lut) if (Math.abs(f.x) > R) { f.x = sinal(f.x) * R; l.lut[1 - f.i].x = f.x - sinal(f.x) * SEP; }   // encurralado nas cordas
    }
  }

  atualizarEfeitos(l, dt);

  // fim do round (no treino não há)
  if (l.fase === 'luta' && !l.treino) {
    const caiu = l.lut.filter(f => f.forca <= 0);
    if (caiu.length || l.tempo <= 0) {
      let venc = null;
      if (caiu.length === 1) venc = 1 - caiu[0].i;
      else if (!caiu.length) { const d = a.forca - b.forca; venc = Math.abs(d) < 0.5 ? null : d > 0 ? 0 : 1; }
      l.motivo = caiu.length ? 'ko' : 'tempo';
      l.vencedorRound = venc; l.rounds.push(venc);
      l.fase = 'fimRound'; l.tFase = 0;
      l.eventos.push(caiu.length ? 'ko' : 'tempo');
    }
  } else if (l.fase === 'fimRound') {
    for (const f of l.lut) {
      if (f.forca <= 0 && f.estado !== 'ko' && f.estado !== 'voando' && f.estado !== 'girando') {   // nocauteado no meio do próprio poder
        Object.assign(f, { estado: 'voando', t: 0, vy: 5, vx: -f.dir * 2, y: Math.max(f.y, 0.01), bicho: false, oculto: false, escala: 1, p: null });
      }
      if (f.i === l.vencedorRound && f.estado === 'livre' && f.y <= 0) { f.estado = 'vitoria'; f.t = 0; f.vx = 0; }
      if (f.estado === 'poder' && f.t > 0.3 && l.tFase > 1.2) { f.estado = 'livre'; f.bicho = false; f.oculto = false; f.escala = 1; f.p = null; }
    }
    if (l.tFase >= DUR_FIM_ROUND) {
      const v0 = vitorias(l, 0), v1 = vitorias(l, 1);
      let fim = false;
      if (v0 >= 2 || v1 >= 2) { fim = true; l.vencedor = v0 > v1 ? 0 : 1; }
      else if (l.morteSubita) { fim = true; l.vencedor = l.vencedorRound; }
      else if (l.round >= ROUNDS) {
        if (v0 !== v1) { fim = true; l.vencedor = v0 > v1 ? 0 : 1; }
        else l.morteSubita = true;
      }
      if (fim) { l.fase = 'fim'; l.tFase = 0; l.eventos.push('fimLuta'); }
      else { l.round++; prepararRound(l); }
    }
  }
}

function atualizarEfeitos(l, dt) {
  for (const e of l.efeitos) {
    e.t += dt;
    if (e.tipo === 'noz') {
      e.vy -= 12 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
      const o = l.lut[1 - e.dono];
      let explode = false;
      if (!o.oculto && Math.abs(o.x - e.x) < 0.45 && e.y > o.y - 0.1 && e.y < o.y + 1.8) {
        explode = true;
        ferir(l, o, { i: e.dono, dir: sinal(e.vx) }, 6, { empurra: 2.5, atordoa: 0.4 });
      } else if (e.y <= 0) {
        explode = true;
        if (Math.abs(o.x - e.x) < 0.8 && o.y < 0.3) ferir(l, o, { i: e.dono, dir: sinal(e.vx) }, 3, { empurra: 1.5, atordoa: 0.25 });
      } else if (Math.abs(e.x) > R + 0.6) explode = true;
      if (explode) { e.morto = true; l.eventos.push('explosao'); l.fx.push({ tipo: 'explosao', x: e.x, y: Math.max(0.1, e.y) }); l.tremor = Math.max(l.tremor, 0.2); }
    } else if (e.tipo === 'arremesso') {                           // objeto atirado (sequência ↓ → + soco)
      e.x += e.vx * dt;
      const o = l.lut[1 - e.dono];
      if (!o.oculto && Math.abs(o.x - e.x) < 0.45 && e.y > o.y - 0.1 && e.y < o.y + 1.8) {
        e.morto = true;
        const r = ferir(l, o, { i: e.dono, dir: sinal(e.vx), estado: 'especial', esp: 'arremesso' }, 7, { empurra: 2.5, atordoa: 0.4 });
        if (r) { l.eventos.push(e.obj === 'agua' ? 'esguicho' : 'soco'); l.fx.push({ tipo: e.obj === 'agua' ? 'agua' : 'faisca', x: e.x, y: e.y }); }
      } else if (Math.abs(e.x) > R + 0.6) e.morto = true;
    } else if (e.tipo === 'perna') {
      if (e.y > 0 || e.vy > 0) { e.vy -= G * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.rot += dt * 12; if (Math.abs(e.x) > R + 0.3) { e.x = sinal(e.x) * (R + 0.3); e.vx = -e.vx * 0.3; } }
      if (e.y < 0) { e.y = 0; e.vy = 0; e.rot = Math.PI / 2; }
      const dono = l.lut[e.dono];
      if (dono.semPerna <= 0 || l.fase === 'intro') { e.morto = true; l.fx.push({ tipo: 'puf', x: dono.x, y: 0.4 }); l.eventos.push('puf'); }
    } else if (e.tipo === 'jato') {
      if (l.lut[e.dono].estado !== 'poder') e.morto = true;
    } else if (e.tipo === 'ciclone') {
      const dono = l.lut[e.dono];
      if (dono.p?.preso) e.x = l.lut[1 - e.dono].x;
    }
    if (e.dur && e.t >= e.dur) e.morto = true;
  }
  if (l.efeitos.some(e => e.morto)) l.efeitos = l.efeitos.filter(e => !e.morto);
}

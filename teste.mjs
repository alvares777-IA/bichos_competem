// Teste headless: roda a simulação de todas as pistas com o piloto automático,
// confere que cada etapa é completável no tempo e que salvar/restaurar funciona.
//   node teste.mjs            (todas as pistas)
//   node teste.mjs mc-1929    (uma pista)
import { PISTAS } from './src/pistas-dados.js';
import { construirPista, MEIA_LARGURA } from './src/pista.js';
import { novaEtapa, passo, instantaneo, restaurar, pistaDo } from './src/simulacao.js';
import { bot } from './src/bot.js';

// sorteios reproduzíveis (mulberry32): o resultado do teste não depende de sorte
let semente = 12345;
Math.random = () => { semente |= 0; semente = (semente + 0x6d2b79f5) | 0; let x = Math.imul(semente ^ (semente >>> 15), 1 | semente); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

let falhas = 0;
const ok = (cond, msg) => { if (!cond) { console.log('  FALHOU  ' + msg); falhas++; } return cond; };

function rodar(j, ate, dt = 1 / 60) {
  let n = 0, batidas = 0, muros = 0;
  while (n++ < 60 * 400 && j.estado !== 'fim' && !(ate && ate(j))) {
    passo(j, dt, bot(j));
    for (const e of j.eventos) { if (e === 'bateu') batidas++; if (e === 'muro') muros++; }
    j.eventos.length = 0;
  }
  return { batidas, muros };
}

const filtro = process.argv[2];
const lista = PISTAS.filter(p => !filtro || p.id === filtro);
console.log('pista     etapa  raio  quota  resultado              tempo restante  batidas muros  volta');
for (const d of lista) {
  const p = construirPista(d);
  ok(p.raioMin > MEIA_LARGURA, `${d.id}: raio mínimo ${p.raioMin.toFixed(1)} m dobra o asfalto`);
  let venceu = 0, folga = [], bat = 0, mur = 0, volta = null;
  const R = 6;
  for (let r = 0; r < R; r++) {
    const j = novaEtapa({ modo: 'livre', pistaId: d.id });
    const { batidas, muros } = rodar(j);
    if (j.resultado?.venceu) { venceu++; folga.push(j.tempo); }
    bat += batidas; mur += muros;
    if (j.melhorVolta) volta = Math.min(volta ?? 1e9, j.melhorVolta);
    ok(Number.isFinite(j.s) && Number.isFinite(j.d), `${d.id}: estado numérico inválido`);
  }
  const f = folga.length ? (folga.reduce((a, b) => a + b, 0) / folga.length).toFixed(1) + 's' : '-';
  console.log(`${d.id.padEnd(9)} ${String(d.etapa).padStart(3)}  ${construirPista(d).raioMin.toFixed(1).padStart(5)}  ${String(novaEtapa({ pistaId: d.id }).quota).padStart(4)}   venceu ${venceu}/${R}             ${f.padStart(6)}        ${String(bat).padStart(4)}  ${String(mur).padStart(4)}   ${volta ? volta.toFixed(1) + 's' : '-'}`);
  ok(venceu >= 2, `${d.id}: o piloto automático venceu só ${venceu}/${R}`);
}

// saída pela tangente: chegar rápido demais numa curva fechada leva o carro para fora
{
  // curva fechada com reta antes (a chicane de Monza não serve: a 1ª perna vira para o outro lado)
  const pistaId = 'it-1922', p = construirPista(PISTAS.find(d => d.id === pistaId));
  const retaAntes = i => { for (let k = 12; k <= 60; k++) if (Math.abs(p.k[(i - k + p.n) % p.n]) > 0.004) return false; return true; };
  let iCurva = -1;
  for (let i = 0; i < p.n; i++) if (Math.abs(p.k[i]) > 0.015 && retaAntes(i) && (iCurva < 0 || Math.abs(p.k[i]) > Math.abs(p.k[iCurva]))) iCurva = i;
  ok(iCurva >= 0, 'tangente: achou uma curva com reta antes');
  const lado = -Math.sign(p.k[iCurva]);                     // lado de fora da curva
  function teste(vel, ctl) {
    const j = novaEtapa({ modo: 'livre', pistaId });
    Object.assign(j, { estado: 'corrida', cars: [], s: iCurva * 2 - 60, d: 0, vel, psi: 0 });
    let maxFora = 0, psiFora = 0;
    for (let k = 0; k < 60 * 3; k++) {
      passo(j, 1 / 60, typeof ctl === 'function' ? ctl(j) : ctl);
      maxFora = Math.max(maxFora, j.d * lado); psiFora = Math.max(psiFora, j.psi * lado);
    }
    return { maxFora, psiFora };
  }
  const rapido = teste(80, { cima: true });
  ok(rapido.maxFora > 8.9, `tangente: a 290 km/h sem frear o carro sai da pista (foi até ${rapido.maxFora.toFixed(1)} m)`);
  ok(rapido.psiFora > 0.1, `tangente: o carro aponta para fora da curva (psi ${rapido.psiFora.toFixed(2)})`);
  const esterçando = teste(80, { cima: true, volante: -lado });
  ok(esterçando.maxFora > 8.9, 'tangente: esterçar sem frear não segura o carro acima do limite');
  const vCerta = Math.sqrt(30 * 0.85 / Math.abs(p.k[iCurva]));
  const devagar = teste(vCerta, {});
  ok(devagar.maxFora < 3, `tangente: na velocidade certa (${(vCerta * 3.6).toFixed(0)} km/h) fica na pista (${devagar.maxFora.toFixed(1)} m)`);
  console.log(`tangente: rápido ${rapido.maxFora.toFixed(1)} m / psi ${rapido.psiFora.toFixed(2)} · esterçando ${esterçando.maxFora.toFixed(1)} m · velocidade certa ${devagar.maxFora.toFixed(1)} m`);
}

// velocidade máxima vem de potência × arrasto (sem teto artificial)
{
  const maxima = pistaId => {
    const j = novaEtapa({ modo: 'solo', pistaId }), L = pistaDo(j).L;
    let max = 0;
    for (let n = 0; j.s < 1.5 * L && n < 60 * 300; n++) { passo(j, 1 / 60, bot(j)); j.eventos.length = 0; max = Math.max(max, j.vel); }
    return max * 3.6;
  };
  const vegas = maxima('us-2023'), monaco = maxima('mc-1929'), mexico = maxima('mx-1962');
  console.log(`máximas: Las Vegas ${vegas.toFixed(0)} · Mônaco ${monaco.toFixed(0)} · México ${mexico.toFixed(0)} km/h`);
  ok(vegas > 340, `Las Vegas passa de 340 km/h (${vegas.toFixed(0)})`);
  ok(monaco < 310, `Mônaco fica abaixo de 310 km/h (${monaco.toFixed(0)})`);
  ok(mexico > vegas && mexico <= 362.5, `México (ar rarefeito) é o mais rápido e para no limitador (${mexico.toFixed(0)})`);
}

// escudo virtual e penalidade
{
  const { danoEscudo, danoCarro, danoMuro, tempoParado, PENALIDADE_S } = await import('./src/simulacao.js');
  const { posePiloto } = await import('./src/piloto.js');
  const j = novaEtapa({ modo: 'livre', pistaId: 'us-2023' });
  Object.assign(j, { estado: 'corrida', cars: [], vel: 60, s: 500, d: 0 });
  const d1 = danoCarro(60, 30);
  ok(d1 >= 30 && d1 <= 45, `batida em carro tira ${d1.toFixed(0)}% (30–45)`);
  ok(danoMuro(60, 0.05) < 25 && danoMuro(80, 0.6) > 60, `muro: raspão ${danoMuro(60, 0.05).toFixed(0)}% · de frente ${danoMuro(80, 0.6).toFixed(0)}%`);
  for (let k = 0; k < 3; k++) danoEscudo(j, d1);
  ok(j.escudo === 0 && j.emPenalidade && j.eventos.includes('penalidade'), '3 batidas zeram o escudo e dão penalidade');
  j.eventos.length = 0;
  // um carro parado no caminho não pode bater durante a penalidade
  j.cars.push({ id: 99, s: j.s + 30, d: 0, td: 0, f: 0.01, vAtual: 0, cor: '#fff', passou: false, contou: false, bateu: false, troca: 9 });
  const tempo0 = j.tempo;
  let t = 0, parou = null, voltou = null, bateu = false;
  while (t < 15 && voltou == null) {
    passo(j, 1 / 60, { cima: true, dir: true });          // controles ignorados na penalidade
    t += 1 / 60;
    if (parou == null && j.vel === 0) parou = t;
    if (j.eventos.includes('bateu')) bateu = true;
    if (j.eventos.includes('escudoVolta')) voltou = t;
    j.eventos.length = 0;
    if (Math.abs(t - (parou ?? 99) - 2.5) < 1 / 120) {    // salvar no meio da penalidade e continuar do save
      const r = restaurar(JSON.parse(JSON.stringify(instantaneo(j))));
      ok(r.emPenalidade && Math.abs(tempoParado(r) - 2.5) < 0.05, 'save no meio da penalidade guarda o tempo cumprido');
    }
  }
  ok(parou != null && parou < 3, `o carro para sozinho (${parou?.toFixed(1)} s)`);
  ok(voltou != null && Math.abs(voltou - parou - PENALIDADE_S) < 0.1, `fica ${(voltou - parou).toFixed(2)} s parado e volta`);
  ok(j.escudo === 100 && !j.emPenalidade, 'volta com o escudo cheio');
  ok(Math.abs(j.d) > 5, `encostou na lateral (d = ${j.d.toFixed(1)} m)`);
  ok(!bateu, 'sem colisão durante a penalidade');
  ok(j.tempo < tempo0 - 5, 'o relógio da etapa continua correndo');
  // animação do piloto
  const P = posePiloto;
  ok(P(0).sentado && P(5).sentado, 'piloto sentado no início e no fim');
  ok(P(1.2).z > 0.8 && P(1.2).y > 0.9, 'em 1,2 s está fora do carro, em pé');
  ok(P(2.0).capacete.onde === 'mao', 'em 2,0 s está com o capacete na mão');
  ok(P(3.3).capacete.onde === 'chao', 'em 3,3 s o capacete está no chão');
  ok(P(4.5).capacete.onde === 'cabeca', 'em 4,5 s o capacete está de volta na cabeça');
  ok(P(4.0).capacete.onde === 'mao' && P(4.0).olhar === 1, 'em 4,0 s encara o jogador com o capacete na mão, antes de recolocar');
  ok([3.0, 3.4, 4.5, 4.9].every(t => P(t).olhar === 0), 'só olha para o jogador na pausa antes de pôr o capacete');
  // apresentação dos corredores: bípede acena, vira o bicho de quatro (show), volta e encara o jogador
  const { poseApresentacao, T_VIRA, T_VOLTA } = await import('./src/piloto.js');
  const { poseBicho, SONS, DUR_SHOW } = await import('./src/show.js');
  const { CORREDORES } = await import('./src/corredores.js');
  ok(CORREDORES.length === 8 && new Set(CORREDORES.map(c => c.id)).size === 8, '8 corredores distintos');
  const dif = (a, q) => Math.max(Math.abs(q.y - a.y), Math.abs(q.cabeca - a.cabeca), ...q.bracos.map((b, i) => Math.abs(b.frente - a.bracos[i].frente) + Math.abs(b.abre - a.bracos[i].abre) + Math.abs(b.cotovelo - a.bracos[i].cotovelo)));
  let pior = 0;
  for (let t = 0; t < T_VIRA; t += 1 / 600) pior = Math.max(pior, dif(poseApresentacao(t, t), poseApresentacao(t + 1 / 600, t + 1 / 600)));
  ok(pior < 0.08, `bípede anda e acena sem saltos (${pior.toFixed(3)})`);
  ok(poseApresentacao(T_VOLTA + 0.3, 0).olhar === 1, 'depois do show volta a bípede encarando o jogador');
  const ang = (x, y) => { const d = Math.abs(x - y) % (2 * Math.PI); return Math.min(d, 2 * Math.PI - d); };   // volta inteira (pirueta, mortal) não é salto
  const difQ = (a, q) => Math.max(Math.abs(q.x - a.x), Math.abs(q.y - a.y), Math.abs(q.z - a.z), ang(q.yaw, a.yaw), ang(q.pitch, a.pitch), ang(q.roll, a.roll),
    Math.abs(q.cab.yaw - a.cab.yaw), Math.abs(q.cab.pitch - a.cab.pitch), ...q.pernas.map((g, i) => Math.abs(g.coxa - a.pernas[i].coxa)));
  for (const c of CORREDORES) {
    let pq = 0, quando = 0;
    for (let u = 0; u < DUR_SHOW; u += 1 / 600) { const d = difQ(poseBicho(c.id, u), poseBicho(c.id, u + 1 / 600)); if (d > pq) { pq = d; quando = u; } }
    ok(pq < 0.12, `show do ${c.especie.toLowerCase()} (${c.nome}) sem saltos (${pq.toFixed(3)} em ${quando.toFixed(2)} s)`);
    const fim = poseBicho(c.id, DUR_SHOW);
    ok(Math.hypot(fim.x, fim.z) < 0.5 && Math.abs(fim.y) < 0.3, `${c.nome} termina o show perto de onde começou`);
    ok((SONS[c.id] || []).length >= 2 && SONS[c.id].every(([t]) => t >= 0 && t < DUR_SHOW), `${c.nome} tem sons dentro do show`);
  }
  ok(SONS.camelo.some(([, n]) => n === 'cuspe-tela'), 'o camelo cospe na tela');
}

// salvar no meio e restaurar
{
  const j = novaEtapa({ modo: 'campeonato', pistaId: 'br-1940', pontos: 120 });
  rodar(j, x => x.passados >= 5);
  const json = JSON.stringify(instantaneo(j));
  const r = restaurar(JSON.parse(json));
  ok(r && r.passados === j.passados && r.pontos === j.pontos && r.s === j.s && r.cars.length === j.cars.length, 'restaura a corrida salva');
  rodar(r);
  ok(r.estado === 'fim', 'corrida restaurada vai até o fim');
  ok(restaurar({ v: 1 }) === null && restaurar(null) === null && restaurar({ v: 2, pistaId: 'xx' }) === null, 'rejeita save inválido');
}

console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);

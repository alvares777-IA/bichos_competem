// Teste headless da luta no ringue: computador × computador em todas as combinações de bichos,
// e golpes isolados (poder de cada bicho acerta, defesa reduz o dano, rounds e morte súbita).
//   node teste-luta.mjs
import { novaLuta, passoLuta, vitorias, PODERES, R } from './src/luta.js';
import { cpu, boneco } from './src/luta-ia.js';
import { CORREDORES } from './src/corredores.js';

let semente = 777;
Math.random = () => { semente |= 0; semente = (semente + 0x6d2b79f5) | 0; let x = Math.imul(semente ^ (semente >>> 15), 1 | semente); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

let falhas = 0;
const ok = (c, msg) => { if (!c) { console.log('  FALHOU  ' + msg); falhas++; } return c; };
const DT = 1 / 60;
const ids = CORREDORES.map(c => c.id);

ok(ids.every(id => PODERES[id]), 'todo corredor tem poder');

// 1) computador × computador: toda luta termina, força nunca negativa, no máximo 4 rounds
let duracoes = [], kos = 0, rounds = 0, poderes = 0;
for (const a of ids) for (const b of ids) {
  const l = novaLuta({ bichoA: a, bichoB: b, cpu: true });
  let n = 0, min = 100, fora = false;
  while (l.fase !== 'fim' && n++ < 60 * 60 * 9) {
    passoLuta(l, DT, cpu(l, 0, DT), cpu(l, 1, DT));
    for (const e of l.eventos) if (e === 'ko') kos++; else if (e === 'puf') poderes++;
    l.eventos.length = 0; l.fx.length = 0;
    for (const f of l.lut) { min = Math.min(min, f.forca); if (Math.abs(f.x) > R + 1e-6 || f.y < 0 || !Number.isFinite(f.x)) fora = true; }
  }
  ok(l.fase === 'fim', `${a} × ${b}: luta terminou (fase ${l.fase}, round ${l.round})`);
  ok(min >= 0, `${a} × ${b}: força nunca negativa (${min})`);
  ok(!fora, `${a} × ${b}: lutadores ficam no ringue`);
  ok(l.rounds.length >= 2 && l.rounds.length <= 4, `${a} × ${b}: ${l.rounds.length} rounds`);
  ok(l.vencedor === null || vitorias(l, l.vencedor) >= vitorias(l, 1 - l.vencedor), `${a} × ${b}: vencedor coerente`);
  duracoes.push(n * DT); rounds += l.rounds.length;
}
const media = duracoes.reduce((s, x) => s + x, 0) / duracoes.length;
console.log(`64 lutas · duração média ${media.toFixed(0)} s · ${(rounds / 64).toFixed(2)} rounds/luta · ${kos} KOs · ${poderes / 2} poderes`);
ok(kos > 64, 'a maioria dos rounds termina em KO (o computador luta de verdade)');

// 2) cada poder acerta um adversário parado à distância certa, e a defesa reduz o dano
function testarPoder(id, dist, defende, seg = 4) {
  const l = novaLuta({ bichoA: id, bichoB: 'urso' });
  l.fase = 'luta'; l.lut[0].x = -dist / 2; l.lut[1].x = dist / 2; l.lut[0].energia = 100;
  let n = 0;
  passoLuta(l, DT, { poder: true }, { baixo: defende });
  while (n++ < 60 * seg) { passoLuta(l, DT, {}, { baixo: defende }); l.eventos.length = 0; l.fx.length = 0; }
  return { dano: 100 - l.lut[1].forca, l };
}
for (const id of ids) {
  const P = PODERES[id], dist = Math.max(1.0, Math.min(2.4, P.alcance[1] * 0.6));
  const livre = testarPoder(id, dist, false), def = testarPoder(id, dist, true);
  ok(livre.dano >= 8, `${id}: poder acerta (${livre.dano.toFixed(1)}%)`);
  ok(def.dano < livre.dano * 0.6, `${id}: defesa reduz o dano (${def.dano.toFixed(1)}% × ${livre.dano.toFixed(1)}%)`);
  console.log(`  ${id.padEnd(9)} poder ${livre.dano.toFixed(1).padStart(5)}%  defendido ${def.dano.toFixed(1).padStart(5)}%`);
}
// efeitos especiais
{ const { l } = testarPoder('cachorro', 2, false, 1.5); ok(l.lut[1].semPerna > 0 || l.efeitos.some(e => e.tipo === 'perna'), 'cachorro arranca a perna'); }
{ const { l } = testarPoder('rato', 2, false, 1.2); ok(l.lut[1].assustado > 0, 'rato assusta'); }

// 3) golpe normal: tira 4%, defendido não tira nada
{
  const l = novaLuta({ bichoA: 'gato', bichoB: 'gato' }); l.fase = 'luta'; l.lut[0].x = -0.45; l.lut[1].x = 0.45;
  passoLuta(l, DT, { golpe: true }, {}); for (let k = 0; k < 40; k++) passoLuta(l, DT, {}, {});
  ok(Math.abs(l.lut[1].forca - 96) < 0.01, `golpe tira 4% (${l.lut[1].forca})`);
  const d = novaLuta({ bichoA: 'gato', bichoB: 'gato' }); d.fase = 'luta'; d.lut[0].x = -0.45; d.lut[1].x = 0.45;
  passoLuta(d, DT, { golpe: true }, { baixo: true }); for (let k = 0; k < 40; k++) passoLuta(d, DT, {}, { baixo: true });
  ok(d.lut[1].forca === 100, `golpe defendido não tira força (${d.lut[1].forca})`);
}

// 4) tempo esgotado: vence quem tem mais força; 1×1 com empate vai para a morte súbita
{
  const l = novaLuta({ bichoA: 'rato', bichoB: 'rato', tempoRound: 3 });
  const rodar = () => { let n = 0; const r = l.round; while (l.round === r && l.fase !== 'fim' && n++ < 60 * 20) { passoLuta(l, DT, {}, {}); l.eventos.length = 0; } };
  l.lut[1].forca = 50; rodar(); ok(l.rounds[0] === 0, 'round 1 por pontos para quem tem mais força');
  l.lut[0].forca = 40; rodar(); ok(l.rounds[1] === 1, 'round 2 para o outro');
  rodar(); ok(l.rounds[2] === null && l.morteSubita && l.fase !== 'fim', 'round 3 empatado → morte súbita');
  ok(l.tempo <= 30, 'morte súbita dura 30 s');
  l.lut[1].forca = 10; let n = 0; while (l.fase !== 'fim' && n++ < 60 * 40) { passoLuta(l, DT, {}, {}); l.eventos.length = 0; }
  ok(l.fase === 'fim' && l.vencedor === 0, 'morte súbita decide a luta');
}

// 4b) chutes: chute em pé alcança mais que o soco; rasteira passa pela defesa e derruba; pular escapa da rasteira; voadora no ar
{
  const montar = (dist, ctlB = {}) => { const l = novaLuta({ bichoA: 'gato', bichoB: 'urso' }); l.fase = 'luta'; l.lut[0].x = -dist / 2; l.lut[1].x = dist / 2; return l; };
  const rodar = (l, seg, c0, c1 = () => ({})) => { for (let k = 0; k < seg * 60; k++) { passoLuta(l, DT, c0(k), c1(k)); l.eventos.length = 0; l.fx.length = 0; } };
  let l = montar(1.35); rodar(l, 0.8, k => (k === 0 ? { golpe: true } : {}));
  ok(l.lut[1].forca === 100, 'soco não alcança a 1,35 m');
  l = montar(1.35); rodar(l, 0.8, k => (k === 0 ? { chute: true } : {}));
  ok(Math.abs(l.lut[1].forca - 94) < 0.01 && l.lut[0].estado === 'livre', `chute alcança a 1,35 m e tira 6% (${l.lut[1].forca})`);
  l = montar(1.0); rodar(l, 0.8, k => (k === 0 ? { chute: true } : {}), () => ({ baixo: true }));
  ok(l.lut[1].forca === 100, 'chute em pé defendido não tira nada');
  l = montar(1.0); rodar(l, 0.4, k => ({ baixo: true, chute: k === 0 }), () => ({ baixo: true }));
  ok(l.lut[1].forca < 100 && (l.lut[1].estado === 'voando' || l.lut[1].estado === 'caido'), `rasteira passa pela defesa e derruba (${l.lut[1].estado}, ${l.lut[1].forca})`);
  l = montar(1.0); rodar(l, 0.6, k => ({ baixo: k < 3, chute: k === 2 }), k => ({ cima: k === 0 }));
  ok(l.lut[1].forca === 100, 'pular escapa da rasteira');
  l = montar(1.8); rodar(l, 1.2, k => ({ cima: k === 0, chute: k === 10 }));
  ok(l.lut[1].forca < 100, `voadora acerta (${l.lut[1].forca})`);
  l = montar(1.0); l.lut[0].semPerna = 5; rodar(l, 0.6, k => ({ chute: k === 0 }));
  ok(l.lut[1].forca === 100 && l.lut[0].estado === 'livre', 'num pé só não dá para chutar');
}

// 4c) sequências de teclas: ↓ → + soco (arremesso), → → + soco (investida), ↓ ↑ + chute (mortal); gastam energia
{
  const montar = (dist, energia = 100) => { const l = novaLuta({ bichoA: 'cachorro', bichoB: 'urso' }); l.fase = 'luta'; l.lut[0].x = -dist / 2; l.lut[1].x = dist / 2; l.lut[0].energia = energia; return l; };
  // teclas em quadros: cada passo é { teclas } segurado por 3 quadros
  const tocar = (l, passos, depois = 1.5) => {
    for (const t of passos) for (let k = 0; k < 3; k++) { passoLuta(l, DT, t, {}); l.eventos.length = 0; l.fx.length = 0; }
    for (let k = 0; k < depois * 60; k++) { passoLuta(l, DT, {}, {}); l.eventos.length = 0; l.fx.length = 0; }
  };
  let l = montar(4);
  tocar(l, [{ baixo: true }, {}, { dir: true }, { dir: true, golpe: true }], 0);
  ok(l.lut[0].estado === 'especial' && l.lut[0].esp === 'arremesso' && l.lut[0].energia < 70, `↓ → + soco = arremesso (energia ${l.lut[0].energia.toFixed(0)})`);
  tocar(l, [], 1.5);
  ok(l.lut[1].forca < 100, `o osso voa e acerta a 4 m (${l.lut[1].forca.toFixed(0)}%)`);
  l = montar(2.6);
  tocar(l, [{ dir: true }, {}, { dir: true }, { dir: true, golpe: true }], 1.2);
  ok(l.lut[1].forca < 100 && l.lut[0].x > -1, `→ → + soco = investida, corre e acerta (${l.lut[1].forca.toFixed(0)}%)`);
  l = montar(1.0);
  tocar(l, [{ baixo: true }, {}, { cima: true }, { chute: true }], 1.5);
  ok(l.lut[1].forca < 100 && l.lut[0].esp === 'mortal', `↓ ↑ + chute = mortal (${l.lut[1].forca.toFixed(0)}%)`);
  l = montar(4, 10);
  tocar(l, [{ baixo: true }, {}, { dir: true }, { dir: true, golpe: true }], 0);
  ok(l.lut[0].estado === 'golpe', 'sem energia a sequência vira soco comum');
  l = montar(4);
  tocar(l, [{ baixo: true }, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, { dir: true }, { dir: true, golpe: true }], 0);
  ok(l.lut[0].estado !== 'especial', 'teclas devagar demais (mais de 0,6 s) não fazem a sequência');
}
// 4d) abertura do round com a apresentadora
{
  const l = novaLuta({ bichoA: 'gato', bichoB: 'rato' });
  ok(ids.includes(l.apresentadora), `round 1 apresentado por: ${l.apresentadora}`);
  let n = 0; while (l.fase === 'intro' && n++ < 600) { passoLuta(l, DT, {}, {}); l.eventos.length = 0; }
  ok(Math.abs(n * DT - 4.8) < 0.1, `a apresentação dura ~4,8 s (${(n * DT).toFixed(2)} s)`);
  ok(novaLuta({ bichoA: 'gato', bichoB: 'rato', treino: true }).apresentadora === null, 'no treino não há apresentadora');
}

// 5) treino: sem relógio nem rounds, força volta, poder sempre carregado, nocaute levanta com 100%
{
  const l = novaLuta({ bichoA: 'urso', bichoB: 'gato', treino: true });
  const rodar = (seg, c0 = () => ({})) => { for (let k = 0; k < seg * 60; k++) { passoLuta(l, DT, c0(), boneco(l, 1, DT)); l.eventos.length = 0; l.fx.length = 0; } };
  rodar(3);
  ok(l.fase === 'luta' && l.tempo === l.tempoRound, 'treino: o relógio não corre');
  ok(l.lut[0].energia === 100, 'treino: poder sempre carregado');
  l.lut[0].x = -0.8; l.lut[1].x = 0.8;
  let n = 0; rodar(0.1, () => (n++ === 0 ? { poder: true } : {}));
  rodar(2);
  ok(l.lut[1].forca < 100 && l.treino.s[0].ultimo > 15 && l.treino.s[0].fonte === 'Soco gigante', `treino: registra o golpe (${l.treino.s[0].ultimo.toFixed(1)}% · ${l.treino.s[0].fonte})`);
  rodar(6);
  ok(l.lut[1].forca === 100, `treino: a força volta sozinha (${l.lut[1].forca.toFixed(1)}%)`);
  l.lut[1].forca = 2; l.lut[1].semDano = 0; l.lut[0].x = l.lut[1].x - 0.6; n = 0;
  rodar(0.3, () => (n++ === 0 ? { golpe: true } : {}));
  ok(l.lut[1].estado === 'voando' || l.lut[1].estado === 'caido', `treino: zerar a força derruba o boneco (${l.lut[1].estado})`);
  rodar(4);
  ok(l.lut[1].forca > 90 && l.lut[1].estado === 'livre' && l.fase === 'luta' && !l.rounds.length, 'treino: levanta com a força cheia e não acaba o round');
  l.treino.boneco = 'defende'; rodar(0.5); l.lut[0].x = l.lut[1].x - 0.6; const f0 = l.lut[1].forca; n = 0;
  rodar(1, () => (n++ === 0 ? { golpe: true } : {}));
  ok(l.lut[1].forca >= f0, 'treino: boneco na guarda não perde força com soco');
}
{ // treino a 2: os dois com poder cheio, estatísticas de cada um
  const l = novaLuta({ bichoA: 'gato', bichoB: 'gato', treino: 'dois' });
  for (let k = 0; k < 180; k++) passoLuta(l, DT, {}, {});
  ok(l.treino.boneco === 'jogador' && l.lut[0].energia === 100 && l.lut[1].energia === 100, 'treino a 2: poder cheio para os dois');
  l.lut[0].x = -0.45; l.lut[1].x = 0.45;
  for (let k = 0; k < 30; k++) passoLuta(l, DT, {}, { golpe: k === 0 });
  ok(Math.abs(l.treino.s[1].total - 4) < 0.01 && l.treino.s[0].total === 0, `treino a 2: o soco do J2 conta para o J2 (${l.treino.s[1].total})`);
}

console.log(falhas ? `\n${falhas} falha(s)` : '\nluta: tudo certo');
process.exit(falhas ? 1 : 0);

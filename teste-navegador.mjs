// Teste de ponta a ponta no Chrome headless (protocolo de depuração): clica nos botões,
// aperta teclas e confere telas, HUD, salvamento e erros de console.
//   node teste-navegador.mjs  [caminho do chrome.exe]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CHROME = process.argv[2] || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(c => fs.existsSync(c));
if (!CHROME) { console.error('Chrome/Edge não encontrado; passe o caminho como argumento.'); process.exit(1); }
const PAGINA = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'index.html')).href + '?debug=1';
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'enduro-e2e-'));
const PORTA = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ['--headless=new', '--mute-audio', `--remote-debugging-port=${PORTA}`,   // sem som nos testes `--user-data-dir=${perfil}`, '--window-size=480,300',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });

const espera = ms => new Promise(r => setTimeout(r, ms));
let falhas = 0, seq = 0;
const ok = (c, msg) => { console.log((c ? '  ok      ' : '  FALHOU  ') + msg); if (!c) falhas++; };
const erros = [];

let alvo;
for (let i = 0; i < 60 && !alvo; i++) { await espera(200); try { alvo = (await (await fetch(`http://127.0.0.1:${PORTA}/json`)).json()).find(t => t.type === 'page'); } catch {} }
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise(r => (ws.onopen = r));
const pendentes = new Map();
ws.onmessage = m => {
  const d = JSON.parse(m.data);
  if (d.id && pendentes.has(d.id)) { pendentes.get(d.id)(d); pendentes.delete(d.id); }
  if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') erros.push(d.params.args.map(a => a.value ?? a.description).join(' '));
};
const cdp = (method, params = {}) => new Promise(r => { const id = ++seq; pendentes.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const avaliar = async expr => {
  const r = await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(expr + ' → ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  return r.result?.result?.value;
};
const visivel = id => avaliar(`!document.getElementById('${id}').hidden`);
const texto = sel => avaliar(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`);
const clicar = sel => avaliar(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.click(); return true; })()`);
const clicarTexto = t => avaliar(`(() => { const b = [...document.querySelectorAll('button')].find(b => !b.closest('[hidden]') && b.textContent.includes(${JSON.stringify(t)})); if (!b) return false; b.click(); return true; })()`);
const tecla = async (code, tipo) => cdp('Input.dispatchKeyEvent', { type: tipo, code, key: code === 'Escape' ? 'Escape' : code, windowsVirtualKeyCode: { ArrowUp: 38, Escape: 27, KeyP: 80 }[code] || 0 });
const esperarAte = async (expr, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await avaliar(expr)) return true; await espera(150); } return false; };
const navegar = async url => { await cdp('Page.navigate', { url }); await espera(400); await esperarAte('!!window.__enduro', 20000); };

await cdp('Runtime.enable'); await cdp('Page.enable');

try {
  console.log('apresentação dos corredores');
  await navegar(PAGINA);
  ok(await esperarAte(`__enduro.tela === 'corredores'`, 5000) && await visivel('corredores'), 'abre na apresentação dos corredores');
  ok(await avaliar(`document.querySelectorAll('#etiquetas .etiqueta').length`) === 8, '8 corredores com etiqueta');
  ok((await texto('#cAtual'))?.includes('aleatório'), 'sem escolha: corredor aleatório');
  ok(await clicarTexto('Caramelo'), 'clica no Caramelo');
  ok((await texto('#cNome'))?.includes('Caramelo') && await visivel('bEscolher'), `mostra quem está se apresentando: "${await texto('#cNome')}"`);
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1100, height: 650, deviceScaleFactor: 1, mobile: false });
  await espera(1200);
  const xy = await avaliar(`(() => { const r = document.querySelector('.etiqueta[data-id="esquilo"]').getBoundingClientRect(); return [r.x + r.width / 2, r.y - 60]; })()`);
  for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: xy[0], y: xy[1], button: 'left', clickCount: 1 });
  ok(await esperarAte(`document.getElementById('cNome').textContent.includes('Noz-Moscada')`, 3000), 'clicar no boneco 3D também o apresenta');
  await cdp('Emulation.clearDeviceMetricsOverride');
  await clicarTexto('Caramelo');
  await clicar('#bEscolher');
  ok(await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).config.corredor`) === 'cachorro', 'escolher grava o corredor');
  ok((await texto('#cAtual'))?.includes('Caramelo') && (await texto('#bEscolher'))?.includes('✓'), 'mostra o corredor escolhido');
  console.log('show de cada bicho (apresentação congelada no meio do show)');
  for (const [id, ta] of [['cavalo', 2.5], ['elefante', 4.3], ['rato', 4.0], ['camelo', 3.75], ['urso', 4.6], ['esquilo', 3.0], ['cachorro', 2.2], ['gato', 3.3]]) {
    await navegar(PAGINA + `&apres=${id}&ta=${ta}`);
    ok(await esperarAte(`document.getElementById('cFrase').textContent.includes('Vira ')`, 5000), `${id}: mostra o que ele faz quando vira bicho`);
    await espera(500);
  }
  const sons = ['puf', 'latido', 'ganido', 'relincho', 'bufo', 'galope', 'barrido', 'barridoCurto', 'pisao', 'esguicho', 'guincho', 'roer', 'mastigar', 'pigarro', 'cuspe', 'cuspe-tela', 'rugido', 'nham', 'gulp', 'boing', 'miado', 'bote', 'ronrono'];
  await avaliar(`${JSON.stringify(sons)}.forEach(n => __enduro.tocar(n)); true`);   // o Chrome do teste está mudo
  await espera(1500);
  ok(erros.length === 0, `shows sem erros de JavaScript${erros.length ? ': ' + erros.slice(0, 2).join(' | ') : ''}`);
  await navegar(PAGINA);
  await esperarAte(`__enduro.tela === 'corredores'`, 5000);
  const res = await avaliar(`(() => { const c = document.getElementById('cena'), d = Math.min(devicePixelRatio || 1, 2); return [c.width, c.height, Math.round(c.clientWidth * d), Math.round(c.clientHeight * d)]; })()`);
  ok(res[0] === res[2] && res[1] === res[3], `canvas já abre na resolução da tela, sem precisar redimensionar (${res[0]}×${res[1]} de ${res[2]}×${res[3]})`);
  await clicar('#bPalcoSair');

  console.log('menu');
  ok(await esperarAte(`__enduro.tela === 'menu'`, 3000) && await visivel('menu'), 'Ir para o menu abre o menu');
  ok((await texto('#bCorredores'))?.includes('Caramelo'), `menu mostra o corredor: "${await texto('#bCorredores')}"`);
  ok(!(await visivel('bContinuar')), 'sem save: botão Continuar escondido');

  console.log('campeonato: largada, aceleração e pausa');
  await clicar('#bCampeonato');
  ok(await esperarAte(`__enduro.tela === 'jogo'`), 'Novo campeonato entra na corrida');
  ok((await texto('#hGp'))?.includes('Austrália'), 'HUD mostra o GP da Austrália (etapa 1)');
  ok(await texto('#hVidas') === '●●●', 'HUD mostra 3 tentativas');
  ok(await visivel('luzes'), 'luzes de largada aparecem');
  await tecla('ArrowUp', 'keyDown');
  ok(await esperarAte(`__enduro.j.estado === 'corrida' && __enduro.j.vel > 5`), 'depois das luzes, segurar ↑ acelera');
  await espera(800);
  await tecla('ArrowUp', 'keyUp');
  ok(Number(await texto('#hVel')) > 0, `velocímetro mostra ${await texto('#hVel')} km/h`);
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  ok(await esperarAte(`__enduro.tela === 'pausa'`, 3000), 'Esc pausa');
  const salvoPausa = await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).salvo`);
  ok(salvoPausa?.tipo === 'corrida' && salvoPausa.jogo.pistaId === 'au-1953', 'pausar grava a corrida no localStorage');
  const sAntes = await avaliar('__enduro.j.s');
  await espera(600);
  ok(await avaliar('__enduro.j.s') === sAntes, 'pausado o carro não anda');

  console.log('recarregar e continuar');
  await navegar(PAGINA);
  ok(await esperarAte(`__enduro.tela === 'corredores'`, 5000), 'recarregar abre de novo a apresentação');
  ok((await texto('#cNome'))?.includes('Caramelo'), 'o corredor escolhido continua escolhido e se apresenta');
  await clicar('#bPalcoSair');
  await esperarAte(`__enduro.tela === 'menu'`, 3000);
  ok(await visivel('bContinuar'), 'depois de recarregar aparece Continuar');
  ok((await texto('#bContinuarDet'))?.includes('Austrália'), `Continuar descreve o save: "${await texto('#bContinuarDet')}"`);
  await clicar('#bContinuar');
  ok(await esperarAte(`__enduro.tela === 'pausa'`, 5000), 'Continuar abre a corrida pausada');
  ok(Math.abs(await avaliar('__enduro.j.s') - salvoPausa.jogo.s) < 0.01, 'posição na pista restaurada');
  await clicar('#bRetomar');
  ok(await esperarAte(`__enduro.tela === 'jogo'`, 3000), 'Continuar retoma a corrida');

  console.log('vencer a etapa → próxima');
  await avaliar('__enduro.j.passados = __enduro.j.quota - 1; __enduro.j.estado = "corrida"; true');
  await avaliar('__enduro.j.passados = __enduro.j.quota; true');
  ok(await esperarAte(`__enduro.tela === 'resultado'`), 'bater a cota mostra o resultado');
  ok((await texto('#rTitulo'))?.includes('Etapa 1 concluída'), `título: "${await texto('#rTitulo')}"`);
  const salvoEntre = await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).salvo`);
  ok(salvoEntre?.tipo === 'entre' && salvoEntre.pistaId === 'cn-2004' && salvoEntre.camp.vidas === 3, 'save entre etapas aponta para a China');
  ok(await clicarTexto('Próxima: GP China'), 'botão Próxima: GP China');
  ok(await esperarAte(`__enduro.tela === 'jogo' && __enduro.j.pistaId === 'cn-2004'`, 8000), 'carrega a etapa 2');
  ok(await avaliar('__enduro.j.pontos') >= 50, 'pontos da etapa 1 foram levados');

  console.log('perder a etapa → tentativa');
  await avaliar('__enduro.j.estado = "corrida"; __enduro.j.tempo = 0.05; true');
  ok(await esperarAte(`__enduro.tela === 'resultado'`), 'tempo esgotado mostra o resultado');
  ok((await texto('#rDet'))?.includes('Restam 2 tentativas'), `detalhe: "${await texto('#rDet')}"`);
  ok(await clicarTexto('Tentar de novo'), 'botão Tentar de novo');
  ok(await esperarAte(`__enduro.tela === 'jogo' && __enduro.j.pistaId === 'cn-2004'`, 8000), 'reinicia a China');
  ok(await texto('#hVidas') === '●●○', 'HUD mostra 2 tentativas');

  console.log('corrida livre');
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  await esperarAte(`__enduro.tela === 'pausa'`, 3000);
  await clicar('#bSair');
  ok(await esperarAte(`__enduro.tela === 'menu'`, 5000), 'Sair volta ao menu');
  ok((await texto('#bContinuarDet'))?.includes('China'), 'campeonato continua salvo');
  await clicar('#bLivre');
  ok(await esperarAte(`__enduro.tela === 'livre'`, 5000), 'Corrida livre abre a grade');
  ok(await avaliar(`document.querySelectorAll('#grade .pista').length`) === 24, 'grade tem 24 circuitos');
  ok(await clicarTexto('Mônaco'), 'escolhe Mônaco');
  ok(await esperarAte(`__enduro.tela === 'jogo' && __enduro.j.pistaId === 'mc-1929'`, 8000), 'carrega Mônaco');
  ok(!(await visivel('hVidasL')), 'corrida livre não mostra tentativas');
  await avaliar('__enduro.j.estado = "corrida"; __enduro.j.passados = __enduro.j.quota; true');
  ok(await esperarAte(`__enduro.tela === 'resultado'`), 'resultado da corrida livre');
  ok((await texto('#rDet'))?.includes('recorde da pista'), 'primeira corrida vira recorde da pista');
  ok(await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).melhores['mc-1929']`) >= 50, 'recorde de Mônaco gravado');
  await clicarTexto('Menu');
  ok(await esperarAte(`__enduro.tela === 'menu'`, 5000), 'Menu volta ao menu');
  ok(Number(await texto('#mCorridas')) >= 1, 'histórico conta a corrida');

  console.log('botão de som');
  await clicar('#bSolo');
  ok(await esperarAte(`__enduro.tela === 'livre'`, 5000), 'Corrida solo abre a grade');
  ok((await texto('#gradeTitulo'))?.includes('Corrida solo'), 'grade com título de corrida solo');
  ok((await texto('#grade .pista .melhor'))?.includes('volta'), 'cartões mostram melhor volta');
  ok(await clicarTexto('Itália'), 'escolhe Monza');
  ok(await esperarAte(`__enduro.tela === 'jogo' && __enduro.j.pistaId === 'it-1922' && __enduro.j.modo === 'solo'`, 20000), 'carrega a corrida solo em Monza');
  ok(await visivel('bSomHud') && await texto('#bSomHud') === '🔊', 'botão de som no HUD (ligado)');
  await clicar('#bSomHud');
  ok(await texto('#bSomHud') === '🔇', 'clicar no botão desliga o som');
  ok(await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).config.som`) === false, 'preferência de som gravada');
  await tecla('KeyM', 'keyDown'); await tecla('KeyM', 'keyUp');
  ok(await texto('#bSomHud') === '🔊', 'tecla M liga de novo');

  console.log('corrida solo');
  ok(await avaliar('__enduro.j.cars.length') === 0, 'pista sem outros carros');
  ok(!(await visivel('hCotaCx')) && await visivel('hDica'), 'HUD troca a cota pelo guia de curvas');
  await esperarAte(`__enduro.j.estado === 'corrida'`);
  const tempo0 = await avaliar('__enduro.j.tempo');
  await avaliar('__enduro.j.vel = 85; true');   // a 300 km/h sempre há curva à frente para avisar
  ok(await esperarAte(`document.getElementById('hDicaVel').textContent !== '-'`), `guia mostra a próxima curva: ${await texto('#hDicaSeta')}${await texto('#hDicaVel')} km/h ${await texto('#hDicaDist')}`);
  ok(await avaliar('__enduro.j.tempo') === tempo0, 'na corrida solo o tempo não corre');
  // escudo: com 1% sobrando, uma batida zera → penalidade de 5 s parado → volta com 100%
  ok((await texto('#hEscudoTxt')) === '100%', 'HUD mostra o escudo em 100%');
  await avaliar(`(() => { const j = __enduro.j; j.escudo = 1; j.invul = 0; j.vel = 40;
    j.cars.push({ id: 999, s: j.s + 3, d: j.d, td: j.d, f: 0.3, vAtual: 0, cor: '#fff', passou: false, contou: false, bateu: false, troca: 9 }); return true; })()`);
  ok(await esperarAte(`__enduro.j.emPenalidade`, 30000), 'batida com o escudo no fim dá penalidade');
  ok(await esperarAte(`__enduro.bicho === 'cachorro'`, 15000), 'na penalidade sai o corredor escolhido (Caramelo)');
  ok(await esperarAte(`!document.getElementById('penal').hidden`, 10000), 'aviso de PENALIDADE aparece');
  ok((await texto('#hEscudoTxt')) === '0%', 'barra do escudo zerada');
  ok(await esperarAte(`__enduro.j.vel === 0 && /s$/.test(document.getElementById('penalTxt').textContent)`), `carro parado e contagem: "${await texto('#penalTxt')}"`);
  ok(await esperarAte(`!__enduro.j.emPenalidade`, 180000), 'depois dos 5 s a penalidade acaba');
  ok((await texto('#hEscudoTxt')) === '100%' && !(await visivel('penal')), 'escudo de volta a 100% e aviso some');

  // fecha uma volta de 80 s de mentira: vira recorde da pista
  await avaliar(`(() => { const j = __enduro.j, L = __enduro.L; j.voltas = Math.max(1, j.voltas); j.inicioVolta = j.relogio - 80; j.s = (Math.floor(j.s / L) + 1) * L - 3; j.vel = 60; return true; })()`);
  ok(await esperarAte(`JSON.parse(localStorage.getItem('enduro.v2')).voltas?.['it-1922'] > 0`), 'volta completa grava o recorde da pista');
  const rec = await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).voltas['it-1922']`);
  ok(rec > 79 && rec < 82, `recorde gravado: ${rec?.toFixed(1)} s`);
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  ok(await esperarAte(`__enduro.tela === 'pausa'`, 5000), 'pausa na corrida solo');
  ok((await texto('#pDet'))?.includes('Corrida solo'), `pausa descreve: "${await texto('#pDet')}"`);
  ok((await texto('#bSomPausa'))?.includes('ligado'), 'botão de som também na pausa');
  await clicar('#bCorredoresPausa');
  ok(await esperarAte(`__enduro.tela === 'corredores'`, 3000), 'botão Corredores na pausa abre a apresentação');
  await clicar('#bAleatorio');
  ok(await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).config.corredor`) === 'aleatorio', 'volta ao aleatório');
  ok((await texto('#bPalcoSair'))?.includes('Voltar à corrida'), 'vindo da pausa, o botão volta à corrida');
  await clicar('#bPalcoSair');
  ok(await esperarAte(`__enduro.tela === 'pausa'`, 3000) && !!(await avaliar('__enduro.j')), 'volta para a pausa com a corrida intacta');
  await clicar('#bSair');
  ok(await esperarAte(`__enduro.tela === 'menu'`, 5000), 'sai para o menu');
  ok((await texto('#bContinuarDet'))?.includes('Corrida solo'), `Continuar oferece: "${await texto('#bContinuarDet')}"`);

  console.log('luta no ringue: contra o computador');
  await clicar('#bLuta');
  ok(await esperarAte(`__enduro.tela === 'lutaModo'`, 3000) && await visivel('lutaModo'), 'botão Luta no ringue abre a escolha do modo');
  await clicar('#bLutaCpu');
  ok(await esperarAte(`__enduro.tela === 'lutaEscolha'`, 3000), 'Contra o computador abre a escolha dos bichos');
  ok(await avaliar(`document.querySelectorAll('#eBichos .bicho').length`) === 8, '8 bichos para escolher, cada um com o seu poder');
  ok(await avaliar(`document.getElementById('bEscolhaOk').disabled`), 'sem escolha não dá para seguir');
  await tecla('ArrowRight', 'keyDown'); await tecla('ArrowRight', 'keyUp');
  await tecla('Enter', 'keyDown'); await tecla('Enter', 'keyUp');
  ok((await texto('#eJ1'))?.includes('Tonelada'), `seta + Enter escolhe o elefante: "${await texto('#eJ1')}"`);
  ok((await texto('#eJ2'))?.includes('🎲'), `o computador sorteia o dele: "${await texto('#eJ2')}"`);
  await clicar('#eJog1');
  ok(await avaliar(`document.getElementById('eJog1').classList.contains('ativo')`), 'clique no CPU: passa a escolher o bicho dele');
  await clicar('#eBichos .bicho:nth-child(8)');
  ok((await texto('#eJ2'))?.includes('Sete Vidas') && !(await texto('#eJ2'))?.includes('sorteado') && (await texto('#eJ1'))?.includes('Tonelada'), `clique no bicho troca o do CPU: "${await texto('#eJ2')}"`);
  await clicar('#eBichos .bicho:nth-child(3)');
  ok((await texto('#eJ2'))?.includes('Faísca'), 'pode trocar quantas vezes quiser');
  await clicar('#eJog0'); await clicar('#eBichos .bicho:nth-child(2)');
  ok((await texto('#eJ1'))?.includes('Tonelada') && (await texto('#eJ2'))?.includes('Faísca'), 'clique no J1 e no bicho: escolhe o do J1');
  await clicar('#bEscolhaOk');
  ok(await esperarAte(`__enduro.tela === 'lutaArena'`, 3000), 'segue para a escolha do país');
  ok(await avaliar(`document.querySelectorAll('#aGrade .pista').length`) === 24, '24 países (circuitos) para o ringue');
  ok(await clicarTexto('Bélgica'), 'escolhe a Bélgica (chuva)');
  ok(await esperarAte(`__enduro.tela === 'luta' && !!__enduro.luta`, 15000) && await visivel('hudLuta'), 'a luta começa com o HUD da luta');
  ok(await avaliar(`__enduro.luta.lut[0].id`) === 'elefante' && await avaliar(`__enduro.luta.cpu`), 'J1 é o elefante, contra o computador');
  ok((await texto('#lNome0')) === 'Tonelada' && (await texto('#lTag1')) === 'CPU', 'HUD mostra os lutadores');
  ok(await avaliar(`__enduro.luta.fase === 'intro' && !!__enduro.luta.apresentadora`), `round apresentado por: ${await avaliar('__enduro.luta.apresentadora')}`);
  ok(await esperarAte(`__enduro.luta.fase === 'luta'`, 60000), 'depois do "Round 1 — Lutem!" a luta corre');
  const x0 = await avaliar('__enduro.luta.lut[0].x');
  await tecla('ArrowRight', 'keyDown');
  ok(await esperarAte(`__enduro.luta.lut[0].x > ${x0} + 0.3`, 20000), 'seta para a direita anda');
  for (let k = 0; k < 14; k++) { await tecla('ControlRight', 'keyDown'); await espera(120); await tecla('ControlRight', 'keyUp'); await espera(120); }
  await tecla('ArrowRight', 'keyUp');
  ok(await esperarAte('__enduro.luta.lut[0].forca + __enduro.luta.lut[1].forca < 200', 15000), `os golpes tiram força (${(await avaliar('__enduro.luta.lut[0].forca'))?.toFixed(0)}% × ${(await avaliar('__enduro.luta.lut[1].forca'))?.toFixed(0)}%)`);
  await avaliar(`(() => { const f = __enduro.luta.lut[0]; f.energia = 100; f.estado = 'livre'; f.assustado = 0; })()`);
  await tecla('Enter', 'keyDown');
  ok(await esperarAte(`__enduro.luta.lut[0].bicho`, 20000), 'com a energia cheia, Enter vira o elefante (poder)');
  await tecla('Enter', 'keyUp');
  ok(await esperarAte(`!__enduro.luta.lut[0].bicho`, 20000), 'depois do poder volta a ser bípede');
  await tecla('KeyH', 'keyDown'); await tecla('KeyH', 'keyUp');
  ok(await esperarAte(`__enduro.tela === 'lutaPausa' && !document.getElementById('ajudaLuta').hidden`, 3000), 'H abre a ajuda e pausa a luta');
  ok((await texto('#ajudaConteudo'))?.includes('Arremesso') && (await texto('#ajudaConteudo'))?.includes('Shift'), 'a ajuda mostra teclas, sequências e bichos');
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  ok(await esperarAte(`document.getElementById('ajudaLuta').hidden && __enduro.tela === 'lutaPausa'`, 3000), 'Esc fecha a ajuda');
  ok((await texto('#lpDet'))?.includes('round') && (await texto('#lpDet'))?.includes('Tonelada'), `pausa com o placar pelos apelidos: "${await texto('#lpDet')}"`);
  const tPausa = await avaliar('__enduro.luta.tempo'); await espera(400);
  ok(await avaliar('__enduro.luta.tempo') === tPausa, 'pausada, o relógio para');
  await clicar('#bLutaRetomar');
  ok(await esperarAte(`__enduro.tela === 'luta'`, 3000), 'Continuar volta à luta');
  for (const r of [1, 2]) {                                       // nocauteia o computador duas vezes
    ok(await esperarAte(`__enduro.luta.fase === 'luta' && __enduro.luta.round === ${r}`, 15000), `round ${r} em andamento`);
    await avaliar(`__enduro.luta.lut[1].forca = 0`);
    ok(await esperarAte(`__enduro.luta.fase !== 'luta'`, 3000), `KO no round ${r}`);
  }
  ok(await esperarAte(`__enduro.tela === 'lutaFim'`, 20000), 'ganhou 2 rounds: tela do fim da luta');
  ok((await texto('#lfTitulo'))?.includes('Tonelada venceu') && (await texto('#lfPlacar')) === '2 × 0', `resultado: "${await texto('#lfTitulo')}" ${await texto('#lfPlacar')}`);
  ok(await avaliar(`JSON.parse(localStorage.getItem('enduro.v2')).lutas.j1`) === 1, 'vitória contra o computador gravada');
  await clicar('#bLutaMenu');
  ok(await esperarAte(`__enduro.tela === 'menu' && !__enduro.luta`, 3000), 'Menu sai da luta');

  console.log('luta no ringue: treino e chute');
  await clicar('#bLuta'); await esperarAte(`__enduro.tela === 'lutaModo'`, 3000);
  await clicar('#bLutaTreino');
  ok(await esperarAte(`__enduro.tela === 'lutaEscolha'`, 3000) && (await texto('#eJ2Tag')) === 'BONECO', 'Treino abre a escolha com o boneco');
  await tecla('Enter', 'keyDown'); await tecla('Enter', 'keyUp');
  await clicar('#eJog1');
  for (let k = 0; k < 5; k++) { await tecla('ArrowRight', 'keyDown'); await tecla('ArrowRight', 'keyUp'); }
  await tecla('Enter', 'keyDown'); await tecla('Enter', 'keyUp');
  ok(await avaliar(`__enduro.dados && !document.getElementById('bEscolhaOk').disabled`) && (await texto('#eJ2')) !== '…', `um jogador escolhe os dois: "${await texto('#eJ1')}" × "${await texto('#eJ2')}"`);
  await tecla('Enter', 'keyDown'); await tecla('Enter', 'keyUp');
  ok(await esperarAte(`__enduro.tela === 'lutaArena'`, 3000), 'Enter segue para o país');
  await clicarTexto('Japão');
  ok(await esperarAte(`__enduro.tela === 'luta' && !!__enduro.luta?.treino && __enduro.luta.fase === 'luta'`, 40000), 'o treino começa');
  ok(await visivel('lTreino') && (await texto('#lTempo')) === '∞' && (await texto('#lRound')) === 'Treino', 'HUD do treino: sem relógio, painel do treino');
  await avaliar(`(() => { const l = __enduro.luta; l.lut[0].x = 0; l.lut[1].x = 1.3; })()`);
  await tecla('ShiftRight', 'keyDown');
  ok(await esperarAte('__enduro.luta.lut[1].forca < 100', 20000), 'Shift direito chuta e tira força do boneco');
  await tecla('ShiftRight', 'keyUp');
  ok(await esperarAte(`document.getElementById('tFonte').textContent.includes('chute')`, 10000), `painel mostra o golpe: ${await texto('#tUltimo')} ${await texto('#tFonte')}`);
  ok(await esperarAte('__enduro.luta.lut[1].forca === 100', 40000), 'a força do boneco volta sozinha');
  await tecla('Digit2', 'keyDown'); await tecla('Digit2', 'keyUp');
  ok(await esperarAte(`__enduro.luta.treino.boneco === 'defende' && document.querySelector('#tBoneco [data-b=defende]').classList.contains('ativo')`, 5000), 'tecla 2: boneco na guarda');
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  ok(await esperarAte(`__enduro.tela === 'lutaPausa'`, 5000) && (await texto('#lpDet'))?.includes('Treino'), 'pausa do treino');
  await clicar('#bLutaSair');
  ok(await esperarAte(`__enduro.tela === 'menu'`, 3000), 'sai do treino');

  console.log('luta no ringue: treino a 2 jogadores');
  await clicar('#bLuta'); await esperarAte(`__enduro.tela === 'lutaModo'`, 3000);
  ok(await clicar('#bLutaTreino2') && await esperarAte(`__enduro.tela === 'lutaEscolha'`, 3000), 'botão Treino a 2 jogadores');
  ok((await texto('#eTitulo'))?.includes('Treino a 2') && (await texto('#eJ2Tag')) === 'J2', 'cada jogador escolhe o seu');
  await tecla('Enter', 'keyDown'); await tecla('Enter', 'keyUp');
  await tecla('KeyD', 'keyDown'); await tecla('KeyD', 'keyUp');
  await tecla('Space', 'keyDown'); await tecla('Space', 'keyUp');
  ok(await avaliar(`!document.getElementById('bEscolhaOk').disabled`) && (await texto('#eJ2')) !== '…', `J1 com Enter, J2 com D + Espaço: "${await texto('#eJ1')}" × "${await texto('#eJ2')}"`);
  await clicar('#bEscolhaOk'); await esperarAte(`__enduro.tela === 'lutaArena'`, 3000);
  await clicarTexto('Canadá');
  ok(await esperarAte(`__enduro.tela === 'luta' && __enduro.luta?.treino?.boneco === 'jogador' && __enduro.luta.fase === 'luta'`, 40000), 'treino a 2 começa');
  ok(await visivel('tJ2') && !(await visivel('tBonecoCx')) && (await texto('#lTempo')) === '∞', 'painel com as estatísticas dos dois e sem opções de boneco');
  await avaliar(`(() => { const l = __enduro.luta; l.lut[0].x = -0.6; l.lut[1].x = 0.6; })()`);
  await tecla('KeyZ', 'keyDown');
  ok(await esperarAte('__enduro.luta.treino.s[1].total > 0 && __enduro.luta.lut[0].forca < 100', 20000), 'Z: o chute do J2 conta para o J2');
  await tecla('KeyZ', 'keyUp');
  ok(await esperarAte(`document.getElementById('tFonte2').textContent.includes('chute')`, 10000), `painel do J2: ${await texto('#tUltimo2')} ${await texto('#tFonte2')}`);
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  await esperarAte(`__enduro.tela === 'lutaPausa'`, 5000);
  await clicar('#bLutaSair');
  ok(await esperarAte(`__enduro.tela === 'menu'`, 3000), 'sai do treino a 2');

  console.log('luta no ringue: 2 jogadores, mesmo bicho');
  await navegar(PAGINA + '&luta=gato-gato&arena=mc-1929');
  ok(await esperarAte(`__enduro.tela === 'luta' && __enduro.luta.fase === 'luta'`, 15000), 'atalho ?luta=gato-gato começa a luta em Mônaco');
  ok(!(await avaliar('__enduro.luta.cpu')) && (await texto('#lTag1')) === 'J2', '2 jogadores: J1 × J2');
  const [a0, b0] = await avaliar('__enduro.luta.lut.map(f => f.x)');
  await tecla('KeyD', 'keyDown'); await esperarAte(`__enduro.luta.lut[1].x > ${b0} + 0.4`, 20000); await tecla('KeyD', 'keyUp');
  const [a1, b1] = await avaliar('__enduro.luta.lut.map(f => f.x)');
  ok(b1 > b0 + 0.3 && Math.abs(a1 - a0) < 0.01, 'D anda só com o J2');
  await espera(500);
  const b1b = await avaliar('__enduro.luta.lut[1].x');
  await tecla('ArrowLeft', 'keyDown'); await esperarAte(`__enduro.luta.lut[0].x < ${a1} - 0.4`, 20000); await tecla('ArrowLeft', 'keyUp');
  const [a2, b2] = await avaliar('__enduro.luta.lut.map(f => f.x)');
  ok(a2 < a1 - 0.3 && Math.abs(b2 - b1b) < 0.01, '← anda só com o J1');
  await avaliar(`__enduro.luta.lut[1].energia = 100`);
  await tecla('Space', 'keyDown');
  ok(await esperarAte(`__enduro.luta.lut[1].estado === 'poder'`, 20000) && !(await avaliar(`__enduro.luta.lut[0].estado === 'poder'`)), 'Espaço solta o poder do J2');
  await tecla('Space', 'keyUp');
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  await esperarAte(`__enduro.tela === 'lutaPausa'`, 5000);
  await clicar('#bLutaSair');
  ok(await esperarAte(`__enduro.tela === 'menu'`, 3000), 'sai da luta para o menu');
  await clicar('#bLivre'); await clicarTexto('Mônaco');
  ok(await esperarAte(`__enduro.tela === 'jogo' && __enduro.j.pistaId === 'mc-1929'`, 15000), 'depois da luta a corrida continua funcionando');
  await tecla('Escape', 'keyDown'); await tecla('Escape', 'keyUp');
  await esperarAte(`__enduro.tela === 'pausa'`, 3000);
  await clicar('#bSair');

  console.log('celular (tela de toque, deitado)');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const centro = sel => avaliar(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const toque = (type, pts) => cdp('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await navegar(PAGINA + '&celular=1&tela=luta');
  ok(await avaliar(`document.body.classList.contains('celular') && document.body.classList.contains('toque')`), 'no celular liga os controles de toque');
  ok(await avaliar(`['bLuta2', 'bLutaTreino2'].every(id => !document.getElementById(id).offsetParent) && !!document.getElementById('bLutaCpu').offsetParent`), 'no celular não aparece a luta de 2 jogadores');
  // corrida: pedais e volante de arrastar
  await navegar(PAGINA + '&celular=1&pista=br-1940&t=10');
  ok(await esperarAte(`__enduro.tela === 'jogo'`, 15000) && await avaliar(`!!document.getElementById('tPedais').offsetParent && !!document.getElementById('bPausaHud').offsetParent`), 'corrida no celular mostra pedais e botão de pausa');
  const freio = await centro('#tPedais .freio'), gas = await centro('#tPedais .gas');
  const v0 = await avaliar('__enduro.j.vel');
  await toque('touchStart', [freio]);
  ok(await esperarAte(`__enduro.j.vel < ${v0} - 8`, 30000), `segurar FREIO freia (${v0.toFixed(0)} → ${(await avaliar('__enduro.j.vel')).toFixed(0)} m/s)`);
  await toque('touchMove', [gas]);                           // escorrega o dedo do freio para o acelerador
  const v1 = await avaliar('__enduro.j.vel');
  ok(await esperarAte(`__enduro.j.vel > ${v1} + 5`, 30000), 'escorregar o dedo para ACELERA acelera');
  const vol = await centro('#tVolanteBola');
  await toque('touchStart', [gas, [vol[0] + 100, vol[1] - 60]]);
  await toque('touchMove', [gas, [vol[0] + 30, vol[1] - 60]]);
  ok(await esperarAte(`__enduro.toque.volante > 0.9`, 3000), 'arrastar para a esquerda vira o volante para a esquerda');
  await toque('touchMove', [gas, [vol[0] + 135, vol[1] - 60]]);
  ok(await esperarAte(`__enduro.toque.volante < -0.4 && __enduro.toque.volante > -0.6`, 3000), `arrastar um pouco para a direita vira só um pouco (${(await avaliar('__enduro.toque.volante'))?.toFixed(2)})`);
  await toque('touchEnd', []);
  ok(await esperarAte(`__enduro.toque.volante === null`, 3000), 'soltar o dedo centraliza o volante');
  await avaliar('history.back()');
  ok(await esperarAte(`__enduro.tela === 'pausa'`, 5000), 'o voltar do celular pausa a corrida');
  await clicar('#bRetomar');
  const pausa = await centro('#bPausaHud');
  await toque('touchStart', [pausa]); await toque('touchEnd', []);
  ok(await esperarAte(`__enduro.tela === 'pausa'`, 5000), 'o botão ⏸ pausa a corrida');
  await clicar('#bSair');
  // luta: direcional e botões
  await navegar(PAGINA + '&celular=1&luta=urso-gato&treino=1&arena=br-1940');
  ok(await esperarAte(`__enduro.tela === 'luta' && __enduro.luta.fase === 'luta'`, 20000), 'treino no celular começa');
  ok(await avaliar(`['tDir', 'tgPoder', 'bPausaLutaHud'].every(id => !!document.getElementById(id).offsetParent)`), 'luta no celular mostra direcional, golpes e pausa');
  const dir = await centro('#tDirBase'), xIni = await avaliar('__enduro.luta.lut[0].x');
  await toque('touchStart', [dir]); await toque('touchMove', [[dir[0] + 45, dir[1]]]);
  ok(await esperarAte(`__enduro.luta.lut[0].x > ${xIni} + 0.5`, 20000), 'arrastar o direcional para ▶ anda');
  await toque('touchEnd', []);
  await toque('touchStart', [dir]); await toque('touchMove', [[dir[0], dir[1] - 45]]);
  ok(await esperarAte(`__enduro.luta.lut[0].y > 0.2`, 20000), 'direcional para ▲ pula');
  await toque('touchEnd', []);
  // o soco dura menos que um quadro deste Chrome lento: anota a cada passo da luta o que o J1 fez
  await avaliar(`(() => { const L = __enduro.luta; window.__vistos = new Set(); const p = L.lut[0]; let e = p.estado;
    Object.defineProperty(p, 'estado', { get: () => e, set: v => { e = v; __vistos.add(v); }, configurable: true }); return true; })()`);
  for (const [sel, estado] of [['.g-soco', 'golpe'], ['.g-chute', 'chute'], ['#tgPoder', 'poder']]) {
    await esperarAte(`__enduro.luta.lut[0].estado === 'livre' && __enduro.luta.lut[0].y === 0`, 20000);
    await espera(800);                                                  // passa a janela das sequências (▶ ▲ de antes)
    await avaliar('__vistos.clear()');
    const p = await centro(sel);
    await toque('touchStart', [p]); await toque('touchEnd', []);       // toque rápido: não pode se perder
    ok(await esperarAte(`__vistos.has('${estado}')`, 20000), `tocar em ${sel} dá ${estado}` + ` (${await avaliar('[...__vistos].join(",")')})`);
  }
  const pl = await centro('#bPausaLutaHud');
  await toque('touchStart', [pl]); await toque('touchEnd', []);
  ok(await esperarAte(`__enduro.tela === 'lutaPausa'`, 5000), 'o botão ⏸ pausa a luta');
  await avaliar('history.back()');
  ok(await esperarAte(`__enduro.tela === 'luta'`, 5000), 'o voltar do celular continua a luta pausada');
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: false });
  await cdp('Emulation.clearDeviceMetricsOverride');
  ok(erros.length === 0, `celular sem erros de JavaScript${erros.length ? ': ' + erros.slice(0, 2).join(' | ') : ''}`);
  await navegar(PAGINA + '&tela=menu');

  console.log('desempenho (SwiftShader, sem placa de vídeo: só referência)');
  const fps = await avaliar(`new Promise(r => { let n = 0; const t0 = performance.now(); (function f() { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r(n / 3); })(); })`);
  console.log(`  menu com demonstração 3D: ${fps.toFixed(0)} quadros/s`);
} catch (e) {
  ok(false, 'exceção no teste: ' + e.message);
}

ok(erros.length === 0, `sem erros de JavaScript no console${erros.length ? ': ' + erros.slice(0, 3).join(' | ') : ''}`);
chrome.kill();
try { fs.rmSync(perfil, { recursive: true, force: true }); } catch {}
console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo');
process.exit(falhas ? 1 : 0);

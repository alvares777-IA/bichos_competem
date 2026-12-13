// Liga tudo: menus, controles, laço principal, HUD, salvamento local.
import { PISTAS } from './pistas-dados.js';
import { construirPista } from './pista.js';
import { novaEtapa, passo, instantaneo, restaurar, pistaDo, pistaPorId, proximaCurva, tempoParado, CONDICOES, KMH, PENALIDADE_S } from './simulacao.js';
import { instanteQuique } from './piloto.js';
import { bot } from './bot.js';
import { CORREDORES, corredorPorId } from './corredores.js';
import { criarRender } from './render3d.js';
import { criarAudio, marchaDe } from './audio.js';
import { novaLuta, passoLuta, vitorias } from './luta.js';
import { cpu, boneco } from './luta-ia.js';

const $ = id => document.getElementById(id);
const CHAVE = 'enduro.v2', VIDAS = 3;
const ICONE = { seca: '☀️', chuva: '🌧️', noite: '🌙' };
const bandeira = cc => cc.toUpperCase();   // emojis de bandeira não existem no Windows: mostra a sigla
const NOME_MODO = { campeonato: 'Campeonato', livre: 'Corrida livre', solo: 'Corrida solo' };
const fmtVolta = t => (t == null ? '-' : Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0'));

// ── armazenamento ──
function lerDados() {
  const vazio = { recorde: 0, etapaMax: 0, historico: [], melhores: {}, voltas: {}, salvo: null, config: { camera: 'tras', som: true, corredor: 'aleatorio' },
    lutas: { total: 0, j1: 0, cpu: 0, dj1: 0, dj2: 0, empates: 0 } };   // j1/cpu: contra o computador · dj1/dj2: 2 jogadores
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE));
    if (!d || typeof d !== 'object') return vazio;
    return {
      recorde: Number(d.recorde) || 0, etapaMax: Number(d.etapaMax) || 0,
      historico: Array.isArray(d.historico) ? d.historico : [], melhores: d.melhores && typeof d.melhores === 'object' ? d.melhores : {},
      voltas: d.voltas && typeof d.voltas === 'object' ? d.voltas : {},
      salvo: d.salvo || null, config: { ...vazio.config, ...(d.config || {}) },
      lutas: { ...vazio.lutas, ...(d.lutas && typeof d.lutas === 'object' ? d.lutas : {}) },
    };
  } catch (err) { return vazio; }
}
const dados = lerDados();
const gravar = () => { try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch (err) {} };

// ── estado do app ──
const render = criarRender($('cena'));
const audio = criarAudio();
audio.alternarMudo(!dados.config.som);
let tela = 'menu';           // corredores | menu | livre | jogo | pausa | resultado | lutaModo | lutaEscolha | lutaArena | luta | lutaPausa | lutaFim
let j = null;                // corrida do jogador
let luta = null;             // luta no ringue (luta.js)
let demo = null;             // corrida de demonstração atrás do menu
let tSalvar = 0, ultimoTs = null, banner = { t: 0 }, tPenalAnt = 0, congelado = false;
const tecla = {};
const teclaLuta = [{}, {}];
// toque curto não se perde: a tecla solta antes de o jogo ler continua valendo por uma leitura
const lutaVista = [{}, {}], lutaSoltar = [{}, {}];

// ── telas ──
const TELAS = ['corredores', 'menu', 'livre', 'pausa', 'resultado', 'lutaModo', 'lutaEscolha', 'lutaArena', 'lutaPausa', 'lutaFim'];
function mostrar(nome) {
  tela = nome;
  for (const t of TELAS) $(t).hidden = t !== nome;
  $('hud').hidden = !(nome === 'jogo' || nome === 'pausa' || nome === 'resultado');
  $('hudLuta').hidden = !(nome === 'luta' || nome === 'lutaPausa' || nome === 'lutaFim');
  document.body.classList.toggle('jogando', nome === 'jogo' || nome === 'luta');
  if (nome === 'jogo' || nome === 'luta') telaCheia();
  if (nome === 'menu') atualizarMenu();
  for (const k in tecla) tecla[k] = false;
  for (const t of teclaLuta) for (const k in t) t[k] = false;
}

function descreverSalvo(s) {
  if (!s) return '';
  const p = pistaPorId(s.tipo === 'corrida' ? s.jogo.pistaId : s.pistaId);
  const m = s.tipo === 'corrida' ? s.jogo.modo : s.modo, pts = s.tipo === 'corrida' ? s.jogo.pontos : s.pontos;
  return `${NOME_MODO[m] || 'Corrida'} · ${p ? 'GP ' + p.gp : ''}${m === 'solo' ? '' : ' · ' + pts + ' pts'}${s.tipo === 'corrida' ? ' · em andamento' : ''}`;
}

function atualizarMenu() {
  $('bContinuar').hidden = !dados.salvo;
  $('bContinuarDet').textContent = descreverSalvo(dados.salvo);
  $('mRecorde').textContent = dados.recorde;
  $('mEtapa').textContent = dados.etapaMax ? dados.etapaMax + '/24' : '-';
  $('mCorridas').textContent = dados.historico.length;
  const ul = $('mHist'); ul.textContent = '';
  for (const h of dados.historico.slice(0, 4)) {
    const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b');
    const dt = new Date(h.quando);
    a.textContent = `${dt.toLocaleDateString('pt-BR')} · ${h.modo === 'campeonato' ? (h.campeao ? 'Campeão!' : 'Campeonato até a etapa ' + h.etapa) : 'Livre · GP ' + (pistaPorId(h.pistaId)?.gp || '')}`;
    b.textContent = h.pontos + ' pts';
    li.append(a, b); ul.append(li);
  }
  $('bCamera').textContent = 'Câmera: ' + (dados.config.camera === 'cockpit' ? 'cockpit' : 'atrás');
  $('bCorredores').textContent = 'Corredor: ' + nomeCorredor();
  atualizarSom();
}


// ── apresentação dos corredores (abre ao entrar; volta pelo menu ou pela pausa) ──
const palco = { ativo: null, reiniciar: false, volta: 'menu', etiquetas: new Map() };
const meuCorredor = () => corredorPorId(dados.config.corredor);   // null = aleatório
const nomeCorredor = () => meuCorredor()?.nome || 'aleatório';
function montarEtiquetas() {
  const cx = $('etiquetas');
  for (const c of CORREDORES) {
    const b = document.createElement('button');
    b.className = 'etiqueta'; b.dataset.id = c.id;
    b.append(c.nome, Object.assign(document.createElement('small'), { textContent: c.especie }));
    b.onclick = () => apresentar(c.id);
    cx.append(b); palco.etiquetas.set(c.id, b);
  }
}
function abrirCorredores(volta = tela === 'pausa' ? 'pausa' : 'menu') {
  palco.volta = volta;
  palco.ativo = meuCorredor()?.id || null;           // o escolhido já se apresenta
  palco.reiniciar = true;
  mostrar('corredores');
  atualizarPalco();
}
function fecharCorredores() {
  if (palco.volta === 'pausa' && j) mostrar('pausa');
  else mostrar('menu');
}
function apresentar(id) {
  audio.garantir();
  if (palco.ativo === id) palco.reiniciar = true;
  palco.ativo = id;
  atualizarPalco();
}
function atualizarPalco() {
  const c = corredorPorId(palco.ativo), meu = meuCorredor();
  $('cNome').firstChild.textContent = c ? c.nome : 'Escolha seu corredor';
  $('cEspecie').textContent = c ? c.especie : '';
  $('cFrase').textContent = c ? c.frase + ' ' + c.show : 'Clique em um bicho para ele se apresentar. Quem você escolher sai do carro em toda penalidade; no aleatório, cada penalidade traz um diferente.';
  $('bEscolher').hidden = !c;
  if (c) { $('bEscolher').textContent = meu === c ? '✓ ' + c.nome + ' é o seu corredor' : 'Escolher ' + c.nome; $('bEscolher').disabled = meu === c; }
  $('bAleatorio').textContent = meu ? '🎲 Aleatório' : '✓ Aleatório';
  $('bPalcoSair').textContent = palco.volta === 'pausa' ? 'Voltar à corrida' : 'Ir para o menu';
  $('cAtual').innerHTML = meu ? 'Seu corredor: <b></b> — é ele que sai do carro quando o escudo zera.' : 'Seu corredor: <b>aleatório</b> — a cada penalidade sai um bicho diferente.';
  if (meu) $('cAtual').querySelector('b').textContent = meu.nome + ' (' + meu.especie.toLowerCase() + ')';
  for (const [id, b] of palco.etiquetas) { b.classList.toggle('ativo', id === palco.ativo); b.classList.toggle('meu', id === meu?.id); }
  $('bCorredoresPausaDet').textContent = 'Seu corredor: ' + nomeCorredor();
}
function escolherCorredor(id) {
  dados.config.corredor = id; gravar();
  atualizarPalco();
}

// ── som: botão no menu, no HUD e na pausa (e tecla M), todos sincronizados ──
function atualizarSom() {
  const t = 'Som: ' + (audio.mudo ? 'desligado' : 'ligado');
  $('bSom').textContent = t; $('bSomPausa').textContent = t; $('bSomPausaLuta').textContent = t;
  $('bSomHud').textContent = audio.mudo ? '🔇' : '🔊';
  $('bSomHud').title = (audio.mudo ? 'Ligar' : 'Desligar') + ' o som (M)';
}
function alternarSom() {
  audio.garantir();
  dados.config.som = !audio.alternarMudo();
  gravar(); atualizarSom();
}

// cartão de um circuito (desenho do traçado) — usado na corrida livre/solo e na escolha do país da luta
const cachePistas = new Map();
function cartaoPista(d) {
  if (!cachePistas.has(d.id)) cachePistas.set(d.id, construirPista(d));
  const p = cachePistas.get(d.id);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < p.n; i++) { minX = Math.min(minX, p.x[i]); maxX = Math.max(maxX, p.x[i]); minY = Math.min(minY, p.y[i]); maxY = Math.max(maxY, p.y[i]); }
  const esc = 180 / Math.max(maxX - minX, (maxY - minY) * 2, 1);
  let dPath = '';
  for (let i = 0; i < p.n; i += 4) dPath += (i ? 'L' : 'M') + ((p.x[i] - minX) * esc + 10 + (180 - (maxX - minX) * esc) / 2).toFixed(1) + ' ' + ((maxY - p.y[i]) * esc + 6).toFixed(1);
  const b = document.createElement('button');
  b.className = 'pista';
  b.innerHTML = `<div class="linha1"><b></b><span>${ICONE[d.condicao]} <span class="sigla">${bandeira(d.pais)}</span></span></div>
    <svg viewBox="0 0 200 ${Math.round((maxY - minY) * esc + 12)}" preserveAspectRatio="xMidYMid meet"><path d="${dPath}Z"/></svg>
    <small></small><div class="melhor"></div>`;
  return { b, p };
}
function montarGrade(modo = 'livre') {
  const g = $('grade'); g.textContent = '';
  $('gradeTitulo').textContent = modo === 'solo' ? 'Corrida solo · escolha o circuito' : 'Corrida livre';
  for (const d of PISTAS) {
    const { b, p } = cartaoPista(d);
    const melhor = dados.melhores[d.id];
    b.querySelector('b').textContent = `${d.etapa}. ${d.gp}`;
    b.querySelector('small').textContent = `${d.nome} · ${(p.L / 1000).toFixed(2)} km · ${CONDICOES[d.condicao].nome.toLowerCase()}`;
    const volta = dados.voltas[d.id];
    b.querySelector('.melhor').textContent = modo === 'solo'
      ? (volta != null ? `Melhor volta: ${fmtVolta(volta)}` : 'Sem volta registrada')
      : (melhor != null ? `Melhor: ${melhor} pts` : '');
    b.onclick = () => iniciar({ modo, pistaId: d.id });
    g.append(b);
  }
}

// ── minimapa ──
let mapaBase = null, mapaTf = null;
function prepararMapa(p) {
  const c = $('mapa'), W = c.width, M = 24;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < p.n; i++) { minX = Math.min(minX, p.x[i]); maxX = Math.max(maxX, p.x[i]); minY = Math.min(minY, p.y[i]); maxY = Math.max(maxY, p.y[i]); }
  const esc = (W - 2 * M) / Math.max(maxX - minX, maxY - minY);
  const ox = M + ((W - 2 * M) - (maxX - minX) * esc) / 2, oy = M + ((W - 2 * M) - (maxY - minY) * esc) / 2;
  mapaTf = (x, y) => [ox + (x - minX) * esc, oy + (maxY - y) * esc];
  mapaBase = document.createElement('canvas'); mapaBase.width = mapaBase.height = W;
  const g = mapaBase.getContext('2d');
  g.lineJoin = 'round'; g.beginPath();
  for (let i = 0; i < p.n; i += 2) { const [x, y] = mapaTf(p.x[i], p.y[i]); i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath();
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 14; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 6; g.stroke();
  const [sx, sy] = mapaTf(p.x[0], p.y[0]);
  g.fillStyle = '#fff'; g.fillRect(sx - 5, sy - 5, 10, 10);
}
function desenharMapa(jogo) {
  if (!mapaBase) return;
  const c = $('mapa'), g = c.getContext('2d'), p = pistaDo(jogo);
  g.clearRect(0, 0, c.width, c.height); g.drawImage(mapaBase, 0, 0);
  const ponto = (s, cor, r) => {
    const i = Math.floor(((s % p.L) + p.L) % p.L / 2) % p.n, [x, y] = mapaTf(p.x[i], p.y[i]);
    g.fillStyle = cor; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  };
  for (const car of jogo.cars) ponto(car.s, car.cor, 5);
  g.strokeStyle = '#000'; g.lineWidth = 3;
  ponto(jogo.s, '#e10600', 9);
}

// ── HUD ──
let hudCache = {};
function setTxt(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function prepararHud(jogo) {
  const d = pistaPorId(jogo.pistaId);
  hudCache = {};
  $('hBandeira').textContent = bandeira(d.pais);
  $('hGp').textContent = `${jogo.modo === 'campeonato' ? 'Etapa ' + d.etapa + '/24 · ' : jogo.modo === 'solo' ? 'Corrida solo · ' : ''}GP ${d.gp}`;
  $('hCircuito').textContent = `${d.nome} · ${ICONE[d.condicao]} ${CONDICOES[d.condicao].nome}`;
  $('hVidasL').hidden = jogo.modo !== 'campeonato';
  const solo = jogo.modo === 'solo';
  $('hCotaCx').hidden = solo; $('hDica').hidden = !solo; $('hPontosL').hidden = solo; $('hRecordeL').hidden = !solo;
  $('hTempoRot').textContent = solo ? 'Volta atual' : 'Tempo';
  atualizarSom();
  prepararMapa(pistaDo(jogo));
}
function atualizarHud(jogo) {
  if (jogo.modo === 'solo') {
    setTxt('hTempo', jogo.voltas > 0 ? fmtVolta(jogo.relogio - jogo.inicioVolta) : '-');
    setTxt('hRecorde', fmtVolta(dados.voltas[jogo.pistaId]));
    const c = jogo.estado === 'corrida' ? proximaCurva(jogo) : null;
    setTxt('hDicaSeta', c ? (c.lado === 'esq' ? '↰ ' : '↱ ') : '');
    setTxt('hDicaVel', c ? String(Math.round(c.vMin * KMH / 5) * 5) : '-');
    setTxt('hDicaDist', !c ? 'reta' : c.frear ? 'FREIE' : c.dist < 10 ? 'na curva' : `em ${Math.round(c.dist / 10) * 10} m`);
    setTxt('hDicaRot', c && c.dist < 10 ? 'Curva' : 'Próxima curva');
    $('hDica').classList.toggle('frear', !!c?.frear);
  } else {
    setTxt('hPassados', String(Math.min(jogo.passados, jogo.quota)));
    setTxt('hQuota', String(jogo.quota));
    $('hBarra').style.width = Math.min(100, jogo.passados / jogo.quota * 100) + '%';
    setTxt('hTempo', String(Math.max(0, Math.ceil(jogo.tempo))));
  }
  $('hTempoCx').classList.toggle('alerta', jogo.modo !== 'solo' && jogo.tempo <= 10 && jogo.estado === 'corrida');
  setTxt('hPontos', String(jogo.pontos));
  setTxt('hVolta', jogo.voltas > 0 ? jogo.voltas + ' · ' + fmtVolta(jogo.relogio - jogo.inicioVolta) : '-');
  setTxt('hMelhor', fmtVolta(jogo.melhorVolta));
  if (jogo.camp) setTxt('hVidas', '●'.repeat(jogo.camp.vidas) + '○'.repeat(VIDAS - jogo.camp.vidas));
  setTxt('hVel', String(Math.round(jogo.vel * KMH)));
  $('hVacuo').hidden = !(jogo.vacuo > 0.03 && jogo.vel > 40);
  // escudo e penalidade
  const esc = Math.round(jogo.escudo ?? 100);
  setTxt('hEscudoTxt', esc + '%');
  const barra = $('hEscudo'); barra.style.width = esc + '%';
  barra.classList.toggle('medio', esc <= 60 && esc > 30); barra.classList.toggle('baixo', esc <= 30);
  $('penal').hidden = !jogo.emPenalidade;
  if (jogo.emPenalidade) setTxt('penalTxt', jogo.vel >= 0.5 ? 'parando…' : (Math.max(0, jogo.penalidade)).toFixed(1) + ' s');
  const { marcha, rpm } = marchaDe(jogo.vel);
  setTxt('hMarcha', jogo.vel < 0.5 ? 'N' : String(marcha));
  $('hRpm').style.width = ((rpm - 4000) / 8000 * 100).toFixed(0) + '%';
  const acesas = jogo.estado === 'largada' ? 5 - Math.max(0, Math.ceil((jogo.tEstado - 1.2) / 0.6)) : 0;
  $('luzes').hidden = jogo.estado !== 'largada';
  [...$('luzes').children].forEach((el, k) => el.classList.toggle('on', k < acesas));
  $('flash').style.opacity = jogo.flash > 0 ? Math.min(0.6, jogo.flash * 1.6) : 0;
  desenharMapa(jogo);
}
function mostrarBanner(txt, sub, dur = 1.6) {
  const b = $('banner'); b.textContent = txt;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
  b.classList.add('on'); banner.t = dur;
}

// ── corrida ──
function iniciar({ modo, pistaId, pontos = 0, camp = null, restaurado = null }) {
  luta = null;
  j = restaurado || novaEtapa({ modo, pistaId, pontos });
  if (!restaurado && modo === 'campeonato') j.camp = camp || { vidas: VIDAS, pontosInicio: pontos };
  if (!restaurado && modo === 'campeonato') j.camp.pontosInicio = pontos;
  render.carregar(pistaDo(j), j.condicao);
  prepararHud(j);
  audio.garantir(); audio.ligarMotor(); audio.chuvaAmbiente(j.condicao === 'chuva');
  banner.t = 0; $('banner').classList.remove('on');
  mostrar('jogo');
  if (j.modo === 'campeonato') { dados.etapaMax = Math.max(dados.etapaMax, j.etapa); }
  salvar();
}

function salvar() {
  if (!j || j.estado === 'final' || j.estado === 'fim') return;
  dados.salvo = { tipo: 'corrida', jogo: instantaneo(j) };
  gravar();
}

function pausar() {
  if (tela !== 'jogo' || !j || j.estado === 'final' || j.estado === 'fim') return;
  const d = pistaPorId(j.pistaId);
  $('pDet').textContent = j.modo === 'solo'
    ? `Corrida solo · GP ${d.gp} · volta ${Math.max(1, j.voltas)} · melhor ${fmtVolta(j.melhorVolta)} · recorde ${fmtVolta(dados.voltas[j.pistaId])}`
    : `GP ${d.gp} · ${j.passados}/${j.quota} ultrapassagens · ${Math.ceil(j.tempo)} s · ${j.pontos} pts`;
  $('pDet').textContent += ` · escudo ${Math.round(j.escudo ?? 100)}%` + (j.emPenalidade ? ' (em penalidade)' : '');
  $('bCorredoresPausaDet').textContent = 'Seu corredor: ' + nomeCorredor();
  salvar();
  audio.atualizarMotor(0, { ativo: false });
  mostrar('pausa');
}
function retomar() { if (tela === 'pausa') { mostrar('jogo'); audio.garantir(); } }

function registrarHistorico(h) {
  dados.historico.unshift({ quando: Date.now(), ...h });
  dados.historico = dados.historico.slice(0, 20);
  if (h.modo === 'campeonato' && h.pontos > dados.recorde) dados.recorde = h.pontos;
}

function botao(txt, sub, prim, acao) {
  const b = document.createElement('button');
  b.textContent = txt; if (prim) b.className = 'prim';
  if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
  b.onclick = acao; return b;
}

function fimDaEtapa() {
  const d = pistaPorId(j.pistaId), venceu = !!j.resultado?.venceu;
  const $b = $('rBotoes'); $b.textContent = '';
  let icone, titulo, det;
  audio.atualizarMotor(0, { ativo: false }); audio.chuvaAmbiente(false);
  if (j.modo === 'livre') {
    const ant = dados.melhores[d.id];
    const recorde = ant == null || j.pontos > ant;
    if (recorde) dados.melhores[d.id] = j.pontos;
    registrarHistorico({ modo: 'livre', pistaId: d.id, pontos: j.pontos, venceu });
    dados.salvo = null;
    icone = venceu ? '🏁' : '⏱️';
    titulo = venceu ? `GP ${d.gp}: cota batida!` : `GP ${d.gp}: fim do tempo`;
    det = `${j.passados}/${j.quota} ultrapassagens` + (j.melhorVolta ? ` · melhor volta ${fmtVolta(j.melhorVolta)}` : '') + (recorde ? ' · ★ recorde da pista' : ` · recorde ${ant}`);
    $b.append(botao('Correr de novo', null, true, () => iniciar({ modo: 'livre', pistaId: d.id })),
              botao('Outra pista', null, false, () => mostrar('livre')),
              botao('Menu', null, false, irMenu));
  } else if (venceu && d.etapa < 24) {
    const prox = PISTAS[d.etapa];
    dados.salvo = { tipo: 'entre', modo: 'campeonato', pistaId: prox.id, pontos: j.pontos, camp: { vidas: j.camp.vidas } };
    dados.etapaMax = Math.max(dados.etapaMax, prox.etapa);
    icone = '🏁'; titulo = `Etapa ${d.etapa} concluída!`;
    det = `GP ${d.gp} · +${j.pontosEtapa} pts nesta etapa · total ${j.pontos}`;
    const pontos = j.pontos, camp = { vidas: j.camp.vidas };
    $b.append(botao(`Próxima: GP ${prox.gp} ${bandeira(prox.pais)}`, `${prox.nome} · ${ICONE[prox.condicao]} ${CONDICOES[prox.condicao].nome}`, true,
                    () => iniciar({ modo: 'campeonato', pistaId: prox.id, pontos, camp })),
              botao('Menu', 'O campeonato fica salvo', false, irMenu));
  } else if (venceu) {
    registrarHistorico({ modo: 'campeonato', etapa: 24, pontos: j.pontos, campeao: true });
    dados.salvo = null;
    icone = '🏆'; titulo = 'Campeão da temporada!'; det = `Você completou as 24 etapas. Recorde: ${dados.recorde} pts`;
    $b.append(botao('Novo campeonato', null, true, () => iniciar({ modo: 'campeonato', pistaId: PISTAS[0].id })), botao('Menu', null, false, irMenu));
  } else {
    const vidas = j.camp.vidas - 1, pontosInicio = j.camp.pontosInicio;
    if (vidas > 0) {
      dados.salvo = { tipo: 'entre', modo: 'campeonato', pistaId: d.id, pontos: pontosInicio, camp: { vidas } };
      icone = '⏱️'; titulo = 'Fim do tempo';
      det = `Faltaram ${j.quota - j.passados} ultrapassagens no GP ${d.gp}. Restam ${vidas} tentativa${vidas > 1 ? 's' : ''}.`;
      $b.append(botao('Tentar de novo', `Volta com ${pontosInicio} pts`, true, () => iniciar({ modo: 'campeonato', pistaId: d.id, pontos: pontosInicio, camp: { vidas } })),
                botao('Encerrar campeonato', null, false, () => { registrarHistorico({ modo: 'campeonato', etapa: d.etapa, pontos: pontosInicio }); dados.salvo = null; gravar(); irMenu(); }),
                botao('Menu', 'O campeonato fica salvo', false, irMenu));
    } else {
      registrarHistorico({ modo: 'campeonato', etapa: d.etapa, pontos: j.pontos });
      dados.salvo = null;
      icone = '🏁'; titulo = 'Fim do campeonato';
      det = `Você chegou à etapa ${d.etapa} (GP ${d.gp}). Recorde: ${dados.recorde} pts`;
      $b.append(botao('Novo campeonato', null, true, () => iniciar({ modo: 'campeonato', pistaId: PISTAS[0].id })), botao('Menu', null, false, irMenu));
    }
  }
  gravar();
  $('rIcone').textContent = icone; $('rTitulo').textContent = titulo; $('rDet').textContent = det;
  $('rPontos').textContent = j.pontos + ' pts';
  mostrar('resultado');
  setTimeout(() => $b.querySelector('button')?.focus(), 60);
}

function irMenu() {
  if (tela === 'pausa') salvar();
  audio.atualizarMotor(0, { ativo: false }); audio.chuvaAmbiente(false);
  j = null; demo = null; luta = null;
  mostrar('menu');
}

function continuarSalvo() {
  const s = dados.salvo;
  if (!s) return;
  if (s.tipo === 'corrida') {
    const r = restaurar(s.jogo);
    if (!r) { dados.salvo = null; gravar(); atualizarMenu(); return; }
    iniciar({ restaurado: r });
    pausar();
  } else {
    iniciar({ modo: s.modo, pistaId: s.pistaId, pontos: s.pontos, camp: s.camp });
  }
}

// ── luta no ringue ──
// escolha: modo 'cpu' (contra o computador) ou '2j'; cursor e confirmação de cada jogador na grade de bichos
const escolha = { modo: 'cpu', ativo: 0, cursor: [0, 1], ok: [false, false], ids: [null, null], arenaId: null };   // ativo = quem está escolhendo
const lutaUi = { fimMostrado: false, banner: 0, cacheBolas: '', cache: {} };
const nomeJog = i => (escolha.modo === 'treino' ? ['Você', 'Boneco'] : escolha.modo === 'cpu' ? ['Você', 'CPU'] : ['J1', 'J2'])[i];
const doisJog = () => escolha.modo === '2j' || escolha.modo === 'treino2';   // cada um com as suas teclas
const TECLA_PODER = i => (celular ? 'toque no ⚡' : !doisJog() ? 'Enter/Espaço' : i ? 'Espaço' : 'Enter');
const umJogador = () => !doisJog();                            // contra o computador e treino: as teclas do J2 também são do J1
const comBoneco = () => !!luta?.treino && luta.treino.boneco !== 'jogador';

function abrirLutaModo() {
  const L = dados.lutas;
  $('lStats').textContent = !L.total ? '' : `Lutas: ${L.total} · contra o computador: você ${L.j1} × ${L.cpu} CPU · 2 jogadores: J1 ${L.dj1} × ${L.dj2} J2` + (L.empates ? ` · ${L.empates} empate${L.empates > 1 ? 's' : ''}` : '');
  mostrar('lutaModo');
}

function abrirEscolha(modo = escolha.modo, manter = false) {
  if (!manter || modo !== escolha.modo) { escolha.ids = [null, null]; escolha.ok = [false, false]; }
  escolha.modo = modo; escolha.ativo = 0;
  if (modo === 'cpu' && !escolha.ids[1]) sortearCpu();         // o computador já vem sorteado (dá para trocar)
  montarBichos(); mostrar('lutaEscolha'); atualizarEscolha();
}
function sortearCpu() {
  const k = Math.floor(Math.random() * CORREDORES.length);
  escolha.cursor[1] = k; escolha.ids[1] = CORREDORES[k].id; escolha.ok[1] = true; escolha.sorteado = true;
}
function montarBichos() {
  const g = $('eBichos'); g.textContent = '';
  CORREDORES.forEach((c, k) => {
    const b = document.createElement('button');
    b.className = 'bicho'; b.dataset.k = k;
    b.innerHTML = '<span class="marcas"></span><b></b><span class="esp"></span><span class="pod"></span><span class="pdesc"></span><span class="arr"></span>';
    b.querySelector('b').textContent = c.nome; b.querySelector('.esp').textContent = c.especie;
    b.querySelector('.pod').textContent = '⚡ ' + c.poder.nome; b.querySelector('.pdesc').textContent = c.poder.desc;
    b.querySelector('.arr').textContent = '↓ → + soco: ' + c.arremesso.nome;
    b.onclick = () => { audio.garantir(); escolherBicho(escolha.ativo, k); b.blur(); };   // vale para o jogador selecionado
    g.append(b);
  });
}
// clique no jogador: passa a ser ele quem escolhe
function selecionarJogador(i) { escolha.ativo = i; atualizarEscolha(); }
function escolherBicho(i, k) {
  escolha.cursor[i] = k; escolha.ids[i] = CORREDORES[k].id; escolha.ok[i] = true;
  if (i === 1) escolha.sorteado = false;
  audio.tocar('puf');
  atualizarEscolha();
}
const prontos = () => escolha.ok[0] && escolha.ok[1];
function atualizarEscolha() {
  const cpuModo = escolha.modo === 'cpu', treino = escolha.modo === 'treino';
  $('eTitulo').textContent = cpuModo ? 'Escolha o seu bicho · o do computador é sorteado' : treino ? 'Treino · escolha o seu bicho e o do boneco'
    : escolha.modo === 'treino2' ? 'Treino a 2 · J1 azul, J2 vermelho' : 'Escolham os lutadores · J1 azul, J2 vermelho';
  [...$('eBichos').children].forEach((b, k) => {
    const id = CORREDORES[k].id;
    const tem = i => escolha.ok[i] && escolha.ids[i] === id;
    b.classList.toggle('c1', tem(0)); b.classList.toggle('c2', tem(1));
    b.classList.toggle('cursor', doisJog() ? escolha.cursor[0] === k || escolha.cursor[1] === k : escolha.cursor[escolha.ativo] === k);
    const m = b.querySelector('.marcas'); m.textContent = '';
    for (const i of [0, 1]) if (tem(i)) {
      const t = document.createElement('span'); t.className = 'tag ok ' + (i ? 'verm' : 'azul');
      t.textContent = nomeJog(i); m.append(t);
    }
  });
  const desc = i => { const c = corredorPorId(escolha.ids[i]); return c ? `${c.nome} (${c.especie.toLowerCase()}) · ${c.poder.nome}` : 'ainda não escolheu'; };
  $('eJ1Tag').textContent = nomeJog(0);
  $('eJ2Tag').textContent = cpuModo ? 'CPU' : treino ? 'BONECO' : 'J2';
  $('eJ1').textContent = desc(0);
  $('eJ2').textContent = desc(1) + (cpuModo && escolha.sorteado ? ' 🎲 sorteado' : '');
  const teclas = i => (doisJog() ? (i ? 'ou A D W X + Espaço' : 'ou ← → ↑ ↓ + Enter') : 'ou setas + Enter');
  $('eJ1Dica').textContent = 'Clique aqui e depois no bicho · ' + teclas(0);
  $('eJ2Dica').textContent = cpuModo ? 'Clique aqui para escolher o bicho do computador' : treino ? 'Clique aqui e depois no bicho do boneco' : 'Clique aqui e depois no bicho · ' + teclas(1);
  $('eJog0').classList.toggle('ativo', escolha.ativo === 0); $('eJog1').classList.toggle('ativo', escolha.ativo === 1);
  $('bEscolhaOk').disabled = !prontos();
  $('bEscolhaOk').textContent = prontos() ? 'Escolher o país do ringue →' : 'Escolher o país do ringue';
}
// teclas na tela de escolha: devolve true se usou a tecla.
// 2 jogadores: cada um com as suas (setas + Enter, A D W X + Espaço). Um jogador: tudo move o selecionado; Tab troca.
const MOVE_ESCOLHA = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [0, -4], ArrowDown: [0, 4], KeyA: [1, -1], KeyD: [1, 1], KeyW: [1, -4], KeyX: [1, 4], KeyS: [1, 4] };
function teclaEscolha(code) {
  if (code === 'Tab') { selecionarJogador(1 - escolha.ativo); return true; }
  if (MOVE_ESCOLHA[code]) {
    let [i, d] = MOVE_ESCOLHA[code];
    if (!doisJog()) i = escolha.ativo; else escolha.ativo = i;
    const n = CORREDORES.length;
    escolha.cursor[i] = (escolha.cursor[i] + d + n) % n;
    atualizarEscolha(); return true;
  }
  if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
    let i = code === 'Space' ? 1 : 0;
    if (!doisJog()) i = escolha.ativo; else escolha.ativo = i;
    const k = escolha.cursor[i];
    if (prontos() && escolha.ids[i] === CORREDORES[k].id) { abrirArena(); return true; }   // Enter de novo no mesmo bicho: segue
    escolherBicho(i, k); return true;
  }
  return false;
}
function sortearBichos() {
  for (const i of [0, 1]) escolherBicho(i, Math.floor(Math.random() * CORREDORES.length));
}

function abrirArena() {
  if (!prontos()) return;
  const g = $('aGrade'); g.textContent = '';
  for (const d of PISTAS) {
    const { b } = cartaoPista(d);
    b.querySelector('b').textContent = `${d.gp}`;
    b.querySelector('small').textContent = `${d.nome} · ${d.cidade} · ${CONDICOES[d.condicao].nome.toLowerCase()}`;
    b.querySelector('.melhor').textContent = d.rua ? 'circuito de rua' : '';
    b.onclick = () => comecarLuta(d.id);
    g.append(b);
  }
  mostrar('lutaArena');
}

function comecarLuta(arenaId) {
  const d = pistaPorId(arenaId) || PISTAS[Math.floor(Math.random() * PISTAS.length)];
  escolha.arenaId = d.id;
  j = null; demo = null;
  const opcoesTreino = luta?.treino && { boneco: luta.treino.boneco, poderInfinito: luta.treino.poderInfinito };
  luta = novaLuta({ bichoA: escolha.ids[0], bichoB: escolha.ids[1], arenaId: d.id, cpu: escolha.modo === 'cpu', treino: escolha.modo === 'treino' ? true : escolha.modo === 'treino2' ? 'dois' : false });
  if (luta.treino && opcoesTreino) Object.assign(luta.treino, opcoesTreino);   // recomeçar o treino mantém as opções
  render.carregarRingue(cachePistas.get(d.id) || construirPista(d), d.condicao, d);
  audio.garantir(); audio.atualizarMotor(0, { ativo: false }); audio.chuvaAmbiente(d.condicao === 'chuva');
  prepararHudLuta();
  lutaUi.fimMostrado = false;
  mostrar('luta');
  document.activeElement?.blur?.();
  audio.tocar('torcida');
}
function sairLuta() {
  luta = null; audio.chuvaAmbiente(false);
  mostrar('menu');
}
function pausarLuta() {
  if (tela !== 'luta' || !luta) return;
  const d = pistaPorId(luta.arenaId);
  $('lpDet').textContent = luta.treino ? `Treino · GP ${d?.gp || ''} · dano causado ${luta.treino.boneco === 'jogador' ? apelido(0) + ' ' + Math.round(luta.treino.s[0].total) + '% × ' + apelido(1) + ' ' + Math.round(luta.treino.s[1].total) + '%' : Math.round(luta.treino.s[0].total) + '%'}` : `GP ${d?.gp || ''} · ${luta.morteSubita ? 'morte súbita' : 'round ' + luta.round} · ${placar(luta)}`;
  mostrar('lutaPausa');
}
function retomarLuta() { if (tela === 'lutaPausa') { mostrar('luta'); audio.garantir(); } }

// HUD
function prepararHudLuta() {
  lutaUi.cache = {}; lutaUi.cacheBolas = '';
  for (const i of [0, 1]) {
    const c = corredorPorId(luta.lut[i].id);
    $('lTag' + i).textContent = nomeJog(i);
    $('lNome' + i).textContent = c.nome; $('lEsp' + i).textContent = c.especie;
  }
  $('lTreino').hidden = !luta.treino;
  $('lBolas').hidden = !!luta.treino;
  lutaUi.cacheTreino = null;
  if (luta.treino) { const c = corredorPorId(luta.lut[0].id); $('tPoderDesc').innerHTML = '<b></b> — '; $('tPoderDesc').querySelector('b').textContent = '⚡ ' + c.poder.nome; $('tPoderDesc').append(c.poder.desc); }
  const dois = luta.treino?.boneco === 'jogador';
  $('tBonecoCx').hidden = dois; $('tJ2').hidden = !dois;
  $('tTitulo').textContent = dois ? 'Treino · J1 (azul)' : 'Treino';
  $('tTitulo').style.color = dois ? '#7fb0ff' : '';
  $('lAjuda').innerHTML = comBoneco() || luta.cpu
    ? '<b>Você</b>: ← → anda · ↑ pula · ↓ defende · <b>.</b> ou S soca · <b>;</b> ou Z chuta · Enter ou Espaço poder · H ajuda · Esc pausa'
    : '<b>J1</b>: ← → ↑ ↓ · <b>.</b> soca · <b>;</b> chuta · Enter poder &nbsp;|&nbsp; <b class="v">J2</b>: A D W X · S soca · Z chuta · Espaço poder &nbsp;|&nbsp; H ajuda';
  $('bannerLuta').classList.remove('on'); lutaUi.banner = 0;
}
function setL(id, v) { if (lutaUi.cache[id] !== v) { lutaUi.cache[id] = v; $(id).textContent = v; } }
function atualizarHudLuta(l) {
  for (const i of [0, 1]) {
    const f = l.lut[i], c = corredorPorId(f.id), pct = Math.max(0, f.forca);
    $('lForca' + i).style.width = pct + '%'; $('lRastro' + i).style.width = pct + '%';
    setL('lForcaTxt' + i, Math.ceil(pct) + '%');
    $('lEnergia' + i).style.width = f.energia + '%';
    const cheia = f.energia >= 100;
    $('lEnergiaCx' + i).classList.toggle('cheia', cheia);
    $('lPoder' + i).classList.toggle('cheia', cheia);
    if (i === 0) $('tgPoder').classList.toggle('cheia', cheia);
    setL('lPoder' + i, f.estado === 'poder' ? '⚡ ' + c.poder.nome + '!' : cheia ? `⚡ ${c.poder.nome} pronto` + (l.cpu && i ? '' : ` · ${TECLA_PODER(i)}`) : c.poder.nome);
  }
  const t = Math.ceil(l.tempo);
  setL('lTempo', l.treino ? '∞' : Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'));
  setL('lRound', l.treino ? 'Treino' : l.morteSubita ? 'Morte súbita' : 'Round ' + l.round + ' de 3');
  if (l.treino) atualizarTreino(l.treino);
  $('lRelogioCx').classList.toggle('alerta', l.fase === 'luta' && l.tempo <= 10);
  const bolas = [0, 1, 2].map(k => l.rounds[k] === 0 ? 'azul' : l.rounds[k] === 1 ? 'verm' : '').join(',') + (l.morteSubita ? ',' + (l.rounds[3] === 0 ? 'azul' : l.rounds[3] === 1 ? 'verm' : '') : '');
  if (bolas !== lutaUi.cacheBolas) {
    lutaUi.cacheBolas = bolas;
    const cx = $('lBolas'); cx.textContent = '';
    for (const c of bolas.split(',')) { const i = document.createElement('i'); if (c) i.className = c; cx.append(i); }
  }
}
function atualizarTreino(T) {
  const dois = T.boneco === 'jogador';
  for (const i of dois ? [0, 1] : [0]) {
    const S = T.s[i], x = i ? '2' : '';
    setL('tUltimo' + x, S.golpes ? S.ultimo.toFixed(1) + '%' : '-');
    setL('tFonte' + x, S.golpes ? S.fonte + (S.tSeq < 1.2 && S.golpes > 1 ? ` · sequência de ${S.golpes} golpes` : '') : dois ? `dê um golpe no ${i ? 'J1' : 'J2'}` : 'dê um golpe no boneco');
    setL('tSeq' + x, (S.tSeq < 1.2 ? S.seq : 0).toFixed(0) + '%'); setL('tMaior' + x, S.maior.toFixed(0) + '%'); setL('tTotal' + x, S.total.toFixed(0) + '%');
  }
  const chave = T.boneco + T.poderInfinito;
  if (lutaUi.cacheTreino !== chave) {
    lutaUi.cacheTreino = chave;
    for (const b of $('tBoneco').children) b.classList.toggle('ativo', b.dataset.b === T.boneco);
    $('tPoder').lastChild.textContent = ' poder sempre cheio: ' + (T.poderInfinito ? 'sim' : 'não');
    $('tPoder').classList.toggle('ativo', T.poderInfinito);
  }
}
const NOME_BONECO = { parado: 'parado', defende: 'na guarda', pula: 'pulando', luta: 'lutando (computador)' };
function opcaoTreino(k) {
  const T = luta?.treino; if (!T) return;
  if (T.boneco === 'jogador' && k !== 'poder' && k !== 'centro') return;   // treino a 2: não há boneco
  if (k === 'poder') { T.poderInfinito = !T.poderInfinito; if (!T.poderInfinito) for (const f of luta.lut) f.energia = 0; bannerLuta('Poder ' + (T.poderInfinito ? 'sempre cheio' : 'normal'), T.poderInfinito ? null : 'a barra enche em 6 s', 1.2); }
  else if (k === 'centro') { comecarLuta(escolha.arenaId); return; }
  else { T.boneco = k; luta.ia[1] = {}; bannerLuta('Boneco ' + NOME_BONECO[k], null, 1.2); }
  audio.tocar('volta');
}
function bannerLuta(txt, sub, dur = 1.6) {
  const b = $('bannerLuta'); b.textContent = txt;
  if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
  b.classList.add('on'); lutaUi.banner = dur;
}
// no ringue cada um é chamado pelo apelido do bicho ("Faísca"); mesmo bicho dos dois lados: "Faísca azul"
const apelido = (i, l = luta) => corredorPorId(l.lut[i].id).nome + (l.lut[0].id === l.lut[1].id ? (i ? ' vermelho' : ' azul') : '');
const placar = l => `${apelido(0, l)} ${vitorias(l, 0)} × ${vitorias(l, 1)} ${apelido(1, l)}`;
function eventoLuta(ev) {
  const l = luta;
  if (ev === 'round') {
    if (l.treino) bannerLuta(l.treino.boneco === 'jogador' ? 'TREINO A 2' : 'TREINO', 'sem tempo · a força volta sozinha' + (l.treino.boneco === 'jogador' ? ' · E: poder sempre cheio' : celular ? ' · o painel muda o boneco' : ' · 1–4 muda o boneco'), 2);
    else if (l.morteSubita) bannerLuta('MORTE SÚBITA', '30 segundos · quem tiver mais força leva', 1.8);
    else {
      const fem = corredorPorId(l.apresentadora)?.fem;
      bannerLuta('ROUND ' + l.round, (l.round === 1 ? `${apelido(0)} × ${apelido(1)}` : placar(l)) + (fem ? ` · apresentação: ${fem}` : ''), 2.4);
    }
  } else if (ev === 'lutem') { if (!l.treino) bannerLuta('LUTEM!', null, 0.9); }
  else if (ev === 'restaurado') audio.tocar('escudoVolta');
  else if (ev === 'ko') bannerLuta('K.O.!', l.vencedorRound != null ? apelido(l.vencedorRound) + ' vence o round' : 'nocaute duplo!', 2.6);
  else if (ev === 'tempo') bannerLuta('TEMPO!', l.vencedorRound != null ? apelido(l.vencedorRound) + ' vence por ter mais força' : 'empate no round', 2.6);
  else if (ev === 'fimLuta') bannerLuta(l.vencedor == null ? 'EMPATE!' : apelido(l.vencedor).toUpperCase() + ' VENCEU!', null, 3);
  else audio.tocar(ev);
  if (ev === 'ko') audio.tocar('ko');
  else if (ev === 'fimLuta') audio.tocar(l.vencedor === 1 && l.cpu ? 'perdeu-etapa' : 'venceu');
}
function fimDaLuta() {
  if (lutaUi.fimMostrado) return;
  lutaUi.fimMostrado = true;
  const l = luta, v = l.vencedor, L = dados.lutas, d = pistaPorId(l.arenaId);
  L.total++;
  if (v == null) L.empates++;
  else if (l.cpu) { if (v === 0) L.j1++; else L.cpu++; }
  else if (v === 0) L.dj1++; else L.dj2++;
  gravar();
  const c = i => corredorPorId(l.lut[i].id);
  $('lfIcone').textContent = v == null ? '🤝' : l.cpu && v === 1 ? '🥊' : '🏆';
  $('lfTitulo').textContent = v == null ? 'Empate!' : `${apelido(v, l)} venceu!`;
  $('lfPlacar').textContent = `${vitorias(l, 0)} × ${vitorias(l, 1)}`;
  $('lfDet').textContent = `${apelido(0, l)} (${c(0).especie.toLowerCase()}, ${l.cpu ? 'você' : 'azul'}) × ${apelido(1, l)} (${c(1).especie.toLowerCase()}, ${l.cpu ? 'computador' : 'vermelho'}) · GP ${d?.gp || ''}` +
    ` · dano causado ${Math.round(l.dano[0])}% × ${Math.round(l.dano[1])}%` + (l.morteSubita ? ' · decidido na morte súbita' : '');
  mostrar('lutaFim');
  setTimeout(() => $('bLutaRevanche').focus(), 60);
}

// ── ajuda: teclas, golpes, sequências e poderes ──
const K = t => t.split(' ').map(x => `<kbd>${x}</kbd>`).join(' ');
function montarAjuda() {
  const linhas = rs => '<table>' + rs.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') + '</table>';
  const bichos = CORREDORES.map(c => [`<b>${c.nome}</b> (${c.especie.toLowerCase()})`, `⚡ <b>${c.poder.nome}</b>: ${c.poder.desc}<br>↓ → + soco: ${c.arremesso.nome}`]);
  const naTela = `<section class="larga"><h3>Na tela do celular</h3>${linhas([
      ['Andar', 'encoste o dedo na metade esquerda e arraste para ◀ ou ▶ (o direcional aparece embaixo do dedo)'],
      ['Pular / defender', 'arraste para ▲ (pula) ou ▼ (defende)'],
      ['Soco · chute · poder', '👊 · 🦶 · ⚡ à direita (o ⚡ acende quando a barra amarela enche)'],
      ['Pausa / voltar', '⏸ no alto da tela, ou o botão voltar do celular']])}</section>`;
  $('ajudaConteudo').innerHTML = celular ? naTela + `
    <section><h3>Golpes</h3>${linhas([
      ['Soco', 'tira 4% · a defesa segura tudo'], ['Chute', 'tira 6% e alcança mais longe que o soco'],
      ['Voadora', 'pule e chute no ar · 7%, a defesa segura só parte'],
      ['Rasteira', 'segure ▼ e chute · 5%, passa pela defesa e derruba; pulando dá para escapar'],
      ['Defender', 'segura soco e chute, e reduz o poder a 1/3']])}</section>
    <section><h3>Sequências (gastam a barra amarela)</h3>${linhas([
      ['Arremesso', 'direcional ▼ e depois ▶ + 👊 · atira o objeto do bicho · 35% da barra'],
      ['Investida', 'direcional ▶ ▶ (duas vezes) + 👊 · corre e soca · 25% da barra'],
      ['Mortal', 'direcional ▼ e depois ▲ + 🦶 · cambalhota chutando para cima · 25% da barra']])}
      <p class="ajuda" style="margin:8px 0 0">▶ é <b>para a frente</b>, na direção do adversário. Faça tudo em até meio segundo.</p></section>
    <section class="larga"><h3>Os bichos</h3>${linhas(bichos)}</section>` : `
    <section><h3 style="color:#7fb0ff">Jogador 1 (azul) · lado direito do teclado</h3>${linhas([
      ['Andar', K('←') + ' ' + K('→')], ['Pular', K('↑')], ['Defender', K('↓')],
      ['Soco', K('.') + ' (ponto) ou ' + K('Ctrl') + ' direito ou ' + K('1') + ' do teclado numérico'],
      ['Chute', K(';') + ' (ao lado do ponto) ou ' + K('Shift') + ' direito ou ' + K('2') + ' numérico'],
      ['Poder', K('Enter') + ' ou ' + K('3') + ' numérico']])}</section>
    <section><h3 style="color:#ff8a80">Jogador 2 (vermelho) · lado esquerdo</h3>${linhas([
      ['Andar', K('A') + ' ' + K('D')], ['Pular', K('W')], ['Defender', K('X')],
      ['Soco', K('S')], ['Chute', K('Z')], ['Poder', K('Espaço')]])}
      <p class="ajuda" style="margin:8px 0 0">Contra o computador e no treino você pode usar as teclas dos dois lados.</p></section>
    <section><h3>Golpes</h3>${linhas([
      ['Soco', 'tira 4% · a defesa segura tudo'], ['Chute', 'tira 6% e alcança mais longe que o soco'],
      ['Voadora', 'chute no ar (pule e chute) · 7%, a defesa segura só parte'],
      ['Rasteira', 'defender + chute · 5%, passa pela defesa e derruba; pulando dá para escapar'],
      ['Defender', 'segura soco e chute, e reduz o poder a 1/3']])}</section>
    <section><h3>Sequências (gastam a barra amarela)</h3>${linhas([
      ['Arremesso', K('↓') + ' ' + K('→') + ' + soco · atira o objeto do bicho · 35% da barra'],
      ['Investida', K('→') + ' ' + K('→') + ' + soco · corre e soca · 25% da barra'],
      ['Mortal', K('↓') + ' ' + K('↑') + ' + chute · cambalhota chutando para cima · 25% da barra']])}
      <p class="ajuda" style="margin:8px 0 0">→ é <b>para a frente</b>, na direção do adversário (o J2 usa A/D, X e W). Aperte as teclas em até meio segundo.
      Com a barra cheia, o <b>poder</b> transforma o corredor no bicho.</p></section>
    <section class="larga"><h3>Os bichos</h3>${linhas(bichos)}</section>
    <section><h3>Controle de videogame</h3>${linhas([
      ['Andar / pular / defender', 'direcional ou analógico (↓ ou LT defende)'], ['Soco', 'A ou X'], ['Chute', 'Y ou RB'], ['Poder', 'B ou RT'],
      ['Jogadores', '1º controle usado = J1, 2º = J2']])}</section>
    <section><h3>Outras teclas</h3>${linhas([
      ['Pausa', K('Esc') + ' ou ' + K('P')], ['Ajuda', K('H')], ['Som', K('M')],
      ['Treino', K('1') + ' boneco parado · ' + K('2') + ' defende · ' + K('3') + ' pula · ' + K('4') + ' luta · ' + K('E') + ' poder sempre cheio · ' + K('R') + ' recomeça']])}</section>` +
    (document.body.classList.contains('toque') ? naTela : '');
}
function abrirAjuda() {
  if (tela === 'luta') pausarLuta();
  montarAjuda(); $('ajudaLuta').hidden = false;
  $('bAjudaFechar').focus();
}
function fecharAjuda() { $('ajudaLuta').hidden = true; $('bAjudaFechar').blur(); }
const ajudaAberta = () => !$('ajudaLuta').hidden;

// controles da luta: J1 setas + Ctrl direito (soco) + Shift direito (chute) + Enter; J2 W A D X + S (soco) + Z (chute) + Espaço (contra o computador, tudo vale para o J1)
const TECLAS_LUTA = {
  // J1: várias opções perto das setas, porque nem todo teclado tem Ctrl direito (veja a ajuda)
  ArrowLeft: [0, 'esq'], ArrowRight: [0, 'dir'], ArrowUp: [0, 'cima'], ArrowDown: [0, 'baixo'],
  ControlRight: [0, 'golpe'], Period: [0, 'golpe'], Numpad1: [0, 'golpe'], Numpad0: [0, 'golpe'],
  ShiftRight: [0, 'chute'], Slash: [0, 'chute'], IntlRo: [0, 'chute'], Numpad2: [0, 'chute'], NumpadDecimal: [0, 'chute'],
  Enter: [0, 'poder'], NumpadEnter: [0, 'poder'], Numpad3: [0, 'poder'],
  KeyA: [1, 'esq'], KeyD: [1, 'dir'], KeyW: [1, 'cima'], KeyX: [1, 'baixo'], KeyS: [1, 'golpe'], KeyZ: [1, 'chute'], Space: [1, 'poder'],
};
function mapaLuta(code) {
  const k = TECLAS_LUTA[code];
  if (!k) return null;
  return (luta?.cpu || comBoneco()) && k[0] === 1 ? [0, k[1]] : k;
}
function ctlLuta(i) {
  const c = { ...teclaLuta[i] };
  for (const k in c) if (c[k]) lutaVista[i][k] = true;
  for (const k in lutaSoltar[i]) { teclaLuta[i][k] = false; delete lutaSoltar[i][k]; }
  const gp = controlesAtivos()[i];                             // 1º controle que alguém usou = J1, 2º = J2
  if (gp) {
    const x = gp.ax(0), y = gp.ax(1), b = gp.bt;
    if (x < -0.4 || b(14)) c.esq = true;
    if (x > 0.4 || b(15)) c.dir = true;
    if (y < -0.6 || b(12)) c.cima = true;
    if (y > 0.6 || b(13) || b(6)) c.baixo = true;
    if (b(0) || b(2)) c.golpe = true;
    if (b(3) || b(5)) c.chute = true;
    if (b(1) || b(7)) c.poder = true;
  }
  return c;
}

// ── controles ──
const MAPA_TECLAS = { ArrowUp: 'cima', KeyW: 'cima', Space: 'cima', ArrowDown: 'baixo', KeyS: 'baixo', ArrowLeft: 'esq', KeyA: 'esq', ArrowRight: 'dir', KeyD: 'dir' };
window.addEventListener('keydown', e => {
  audio.garantir();
  if (ajudaAberta()) {                                           // com a ajuda aberta, Esc/H fecham
    if (e.code === 'Escape' || e.code === 'KeyH' || e.code === 'Enter') { fecharAjuda(); e.preventDefault(); }
    return;
  }
  if (e.code === 'KeyH' && ['luta', 'lutaPausa', 'lutaModo', 'lutaEscolha', 'lutaArena'].includes(tela)) { abrirAjuda(); e.preventDefault(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { voltar(); e.preventDefault(); return; }
  if (tela === 'luta') {
    const k = mapaLuta(e.code);
    if (k) { if (!e.repeat) { teclaLuta[k[0]][k[1]] = true; lutaVista[k[0]][k[1]] = false; delete lutaSoltar[k[0]][k[1]]; } e.preventDefault(); return; }
    const op = luta?.treino && !e.repeat && ({ Digit1: 'parado', Digit2: 'defende', Digit3: 'pula', Digit4: 'luta', KeyE: 'poder', KeyR: 'centro' })[e.code];
    if (op) { opcaoTreino(op); e.preventDefault(); return; }
  }
  if (tela === 'lutaEscolha' && teclaEscolha(e.code)) { e.preventDefault(); return; }
  if (e.code === 'KeyC') { dados.config.camera = dados.config.camera === 'cockpit' ? 'tras' : 'cockpit'; gravar(); atualizarMenu(); return; }
  if (e.code === 'KeyM') { alternarSom(); return; }
  const k = MAPA_TECLAS[e.code];
  if (k && tela === 'jogo') { tecla[k] = true; e.preventDefault(); }
});
window.addEventListener('keyup', e => {
  const k = MAPA_TECLAS[e.code]; if (k) tecla[k] = false;
  const kl = mapaLuta(e.code);
  if (kl) { if (lutaVista[kl[0]][kl[1]] || !teclaLuta[kl[0]][kl[1]]) teclaLuta[kl[0]][kl[1]] = false; else lutaSoltar[kl[0]][kl[1]] = true; }
});
window.addEventListener('blur', () => { for (const k in tecla) tecla[k] = false; for (const t of teclaLuta) for (const k in t) t[k] = false; pausar(); pausarLuta(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { pausar(); salvar(); pausarLuta(); } });
window.addEventListener('pagehide', () => { if (tela === 'jogo' || tela === 'pausa') salvar(); });

// Esc/P, o botão ⏸ e o "voltar" do celular: pausa o jogo ou volta uma tela. Devolve false quando não há para onde voltar (menu).
function voltar(doCelular = false) {
  if (ajudaAberta()) fecharAjuda();
  else if (tela === 'jogo') pausar(); else if (tela === 'pausa') retomar(); else if (tela === 'livre') mostrar('menu'); else if (tela === 'corredores') fecharCorredores();
  else if (tela === 'luta') pausarLuta(); else if (tela === 'lutaPausa') retomarLuta();
  else if (tela === 'lutaModo') mostrar('menu'); else if (tela === 'lutaEscolha') abrirLutaModo(); else if (tela === 'lutaArena') abrirEscolha(escolha.modo, true);
  else if (doCelular && tela === 'resultado') irMenu(); else if (doCelular && tela === 'lutaFim') sairLuta();
  else return false;
  return true;
}
// "voltar" do celular/navegador: uma entrada no histórico (criada num toque ou tecla, senão o Chrome a ignora)
// segura o voltar; ele faz o mesmo que o Esc. No menu, sem para onde voltar, sai da página normalmente.
let temHistorico = false;
function guardarHistorico() { if (!temHistorico && history.pushState) { history.pushState({ enduro: 1 }, ''); temHistorico = true; } }
window.addEventListener('pointerdown', guardarHistorico, true);
window.addEventListener('keydown', guardarHistorico, true);
window.addEventListener('popstate', () => { temHistorico = false; if (!voltar(true)) history.back(); });

const qs = new URLSearchParams(location.search);
const pilotoAuto = qs.has('bot');

// ── toque (celular) ──
// "celular": só tela de toque, sem teclado nem mouse → some o modo 2 jogadores e os textos de teclas.
// Os controles de toque aparecem no celular e em qualquer aparelho assim que alguém toca na tela.
const celular = qs.has('celular') || (matchMedia('(any-pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
const ligarToque = () => document.body.classList.add('toque');
if (celular) { document.body.classList.add('celular'); ligarToque(); }
window.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') ligarToque(); }, true);
function telaCheia() {                                 // no celular o jogo ocupa a tela toda, deitado
  const d = document.documentElement;
  if (!celular || document.fullscreenElement || !d.requestFullscreen) return;
  d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}
const SOLTOU = ['pointerup', 'pointercancel', 'lostpointercapture'];
// corrida: arrastar o dedo para os lados na metade esquerda = volante analógico (onde o dedo encostou é o centro)
const toque = { volante: null };
{
  const zona = $('tVolante'), bola = $('tVolanteBola'), trilho = zona.querySelector('.trilho');
  let dedo = null, x0 = 0;
  const mover = x => {
    const v = Math.max(-1, Math.min(1, (x - x0) / 70));
    toque.volante = -v;                                  // + = esquerda
    bola.style.transform = `translateX(${(v * (trilho.clientWidth / 2 - 8)).toFixed(0)}px)`;
  };
  zona.addEventListener('pointerdown', e => {
    e.preventDefault(); audio.garantir();
    if (dedo != null) return;
    dedo = e.pointerId; x0 = e.clientX; zona.setPointerCapture(dedo); zona.classList.add('ativo'); mover(x0);
  });
  zona.addEventListener('pointermove', e => { if (e.pointerId === dedo) mover(e.clientX); });
  for (const ev of SOLTOU) zona.addEventListener(ev, e => {
    if (e.pointerId !== dedo) return;
    dedo = null; toque.volante = null; bola.style.transform = ''; zona.classList.remove('ativo');
  });
}
// pedais: dá para escorregar o dedo do acelerador para o freio sem soltar
{
  const cx = $('tPedais'), dedos = new Map();
  const qual = e => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#tPedais button')?.dataset.k || null;
  const aplicar = () => {
    const on = new Set(dedos.values());
    for (const b of cx.children) { tecla[b.dataset.k] = on.has(b.dataset.k); b.classList.toggle('on', on.has(b.dataset.k)); }
  };
  cx.addEventListener('pointerdown', e => { e.preventDefault(); audio.garantir(); cx.setPointerCapture(e.pointerId); dedos.set(e.pointerId, qual(e)); aplicar(); });
  cx.addEventListener('pointermove', e => { if (dedos.has(e.pointerId)) { dedos.set(e.pointerId, qual(e)); aplicar(); } });
  for (const ev of SOLTOU) cx.addEventListener(ev, e => { if (dedos.delete(e.pointerId)) aplicar(); });
}
// luta: o toque comanda o J1 com a mesma trava das teclas (toque rápido não se perde)
function apertarLuta(k, on) {
  const t = teclaLuta[0];
  if (on) { if (!t[k]) { t[k] = true; lutaVista[0][k] = false; delete lutaSoltar[0][k]; } }
  else if (t[k]) { if (lutaVista[0][k]) t[k] = false; else lutaSoltar[0][k] = true; }
}
// direcional que aparece onde o dedo encosta (metade esquerda): ◀ ▶ anda, ▲ pula, ▼ defende; diagonais valem (↓→ das sequências)
{
  const zona = $('tDir'), base = $('tDirBase'), bola = $('tDirBola');
  const setas = { cima: base.querySelector('.c'), baixo: base.querySelector('.b'), esq: base.querySelector('.e'), dir: base.querySelector('.d') };
  let dedo = null, cx0 = 0, cy0 = 0;
  const mover = (x, y) => {
    let dx = x - cx0, dy = y - cy0;
    const r = Math.hypot(dx, dy), max = 50;
    if (r > max) { dx *= max / r; dy *= max / r; }
    bola.style.transform = `translate(${dx.toFixed(0)}px, ${dy.toFixed(0)}px)`;
    const lim = 18, h = Math.abs(dx) > lim && Math.abs(dx) > Math.abs(dy) * 0.5, v = Math.abs(dy) > lim && Math.abs(dy) > Math.abs(dx) * 0.6;
    const st = { esq: h && dx < 0, dir: h && dx > 0, cima: v && dy < 0, baixo: v && dy > 0 };
    for (const k in st) { apertarLuta(k, st[k]); setas[k].classList.toggle('on', st[k]); }
  };
  const soltar = () => {
    dedo = null; zona.classList.remove('ativo'); bola.style.transform = ''; base.style.left = base.style.bottom = '';
    for (const k in setas) { apertarLuta(k, false); setas[k].classList.remove('on'); }
  };
  zona.addEventListener('pointerdown', e => {
    e.preventDefault(); audio.garantir();
    if (dedo != null) return;
    dedo = e.pointerId; zona.setPointerCapture(dedo); zona.classList.add('ativo');
    const r = zona.getBoundingClientRect(), meio = base.offsetWidth / 2;          // a base vem para baixo do dedo
    cx0 = Math.max(r.left + meio, e.clientX); cy0 = Math.min(r.bottom - meio, e.clientY);
    base.style.left = (cx0 - r.left - meio) + 'px'; base.style.bottom = (r.bottom - cy0 - meio) + 'px';
    mover(e.clientX, e.clientY);
  });
  zona.addEventListener('pointermove', e => { if (e.pointerId === dedo) mover(e.clientX, e.clientY); });
  for (const ev of SOLTOU) zona.addEventListener(ev, e => { if (e.pointerId === dedo) soltar(); });
}
for (const b of document.querySelectorAll('.t-golpes button')) {
  const k = b.dataset.g;
  b.addEventListener('pointerdown', e => { e.preventDefault(); audio.garantir(); b.setPointerCapture(e.pointerId); b.classList.add('on'); apertarLuta(k, true); });
  for (const ev of SOLTOU) b.addEventListener(ev, () => { if (b.classList.contains('on')) { b.classList.remove('on'); apertarLuta(k, false); } });
}

function controles() {
  if (pilotoAuto && j) return bot(j);
  const c = { ...tecla };
  if (toque.volante != null) c.volante = toque.volante;
  const gp = controlesAtivos()[0];
  if (gp) {
    const eixo = gp.ax(0, 0.12), b = gp.bt;
    if (eixo) c.volante = -eixo;
    if (b(14)) c.esq = true;
    if (b(15)) c.dir = true;
    if (b(7, 0.2) || b(0) || b(12)) c.cima = true;
    if (b(6, 0.2) || b(1) || b(13)) c.baixo = true;
    if (b(9) && !controles.start) { controles.start = true; tela === 'jogo' ? pausar() : retomar(); }
    if (!b(9)) controles.start = false;
  }
  return c;
}

// Controles de videogame. Alguns computadores mostram controles "fantasmas" (drivers virtuais) com
// botões ou eixos presos: cada controle só vale depois que alguém mexe nele, e o que já estava
// apertado quando ele apareceu é ignorado até ser solto.
const basePads = new Map();
let ordemPads = 0;
function controlesAtivos() {
  const lista = [];
  for (const g of navigator.getGamepads ? navigator.getGamepads() : []) {
    if (!g) continue;
    const chave = g.index + '|' + g.id, apertado = (x, lim = 0.3) => !!x && (x.pressed || x.value > lim);
    let base = basePads.get(chave);
    if (!base) { base = { bt: g.buttons.map(x => apertado(x)), ax: [...g.axes], ativo: false, ordem: 0 }; basePads.set(chave, base); }
    g.buttons.forEach((x, i) => { if (base.bt[i] && !apertado(x, 0.05)) base.bt[i] = false; });   // soltou: passa a valer
    const bt = (i, lim = 0.3) => apertado(g.buttons[i], lim) && !base.bt[i];
    const ax = (i, zona = 0.3) => { const a = g.axes[i] || 0; return Math.abs(a - (base.ax[i] || 0)) > zona && Math.abs(a) > zona ? a : 0; };
    if (!base.ativo && (g.buttons.some((_, i) => bt(i)) || g.axes.some((_, i) => Math.abs(ax(i, 0.5)) > 0))) { base.ativo = true; base.ordem = ++ordemPads; }
    if (base.ativo) lista.push({ bt, ax, ordem: base.ordem });
  }
  return lista.sort((a, b) => a.ordem - b.ordem);
}

// botões
$('bContinuar').onclick = continuarSalvo;
$('bCampeonato').onclick = () => iniciar({ modo: 'campeonato', pistaId: PISTAS[0].id });
$('bLivre').onclick = () => { montarGrade('livre'); mostrar('livre'); };
$('bSolo').onclick = () => { montarGrade('solo'); mostrar('livre'); };
$('bLivreVoltar').onclick = () => mostrar('menu');
$('bRetomar').onclick = retomar;
$('bReiniciar').onclick = () => {
  const pontos = j.modo === 'campeonato' ? j.camp.pontosInicio : 0;
  iniciar({ modo: j.modo, pistaId: j.pistaId, pontos, camp: j.camp && { ...j.camp } });
};
$('bSair').onclick = irMenu;
$('bCamera').onclick = () => { dados.config.camera = dados.config.camera === 'cockpit' ? 'tras' : 'cockpit'; gravar(); atualizarMenu(); };
$('bSom').onclick = alternarSom;
$('bCorredores').onclick = () => abrirCorredores('menu');
$('bCorredoresPausa').onclick = () => abrirCorredores('pausa');
$('bEscolher').onclick = () => palco.ativo && escolherCorredor(palco.ativo);
$('bAleatorio').onclick = () => escolherCorredor('aleatorio');
$('bPalcoSair').onclick = fecharCorredores;
$('cena').addEventListener('click', e => {
  if (tela !== 'corredores') return;
  const id = render.tocarApresentacao(e.clientX, e.clientY);
  if (id) apresentar(id);
});
montarEtiquetas();
$('bSomPausa').onclick = alternarSom;
// luta no ringue
$('bLuta').onclick = abrirLutaModo;
$('bLutaCpu').onclick = () => abrirEscolha('cpu');
$('bLuta2').onclick = () => abrirEscolha('2j');
$('bLutaTreino').onclick = () => abrirEscolha('treino');
for (const id of ['bAjudaModo', 'bAjudaEscolha', 'bAjudaHud', 'bAjudaPausa']) $(id).onclick = () => { $(id).blur(); abrirAjuda(); };
$('bAjudaFechar').onclick = fecharAjuda;
$('bLutaTreino2').onclick = () => abrirEscolha('treino2');
for (const b of $('tBoneco').children) b.onclick = () => { opcaoTreino(b.dataset.b); b.blur(); };   // sem foco: Enter/Espaço continuam sendo o poder
$('tPoder').onclick = () => { opcaoTreino('poder'); $('tPoder').blur(); };
$('tCentro').onclick = () => { opcaoTreino('centro'); $('tCentro').blur(); };
$('bLutaVoltar').onclick = () => mostrar('menu');
$('bEscolhaVoltar').onclick = abrirLutaModo;
$('bEscolhaSorte').onclick = sortearBichos;
$('eJog0').onclick = () => { selecionarJogador(0); $('eJog0').blur(); };
$('eJog1').onclick = () => { selecionarJogador(1); $('eJog1').blur(); };
$('bEscolhaOk').onclick = abrirArena;
$('bArenaVoltar').onclick = () => abrirEscolha(escolha.modo, true);
$('bArenaSorte').onclick = () => comecarLuta(null);
$('bLutaRetomar').onclick = retomarLuta;
$('bLutaReiniciar').onclick = () => comecarLuta(escolha.arenaId);
$('bLutaSair').onclick = sairLuta;
$('bSomPausaLuta').onclick = alternarSom;
$('bLutaRevanche').onclick = () => comecarLuta(escolha.arenaId);
$('bLutaTrocar').onclick = () => { luta = null; audio.chuvaAmbiente(false); abrirEscolha(escolha.modo, true); };
$('bLutaPais').onclick = () => { luta = null; audio.chuvaAmbiente(false); abrirArena(); };
$('bLutaMenu').onclick = sairLuta;
$('bSomHud').onclick = () => { alternarSom(); $('bSomHud').blur(); };
$('bPausaHud').onclick = () => { $('bPausaHud').blur(); pausar(); };
$('bPausaLutaHud').onclick = () => { $('bPausaLutaHud').blur(); pausarLuta(); };   // sem foco: Espaço continua acelerando

// ── demonstração atrás do menu ──
function novaDemo() {
  const d = PISTAS[Math.floor(Math.random() * PISTAS.length)];
  demo = novaEtapa({ modo: 'livre', pistaId: d.id });
  demo.estado = 'corrida'; demo.tempo = 1e9; demo.quota = 1e9;
  render.carregar(pistaDo(demo), demo.condicao);
}

// ── laço principal ──
function quadro(ts) {
  const dtReal = ultimoTs == null ? 0 : (ts - ultimoTs) / 1000;
  const dt = Math.min(0.05, dtReal);
  ultimoTs = ts;
  const emMenu = tela === 'menu' || tela === 'livre' || tela === 'lutaModo' || tela === 'lutaEscolha' || (tela === 'lutaArena' && !luta);
  if (tela === 'corredores') {
    const { pos, eventos } = render.apresentacao(dt, { ativo: palco.ativo, escolhido: meuCorredor()?.id || null, reiniciar: palco.reiniciar, tFixo: palco.tFixo });
    palco.reiniciar = false;
    for (const p of pos) palco.etiquetas.get(p.id).style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, 10px)`;
    for (const ev of eventos) {
      audio.tocar(ev);
      if (ev === 'cuspe-tela') { const c = $('cuspe'); c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }   // o camelo cuspiu na tela
    }
  } else if (emMenu) {
    if (!demo) novaDemo();
    passo(demo, dt, bot(demo)); demo.eventos.length = 0;
    if (demo.relogio > 45) novaDemo();
    render.desenhar(demo, dt, { camera: 'tras' });
  } else if (luta) {
    if (tela === 'luta') {
      // passos de até 1/60 s: em máquina lenta a luta continua em tempo real (sem câmera lenta)
      let resto = ultimoTs == null ? 0 : Math.min(0.25, dtReal);
      while (resto > 1e-6) {
        const h = Math.min(resto, 1 / 60); resto -= h;
        const c0 = pilotoAuto ? cpu(luta, 0, h) : ctlLuta(0);                // &bot=1: o computador luta pelo J1 também
        const c1 = comBoneco() ? boneco(luta, 1, h) : luta.cpu ? cpu(luta, 1, h) : ctlLuta(1);
        passoLuta(luta, h, c0, c1);
      }
      for (const ev of luta.eventos) eventoLuta(ev);
      luta.eventos.length = 0;
      if (luta.fase === 'fim' && luta.tFase > 2.8) fimDaLuta();
    }
    render.desenharLuta(luta, tela === 'luta' ? dt : 0);
    atualizarHudLuta(luta);
    if (lutaUi.banner > 0) { lutaUi.banner -= Math.min(0.25, dtReal); if (lutaUi.banner <= 0) $('bannerLuta').classList.remove('on'); }
  } else if (j) {
    const ctl = tela === 'jogo' ? controles() : {};
    if (tela === 'jogo') {
      passo(j, congelado ? 0 : dt, ctl);
      for (const ev of j.eventos) {
        audio.tocar(ev);
        if (ev === 'largou') mostrarBanner('VAI!', null, 1);
        else if (ev === 'volta') {
          const rec = dados.voltas[j.pistaId], t = j.ultimaVolta;
          const delta = rec != null ? ' · ' + (t < rec ? '−' : '+') + Math.abs(t - rec).toFixed(2) + ' s' : '';
          if (rec == null || t < rec) { dados.voltas[j.pistaId] = t; gravar(); }
          mostrarBanner('Volta ' + (j.voltas - 1), fmtVolta(t) + delta + (rec == null || t < rec ? ' · recorde da pista!' : ''), 2.5);
        }
        else if (ev === 'venceu') mostrarBanner('Cota batida!', '+50 pts', 3);
        else if (ev === 'perdeu-etapa') mostrarBanner('Fim do tempo', `faltaram ${j.quota - j.passados}`, 3);
        else if (ev === 'perdeu') mostrarBanner('−1', 'ele te passou de volta', 1);
        else if (ev === 'escudo') { const v = $('hEscudo').closest('.velo'); v.classList.remove('bateu'); void v.offsetWidth; v.classList.add('bateu'); }
        else if (ev === 'escudoVolta') mostrarBanner('Escudo restaurado', 'de volta à pista', 1.6);
      }
      j.eventos.length = 0;
      // baque do capacete no chão (o piloto joga durante a penalidade)
      const tp = tempoParado(j), tq = instanteQuique();
      if (j.emPenalidade && tPenalAnt < tq && tp >= tq) audio.tocar('capacete');
      tPenalAnt = tp;
      audio.atualizarMotor(dt, { vel: j.vel, acelerando: !!ctl.cima && !j.emPenalidade, freando: !!ctl.baixo, largada: j.estado === 'largada', derrapagem: j.derrapagem, limitador: j.limitador, molhado: j.condicao === 'chuva', ativo: j.estado !== 'fim' });
      tSalvar -= dt;
      if (tSalvar <= 0) { tSalvar = 1; salvar(); }
      if (j.estado === 'fim') fimDaEtapa();
    }
    const vol = ctl.volante != null ? ctl.volante : (ctl.esq ? 1 : 0) - (ctl.dir ? 1 : 0);
    render.desenhar(j, tela === 'jogo' ? dt : 0, { camera: dados.config.camera, volante: vol, freando: !!ctl.baixo, corredor: dados.config.corredor });
    atualizarHud(j);
  }
  if (banner.t > 0) { banner.t -= dt; if (banner.t <= 0) $('banner').classList.remove('on'); }
  requestAnimationFrame(quadro);
}

// atalhos de depuração: ?pista=mc-1929 começa direto; &bot=1 liga o piloto automático; &cam=cockpit; &bicho=gato fixa o bicho
if (qs.get('cam')) dados.config.camera = qs.get('cam');
if (qs.get('pista') && pistaPorId(qs.get('pista'))) {
  iniciar({ modo: qs.get('modo') || 'livre', pistaId: qs.get('pista') });   // &modo=solo
  for (let k = 0, n = Number(qs.get('t')) * 60 || 0; k < n && j.estado !== 'fim'; k++) { passo(j, 1 / 60, qs.has('pe') ? { cima: true } : bot(j)); j.eventos.length = 0; }   // &t=20 adianta 20 s (&pe=1: pé embaixo, sem volante)
  if (qs.has('penal')) {   // &penal=2.4: congela a penalidade com o piloto no instante 2,4 s (para fotos)
    Object.assign(j, { estado: 'corrida', emPenalidade: true, escudo: 0, vel: 0, d: 6, psi: 0, penalidade: PENALIDADE_S - (Number(qs.get('penal')) || 0) });
    congelado = true;
  }
}
else if (qs.get('luta')) {                     // ?luta=elefante-gato&arena=br-1940&cpu=1 começa direto na luta
  const [a, b] = qs.get('luta').split('-'), sorteia = () => CORREDORES[Math.floor(Math.random() * CORREDORES.length)].id;
  escolha.modo = qs.get('treino') === '2' ? 'treino2' : qs.has('treino') ? 'treino' : qs.has('cpu') ? 'cpu' : '2j';
  escolha.ids = [corredorPorId(a) ? a : sorteia(), corredorPorId(b) ? b : sorteia()]; escolha.ok = [true, true];
  comecarLuta(qs.get('arena'));
}
else if (qs.get('tela') === 'luta') abrirLutaModo();
else if (qs.get('tela') === 'livre') { montarGrade(); mostrar('livre'); }
else if (qs.get('tela') === 'menu') mostrar('menu');
else {
  abrirCorredores('menu');                    // ao entrar: apresentação dos corredores (?tela=menu pula)
  if (corredorPorId(qs.get('apres'))) {       // ?apres=cachorro&ta=3.5: congela a apresentação nesse instante (para fotos)
    palco.ativo = qs.get('apres'); atualizarPalco();
    if (qs.has('ta')) palco.tFixo = Number(qs.get('ta'));
  }
}
// ?debug expõe o estado para o teste de navegador (teste-navegador.mjs)
if (qs.has('debug')) window.__enduro = { get j() { return j; }, toque, get luta() { return luta; }, get teclasLuta() { return teclaLuta; }, get tela() { return tela; }, get L() { return j && pistaDo(j).L; }, get bicho() { return render.bichoAtual(); }, tocar: nome => audio.tocar(nome), dados };
requestAnimationFrame(quadro);

// Som sintetizado com WebAudio (sem arquivos de áudio).
// Motor: V6 1.6 turbo-híbrido de F1 moderna — explosões a rpm/60 × 3 (V6, 4 tempos),
// 8 marchas com escalonamento curto, corte na troca, estalos ao tirar o pé, assobio do
// turbo e do MGU-K. Mais: pneu cantando, vento, Doppler ao ultrapassar, largada.
import { V_LIMITADOR } from './simulacao.js';
const RPM_MAX = 12000, RPM_TROCA = 11700, RPM_LENTA = 4200;
// velocidade (m/s) de cada marcha a RPM_MAX: escalonamento curto como num câmbio de F1
const MARCHA_VMAX = [0, 26, 36, 46, 56, 66, 76, 87, V_LIMITADOR];   // 8ª bate o limitador a ~362 km/h

export function marchaDe(vel) {
  let g = 1;
  while (g < 8 && vel > MARCHA_VMAX[g] * (RPM_TROCA / RPM_MAX)) g++;
  const rpm = Math.max(RPM_LENTA, Math.min(RPM_MAX, RPM_MAX * vel / MARCHA_VMAX[g]));
  return { marcha: g, rpm };
}

// forma de onda com harmônicos do V6 (ordens pares e ímpares, caindo devagar = som rasgado)
function ondaV6(ctx) {
  const N = 40, re = new Float32Array(N), im = new Float32Array(N);
  for (let n = 1; n < N; n++) im[n] = (n % 2 ? 1 : 0.7) / Math.pow(n, 0.85) * (n === 2 || n === 3 ? 1.3 : 1);
  return ctx.createPeriodicWave(re, im);
}
function curvaSaturacao(k) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  return c;
}
function bufferRuido(ctx, seg) {
  const n = Math.floor(ctx.sampleRate * seg), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

// opcoes.ctx / opcoes.agora: permitem renderizar offline (ferramentas/ouvir-motor.html)
export function criarAudio(opcoes = {}) {
  let ctx = opcoes.ctx || null, mestre = null, motor = null, chuva = null, mudo = false, ruidoBuf = null;
  const agora = () => (opcoes.agora ? opcoes.agora() : ctx.currentTime);

  function garantir() {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (!mestre) {
        mestre = ctx.createDynamicsCompressor();     // segura os picos (batida + motor juntos)
        mestre.threshold.value = -10; mestre.ratio.value = 4;
        const vol = ctx.createGain(); vol.gain.value = mudo ? 0 : 0.9;
        mestre.connect(vol); vol.connect(ctx.destination); mestre.vol = vol;
        ruidoBuf = bufferRuido(ctx, 2);
      }
      if (!opcoes.ctx && ctx.state === 'suspended') ctx.resume();
    } catch (err) { ctx = null; }
    return !!ctx;
  }

  // ── efeitos curtos ──
  function tom(freq, dur, { atraso = 0, tipo = 'sine', vol = 0.12, freqFim = null } = {}) {
    if (!garantir()) return;
    const t = agora() + atraso, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = tipo; o.frequency.setValueAtTime(freq, t);
    if (freqFim) o.frequency.exponentialRampToValueAtTime(freqFim, t + dur);
    o.connect(g); g.connect(mestre);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function rajada(dur, { atraso = 0, tipo = 'lowpass', freq = 1000, q = 0.7, vol = 0.3, freqFim = null } = {}) {
    if (!garantir()) return;
    const t = agora() + atraso, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = ruidoBuf; src.loop = true;
    f.type = tipo; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqFim) f.frequency.exponentialRampToValueAtTime(freqFim, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(mestre);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  // voz: tom com curva de frequência, vibrato e filtro de formante (bichos)
  function voz(pontos, dur, { atraso = 0, tipo = 'sawtooth', vol = 0.1, vib = 0, vibF = 6, filtro = 2500, q = 1 } = {}) {
    if (!garantir()) return;
    const t = agora() + atraso, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = tipo; o.frequency.setValueCurveAtTime(new Float32Array(pontos), t, dur);
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vibF; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    f.type = 'bandpass'; f.frequency.value = filtro; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.04);
    g.gain.setValueAtTime(vol, t + dur * 0.75); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(mestre); o.start(t); o.stop(t + dur + 0.05);
  }
  // ronronar: ruído grave pulsando ~25 vezes por segundo
  function ronrono(dur) {
    if (!garantir()) return;
    const t = agora(), src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
    src.buffer = ruidoBuf; src.loop = true; f.type = 'lowpass'; f.frequency.value = 220;
    l.frequency.value = 24; lg.gain.value = 0.5; am.gain.value = 0.5; l.connect(lg); lg.connect(am.gain);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.15); g.gain.setValueAtTime(0.9, t + dur - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(am); am.connect(g); g.connect(mestre);
    src.start(t); l.start(t); src.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
  }
  // outro carro passando: motor dele com Doppler (agudo → grave) + deslocamento de ar
  function doppler(subindo) {
    if (!garantir()) return;
    const t = agora(), f0 = subindo ? 420 : 640, f1 = subindo ? 640 : 400;
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.setPeriodicWave(ondaV6(ctx)); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + 0.5);
    f.type = 'lowpass'; f.frequency.value = 2600;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(f); f.connect(g); g.connect(mestre); o.start(t); o.stop(t + 0.65);
    rajada(0.45, { tipo: 'bandpass', freq: 1800, freqFim: 500, q: 0.8, vol: 0.12 });
  }

  const sons = {
    luz: () => tom(660, 0.12, { vol: 0.08 }),
    largou: () => tom(990, 0.25, { vol: 0.09 }),
    passou: () => doppler(false),
    perdeu: () => { doppler(true); tom(196, 0.18, { tipo: 'triangle', vol: 0.06, atraso: 0.15 }); },
    bateu: () => { rajada(0.6, { freq: 1400, freqFim: 200, vol: 0.9 }); tom(70, 0.35, { tipo: 'sawtooth', vol: 0.2 }); rajada(0.25, { tipo: 'highpass', freq: 3000, vol: 0.25, atraso: 0.05 }); },
    muro: () => { rajada(0.5, { freq: 900, freqFim: 150, vol: 0.8 }); tom(60, 0.3, { tipo: 'square', vol: 0.15 }); },
    poca: () => rajada(0.45, { tipo: 'bandpass', freq: 2500, freqFim: 900, q: 0.6, vol: 0.35 }),
    volta: () => { tom(784, 0.08, { vol: 0.07 }); tom(1175, 0.14, { vol: 0.07, atraso: 0.09 }); },
    venceu: () => [523, 659, 784, 1047].forEach((f, i) => tom(f, i === 3 ? 0.4 : 0.12, { atraso: i * 0.11, tipo: 'triangle', vol: 0.12 })),
    escudo: () => { tom(1400, 0.22, { freqFim: 300, vol: 0.09 }); tom(2100, 0.12, { freqFim: 700, tipo: 'triangle', vol: 0.05, atraso: 0.02 }); },
    penalidade: () => [0, 0.28, 0.56].forEach(at => tom(180, 0.2, { atraso: at, tipo: 'square', vol: 0.1 })),
    escudoVolta: () => [523, 784, 1047].forEach((f, i) => tom(f, 0.14, { atraso: i * 0.07, vol: 0.08 })),
    capacete: () => { rajada(0.18, { freq: 380, q: 1, vol: 0.5 }); tom(110, 0.12, { tipo: 'triangle', vol: 0.12 }); rajada(0.12, { freq: 300, q: 1, vol: 0.2, atraso: 0.16 }); },
    // apresentação dos corredores: a transformação e os bichos
    puf: () => { rajada(0.4, { freq: 2200, freqFim: 250, vol: 0.35 }); tom(500, 0.3, { freqFim: 1600, tipo: 'triangle', vol: 0.05 }); },
    latido: () => { rajada(0.09, { tipo: 'bandpass', freq: 900, q: 1.5, vol: 0.5 }); tom(560, 0.11, { freqFim: 280, tipo: 'sawtooth', vol: 0.12 }); tom(520, 0.09, { freqFim: 300, tipo: 'sawtooth', vol: 0.1, atraso: 0.17 }); rajada(0.07, { tipo: 'bandpass', freq: 850, q: 1.5, vol: 0.4, atraso: 0.17 }); },
    ganido: () => voz([700, 1100, 1300, 1150, 900], 0.5, { tipo: 'triangle', vol: 0.12, vib: 40, vibF: 9, filtro: 1200, q: 0.7 }),
    relincho: () => voz([700, 1200, 950, 1150, 900, 1050, 800, 600, 380], 1.2, { vol: 0.12, vib: 70, vibF: 15, filtro: 1400, q: 0.8 }),
    bufo: () => { rajada(0.35, { tipo: 'bandpass', freq: 600, freqFim: 300, q: 1, vol: 0.45 }); rajada(0.25, { freq: 300, vol: 0.3, atraso: 0.05 }); },
    galope: () => [0, 0.09, 0.18, 0.4, 0.49, 0.58, 0.8, 0.89, 0.98].forEach(at => rajada(0.05, { tipo: 'bandpass', freq: 1300, q: 3, vol: 0.4, atraso: at })),
    barrido: () => { voz([300, 650, 760, 700, 780, 650, 420], 1.1, { vol: 0.16, vib: 30, vibF: 22, filtro: 1100, q: 0.6 }); voz([310, 660, 770, 710, 790, 660, 430], 1.1, { tipo: 'square', vol: 0.06, filtro: 1800 }); },
    barridoCurto: () => voz([400, 750, 700, 500], 0.55, { vol: 0.14, vib: 30, vibF: 22, filtro: 1100, q: 0.6 }),
    pisao: () => { tom(60, 0.45, { freqFim: 32, vol: 0.45 }); rajada(0.3, { freq: 220, vol: 0.5 }); },
    esguicho: () => rajada(1.0, { tipo: 'highpass', freq: 2200, freqFim: 3500, vol: 0.22 }),
    guincho: () => [0, 0.1, 0.2].forEach(at => tom(2600, 0.07, { freqFim: 3400, vol: 0.06, atraso: at })),
    roer: () => [0, 0.05, 0.1, 0.15, 0.2, 0.25].forEach(at => rajada(0.03, { tipo: 'highpass', freq: 3200, q: 2, vol: 0.25, atraso: at })),
    mastigar: () => [0, 0.3, 0.6, 0.9].forEach(at => rajada(0.09, { tipo: 'bandpass', freq: 700, q: 2, vol: 0.3, atraso: at })),
    pigarro: () => rajada(0.5, { tipo: 'bandpass', freq: 280, freqFim: 650, q: 5, vol: 0.6 }),
    cuspe: () => { rajada(0.12, { tipo: 'bandpass', freq: 2200, q: 1, vol: 0.5 }); tom(420, 0.15, { freqFim: 140, vol: 0.1 }); },
    'cuspe-tela': () => { rajada(0.3, { freq: 1000, freqFim: 160, vol: 0.7 }); tom(160, 0.2, { freqFim: 60, vol: 0.2 }); },
    rugido: () => { voz([150, 200, 180, 160, 120, 85], 1.1, { vol: 0.25, vib: 18, vibF: 30, filtro: 500, q: 0.5 }); rajada(1.0, { freq: 500, freqFim: 200, vol: 0.45 }); },
    nham: () => { tom(320, 0.1, { freqFim: 240, tipo: 'triangle', vol: 0.12 }); tom(300, 0.1, { freqFim: 220, tipo: 'triangle', vol: 0.12, atraso: 0.18 }); rajada(0.08, { tipo: 'bandpass', freq: 900, q: 2, vol: 0.2, atraso: 0.05 }); },
    gulp: () => tom(420, 0.2, { freqFim: 110, vol: 0.22 }),
    boing: () => voz([250, 500, 900, 700, 850, 780], 0.45, { tipo: 'sine', vol: 0.2, vib: 60, vibF: 18, filtro: 800, q: 0.3 }),
    miado: () => voz([480, 650, 900, 850, 700, 520], 0.9, { vol: 0.13, vib: 12, vibF: 6, filtro: 1500, q: 1.2 }),
    bote: () => { rajada(0.25, { tipo: 'bandpass', freq: 600, freqFim: 2500, q: 0.8, vol: 0.3 }); tom(300, 0.2, { freqFim: 800, tipo: 'triangle', vol: 0.06 }); },
    ronrono: () => ronrono(1.4),
    'perdeu-etapa': () => [392, 330, 262].forEach((f, i) => tom(f, 0.25, { atraso: i * 0.2, tipo: 'triangle', vol: 0.12 })),
    // luta no ringue
    soco: () => { rajada(0.12, { freq: 900, freqFim: 200, vol: 0.7 }); tom(110, 0.12, { freqFim: 60, tipo: 'triangle', vol: 0.25 }); },
    chute: () => { rajada(0.16, { freq: 700, freqFim: 120, vol: 0.85 }); tom(85, 0.16, { freqFim: 45, tipo: 'triangle', vol: 0.3 }); },
    whoosh: () => rajada(0.16, { tipo: 'bandpass', freq: 700, freqFim: 2200, q: 1.2, vol: 0.18 }),
    defesa: () => { tom(900, 0.1, { freqFim: 500, tipo: 'square', vol: 0.06 }); rajada(0.08, { tipo: 'highpass', freq: 2500, vol: 0.2 }); },
    jato: () => { rajada(1.2, { tipo: 'highpass', freq: 1500, freqFim: 3000, vol: 0.35 }); rajada(1.1, { freq: 500, vol: 0.25 }); },
    explosao: () => { rajada(0.7, { freq: 1600, freqFim: 90, vol: 0.9 }); tom(80, 0.5, { freqFim: 30, vol: 0.35 }); },
    mordida: () => { rajada(0.06, { tipo: 'highpass', freq: 2800, vol: 0.5 }); tom(240, 0.08, { tipo: 'square', vol: 0.08 }); },
    ploc: () => { tom(700, 0.12, { freqFim: 180, vol: 0.2 }); rajada(0.05, { tipo: 'bandpass', freq: 1200, q: 3, vol: 0.3 }); },
    cavar: () => [0, 0.12, 0.24, 0.36, 0.48, 0.6].forEach(at => rajada(0.08, { tipo: 'bandpass', freq: 450, q: 1.5, vol: 0.4, atraso: at })),
    ciclone: () => { rajada(1.6, { tipo: 'bandpass', freq: 300, freqFim: 1400, q: 2, vol: 0.45 }); rajada(1.6, { tipo: 'bandpass', freq: 800, freqFim: 2600, q: 4, vol: 0.2, atraso: 0.1 }); },
    careta: () => voz([180, 120, 260, 90, 300, 140], 0.9, { tipo: 'square', vol: 0.12, vib: 50, vibF: 25, filtro: 900, q: 0.6 }),
    susto: () => voz([600, 1500, 1900, 1700, 1300], 0.55, { tipo: 'triangle', vol: 0.12, vib: 80, vibF: 14, filtro: 1600, q: 0.6 }),
    arremesso: () => { rajada(0.5, { tipo: 'bandpass', freq: 400, freqFim: 2000, q: 1, vol: 0.3 }); voz([300, 600, 900], 0.5, { tipo: 'triangle', vol: 0.06, filtro: 1200 }); },
    queda: () => { tom(70, 0.35, { freqFim: 35, vol: 0.4 }); rajada(0.3, { freq: 300, vol: 0.5 }); },
    crescer: () => tom(120, 0.6, { freqFim: 60, tipo: 'sawtooth', vol: 0.1 }),
    gongo: () => { [220, 331, 440, 587].forEach((f, i) => tom(f, 1.8, { tipo: 'sine', vol: 0.12 / (i + 1) })); rajada(0.2, { freq: 3000, vol: 0.15 }); },
    torcida: () => rajada(1.8, { tipo: 'bandpass', freq: 1000, q: 0.4, vol: 0.25 }),
    ko: () => { [523, 392, 262, 196].forEach((f, i) => tom(f, 0.22, { atraso: i * 0.15, tipo: 'square', vol: 0.08 })); rajada(1.6, { tipo: 'bandpass', freq: 1000, q: 0.4, vol: 0.25, atraso: 0.4 }); },
  };
  function tocar(nome) { if (!mudo && sons[nome]) sons[nome](); }

  // ── motor ──
  function ligarMotor() {
    if (motor || !garantir()) return;
    const onda = ondaV6(ctx);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), sub = ctx.createOscillator();
    o1.setPeriodicWave(onda); o2.setPeriodicWave(onda); sub.type = 'sawtooth';
    o2.detune.value = 9;                                   // leve batimento: dois bancos de cilindros
    const mix = ctx.createGain(), gSub = ctx.createGain(); gSub.gain.value = 0.35;
    o1.connect(mix); o2.connect(mix); sub.connect(gSub); gSub.connect(mix);
    const sat = ctx.createWaveShaper(); sat.curve = curvaSaturacao(2.2); sat.oversample = '2x';
    const pre = ctx.createGain(); pre.gain.value = 0.55;
    const filtro = ctx.createBiquadFilter(); filtro.type = 'lowpass'; filtro.Q.value = 1.1;
    const corpo = ctx.createBiquadFilter(); corpo.type = 'peaking'; corpo.Q.value = 1.2; corpo.gain.value = 5;
    const vol = ctx.createGain(); vol.gain.value = 0;
    mix.connect(pre); pre.connect(sat); sat.connect(filtro); filtro.connect(corpo); corpo.connect(vol); vol.connect(mestre);

    // admissão/escape: ruído acompanhando o motor
    const nSrc = ctx.createBufferSource(); nSrc.buffer = ruidoBuf; nSrc.loop = true;
    const nF = ctx.createBiquadFilter(); nF.type = 'bandpass'; nF.Q.value = 1.4;
    const nG = ctx.createGain(); nG.gain.value = 0;
    nSrc.connect(nF); nF.connect(nG); nG.connect(mestre);
    // turbo (chiado agudo) e MGU-K (assobio na frenagem)
    const turbo = ctx.createOscillator(), tG = ctx.createGain(); turbo.type = 'sine'; tG.gain.value = 0;
    turbo.connect(tG); tG.connect(mestre);
    const mguk = ctx.createOscillator(), kG = ctx.createGain(); mguk.type = 'triangle'; kG.gain.value = 0;
    mguk.connect(kG); kG.connect(mestre);
    // pneu cantando e vento
    const pSrc = ctx.createBufferSource(); pSrc.buffer = ruidoBuf; pSrc.loop = true;
    const pF = ctx.createBiquadFilter(); pF.type = 'bandpass'; pF.frequency.value = 1150; pF.Q.value = 9;
    const pG = ctx.createGain(); pG.gain.value = 0;
    pSrc.connect(pF); pF.connect(pG); pG.connect(mestre);
    const vSrc = ctx.createBufferSource(); vSrc.buffer = ruidoBuf; vSrc.loop = true;
    const vF = ctx.createBiquadFilter(); vF.type = 'lowpass'; vF.frequency.value = 700;
    const vG = ctx.createGain(); vG.gain.value = 0;
    vSrc.connect(vF); vF.connect(vG); vG.connect(mestre);

    const t = agora();
    for (const o of [o1, o2, sub, turbo, mguk]) o.start(t);
    nSrc.start(t); pSrc.start(t, 0.7); vSrc.start(t, 1.3);
    motor = { o1, o2, sub, filtro, corpo, vol, nF, nG, turbo, tG, mguk, kG, pG, vG,
              rpm: RPM_LENTA, marcha: 1, carga: 0, pressao: 0, tEstalo: 0, tSoltou: 9, corte: 0 };
  }

  // chamada a cada quadro. e = { vel, acelerando, freando, largada, derrapagem, molhado, ativo }
  function atualizarMotor(dt, e = {}) {
    if (!motor) return;
    const m = motor, t = agora();
    const ativo = e.ativo !== false;
    const acel = ativo && !!e.acelerando;
    let { marcha, rpm } = marchaDe(e.vel || 0);
    if (e.largada) rpm = acel ? 10800 + Math.sin(t * 75) * 500 : RPM_LENTA;   // acelerando parado: limitador
    else if ((e.vel || 0) < 3 && acel) rpm = Math.max(rpm, 8500);              // patinando na saída
    else if (acel && e.limitador) rpm = RPM_MAX - 350 + Math.sin(t * 75) * 350;  // batendo no limitador na 8ª

    // troca de marcha: para cima corta a ignição um instante; para baixo dá o "blip"
    if (!e.largada && marcha !== m.marcha) {
      if (marcha > m.marcha) { m.corte = 0.045; rajada(0.05, { tipo: 'bandpass', freq: 900, q: 1.5, vol: 0.12 }); }
      else { rpm *= 1.08; m.tEstalo = 0; }
      m.marcha = marcha;
    }
    m.corte = Math.max(0, m.corte - dt);
    // rotação sobe rápido e cai mais devagar; na troca para cima cai na hora
    const k = rpm > m.rpm ? 1 - Math.exp(-dt * 18) : (marcha > 1 && m.corte > 0 ? 1 : 1 - Math.exp(-dt * 9));
    m.rpm += (rpm - m.rpm) * k;
    m.carga += ((acel ? 1 : 0) - m.carga) * (1 - Math.exp(-dt * 12));
    m.pressao += ((acel ? m.rpm / RPM_MAX : 0) - m.pressao) * (1 - Math.exp(-dt * (acel ? 2.5 : 4)));   // turbo enche devagar
    m.tSoltou = acel ? 0 : m.tSoltou + dt;

    const f0 = m.rpm / 60 * 3, r = m.rpm / RPM_MAX;
    const tc = 0.015;
    m.o1.frequency.setTargetAtTime(f0, t, tc); m.o2.frequency.setTargetAtTime(f0, t, tc); m.sub.frequency.setTargetAtTime(f0 / 2, t, tc);
    m.filtro.frequency.setTargetAtTime(600 + m.rpm * (0.12 + 0.3 * m.carga), t, 0.03);
    m.corpo.frequency.setTargetAtTime(f0 * 2, t, 0.03);
    const volMotor = !ativo ? 0 : m.corte > 0 ? 0.02 : (0.06 + 0.09 * m.carga) * (0.7 + 0.3 * r);
    m.vol.gain.setTargetAtTime(volMotor, t, m.corte > 0 ? 0.005 : 0.03);
    m.nF.frequency.setTargetAtTime(f0 * 2.2, t, 0.03);
    m.nG.gain.setTargetAtTime(ativo ? 0.012 + 0.03 * m.carga * r : 0, t, 0.05);
    m.turbo.frequency.setTargetAtTime(2400 + 5200 * m.pressao, t, 0.05);
    m.tG.gain.setTargetAtTime(ativo ? 0.0035 * m.pressao : 0, t, 0.08);
    const vel = e.vel || 0;
    m.mguk.frequency.setTargetAtTime(500 + vel * 24, t, 0.05);
    m.kG.gain.setTargetAtTime(ativo && e.freando && vel > 15 ? 0.006 : ativo && !acel && vel > 15 ? 0.002 : 0, t, 0.06);
    const canto = ativo && !e.molhado ? Math.min(1, (e.derrapagem || 0) * 1.4) * Math.min(1, vel / 25) : 0;
    m.pG.gain.setTargetAtTime(0.09 * canto, t, 0.04);
    m.vG.gain.setTargetAtTime(ativo ? 0.035 * (vel / 92) ** 2 : 0, t, 0.1);

    // estalos do escape ao tirar o pé em rotação alta (primeiro segundo e meio)
    if (ativo && !acel && !e.largada && m.rpm > 6500 && m.tSoltou < 1.6) {
      m.tEstalo -= dt;
      if (m.tEstalo <= 0) {
        m.tEstalo = 0.04 + Math.random() * 0.12;
        rajada(0.02 + Math.random() * 0.03, { tipo: 'highpass', freq: 700 + Math.random() * 900, vol: 0.03 + Math.random() * 0.06 });
      }
    }
  }

  function chuvaAmbiente(ligada) {
    if (!garantir()) return;
    if (ligada && !chuva) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = ruidoBuf; src.loop = true; f.type = 'highpass'; f.frequency.value = 1800; g.gain.value = 0.03;
      src.connect(f); f.connect(g); g.connect(mestre); src.start();
      chuva = { src };
    } else if (!ligada && chuva) { chuva.src.stop(); chuva = null; }
  }
  function alternarMudo(v) {
    mudo = v == null ? !mudo : v;
    if (mestre) mestre.vol.gain.value = mudo ? 0 : 0.9;
    return mudo;
  }

  return { garantir, tocar, ligarMotor, atualizarMotor, chuvaAmbiente, alternarMudo, get mudo() { return mudo; }, get ctx() { return ctx; } };
}

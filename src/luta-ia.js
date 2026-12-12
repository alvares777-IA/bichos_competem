// Lutador controlado pelo computador (puro, testável no Node).
// Decide a cada ~0,2 s (tempo de reação, para ser vencível): aproxima, soca de perto, defende
// ou pula quando o outro solta o poder, pula as nozes e usa o próprio poder no alcance certo.
import { PODERES } from './luta.js';

const PULAR_CONTRA = new Set(['esquilo', 'gato', 'cachorro']);   // desses dá para escapar pulando

export function cpu(l, i, dt, nivel = 1) {
  const m = l.ia[i] || (l.ia[i] = {});
  m.t = (m.t ?? 0) - dt;
  if (m.t > 0) return m.ctl || {};
  m.t = (0.16 + Math.random() * 0.14) / nivel;
  const f = l.lut[i], o = l.lut[1 - i];
  const dx = o.x - f.x, dist = Math.abs(dx);
  const frente = dx >= 0 ? 'dir' : 'esq', tras = dx >= 0 ? 'esq' : 'dir';
  const c = {};
  const sorte = Math.random();
  // golpe/poder/pulo valem na borda: solta a tecla na decisão seguinte
  const soltou = k => !m.ctl?.[k];

  if (f.assustado > 0) { c[tras] = true; return (m.ctl = c); }

  // ameaças
  const poderDele = o.estado === 'poder' && o.t < 0.9;
  const nozVindo = l.efeitos.some(e => e.tipo === 'noz' && e.dono !== i && Math.abs(e.x - f.x) < 2 && Math.sign(e.vx) === Math.sign(f.x - e.x));
  if (nozVindo && sorte < 0.6 && soltou('cima')) { c.cima = true; return (m.ctl = c); }
  if (poderDele && sorte < 0.65) {
    if (PULAR_CONTRA.has(o.id) && soltou('cima')) c.cima = true; else c.baixo = true;
    return (m.ctl = c);
  }
  if (o.estado === 'chute' && o.chute === 'rasteira' && dist < 1.7 && sorte < 0.5 && soltou('cima')) { c.cima = true; return (m.ctl = c); }
  if ((o.estado === 'golpe' || (o.estado === 'chute' && o.chute !== 'rasteira')) && dist < 1.6 && sorte < 0.35) { c.baixo = true; return (m.ctl = c); }

  // ataque
  const P = PODERES[f.id];
  if (f.energia >= 100 && P && dist >= P.alcance[0] && dist <= P.alcance[1] && sorte < 0.8 && soltou('poder')) { c.poder = true; return (m.ctl = c); }
  // golpes por sequência (gastam energia; guarda o poder quando a barra está quase cheia)
  if (f.energia >= 35 && f.energia < 90 && dist > 2.2 && sorte < 0.12 && soltou('golpe')) { c.golpe = true; c.seq = 'arremesso'; return (m.ctl = c); }
  if (f.energia >= 25 && f.energia < 90 && dist > 1.4 && dist < 3 && sorte < 0.08 && soltou('golpe')) { c.golpe = true; c.seq = 'investida'; return (m.ctl = c); }
  if (f.energia >= 25 && f.energia < 90 && dist < 1.2 && sorte < 0.06 && soltou('chute')) { c.chute = true; c.seq = 'mortal'; return (m.ctl = c); }
  if (o.defendendo && dist < 1.4 && sorte < 0.45 && soltou('chute')) { c.baixo = true; c.chute = true; return (m.ctl = c); }   // rasteira passa pela guarda
  if (dist > 1.05 && dist < 1.45 && sorte < 0.3 && soltou('chute')) { c.chute = true; return (m.ctl = c); }
  if (f.y > 0.4 && dist < 1.8 && sorte < 0.5 && soltou('chute')) { c.chute = true; return (m.ctl = c); }   // voadora
  if (dist > 1.05) {
    const longe = f.energia >= 100 && P && dist > P.alcance[1];
    if (sorte < 0.85 || longe) c[frente] = true;
    if (sorte > 0.95 && soltou('cima')) c.cima = true;
  } else {
    if (sorte < 0.4 && soltou('golpe')) c.golpe = true;
    else if (sorte < 0.55 && soltou('chute')) c.chute = true;
    else if (sorte < 0.7) c[tras] = true;
    else if (sorte < 0.78 && soltou('cima')) c.cima = true;
    else if (sorte < 0.88) c.baixo = true;
  }
  return (m.ctl = c);
}

// boneco do treino: 'parado' (saco de pancada), 'defende' (fica na guarda), 'pula' (pula sem parar)
// ou 'luta' (o computador de verdade)
export function boneco(l, i, dt) {
  const modo = l.treino?.boneco || 'parado';
  if (modo === 'luta') return cpu(l, i, dt);
  if (modo === 'defende') return { baixo: true };
  if (modo === 'pula') {
    const m = l.ia[i] || (l.ia[i] = {});
    m.tp = (m.tp ?? 0) + dt;
    if (m.tp > 1.1) m.tp = 0;
    return { cima: m.tp < 0.1 };
  }
  return {};
}

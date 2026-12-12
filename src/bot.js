// Piloto automático: freia antes das curvas pelo perfil de velocidade e
// desvia para a faixa livre. Usado no teste e na demonstração do menu.
import { perfilVelocidade, valorEm, DS } from './pista.js';
import { CONDICOES, V_TETO, FAIXAS, pistaDo, psiMax } from './simulacao.js';

const perfis = new Map();
function perfilBot(p, cond) {
  const chave = p.id + cond;
  if (!perfis.has(chave)) { const c = CONDICOES[cond]; perfis.set(chave, perfilVelocidade(p.k, V_TETO, c.aderencia * 0.88, c.freio * 0.8, c.acel)); }
  return perfis.get(chave);
}

export function bot(j) {
  const p = pistaDo(j), c = CONDICOES[j.condicao], perfil = perfilBot(p, j.condicao);
  const ctl = {};
  // velocidade: olha 200 m à frente
  let alvoV = Infinity;
  for (let x = 0; x <= 200; x += DS * 2) {
    const v = valorEm(p, perfil, j.s + x);
    alvoV = Math.min(alvoV, Math.sqrt(v * v + 2 * c.freio * 0.7 * x));
  }
  if (j.vel > alvoV + 1.5) ctl.baixo = true; else ctl.cima = true;

  // faixa: fica na mais próxima livre de carros à frente
  const perigo = j.cars.filter(k => !k.bateu && k.s - j.s > -6 && k.s - j.s < Math.max(22, (j.vel - k.vAtual) * 2.2 + 12));
  let desejado = FAIXAS.reduce((m, l) => (Math.abs(l - j.d) < Math.abs(m - j.d) ? l : m));
  const ocupada = l => perigo.some(k => Math.abs(k.d - l) < 2.6 || Math.abs(k.td - l) < 2.6);
  if (ocupada(desejado)) {
    const livres = FAIXAS.filter(l => !ocupada(l)).sort((a, b) => Math.abs(a - j.d) - Math.abs(b - j.d));
    if (livres.length) desejado = livres[0];
    else ctl.cima = false, ctl.baixo = j.vel > (perigo[0]?.vAtual || 0);
  }
  // volante: pede o ângulo que leva à faixa desejada
  const vdDesejada = Math.max(-c.vlat, Math.min(c.vlat, (desejado - j.d) * 2.2));
  const psiDesejado = Math.asin(Math.max(-0.9, Math.min(0.9, vdDesejada / Math.max(j.vel, 1))));
  ctl.volante = Math.max(-1, Math.min(1, psiDesejado / psiMax(j.vel, c)));
  if (j.derrapagem > 0.05 && j.vel > 20) { ctl.cima = false; ctl.baixo = true; }   // escorregando: alivia
  return ctl;
}

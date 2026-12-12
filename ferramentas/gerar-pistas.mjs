// Gera src/pistas-dados.js a partir do GeoJSON de circuitos (bacinger/f1-circuits, MIT).
// Converte lon/lat em metros (projeção local) e guarda só os circuitos do calendário.
//   node ferramentas/gerar-pistas.mjs dados/f1-circuits.geojson src/pistas-dados.js
import fs from 'node:fs';

const [entrada, saida] = process.argv.slice(2);
if (!entrada || !saida) { console.error('uso: gerar-pistas.mjs <geojson> <saida.js>'); process.exit(1); }

// Calendário 2026, na ordem das etapas.
// condicao: seca | chuva | noite.  rua: circuito de rua (muros colados na pista).
const CALENDARIO = [
  { id: 'au-1953', gp: 'Austrália',        pais: 'AU', condicao: 'seca',  rua: true  },
  { id: 'cn-2004', gp: 'China',            pais: 'CN', condicao: 'seca',  rua: false },
  { id: 'jp-1962', gp: 'Japão',            pais: 'JP', condicao: 'chuva', rua: false },
  { id: 'bh-2002', gp: 'Bahrein',          pais: 'BH', condicao: 'noite', rua: false },
  { id: 'sa-2021', gp: 'Arábia Saudita',   pais: 'SA', condicao: 'noite', rua: true  },
  { id: 'us-2022', gp: 'Miami',            pais: 'US', condicao: 'seca',  rua: true  },
  { id: 'ca-1978', gp: 'Canadá',           pais: 'CA', condicao: 'chuva', rua: true  },
  { id: 'mc-1929', gp: 'Mônaco',           pais: 'MC', condicao: 'seca',  rua: true  },
  { id: 'es-1991', gp: 'Barcelona',        pais: 'ES', condicao: 'seca',  rua: false },
  { id: 'at-1969', gp: 'Áustria',          pais: 'AT', condicao: 'seca',  rua: false },
  { id: 'gb-1948', gp: 'Grã-Bretanha',     pais: 'GB', condicao: 'chuva', rua: false },
  { id: 'be-1925', gp: 'Bélgica',          pais: 'BE', condicao: 'chuva', rua: false },
  { id: 'hu-1986', gp: 'Hungria',          pais: 'HU', condicao: 'seca',  rua: false },
  { id: 'nl-1948', gp: 'Holanda',          pais: 'NL', condicao: 'seca',  rua: false },
  { id: 'it-1922', gp: 'Itália',           pais: 'IT', condicao: 'seca',  rua: false },
  { id: 'es-2026', gp: 'Espanha (Madri)',  pais: 'ES', condicao: 'seca',  rua: true  },
  { id: 'az-2016', gp: 'Azerbaijão',       pais: 'AZ', condicao: 'seca',  rua: true  },
  { id: 'sg-2008', gp: 'Singapura',        pais: 'SG', condicao: 'noite', rua: true  },
  { id: 'us-2012', gp: 'Estados Unidos',   pais: 'US', condicao: 'seca',  rua: false },
  { id: 'mx-1962', gp: 'Cidade do México', pais: 'MX', condicao: 'seca',  rua: false },
  { id: 'br-1940', gp: 'São Paulo',        pais: 'BR', condicao: 'chuva', rua: false },
  { id: 'us-2023', gp: 'Las Vegas',        pais: 'US', condicao: 'noite', rua: true  },
  { id: 'qa-2004', gp: 'Catar',            pais: 'QA', condicao: 'noite', rua: false },
  { id: 'ae-2009', gp: 'Abu Dhabi',        pais: 'AE', condicao: 'noite', rua: false },
];

const geo = JSON.parse(fs.readFileSync(entrada, 'utf8'));
const porId = new Map(geo.features.map(f => [f.properties.id, f]));

const pistas = CALENDARIO.map((c, i) => {
  const f = porId.get(c.id);
  if (!f) throw new Error('circuito não encontrado no GeoJSON: ' + c.id);
  let coords = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates.flat() : f.geometry.coordinates;
  const lat0 = coords.reduce((s, p) => s + p[1], 0) / coords.length;
  const lon0 = coords.reduce((s, p) => s + p[0], 0) / coords.length;
  const R = 6371008.8, k = Math.PI / 180;
  // x = leste, y = norte (metros)
  let pts = coords.map(([lon, lat]) => [
    Math.round((lon - lon0) * k * R * Math.cos(lat0 * k) * 10) / 10,
    Math.round((lat - lat0) * k * R * 10) / 10,
  ]);
  // remove o ponto final repetido (a pista é fechada) e pontos duplicados
  pts = pts.filter((p, j) => j === 0 || Math.hypot(p[0] - pts[j - 1][0], p[1] - pts[j - 1][1]) > 0.5);
  const a = pts[0], b = pts[pts.length - 1];
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 2) pts.pop();
  return {
    id: c.id, etapa: i + 1, gp: c.gp, nome: f.properties.Name, cidade: f.properties.Location, pais: c.pais,
    comprimento: Number(f.properties.length) || 0, condicao: c.condicao, rua: c.rua, pontos: pts,
  };
});

const cab = `// GERADO por ferramentas/gerar-pistas.mjs — não editar à mão.
// Traçados: bacinger/f1-circuits (licença MIT), https://github.com/bacinger/f1-circuits
// Coordenadas em metros: x = leste, y = norte.
`;
const corpo = 'export const PISTAS = [\n' + pistas.map(p => '  ' + JSON.stringify(p)).join(',\n') + '\n];\n';
fs.writeFileSync(saida, cab + corpo);
console.log(`${pistas.length} pistas gravadas em ${saida}`);

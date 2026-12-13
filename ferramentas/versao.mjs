// Depois do build: marca a versão do jogo.js no index.html (jogo.js?v=<hash>).
// Sem isso, um servidor que manda guardar o jogo.js em cache (às vezes por um dia inteiro)
// faz o celular juntar o index.html novo com o jogo.js antigo, e os botões novos não respondem.
import { createHash } from 'node:crypto';
import fs from 'node:fs';

const hash = createHash('sha256').update(fs.readFileSync('jogo.js')).digest('hex').slice(0, 10);
const html = fs.readFileSync('index.html', 'utf8');
const novo = html.replace(/<script src="jogo\.js(\?v=[0-9a-f]*)?"><\/script>/, `<script src="jogo.js?v=${hash}"></script>`);
if (!novo.includes(`jogo.js?v=${hash}`)) { console.error('versao.mjs: não achei <script src="jogo.js"> no index.html'); process.exit(1); }
if (novo !== html) fs.writeFileSync('index.html', novo);
console.log('index.html → jogo.js?v=' + hash);

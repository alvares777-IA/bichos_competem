# Enduro GP · Temporada 2026

Corrida em 3D (three.js) no espírito do Enduro: ultrapasse a cota de carros antes
do tempo acabar. As fases são os 24 circuitos do calendário 2026, com o traçado real
de cada autódromo. Sem login, sem servidor, sem internet.
No menu há também um segundo jogo: a **luta no ringue** entre os corredores (veja abaixo).

## Jogar

Abra `index.html` no navegador (duplo clique serve). O jogo inteiro está em `jogo.js`.

Ao entrar, a **apresentação dos corredores** mostra os oito pilotos lado a lado na garagem;
clique em um (no boneco ou na etiqueta com o nome) e ele dá um passo à frente e acena — e aí,
num puf de fumaça, **vira o bicho de verdade, de quatro**, faz a sua mania e volta a ser piloto
para encarar você. Escolha um para ser o seu — é sempre ele que sai do carro na penalidade — ou
deixe no **aleatório**, e a cada penalidade sai um diferente. Dá para voltar à apresentação a
qualquer hora pelo botão **Corredor** no menu ou **Corredores** na pausa.

| Corredor | Bicho | Mania quando vira bicho | Tique na fila |
|---|---|---|---|
| Trovão | cavalo | empina relinchando, cava o chão com a pata, galopa em volta | — |
| Tonelada | elefante | barrido de circo com a pata erguida, banho de tromba (esguicho), tchau com a tromba | balança a tromba, abana as orelhas |
| Faísca | rato | fareja, corre em zigue-zague, rói um queijo inteiro, barriga cheia | — |
| Miragem | camelo | mastiga de lado, toma ar e **cospe na tela**, ajoelha satisfeito | mastiga sem parar |
| Hibernado | urso | fica de pé e ruge, senta e come mel do pote com a pata | — |
| Noz-Moscada | esquilo | rói uma noz, enfia a noz inteira na bochecha, dá um mortal para trás | enche a bochecha |
| Caramelo | cachorro | festa de dono chegando: pulinhos, corre atrás do rabo, rola de barriga, pula no colo (corações) | língua de fora, rabo abanando |
| Sete Vidas | gato | espreguiça bocejando, caça o laser, dá o bote, finge que nada aconteceu e lambe a pata | balança o rabo |

Cada bicho tem seus sons sintetizados (latido, relincho, barrido, guincho, cuspida, rugido, miado,
ronronar…). Os shows estão em `src/show.js`; os modelos de quatro patas reaproveitam a cabeça e a
cauda dos bípedes (`src/render3d.js`).

- **↑ / W / Espaço** acelera · **↓ / S** freia · **← →** esterça
- **C** troca a câmera (atrás / cockpit) · **M** ou o botão 🔊 liga/desliga o som (também no menu e na pausa) · **P / Esc** pausa
- Controle de videogame (gatilhos + analógico)
- **Celular** (melhor deitado; ao começar, o jogo ocupa a tela toda):
  - **Corrida:** arraste o dedo para os lados na metade esquerda da tela para virar. O volante é analógico e o centro é onde o dedo encostou. Segure **ACELERA** e **FREIO** à direita; dá para escorregar o dedo de um para o outro.
  - **Luta:** o direcional aparece embaixo do dedo, na metade esquerda: ◀ ▶ anda, ▲ pula, ▼ defende, e as diagonais valem para as sequências. À direita ficam 👊 soco, 🦶 chute e ⚡ poder.
  - **⏸** pausa os dois jogos, e o botão **voltar** do celular faz o mesmo que o Esc.
  - No celular não aparece a luta de 2 jogadores.

**Regras:** cada carro ultrapassado vale 10 pontos (se ele te passar de volta, você
perde o ponto e a ultrapassagem); bater a cota da etapa dá +50. Você larga no fundo do grid.

- **Campeonato:** as 24 etapas em ordem, com cota crescente (16 → 25 carros em 90 s)
  e 3 tentativas para a temporada toda.
- **Corrida livre:** qualquer circuito, com recorde por pista.
- **Corrida solo:** sozinho na pista para aprender o traçado — sem tráfego, cota nem relógio.
  Um guia mostra a próxima curva (lado, distância e velocidade recomendada) e fica
  vermelho com **FREIE** no ponto de frenagem. Cada volta mostra a diferença para o seu
  recorde, e a melhor volta de cada circuito fica salva.

**Física:** o carro tem direção própria em relação à pista e só gira o quanto a
aderência deixa (giro máximo = aderência ÷ velocidade). Entrou rápido demais numa curva,
ele não acompanha, aponta para fora e sai pela tangente; esterçar não salva, é preciso
frear. Abaixo do limite, a direção segue a curva sozinha e o volante só troca de faixa.

Não há velocidade máxima fixa: o motor (~760 kW, 800 kg) empurra até o arrasto do ar (∝ v²)
igualar a potência. Cada circuito tem seu acerto aerodinâmico — asa baixa em Monza, Las
Vegas, Baku e Jeddah (~350 km/h), asa alta em Mônaco, Hungria e Singapura, e ar rarefeito na
Cidade do México, onde o carro chega ao limitador da 8ª (~362 km/h). Colado atrás de outro
carro você pega **vácuo** (até 12% menos arrasto, ~+15 km/h; aparece "vácuo" no velocímetro).

**Som:** motor V6 turbo-híbrido sintetizado (explosões a rpm/60 × 3, 8 marchas, corte de
ignição na troca, estalos ao tirar o pé, turbo e assobio do MGU-K na frenagem), limitador
na largada, pneu cantando, vento e Doppler dos carros ultrapassados.

**Escudo virtual:** começa em 100% e cada batida gasta uma parte — em carro ~30–45%
(conforme a diferença de velocidade), no muro de ~10% (raspão) a ~70% (de frente em alta).
Raspar de leve e poças não gastam. Zerou: **penalidade** — o carro freia e encosta sozinho,
o piloto sai, tira o capacete e revela a cabeça de bicho do seu corredor (ou uma sorteada,
no aleatório — bípede, de macacão, com cauda), joga o capacete no
chão, pega de volta, encara o jogador, põe o capacete e entra; são 5 s parado (contando só
depois de parar), com o relógio da etapa correndo e os carros passando. Depois o escudo volta
a 100%. O velocímetro, a marcha e a barra do escudo ficam no topo da tela.

**Condições** (como na corrida real):
- noturnas: Bahrein, Arábia Saudita, Singapura, Las Vegas, Catar, Abu Dhabi
- chuva (aderência 1/3 menor, poças, cota 3 carros menor): Japão, Canadá, Grã-Bretanha, Bélgica, São Paulo
- circuitos de rua têm muro colado na pista; nos autódromos há grama e brita para escapar

## Luta no ringue

No menu, **🥊 Luta no ringue** abre o segundo jogo: os mesmos oito corredores lutando num ringue
montado na reta principal de um dos 24 circuitos (o cenário é o do país: prédios, deserto, chuva,
noite). Visão de lado, como nos jogos de luta clássicos.

- **Contra o computador** (você escolhe o bicho, o do computador é sorteado) ou **2 jogadores** no
  mesmo teclado. Os dois podem escolher o mesmo bicho: o J1 é sempre **azul** e o J2 (ou o
  computador) sempre **vermelho** — macacão, coleira na forma de bicho e anel no chão.
- **3 rounds de 2 minutos**; vence quem ganhar 2. Cada um começa o round com **100% de força** e
  cada golpe tomado tira um pouco; quem zera perde o round (K.O.). Se o tempo acabar, leva quem
  tiver mais força. Empatou em 1×1 no fim: **morte súbita** de 30 s.

| | anda | pula | defende | soco | chute | poder |
|---|---|---|---|---|---|---|
| **J1 (azul)** | ← → | ↑ | ↓ | `.` (ou Ctrl direito, ou 1 numérico) | `;` (ou Shift direito, ou 2 numérico) | Enter (ou 3 numérico) |
| **J2 (vermelho)** | A D | W | X | S | Z | Espaço |

Contra o computador as teclas do J2 também controlam você (Espaço = poder). **Esc/P** pausa.
O botão **❓ Ajuda** (ou a tecla **H**) mostra todas as teclas, golpes, sequências e bichos, no menu
da luta, na escolha, durante a luta (pausa) e na pausa.
Controles de videogame: o 1º controle usado é o J1 e o 2º, o J2 (soco A/X, chute Y/RB, poder B/RT,
defesa ↓ ou LT). Um controle só passa a valer depois que alguém mexe nele — assim controles
"fantasmas" do Windows, com botões presos, não atrapalham.

**Escolha dos bichos:** clique na caixa do jogador (J1, J2, CPU ou Boneco) e depois no bicho;
dá para trocar quantas vezes quiser. Pelo teclado: no modo de 2 jogadores cada um usa as suas
teclas (setas + Enter, A D W X + Espaço); sozinho, as setas e o Enter valem para o jogador
selecionado (Tab troca). O bicho do computador já vem sorteado, mas pode ser trocado.
No ringue, todos são chamados pelo apelido do bicho ("Faísca venceu!"); se os dois escolherem o
mesmo bicho, vira "Faísca azul" e "Faísca vermelho".

**Abertura do round:** antes de cada round uma apresentadora — a versão feminina de um bicho
sorteado (Estrela, a égua; Jujuba, a elefanta; Mimi, a gata…), de quatro patas, com laço, coleira
e saia rosa — atravessa o ringue com a placa do round, senta para a câmera e sai.

O **soco** tira 4%. O **chute** tem três jeitos: em pé alcança mais longe que o soco (6%); no ar
é a **voadora** (7%, a defesa só segura dois terços); agachado (↓ + chute) é a **rasteira** (5%),
que passa pela defesa e derruba, mas quem pula escapa. Com uma perna só (mordida do cachorro) não dá
para chutar. O **poder** só sai com a barra amarela cheia (enche em 6 s, e mais rápido
quando você apanha): num puf o corredor **vira o bicho de quatro**, dá o golpe especial e volta.
**Defender** anula o soco e reduz o poder a um terço; pular escapa das nozes, da mordida e do buraco.

| Bicho | Poder | Efeito |
|---|---|---|
| Elefante | Jato de tromba | água fortíssima empurra até as cordas (15%) |
| Esquilo | Nozes explosivas | cospe três nozes que explodem (6% cada) |
| Cachorro | Mordida | corre, morde e a perna sai voando: 5 s pulando num pé só, sem poder pular (14%) |
| Gato | Toca | cava, some debaixo da lona e pega o adversário por baixo, jogando-o para cima (18%) |
| Camelo | Pescoçada | o pescoço arremessa o adversário longe (16%) |
| Urso | Soco gigante | fica de pé, cresce quase o dobro e soca de cima: o outro fica achatado (20%) |
| Cavalo | Ciclone | galopa em volta e o ciclone gira o adversário no ar (15%) |
| Rato | Careta | uma careta tão feia que o adversário fica 3 s assustado, sem atacar (8%) |

Durante o próprio poder o lutador só sente metade do dano e não é interrompido.

**Sequências de teclas** (gastam parte da barra amarela; → = para a frente, na direção do adversário;
as teclas precisam vir em até meio segundo):

| Sequência | Golpe | Barra |
|---|---|---|
| ↓ → + soco | **Arremesso**: atira o objeto do bicho (ferradura, bola d'água, queijo, cusparada, pote de mel, noz, osso, novelo de lã) · 7% | 35% |
| → → + soco | **Investida**: corre e soca · 8% | 25% |
| ↓ ↑ + chute | **Mortal**: cambalhota chutando para cima, joga o outro no ar · 9% | 25% |

**Treino** (no mesmo menu): sem relógio e sem rounds, contra um boneco com o bicho que você
escolher. A força volta sozinha depois de 2 s sem apanhar, e um nocaute só derruba — ele levanta
com 100%. O painel mostra o dano do último golpe, da sequência, a maior sequência e o total.
Teclas: **1** boneco parado · **2** na guarda · **3** pulando · **4** lutando (o computador) ·
**E** poder sempre cheio (liga/desliga) · **R** recomeça. O placar das lutas não conta o treino.
No **Treino a 2 jogadores** os dois treinam um contra o outro com as teclas da luta normal, com as
mesmas regras (sem relógio, força que volta, E e R) e o painel mostra as estatísticas de cada um.

**Bicho novo vale para os dois jogos:** cabeça/cauda em `BICHOS` e corpo em `QUADRUPEDES`
(`src/render3d.js`), o corredor (com `poder`) em `src/corredores.js`, o show e os sons em
`src/show.js`, o golpe em `PODERES` (`src/luta.js`) e a pose do golpe em `src/luta-poses.js`.

## O que fica salvo (localStorage, chave `enduro.v2`)

- corrida em andamento (a cada segundo, ao pausar e ao fechar a aba): volta pausada
- campeonato entre etapas, com pontos e tentativas restantes
- recorde do campeonato, recorde de pontos e melhor volta por pista, etapa mais longe alcançada
- histórico das últimas 20 corridas, preferências de câmera, som e corredor
- placar das lutas (contra o computador e entre 2 jogadores); luta em andamento não é salva

O save da versão 2D anterior (`enduro.v1`) é ignorado.

## Desenvolvimento

Precisa de Node.js só para alterar o código (jogar não precisa).

```
npm install        # three + esbuild
npm run build      # src/ → jogo.js e marca a versão no index.html (jogo.js?v=…) para o navegador não usar um jogo.js velho do cache
npm run dev        # recompila a cada alteração
npm test           # simula as 24 pistas com o piloto automático
node teste-luta.mjs        # luta: computador × computador nas 64 combinações, poderes, defesa, rounds
node teste-navegador.mjs   # ponta a ponta no Chrome/Edge headless: menus, campeonato, save, solo, som, luta
npm run pistas     # regenera src/pistas-dados.js a partir de dados/f1-circuits.geojson
```

| Arquivo | Papel |
|---|---|
| `src/pistas-dados.js` | traçados em metros (gerado) + calendário, condição e se é de rua (em `ferramentas/gerar-pistas.mjs`) |
| `src/pista.js` | suaviza o traçado, curvatura, perfil de velocidade |
| `src/simulacao.js` | física e regras, sem DOM (testável no Node) |
| `src/bot.js` | piloto automático (teste e demonstração do menu) |
| `src/render3d.js` | cenário 3D de cada circuito e desenho do quadro |
| `src/audio.js` | som sintetizado (motor com marchas, efeitos) |
| `src/luta.js` | luta no ringue: regras, rounds, golpes e poderes, sem DOM (testável no Node) |
| `src/luta-ia.js` | o lutador do computador |
| `src/luta-poses.js` | poses do bípede lutando e do bicho fazendo cada poder |
| `src/main.js` | menus, HUD, controles, salvamento |

Atalhos de depuração na URL: `index.html?pista=mc-1929` começa direto na pista,
`&bot=1` liga o piloto automático, `&t=30` adianta 30 s (`&pe=1`: adianta só acelerando), `&cam=cockpit`, `&modo=solo`, `&bicho=gato` (força o bicho da penalidade), `?tela=livre`, `?tela=menu` (pula a apresentação), `?apres=camelo&ta=3.7` (congela a apresentação nesse instante, para fotos), `?debug` (expõe o estado para o teste de navegador), `?luta=urso-gato&arena=br-1940` começa direto
uma luta de 2 jogadores (`&cpu=1`: contra o computador; `&treino=1`: treino; `&treino=2`: treino a 2; `&bot=1`: o computador luta pelos dois), `?tela=luta`.

## Créditos

Traçados: [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (licença MIT).
Jogo não oficial, sem vínculo com a Fórmula 1. Os carros são modelos genéricos.

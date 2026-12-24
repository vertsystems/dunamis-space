# Dunamis Space — sistema interno da Dunamis

> Mora em `Clientes e Projetos/Dunamis Company/dunamisspace/` desde 26/11/2026 (de 09/11 a 26/11
> em `VERT SYS/dunamiscompany/dunamisspace/`; antes, pasta irmã em `VERT SYS/dunamisspace/`). Instruções aqui valem por cima das do `CLAUDE.md` da
> Dunamis Company: aquele é do Contex OS, feito para marca e conteúdo; esta pasta é código.

## O que é

O sistema online interno da Dunamis Company, no ar em [dspace.verts.me](https://dspace.verts.me):
clientes, contratos, financeiro, tarefas, conteúdo, Pag's Up, DMetric e os outros módulos do
[README.md](README.md). SvelteKit 2 (Svelte 5) + Supabase + Vercel.

## Onde cada coisa está ligada

| O quê | Onde |
|---|---|
| Código | Repositório próprio `vertsystems/dunamis-space` (remote `origin`). Fica fora do git da Dunamis Company pelo `.git/info/exclude` de lá |
| Hospedagem | Vercel, time `vert-projects`, projeto `dunamis-space` (ligado por `.vercel/project.json`). Cada push na `main` publica em produção |
| Variáveis | `.env` local só com o que o dev precisa. As de produção (incluindo `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `DMETRIC_SEGREDO`) ficam no painel da Vercel |
| Banco e arquivos | Supabase, ref `rboenllphxqecjroolzo`. A senha do Postgres fica fora do Drive, em `~/.config/dunamisspace/backup.env` |
| Migrations | `supabase/migrations/`. Aplicar com `set -a; source ~/.config/dunamisspace/backup.env; set +a; node scripts/run_migration.mjs <arquivo>` ou pelo SQL Editor ([docs/BANCO.md](docs/BANCO.md)) |
| Dependências | `~/Documents/repo claude/dspace/node_modules`, com um atalho aqui (o Drive não sincroniza ~30 mil arquivos) |
| Backup | launchd `com.vertsystems.dunamisspace-backup`, dias 10 e 25 ao meio-dia, grava em `backups/` ([docs/BACKUP.md](docs/BACKUP.md)) |

**Se esta pasta mudar de lugar de novo:** o `~/Library/LaunchAgents/com.vertsystems.dunamisspace-backup.plist`
guarda o caminho completo dela. Atualizar o plist e recarregar (`launchctl bootout` + `bootstrap`),
senão o backup para em silêncio. Foi o que aconteceu entre 26/08 e 09/11/2026.

O DGathe (escritório em jogo e a ponte dos agentes) foi retirado em 12/11/2026; o projeto inteiro está guardado em Clientes e Projetos/#StandBy/DGathe/.

## Como trabalhar

- `npm run dev` sobe local na porta 5173. Todas as rotas pedem login
- Antes de commitar: `npm run check` (1 a 3 min) e `npm test -- <arquivo.test.ts>`. O teste roda
  num espelho em disco local, porque o vitest trava dentro do Drive: nunca `npx vitest` direto. A
  bateria inteira (`npm test` sem arquivo) só quando ninguém mais está editando o código
- `npm run build` leva uns 5 min sem imprimir nada até o fim
- Instalar ou atualizar pacote: `npm run deps`, nunca `npm install` nem `npm audit fix` (eles apagam
  o atalho do `node_modules` e recriam a pasta inteira dentro do Drive)
- Terminou e passou na verificação: commit na `main` e push, sem pedir confirmação. O Bruno
  autorizou em 08/09/2026 ("suba direto para o dspace.verts.me"). Commit só dos arquivos do
  trabalho, pelo nome: nunca `git add -A`. Passo a passo, conferência e como voltar atrás:
  [docs/PUBLICAR.md](docs/PUBLICAR.md)
- O banco local é o de produção. Migration que só acrescenta e consulta vão sem perguntar (o Bruno,
  em 09/11/2026: "pode sempre rodar no banco"). Apagar ou alterar dado que já existe e restaurar
  backup: perguntar antes. Como consultar, ensaiar e escrever migration: [docs/BANCO.md](docs/BANCO.md)
- Texto de tela e mensagem de commit em português
- Se o git disser "No commits yet" numa pasta que tem histórico, olhar `.git/refs/heads/`: o Drive
  pode deixar só o `main.lock` no lugar do `main` (aconteceu em 16/11/2026, achado em 30/11).
  Conferir que o hash dentro dele é o último commit (`git log` do `origin/main` ajuda) e renomear
  para `main`
- Mudou algo que vale para a próxima conversa (módulo novo, decisão, caminho, regra): registrar aqui
  sem perguntar. O Bruno, em 30/11/2026: "Pode registrar, sempre."

## Regras do código

- Svelte 5 com runes (`$state`, `$derived`, `$effect`, `$props`). Bulma (Sass) e Tailwind 4
  convivem: siga o padrão da tela vizinha. Ícones do `@lucide/svelte`. Lógica de tela em função
  `.ts` testável com o vitest, com o teste ao lado (`<nome>.test.ts`)
- O sistema visual é um só: `src/lib/styles/design-system.css`, `app.scss` (Bulma com a paleta da
  marca) e os componentes de `src/lib/components/ui/` (Button, Card, DataTable, EmptyState,
  FormShell, Input, Modal, Select, Skeleton, Tabs, Toaster…). Use os de lá antes de criar outro
- Permissão: módulos e níveis (nenhum, ver, editar, excluir) em `src/lib/permissoes.ts`; a
  permissão efetiva vem do banco, pela `tem_permissao`. Módulo novo nasce sem seed: só ceo e admin
  veem até alguém liberar
- Política RLS nova sempre com `(select public.tem_permissao('<modulo>', '<nivel>'))`. A chamada
  direta é avaliada linha a linha (792 ms contra 1 ms no DMetric, em 23/10/2026)
- Rota chamada por cron ou por site de fora entra no `publicRoute` do `src/hooks.server.ts` e
  confere o próprio segredo. Fora do `publicRoute` ela cai no login, nunca roda e não avisa (a
  faxina do SOS ficou parada até 10/10/2026)
- Migration em `supabase/migrations/NNNN_<nome>.sql`, com o bloco "Para desfazer", reaplicável e
  conferida por `node scripts/verificar.js migracao dunamisspace/supabase/migrations` (de
  `Dunamis Company/`). Depois de aplicar, `npm run tipos` regenera `src/lib/database.types.ts`
- Dado de teste no banco leva o prefixo `zz-teste` e é apagado no fim, com a contagem que prova
- A senha do Postgres entra só por `set -a; source ~/.config/dunamisspace/backup.env; set +a`,
  nunca em comando visível, arquivo ou commit: o repositório é público
- `backups/` nunca entra no git: o dump traz as senhas do cofre

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Telas | `src/routes/**/+page.svelte` |
| Servidor | `+page.server.ts`, `+server.ts`, `src/lib/server/` |
| Login e rotas públicas | `src/hooks.server.ts` (`publicRoute`) |
| Tipos do banco | `src/lib/database.types.ts` (`npm run tipos`) |
| DMetric | `src/lib/dmetric/`; coleta pelo `dm.js` em `/api/dm`; botões do PageLinks em `/api/dmetric/botoes` (webhook com segredo próprio); tabelas `dmetric_*`, com dezenas de milhares de linhas. O ranking do painel tem três abas (Sites, PageLinks, Web Apps; pedido do Bruno em 23/12/2026), e a categoria sai do domínio em `categoriaDoSite` (`painel.ts`): `dnms.fun` é PageLinks, `*.verts.me` é Web App, o resto é site. Sistema novo em outro domínio entra nessa função. O período é em botões (`BotoesPeriodo.svelte`) e a barra do painel fica presa no topo ao rolar (abaixo de 1280 px, só o período): pedido do Bruno em 23/12/2026. Não há lista para escolher site: clicar no ranking abre a página dele, e `?site=` redireciona para lá |
| Plany | agendador de posts do Instagram, em `/dtools/plany` (módulo `plany`). Regras e tipos em `src/lib/plany/` (`regras.ts` com os limites do Instagram, `validar.ts`, `robo.ts`, `tipos.ts` com a interface `Publicador`), telas em `src/lib/components/plany/`, gravação em `/dtools/plany/acoes`, robô em `/api/plany/robo`. Ver "Plany" abaixo |
| ARQx | juntar, comprimir e converter PDF e imagem, em `/dtools/arqx` (módulo `arqx`). Motores em `src/lib/arqx/`, telas em `src/lib/components/arqx/` (as quatro em `telas/`, com a `Moldura.svelte` comum). Ver "ARQx" abaixo |
| Vault | o cofre de acessos (login e senha) de cliente, projeto e pessoa, em `/dtools/vault` (módulo `vault`). Regras em `src/lib/vault.ts`, leitura em `src/lib/server/vault.ts`, telas em `src/lib/components/vault/`. A mesma tabela (`cliente_vault`) aparece na área do cliente (`VaultCard`). Ver "Vault" abaixo |
| Pag's Up, PDF de NF e recibo | `src/lib/pagsup/compactarPdf.ts` (a conversão, no navegador), `documentos.ts` (bucket `pagsup-docs`, guarda por 3 meses) e `anexarDocumento` em `store.svelte.ts`. Ver "Pag's Up: PDF de NF e recibo" abaixo |
| CRM | o módulo Comercial (`/comercial`) |
| Crons | `vercel.json` (horário em UTC; Brasília é UTC−3): faxinas do SOS, do Pag's Up e do Plany, robôs e relatórios do DMetric. Todos rodam no máximo uma vez por dia. O que roda a cada minuto (o robô do Plany) está no pg_cron do Supabase (`select * from cron.job`) |
| Visão do sistema | `docs/Sistema-Online-Dunamis-Blueprint.md` e `docs/Sistema-Online-Dunamis-Estrutura.md` |
| Responsividade | `docs/RESPONSIVO.md`; a moldura (sidebar, gaveta, topo) em `src/routes/+layout.svelte`, as regras globais de toque em `src/lib/styles/app.scss` |

## Plany

Agendador de posts do Instagram, montado a partir do roteiro "Módulo de Agendamento de Posts
(Instagram)" que o Bruno mandou em 30/11/2026. Fase 1 é simulação (publicador de mentira); Fase 2
liga a API oficial da Meta.

- **Situação em 06/12/2026:** Fase 1 no ar desde 02/12. Fase 2 no ar desde 06/12 (commit
  `b818efd`): login unificado da Meta, Publicador Instagram e as rotas que a Meta chama. Conta
  simulada continua publicando de mentira; conta conectada publica de verdade. Falta o primeiro
  teste real: conectar o @digitaldunamis no cliente Dunamis Company
- **Banco (migration 0114):** `plany_contas`, `plany_posts`, `plany_midias`, `plany_eventos` (o
  histórico) e `plany_contas_chaves` (chave da Fase 2, RLS sem regra: só o servidor lê). Gravar post
  é `plany_salvar_post` e as ações da fila são `plany_acao`: as duas travam edição em "Publicando" e
  horário em cima da hora. Quem fez cada ação sai do login, por gatilho; evento sem autor é o robô.
  Nome e logo do cliente vêm por `plany_clientes()`, porque quem tem só o Plany não lê o cadastro
- **Telas** gravam por `/dtools/plany/acoes`, que confere as regras de novo (`validar.ts`, as
  mesmas da tela) e recarrega com `invalidate('plany:dados')`
- **Mídias:** sobem direto do navegador para o bucket público `plany-midias` (`preparar.ts`). A
  foto vira JPEG sRGB, recortada e reduzida (WebP não serve: o Instagram só aceita JPEG, MP4 e MOV,
  e baixa o arquivo deste mesmo link). O nome é `<uuid>.jpg`/`.mp4`/`.mov`. **Teto de 50 MB por
  arquivo**, o do plano atual do Supabase (medido em 02/12/2026), abaixo dos 100 MB do Story e dos
  300 MB do Reels. Subir pede o plano pago e mudar `TETO_DO_BUCKET` e o `file_size_limit` juntos.
  Toda mídia sobe com uma miniatura de 480 px (`<uuid>-mini.jpg`), que é o que o calendário e a
  fila mostram
- **Vídeo é comprimido no navegador antes de subir** (`comprimirVideo.ts`, pedido do Bruno em
  15/12/2026): MP4 em H.264 + AAC, no máximo 1080 x 1920, a 5 Mbps, ou menos se for preciso para
  caber nos 50 MB (vídeo longo desce para 720p). Quem converte é o codificador do navegador
  (WebCodecs), pela biblioteca `mediabunny`, carregada só nessa hora. Um vídeo de 26 MB e 12 s saiu
  com 7,5 MB em 2 segundos. **A compressão nunca impede o envio:** sem o codificador, com vídeo HDR,
  com faixa que não converte ou sem ganho, o vídeo sobe como veio (e aí vale o teto de 50 MB).
  O alvo fica acima dos ~3,5 Mbps com que o Instagram regrava, para não perder qualidade duas vezes.
  Testado no Chrome com H.264, HEVC, 4K, vídeo gravado de lado, sem som e com som em PCM
  (15/12/2026); falta um vídeo real de celular e o Safari
- **Limpeza 1 dia depois de publicado** (`limpeza.ts`, mesmo pedido; ele não duplica post antigo):
  a faxina diária (`/api/plany/faxina`, cron da Vercel às 02h25 de Brasília) apaga o arquivo
  original e a capa própria do Reels de post publicado há mais de 24 horas, mantém a miniatura e
  marca a mídia com `arquivo_apagado_em` (migration 0120). Como a faxina roda uma vez por dia, o
  arquivo sai entre 24 e 48 horas depois. Arquivo dividido entre vários posts (várias datas) só sai
  quando o último passou de 1 dia. Foto sem miniatura (enviada antes de 15/12/2026) não é apagada.
  Rascunho, agendado, erro e cancelado não entram. Post sem os arquivos não oferece Duplicar
  (a tela esconde e o servidor recusa). A mesma faxina apaga o arquivo que sobrou sem post
- **Robô:** o pg_cron `plany-robo` roda `plany_robo_chamar()` a cada minuto. Ela só chama
  `/api/plany/robo` (pg_net) quando há post na hora. O segredo nasceu no Vault
  (`plany_robo_segredo`) e só existe lá: a rota confere pelo banco, sem variável na Vercel. A rodada
  (`planyRobo.ts`) pega os posts com `plany_robo_rodada` (UPDATE só se ainda "agendado", SKIP
  LOCKED). Falha temporária tenta de novo em 5, 15 e 30 min (4 tentativas). Preso em "Publicando" há
  15 min vira erro e nunca é republicado sozinho. O job `cron-faxina-historico` limpa o
  `cron.job_run_details`
- **Senha de Instagram nunca é guardada, em fase nenhuma.** A conta entra pelo login oficial; o que
  fica é a chave (token), criptografada e lida só no servidor. Conta simulada nunca chama a Meta
- Horário aparece em Brasília (`America/Sao_Paulo`) e é gravado em UTC (`deBrasilia` e
  `horaEmBrasilia` em `regras.ts`)
- Publicador novo (o real, da Fase 2) implementa a interface `Publicador` de `tipos.ts` e entra em
  `rodarRobo` como `real`; o resto do módulo não muda
- **Fase 2, Instagram de verdade (06/12/2026), pelo login unificado.** O app da Meta é o "Plany by
  Dunamis" (ID 1050902004699018), do portfólio Dunamis Company, ainda em modo de desenvolvimento: só
  conta de quem tem função no app conecta. A Meta não oferece mais a "API com login do Instagram"
  para app novo, então o roteiro original (graph.instagram.com, `instagram_business_*`) não vale:
  - Login em `facebook.com/dialog/oauth` com `config_id` (configuração "Plany - Instagram", ID
    1013222378523694, do Login do Facebook para Empresas), sem `scope`. Tudo em `graph.facebook.com`
    (`VERSAO_GRAPH` em `src/lib/plany/instagram.ts`), permissões `instagram_basic` e
    `instagram_content_publish`. A chave é de usuário do sistema e não vence (`token_expira_em` vazio)
  - Caminho: Contas > "Conectar Instagram" escolhe o cliente e vai a
    `/dtools/plany/contas/instagram/conectar` (cookie com estado aleatório) → Meta → `.../retorno`,
    que troca o código, confere a chave no `debug_token`, acha a conta em
    `/me/assigned_instagram_accounts` (ou nos alvos da permissão) e grava. A volta para Contas leva
    `?instagram=<código>`, traduzido por `mensagemDoRetorno`. Conta que já é de outro cliente não
    muda de cliente; conta simulada com post agendado não vira real (para teste não sair no Instagram)
  - A chave fica em `plany_contas_chaves`, criptografada com AES-256-GCM (`src/lib/server/plany/cofre.ts`),
    com o `meta_usuario_id` do `debug_token` (migration 0115)
  - Publicador Instagram em `src/lib/server/plany/publicadorInstagram.ts`: cria o container, espera
    ficar pronto (até 30 s por rodada), publica e busca o permalink. Vídeo que não fica pronto a tempo
    deixa o `ig_container_id` gravado e a próxima tentativa reaproveita, sem mandar de novo; container
    já publicado nunca é publicado outra vez. Chave inválida ou permissão tirada põem a conta em Erro.
    Limite conhecido: carrossel com vídeo que demora mais que o prazo refaz os filhos a cada tentativa
  - `/api/plany/instagram/desautorizar` e `/api/plany/instagram/excluir-dados` são públicas e só agem
    com o `signed_request` assinado pela chave do app. A primeira apaga a chave e desconecta; a
    segunda também limpa ID e foto e responde `{ url, confirmation_code }`
  - **CSRF:** a Meta chama essas duas rotas com POST de formulário sem Origin, e o SvelteKit recusaria.
    Por isso o `vite.config.ts` tem `csrf.trustedOrigins: ['*']` e a mesma conferência mora no hook
    `origem` do `src/hooks.server.ts`, com exceção só para essas duas rotas. Não tirar uma sem a outra
  - Variáveis da Vercel (dunamis-space, Production): `INSTAGRAM_APP_ID` (o ID do app da Meta),
    `INSTAGRAM_CONFIG_ID`, `INSTAGRAM_APP_SECRET` (Secret) e `CHAVE_CRIPTOGRAFIA_TOKENS` (Secret, 32
    bytes em base64). As chaves nunca passam pela conversa: o Bruno cola, ou a chave nasce e entra direto na Vercel
    (`openssl rand -base64 32 | tr -d '\n' | npx -y vercel@latest env add CHAVE_CRIPTOGRAFIA_TOKENS
    --environment production --sensitive --yes --scope vert-projects`, como em 06/12/2026). Sem alguma delas, o botão
    avisa e o robô manda o post da conta real para Erro. Trocar a `CHAVE_CRIPTOGRAFIA_TOKENS` obriga a
    reconectar todas as contas
  - Antes de ir para a análise da Meta: a política de privacidade (dunamiscompany.pro/privacidade.html)
    precisa do trecho do Plany, e o app precisa de acesso avançado às duas permissões
- **Formato, e não tipo, no editor (pedido do Bruno em 15/12/2026).** A pessoa escolhe Feed, Reels ou
  Story, e o tipo do post, que é o que o banco guarda (`feed_foto`, `carrossel`, `reels`, `story_foto`,
  `story_video`), sai das mídias (`tipoDoFormato` e `tipoDaMidia` em `regras.ts`):
  - Feed: 1 foto é post único; 2 a 10 fotos e vídeos viram carrossel. Um vídeo sozinho é recusado
    com o aviso de usar Reels
  - Reels: um vídeo só
  - Story: até 10 fotos e vídeos de uma vez. **Cada um vira um post**, porque o Instagram publica
    story um a um. Na mesma data eles ficam um minuto um depois do outro, na ordem da lista: o robô
    publica junto tudo o que está na hora, e é o minuto que garante a ordem
- **Várias datas (mesmo pedido):** a seção de data do editor é uma lista, até 20. O mesmo conteúdo
  vira um post por data, dividindo os arquivos do bucket, como no Duplicar
- **Um envio do editor pode gravar vários posts.** A conta de quais nascem é de `src/lib/plany/lote.ts`
  (`desdobrar`), a mesma na tela e no servidor. A gravação é `plany_salvar_lote` (migration 0119), que
  chama `plany_salvar_post` para cada um numa transação só: entram todos ou nenhum. Editando, o
  primeiro atualiza o post aberto e os outros nascem novos. Cada post continua independente na fila
  e no calendário (editar, cancelar, remarcar). Não existe "grupo" no banco
- A conferência do envio é `problemasDaAcaoNoEnvio` (`validar.ts`); `problemasDoPost`, pelo tipo,
  ficou só para a fila publicar um post já gravado
- No simulado, `#teste-erro` na legenda dá falha temporária e `#teste-erro-definitivo`, definitiva
- Quem só tem "ver" no Plany não vê os botões de criar, editar e remarcar

## ARQx

Juntar PDF, Comprimir PDF, PDF para JPG e JPG/PNG para PDF, no estilo do iLovePDF. Pedido do Bruno
em 30/11/2026, no ar em 01/12/2026, logo abaixo do Plany na Home.

- **Nada sai do aparelho e nada é guardado.** O arquivo é lido na memória da aba, o trabalho é feito
  ali e o resultado volta como download. Sem servidor, sem banco, sem Storage, sem localStorage e
  sem IndexedDB. Ferramenta nova do ARQx segue a mesma regra; o que precisar de servidor é outra
  conversa com o Bruno
- **"Finalizado" apaga tudo:** solta os arquivos e revoga as URLs de download. Os `File` ficam num
  `Map` privado da `SessaoArqx` (`sessao.svelte.ts`), fora do estado reativo: um `$derived` sem
  leitor guardava o último valor e segurava os arquivos. Fechar ou recarregar a página também apaga
- Os motores (`juntar.ts`, `comprimir.ts`, `pdfParaJpg.ts`, `imagensParaPdf.ts`) recebem e devolvem
  bytes, sem tocar em tela, e são carregados só no clique. O contrato entre motor e tela é o
  `tipos.ts`; erro com mensagem pronta é `ErroArqx`, reconhecido pelo `name`
- O tipo do arquivo vem dos primeiros bytes (`detectarTipo`), não da extensão. Limites, nomes de
  download e a pausa para o navegador respirar (`cederAVez`) moram em `arquivos.ts`. No celular os
  limites são menores (`limites()`, `LIMITES_CELULAR`), calculados pela memória, ainda sem teste
  num iPhone de verdade
- Comprimir tem três níveis: leve (regrava sem perder nada), recomendada (reduz as fotos para
  200 DPI no tamanho em que aparecem e mantém o texto) e extrema (cada página vira imagem). Não
  converte a cor. Foto CMYK e cinza é refeita num worker (`fotoCmyk.worker.ts` + `jpegCru.ts`, com
  imports estáticos para o worker sair num arquivo só). Sem ganho, o arquivo mantém o nome
- Vários arquivos de saída (PDF para JPG com mais de uma página, Comprimir em lote) viram ZIP,
  montado como `Blob` aos pedaços (`ArquivoSaida.blob`)
- O pdf.js tem um worker só por aba, encerrado no `destruir()` da sessão
- Juntar recusa PDF com senha, inclusive a que só impede edição (extrato, boleto). Aceitar pediria
  um decifrador próprio; a saída hoje é o Comprimir extremo ou "Imprimir > Salvar como PDF"
- JPG/PNG para PDF começa em "Da imagem" com margem Nenhuma (pedido do Bruno em 09/12/2026): a
  página é a própria imagem, sem branco. Pequena e Grande acrescentam 20 e 40 pt de branco em
  volta, também em "Da imagem". Em A4 e Carta a imagem entra inteira e sobra branco quando o
  formato é diferente (a tela avisa)
- Teste no navegador sem login: prévia temporária em `/pagamentos/zz-prev-arqx`, apagada antes de
  publicar (ver "Testar e conferir")

## Vault

Cofre de acessos num lugar só, com busca. Pedido do Bruno em 09/12/2026, no ar no mesmo dia, logo
abaixo do ARQx na Home. Nasceu para substituir a planilha "Acessos e Senhas" (`#Core/Pass` do
Drive), que continua valendo até ele dizer que a ferramenta está 100%.

- **Uma tabela só, `cliente_vault`** (migrations 0051 e 0116), vista de dois lugares: o cartão Vault
  da área do cliente (`VaultCard`, `/cadastro/[id]`) e a ferramenta (`/dtools/vault`). Mexer num
  lugar aparece no outro
- **Dono:** cada acesso é de um cliente, de um projeto ou de uma pessoa (`escopo` + `cliente_id`,
  `projeto_id` ou `pessoa_id`; uma regra no banco garante um dono só, do tipo certo). Pessoa é
  colaborador com cargo ceo: o Bruno e a Aline
- **Quem vê o quê é o banco que decide (RLS da 0116), não a tela:**
  - cliente: quem tem o módulo `vault` (a equipe tem "ver")
  - cliente marcado "só a direção" (`restrito`) e projeto: ceo, admin ou super-admin
  - pessoa: só ceo
  - a função é `vault_direcao(p_so_ceo)`. Cada ramo da política é um `(select ...)` sem coluna da
    linha, para o Postgres calcular uma vez por consulta
- **Chave de 4 dígitos (migration 0122, 24/12/2026, pedido do Bruno).** Uma chave só, da direção.
  Quem acerta libera o cofre por 7 dias naquele login daquele aparelho (`session_id` do token); outro
  aparelho ou login novo pede de novo. A trava é a política restritiva `cliente_vault_chave`, que
  vale também para o cartão da área do cliente: sem chave, zero linhas
  - A cada 5 erros da mesma pessoa: 15 min, 1 h, depois 24 h. Sequência, repetição e ano são recusados
  - Trocar pede a chave atual e fecha os outros aparelhos. Não há "esqueci a chave" na tela: o
    comando está no cabeçalho da 0122, e só se roda com pedido do Bruno
  - Textos em `src/lib/vaultChave.ts`, ações em `src/lib/server/vaultChave.ts`, tela em `ChaveVault`.
    O campo é `text` com bolinhas, não `password`, para o navegador não oferecer guardar a chave
- **A senha de login fica em texto no banco**, como já era no cofre do cliente (decisão de produto da
  0051). O Bruno foi avisado e aprovou trazer os acessos pessoais assim (09/12/2026)
- **Banco, cartão, pagamento e carteira são registros `tipo = 'financeiro'` (migration 0117), com o
  sigilo criptografado.** Agência, conta, número e código do cartão, senhas, Pix e frase da carteira
  viajam num JSON só, trancado com AES-256-GCM no servidor (`src/lib/server/vaultSegredos.ts`, sobre o
  cofre do Plany) e gravado na coluna `segredos`. Em texto ficam só instituição, tipo, titular, login
  e observações
  - A lista nunca traz o sigilo. Ele abre um registro por vez, pela ação `revelar`, que consulta com o
    RLS de quem pediu antes de usar a chave. Editar abre o sigilo primeiro, porque salvar regrava o
    conjunto inteiro
  - Três travas no banco: financeiro nunca tem `senha` em texto, acesso comum nunca usa `segredos`, e
    financeiro de cliente é sempre "só a direção". O `atualizar` confere o `tipo`, para um formulário
    não gravar por cima do registro do outro tipo
  - **Chave: variável `CHAVE_CRIPTOGRAFIA_VAULT` da Vercel** (Production, Secret, criada em
    09/12/2026). A cópia de segurança está em `~/.config/dunamisspace/vault.env`, fora do Drive, ao
    lado do `backup.env`. **Sem a chave o financeiro não abre nunca mais**: nunca trocar nem apagar a
    variável sem antes regravar todos os registros, e nunca pôr a chave no `.env` do projeto (ele mora
    no Drive, junto dos backups do banco). No dev local, sem a variável, a tela avisa e não grava
  - Carga inicial (09/12/2026): a aba Financeiro da planilha entrou por um script local que lê a mesma
    chave e tranca no mesmo formato (`v1.<iv>.<tag>.<cifra>`, base64url)
- **Campos a mais que a planilha tinha:** `entra_por` (conta que dá entrada quando não há senha
  própria), `dois_fatores`, `recuperacao` e `situacao` (ativo, conferir, arquivado). Arquivado some
  da lista do dia a dia, mas a busca ainda acha
- **Categoria "Banco de Dados"** (16/12/2026, pedido do Bruno): Supabase e outros bancos entram nela,
  não em "Site / Hospedagem". A lista é fechada (`VAULT_CATEGORIAS` em `src/lib/vault.ts`)
- **Busca** (`casaComBusca`): todas as palavras, em qualquer campo e no nome do dono, sem acento.
  Nunca procura dentro da senha. "Senha repetida" compara o texto exato entre os acessos que a
  pessoa enxerga (`senhasRepetidas`)
- As ações (`criar`, `atualizar`, `excluir`) estão no `+page.server.ts` da rota e contam as linhas
  tocadas: o RLS não dá erro quando a pessoa não alcança a linha, só não grava
- O formulário da ferramenta (`AcessoForm`) não mexe no responsável do acesso; o da área do
  cliente (`VaultForm`) não mexe no dono nem nos campos novos
- O verificador de migration acusa dois falsos positivos na 0116 (linhas do `drop not null` e do
  `check` com `is not null`)
- **Carga da planilha (09/12/2026):** entraram 82 acessos de login (36 do Bruno, 33 da Aline, 9 da
  Dunamis Company marcados "só a direção", 2 do Realzão e 2 da Casa do Tita) e os registros da aba
  Financeiro. Os 9 da Lojas Mari não entraram: 8 já estavam no sistema com a mesma senha
- **Carga dos projetos (09/12/2026):** os 18 acessos que estavam escritos na descrição dos 6 projetos
  (Vercel, GitHub e Supabase de cada um, mais a senha do banco do Meufinanceiro) entraram no Vault
  com dono projeto
- **A tela Projetos saiu do Administrativo (24/12/2026, pedido do Bruno).** As senhas saíram das
  descrições, conferidas uma a uma contra o Vault. A tabela `projetos` fica: é ela que dá nome ao dono
  do acesso. Nunca apagar uma linha dela sem olhar o Vault (a 0123 faz o banco recusar). Projeto novo
  se cria no formulário do Vault (De quem é: Projeto, "+ Projeto novo"). O logo de marca (`MarcaIcon`, `marcas.ts`) ficou sem uso
- **Conferido pelo Bruno, logado, em 09/12/2026:** a tela e a abertura de um registro financeiro
  ("tá tudo ok"). As duas diferenças da Lojas Mari foram resolvidas no mesmo dia: o sistema estava
  certo e a planilha foi corrigida. Falta ele decidir se a planilha continua existindo

## Pag's Up: nome do cliente nas planilhas

As três planilhas de pagamento (semanal do Cronograma, Negociações e Planilha Mensal) levam no título
e no nome do arquivo o **cliente escolhido no topo** (`pagsup.selectedClientName`, passado em
`opts.cliente`). Até 15/12/2026 tinham "Lojas Mari"/"LM" fixo e a da Rede Bazzar saía como Lojas Mari.
Nada de nome de cliente escrito à mão em `excel.ts`; o teste `excel.test.ts` cobra isso.

## Pag's Up: PDF de NF e recibo

O PDF anexado a um pagamento é convertido no navegador antes de subir. Teto de **250 KB por arquivo,
com cor**, pedido do Bruno em 15/12/2026 (era 70 KB, em quatro tons de cinza, e ele achou a qualidade
ruim). O teto mora em dois lugares que mudam juntos: `LIMITE_DOC` em `compactarPdf.ts` e o
`file_size_limit` do bucket `pagsup-docs` (migration 0118).

- **Ordem das tentativas (`ETAPAS`), vale a primeira que couber:** o PDF como veio, com o texto
  intacto; depois a página como imagem em cor a 200 DPI; por fim, só em PDF de várias páginas, preto
  e branco puro
- **Dois jeitos de guardar em cor:** "foto" (um JPEG da página) e "camadas" (a letra numa imagem
  nítida de 16 ou 4 tons e a cor numa imagem pequena por baixo, que o PDF junta pelo modo de
  mesclagem Luminosity). As camadas são o que deixa uma página cheia de texto caber em 250 KB com
  cor e letra nítida; em JPEG puro ela passa de 600 KB
- **Foto de papel é limpa antes** (`limparPapelCor`): o papel vira branco, sem sombra nem amarelado,
  e a tinta mantém a cor. PDF digital, captura de tela e página escura não são tocados
- **A camada de cor leva uma máscara** de onde há tinta colorida. Sem ela o leitor do Mac (Quartz)
  pinta pontinhos verdes e magenta no papel branco. Conferido em 15/12/2026 no pdf.js, no Quartz e
  no leitor do Chrome
- **Calibrar ou mexer na qualidade:** rodar o `compactarPdf` de verdade fora do navegador, com as
  opções `abrirPdf`, `criarCanvas` e `paraJpeg` (pdf.js `legacy` + `@napi-rs/canvas`, que já estão
  no `node_modules`) e `etapas` para forçar uma tentativa. Olhar o resultado em mais de um leitor
  (`sips -s format png arquivo.pdf` usa o Quartz). Medido em recibos de teste: foto de celular
  simples 233 KB e página A4 densa de scanner 234 KB (camadas, 200 DPI, 16 tons); foto com muito
  grão 212 KB (4 tons); 3 páginas 216 KB (150 DPI, 4 tons, ainda com cor)
- O banco não guarda como cada PDF foi convertido. Para medir os já enviados, baixar do bucket e ler
  as imagens com o pdf-lib (filtro, bits por pixel, tamanho em pixels)
- Os PDFs enviados antes de 15/12/2026 continuam em cinza: melhorar um deles é anexar o original de novo

## Celular, tablet e computador

Todas as telas foram revistas em 02/12/2026, medidas de 360 a 1920 px. O guia completo está em
[docs/RESPONSIVO.md](docs/RESPONSIVO.md). O essencial:

- Faixas do Tailwind, sem breakpoint próprio: celular até 767, tablet `md:` (768), computador
  `lg:` (1024). Abaixo de 1024 não há sidebar, e a navegação vai para a gaveta do botão ☰
- `pointer-coarse:` aumenta alvos só no toque (44px). Texto de leitura com 12px ou mais
- DataTable vira cartões no celular sozinha (rótulo vem de `meta.label`); Modal vira folha que sobe
  do pé. Use os dois em vez de montar tabela ou overlay à mão
- Nada de `overflow-x-hidden` para esconder estouro, `100vw` ou `h-screen`: conserte o filho
- O botão SOS ocupa o canto de baixo à direita: barra presa no pé precisa desviar dele

## Testar e conferir

- Tela nova ou mexida: conferir em 390 (toque) e 1366, como manda o "Como conferir" de
  [docs/RESPONSIVO.md](docs/RESPONSIVO.md)
- Tela com login, sem sessão: teste a função que a tela usa, ou faça uma prévia temporária numa rota
  pública, apagada antes de publicar. Passo a passo em [docs/TESTAR.md](docs/TESTAR.md)
- Permissão de verdade se testa rodando o mesmo SQL como duas pessoas, numa transação desfeita
  ([docs/BANCO.md](docs/BANCO.md))
- Produção se confere no domínio final (dspace.verts.me), nunca na URL `.vercel.app`, que cai na
  proteção de login da Vercel

## Segurança: o que merece olho

- O repositório `vertsystems/dunamis-space` é público: código, documento e comentário ficam
  visíveis para qualquer um
- As rotas públicas (`/login`, `/redefinir-senha`, `/aprovar`, `/pagamentos/`, `/relatorio/`, os
  crons, o robô do Plany, as duas rotas da Meta do Plany e `/api/dm`) conferem token ou segredo sozinhas. Rota pública nova é ponto de auditoria, e
  prévia `zz-prev-` esquecida em `/pagamentos/` é exposição
- As funções `SECURITY DEFINER` do portal de aprovação
- **Conta logada não basta, precisa ser da equipe (migration 0121, 24/12/2026).** Um gatilho em
  `auth.users` recusa login novo que não seja `@dunamiscompany.com.br` nem esteja em Equipe. Pessoa
  com e-mail de fora: cadastrar em Equipe antes de criar o login no Supabase, senão ele responde
  "Database error". Ninguém se cadastra sozinho em `colaboradores`
- Política nunca com `using (true)` para `authenticated`: tabela de módulo usa `tem_permissao`; tabela
  da equipe toda (Organyze, rotina) usa `(select public.equipe_ativa())`
- Ensaio de migration em produção: sonda numa função só, dentro do banco, com `lock_timeout` e
  `statement_timeout`. Consulta por consulta, a transação fica aberta minutos segurando as tabelas
- Dado pessoal guardado: CPF/CNPJ, Pix, telefone de prestador e de cliente e o cofre de acessos (módulo
  `vault`), que desde 09/12/2026 também guarda acessos de projeto e pessoais da direção. Política nova
  no `cliente_vault` se ensaia como direção e como equipe antes de aplicar ([docs/BANCO.md](docs/BANCO.md))
- Auditoria, de `Dunamis Company/`: `node scripts/auditar-rls.js dunamisspace` e
  `node scripts/vazamento.js dunamisspace` (depois de um build)

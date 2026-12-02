# Celular, tablet e computador

Como o dspace se adapta à largura da tela. Saiu da revisão geral de responsividade de 02/12/2026,
quando as 64 telas foram medidas em 360, 390, 768, 1024, 1366 e 1920 px e ajustadas. Tela nova ou
mexida segue o que está aqui.

## Faixas

São as do Tailwind. Não crie outras (600px, 900px…).

| Faixa | Largura | Tailwind | Moldura |
|---|---|---|---|
| celular | até 767 | sem prefixo, `max-md:` | sem sidebar; gaveta pelo botão ☰; recuo 16px |
| tablet | 768 a 1023 | `md:` (`max-lg:` para limitar) | sem sidebar; gaveta e departamentos no topo; recuo 24px |
| computador compacto | 1024 a 1279 | `lg:` (`max-xl:`) | sidebar 200px; recuos 24px |
| computador | 1280+ | `xl:` | sidebar 244px; recuos 40px; coluna de no máximo 1600px |

- O divisor entre celular e tablet é o `md` (768). O `sm:` (640) serve só para ajuste fino dentro
  do celular, como duas colunas com o aparelho deitado
- Em `<style>` ou SCSS, use exatamente `(max-width: 767.98px)`,
  `(min-width: 768px) and (max-width: 1023.98px)` e `(min-width: 1024px)`
- **Toque:** `pointer-coarse:` no Tailwind ou `@media (pointer: coarse)`. É o que aumenta os alvos
  sem mexer no computador com mouse

Largura útil do conteúdo, já sem recuos e sidebar: 360→328 · 390→358 · 768→720 · 1024→752 ·
1366→1002 · 1920→1236.

## Moldura (`src/routes/+layout.svelte`, `app.scss`)

- Abaixo de 1024 a sidebar some. A navegação vai para uma gaveta: departamentos em 2×2, as áreas do
  departamento, perfil e Sair no pé. A gaveta trava o fundo, prende o Tab, fecha com Esc, com toque
  fora e ao navegar
- Topo do celular: ☰, logo, atualizar e avatar, todos com 44px
- `app.html` tem `lang="pt-BR"` e `viewport-fit=cover`, para a área segura do iPhone valer
- Campos (`input`, `select`, `textarea`, `[contenteditable]`) têm 16px no celular por regra global,
  para o iPhone não dar zoom. Se um campo compacto cortar o texto, ajuste altura e padding, não a
  fonte
- Os avisos (Toaster) descem do topo no celular e ficam no canto de baixo do tablet em diante
- O pé do conteúdo deixa folga para o botão SOS (`--ds-content-pb`)
- Variáveis da moldura (use, não redefina): `--ds-topbar-full` (altura da barra fixa, já com a área
  segura; é o `top:` de um elemento `sticky`), `--ds-topbar-space`, `--ds-gutter-left`,
  `--ds-gutter-right`, `--ds-content-gap`, `--ds-safe-top`, `--ds-safe-bottom`
- Camadas: topo `z-30`, SOS `z-40`, gaveta e Modal `z-50`, avisos `z-60`. Barra fixa de uma tela
  fica abaixo de 40
- O menu marca só a área de endereço mais comprido que casa com a rota (`/comercial/kanban` não
  acende também o Dashboard)

## Componentes de `ui/`

**DataTable.** Por padrão (`celular="cartoes"`), até 767px cada linha vira um cartão. A 1ª célula
é o título, e as outras viram "RÓTULO … valor", com o rótulo vindo de `meta.label`. Coluna com
`label: ''` (ações) fica sem rótulo; `rotuloCelular: ''` mantém o cabeçalho no computador e tira o
rótulo só no cartão. No lugar do cabeçalho aparece um seletor "Ordenar por". Por célula:
`<td data-celular="oculto">` some no celular e `<td data-celular="cheio">` ocupa a largura toda.
`celular="rolar"` mantém a tabela, rolando de lado com a 1ª coluna presa: serve para planilha e
números que se comparam por coluna. Use sempre dentro de `<Card padding="none" class="overflow-hidden">`.
Tabela crua (`<table>` sem DataTable) se migra para a DataTable ou vai num
`<div class="overflow-x-auto">` com a 1ª coluna `sticky left-0 bg-surface`.

**Modal.** No celular é uma folha que sobe do pé: cabeçalho fixo, corpo rolando por dentro e
fundo travado. Com FormShell dentro, o rodapé Salvar/Cancelar gruda no pé da folha sozinho. Botões
próprios vão no snippet `rodape`. Não ponha `max-h`, `overflow` nem `h-screen` no conteúdo. Overlay
feito à mão (`fixed inset-0` fora do Modal) não ganha nada disso: troque pelo Modal.

**Tabs e SegmentedNav** rolam de lado dentro da própria faixa e trazem a aba ativa à vista. O pai
flex precisa de `min-w-0`.

**Formulários.** Uma coluna no celular (`grid gap-4 md:grid-cols-2`, nunca `grid-cols-2` sem
prefixo). Campo de largura fixa no computador é `wrapperClass="w-full sm:w-56"`. Teclado certo:
`type="email"`, `type="tel"`, `inputmode="numeric"` (CPF, CNPJ, CEP), `inputmode="decimal"`
(dinheiro). Button, Input, Select e Checkbox já têm 44px no toque.

## Padrões de tela

- **Cabeçalho com ações:** `flex flex-wrap items-start justify-between gap-3`, título com
  `min-w-0`, botões com `max-sm:w-full max-sm:*:flex-1`
- **Filtros em chips:** faixa que rola,
  `flex gap-2 overflow-x-auto [scrollbar-width:none] max-md:-mx-4 max-md:px-4`
- **Grade de cartões:** `grid gap-4 sm:grid-cols-2 xl:grid-cols-3`; KPIs
  `grid grid-cols-2 gap-3 lg:grid-cols-4`. Todo item com texto leva `min-w-0`; nome comprido,
  `truncate` com `title`; números, `tabular-nums`
- **Kanban:** faixa que rola de lado com `snap-x`, coluna `w-[85vw] max-w-80 shrink-0` no celular.
  Arrastar no toque é ruim, então a troca de etapa também existe por menu
- **Gráficos e calendários:** largura medida do pai (`bind:clientWidth`), nunca fixa. Mês que não
  cabe a 360px vira lista ou semana no celular
- **Barra presa no pé:** `pb-[calc(0.75rem+var(--ds-safe-bottom))]`, reservando o espaço no fim da
  página. O SOS fica no canto de baixo à direita: barra presa no pé do celular ou do tablet acaba
  embaixo dele (no editor do Plany ela só prende do computador em diante)

## Tamanhos mínimos

- Texto de leitura com 12px ou mais (`text-xs`); corpo no celular com 14px (`text-sm`). Nada de
  `text-[0.6rem]`, `text-[0.65rem]` ou `text-[0.68rem]` em texto que se lê. Exceções: selo de 2 a
  3 letras (CargoBadge) e número em bolinha de contagem (11px)
- Alvo de toque com 44px, só no toque: `pointer-coarse:min-h-11 pointer-coarse:min-w-11`. Link de
  texto numa linha cresce sem mexer no layout com
  `pointer-coarse:-my-3 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center`
- Ação que só aparece no hover precisa de `pointer-coarse:opacity-100`

## O que não fazer

- Esconder estouro com `overflow-x-hidden` na página, no `main` ou no `body`. Conserte o filho
  (`min-w-0`, `flex-wrap`, `truncate`, `overflow-x-auto` no contêiner certo)
- Usar `100vw`, `w-screen`, `h-screen` ou `100vh` (no celular, `min-h-dvh`)
- Fixar largura em px sem `max-w-full`
- Tirar função do celular com `hidden`. Reorganize em menu, folha ou lista

## Como conferir

- Playwright com o Chrome instalado (`chromium.launch({ channel: 'chrome' })`), contexto com
  `hasTouch` e `isMobile` abaixo de 1024, nas seis larguras acima. Meça: largura do documento maior
  que a janela, elementos fora da tela, alvos menores que 44px no toque e texto menor que 12px
- `page.screenshot({ fullPage: true })` desliga a emulação de toque (o `pointer: coarse` vira
  `fine`) e o print sai com o visual de mouse. Estique a janela até a altura da página e tire um
  print normal
- Falsos positivos: o link "Pular para o conteúdo" (`sr-only`, 1×1), checkbox de 16px dentro de
  `<label>` (o alvo é o rótulo) e o selo "SM" do avatar
- Tela com login precisa de sessão. Na revisão de 02/12/2026 foi um usuário temporário `zz-teste`
  só com "ver", inativo, criado com o OK do Bruno e apagado no fim com a contagem que prova. Senha
  de teste é credencial: cada vez pede o OK dele

# Sudoeste Tech — Site de Vagas (v1)

Site de vagas de TI de Francisco Beltrão, Pato Branco e região, no domínio sudoestetech.com.br.
Substitui o site atual, que lê uma planilha do Google Sheets, por um sistema com banco de dados
em que as empresas verificadas cadastram as próprias vagas.

Os requisitos completos estão em `docs/requisitos.md`. Leia o arquivo inteiro antes de mudar
qualquer coisa. Este arquivo é só um resumo; se os dois divergirem, vale `docs/requisitos.md`.

## Stack

- **Supabase** (plano gratuito): PostgreSQL, autenticação, storage para os logos, tarefas
  agendadas (pg_cron) e Row Level Security.
- **Next.js** hospedado na **Cloudflare**, no domínio sudoestetech.com.br (DNS já na Cloudflare).
- **Resend** para os e-mails transacionais.
- Tudo nos planos gratuitos por enquanto.

Referência visual: o site antigo, no repositório `sudoestevagaspr-cloud/sudoestevagaspr-cloud.github.io`
(HTML estático no Cloudflare Pages). Usar só a identidade visual (cores, fontes, estilo dos cards).
Não reaproveitar a lógica do Google Sheets.

## Regras de trabalho

1. Construir em fases, uma por vez. Parar no fim de cada fase para o Luan testar.
2. Antes de cada fase, apresentar o plano e esperar aprovação.
3. Se algo não estiver definido nos requisitos, perguntar ao Luan em vez de decidir sozinho.
4. Não implementar nada da seção "Fora da v1".
5. Explicar as decisões técnicas importantes de forma direta, com o porquê (o Luan está estudando).
6. Nunca colocar chaves, senhas ou tokens no código. Usar variáveis de ambiente
   (e um `.env.example` sem valores reais).
7. Atualizar este arquivo ao terminar cada fase.

## Regras principais dos requisitos

**Atores:** admin (Luan, acesso total, login com verificação em duas etapas), empresa (um login
por empresa) e candidato (sem login).

**Empresas**
- Pré-cadastro com CNPJ, razão social, nome fantasia, e-mail e telefone; aceite dos termos de uso
  e da política de privacidade.
- CNPJ consultado na BrasilAPI; o admin vê razão social e situação na Receita.
- Fila de aprovação. Aprovada: e-mail com link (que expira) para criar a senha. Nunca enviar senha.
- A empresa edita logo, descrição, site, redes sociais e telefone. CNPJ e razão social só o admin.
- Empresa suspensa: login bloqueado e todas as vagas saem do ar na hora.
- Exclusão de conta (LGPD): apaga telefone e e-mail; as vagas antigas ficam no histórico só com
  o nome da empresa.

**Vagas**
- Origem: cadastrada pela empresa (vai ao ar sem aprovação, inclusive na edição) ou curada pelo
  admin (empresa vira registro sem login; se depois pedir acesso, ativa-se o login e as vagas
  ficam ligadas a ela).
- Obrigatórios: cargo, área principal, nível, contrato, modalidade, cidade, atividades,
  requisitos, link de candidatura, data de encerramento. Nível, contrato e modalidade aceitam mais
  de uma opção; na vaga curada, o nível pode ficar vazio e o prazo pode ser "não informado"
  (decisões 26 e 27).
- Opcionais: até 2 áreas secundárias (só para busca), salário (faixa ou "a combinar"), benefícios,
  PcD, como se candidatar, observação. Só curadas: fonte e data de conferência.
- Status: ativa, encerrada pela empresa, expirada, removida pelo admin, suspensa.
  Vagas nunca são apagadas.
- Sai do ar na data de encerramento ou após 30 dias sem confirmação (e-mail com botões de um
  clique + lembretes); vale o que vier primeiro. Curadas: a checagem vai para o admin.
- Candidatura é sempre externa (link da empresa). O site não guarda dados de candidatos.

**Listas fixas** (mantidas pelo admin): contratos, níveis, modalidades, áreas e cidades.

**Busca e filtros:** texto (cargo, empresa, tecnologia); filtros de cidade, modalidade, nível e
área. Vaga que aceita remoto aparece em qualquer cidade filtrada; a só remota é exibida como
"Remoto — empresa de [cidade]" (decisão 28).

**Card e página:** logo opcional (sem logo, quadrado com iniciais); link próprio e legível
(ex.: `/vagas/analista-de-ti-jr-unimed-pato-branco`) com prévia para WhatsApp e Instagram.

**Planos e limites**
- Tabela de planos com o limite de vagas ativas. Plano gratuito: 2 vagas ativas.
- Vagas curadas não contam no limite.
- Limite personalizado por empresa, com "válido até" opcional e histórico de liberações
  (quem, quando, limite, validade, motivo). Ao vencer, vagas já publicadas continuam no ar; só
  novas publicações ficam bloqueadas.
- Ao bater no limite, mostrar só: "Você atingiu o limite de 2 vagas ativas. Para anunciar mais
  vagas, entre em contato pelo e-mail sudoestevagaspr@gmail.com." Nenhum plano ou preço aparece.
  Registrar quantas vezes cada empresa bateu no limite.

**Reports:** o candidato reporta; o admin avalia; só report procedente gera e-mail à empresa.

**Não funcionais**
- RLS no banco: uma empresa nunca lê nem edita vagas de outra.
- Lista de vagas em cache na Cloudflare, consultando o banco só quando algo muda.
- Métricas (visualizações e cliques para candidatura) somadas por vaga por dia.
- Usuários em tabela separada de empresas; cidades, empresas e áreas reaproveitáveis no futuro.
- Exportação automática do banco uma vez por semana.
- Sem migração automática da planilha: o admin recadastra as vagas atuais como curadas.

**Fora da v1:** cursos e eventos, banco de talentos, vários logins por empresa, desenvolvimento
quebrado em especialidades, planos pagos e vaga em destaque.

## Decisões do Luan (complementam os requisitos)

Respondidas no plano da Fase 1 (23/11/2026):

1. CNPJ obrigatório no pré-cadastro; opcional na empresa de vaga curada (exigido quando ela pedir login).
2. Ao reativar uma empresa suspensa, as vagas voltam ao ar se estiverem no prazo e couberem no limite.
3. Empresa recusada pode fazer novo pré-cadastro com o mesmo CNPJ; o pedido recusado fica guardado.
4. Report: motivo de uma lista (golpe ou vaga falsa, já preenchida, link quebrado, informação errada,
   conteúdo discriminatório, outro) + texto opcional. Não pede e-mail do candidato.
5. Data de encerramento: no máximo 90 dias depois da publicação; a empresa pode adiar dentro desse máximo.
6. Vaga encerrada ou expirada não volta ao ar; a empresa duplica e publica uma nova.
7. O link (slug) da vaga fica fixo depois de publicado.
8. Salário em reais, mensal, com três situações: faixa, "a combinar" ou não informado.
9. Redes sociais da empresa: LinkedIn e Instagram.
10. O admin pode liberar mais vagas para uma empresa pelo limite personalizado, mesmo sem planos pagos.

Confirmadas no fim da Fase 1 (23/11/2026):

11. A vaga fica no ar até o fim do dia de encerramento, no horário de Brasília.
12. Na exclusão de conta ficam nome fantasia, razão social e CNPJ; e-mail e telefone são apagados.
13. Fonte e data de conferência são opcionais nas vagas curadas.
14. O link de candidatura aceita `https://`, `http://` e `mailto:`.

Respondidas no plano da Fase 2 (23/11/2026; plano em https://claude.ai/artifact/4MBLBAf3Hg59KFjJjG7BYZ):

15. O sudoestetech.com.br passa para o site novo no fim da Fase 4. Até lá, o novo fica no endereço de
    teste da Cloudflare (`*.workers.dev`).
16. Links antigos (`vaga.html?id=...`) levam para a lista de vagas.
17. Vaga fora do ar: aviso "Esta vaga não está mais no ar" e as vagas abertas logo abaixo, sem os
    dados da vaga antiga.
18. Até a Fase 3, a chamada "Tem vaga de TI na região?" continua como no site antigo (formulário do
    Google, Direct e e-mail). Na Fase 3 ela vira o pré-cadastro.
19. O contador GoatCounter (visitas do site todo, sem cookies) continua; as métricas por vaga ficam no banco.
20. Selo "Nova" por 7 dias depois da publicação.
21. Ordenações: mais recentes (padrão), prazo mais próximo, cargo de A a Z e de Z a A.
22. Filtros só de cidade, modalidade, nível e área (sem filtro de contrato).
23. As vagas são marcadas para o Google para Vagas (dados estruturados `JobPosting`).
24. Termos de uso e política de privacidade: Claude escreve um rascunho na Fase 3 para o Luan revisar.
25. Cache das páginas no R2 da Cloudflare (o checkout do R2 pode pedir cartão; o uso fica no grátis).

Respondidas no cadastro das primeiras vagas reais (23/11/2026; também anotadas em `docs/requisitos.md`):

26. Nível, contrato e modalidade aceitam mais de uma opção em qualquer vaga ("Júnior ou Pleno",
    "CLT ou PJ", "Presencial ou Híbrido"). Contrato e modalidade: pelo menos um em toda vaga. Nível:
    pelo menos um na vaga da empresa; a curada pode ficar sem nível (a fonte nem sempre informa), e
    aí aparece só em "Todos os níveis".
27. Vaga curada pode ter prazo não informado: o admin escolhe a data em que ela sai do ar, e o site
    mostra "Prazo não informado, candidate-se logo" no lugar da data. Na vaga da empresa o prazo é
    sempre informado.
28. Vaga com alguma modalidade remota aparece no filtro de qualquer cidade. "Remoto — empresa de
    [cidade]" só na vaga que é só remota; a "Híbrido ou Remoto" mostra a cidade.

Respondidas no plano da Fase 3 (05/12/2026; plano em https://claude.ai/artifact/XW44W37vfTHWVj5AFmUi4z):

29. Termos de uso e política de privacidade: o responsável é Luan Henrique da Silva Grun (sem CPF),
    com o contato sudoestevagaspr@gmail.com e o foro de Francisco Beltrão-PR.
30. O painel mostra quantas vagas ainda cabem ("Vagas no ar: 1 de 2"), sem plano nem preço.
31. O link dos e-mails de convite e de nova senha vale 3 horas. Vencido, a página `/senha` oferece
    mandar outro.
32. Teste da Fase 3 antes do merge: a branch de produção do Worker aponta para a branch da fase
    durante o teste, no banco de verdade, com empresas de teste que um comando pronto apaga no fim.
    O roteiro inclui uma empresa tentando ler e alterar os dados da outra pelo console do navegador.
33. O pré-cadastro aceita CNPJ que a BrasilAPI mostra como não ativo (baixado, inapto, suspenso); o
    admin vê a situação na aprovação (Fase 4).
34. Links para empresas: no topo, "Anunciar vaga" (pré-cadastro) no lugar de "Tem vaga? Envie aqui";
    no rodapé, "Área da empresa", "Termos de uso" e "Privacidade". O login fica fora do topo.

Respondida durante a Fase 3 (05/12/2026; também anotada em `docs/requisitos.md`):

35. Vaga curada ligada a uma empresa que ganhou login: aparece no painel dela, que pode encerrar e
    duplicar, mas não editar (só o admin). A curada não conta no limite; editar o texto seria um jeito
    de anunciar além dele. O banco barra (gatilho `t05_curada_so_encerra`).
36. Os e-mails de login (convite e nova senha) saem pelo Resend já na Fase 3, como SMTP do Supabase
    Auth: desde 03/06/2026 projeto gratuito novo não edita os modelos com o e-mail embutido, que
    também só manda para a equipe do projeto. Domínio `avisos.sudoestetech.com.br`, remetente
    `nao-responda@avisos.sudoestetech.com.br`, chave do Resend só no SMTP do Supabase.

Respondida no teste da Fase 3 (05/12/2026):

37. Ao criar ou trocar a senha pelo link do e-mail, a pessoa entra direto no painel e os outros
    aparelhos são desconectados (`signOut({ scope: "others" })`). O Supabase já invalida as outras
    sessões na troca de senha; o login que já estava aberto em outro aparelho dura até 1 hora.

## Banco de dados (Supabase)

Guia da Fase 1 para o Luan: `docs/fase-1-banco.md`.

- **Migrations** em `supabase/migrations/`, em ordem pelo nome. Nunca altere uma migration já
  aplicada: crie outra. Dados das listas fixas ficam em migration; `supabase/seed.sql` é só para o banco local.
- **Testes** em `supabase/tests/testes_seguranca.sql` (roda no SQL Editor do Supabase ou com
  `npm run db:test` no banco local, que sobe com `npm run db:start`). Toda regra nova de acesso
  ganha um teste ali. O script desfaz tudo o que cria.
- **Schema `privado`**: funções auxiliares (não expostas na API). `privado.eh_admin()` exige login
  com duas etapas (`aal2` no token). `privado.minha_empresa_id()` devolve vazio se a empresa não está ativa.
- **Toda tabela nova**: `enable row level security` logo após o `create table`, `grant` explícito
  para `anon`/`authenticated`/`service_role` e políticas. Visitante não lê tabelas internas.
  O projeto foi criado com a liberação automática de tabelas novas para a API desligada, e a
  migration `20261123040900` faz o mesmo no banco local: sem `grant`, nem o servidor acessa a tabela.
- **Projeto do Luan**: o projeto `sudoestetech`, na região **São Paulo** (`sa-east-1`), criado em
  03/12/2026 no lugar do primeiro, que tinha ficado em West US (Oregon) por engano. As 12 migrations
  foram aplicadas de uma vez pelo SQL Editor, com um arquivo que junta todas na ordem (commit
  `40fe2d5`, `supabase/banco-completo.sql`; o esquema montado saiu igual ao das migrations uma a uma).
  As 2 vagas reais foram cadastradas de novo com a data original (23/11), o segredo do aviso foi
  copiado do projeto antigo (`configurar_aviso_ao_site(endereco, segredo)`) e os 94 testes rodaram lá.
  O projeto antigo ficou pausado como cópia de segurança. Migration nova vai para o projeto com o
  link do arquivo e o passo a passo do SQL Editor. Antes de usar `supabase db push`
  lá, conferir com `supabase migration list` e marcar as já aplicadas com `supabase migration repair`.
  Migration que muda colunas da vitrine quebra o site no ar até o código novo ser publicado: mande
  primeiro só a migration, espere o Luan aplicar e só depois publique o código (o build lê o banco).
- **Travas por gatilho** (`t10_antes_de_gravar` em `empresas` e `vagas`): admin e empresa usam o
  mesmo papel `authenticated`, então quais colunas a empresa pode mudar é decidido no gatilho, por
  uma lista de colunas permitidas. `privado.tem_acesso_total()` = admin, service_role, SQL Editor ou
  função do banco.
- **Limite de vagas**: gatilho `t20_checar_limite` (erro `ST001`). O site publica por
  `rpc('publicar_vaga', { dados })`, que registra a tentativa em `limite_atingido` e devolve a mensagem.
- **Vitrine**: o site público lê só a visão `vagas_publicas`, que roda com a permissão do dono
  (`security_invoker = false`) de propósito. Não troque para `security_invoker = true`.
- **Listas da vaga** (migration `20261123060000`): `niveis`, `contratos` e `modalidades` são listas
  de ids (`uuid[]`), como `areas_secundarias`. O gatilho t10 confere cada id (existe e está ativo) e
  guarda as listas sem repetidos e em ordem. A vitrine traz `niveis_nomes`/`niveis_slugs` (e o mesmo
  para contratos e modalidades) na ordem das listas fixas, mais `aceita_remoto` e `somente_remoto`.
  `prazo_informado = false` só em vaga curada (check `vagas_prazo_obrigatorio_fora_das_curadas`).
- **Link da vaga** (`privado.gerar_slug_vaga`): cargo + empresa + cidade, sem repetir a cidade quando
  ela já está no nome da empresa (`analista-de-ti-jr-unimed-pato-branco`). Depois de publicado, não muda.
- **Datas** sempre com `privado.hoje()` (horário de Brasília). A vaga fica no ar até o fim do dia
  `encerra_em`.
- **Nada é apagado**: sem DELETE em vagas; exclusão de conta é `rpc('excluir_conta_empresa')`, que
  apaga contato e login. Arquivos do Storage são apagados pela API do Storage, não por SQL.
- **Aviso ao site** (migration `20261123050000`): gatilhos `t95_avisar_site` (um aviso por
  transação) em `vagas`, `empresas`, `cidades`, `areas`, `niveis`, `modalidades` e `contratos`, e o
  pg_cron `avisar-site-meia-noite` (03:00 UTC), chamam `privado.avisar_site()`, que faz o POST em
  `/api/revalidar` pelo pg_net. Endereço e segredo ficam no Vault (`aviso_site_endereco`,
  `aviso_site_segredo`), gravados por `privado.configurar_aviso_ao_site(endereco)`. Tabela nova cujo
  dado aparece no site ganha o mesmo gatilho. O banco local fica sem o Vault configurado depois de
  `npm run db:reset` (os testes do navegador contam com isso).
- **Painel da empresa** (migration `20261205120000`): `rpc('minha_conta')` (papel, empresa, status,
  `vagas_no_ar` e `limite`; security definer, filtra por `auth.uid()`), `rpc('checar_limite_de_vagas')`
  (antes de abrir o formulário de vaga nova; no limite registra em `limite_atingido`), visão
  `metricas_por_vaga` (`security_invoker = true`), tamanho máximo dos textos (checks) e o gatilho
  `t05_curada_so_encerra` (decisão 35; roda antes do t10 pela ordem alfabética).
- **Comandos do SQL Editor** em `supabase/scripts/` (funções `pg_temp`, nada fica no banco):
  `aprovar-pre-cadastro.sql` (até o painel do admin: cria a empresa do pedido ou liga a uma existente,
  e liga o login convidado) e `apagar-dados-de-teste.sql` (só CNPJs que começam com `TESTE`; o teste
  do navegador usa os dois, trocando o exemplo da última linha).

## Site (Next.js na Cloudflare)

Guia da Fase 2 para o Luan: `docs/fase-2-site.md` (Cloudflare, Vault e roteiro de teste).
Guia da Fase 3: `docs/fase-3-empresa.md` (Auth do Supabase, Resend, modelos de e-mail e roteiro).

- **Next.js 16 (App Router) + OpenNext** (`@opennextjs/cloudflare`) num Worker chamado
  `sudoestetech-site`. As APIs do Next 16 mudaram (ex.: `revalidateTag` pede 2º argumento,
  `error.tsx` recebe `retry`): consulte a documentação que vem em `node_modules/next/dist/docs/`.
  TypeScript, Tailwind v4 (cores em `app/globals.css`, `@theme`) e Montserrat guardada no site.
- **Cache (ISR clássico, sem Cache Components)**: o OpenNext ainda não suporta Cache Components
  por completo. Páginas com `revalidate = false`; `/vagas/[slug]` e a imagem de prévia são geradas
  na primeira visita (`generateStaticParams` vazio) e guardadas no R2 (`sudoestetech-cache`); as
  datas das invalidações ficam no D1 (`sudoestetech-cache-tags`); fila no Durable Object
  `DOQueueHandler`. `/api/revalidar` (Bearer `REVALIDAR_SEGREDO`, comparação em tempo constante)
  faz `revalidatePath("/", "layout")`, que descarta todas as páginas de uma vez. Sem consultas ao
  banco entre uma mudança e outra (medido no teste da Fase 2).
- **Leitura do banco** só no servidor, em `lib/dados.ts`: `fetch` na API REST com a chave
  publicável (`cache: "force-cache"`, etiqueta `vagas`), lendo `vagas_publicas` e as listas. Sem
  supabase-js no servidor. **No navegador** (`lib/api-navegador.ts`): `rpc/registrar_metrica`
  (uma vez por dia por vaga, marca no localStorage, sem cookie), `insert` em `reports` e em
  `pedidos_cadastro` (pré-cadastro em `/anunciar`, com campo armadilha para robôs e BrasilAPI só para
  preencher a razão social).
- **Área da empresa** (Fase 3): `/entrar`, `/senha`, `/painel`, `/painel/vaga` (`?editar=` ou
  `?duplicar=`) e `/painel/empresa` são páginas estáticas iguais para todos (`noindex`); os dados vêm
  do navegador direto ao Supabase com `supabase-js` (`lib/supabase-navegador.ts`: sessão no
  localStorage `sudoestetech:sessao`, sem cookie, `detectSessionInUrl: false`). Quem protege é o
  banco (RLS e gatilhos), não a tela. `components/painel/AreaDaEmpresa.tsx` confere a conta
  (`minha_conta`) e dá o contexto `usePainel()`. Regra do lint `react-hooks/set-state-in-effect`:
  buscar numa função fora do componente e aplicar no `.then` dentro do efeito, com uma flag `ativo`.
- **E-mails de login**: modelos em `supabase/templates/` (no banco local, pelo `config.toml`; no
  projeto do Luan, colados em Authentication > Emails). O link é
  `{{ .SiteURL }}/senha?token_hash=...&type=invite|recovery`, e o código só é usado no clique em
  "Criar senha" (`verifyOtp` + `updateUser`), para antivírus de e-mail não gastar o link. Validade
  3 horas, senha mínima 8, cadastro livre desligado (login só por convite). O Site URL do Supabase
  é o endereço do site (workers.dev até o fim da Fase 4).
- **Cloudflare durante o teste de uma fase**: a branch de produção do Worker (Settings > Builds >
  Production, campo que salva sozinho) aponta para a branch da fase e volta para `main` antes do
  merge. Os builds de prévia (Previews Base) estão desligados desde 05/12/2026.
- **Busca, filtros e ordem** rodam no navegador sobre a lista inteira (`lib/vagas.ts`) e vão para o
  endereço (`/?cidade=...&nivel=...&q=...&ordem=...`). Nível e modalidade casam com qualquer opção da
  vaga; as opções viram texto com `juntarComOu` ("CLT ou PJ"). Vaga sem prazo informado vai para o fim
  em "Prazo mais próximo" e não manda `validThrough` ao Google; vaga com vários contratos manda
  `employmentType` como lista.
- **Variáveis**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e
  `NEXT_PUBLIC_SITE_URL` entram no código na hora do build (na Cloudflare: variáveis de build);
  `REVALIDAR_SEGREDO` é segredo do Worker (variável de execução). Modelo em `.env.example`; no
  computador, `.env.local`. `npm run build` apaga `.next/cache/fetch-cache` antes (script
  `prebuild`) para nunca montar páginas com dados de um build anterior.
- **Fora do domínio principal** (`*.workers.dev`, computador): `noindex` e o GoatCounter não conta.
- **Logos** com `<img>` (o otimizador de imagens do Next pediria o Cloudflare Images). Na Fase 3, cada
  logo novo deve ir com nome de arquivo novo e atualizar `empresas.logo_path` (o gatilho avisa o site).
- **Plano gratuito da Cloudflare**: 10 ms de CPU por requisição, com alguma tolerância. Montar uma
  página leva uns 30 ms (a imagem de prévia, uns 70 ms), mas isso só acontece depois de uma
  mudança; as visitas comuns saem do cache (~3 ms). Se aparecer erro de CPU no painel do Worker, a
  saída é o plano pago (US$ 5/mês; perguntar ao Luan antes) ou trocar a prévia gerada pelo logo.
  Medido no teste de 23/11/2026 (dia atípico: 3 deploys e várias mudanças, cada uma refazendo as
  páginas): 0 erros "Exceeded CPU Time Limits"; CPU P50 26 ms, P90 86 ms, P99 229 ms; 22 consultas
  ao Supabase em 82 requisições. Reconferido em 03/12/2026 (30 dias com pouquíssimas visitas): 0 erros
  de qualquer tipo; CPU P50 38 ms, P99 226 ms; memória até 38 MB. A mediana fica alta porque, com
  tão poucas visitas, quase toda visita é a primeira depois de uma mudança ou da meia-noite.
  Reconferir quando o site novo assumir o domínio principal (fim da Fase 4).
- **Testes**: `npm test` (regras, Vitest, `tests/unidade`), `npm run test:e2e` (Playwright, celular e
  computador, `tests/navegador`; antes `npm run db:start` e `npm run db:reset`; para testar a prévia
  da Cloudflare, `npm run cf:preview` e `ENDERECO_DO_SITE=http://localhost:8787 npm run test:e2e`),
  `npm run lint` e `npm run typecheck`. Em 05/12/2026: 92 de regras, 53 no navegador (5 pulados no
  celular de propósito) e 106 do banco. `tests/navegador/empresa.spec.ts` faz o caminho inteiro da
  empresa com e-mails no Mailpit local, empresas de CNPJ `TESTE...` (apagadas antes e depois) e roda
  `docs/fase-3-teste-console.js`, o mesmo comando que o Luan cola no console com a segunda empresa.

## Fases

- [x] Fase 1: modelagem do banco no Supabase (tabelas, relacionamentos, listas fixas, planos
  com limite personalizado por empresa) e políticas de Row Level Security.
  Concluída em 23/11/2026, depois do teste do Luan no projeto dele.
- [x] Fase 2: site público com listagem, busca, filtros e página de cada vaga com link próprio.
  Concluída em 23/11/2026, depois do teste do Luan na Cloudflare (roteiro em `docs/fase-2-site.md`),
  com as 2 primeiras vagas reais (Cresol e Unimed) cadastradas como curadas.
- [x] Fase 3: pré-cadastro e painel da empresa.
  Concluída em 05/12/2026, depois do teste do Luan no banco de verdade (roteiro em
  `docs/fase-3-empresa.md`, com o ataque pelo console barrado nas 15 tentativas). Até a Fase 4, a
  aprovação é feita à mão (pedido em `pedidos_cadastro`, convite pelo Supabase e
  `supabase/scripts/aprovar-pre-cadastro.sql`).
- [ ] **Fase 4: painel do admin.** ← próxima (apresentar o plano antes)
- [ ] Fase 5: e-mails automáticos e tarefas agendadas.

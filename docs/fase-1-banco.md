# Fase 1: banco de dados e segurança

O banco da v1 está pronto em `supabase/migrations/`, com Row Level Security (RLS) em todas as tabelas e 80 testes automáticos que conferem quem pode fazer o quê. Este guia mostra como aplicar no seu Supabase, como testar e por que as decisões principais foram tomadas.

## Como as tabelas se ligam

```mermaid
erDiagram
    planos ||--o{ empresas : "limite de vagas"
    empresas ||--o| usuarios : "login (1 por empresa na v1)"
    empresas ||--o{ vagas : publica
    empresas ||--o{ liberacoes_limite : "histórico de limites"
    empresas ||--o{ limite_atingido : "tentativas além do limite"
    pedidos_cadastro }o--o| empresas : "vira empresa ao aprovar"
    vagas ||--o{ metricas_vaga_dia : "visualizações e cliques"
    vagas ||--o{ reports : denúncias
    cidades ||--o{ vagas : ""
    areas ||--o{ vagas : "área principal"
    niveis ||--o{ vagas : ""
    contratos ||--o{ vagas : ""
    modalidades ||--o{ vagas : ""
```

| Tabela | Para que serve |
| --- | --- |
| `planos` | Planos com o limite de vagas no ar. Começa só com "Gratuito" (2 vagas). |
| `cidades`, `areas`, `niveis`, `contratos`, `modalidades` | Listas fixas. Itens nunca são apagados, só desativados. |
| `empresas` | Empresas com login ou sem login (as das vagas curadas). |
| `usuarios` | Liga o login do Supabase ao papel (admin ou empresa). |
| `pedidos_cadastro` | Fila de pré-cadastros. Ao aprovar, vira (ou se liga a) uma empresa. |
| `vagas` | As vagas. Nunca são apagadas. |
| `liberacoes_limite` | Histórico dos limites personalizados: quem, quando, limite, validade, motivo. |
| `limite_atingido` | Cada vez que uma empresa tentou publicar além do limite. |
| `metricas_vaga_dia` | Visualizações e cliques em "Candidatar-se", somados por vaga por dia. |
| `reports` | Denúncias de vagas, avaliadas pelo admin. |
| `vagas_publicas` (visão) | A vitrine: só vagas no ar e só dados públicos. É o que o site público lê. |

## O que mudou em relação ao plano

Três ajustes apareceram ao implementar. Nenhum muda o que o sistema faz para você.

1. **Pré-cadastro numa tabela própria (`pedidos_cadastro`).** Antes ele ia para `empresas` com status "pendente". Separado, o visitante sem login só consegue inserir nessa tabela, um pedido recusado fica guardado e a empresa pode tentar de novo com o mesmo CNPJ (sua resposta 3). Por isso a tabela `vaga_areas_secundarias` deu lugar a ela e o total continua 14.
2. **Áreas secundárias numa coluna de lista da própria vaga**, e não numa tabela à parte. Assim a vaga e as áreas são gravadas juntas, numa operação só, e a regra "até 2, diferentes da principal" fica escrita direto na tabela.
3. **Campos travados por gatilho, e não por permissão de coluna.** O admin e as empresas usam o mesmo papel do PostgreSQL (`authenticated`), e a permissão por coluna não separa os dois. O gatilho consegue: ele confere quem está gravando antes de aceitar a mudança.

## Como aplicar no seu Supabase

### 1. Criar o projeto

1. Em [supabase.com](https://supabase.com), crie um projeto no plano gratuito, na região **South America (São Paulo)**, que fica mais perto dos usuários. Confira a região antes de criar: o primeiro projeto acabou em West US (Oregon) e foi refeito em São Paulo em 03/12/2026. Guarde a senha do banco num gerenciador de senhas, nunca num arquivo do repositório.
2. Em **Data access**, no mesmo formulário: deixe marcado **Enable Data API**, deixe **desmarcado** **Grant API access to new tables automatically** e marque **Enable RLS on new tables automatically**. O banco já dá as permissões tabela por tabela, então uma tabela nova nunca fica exposta por esquecimento.

### 2. Rodar os arquivos do banco no SQL Editor

Os arquivos ficam na pasta [`supabase/migrations/`](../supabase/migrations/). Cada um monta uma parte do banco e roda **uma vez só, nesta ordem**:

| # | Arquivo | O que cria |
| --- | --- | --- |
| 1 | [`20261123040000_base.sql`](../supabase/migrations/20261123040000_base.sql) | Schema `privado` e funções de apoio (datas, CNPJ, links) |
| 2 | [`20261123040100_listas_fixas_e_planos.sql`](../supabase/migrations/20261123040100_listas_fixas_e_planos.sql) | Planos e listas fixas, já com os itens |
| 3 | [`20261123040200_empresas_e_usuarios.sql`](../supabase/migrations/20261123040200_empresas_e_usuarios.sql) | Empresas, logins, pré-cadastros e históricos do limite |
| 4 | [`20261123040300_vagas.sql`](../supabase/migrations/20261123040300_vagas.sql) | Vagas e as regras de status e de limite |
| 5 | [`20261123040400_metricas_e_reports.sql`](../supabase/migrations/20261123040400_metricas_e_reports.sql) | Métricas por dia e denúncias |
| 6 | [`20261123040500_funcoes_publicas.sql`](../supabase/migrations/20261123040500_funcoes_publicas.sql) | Funções que o site chama (publicar vaga, liberar limite, excluir conta, métricas) |
| 7 | [`20261123040600_seguranca_rls.sql`](../supabase/migrations/20261123040600_seguranca_rls.sql) | Quem pode ler e gravar cada tabela (RLS) |
| 8 | [`20261123040700_vitrine_publica.sql`](../supabase/migrations/20261123040700_vitrine_publica.sql) | A visão `vagas_publicas`, que o site público lê |
| 9 | [`20261123040800_storage_logos.sql`](../supabase/migrations/20261123040800_storage_logos.sql) | A pasta de logos no Storage |
| 10 | [`20261123040900_permissoes_do_servidor.sql`](../supabase/migrations/20261123040900_permissoes_do_servidor.sql) | Permissões da chave secreta do servidor |

Para cada arquivo, na ordem:

1. Clique no nome do arquivo na tabela acima. No GitHub, clique no botão de copiar (**Copy raw file**, dois quadradinhos no alto, à direita do código).
2. No painel do Supabase, abra o **SQL Editor** no menu da esquerda e clique em **New query** (o **+** ao lado das abas).
3. Cole com Ctrl+V e clique em **Run** (ou Ctrl+Enter).
4. Deve aparecer **Success. No rows returned**. Se o Supabase mostrar um aviso de operação destrutiva (**destructive operation**), pode confirmar: ele aparece por causa de palavras como `delete` nas regras de segurança, e nada é apagado.

Se algum arquivo der erro, pare e me mande a mensagem de erro. Rodar de novo um arquivo que já deu certo só dá erro de "already exists", sem estragar nada.

**Pelo terminal (opcional, para mais tarde).** Dá para aplicar tudo de uma vez com `npx supabase link --project-ref <id do projeto>` e `npm run db:push`. Se você já rodou os arquivos pelo SQL Editor, não use o `db:push` antes de falar comigo: ele não sabe que os arquivos já foram aplicados e tentaria criar tudo de novo.

### 3. Ajustes no painel

1. Em **Authentication > Sign In / Providers**, desligue **Allow new users to sign up**. Ninguém cria conta sozinho: o admin convida a empresa depois de aprovar o pré-cadastro.
2. Confira em **Authentication > Multi-Factor** que o **TOTP** (app autenticador) está ligado. Ele já vem ligado nos projetos novos.

Não coloque a senha do banco nem as chaves do projeto em nenhum arquivo do repositório.

## Como testar

### Os testes automáticos

Depois dos 10 arquivos, abra [`supabase/tests/testes_seguranca.sql`](../supabase/tests/testes_seguranca.sql), copie do mesmo jeito, cole numa query nova do SQL Editor e clique em **Run**. Aqui o aviso de operação destrutiva aparece com certeza (o teste tenta apagar vagas para conferir que é barrado); pode confirmar. A primeira linha do resultado deve ser:

```
RESUMO: 80 de 80 testes passaram
```

O script cria empresas, usuários e vagas de teste, "entra" como visitante, como empresa A, empresa B e admin, confere o que cada um consegue fazer e no final desfaz tudo. Nenhum dado de teste fica no banco. Se algum teste falhar, a coluna `detalhe` mostra o motivo.

Alguns exemplos do que ele confere:

- a empresa B não vê, não edita e não encerra vagas da empresa A;
- a 3ª vaga no plano gratuito é barrada com a mensagem exata dos requisitos, e a tentativa fica registrada;
- vagas curadas não contam no limite, e o limite personalizado (com validade e motivo) libera mais vagas sem trocar o plano;
- suspender a empresa tira as vagas do ar na hora; reativar devolve as que estão no prazo, até o limite;
- o admin só tem acesso de admin depois da verificação em duas etapas;
- a vitrine não tem e-mail, telefone nem CNPJ;
- o servidor (chave secreta) acessa tudo o que precisa, mas também não apaga vagas nem mexe nos históricos;
- excluir a conta apaga e-mail e telefone, remove o login e mantém o nome nas vagas antigas.

Também conferi tudo isso pela API de verdade do Supabase rodando aqui (login com senha, código do app autenticador, upload de logo pelo Storage): 36 de 36 verificações passaram.

### Mexendo você mesmo

No SQL Editor você é o dono do banco, então as travas de empresa não valem ali. Para ver o banco como o site vê, use o **Table Editor** ou estes exemplos:

```sql
-- Cadastrar uma cidade
insert into public.cidades (nome) values ('Pato Branco');

-- Uma empresa sem login e uma vaga curada para ela
insert into public.empresas (nome_fantasia) values ('Empresa Exemplo') returning id;

-- (desde a migration 20261123060000, nível, contrato e modalidade são listas)
insert into public.vagas (empresa_id, cargo, area_principal_id, niveis, contratos,
                          modalidades, cidade_id, atividades, requisitos,
                          link_candidatura, encerra_em)
select e.id, 'Analista de Suporte Júnior',
       (select id from public.areas where slug = 'suporte-tecnico-e-help-desk'),
       array(select id from public.niveis where slug in ('junior')),
       array(select id from public.contratos where slug in ('clt')),
       array(select id from public.modalidades where slug in ('presencial')),
       (select id from public.cidades where slug = 'pato-branco'),
       'Atender chamados.', 'Windows e redes.', 'https://exemplo.com.br/vaga',
       current_date + 30
  from public.empresas e where e.nome_fantasia = 'Empresa Exemplo';

-- A vitrine, como o site público vai ler
select slug, cargo, empresa_nome, cidade_nome, modalidades_nomes from public.vagas_publicas;
```

Para ver como um visitante, troque o papel no seletor do SQL Editor (onde aparece `postgres`) para `anon` e rode `select * from public.empresas;`. O resultado é um erro de permissão negada, enquanto `select * from public.vagas_publicas;` funciona. Volte o seletor para `postgres` depois.

### Seu usuário de admin (pode ficar para a Fase 4)

Em **Authentication > Users > Add user**, crie seu usuário com e-mail e senha. Copie o **UID** dele e rode:

```sql
insert into public.usuarios (id, papel) values ('<UID copiado>', 'admin');
```

O app autenticador é cadastrado no primeiro login do painel do admin, na Fase 4. Até lá, as permissões de admin pela API ficam bloqueadas, de propósito.

## Aviso que você vai ver no Supabase

O **Security Advisor** do painel deve mostrar o aviso **Security Definer View** para `vagas_publicas`. É esperado. A visão roda com a permissão de quem a criou de propósito: ela mesma é a regra de acesso (só vagas no ar e só colunas públicas). Se ela rodasse com a permissão do visitante, o site público não conseguiria mostrar as vagas, porque o visitante não tem acesso às tabelas.

## Decisões técnicas e o porquê

- **Regras no banco, não só nas telas.** A chave que o site usa é pública: qualquer pessoa consegue copiá-la do navegador e chamar a API direto. Por isso o RLS e os gatilhos garantem as regras mesmo sem passar pelo site.
- **RLS ligado na criação de cada tabela, negando tudo.** Uma tabela sem política não aparece para ninguém. Se uma migration falhar no meio, nada fica exposto.
- **Permissão (GRANT) explícita para cada papel.** São duas barreiras: o GRANT diz se o papel pode tocar na tabela, e o RLS filtra quais linhas. O projeto não dá GRANT sozinho para tabelas novas, então cada tabela recebe só o que cada papel precisa: `anon` (visitante), `authenticated` (empresa ou admin logado) e `service_role` (o servidor). A chave secreta ignora o RLS, mas sem GRANT nem ela entra.
- **Schema `privado` para as funções auxiliares.** O Supabase publica na API tudo que está em `public`. As funções usadas pelas regras ficam em `privado`, que ninguém chama de fora.
- **`publicar_vaga` captura o erro do limite.** Um erro desfaz tudo o que a operação fez, inclusive o registro de "bateu no limite". A função captura o erro, registra a tentativa e devolve a mensagem para a tela. O gatilho continua barrando qualquer outro caminho.
- **Duas etapas exigidas pelo próprio banco.** O login com o código do app marca o token com `aal2`. As regras de admin conferem essa marca, então a senha sozinha não dá acesso de admin, nem pela API.
- **Datas no horário de Brasília.** O servidor roda em UTC, três horas à frente. Sem esse cuidado, uma vaga que encerra "hoje" sairia do ar às 21h.
- **CNPJ com dígito verificador, inclusive o alfanumérico.** A Receita começou a emitir CNPJs com letras em julho de 2026. O banco já aceita os dois formatos e recusa erros de digitação.
- **Métricas somadas por dia.** Guardar cada clique encheria o banco gratuito. Uma linha por vaga por dia dá o mesmo gráfico para a empresa.
- **Nada é apagado.** Ninguém tem permissão de apagar vagas, nem o admin. Elas mudam de status e ficam para histórico e relatórios.

## Rodando o Supabase no seu computador (opcional)

Precisa do [Docker Desktop](https://www.docker.com/products/docker-desktop/) instalado. Com ele aberto:

```bash
npm install
npm run db:start   # sobe o banco local (a primeira vez demora)
npm run db:reset   # recria o banco com as migrations e os dados de exemplo
npm run db:test    # roda os testes de segurança
npm run db:stop    # desliga
```

## O que fica para as próximas fases

- **Fase 2:** site público lendo `vagas_publicas`, cache na Cloudflare, prévia para WhatsApp e Instagram.
- **Fase 3:** tela de pré-cadastro (com a consulta à BrasilAPI e o aceite dos termos) e painel da empresa.
- **Fase 4:** painel do admin, convite por e-mail ao aprovar, bloqueio do login no Supabase Auth ao suspender, cadastro do app autenticador.
- **Fase 5:** e-mails, checagem de 30 dias com botões de um clique, tarefa que marca vagas vencidas como "expirada" e backup semanal.

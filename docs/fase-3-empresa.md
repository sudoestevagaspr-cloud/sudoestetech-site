# Fase 3: pré-cadastro e painel da empresa

Este guia coloca a Fase 3 no endereço de teste da Cloudflare
(`https://sudoestetech-site.sudoestevagaspr.workers.dev`), liga os e-mails de convite e de nova
senha e traz o roteiro de teste. O sudoestetech.com.br continua com o site antigo até o fim da
Fase 4 (decisão 15).

Eu te mando **um passo por mensagem** no chat. Este arquivo é a referência completa, para consultar
depois. Os passos 1 a 7 preparam tudo (uns 60 minutos); o passo 8 é o teste (uns 40 minutos).

**Sumário**

1. [Banco: aplicar a migration nova](#passo-1-banco-aplicar-a-migration-nova)
2. [Banco: rodar os testes](#passo-2-banco-rodar-os-testes)
3. [Supabase: endereço do site e regras do login](#passo-3-supabase-endereço-do-site-e-regras-do-login)
4. [Resend: conta, domínio e chave](#passo-4-resend-conta-domínio-e-chave)
5. [Supabase: mandar os e-mails pelo Resend](#passo-5-supabase-mandar-os-e-mails-pelo-resend)
6. [Supabase: os modelos dos e-mails](#passo-6-supabase-os-modelos-dos-e-mails)
7. [Cloudflare: publicar a branch da fase](#passo-7-cloudflare-publicar-a-branch-da-fase)
8. [Roteiro de teste](#passo-8-roteiro-de-teste)
9. [Apagar os dados de teste](#passo-9-apagar-os-dados-de-teste)
10. [Depois que você aprovar](#depois-que-você-aprovar)

No fim estão [como o painel funciona](#como-o-painel-funciona-para-estudar), com as respostas das
suas perguntas do plano, e [o que fazer se algo der errado](#se-algo-der-errado).

---

## Passo 1. Banco: aplicar a migration nova

A Fase 3 tem um arquivo novo de banco,
[`supabase/migrations/20261205120000_painel_da_empresa.sql`](../supabase/migrations/20261205120000_painel_da_empresa.sql).
Ele acrescenta o que o painel pergunta ao banco ("Vagas no ar: 1 de 2", a checagem do limite, os
números de cada vaga), o tamanho máximo dos textos e a trava da vaga curada (decisão 35). Não muda
nada do que o site atual usa, então pode ser aplicado antes de o código novo ir ao ar.

1. Abra o arquivo no GitHub e clique no botão de copiar (**Copy raw file**, os dois quadradinhos
   no alto, à direita do código).
2. Abra uma [query nova no SQL Editor do Supabase](https://supabase.com/dashboard/project/_/sql/new)
   (se pedir, escolha o projeto `sudoestetech`).
3. Cole com Ctrl+V e clique em **Run** (ou Ctrl+Enter). Se aparecer o aviso de operação destrutiva
   (**destructive operation**), pode confirmar: nada é apagado.

**Resultado esperado:** `Success. No rows returned`.

**Se der erro:** me mande o texto da mensagem. O arquivo roda inteiro ou nada: se der erro no
meio, o banco fica como estava.

---

## Passo 2. Banco: rodar os testes

Copie [`supabase/tests/testes_seguranca.sql`](../supabase/tests/testes_seguranca.sql) do mesmo
jeito, cole numa query nova e clique em **Run**. A primeira linha deve ser:

```
RESUMO: 106 de 106 testes passaram
```

São os 94 de antes e 12 novos (as funções do painel, os tamanhos máximos e a vaga curada). O script
desfaz tudo o que cria.

---

## Passo 3. Supabase: endereço do site e regras do login

**a) Endereço do site.** Os e-mails montam o link com ele.

1. Abra [Authentication > URL Configuration](https://supabase.com/dashboard/project/_/auth/url-configuration).
2. Em **Site URL**, apague o que estiver lá e cole `https://sudoestetech-site.sudoestevagaspr.workers.dev`
   (sem barra no fim).
3. Clique em **Save changes**. Não precisa mexer em **Redirect URLs**.

No fim da Fase 4, quando o site novo assumir o sudoestetech.com.br, este endereço muda junto.

**b) Ninguém cria login sozinho.** O login de uma empresa só nasce do convite.

1. Abra [Authentication > Sign In / Providers](https://supabase.com/dashboard/project/_/auth/providers).
2. Em **User Signups**, desligue **Allow new users to sign up**.
3. Clique em **Save changes**.

O convite pelo painel do Supabase e o "Esqueci minha senha" continuam funcionando com isso
desligado.

**c) Senha e validade do link.** Na mesma página, em **Auth Providers**, clique em **Email**. No
painel que abre:

1. **Minimum password length**: `8`.
2. **Email OTP Expiration**: `10800` (segundos, ou seja, 3 horas, decisão 31).
3. Deixe o resto como está e clique em **Save**.

---

## Passo 4. Resend: conta, domínio e chave

Desde junho de 2026, o Supabase não deixa projeto gratuito novo trocar o texto dos e-mails de
login sem um serviço de e-mail próprio (SMTP), e o e-mail embutido dele só manda para quem é da
equipe do projeto. O Resend, que já estava nos requisitos, resolve as duas coisas: os e-mails saem
em português, com o link certo, para qualquer empresa.

**a) Conta.** Entre em <https://resend.com/signup> e crie a conta (pode ser com o Google, com o
e-mail da Sudoeste Tech). O plano gratuito basta.

**b) Domínio.** Os e-mails saem de um endereço do próprio site, como
`nao-responda@avisos.sudoestetech.com.br`. O Resend recomenda usar um subdomínio (o `avisos.`) e
não o domínio principal, para a reputação dos e-mails não afetar o domínio do site.

1. No Resend, abra **Domains** e clique em **Add Domain**.
2. Digite `avisos.sudoestetech.com.br` e escolha a região **São Paulo (sa-east-1)** (bandeira do Brasil).
3. Clique em **Add Domain**. Em **DNS Records**, escolha **Manual setup**, não **Auto configure**:
   o automático pede para o Resend mexer no DNS do domínio inteiro, onde está o site antigo.
4. Aparecem 3 registros (em 05/12/2026): um **TXT** `resend._domainkey.avisos` (DKIM, a assinatura
   dos e-mails) e dois **CNAME**, `rsend.avisos` e `send.avisos` (SPF, quem pode mandar e-mail pelo
   domínio). Deixe **Enable receiving** desligado.
5. Na Cloudflare, abra o domínio `sudoestetech.com.br` > **DNS** > **Records** e, para cada linha,
   clique em **Add record** e copie tipo, nome e valor. O Resend mostra os valores cortados com
   `[...]`: copie pelo ícone de copiar, nunca digitando. No CNAME, desligue a nuvem laranja
   (**Proxy status** cinza, **DNS only**). O rodapé "Showing" da Cloudflare conta um registro a
   menos; vale o "You have used N of 200" do topo.
6. Volte ao Resend e clique em **I've already added the records**. Ficou **Verified** em uns
   10 minutos no teste de 05/12/2026.

Os registros `MX .`, `v=spf1 -all` e `_dmarc ... p=reject` que já existiam no domínio dizem que o
`sudoestetech.com.br` puro não manda e-mail (protege contra e-mail falso). Não atrapalham o
`avisos.`, que tem os registros próprios: deixe como estão.

Esses registros não mexem no site antigo nem no novo: eles só dizem aos outros servidores de
e-mail que o Resend pode mandar e-mail em nome de `avisos.sudoestetech.com.br`.

**c) Chave.**

1. No Resend, abra **API Keys** e clique em **Create API Key**.
2. Nome: `supabase-auth`. Permissão (**Permission**): **Sending access**. Domínio: `avisos.sudoestetech.com.br`.
3. Clique em **Add**. A chave (começa com `re_`) aparece **uma vez só**: copie e já cole no passo 5.

**Não mande essa chave para ninguém, nem para mim, e não salve em arquivo.** Ela fica só no
Supabase. Se perder, crie outra e apague a antiga.

---

## Passo 5. Supabase: mandar os e-mails pelo Resend

1. Abra [Authentication > Emails](https://supabase.com/dashboard/project/_/auth/templates) e a aba
   **SMTP Settings**.
2. Ligue **Enable Custom SMTP** e preencha:

   | Campo | O que colocar |
   | --- | --- |
   | **Sender email** | `nao-responda@avisos.sudoestetech.com.br` |
   | **Sender name** | `Sudoeste Tech` |
   | **Host** | `smtp.resend.com` |
   | **Port number** | `465` |
   | **Minimum interval between emails being sent** | deixe como veio |
   | **Username** | `resend` |
   | **Password** | a chave do passo 4c |

3. Clique em **Save changes**.

O Supabase passa a permitir 30 e-mails por hora (antes, 2). O plano gratuito do Resend manda até
100 por dia e 3.000 por mês, folga grande para os convites e as trocas de senha.

---

## Passo 6. Supabase: os modelos dos e-mails

Na mesma página, aba **Templates**:

**a) Convite.** Clique em **Invite user**.

1. **Subject**: `Sua empresa foi aprovada na Sudoeste Tech: crie sua senha`
2. **Body** (aba **Source**): apague tudo, copie [`supabase/templates/convite.html`](../supabase/templates/convite.html)
   do GitHub (**Copy raw file**) e cole.
3. Clique em **Save changes**.

**b) Nova senha.** Clique em **Reset password**.

1. **Subject**: `Crie uma nova senha na Sudoeste Tech`
2. **Body**: o mesmo, com [`supabase/templates/nova-senha.html`](../supabase/templates/nova-senha.html).
3. Clique em **Save changes**.

Na aba **Preview** aparece o e-mail montado, com o botão. O link do botão leva à página `/senha` do
site, e o código dele só é usado quando a empresa clica em "Criar senha" (explicação em
[Como o painel funciona](#por-que-o-link-do-e-mail-só-vale-no-clique)).

---

## Passo 7. Cloudflare: publicar a branch da fase

Como na Fase 2, o endereço de teste mostra a branch da fase enquanto você testa (decisão 32).

1. Em [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), clique no
   Worker `sudoestetech-site` e abra a aba **Settings**.
2. Em **Builds**, aba **Production**: no campo **Production branch** (sem lápis desde dezembro de
   2026), escolha `claude/project-thread-x7ufao`. Salva sozinho; aperte F5 para conferir. Não mexa
   em **Disable builds**.
3. Na aba **Previews Base**, desligue **Builds for Preview branches**: são essas prévias que deixam
   o X vermelho nos PRs. (As variáveis dessa aba são antigas, mas só valem para as prévias.)
4. Me avise: eu mando uma atualização para o GitHub, e a Cloudflare monta a branch sozinha (o
   **Retry build** repetiria o build antigo, do `main`).

**Resultado esperado:** em **Deployments**, um build novo da branch `claude/project-thread-x7ufao`
termina com ✓ verde em 3 a 6 minutos. No site, o topo mostra **Anunciar vaga** e o rodapé mostra
**Área da empresa**, **Termos de uso** e **Privacidade**.

---

## Passo 8. Roteiro de teste

Use o computador (Chrome) e, quando der, o celular. Em cada item, o que deve acontecer.

**Empresas de teste.** Os CNPJs de teste usam o formato novo, com letras, que nenhuma empresa de
verdade tem; por isso o comando do [passo 9](#passo-9-apagar-os-dados-de-teste) consegue apagar só
elas.

| | Empresa A (faz o caminho todo) | Empresa B (tenta mexer na A) |
| --- | --- | --- |
| CNPJ | `TE.STE.A00/0001-20` | `TE.STE.B00/0001-56` |
| Razão social | `EMPRESA TESTE A LTDA` | `EMPRESA TESTE B LTDA` |
| Nome fantasia | `Empresa Teste A` | `Empresa Teste B` |
| E-mail | o seu (recebe o convite) | `empresa-b@teste.invalid` (não recebe nada) |

**1. A BrasilAPI responde.** Abra `/anunciar` e digite o CNPJ `00.000.000/0001-91` (Banco do
Brasil). Embaixo do campo aparece "Encontrado: BANCO DO BRASIL SA (situação na Receita: ATIVA)" e a
razão social se preenche sozinha. Não envie: apague e siga.

**2. Pré-cadastro da A.** Preencha com os dados da empresa A (o CNPJ de teste não existe na
Receita, então a razão social é digitada). Tente enviar sem marcar o aceite dos termos: aparece o
aviso. Marque e envie: aparece "Recebemos seu pré-cadastro!". Envie de novo com o mesmo CNPJ: aparece
"Já existe um pré-cadastro deste CNPJ em análise".

**3. Convite.** No Supabase, abra [Authentication > Users](https://supabase.com/dashboard/project/_/auth/users),
clique em **Add user** > **Send invitation**, digite o seu e-mail (o mesmo do pré-cadastro) e
clique em **Send invite**.

**4. Aprovação.** Copie [`supabase/scripts/aprovar-pre-cadastro.sql`](../supabase/scripts/aprovar-pre-cadastro.sql),
cole numa query nova, troque `TROQUE-PELO-EMAIL@exemplo.com.br` na **última linha** pelo seu e-mail
(mantenha as aspas simples) e clique em **Run**. Resultado: uma linha com `Empresa Teste A` e
"Aprovada: o login já entra no painel."

**5. Criar a senha.** Abra o e-mail "Sua empresa foi aprovada na Sudoeste Tech: crie sua senha" (se
não estiver na caixa de entrada, olhe o spam) e clique em **Criar minha senha**. Na página, digite
duas senhas diferentes: aparece "As duas senhas não são iguais". Digite a mesma senha duas vezes
(pelo menos 8 caracteres) e clique em **Criar senha**: abre o painel com "Vagas no ar: 0 de 2".

**6. Vaga nova.** Clique em **Nova vaga**, preencha e publique. A vaga aparece em "No ar", com
"0 visualizações". Clique em **Ver no site**: a página da vaga abre, com o link
`/vagas/...-empresa-teste-a-...`. A vaga também aparece na lista do site (em alguns segundos: o
banco avisa o site, como na Fase 2).

**7. Duplicar e limite.** Em **Duplicar**, o formulário abre preenchido, sem a data. Escolha a data
e publique: "Vagas no ar: 2 de 2". Clique em **Nova vaga**: aparece só a mensagem "Você atingiu o
limite de 2 vagas ativas..." (o banco registra a tentativa na tabela `limite_atingido`).

**8. Editar.** Volte, clique em **Editar** na primeira vaga, mude o cargo e salve. O link continua
o mesmo, e o cargo novo aparece no site em alguns segundos.

**9. Encerrar.** Em **Encerrar** na cópia, confirme. Ela vai para "Fora do ar", sem **Editar**, e
"Vagas no ar" volta para 1 de 2. O link dela mostra "Esta vaga não está mais no ar".

**10. Dados da empresa.** Abra **Dados da empresa**. CNPJ, razão social, nome e e-mail aparecem
travados. Preencha descrição, site e Instagram e salve. Envie um logo (PNG, JPEG ou WebP, até 5 MB;
o site reduz para 400 px antes de enviar): confira a prévia e clique em **Salvar logo**. Na página da
vaga, o logo e o "Sobre a empresa" aparecem.

**11. Esqueci minha senha.** Clique em **Sair**. No login, clique em **Esqueci minha senha**, digite
o seu e-mail e envie. Abra o e-mail "Crie uma nova senha na Sudoeste Tech", crie a senha nova e
confira que o painel abre. Saia e tente entrar com a senha antiga: "E-mail ou senha incorretos".

**12. A segunda empresa.**

1. Numa **janela anônima** (Ctrl+Shift+N), faça o pré-cadastro da empresa B.
2. No Supabase, em [Authentication > Users](https://supabase.com/dashboard/project/_/auth/users),
   clique em **Add user** > **Create new user**: e-mail `empresa-b@teste.invalid`, uma senha, e
   deixe marcado **Auto Confirm User**. Clique em **Create user**. (Assim ela não precisa receber
   e-mail.)
3. Rode o comando de aprovação de novo, com `empresa-b@teste.invalid` na última linha.
4. Na janela anônima, entre em **Área da empresa** com a empresa B: "Vagas no ar: 0 de 2".

**13. A empresa B tenta mexer na A (console).**

1. Na janela normal, abra a vaga da empresa A que está no ar e copie o link.
2. Na janela anônima (empresa B, no painel), aperte **F12** e abra a aba **Console**.
3. Copie [`docs/fase-3-teste-console.js`](fase-3-teste-console.js) do GitHub (**Copy raw file**),
   cole no console e aperte Enter. Na primeira vez, o Chrome não deixa colar: digite `allow pasting`
   (ou `permitir colar`), Enter, e cole de novo.
4. Na janelinha que abre, cole o link da vaga da A e clique em **OK**.

**Resultado esperado:** uma tabela com 15 linhas, todas "RECUSADO (certo)", e a frase "Tudo certo:
as 15 tentativas foram barradas pelo banco." O comando tenta, com o login da B: ler, mudar, encerrar
e apagar a vaga da A; ler o e-mail e o telefone da A; mudar a descrição da A; excluir a conta da A;
ler os pré-cadastros; mudar o próprio CNPJ, a razão social e o limite; liberar vagas pela função do
admin; virar admin; e ler os planos. Se alguma linha disser "PASSOU (problema!)", pare e me mande
um print.

**14. Excluir a conta.** Na janela normal, entre com a empresa A > **Dados da empresa** >
**Quero excluir a conta**, digite `EXCLUIR` e confirme. Aparece "Conta excluída." no login, entrar
com a A não funciona mais e o link da vaga dela mostra "Esta vaga não está mais no ar".

**O que me mandar:** "tudo certo" ou, para cada item diferente do esperado, o número do item, o que
aconteceu e, se der, um print.

---

## Passo 9. Apagar os dados de teste

Copie [`supabase/scripts/apagar-dados-de-teste.sql`](../supabase/scripts/apagar-dados-de-teste.sql),
cole numa query nova e clique em **Run** (a última linha já tem os dois CNPJs de teste).

**Resultado esperado:** uma tabela com quantos registros saíram de cada lugar (vagas,
pré-cadastros, logins, empresas...). A última linha, "logos que sobraram no Storage", deve ter `0`:
a exclusão da conta no item 14 já apagou o logo. Se tiver outro número, a linha diz em que pasta
de **Storage** > **logos** apagar.

O comando só aceita CNPJs que começam com `TESTE`. Ele apaga de verdade porque são dados de teste:
o site continua sem nenhum jeito de apagar uma vaga.

---

## Depois que você aprovar

Quando o teste estiver ok, faça nesta ordem:

1. Na Cloudflare, abra o Worker `sudoestetech-site` > **Settings** > **Build** > **Branch control**,
   troque a branch de produção para `main` e salve.
2. No GitHub, junte o PR da Fase 3 (o botão fica em **Merge status**, no alto à direita).
3. A Cloudflare monta o `main` sozinha em alguns minutos. O endereço continua o mesmo.

As configurações do Supabase e do Resend ficam como estão.

---

## Como o painel funciona (para estudar)

### O painel roda no navegador, e o banco protege os dados

As páginas do painel chegam prontas e vazias da Cloudflare, iguais para todo mundo. O navegador da
empresa busca os dados direto no Supabase, com o login dela (biblioteca `supabase-js`). Assim o
Worker não gasta CPU a cada clique no painel (o plano grátis dá 10 ms por visita).

Quem decide o que a empresa pode fazer é o banco, não a tela. Por isso o teste do console (item
13) é o teste que importa: ele manda pedidos direto ao banco, sem passar pelas telas.

### Suas perguntas do plano

**"As tabelas têm proteção por linha, com regra dizendo que a empresa só vê e altera o que é dela?"**
Sim. Toda tabela tem RLS (Row Level Security) ligado. Nas tabelas `vagas` e `empresas`, as regras
comparam a empresa da linha com `privado.minha_empresa_id()`, a empresa do login. Para o banco, a
vaga de outra empresa não existe: ler devolve 0 linhas, e mudar ou encerrar altera 0 linhas (itens
1 a 3 do console). Apagar vaga não é permitido para ninguém do site (regra "vagas nunca são
apagadas").

**"A chave de serviço é restrita e ninguém consegue ver? Só eu?"** Sim. O site usa só a chave
publishable (`sb_publishable_...`), que foi feita para ficar à vista no código do site: ela só diz
"este pedido é para o projeto sudoestetech", e o RLS decide o resto. A chave secreta
(`sb_secret_...`) passa por cima do RLS e só aparece no painel do Supabase (**Settings** > **API
Keys**), para quem entra com a sua conta. Ela não está no código, nem na Cloudflare, nem no Resend.
A chave do Resend (`re_...`) fica só no SMTP do Supabase.

**"Os campos travados (CNPJ, razão social) são travados no banco, para ninguém alterar pelo
console? E o limite de vagas?"** Sim, os três. O gatilho `t10_antes_de_gravar` da tabela `empresas`
tem a lista das colunas que a empresa pode mudar (logo, descrição, site, redes e telefone); qualquer
outra volta com o erro "A empresa só pode alterar logo, descrição, site, redes sociais e telefone"
(itens 9 a 11 do console). O limite personalizado só muda pela função do admin, que confere se quem
chama é você com a verificação em duas etapas (item 12). E publicar além do limite é barrado pelo
gatilho `t20_checar_limite`, por qualquer caminho, com ou sem tela.

**"Criar duas empresas e com uma tentar mexer nos dados da outra."** É o item 13 do roteiro. O
mesmo comando roda nos testes automáticos, no celular e no computador, a cada mudança no código.

### Por que o link do e-mail só vale no clique

Alguns e-mails de empresa abrem os links sozinhos, para procurar vírus. Se a página usasse o código
do link ao abrir, o robô do antivírus gastaria o link antes da pessoa. Por isso o link só abre a
página `/senha`, e o código é trocado por um login quando a pessoa clica em "Criar senha", como a
documentação do Supabase recomenda. O link vale 3 horas e funciona uma vez só; vencido, a própria
página oferece mandar outro.

### A sessão fica no navegador, sem cookie

O login fica guardado no armazenamento do navegador (localStorage), e o `supabase-js` renova
sozinho antes de vencer. Como o servidor do site nunca precisa saber quem está logado, o site
continua sem cookies. "Sair" apaga o login só daquele navegador.

### Vaga curada no painel (decisão 35)

Quando uma empresa de vagas curadas ganha login, as vagas antigas aparecem no painel dela com
"Cadastrada pela Sudoeste Tech". Ela pode encerrar e duplicar, mas não editar: a curada não conta
no limite, e trocar o texto seria um jeito de anunciar além dele. O gatilho `t05_curada_so_encerra`
barra a mudança no banco.

### Testes que rodam no computador

- `npm test`: 92 testes das regras (CNPJ com letras, mensagens do login, formulário da vaga, logo,
  busca, filtros, datas).
- `npm run test:e2e`: 53 testes no navegador, no tamanho de celular e de computador, com o banco
  local. Os da Fase 3 fazem o caminho inteiro da empresa, do pré-cadastro à exclusão da conta, com
  os e-mails numa caixa de mentira (o Mailpit do Supabase local), e rodam o mesmo comando do console
  com uma segunda empresa. Passam também no simulador da Cloudflare (`npm run cf:preview`).
- `npm run db:test`: os 106 testes do banco.

---

## Se algo der errado

| Problema | O que fazer |
| --- | --- |
| O e-mail não chegou | Olhe o spam. No Resend, a página **Emails** mostra cada e-mail enviado e se foi entregue. Se não aparecer lá, confira o passo 5 e me mande um print da aba **SMTP Settings** (sem a senha). |
| O Resend não verifica o domínio | Confira na Cloudflare se os registros estão iguais aos do Resend (nome e valor) e com a nuvem cinza. Pode levar alguns minutos. Mande um print das duas telas. |
| O link do e-mail abre a página inicial do site, e não a de criar senha | O modelo do e-mail não foi salvo (passo 6). Salve de novo e peça um link novo em "Esqueci minha senha". |
| "Este link venceu ou já foi usado" | Cada link vale 3 horas e uma vez só. Peça outro na própria página. |
| O painel diz "Seu login ainda não está ligado a uma empresa" | Faltou o comando de aprovação (item 4 ou 12.3). Rode e atualize a página. |
| O comando de aprovação diz "ainda não foi convidado" | Faça o convite (item 3) ou crie o login (item 12.2) antes. |
| O console diz "Abra o painel (/painel) logado com a segunda empresa" | Rode o comando na janela da empresa B, com o painel aberto. |
| Build da Cloudflare falhou | Copie as últimas 30 linhas do log e me mande. |

-- =====================================================================
-- Banco completo da Sudoeste Tech, para montar um projeto novo do zero
-- =====================================================================
--
-- São as 12 migrations de supabase/migrations/, coladas na ordem, para
-- montar o projeto novo em São Paulo de uma vez só (mudança de 03/12/2026).
-- Não edite este arquivo: as migrations continuam sendo a fonte.
--
-- Como rodar: SQL Editor do projeto NOVO > New query > colar tudo > Run.
-- Só serve para um projeto vazio. Num projeto que já tem o banco, a trava
-- logo abaixo para tudo na primeira linha, sem mudar nada.
--
-- O resultado é a conferência do fim do arquivo: 14 tabelas, 1 tarefa da
-- meia-noite e 0 vagas.
-- =====================================================================

-- Trava: este arquivo só roda num projeto vazio.
do $$
begin
  if to_regclass('public.vagas') is not null then
    raise exception 'Este projeto já tem o banco. Rode este arquivo só no projeto NOVO, que ainda está vazio.';
  end if;
end;
$$;


-- #####################################################################
-- >>> 20261123040000_base.sql
-- #####################################################################

-- =====================================================================
-- Base: schema "privado", extensões e funções utilitárias
-- =====================================================================
--
-- Por que um schema "privado"?
-- O Supabase publica na API tudo o que está no schema "public". As funções
-- auxiliares usadas por gatilhos e políticas de segurança ficam em
-- "privado", que não é exposto: ninguém consegue chamá-las pela API.

create schema if not exists privado;
grant usage on schema privado to anon, authenticated, service_role;

-- unaccent: remove acentos ("Beltrão" -> "Beltrao"). Usado nos links das
-- vagas e na busca por texto.
create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------------
-- Texto
-- ---------------------------------------------------------------------

-- A função unaccent do PostgreSQL não é marcada como IMMUTABLE (o
-- dicionário pode mudar), e colunas geradas e índices exigem funções
-- IMMUTABLE. Este "embrulho" fixa o dicionário e resolve isso.
create or replace function privado.sem_acento(texto text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, texto)
$$;

-- Transforma um texto em um pedaço de link legível:
-- "Analista de TI Jr. — Pato Branco" -> "analista-de-ti-jr-pato-branco"
create or replace function privado.gerar_slug(texto text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(privado.sem_acento(texto)), '[^a-z0-9]+', '-', 'g'))
$$;

-- Configuração de busca em português que também ignora acentos:
-- quem busca "tecnico" encontra "técnico".
create text search configuration public.portugues_sem_acento (copy = pg_catalog.portuguese);
alter text search configuration public.portugues_sem_acento
  alter mapping for hword, hword_part, word
  with extensions.unaccent, pg_catalog.portuguese_stem;

-- ---------------------------------------------------------------------
-- Datas
-- ---------------------------------------------------------------------

-- O servidor do Supabase roda em UTC. Às 22h de Brasília já é o dia
-- seguinte em UTC, então uma vaga que encerra "hoje" sairia do ar duas
-- horas antes. Toda regra de data usa o dia no horário de Brasília.
create or replace function privado.hoje()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- ---------------------------------------------------------------------
-- CNPJ
-- ---------------------------------------------------------------------

-- Guarda o CNPJ só com letras e números, em maiúsculas:
-- "12.345.678/0001-95" -> "12345678000195"
create or replace function privado.normalizar_cnpj(cnpj text)
returns text
language sql
immutable
strict
parallel safe
set search_path = ''
as $$
  select upper(regexp_replace(cnpj, '[^0-9A-Za-z]', '', 'g'))
$$;

-- Confere os dígitos verificadores do CNPJ. Aceita o formato numérico e o
-- novo formato alfanumérico da Receita (em uso desde julho de 2026), em
-- que cada caractere vale o código ASCII dele menos 48.
create or replace function privado.cnpj_valido(cnpj text)
returns boolean
language plpgsql
immutable
strict
parallel safe
set search_path = ''
as $$
declare
  pesos_dv1 constant int[] := array[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  pesos_dv2 constant int[] := array[6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  valores int[];
  soma int;
  dv1 int;
  dv2 int;
begin
  if cnpj !~ '^[0-9A-Z]{12}[0-9]{2}$' then
    return false;
  end if;
  -- "00000000000000", "11111111111111"... passam na conta, mas não existem.
  if cnpj ~ '^(.)\1{13}$' then
    return false;
  end if;

  for i in 1..14 loop
    valores[i] := ascii(substr(cnpj, i, 1)) - 48;
  end loop;

  soma := 0;
  for i in 1..12 loop
    soma := soma + valores[i] * pesos_dv1[i];
  end loop;
  dv1 := case when soma % 11 < 2 then 0 else 11 - soma % 11 end;

  soma := dv1 * pesos_dv2[13];
  for i in 1..12 loop
    soma := soma + valores[i] * pesos_dv2[i];
  end loop;
  dv2 := case when soma % 11 < 2 then 0 else 11 - soma % 11 end;

  return valores[13] = dv1 and valores[14] = dv2;
end;
$$;

-- ---------------------------------------------------------------------
-- Gatilho genérico: mantém a coluna atualizado_em
-- ---------------------------------------------------------------------
create or replace function privado.definir_atualizado_em()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;


-- #####################################################################
-- >>> 20261123040100_listas_fixas_e_planos.sql
-- #####################################################################

-- =====================================================================
-- Listas fixas (mantidas pelo admin) e planos
-- =====================================================================
--
-- Por que tabelas, e não tipos fixos (enum) do PostgreSQL?
-- O admin precisa editar estas listas pelo painel. Um enum só muda com
-- uma nova migration. Os itens nunca são apagados, só desativados
-- (ativo = false), para não quebrar vagas antigas que apontam para eles.
--
-- O slug é gerado pelo banco a partir do nome e serve para os filtros na
-- URL (ex.: /vagas?cidade=pato-branco).
--
-- O RLS é ligado logo ao criar cada tabela: sem nenhuma política, ninguém
-- acessa nada pela API. As políticas ficam na migration de segurança.

-- ---------------------------------------------------------------------
-- Planos
-- ---------------------------------------------------------------------
create table public.planos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) > 0),
  limite_vagas_ativas integer not null check (limite_vagas_ativas >= 0),
  padrao boolean not null default false,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.planos is
  'Planos das empresas. Planos pagos no futuro serão só novas linhas aqui, sem mudar código.';
comment on column public.planos.limite_vagas_ativas is
  'Quantas vagas a empresa pode ter no ar ao mesmo tempo. Vagas curadas pelo admin não contam.';
comment on column public.planos.padrao is
  'Plano dado a toda empresa nova. Só um plano pode ser o padrão.';

-- Garante que exista no máximo um plano padrão.
create unique index planos_um_unico_padrao on public.planos (padrao) where padrao;

alter table public.planos enable row level security;
create trigger t90_atualizado_em before update on public.planos
  for each row execute function privado.definir_atualizado_em();

-- ---------------------------------------------------------------------
-- Cidades
-- ---------------------------------------------------------------------
create table public.cidades (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  uf text not null default 'PR' check (uf ~ '^[A-Z]{2}$'),
  slug text not null generated always as (privado.gerar_slug(nome)) stored unique,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (nome, uf)
);

comment on table public.cidades is 'Cidades das vagas, cadastradas pelo admin.';

alter table public.cidades enable row level security;
create trigger t90_atualizado_em before update on public.cidades
  for each row execute function privado.definir_atualizado_em();

-- ---------------------------------------------------------------------
-- Áreas
-- ---------------------------------------------------------------------
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) > 0),
  slug text not null generated always as (privado.gerar_slug(nome)) stored unique,
  ordem integer not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.areas is
  'Áreas de TI. Cada vaga tem uma área principal e até duas secundárias.';

alter table public.areas enable row level security;
create trigger t90_atualizado_em before update on public.areas
  for each row execute function privado.definir_atualizado_em();

-- ---------------------------------------------------------------------
-- Níveis
-- ---------------------------------------------------------------------
create table public.niveis (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) > 0),
  slug text not null generated always as (privado.gerar_slug(nome)) stored unique,
  ordem integer not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.niveis enable row level security;
create trigger t90_atualizado_em before update on public.niveis
  for each row execute function privado.definir_atualizado_em();

-- ---------------------------------------------------------------------
-- Contratos
-- ---------------------------------------------------------------------
create table public.contratos (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) > 0),
  slug text not null generated always as (privado.gerar_slug(nome)) stored unique,
  ordem integer not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.contratos enable row level security;
create trigger t90_atualizado_em before update on public.contratos
  for each row execute function privado.definir_atualizado_em();

-- ---------------------------------------------------------------------
-- Modalidades
-- ---------------------------------------------------------------------
create table public.modalidades (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique check (length(trim(nome)) > 0),
  slug text not null generated always as (privado.gerar_slug(nome)) stored unique,
  remota boolean not null default false,
  ordem integer not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on column public.modalidades.remota is
  'Vaga remota aparece em qualquer cidade filtrada e é exibida como "Remoto — empresa de [cidade]". '
  'É uma coluna própria, e não o nome, para que renomear a modalidade não quebre essa regra.';

alter table public.modalidades enable row level security;
create trigger t90_atualizado_em before update on public.modalidades
  for each row execute function privado.definir_atualizado_em();

-- ---------------------------------------------------------------------
-- Dados iniciais (definidos nos requisitos)
-- ---------------------------------------------------------------------
-- Ficam numa migration, e não no seed.sql, porque o seed só roda no banco
-- local. Estas listas precisam existir também no Supabase de verdade.

insert into public.planos (nome, limite_vagas_ativas, padrao) values
  ('Gratuito', 2, true);

insert into public.contratos (nome, ordem) values
  ('CLT', 1),
  ('PJ', 2),
  ('Estágio obrigatório', 3),
  ('Estágio não obrigatório', 4),
  ('Temporário', 5);

insert into public.niveis (nome, ordem) values
  ('Estágio', 1),
  ('Trainee', 2),
  ('Júnior', 3),
  ('Pleno', 4),
  ('Sênior', 5),
  ('Especialista', 6);

insert into public.modalidades (nome, remota, ordem) values
  ('Presencial', false, 1),
  ('Híbrido', false, 2),
  ('Remoto', true, 3);

insert into public.areas (nome, ordem) values
  ('Suporte técnico e help desk', 1),
  ('Infraestrutura e redes', 2),
  ('Cloud e DevOps', 3),
  ('Desenvolvimento', 4),
  ('Dados e BI', 5),
  ('Inteligência artificial', 6),
  ('Segurança da informação', 7),
  ('Qualidade e testes (QA)', 8),
  ('Implantação e consultoria de sistemas', 9),
  ('Produto e gestão', 10),
  ('UX/UI design', 11),
  ('Banco de dados', 12),
  ('Automação e RPA', 13),
  ('Comercial e pré-venda técnica', 14);


-- #####################################################################
-- >>> 20261123040200_empresas_e_usuarios.sql
-- #####################################################################

-- =====================================================================
-- Empresas, pré-cadastros, usuários e limites
-- =====================================================================

create type public.status_empresa as enum ('ativa', 'suspensa', 'excluida');
create type public.status_pedido as enum ('pendente', 'aprovado', 'recusado');
create type public.papel_usuario as enum ('admin', 'empresa');

-- Plano dado a toda empresa nova (o marcado como padrão).
create or replace function privado.plano_padrao_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.planos where padrao limit 1
$$;

-- ---------------------------------------------------------------------
-- Empresas
-- ---------------------------------------------------------------------
-- Uma empresa pode ter login (veio de um pré-cadastro aprovado) ou não
-- (registro criado pelo admin para vagas curadas). Quando uma empresa sem
-- login pede acesso, basta ligar um usuário a ela: as vagas antigas
-- continuam ligadas ao mesmo registro.
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome_fantasia text not null check (length(trim(nome_fantasia)) > 0),
  razao_social text,
  cnpj text,
  email_contato text,
  telefone text,
  descricao text,
  site text,
  linkedin text,
  instagram text,
  logo_path text,
  status public.status_empresa not null default 'ativa',
  plano_id uuid not null default privado.plano_padrao_id() references public.planos (id),
  limite_personalizado integer check (limite_personalizado >= 0),
  limite_valido_ate date,
  excluida_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),

  constraint empresas_cnpj_valido check (cnpj is null or privado.cnpj_valido(cnpj)),
  constraint empresas_email_valido check (email_contato is null or email_contato ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint empresas_site_valido check (site is null or site ~* '^https?://'),
  constraint empresas_linkedin_valido check (linkedin is null or linkedin ~* '^https?://'),
  constraint empresas_instagram_valido check (instagram is null or instagram ~* '^https?://'),
  constraint empresas_validade_exige_limite check (limite_valido_ate is null or limite_personalizado is not null),
  -- O logo fica no Storage, numa pasta com o id da empresa: "<id>/logo.png".
  constraint empresas_logo_na_pasta_da_empresa check (logo_path is null or split_part(logo_path, '/', 1) = id::text)
);

comment on table public.empresas is
  'Empresas. Com login (pré-cadastro aprovado) ou sem login (criadas pelo admin para vagas curadas).';
comment on column public.empresas.cnpj is
  'Só letras e números. Opcional para empresas de vagas curadas; obrigatório para ter login.';
comment on column public.empresas.limite_personalizado is
  'Vazio: vale o limite do plano. Preenchido: a empresa pode ter até esse número de vagas no ar. '
  'Mude pela função definir_limite_personalizado, que registra o motivo no histórico.';
comment on column public.empresas.limite_valido_ate is
  'Último dia em que o limite personalizado vale. Vazio: vale sem prazo.';

-- Um CNPJ só pode estar em uma empresa ativa ou suspensa. Empresas
-- excluídas ficam de fora para não travar um recadastro no futuro.
create unique index empresas_cnpj_unico on public.empresas (cnpj) where status <> 'excluida';
create index empresas_plano on public.empresas (plano_id);

alter table public.empresas enable row level security;

-- ---------------------------------------------------------------------
-- Usuários (quem faz login)
-- ---------------------------------------------------------------------
-- Separado de empresas de propósito: hoje cada empresa tem um login, mas
-- no futuro poderá ter vários. Aí bastará remover o índice único abaixo.
create table public.usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  papel public.papel_usuario not null,
  empresa_id uuid references public.empresas (id),
  criado_em timestamptz not null default now(),

  constraint usuarios_empresa_conforme_papel check ((papel = 'empresa') = (empresa_id is not null))
);

comment on table public.usuarios is
  'Liga o login do Supabase Auth ao papel (admin ou empresa) e à empresa.';

-- v1: um único login por empresa.
create unique index usuarios_um_login_por_empresa on public.usuarios (empresa_id);

alter table public.usuarios enable row level security;

-- ---------------------------------------------------------------------
-- Pré-cadastros (fila de aprovação)
-- ---------------------------------------------------------------------
-- Ficam numa tabela própria, e não em empresas, por três motivos:
-- 1. o pré-cadastro é enviado por um visitante sem login, que assim só
--    consegue inserir nesta tabela, nunca em empresas;
-- 2. um pedido recusado fica guardado e a empresa pode tentar de novo
--    com o mesmo CNPJ;
-- 3. empresas fica só com empresas de verdade (aprovadas ou curadas).
create table public.pedidos_cadastro (
  id uuid primary key default gen_random_uuid(),
  cnpj text not null,
  razao_social text not null check (length(trim(razao_social)) > 0),
  nome_fantasia text not null check (length(trim(nome_fantasia)) > 0),
  email text,
  telefone text,
  termos_versao text not null check (length(trim(termos_versao)) > 0),
  termos_aceitos_em timestamptz not null default now(),
  status public.status_pedido not null default 'pendente',
  dados_receita jsonb,
  empresa_id uuid references public.empresas (id),
  avaliado_por uuid references public.usuarios (id) on delete set null,
  avaliado_em timestamptz,
  observacao_admin text,
  dados_apagados_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),

  constraint pedidos_cnpj_valido check (privado.cnpj_valido(cnpj)),
  constraint pedidos_contato_obrigatorio check (dados_apagados_em is not null or (email is not null and telefone is not null)),
  constraint pedidos_email_valido check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint pedidos_aprovado_tem_empresa check (status <> 'aprovado' or empresa_id is not null)
);

comment on table public.pedidos_cadastro is
  'Pré-cadastros enviados pelas empresas. Ao aprovar, o admin cria (ou liga) o registro em empresas.';
comment on column public.pedidos_cadastro.dados_receita is
  'Resposta da BrasilAPI (razão social e situação na Receita). Preenchida pelo sistema, nunca pela empresa.';
comment on column public.pedidos_cadastro.termos_versao is
  'Versão dos termos de uso e da política de privacidade aceita no envio.';

-- Só um pedido pendente por CNPJ. Pedidos recusados não contam, então a
-- empresa recusada pode enviar um novo.
create unique index pedidos_um_pendente_por_cnpj on public.pedidos_cadastro (cnpj) where status = 'pendente';
create index pedidos_empresa on public.pedidos_cadastro (empresa_id);
create index pedidos_avaliado_por on public.pedidos_cadastro (avaliado_por);

alter table public.pedidos_cadastro enable row level security;

-- ---------------------------------------------------------------------
-- Histórico de limites personalizados
-- ---------------------------------------------------------------------
-- Preenchido automaticamente por um gatilho sempre que o limite
-- personalizado de uma empresa muda. Ninguém edita nem apaga.
create table public.liberacoes_limite (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id),
  limite integer,
  valido_ate date,
  motivo text not null,
  liberado_por uuid references public.usuarios (id) on delete set null,
  criado_em timestamptz not null default now()
);

comment on table public.liberacoes_limite is
  'Histórico das liberações de limite: quem, quando, limite, validade e motivo. Limite vazio = liberação removida.';

create index liberacoes_empresa on public.liberacoes_limite (empresa_id, criado_em desc);
create index liberacoes_liberado_por on public.liberacoes_limite (liberado_por);

alter table public.liberacoes_limite enable row level security;

-- ---------------------------------------------------------------------
-- Cada vez que uma empresa tentou publicar além do limite
-- ---------------------------------------------------------------------
create table public.limite_atingido (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id),
  limite integer not null,
  ocorrido_em timestamptz not null default now()
);

comment on table public.limite_atingido is
  'Uma linha por tentativa de publicar além do limite. Serve para o admin saber quem quer anunciar mais.';

create index limite_atingido_empresa on public.limite_atingido (empresa_id, ocorrido_em desc);

alter table public.limite_atingido enable row level security;

-- =====================================================================
-- Funções de apoio às regras de acesso
-- =====================================================================
-- São SECURITY DEFINER: rodam com a permissão de quem as criou, e não de
-- quem chamou. Sem isso, uma política em "usuarios" que consulta
-- "usuarios" chamaria a si mesma sem fim.

-- O usuário logado é o admin e passou pela verificação em duas etapas?
-- (aal2 = "authenticator assurance level 2", marcado pelo Supabase Auth no
-- token quando o login usou o segundo fator.)
create or replace function privado.eh_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (
       select 1
         from public.usuarios u
        where u.id = (select auth.uid())
          and u.papel = 'admin'
     )
$$;

-- Empresa do usuário logado, só se ela estiver ativa. Empresa suspensa
-- ou excluída devolve vazio, e todas as políticas da empresa falham:
-- é assim que o login dela fica bloqueado dentro do banco.
create or replace function privado.minha_empresa_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.empresa_id
    from public.usuarios u
    join public.empresas e on e.id = u.empresa_id
   where u.id = (select auth.uid())
     and u.papel = 'empresa'
     and e.status = 'ativa'
$$;

-- Usada pelos gatilhos para saber se quem está gravando pode tudo: o
-- admin, o servidor com a chave secreta (service_role), o SQL Editor do
-- Supabase ou uma função do próprio banco. Só "anon" (visitante) e
-- "authenticated" (empresa logada) passam pelas travas.
create or replace function privado.tem_acesso_total()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user not in ('anon', 'authenticated') or privado.eh_admin()
$$;

-- Usada dentro das funções SECURITY DEFINER, onde current_user é sempre o
-- dono da função. Olha o papel que veio no token: sem token (SQL Editor,
-- tarefas agendadas) ou com a chave secreta do servidor.
create or replace function privado.chamada_de_sistema()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'role', '') not in ('anon', 'authenticated')
$$;

-- Limite que vale hoje para a empresa: o personalizado, se existir e não
-- tiver vencido; senão, o do plano.
create or replace function privado.limite_efetivo(id_empresa uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when e.limite_personalizado is not null
            and (e.limite_valido_ate is null or e.limite_valido_ate >= privado.hoje())
           then e.limite_personalizado
           else p.limite_vagas_ativas
         end
    from public.empresas e
    join public.planos p on p.id = e.plano_id
   where e.id = id_empresa
$$;

-- Mensagem exata dos requisitos, com o limite da empresa.
create or replace function privado.mensagem_limite(limite integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select format(
    'Você atingiu o limite de %s. Para anunciar mais vagas, entre em contato pelo e-mail sudoestevagaspr@gmail.com.',
    case when limite = 1 then '1 vaga ativa' else limite || ' vagas ativas' end
  )
$$;

-- =====================================================================
-- Gatilhos de empresas
-- =====================================================================
-- Os gatilhos rodam em ordem alfabética do nome, por isso o número no
-- começo (t10, t20...).

-- Normaliza dados, trava as colunas que só o admin altera e apaga os
-- dados pessoais quando a conta é excluída.
--
-- Por que um gatilho, e não permissão por coluna (GRANT UPDATE (coluna))?
-- O admin e as empresas usam o mesmo papel do PostgreSQL ("authenticated").
-- A permissão por coluna não consegue separar os dois; o gatilho consegue.
create or replace function privado.empresas_antes_de_gravar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Colunas que a própria empresa pode alterar. Uma coluna nova fica
  -- travada até alguém incluí-la aqui de propósito.
  colunas_da_empresa constant text[] := array[
    'descricao', 'site', 'linkedin', 'instagram', 'telefone', 'logo_path', 'atualizado_em'];
begin
  new.nome_fantasia := trim(new.nome_fantasia);
  new.cnpj := nullif(privado.normalizar_cnpj(new.cnpj), '');
  new.email_contato := nullif(lower(trim(new.email_contato)), '');

  if tg_op = 'UPDATE' then
    if not privado.tem_acesso_total()
       and (to_jsonb(new) - colunas_da_empresa) is distinct from (to_jsonb(old) - colunas_da_empresa) then
      raise exception 'A empresa só pode alterar logo, descrição, site, redes sociais e telefone.'
        using errcode = '42501',
              hint = 'CNPJ, razão social e os demais dados só o administrador altera.';
    end if;

    if old.status = 'excluida' and new.status <> 'excluida' then
      raise exception 'Uma empresa excluída não pode ser reativada.';
    end if;

    -- LGPD: ao excluir a conta, apaga o contato e o perfil. O nome fica,
    -- para o histórico das vagas antigas.
    if new.status = 'excluida' and old.status <> 'excluida' then
      new.email_contato := null;
      new.telefone := null;
      new.descricao := null;
      new.site := null;
      new.linkedin := null;
      new.instagram := null;
      new.logo_path := null;
      new.excluida_em := now();
    end if;
  end if;

  return new;
end;
$$;

create trigger t10_antes_de_gravar before insert or update on public.empresas
  for each row execute function privado.empresas_antes_de_gravar();
create trigger t90_atualizado_em before update on public.empresas
  for each row execute function privado.definir_atualizado_em();

-- Registra no histórico toda mudança de limite personalizado. O motivo
-- vem da função definir_limite_personalizado; se alguém mudar direto na
-- tabela (pelo Table Editor, por exemplo), fica registrado mesmo assim.
create or replace function privado.empresas_registrar_liberacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.limite_personalizado is null and new.limite_valido_ate is null then
    return null;
  end if;
  if tg_op = 'UPDATE'
     and new.limite_personalizado is not distinct from old.limite_personalizado
     and new.limite_valido_ate is not distinct from old.limite_valido_ate then
    return null;
  end if;

  insert into public.liberacoes_limite (empresa_id, limite, valido_ate, motivo, liberado_por)
  values (
    new.id,
    new.limite_personalizado,
    new.limite_valido_ate,
    coalesce(nullif(current_setting('sudoeste.motivo_limite', true), ''),
             'Alterado direto no banco, sem motivo informado'),
    (select u.id from public.usuarios u where u.id = (select auth.uid()))
  );
  return null;
end;
$$;

create trigger t40_registrar_liberacao after insert or update of limite_personalizado, limite_valido_ate
  on public.empresas
  for each row execute function privado.empresas_registrar_liberacao();

-- ---------------------------------------------------------------------
-- Gatilhos de pré-cadastros
-- ---------------------------------------------------------------------
create or replace function privado.pedidos_antes_de_gravar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cnpj := privado.normalizar_cnpj(new.cnpj);
  new.email := nullif(lower(trim(new.email)), '');
  new.razao_social := trim(new.razao_social);
  new.nome_fantasia := trim(new.nome_fantasia);
  return new;
end;
$$;

create trigger t10_antes_de_gravar before insert or update on public.pedidos_cadastro
  for each row execute function privado.pedidos_antes_de_gravar();
create trigger t90_atualizado_em before update on public.pedidos_cadastro
  for each row execute function privado.definir_atualizado_em();


-- #####################################################################
-- >>> 20261123040300_vagas.sql
-- #####################################################################

-- =====================================================================
-- Vagas
-- =====================================================================
--
-- Por que o status é um enum e as listas são tabelas?
-- Os cinco status mudam regras do sistema (o que aparece no site, o que
-- conta no limite), então só devem mudar junto com o código.

create type public.status_vaga as enum (
  'ativa',
  'encerrada_empresa',
  'expirada',
  'removida_admin',
  'suspensa'
);

create type public.origem_vaga as enum ('empresa', 'curada');

create table public.vagas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id),
  origem public.origem_vaga not null,
  status public.status_vaga not null default 'ativa',
  slug text not null unique,

  -- Obrigatórios
  cargo text not null,
  area_principal_id uuid not null references public.areas (id),
  nivel_id uuid not null references public.niveis (id),
  contrato_id uuid not null references public.contratos (id),
  modalidade_id uuid not null references public.modalidades (id),
  cidade_id uuid not null references public.cidades (id),
  atividades text not null,
  requisitos text not null,
  link_candidatura text not null,
  encerra_em date not null,

  -- Opcionais
  areas_secundarias uuid[] not null default '{}',
  salario_min numeric(12, 2),
  salario_max numeric(12, 2),
  salario_a_combinar boolean not null default false,
  beneficios text,
  pcd boolean not null default false,
  como_se_candidatar text,
  observacao text,

  -- Só vagas curadas
  fonte text,
  conferida_em date,

  -- Automáticos
  publicada_em timestamptz not null default now(),
  ultima_confirmacao_em timestamptz not null default now(),
  saiu_do_ar_em timestamptz,
  busca tsvector,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),

  constraint vagas_cargo_tamanho check (length(trim(cargo)) between 3 and 150),
  constraint vagas_atividades_preenchidas check (length(trim(atividades)) > 0),
  constraint vagas_requisitos_preenchidos check (length(trim(requisitos)) > 0),
  constraint vagas_link_valido check (link_candidatura ~* '^(https?://|mailto:)\S+$'),
  constraint vagas_ate_duas_areas_secundarias check (cardinality(areas_secundarias) <= 2),
  constraint vagas_secundaria_diferente_da_principal check (not (area_principal_id = any (areas_secundarias))),
  constraint vagas_salario_positivo check ((salario_min is null or salario_min > 0) and (salario_max is null or salario_max > 0)),
  constraint vagas_salario_faixa check (salario_min is null or salario_max is null or salario_min <= salario_max),
  constraint vagas_salario_a_combinar_sem_valor check (not salario_a_combinar or (salario_min is null and salario_max is null)),
  constraint vagas_curadoria_so_em_curadas check (origem = 'curada' or (fonte is null and conferida_em is null))
);

comment on table public.vagas is
  'Vagas. Nunca são apagadas: ao sair do ar, mudam de status e ficam para histórico e relatórios.';
comment on column public.vagas.slug is
  'Pedaço do link próprio da vaga (/vagas/<slug>). Gerado na publicação e fixo depois, para não quebrar links compartilhados.';
comment on column public.vagas.areas_secundarias is
  'Até duas áreas extras, só para a busca. Ficam numa lista na própria vaga para que vaga e áreas sejam gravadas juntas.';
comment on column public.vagas.encerra_em is
  'Último dia da vaga no ar (horário de Brasília). No máximo 90 dias depois da publicação.';
comment on column public.vagas.salario_a_combinar is
  'Salário tem três situações: faixa (mínimo e/ou máximo), "a combinar" ou não informado (tudo vazio). Valores mensais, em reais.';
comment on column public.vagas.ultima_confirmacao_em is
  'Última vez que a empresa (ou o admin, nas curadas) confirmou que a vaga continua aberta. Base da checagem de 30 dias.';
comment on column public.vagas.busca is
  'Texto de busca (cargo, empresa, requisitos e atividades), mantido pelo banco.';

create index vagas_empresa on public.vagas (empresa_id, status);
create index vagas_no_ar on public.vagas (status, encerra_em);
create index vagas_area_principal on public.vagas (area_principal_id);
create index vagas_nivel on public.vagas (nivel_id);
create index vagas_contrato on public.vagas (contrato_id);
create index vagas_modalidade on public.vagas (modalidade_id);
create index vagas_cidade on public.vagas (cidade_id);
create index vagas_areas_secundarias on public.vagas using gin (areas_secundarias);
create index vagas_busca on public.vagas using gin (busca);

alter table public.vagas enable row level security;

-- =====================================================================
-- Funções de apoio
-- =====================================================================

-- A vaga está no ar? Ativa, dentro do prazo e de uma empresa ativa.
-- A visão vagas_publicas usa exatamente as mesmas condições.
create or replace function privado.vaga_esta_no_ar(id_vaga uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.vagas v
      join public.empresas e on e.id = v.empresa_id
     where v.id = id_vaga
       and v.status = 'ativa'
       and v.encerra_em >= privado.hoje()
       and e.status = 'ativa'
  )
$$;

-- Gera o link da vaga a partir de cargo, empresa e cidade. Se já existir,
-- acrescenta -2, -3... SECURITY DEFINER porque precisa enxergar as vagas
-- de todas as empresas para não repetir um link.
create or replace function privado.gerar_slug_vaga(cargo text, id_empresa uuid, id_cidade uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text;
  candidato text;
  n integer := 1;
begin
  select privado.gerar_slug(concat_ws(' ', cargo, e.nome_fantasia, c.nome))
    into base
    from public.empresas e, public.cidades c
   where e.id = id_empresa
     and c.id = id_cidade;

  base := trim(both '-' from left(coalesce(nullif(base, ''), 'vaga'), 90));
  candidato := base;
  while exists (select 1 from public.vagas where slug = candidato) loop
    n := n + 1;
    candidato := base || '-' || n;
  end loop;
  return candidato;
end;
$$;

-- Texto de busca. Cargo e empresa pesam mais (A), depois requisitos (B),
-- onde costumam estar as tecnologias, e atividades (C).
create or replace function privado.calcular_busca_vaga(
  cargo text, id_empresa uuid, requisitos text, atividades text)
returns tsvector
language sql
stable
security definer
set search_path = ''
as $$
  select setweight(to_tsvector('public.portugues_sem_acento', coalesce(cargo, '')), 'A')
      || setweight(to_tsvector('public.portugues_sem_acento',
                               coalesce((select e.nome_fantasia from public.empresas e where e.id = id_empresa), '')), 'A')
      || setweight(to_tsvector('public.portugues_sem_acento', coalesce(requisitos, '')), 'B')
      || setweight(to_tsvector('public.portugues_sem_acento', coalesce(atividades, '')), 'C')
$$;

-- Quantas vagas da empresa contam no limite agora: publicadas pela
-- empresa (curadas não contam), ativas e dentro do prazo.
create or replace function privado.vagas_que_contam_no_limite(id_empresa uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
    from public.vagas
   where empresa_id = id_empresa
     and origem = 'empresa'
     and status = 'ativa'
     and encerra_em >= privado.hoje()
$$;

-- =====================================================================
-- Gatilhos de vagas
-- =====================================================================

-- t10: quem pode gravar o quê, validações e campos automáticos.
create or replace function privado.vagas_antes_de_gravar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Colunas que a empresa pode alterar numa vaga no ar.
  colunas_da_empresa constant text[] := array[
    'cargo', 'area_principal_id', 'areas_secundarias', 'nivel_id', 'contrato_id',
    'modalidade_id', 'cidade_id', 'atividades', 'requisitos', 'link_candidatura',
    'encerra_em', 'salario_min', 'salario_max', 'salario_a_combinar', 'beneficios',
    'pcd', 'como_se_candidatar', 'observacao', 'status', 'atualizado_em'];
  acesso_total constant boolean := privado.tem_acesso_total();
  hoje constant date := privado.hoje();
  novo boolean := tg_op = 'INSERT';
begin
  -- 1. Quem grava ------------------------------------------------------
  if novo then
    if acesso_total then
      -- Admin cadastrando: por padrão é vaga curada.
      new.origem := coalesce(new.origem, 'curada');
    else
      -- Empresa cadastrando: o banco decide empresa, origem e status, não
      -- importa o que tenha vindo do navegador.
      new.empresa_id := privado.minha_empresa_id();
      if new.empresa_id is null then
        raise exception 'Sua empresa não está ativa no sistema.' using errcode = '42501';
      end if;
      new.origem := 'empresa';
      new.status := 'ativa';
      new.fonte := null;
      new.conferida_em := null;
      new.publicada_em := now();
      new.ultima_confirmacao_em := now();
      new.saiu_do_ar_em := null;
      new.criado_em := now();
      new.slug := null;
    end if;
  elsif not acesso_total then
    if old.status <> 'ativa' or old.encerra_em < hoje then
      raise exception 'Esta vaga já saiu do ar e não pode mais ser alterada.'
        using errcode = '42501',
              hint = 'Para anunciar de novo, duplique a vaga e publique uma nova.';
    end if;
    if (to_jsonb(new) - colunas_da_empresa) is distinct from (to_jsonb(old) - colunas_da_empresa) then
      raise exception 'A empresa não pode alterar este dado da vaga.' using errcode = '42501';
    end if;
    if new.status not in ('ativa', 'encerrada_empresa') then
      raise exception 'A empresa só pode encerrar a vaga.' using errcode = '42501';
    end if;
  end if;

  -- 2. Limpeza ---------------------------------------------------------
  new.cargo := trim(new.cargo);
  new.areas_secundarias := array(
    select distinct a from unnest(coalesce(new.areas_secundarias, '{}')) as a where a is not null);

  -- 3. Listas: só itens ativos em vagas novas ou campos alterados -------
  if (novo or new.area_principal_id is distinct from old.area_principal_id)
     and not exists (select 1 from public.areas where id = new.area_principal_id and ativo) then
    raise exception 'Área principal inválida ou desativada.';
  end if;
  if (novo or new.areas_secundarias is distinct from old.areas_secundarias)
     and exists (
       select 1 from unnest(new.areas_secundarias) as a
        where not exists (select 1 from public.areas where id = a and ativo)) then
    raise exception 'Área secundária inválida ou desativada.';
  end if;
  if cardinality(new.areas_secundarias) > 2 then
    raise exception 'A vaga pode ter no máximo 2 áreas secundárias.';
  end if;
  if new.area_principal_id = any (new.areas_secundarias) then
    raise exception 'A área secundária não pode ser igual à área principal.';
  end if;
  if (novo or new.nivel_id is distinct from old.nivel_id)
     and not exists (select 1 from public.niveis where id = new.nivel_id and ativo) then
    raise exception 'Nível inválido ou desativado.';
  end if;
  if (novo or new.contrato_id is distinct from old.contrato_id)
     and not exists (select 1 from public.contratos where id = new.contrato_id and ativo) then
    raise exception 'Contrato inválido ou desativado.';
  end if;
  if (novo or new.modalidade_id is distinct from old.modalidade_id)
     and not exists (select 1 from public.modalidades where id = new.modalidade_id and ativo) then
    raise exception 'Modalidade inválida ou desativada.';
  end if;
  if (novo or new.cidade_id is distinct from old.cidade_id)
     and not exists (select 1 from public.cidades where id = new.cidade_id and ativo) then
    raise exception 'Cidade inválida ou desativada.';
  end if;

  -- 4. Data de encerramento ---------------------------------------------
  if new.status = 'ativa' and new.encerra_em < hoje
     and (novo or new.encerra_em is distinct from old.encerra_em or old.status <> 'ativa') then
    raise exception 'A data de encerramento não pode estar no passado.';
  end if;
  if (novo or new.encerra_em is distinct from old.encerra_em)
     and new.encerra_em > (new.publicada_em at time zone 'America/Sao_Paulo')::date + 90 then
    raise exception 'A data de encerramento pode ser no máximo 90 dias depois da publicação.';
  end if;

  -- 5. Campos automáticos ------------------------------------------------
  if novo and new.slug is null then
    new.slug := privado.gerar_slug_vaga(new.cargo, new.empresa_id, new.cidade_id);
  end if;

  if new.status = 'ativa' then
    new.saiu_do_ar_em := null;
  elsif novo or old.status = 'ativa' then
    new.saiu_do_ar_em := now();
  end if;

  new.busca := privado.calcular_busca_vaga(new.cargo, new.empresa_id, new.requisitos, new.atividades);

  if not novo then
    new.atualizado_em := now();
  end if;

  return new;
end;
$$;

create trigger t10_antes_de_gravar before insert or update on public.vagas
  for each row execute function privado.vagas_antes_de_gravar();

-- t20: limite de vagas no ar.
-- É a última barreira: vale para qualquer caminho (site, API, SQL). A
-- função publicar_vaga usa o erro ST001 para registrar a tentativa e
-- devolver a mensagem para a tela.
create or replace function privado.vagas_checar_limite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hoje constant date := privado.hoje();
  conta_agora constant boolean :=
    new.status = 'ativa' and new.origem = 'empresa' and new.encerra_em >= hoje;
  ja_contava boolean := false;
  limite integer;
begin
  if tg_op = 'UPDATE' then
    ja_contava := old.status = 'ativa' and old.origem = 'empresa' and old.encerra_em >= hoje;
  end if;

  if not conta_agora or ja_contava then
    return new;
  end if;

  -- Trava a linha da empresa até o fim da transação. Assim, duas
  -- publicações ao mesmo tempo não passam juntas do limite.
  perform 1 from public.empresas where id = new.empresa_id for update;

  limite := privado.limite_efetivo(new.empresa_id);
  if privado.vagas_que_contam_no_limite(new.empresa_id) >= limite then
    raise exception '%', privado.mensagem_limite(limite) using errcode = 'ST001';
  end if;

  return new;
end;
$$;

create trigger t20_checar_limite before insert or update on public.vagas
  for each row execute function privado.vagas_checar_limite();

-- =====================================================================
-- Efeitos de mudanças na empresa sobre as vagas
-- =====================================================================

-- Suspensão, reativação e exclusão de empresa.
create or replace function privado.empresas_status_alterado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hoje constant date := privado.hoje();
  vagas_livres integer;
begin
  if new.status is not distinct from old.status then
    return null;
  end if;

  -- Suspensa ou excluída: todas as vagas saem do ar na hora.
  if new.status in ('suspensa', 'excluida') then
    update public.vagas
       set status = case
                      when encerra_em < hoje then 'expirada'::public.status_vaga
                      when new.status = 'suspensa' then 'suspensa'::public.status_vaga
                      else 'encerrada_empresa'::public.status_vaga
                    end
     where empresa_id = new.id
       and status = 'ativa';
  end if;

  -- Excluída (LGPD): apaga o contato dos pré-cadastros e remove o login.
  if new.status = 'excluida' then
    update public.pedidos_cadastro
       set email = null,
           telefone = null,
           dados_apagados_em = now()
     where (empresa_id = new.id or cnpj = old.cnpj)
       and dados_apagados_em is null;

    delete from auth.users
     where id in (select u.id from public.usuarios u where u.empresa_id = new.id);
  end if;

  -- Reativada: vagas no prazo voltam ao ar, até o limite da empresa
  -- (as mais antigas primeiro). Vagas curadas voltam todas, porque não
  -- contam no limite. As que passaram do prazo viram "expirada".
  if old.status = 'suspensa' and new.status = 'ativa' then
    update public.vagas
       set status = 'expirada'
     where empresa_id = new.id
       and status = 'suspensa'
       and encerra_em < hoje;

    update public.vagas
       set status = 'ativa'
     where empresa_id = new.id
       and status = 'suspensa'
       and origem = 'curada';

    vagas_livres := privado.limite_efetivo(new.id) - privado.vagas_que_contam_no_limite(new.id);

    update public.vagas v
       set status = 'ativa'
      from (
        select id, row_number() over (order by publicada_em, id) as posicao
          from public.vagas
         where empresa_id = new.id
           and status = 'suspensa'
           and origem = 'empresa'
      ) as fila
     where v.id = fila.id
       and fila.posicao <= vagas_livres;
  end if;

  return null;
end;
$$;

create trigger t30_status_alterado after update of status on public.empresas
  for each row execute function privado.empresas_status_alterado();

-- Se o admin renomear a empresa, atualiza o texto de busca das vagas dela.
-- (O link das vagas não muda: fica fixo depois de publicado.)
create or replace function privado.empresas_nome_alterado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.nome_fantasia is distinct from old.nome_fantasia then
    update public.vagas
       set busca = privado.calcular_busca_vaga(cargo, empresa_id, requisitos, atividades)
     where empresa_id = new.id;
  end if;
  return null;
end;
$$;

create trigger t50_nome_alterado after update of nome_fantasia on public.empresas
  for each row execute function privado.empresas_nome_alterado();


-- #####################################################################
-- >>> 20261123040400_metricas_e_reports.sql
-- #####################################################################

-- =====================================================================
-- Métricas por vaga e reports de candidatos
-- =====================================================================

-- ---------------------------------------------------------------------
-- Métricas: uma linha por vaga por dia, com os totais somados
-- ---------------------------------------------------------------------
-- Guardar cada clique como uma linha encheria o banco gratuito rápido.
-- Somar por dia dá o mesmo gráfico para a empresa e ocupa muito menos.
create table public.metricas_vaga_dia (
  vaga_id uuid not null references public.vagas (id),
  dia date not null,
  visualizacoes integer not null default 0 check (visualizacoes >= 0),
  cliques_candidatura integer not null default 0 check (cliques_candidatura >= 0),
  primary key (vaga_id, dia)
);

comment on table public.metricas_vaga_dia is
  'Por vaga e por dia: quantos abriram os detalhes e quantos clicaram em "Candidatar-se". '
  'Não chamar de candidaturas: a candidatura acontece fora do site.';

alter table public.metricas_vaga_dia enable row level security;

-- ---------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------
create type public.motivo_report as enum (
  'golpe_ou_vaga_falsa',
  'vaga_ja_preenchida',
  'link_quebrado',
  'informacao_errada',
  'conteudo_discriminatorio',
  'outro'
);

create type public.status_report as enum ('pendente', 'procedente', 'improcedente');

-- O candidato não se identifica: o site não guarda dados de candidatos.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  vaga_id uuid not null references public.vagas (id),
  motivo public.motivo_report not null,
  descricao text check (descricao is null or length(descricao) <= 1000),
  status public.status_report not null default 'pendente',
  avaliado_por uuid references public.usuarios (id) on delete set null,
  avaliado_em timestamptz,
  observacao_admin text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

comment on table public.reports is
  'Reports de vagas. Chegam primeiro ao admin; só um report procedente gera e-mail para a empresa.';

create index reports_vaga on public.reports (vaga_id);
create index reports_pendentes on public.reports (criado_em) where status = 'pendente';
create index reports_avaliado_por on public.reports (avaliado_por);

alter table public.reports enable row level security;
create trigger t90_atualizado_em before update on public.reports
  for each row execute function privado.definir_atualizado_em();


-- #####################################################################
-- >>> 20261123040500_funcoes_publicas.sql
-- #####################################################################

-- =====================================================================
-- Funções que o site chama pela API (supabase.rpc('nome', {...}))
-- =====================================================================
--
-- O Supabase deixa qualquer função do schema public executável por
-- visitantes e usuários logados. Por isso cada função abaixo diz
-- explicitamente quem pode chamá-la.

-- ---------------------------------------------------------------------
-- publicar_vaga: a empresa (ou o admin) publica uma vaga
-- ---------------------------------------------------------------------
-- Por que uma função, se a empresa também pode inserir direto na tabela?
-- O gatilho do limite barra a publicação com um erro, e um erro desfaz
-- tudo o que a operação fez, inclusive o registro de "bateu no limite".
-- Esta função captura esse erro, registra a tentativa e devolve a
-- mensagem para a tela. O gatilho continua valendo para qualquer outro
-- caminho.
--
-- SECURITY INVOKER: roda com as permissões de quem chamou, então o RLS
-- e os gatilhos valem normalmente aqui dentro.
--
-- Uso no site:
--   const { data } = await supabase.rpc('publicar_vaga', { dados: { cargo: '...', ... } })
--   data = { ok: true, id, slug }  ou  { ok: false, codigo: 'limite_atingido', mensagem }

create or replace function privado.registrar_limite_atingido(id_empresa uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.limite_atingido (empresa_id, limite)
  select id_empresa, privado.limite_efetivo(id_empresa)
   where id_empresa is not null
$$;

create or replace function public.publicar_vaga(dados jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v public.vagas;
  nova public.vagas;
begin
  -- Converte o JSON recebido numa linha de vaga. Chaves desconhecidas são
  -- ignoradas; empresa, origem e status de uma empresa são decididos pelo
  -- gatilho, não pelo que veio do navegador.
  v := jsonb_populate_record(null::public.vagas, dados);

  begin
    insert into public.vagas (
      empresa_id, origem, cargo, area_principal_id, areas_secundarias, nivel_id,
      contrato_id, modalidade_id, cidade_id, atividades, requisitos, link_candidatura,
      encerra_em, salario_min, salario_max, salario_a_combinar, beneficios, pcd,
      como_se_candidatar, observacao, fonte, conferida_em
    ) values (
      v.empresa_id, v.origem, v.cargo, v.area_principal_id, coalesce(v.areas_secundarias, '{}'), v.nivel_id,
      v.contrato_id, v.modalidade_id, v.cidade_id, v.atividades, v.requisitos, v.link_candidatura,
      v.encerra_em, v.salario_min, v.salario_max, coalesce(v.salario_a_combinar, false), v.beneficios,
      coalesce(v.pcd, false), v.como_se_candidatar, v.observacao, v.fonte, v.conferida_em
    )
    returning * into nova;
  exception
    when sqlstate 'ST001' then
      perform privado.registrar_limite_atingido(coalesce(privado.minha_empresa_id(), v.empresa_id));
      return jsonb_build_object('ok', false, 'codigo', 'limite_atingido', 'mensagem', sqlerrm);
  end;

  return jsonb_build_object('ok', true, 'id', nova.id, 'slug', nova.slug);
end;
$$;

revoke execute on function public.publicar_vaga(jsonb) from public, anon;
grant execute on function public.publicar_vaga(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- definir_limite_personalizado: o admin libera mais vagas para uma empresa
-- ---------------------------------------------------------------------
-- novo_limite vazio remove a liberação (volta a valer o limite do plano).
-- Tudo fica no histórico (liberacoes_limite), com o motivo.
create or replace function public.definir_limite_personalizado(
  id_empresa uuid,
  novo_limite integer,
  valido_ate date default null,
  motivo text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (privado.eh_admin() or privado.chamada_de_sistema()) then
    raise exception 'Só o administrador pode liberar vagas para uma empresa.' using errcode = '42501';
  end if;
  if coalesce(trim(motivo), '') = '' then
    raise exception 'Informe o motivo (ex.: "acordo por e-mail", "cortesia").';
  end if;
  if novo_limite is null and valido_ate is not null then
    raise exception 'Para definir uma validade, informe também o limite.';
  end if;
  if valido_ate < privado.hoje() then
    raise exception 'A validade não pode estar no passado.';
  end if;

  -- O gatilho de histórico lê o motivo desta configuração temporária,
  -- que só existe até o fim da transação.
  perform set_config('sudoeste.motivo_limite', trim(motivo), true);

  update public.empresas
     set limite_personalizado = novo_limite,
         limite_valido_ate = valido_ate
   where id = id_empresa;

  if not found then
    raise exception 'Empresa não encontrada.';
  end if;

  perform set_config('sudoeste.motivo_limite', '', true);
end;
$$;

revoke execute on function public.definir_limite_personalizado(uuid, integer, date, text) from public, anon;
grant execute on function public.definir_limite_personalizado(uuid, integer, date, text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- excluir_conta_empresa: exclusão de conta pedida pela empresa (LGPD)
-- ---------------------------------------------------------------------
-- Pode ser chamada pela própria empresa ou pelo admin. Apaga e-mail,
-- telefone e perfil, tira as vagas do ar e remove o login. As vagas
-- antigas ficam no histórico só com o nome da empresa.
-- O arquivo do logo é apagado pelo site, pela API do Storage (o Supabase
-- não deixa apagar arquivos direto pelo banco).
create or replace function public.excluir_conta_empresa(id_empresa uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (privado.eh_admin()
          or privado.chamada_de_sistema()
          or id_empresa = privado.minha_empresa_id()) then
    raise exception 'Você não tem permissão para excluir esta empresa.' using errcode = '42501';
  end if;

  update public.empresas
     set status = 'excluida'
   where id = id_empresa
     and status <> 'excluida';

  if not found then
    raise exception 'Empresa não encontrada ou já excluída.';
  end if;
end;
$$;

revoke execute on function public.excluir_conta_empresa(uuid) from public, anon;
grant execute on function public.excluir_conta_empresa(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- registrar_metrica: soma +1 em visualizações ou cliques da vaga no dia
-- ---------------------------------------------------------------------
-- Chamada pela página da vaga, por qualquer visitante. O visitante não
-- grava na tabela de métricas: só pode chamar esta função, que só soma 1
-- e só para vagas no ar.
--   tipo: 'visualizacao' (abriu os detalhes) ou 'clique_candidatura'
create or replace function public.registrar_metrica(id_vaga uuid, tipo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tipo is null or tipo not in ('visualizacao', 'clique_candidatura') then
    raise exception 'Tipo de métrica inválido: use visualizacao ou clique_candidatura.' using errcode = '22023';
  end if;

  if not privado.vaga_esta_no_ar(id_vaga) then
    return;
  end if;

  insert into public.metricas_vaga_dia as m (vaga_id, dia, visualizacoes, cliques_candidatura)
  values (
    id_vaga,
    privado.hoje(),
    case when tipo = 'visualizacao' then 1 else 0 end,
    case when tipo = 'clique_candidatura' then 1 else 0 end
  )
  on conflict on constraint metricas_vaga_dia_pkey do update
    set visualizacoes = m.visualizacoes + excluded.visualizacoes,
        cliques_candidatura = m.cliques_candidatura + excluded.cliques_candidatura;
end;
$$;

revoke execute on function public.registrar_metrica(uuid, text) from public;
grant execute on function public.registrar_metrica(uuid, text) to anon, authenticated, service_role;


-- #####################################################################
-- >>> 20261123040600_seguranca_rls.sql
-- #####################################################################

-- =====================================================================
-- Segurança: permissões e políticas de Row Level Security (RLS)
-- =====================================================================
--
-- Como funciona:
-- O site conversa com o banco usando uma chave pública, que qualquer
-- pessoa consegue ver no navegador. Quem protege os dados não é a chave,
-- é o banco. São duas camadas:
--
-- 1. Permissões (GRANT): o que cada papel pode fazer em cada tabela.
--    anon = visitante sem login; authenticated = qualquer usuário logado
--    (empresa ou admin).
-- 2. Políticas de RLS: quais LINHAS cada um enxerga ou altera. O RLS foi
--    ligado ao criar cada tabela; sem política, ninguém acessa nada.
--
-- Nas políticas, as funções aparecem como (select privado.funcao()). O
-- "select" faz o PostgreSQL calcular o valor uma vez por consulta, e não
-- uma vez por linha.

-- Começa do zero: o Supabase dá todas as permissões a anon e authenticated
-- por padrão. Abaixo, cada papel recebe só o que precisa.
revoke all on all tables in schema public from anon, authenticated;

-- =====================================================================
-- Listas fixas: todos leem; só o admin cadastra e altera; ninguém apaga
-- =====================================================================
-- Todos leem todos os itens, inclusive os desativados: uma vaga antiga
-- pode apontar para um item desativado e precisa continuar mostrando o nome.

grant select on public.cidades, public.areas, public.niveis, public.contratos, public.modalidades
  to anon, authenticated;
grant insert, update on public.cidades, public.areas, public.niveis, public.contratos, public.modalidades
  to authenticated;

create policy "Todos leem as cidades" on public.cidades
  for select to anon, authenticated using (true);
create policy "Admin cadastra cidades" on public.cidades
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Admin altera cidades" on public.cidades
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

create policy "Todos leem as áreas" on public.areas
  for select to anon, authenticated using (true);
create policy "Admin cadastra áreas" on public.areas
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Admin altera áreas" on public.areas
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

create policy "Todos leem os níveis" on public.niveis
  for select to anon, authenticated using (true);
create policy "Admin cadastra níveis" on public.niveis
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Admin altera níveis" on public.niveis
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

create policy "Todos leem os contratos" on public.contratos
  for select to anon, authenticated using (true);
create policy "Admin cadastra contratos" on public.contratos
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Admin altera contratos" on public.contratos
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

create policy "Todos leem as modalidades" on public.modalidades
  for select to anon, authenticated using (true);
create policy "Admin cadastra modalidades" on public.modalidades
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Admin altera modalidades" on public.modalidades
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

-- =====================================================================
-- Planos: só o admin vê e mantém
-- =====================================================================
-- A empresa nunca vê planos nem preços; o limite dela é calculado pelo banco.
grant select, insert, update on public.planos to authenticated;

create policy "Admin vê os planos" on public.planos
  for select to authenticated using ((select privado.eh_admin()));
create policy "Admin cadastra planos" on public.planos
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Admin altera planos" on public.planos
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

-- =====================================================================
-- Empresas: cada empresa vê e edita só a própria; o admin vê todas
-- =====================================================================
-- O visitante não lê esta tabela. Nome, logo, site e descrição chegam ao
-- site pela visão vagas_publicas, que não tem e-mail nem telefone.
-- Quais colunas a empresa pode alterar é controlado pelo gatilho
-- privado.empresas_antes_de_gravar.
grant select, insert, update on public.empresas to authenticated;

create policy "Empresa vê a própria empresa; admin vê todas" on public.empresas
  for select to authenticated
  using (id = (select privado.minha_empresa_id()) or (select privado.eh_admin()));
create policy "Admin cadastra empresas" on public.empresas
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Empresa edita a própria empresa; admin edita todas" on public.empresas
  for update to authenticated
  using (id = (select privado.minha_empresa_id()) or (select privado.eh_admin()))
  with check (id = (select privado.minha_empresa_id()) or (select privado.eh_admin()));

-- =====================================================================
-- Pré-cadastros: qualquer pessoa envia; só o admin lê e avalia
-- =====================================================================
-- O visitante só consegue preencher estas colunas. Status, dados da
-- Receita e avaliação ficam de fora, então ele não consegue, por exemplo,
-- mandar um pedido já "aprovado".
grant insert (cnpj, razao_social, nome_fantasia, email, telefone, termos_versao)
  on public.pedidos_cadastro to anon, authenticated;
grant select, update on public.pedidos_cadastro to authenticated;

create policy "Qualquer pessoa envia pré-cadastro" on public.pedidos_cadastro
  for insert to anon, authenticated
  with check (status = 'pendente' and empresa_id is null and avaliado_por is null);
create policy "Admin vê os pré-cadastros" on public.pedidos_cadastro
  for select to authenticated using ((select privado.eh_admin()));
create policy "Admin avalia pré-cadastros" on public.pedidos_cadastro
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

-- =====================================================================
-- Usuários: cada um vê o próprio cadastro; só o admin cria e altera
-- =====================================================================
-- Assim nenhuma empresa consegue se promover a admin ou se ligar a outra
-- empresa.
grant select, insert, update, delete on public.usuarios to authenticated;

create policy "Usuário vê o próprio cadastro; admin vê todos" on public.usuarios
  for select to authenticated
  using (id = (select auth.uid()) or (select privado.eh_admin()));
create policy "Admin cria usuários" on public.usuarios
  for insert to authenticated with check ((select privado.eh_admin()));
create policy "Admin altera usuários" on public.usuarios
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));
create policy "Admin remove usuários" on public.usuarios
  for delete to authenticated using ((select privado.eh_admin()));

-- =====================================================================
-- Vagas: cada empresa vê, cria e edita só as próprias; o admin, todas
-- =====================================================================
-- Ninguém tem permissão de apagar (DELETE): vagas ficam para o histórico.
-- O visitante não lê esta tabela; ele vê as vagas no ar pela visão
-- vagas_publicas. O que a empresa pode alterar (e o limite de vagas) é
-- controlado pelos gatilhos da tabela.
grant select, insert, update on public.vagas to authenticated;

create policy "Empresa vê as próprias vagas; admin vê todas" on public.vagas
  for select to authenticated
  using (empresa_id = (select privado.minha_empresa_id()) or (select privado.eh_admin()));
create policy "Empresa cria vagas para si; admin cria para qualquer empresa" on public.vagas
  for insert to authenticated
  with check (empresa_id = (select privado.minha_empresa_id()) or (select privado.eh_admin()));
create policy "Empresa edita as próprias vagas; admin edita todas" on public.vagas
  for update to authenticated
  using (empresa_id = (select privado.minha_empresa_id()) or (select privado.eh_admin()))
  with check (empresa_id = (select privado.minha_empresa_id()) or (select privado.eh_admin()));

-- =====================================================================
-- Métricas: a empresa vê as das próprias vagas; o admin vê todas
-- =====================================================================
-- Ninguém grava direto: só pela função registrar_metrica.
grant select on public.metricas_vaga_dia to authenticated;

create policy "Empresa vê métricas das próprias vagas; admin vê todas" on public.metricas_vaga_dia
  for select to authenticated
  using (
    (select privado.eh_admin())
    or exists (
      select 1
        from public.vagas v
       where v.id = metricas_vaga_dia.vaga_id
         and v.empresa_id = (select privado.minha_empresa_id())
    )
  );

-- =====================================================================
-- Reports: qualquer pessoa reporta uma vaga no ar; só o admin lê e avalia
-- =====================================================================
grant insert (vaga_id, motivo, descricao) on public.reports to anon, authenticated;
grant select, update on public.reports to authenticated;

create policy "Qualquer pessoa reporta uma vaga no ar" on public.reports
  for insert to anon, authenticated
  with check (status = 'pendente' and privado.vaga_esta_no_ar(vaga_id));
create policy "Admin vê os reports" on public.reports
  for select to authenticated using ((select privado.eh_admin()));
create policy "Admin avalia reports" on public.reports
  for update to authenticated using ((select privado.eh_admin())) with check ((select privado.eh_admin()));

-- =====================================================================
-- Histórico de limites e tentativas além do limite: só o admin vê
-- =====================================================================
-- São gravados só por gatilhos e funções do banco; ninguém edita nem apaga.
grant select on public.liberacoes_limite, public.limite_atingido to authenticated;

create policy "Admin vê o histórico de liberações" on public.liberacoes_limite
  for select to authenticated using ((select privado.eh_admin()));
create policy "Admin vê as tentativas além do limite" on public.limite_atingido
  for select to authenticated using ((select privado.eh_admin()));


-- #####################################################################
-- >>> 20261123040700_vitrine_publica.sql
-- #####################################################################

-- =====================================================================
-- Vitrine pública: as vagas que estão no ar, só com dados públicos
-- =====================================================================
--
-- É por aqui que o site público lê as vagas. O visitante não tem acesso
-- às tabelas vagas e empresas; só a esta visão.
--
-- Esta visão roda com as permissões de quem a criou (security_invoker =
-- false), DE PROPÓSITO. Ela mesma é a regra de acesso: só vagas no ar e
-- só colunas públicas. E-mail, telefone, CNPJ e dados de plano da empresa
-- não estão aqui, então não chegam ao visitante nem se ele montar a
-- consulta à mão.
--
-- O "Security Advisor" do Supabase mostra um aviso "Security Definer
-- View" para esta visão. É esperado: o aviso existe para visões criadas
-- assim sem querer. NÃO troque para security_invoker = true: o site
-- público pararia de mostrar as vagas.
--
-- "No ar" = status ativa, dentro do prazo (horário de Brasília) e de uma
-- empresa ativa. A função privado.vaga_esta_no_ar usa as mesmas condições.
--
-- Filtro de cidade (regra dos requisitos): vagas remotas aparecem em
-- qualquer cidade filtrada. No site, o filtro fica
--   cidade_slug = 'pato-branco' or modalidade_remota
-- e a vaga remota é exibida como "Remoto — empresa de <cidade_nome>".
--
-- Filtro de área: use todas_areas (principal + secundárias).

create view public.vagas_publicas
with (security_invoker = false)
as
select
  v.id,
  v.slug,
  v.cargo,

  v.empresa_id,
  e.nome_fantasia as empresa_nome,
  e.logo_path as empresa_logo_path,
  e.descricao as empresa_descricao,
  e.site as empresa_site,
  e.linkedin as empresa_linkedin,
  e.instagram as empresa_instagram,

  v.cidade_id,
  c.nome as cidade_nome,
  c.uf as cidade_uf,
  c.slug as cidade_slug,

  v.modalidade_id,
  m.nome as modalidade_nome,
  m.slug as modalidade_slug,
  m.remota as modalidade_remota,

  v.nivel_id,
  n.nome as nivel_nome,
  n.slug as nivel_slug,

  v.contrato_id,
  ct.nome as contrato_nome,
  ct.slug as contrato_slug,

  v.area_principal_id,
  a.nome as area_principal_nome,
  a.slug as area_principal_slug,
  v.areas_secundarias,
  array_prepend(v.area_principal_id, v.areas_secundarias) as todas_areas,

  v.atividades,
  v.requisitos,
  v.link_candidatura,
  v.como_se_candidatar,
  v.encerra_em,
  v.salario_min,
  v.salario_max,
  v.salario_a_combinar,
  v.beneficios,
  v.pcd,
  v.observacao,
  v.publicada_em,
  v.busca
from public.vagas v
join public.empresas e on e.id = v.empresa_id
join public.cidades c on c.id = v.cidade_id
join public.modalidades m on m.id = v.modalidade_id
join public.niveis n on n.id = v.nivel_id
join public.contratos ct on ct.id = v.contrato_id
join public.areas a on a.id = v.area_principal_id
where v.status = 'ativa'
  and v.encerra_em >= privado.hoje()
  and e.status = 'ativa';

comment on view public.vagas_publicas is
  'Vagas no ar, só com dados públicos. É a única forma de o visitante ler vagas.';

-- Só leitura, para todos.
revoke all on public.vagas_publicas from anon, authenticated;
grant select on public.vagas_publicas to anon, authenticated;


-- #####################################################################
-- >>> 20261123040800_storage_logos.sql
-- #####################################################################

-- =====================================================================
-- Storage: logos das empresas
-- =====================================================================
--
-- Bucket público: qualquer pessoa vê o logo pelo link, como uma imagem
-- comum do site. Gravar, trocar e apagar só a própria empresa (na pasta
-- com o id dela, ex.: "<id da empresa>/logo.png") ou o admin.
--
-- Limites: 1 MB por arquivo e só PNG, JPEG ou WebP. SVG fica de fora
-- porque pode carregar código escondido.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "Logos: empresa vê os próprios arquivos; admin vê todos" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'logos'
    and ((storage.foldername(name))[1] = (select privado.minha_empresa_id())::text
         or (select privado.eh_admin()))
  );

create policy "Logos: empresa envia na própria pasta; admin em qualquer uma" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'logos'
    and ((storage.foldername(name))[1] = (select privado.minha_empresa_id())::text
         or (select privado.eh_admin()))
  );

create policy "Logos: empresa troca os próprios arquivos; admin troca todos" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'logos'
    and ((storage.foldername(name))[1] = (select privado.minha_empresa_id())::text
         or (select privado.eh_admin()))
  )
  with check (
    bucket_id = 'logos'
    and ((storage.foldername(name))[1] = (select privado.minha_empresa_id())::text
         or (select privado.eh_admin()))
  );

create policy "Logos: empresa apaga os próprios arquivos; admin apaga todos" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'logos'
    and ((storage.foldername(name))[1] = (select privado.minha_empresa_id())::text
         or (select privado.eh_admin()))
  );


-- #####################################################################
-- >>> 20261123040900_permissoes_do_servidor.sql
-- #####################################################################

-- =====================================================================
-- Permissões do servidor (service_role) e das tabelas criadas no futuro
-- =====================================================================
--
-- Por que este arquivo existe: o projeto no Supabase foi criado com a opção
-- "Automatically expose new tables" desligada (padrão dos projetos novos
-- desde 30/05/2026). Com ela desligada, as tabelas do schema public não
-- ganham nenhuma permissão automática para anon, authenticated e service_role.
--
-- anon e authenticated já recebem as permissões uma a uma em
-- 20261123040600_seguranca_rls.sql. Faltava o service_role, o papel da chave
-- secreta que só o servidor do site usa (nas próximas fases: aprovar empresa,
-- links de confirmação dos e-mails). Ele ignora o RLS, mas o RLS só é olhado
-- depois do GRANT: sem GRANT, o banco recusa antes ("permission denied").
--
-- Este arquivo também deixa o banco local igual ao de produção. No banco
-- local essa opção não existe e tudo é liberado por padrão, o que esconderia
-- um GRANT esquecido. Por isso ele tira tudo e dá só o necessário.
-- =====================================================================

-- 1. Tabelas criadas daqui para frente não ganham permissão sozinhas.
--    Toda tabela nova precisa de GRANT explícito, como as desta fase.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;

-- 2. O servidor tem o mesmo acesso do admin e também não apaga nada.
revoke all on all tables in schema public from service_role;

-- Listas fixas, planos, empresas, pedidos de cadastro, vagas e reports: ler, criar e alterar.
grant select, insert, update on
  public.cidades, public.areas, public.niveis, public.contratos, public.modalidades,
  public.planos, public.empresas, public.pedidos_cadastro, public.vagas, public.reports
  to service_role;

-- Logins: o servidor liga e desliga o login de uma empresa.
grant select, insert, update, delete on public.usuarios to service_role;

-- Métricas e históricos: só o próprio banco escreve neles (por funções e gatilhos).
grant select on public.metricas_vaga_dia, public.liberacoes_limite, public.limite_atingido
  to service_role;

-- Vitrine pública.
grant select on public.vagas_publicas to service_role;


-- #####################################################################
-- >>> 20261123050000_aviso_ao_site.sql
-- #####################################################################

-- =====================================================================
-- Aviso ao site: o banco avisa a Cloudflare quando as vagas mudam
-- =====================================================================
--
-- Por que isso existe?
-- O site guarda as páginas prontas em cache na Cloudflare e não consulta
-- o banco a cada visita. Para uma mudança aparecer, alguém precisa avisar
-- o site que o cache ficou velho. Esse "alguém" é o próprio banco:
--
--   1. Uma vaga, empresa ou lista muda (qualquer INSERT/UPDATE/DELETE).
--   2. Um gatilho chama privado.avisar_site().
--   3. A extensão pg_net faz um POST em <site>/api/revalidar, com o
--      segredo no cabeçalho Authorization.
--   4. O site confere o segredo e descarta o cache. A próxima visita
--      monta as páginas de novo, já com os dados novos.
--
-- O pg_net só envia o pedido DEPOIS que a transação é confirmada (commit).
-- Se a gravação der erro e for desfeita, o site não é avisado à toa.
--
-- Uma vez por dia, à meia-noite de Brasília, o pg_cron avisa o site também:
-- é quando as vagas com prazo vencido saem do ar e o selo "Nova" some das
-- vagas com mais de 7 dias, sem nenhuma linha mudar no banco.
--
-- Onde ficam o endereço do site e o segredo?
-- No Vault do Supabase (cofre criptografado), nunca no código. Para
-- configurar, rode no SQL Editor (passo a passo em docs/fase-2-site.md):
--
--   select privado.configurar_aviso_ao_site('https://endereco-do-site');
--
-- A função guarda o endereço, cria o segredo na primeira vez e devolve o
-- segredo, que vai também na Cloudflare (REVALIDAR_SEGREDO). Para trocar o
-- endereço (por exemplo, quando o site passar para sudoestetech.com.br),
-- rode o mesmo comando com o endereço novo: o segredo continua o mesmo.
--
-- Enquanto o Vault não estiver configurado, o aviso simplesmente não é
-- enviado. Nada no banco deixa de funcionar por causa dele.
-- =====================================================================

-- pg_net: pedidos HTTP a partir do banco (funções no schema "net").
create extension if not exists pg_net with schema extensions;

-- pg_cron: tarefas agendadas (tabelas no schema "cron").
create extension if not exists pg_cron with schema pg_catalog;

-- ---------------------------------------------------------------------
-- Nomes dos segredos no Vault
-- ---------------------------------------------------------------------
-- aviso_site_endereco: começo do endereço do site, sem barra no fim
--                      (ex.: https://sudoestetech-site.nome.workers.dev)
-- aviso_site_segredo:  mesmo valor do REVALIDAR_SEGREDO da Cloudflare

-- ---------------------------------------------------------------------
-- Configuração (só pelo SQL Editor)
-- ---------------------------------------------------------------------
-- O segundo parâmetro é opcional: serve para usar um segredo que você já
-- tem (por exemplo, o do arquivo .env.local no computador). Sem ele, o
-- segredo é criado na primeira vez e mantido nas seguintes.
create or replace function privado.configurar_aviso_ao_site(endereco text, segredo_informado text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  limpo text := rtrim(btrim(coalesce(endereco, '')), '/');
  id_endereco uuid;
  id_segredo uuid;
  segredo text;
begin
  if limpo !~ '^https?://[^/[:space:]]+$' then
    raise exception 'Endereço inválido: "%". Use só o começo do endereço do site, como https://sudoestetech-site.seu-nome.workers.dev (sem nada depois do .dev).', endereco;
  end if;
  if segredo_informado is not null and length(segredo_informado) < 32 then
    raise exception 'O segredo precisa ter pelo menos 32 caracteres.';
  end if;

  select id into id_endereco from vault.secrets where name = 'aviso_site_endereco';
  if id_endereco is null then
    perform vault.create_secret(limpo, 'aviso_site_endereco',
                                'Endereço do site que o banco avisa quando as vagas mudam');
  else
    perform vault.update_secret(id_endereco, limpo);
  end if;

  select id, decrypted_secret into id_segredo, segredo
    from vault.decrypted_secrets where name = 'aviso_site_segredo';
  if segredo_informado is not null then
    segredo := segredo_informado;
  elsif segredo is null then
    -- 32 bytes aleatórios = 64 letras e números. Ninguém adivinha.
    segredo := encode(extensions.gen_random_bytes(32), 'hex');
  end if;
  if id_segredo is null then
    perform vault.create_secret(segredo, 'aviso_site_segredo',
                                'Mesmo valor do segredo REVALIDAR_SEGREDO na Cloudflare');
  else
    perform vault.update_secret(id_segredo, segredo);
  end if;

  return segredo;
end;
$$;

comment on function privado.configurar_aviso_ao_site(text, text) is
  'Guarda no Vault o endereço do site e devolve o segredo para colar na Cloudflare (REVALIDAR_SEGREDO).';

-- ---------------------------------------------------------------------
-- O aviso
-- ---------------------------------------------------------------------
-- Devolve o número do pedido no pg_net (para conferir a resposta em
-- net._http_response) ou null quando não avisou.
create or replace function privado.avisar_site()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  endereco text;
  segredo text;
begin
  select decrypted_secret into endereco from vault.decrypted_secrets where name = 'aviso_site_endereco';
  select decrypted_secret into segredo from vault.decrypted_secrets where name = 'aviso_site_segredo';
  if endereco is null or segredo is null then
    return null;
  end if;

  return net.http_post(
    url := endereco || '/api/revalidar',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || segredo
    ),
    timeout_milliseconds := 10000
  );
exception when others then
  -- O aviso nunca pode impedir que uma vaga seja gravada. Se algo falhar
  -- aqui, a gravação segue e o problema fica no log do banco.
  raise warning 'Não foi possível avisar o site: %', sqlerrm;
  return null;
end;
$$;

comment on function privado.avisar_site() is
  'Pede ao site para descartar o cache das páginas (POST em /api/revalidar).';

-- Gatilho: um aviso por transação. Suspender uma empresa, por exemplo,
-- muda a empresa e todas as vagas dela; um aviso só já basta, porque o site
-- relê tudo depois do commit.
create or replace function privado.t95_avisar_site()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('privado.site_avisado', true), '') <> 'sim' then
    perform set_config('privado.site_avisado', 'sim', true);
    perform privado.avisar_site();
  end if;
  return null;
end;
$$;

-- "for each statement": roda uma vez por comando, e não uma vez por linha.
-- Tabelas que aparecem no site: as vagas e tudo o que a vitrine mostra.
create trigger t95_avisar_site after insert or update or delete on public.vagas
  for each statement execute function privado.t95_avisar_site();
create trigger t95_avisar_site after insert or update or delete on public.empresas
  for each statement execute function privado.t95_avisar_site();
create trigger t95_avisar_site after insert or update or delete on public.cidades
  for each statement execute function privado.t95_avisar_site();
create trigger t95_avisar_site after insert or update or delete on public.areas
  for each statement execute function privado.t95_avisar_site();
create trigger t95_avisar_site after insert or update or delete on public.niveis
  for each statement execute function privado.t95_avisar_site();
create trigger t95_avisar_site after insert or update or delete on public.modalidades
  for each statement execute function privado.t95_avisar_site();
create trigger t95_avisar_site after insert or update or delete on public.contratos
  for each statement execute function privado.t95_avisar_site();

-- Ninguém chama essas funções pela API nem pelo login da empresa: só o
-- próprio banco (gatilhos e pg_cron) e o SQL Editor.
revoke all on function privado.configurar_aviso_ao_site(text, text) from public, anon, authenticated, service_role;
revoke all on function privado.avisar_site() from public, anon, authenticated, service_role;
revoke all on function privado.t95_avisar_site() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Meia-noite de Brasília = 03:00 em UTC (o pg_cron usa UTC). O Brasil
-- não tem horário de verão desde 2019.
-- ---------------------------------------------------------------------
select cron.schedule('avisar-site-meia-noite', '0 3 * * *', 'select privado.avisar_site()');


-- #####################################################################
-- >>> 20261123060000_vagas_varias_opcoes.sql
-- #####################################################################

-- =====================================================================
-- Vagas com mais de um nível, contrato ou modalidade, e vagas curadas sem
-- nível ou sem prazo informado (decisões do Luan, 23/11/2026)
-- =====================================================================
--
-- O que muda:
--
-- 1. Nível, contrato e modalidade viram listas (como as áreas
--    secundárias): uma vaga pode ser "Júnior ou Pleno", "CLT ou PJ",
--    "Presencial ou Híbrido". As colunas nivel_id, contrato_id e
--    modalidade_id dão lugar a niveis, contratos e modalidades.
--
-- 2. Contrato e modalidade: pelo menos um em qualquer vaga.
--    Nível: pelo menos um na vaga da empresa; a vaga curada pode ficar
--    sem nenhum, porque a fonte nem sempre informa.
--
-- 3. Prazo não informado (prazo_informado = false), só em vaga curada:
--    a vaga continua com uma data de encerramento, escolhida pelo admin,
--    e sai do ar nela como qualquer outra. O site só não mostra essa data;
--    mostra "Prazo não informado, candidate-se logo".
--
-- Vaga com alguma modalidade remota aparece no filtro de qualquer cidade
-- (aceita_remoto). Só a vaga em que todas as modalidades são remotas é
-- exibida como "Remoto — empresa de <cidade>" (somente_remoto).
--
-- De carona (passo 7): o link de uma vaga nova não repete a cidade quando
-- ela já está no nome da empresa ("Unimed Pato Branco").

-- ---------------------------------------------------------------------
-- 1. A vitrine usa as colunas antigas: sai agora e volta no fim (passo 6)
-- ---------------------------------------------------------------------
drop view public.vagas_publicas;

-- ---------------------------------------------------------------------
-- 2. Colunas novas, com os dados das antigas
-- ---------------------------------------------------------------------
alter table public.vagas
  add column niveis uuid[] not null default '{}',
  add column contratos uuid[] not null default '{}',
  add column modalidades uuid[] not null default '{}',
  add column prazo_informado boolean not null default true;

-- Copia o nível, o contrato e a modalidade de cada vaga já cadastrada.
-- Os gatilhos ficam desligados só nesta cópia: ela não muda nada que eles
-- confiram, e assim a cópia não mexe em "atualizado_em" nem avisa o site.
alter table public.vagas disable trigger user;
update public.vagas
   set niveis = array[nivel_id],
       contratos = array[contrato_id],
       modalidades = array[modalidade_id];
alter table public.vagas enable trigger user;

-- As colunas antigas saem (os índices delas saem junto).
alter table public.vagas
  drop column nivel_id,
  drop column contrato_id,
  drop column modalidade_id;

alter table public.vagas
  add constraint vagas_nivel_obrigatorio_fora_das_curadas
    check (origem = 'curada' or cardinality(niveis) > 0),
  add constraint vagas_contrato_obrigatorio check (cardinality(contratos) > 0),
  add constraint vagas_modalidade_obrigatoria check (cardinality(modalidades) > 0),
  add constraint vagas_prazo_obrigatorio_fora_das_curadas
    check (origem = 'curada' or prazo_informado);

create index vagas_niveis on public.vagas using gin (niveis);
create index vagas_contratos on public.vagas using gin (contratos);
create index vagas_modalidades on public.vagas using gin (modalidades);

comment on column public.vagas.niveis is
  'Níveis da vaga (ids de public.niveis). Pelo menos um na vaga da empresa; a curada pode ficar sem nenhum.';
comment on column public.vagas.contratos is
  'Tipos de contrato da vaga (ids de public.contratos). Pelo menos um.';
comment on column public.vagas.modalidades is
  'Modalidades da vaga (ids de public.modalidades). Pelo menos uma.';
comment on column public.vagas.prazo_informado is
  'false: a fonte não informou prazo (só em vaga curada). O site mostra "Prazo não informado" no lugar da data; '
  'a vaga sai do ar em encerra_em do mesmo jeito.';

-- ---------------------------------------------------------------------
-- 3. Gatilho t10 (quem grava o quê e validações)
-- ---------------------------------------------------------------------
-- Igual ao da migration 20261123040300, com estas mudanças:
-- - as listas niveis, contratos e modalidades no lugar das colunas antigas,
--   inclusive na lista do que a empresa pode alterar (colunas_da_empresa);
-- - nível vazio só na vaga curada;
-- - a vaga da empresa sempre fica com prazo_informado = true, e a empresa
--   não muda isso depois (a coluna não está em colunas_da_empresa);
-- - as listas de ids ficam sempre em ordem (antes, as áreas secundárias
--   podiam mudar de ordem sozinhas e ser conferidas de novo à toa).
create or replace function privado.vagas_antes_de_gravar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- Colunas que a empresa pode alterar numa vaga no ar.
  colunas_da_empresa constant text[] := array[
    'cargo', 'area_principal_id', 'areas_secundarias', 'niveis', 'contratos',
    'modalidades', 'cidade_id', 'atividades', 'requisitos', 'link_candidatura',
    'encerra_em', 'salario_min', 'salario_max', 'salario_a_combinar', 'beneficios',
    'pcd', 'como_se_candidatar', 'observacao', 'status', 'atualizado_em'];
  acesso_total constant boolean := privado.tem_acesso_total();
  hoje constant date := privado.hoje();
  novo boolean := tg_op = 'INSERT';
begin
  -- 1. Quem grava ------------------------------------------------------
  if novo then
    if acesso_total then
      -- Admin cadastrando: por padrão é vaga curada.
      new.origem := coalesce(new.origem, 'curada');
    else
      -- Empresa cadastrando: o banco decide empresa, origem e status, não
      -- importa o que tenha vindo do navegador.
      new.empresa_id := privado.minha_empresa_id();
      if new.empresa_id is null then
        raise exception 'Sua empresa não está ativa no sistema.' using errcode = '42501';
      end if;
      new.origem := 'empresa';
      new.status := 'ativa';
      new.fonte := null;
      new.conferida_em := null;
      new.prazo_informado := true;
      new.publicada_em := now();
      new.ultima_confirmacao_em := now();
      new.saiu_do_ar_em := null;
      new.criado_em := now();
      new.slug := null;
    end if;
  elsif not acesso_total then
    if old.status <> 'ativa' or old.encerra_em < hoje then
      raise exception 'Esta vaga já saiu do ar e não pode mais ser alterada.'
        using errcode = '42501',
              hint = 'Para anunciar de novo, duplique a vaga e publique uma nova.';
    end if;
    if (to_jsonb(new) - colunas_da_empresa) is distinct from (to_jsonb(old) - colunas_da_empresa) then
      raise exception 'A empresa não pode alterar este dado da vaga.' using errcode = '42501';
    end if;
    if new.status not in ('ativa', 'encerrada_empresa') then
      raise exception 'A empresa só pode encerrar a vaga.' using errcode = '42501';
    end if;
  end if;

  -- 2. Limpeza ---------------------------------------------------------
  new.cargo := trim(new.cargo);
  -- Listas de ids: sem vazios nem repetidos, sempre na mesma ordem (assim
  -- uma lista que não mudou continua igual e não é conferida de novo).
  new.areas_secundarias := array(
    select distinct a from unnest(coalesce(new.areas_secundarias, '{}')) as a where a is not null order by a);
  new.niveis := array(
    select distinct a from unnest(coalesce(new.niveis, '{}')) as a where a is not null order by a);
  new.contratos := array(
    select distinct a from unnest(coalesce(new.contratos, '{}')) as a where a is not null order by a);
  new.modalidades := array(
    select distinct a from unnest(coalesce(new.modalidades, '{}')) as a where a is not null order by a);

  -- 3. Listas: só itens ativos em vagas novas ou campos alterados -------
  if (novo or new.area_principal_id is distinct from old.area_principal_id)
     and not exists (select 1 from public.areas where id = new.area_principal_id and ativo) then
    raise exception 'Área principal inválida ou desativada.';
  end if;
  if (novo or new.areas_secundarias is distinct from old.areas_secundarias)
     and exists (
       select 1 from unnest(new.areas_secundarias) as a
        where not exists (select 1 from public.areas where id = a and ativo)) then
    raise exception 'Área secundária inválida ou desativada.';
  end if;
  if cardinality(new.areas_secundarias) > 2 then
    raise exception 'A vaga pode ter no máximo 2 áreas secundárias.';
  end if;
  if new.area_principal_id = any (new.areas_secundarias) then
    raise exception 'A área secundária não pode ser igual à área principal.';
  end if;
  -- Nível: a vaga curada pode ficar sem nenhum (a fonte nem sempre informa);
  -- a vaga da empresa precisa de pelo menos um.
  if cardinality(new.niveis) = 0 and new.origem is distinct from 'curada' then
    raise exception 'Informe pelo menos um nível.';
  end if;
  if (novo or new.niveis is distinct from old.niveis)
     and exists (
       select 1 from unnest(new.niveis) as a
        where not exists (select 1 from public.niveis where id = a and ativo)) then
    raise exception 'Nível inválido ou desativado.';
  end if;
  if cardinality(new.contratos) = 0 then
    raise exception 'Informe pelo menos um contrato.';
  end if;
  if (novo or new.contratos is distinct from old.contratos)
     and exists (
       select 1 from unnest(new.contratos) as a
        where not exists (select 1 from public.contratos where id = a and ativo)) then
    raise exception 'Contrato inválido ou desativado.';
  end if;
  if cardinality(new.modalidades) = 0 then
    raise exception 'Informe pelo menos uma modalidade.';
  end if;
  if (novo or new.modalidades is distinct from old.modalidades)
     and exists (
       select 1 from unnest(new.modalidades) as a
        where not exists (select 1 from public.modalidades where id = a and ativo)) then
    raise exception 'Modalidade inválida ou desativada.';
  end if;
  if (novo or new.cidade_id is distinct from old.cidade_id)
     and not exists (select 1 from public.cidades where id = new.cidade_id and ativo) then
    raise exception 'Cidade inválida ou desativada.';
  end if;

  -- 4. Data de encerramento ---------------------------------------------
  if new.status = 'ativa' and new.encerra_em < hoje
     and (novo or new.encerra_em is distinct from old.encerra_em or old.status <> 'ativa') then
    raise exception 'A data de encerramento não pode estar no passado.';
  end if;
  if (novo or new.encerra_em is distinct from old.encerra_em)
     and new.encerra_em > (new.publicada_em at time zone 'America/Sao_Paulo')::date + 90 then
    raise exception 'A data de encerramento pode ser no máximo 90 dias depois da publicação.';
  end if;

  -- 5. Campos automáticos ------------------------------------------------
  if novo and new.slug is null then
    new.slug := privado.gerar_slug_vaga(new.cargo, new.empresa_id, new.cidade_id);
  end if;

  if new.status = 'ativa' then
    new.saiu_do_ar_em := null;
  elsif novo or old.status = 'ativa' then
    new.saiu_do_ar_em := now();
  end if;

  new.busca := privado.calcular_busca_vaga(new.cargo, new.empresa_id, new.requisitos, new.atividades);

  if not novo then
    new.atualizado_em := now();
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. publicar_vaga
-- ---------------------------------------------------------------------
-- Igual à da migration 20261123040500, com as listas novas e o
-- prazo_informado (o admin vai usar no painel; para a empresa, o gatilho
-- força true). No JSON: "niveis": ["<id>", ...], e o mesmo para
-- "contratos" e "modalidades".
create or replace function public.publicar_vaga(dados jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v public.vagas;
  nova public.vagas;
begin
  -- Converte o JSON recebido numa linha de vaga. Chaves desconhecidas são
  -- ignoradas; empresa, origem e status de uma empresa são decididos pelo
  -- gatilho, não pelo que veio do navegador.
  v := jsonb_populate_record(null::public.vagas, dados);

  begin
    insert into public.vagas (
      empresa_id, origem, cargo, area_principal_id, areas_secundarias, niveis,
      contratos, modalidades, cidade_id, atividades, requisitos, link_candidatura,
      encerra_em, prazo_informado, salario_min, salario_max, salario_a_combinar, beneficios, pcd,
      como_se_candidatar, observacao, fonte, conferida_em
    ) values (
      v.empresa_id, v.origem, v.cargo, v.area_principal_id, coalesce(v.areas_secundarias, '{}'),
      coalesce(v.niveis, '{}'), coalesce(v.contratos, '{}'), coalesce(v.modalidades, '{}'),
      v.cidade_id, v.atividades, v.requisitos, v.link_candidatura,
      v.encerra_em, coalesce(v.prazo_informado, true), v.salario_min, v.salario_max,
      coalesce(v.salario_a_combinar, false), v.beneficios,
      coalesce(v.pcd, false), v.como_se_candidatar, v.observacao, v.fonte, v.conferida_em
    )
    returning * into nova;
  exception
    when sqlstate 'ST001' then
      perform privado.registrar_limite_atingido(coalesce(privado.minha_empresa_id(), v.empresa_id));
      return jsonb_build_object('ok', false, 'codigo', 'limite_atingido', 'mensagem', sqlerrm);
  end;

  return jsonb_build_object('ok', true, 'id', nova.id, 'slug', nova.slug);
end;
$$;

revoke execute on function public.publicar_vaga(jsonb) from public, anon;
grant execute on function public.publicar_vaga(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 5. (sem mudanças nas outras funções: nenhuma usava as colunas antigas)
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- 6. Vitrine pública, de volta
-- ---------------------------------------------------------------------
-- Mesma regra da migration 20261123040700: só vagas no ar e só colunas
-- públicas, com security_invoker = false DE PROPÓSITO (a visão é a regra
-- de acesso; não troque para true, ou o site para de mostrar as vagas).
--
-- Nível, contrato e modalidade vêm em listas (ids, nomes e slugs), na
-- ordem das listas fixas. No site:
--   filtro de cidade: cidade_slug = 'pato-branco' or aceita_remoto
--   filtro de nível: 'junior' = any (niveis_slugs)  (o mesmo para modalidade)
--   "Remoto — empresa de <cidade_nome>": quando somente_remoto
create view public.vagas_publicas
with (security_invoker = false)
as
select
  v.id,
  v.slug,
  v.cargo,

  v.empresa_id,
  e.nome_fantasia as empresa_nome,
  e.logo_path as empresa_logo_path,
  e.descricao as empresa_descricao,
  e.site as empresa_site,
  e.linkedin as empresa_linkedin,
  e.instagram as empresa_instagram,

  v.cidade_id,
  c.nome as cidade_nome,
  c.uf as cidade_uf,
  c.slug as cidade_slug,

  v.modalidades,
  array(select m.nome from public.modalidades m where m.id = any (v.modalidades) order by m.ordem, m.nome)
    as modalidades_nomes,
  array(select m.slug from public.modalidades m where m.id = any (v.modalidades) order by m.ordem, m.nome)
    as modalidades_slugs,
  exists (select 1 from public.modalidades m where m.id = any (v.modalidades) and m.remota)
    as aceita_remoto,
  not exists (select 1 from public.modalidades m where m.id = any (v.modalidades) and not m.remota)
    as somente_remoto,

  v.niveis,
  array(select n.nome from public.niveis n where n.id = any (v.niveis) order by n.ordem, n.nome)
    as niveis_nomes,
  array(select n.slug from public.niveis n where n.id = any (v.niveis) order by n.ordem, n.nome)
    as niveis_slugs,

  v.contratos,
  array(select ct.nome from public.contratos ct where ct.id = any (v.contratos) order by ct.ordem, ct.nome)
    as contratos_nomes,
  array(select ct.slug from public.contratos ct where ct.id = any (v.contratos) order by ct.ordem, ct.nome)
    as contratos_slugs,

  v.area_principal_id,
  a.nome as area_principal_nome,
  a.slug as area_principal_slug,
  v.areas_secundarias,
  array_prepend(v.area_principal_id, v.areas_secundarias) as todas_areas,

  v.atividades,
  v.requisitos,
  v.link_candidatura,
  v.como_se_candidatar,
  v.encerra_em,
  v.prazo_informado,
  v.salario_min,
  v.salario_max,
  v.salario_a_combinar,
  v.beneficios,
  v.pcd,
  v.observacao,
  v.publicada_em,
  v.busca
from public.vagas v
join public.empresas e on e.id = v.empresa_id
join public.cidades c on c.id = v.cidade_id
join public.areas a on a.id = v.area_principal_id
where v.status = 'ativa'
  and v.encerra_em >= privado.hoje()
  and e.status = 'ativa';

comment on view public.vagas_publicas is
  'Vagas no ar, só com dados públicos. É a única forma de o visitante ler vagas.';

-- As mesmas permissões de antes: só leitura, para todos e para o servidor.
revoke all on public.vagas_publicas from anon, authenticated, service_role;
grant select on public.vagas_publicas to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 7. Link da vaga sem repetir a cidade
-- ---------------------------------------------------------------------
-- Igual à da migration 20261123040300, com uma mudança: quando o nome da
-- empresa já tem o nome da cidade ("Unimed Pato Branco"), a cidade não
-- entra de novo. Fica /vagas/analista-de-ti-jr-unimed-pato-branco, como no
-- exemplo dos requisitos, e não ...-unimed-pato-branco-pato-branco.
-- Vale só para vagas novas: o link de uma vaga publicada não muda (decisão 7).
create or replace function privado.gerar_slug_vaga(cargo text, id_empresa uuid, id_cidade uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text;
  candidato text;
  n integer := 1;
begin
  -- O '-' nas pontas compara palavras inteiras: a cidade "Ampére" não é
  -- confundida com uma empresa chamada "Amperex".
  select privado.gerar_slug(concat_ws(' ', cargo, e.nome_fantasia,
           case when '-' || privado.gerar_slug(e.nome_fantasia) || '-' like '%-' || c.slug || '-%'
                then null
                else c.nome
           end))
    into base
    from public.empresas e, public.cidades c
   where e.id = id_empresa
     and c.id = id_cidade;

  base := trim(both '-' from left(coalesce(nullif(base, ''), 'vaga'), 90));
  candidato := base;
  while exists (select 1 from public.vagas where slug = candidato) loop
    n := n + 1;
    candidato := base || '-' || n;
  end loop;
  return candidato;
end;
$$;


-- #####################################################################
-- Conferência: o banco está montado?
-- #####################################################################

select
  (select count(*) from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE') as tabelas,
  (select count(*) from cron.job where jobname = 'avisar-site-meia-noite') as tarefa_da_meia_noite,
  (select count(*) from public.vagas) as vagas;

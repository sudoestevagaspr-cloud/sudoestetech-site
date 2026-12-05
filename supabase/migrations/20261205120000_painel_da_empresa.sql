-- =====================================================================
-- Fase 3: o que o painel da empresa precisa do banco
-- =====================================================================
--
-- O painel roda no navegador da empresa e fala direto com o banco, com o
-- login dela. Quem decide o que ela pode ler e gravar continuam sendo as
-- políticas (RLS) e os gatilhos da Fase 1. Esta migration só acrescenta:
--
-- 1. minha_conta(): nome e situação da empresa do login, quantas vagas
--    dela estão no ar e o limite ("Vagas no ar: 1 de 2", decisão 30).
-- 2. checar_limite_de_vagas(): o painel pergunta antes de abrir o
--    formulário de vaga nova; no limite, registra a tentativa.
-- 3. metricas_por_vaga: visualizações e cliques já somados por vaga.
-- 4. Tamanho máximo dos textos do pré-cadastro, da empresa e da vaga, para
--    ninguém gravar textos enormes chamando a API direto.
-- 5. Vaga curada ligada a uma empresa: a empresa vê e encerra, mas não
--    muda o texto.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. minha_conta(): quem é o login e como está a empresa dele
-- ---------------------------------------------------------------------
-- Por que uma função? Quando a empresa está suspensa, as políticas
-- escondem até a linha dela em "empresas" (privado.minha_empresa_id()
-- devolve vazio). Sem esta função, o painel não teria como explicar o
-- bloqueio. Ela devolve só dados da própria empresa do login.
--
-- SECURITY DEFINER: roda com a permissão do dono, para enxergar a empresa
-- suspensa. Por isso ela mesma filtra pelo login (auth.uid()).
--
-- Uso no site: const { data } = await supabase.rpc('minha_conta')
--   null                                  login sem cadastro
--   { papel: 'admin' }                    conta do admin (painel na Fase 4)
--   { papel: 'empresa', empresa_id, nome_fantasia, status,
--     vagas_no_ar, limite }               vagas_no_ar e limite só se ativa
create or replace function public.minha_conta()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when u.papel = 'admin' then jsonb_build_object('papel', 'admin')
           else jsonb_build_object(
             'papel', 'empresa',
             'empresa_id', e.id,
             'nome_fantasia', e.nome_fantasia,
             'status', e.status,
             -- Só as vagas que contam no limite: as curadas pelo admin não contam.
             'vagas_no_ar', case when e.status = 'ativa' then privado.vagas_que_contam_no_limite(e.id) end,
             'limite', case when e.status = 'ativa' then privado.limite_efetivo(e.id) end)
         end
    from public.usuarios u
    left join public.empresas e on e.id = u.empresa_id
   where u.id = (select auth.uid())
$$;

revoke execute on function public.minha_conta() from public, anon;
grant execute on function public.minha_conta() to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. checar_limite_de_vagas(): ainda cabe uma vaga nova?
-- ---------------------------------------------------------------------
-- O painel chama antes de abrir o formulário de vaga nova (ou de duplicar
-- uma vaga). No limite, a empresa vê só a mensagem dos requisitos, sem
-- preencher o formulário à toa, e a tentativa fica registrada em
-- limite_atingido, como em publicar_vaga.
--
-- A trava de verdade continua no gatilho t20_checar_limite: esta função só
-- avisa antes. Se a empresa pular o aviso, a publicação é barrada do mesmo
-- jeito.
--
-- Uso no site:
--   const { data } = await supabase.rpc('checar_limite_de_vagas')
--   data = { ok: true }  ou  { ok: false, codigo: 'limite_atingido', mensagem }
create or replace function public.checar_limite_de_vagas()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  id_empresa constant uuid := privado.minha_empresa_id();
  limite integer;
begin
  if id_empresa is null then
    raise exception 'Sua empresa não está ativa no sistema.' using errcode = '42501';
  end if;

  limite := privado.limite_efetivo(id_empresa);
  if privado.vagas_que_contam_no_limite(id_empresa) < limite then
    return jsonb_build_object('ok', true);
  end if;

  perform privado.registrar_limite_atingido(id_empresa);
  return jsonb_build_object('ok', false, 'codigo', 'limite_atingido',
                            'mensagem', privado.mensagem_limite(limite));
end;
$$;

revoke execute on function public.checar_limite_de_vagas() from public, anon;
grant execute on function public.checar_limite_de_vagas() to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. metricas_por_vaga: totais desde a publicação
-- ---------------------------------------------------------------------
-- A tabela metricas_vaga_dia tem uma linha por vaga por dia. O painel só
-- mostra o total, então a soma é feita aqui, no banco, em vez de o
-- navegador baixar todas as linhas.
--
-- security_invoker = true DE PROPÓSITO (o contrário da vitrine): a visão
-- roda com a permissão de quem consulta, então a política de
-- metricas_vaga_dia continua valendo. Cada empresa vê só a soma das
-- próprias vagas; o visitante não lê nada.
create view public.metricas_por_vaga
with (security_invoker = true)
as
select m.vaga_id,
       sum(m.visualizacoes)::integer as visualizacoes,
       sum(m.cliques_candidatura)::integer as cliques_candidatura
  from public.metricas_vaga_dia m
 group by m.vaga_id;

comment on view public.metricas_por_vaga is
  'Visualizações e cliques em "Candidatar-se" somados por vaga. Respeita o RLS de metricas_vaga_dia.';

revoke all on public.metricas_por_vaga from anon, authenticated, service_role;
grant select on public.metricas_por_vaga to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Tamanho máximo dos textos
-- ---------------------------------------------------------------------
-- O site já limita os campos na tela, mas qualquer pessoa pode chamar a
-- API direto, com a chave publishable que está no código do site. Estes
-- limites valem para qualquer caminho. São folgados: as vagas reais têm
-- textos bem menores.
--
-- Telefone: só números e os sinais comuns de telefone ( ) + - . e espaço.

alter table public.pedidos_cadastro
  add constraint pedidos_razao_social_tamanho check (length(razao_social) <= 200),
  add constraint pedidos_nome_fantasia_tamanho check (length(nome_fantasia) <= 120),
  add constraint pedidos_email_tamanho check (length(email) <= 254),
  add constraint pedidos_telefone_valido check (telefone ~ '^[0-9 ()+.-]{8,30}$'),
  add constraint pedidos_termos_versao_tamanho check (length(termos_versao) <= 30),
  add constraint pedidos_observacao_admin_tamanho check (length(observacao_admin) <= 2000);

alter table public.empresas
  add constraint empresas_nome_fantasia_tamanho check (length(nome_fantasia) <= 120),
  add constraint empresas_razao_social_tamanho check (length(razao_social) <= 200),
  add constraint empresas_email_tamanho check (length(email_contato) <= 254),
  add constraint empresas_telefone_valido check (telefone ~ '^[0-9 ()+.-]{8,30}$'),
  add constraint empresas_descricao_tamanho check (length(descricao) <= 1000),
  add constraint empresas_site_tamanho check (length(site) <= 300),
  add constraint empresas_linkedin_tamanho check (length(linkedin) <= 300),
  add constraint empresas_instagram_tamanho check (length(instagram) <= 300),
  add constraint empresas_logo_path_tamanho check (length(logo_path) <= 200);

alter table public.vagas
  add constraint vagas_atividades_tamanho check (length(atividades) <= 5000),
  add constraint vagas_requisitos_tamanho check (length(requisitos) <= 5000),
  add constraint vagas_link_tamanho check (length(link_candidatura) <= 1000),
  add constraint vagas_beneficios_tamanho check (length(beneficios) <= 3000),
  add constraint vagas_como_se_candidatar_tamanho check (length(como_se_candidatar) <= 1000),
  add constraint vagas_observacao_tamanho check (length(observacao) <= 1000),
  add constraint vagas_fonte_tamanho check (length(fonte) <= 300);

alter table public.reports
  add constraint reports_observacao_admin_tamanho check (length(observacao_admin) <= 2000);

-- ---------------------------------------------------------------------
-- 5. Vaga curada ligada a uma empresa: a empresa só encerra
-- ---------------------------------------------------------------------
-- Quando uma empresa de vagas curadas pede acesso, as vagas antigas ficam
-- ligadas a ela (requisitos, "Origem da vaga") e aparecem no painel. Ela
-- pode encerrar, mas não reescrever: a vaga curada não conta no limite, e
-- trocar o texto por outra vaga seria um jeito de anunciar além do limite.
-- Para anunciar de novo, ela duplica a vaga (a cópia é dela e conta no
-- limite). O admin continua editando tudo.
--
-- Roda antes do t10 (os gatilhos rodam em ordem alfabética do nome), então
-- compara exatamente o que a empresa mandou mudar.
create or replace function privado.vaga_curada_so_encerra()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.origem = 'curada'
     and not privado.tem_acesso_total()
     and (to_jsonb(new) - array['status', 'atualizado_em'])
         is distinct from (to_jsonb(old) - array['status', 'atualizado_em']) then
    raise exception 'Esta vaga foi cadastrada pela Sudoeste Tech: a empresa pode só encerrá-la.'
      using errcode = '42501',
            hint = 'Para anunciar de novo com outro texto, duplique a vaga e publique uma nova.';
  end if;
  return new;
end;
$$;

create trigger t05_curada_so_encerra before update on public.vagas
  for each row execute function privado.vaga_curada_so_encerra();

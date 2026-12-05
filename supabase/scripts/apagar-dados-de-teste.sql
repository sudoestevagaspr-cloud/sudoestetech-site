-- =====================================================================
-- Apagar as empresas de teste (Fase 3)
-- =====================================================================
--
-- Apaga tudo o que as empresas de teste criaram: pré-cadastros, empresa,
-- login, vagas, números das vagas, reports e tentativas além do limite.
-- Só mexe nos CNPJs de teste da última linha, que começam com "TESTE"
-- (formato novo, com letras, que nenhuma empresa de verdade tem).
--
-- Como usar: cole tudo no SQL Editor do Supabase e clique em Run. O
-- resultado mostra quantos registros saíram de cada tabela.
--
-- Por que apagar, se o sistema nunca apaga vagas? Porque estas não são
-- vagas de verdade: são do teste, e não devem ficar no histórico nem nas
-- contas do site. Quem apaga é você, no SQL Editor; o site continua sem
-- nenhum jeito de apagar vaga.
--
-- Logos: o Supabase não deixa apagar arquivos pelo SQL. Se sobrar algum
-- logo de teste, a última linha do resultado diz onde ele está; apague em
-- Storage > logos. (A exclusão de conta pelo painel já apaga o logo.)
--
-- A função é temporária (pg_temp): nada dela fica no banco.
-- =====================================================================

create or replace function pg_temp.apagar_dados_de_teste(cnpjs text[])
returns table (o_que text, quantos bigint)
language plpgsql
as $$
declare
  empresas_teste uuid[];
  logins_teste uuid[];
  emails_teste text[];
  n bigint;
begin
  if exists (select 1 from unnest(cnpjs) c where c !~ '^TESTE') then
    raise exception 'Este comando só apaga CNPJs de teste (que começam com TESTE).';
  end if;

  select coalesce(array_agg(e.id), '{}') into empresas_teste
    from public.empresas e where e.cnpj = any (cnpjs);
  select coalesce(array_agg(u.id), '{}') into logins_teste
    from public.usuarios u where u.empresa_id = any (empresas_teste);
  select coalesce(array_agg(distinct lower(p.email)), '{}') into emails_teste
    from public.pedidos_cadastro p where p.cnpj = any (cnpjs) and p.email is not null;

  delete from public.metricas_vaga_dia m
   using public.vagas v
   where v.id = m.vaga_id and v.empresa_id = any (empresas_teste);
  get diagnostics n = row_count;
  o_que := 'números das vagas (dias)'; quantos := n; return next;

  delete from public.reports r
   using public.vagas v
   where v.id = r.vaga_id and v.empresa_id = any (empresas_teste);
  get diagnostics n = row_count;
  o_que := 'reports'; quantos := n; return next;

  delete from public.limite_atingido l where l.empresa_id = any (empresas_teste);
  get diagnostics n = row_count;
  o_que := 'tentativas além do limite'; quantos := n; return next;

  delete from public.liberacoes_limite l where l.empresa_id = any (empresas_teste);
  get diagnostics n = row_count;
  o_que := 'liberações de limite'; quantos := n; return next;

  delete from public.vagas v where v.empresa_id = any (empresas_teste);
  get diagnostics n = row_count;
  o_que := 'vagas'; quantos := n; return next;

  delete from public.pedidos_cadastro p where p.cnpj = any (cnpjs);
  get diagnostics n = row_count;
  o_que := 'pré-cadastros'; quantos := n; return next;

  -- Apagar o login também apaga a linha dele em usuarios. Entram também os
  -- convites que não chegaram a ser ligados a uma empresa (o teste parou
  -- entre o convite e a aprovação): login sem linha em usuarios, com o
  -- e-mail de um pré-cadastro de teste.
  delete from auth.users u
   where u.id = any (logins_teste)
      or (lower(u.email) = any (emails_teste)
          and not exists (select 1 from public.usuarios x where x.id = u.id));
  get diagnostics n = row_count;
  o_que := 'logins'; quantos := n; return next;

  delete from public.empresas e where e.id = any (empresas_teste);
  get diagnostics n = row_count;
  o_que := 'empresas'; quantos := n; return next;

  select count(*) into n
    from storage.objects o
   where o.bucket_id = 'logos' and split_part(o.name, '/', 1) = any (empresas_teste::text[]);
  o_que := case when n = 0 then 'logos que sobraram no Storage'
                else 'logos que sobraram no Storage: apague em Storage > logos, nas pastas '
                     || array_to_string(empresas_teste, ', ') end;
  quantos := n;
  return next;
end;
$$;

select * from pg_temp.apagar_dados_de_teste(array['TESTEA00000120', 'TESTEB00000156']);

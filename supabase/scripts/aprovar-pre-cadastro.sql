-- =====================================================================
-- Aprovar um pré-cadastro à mão (Fase 3)
-- =====================================================================
--
-- Até o painel do admin (Fase 4), a aprovação é feita assim:
--
--   1. No Supabase, convide o e-mail do pré-cadastro em Authentication >
--      Users > Add user > Send invitation. O e-mail com o link para criar
--      a senha sai na hora.
--   2. Troque o e-mail na última linha deste arquivo, cole tudo no SQL
--      Editor e clique em Run.
--
-- O comando cria a empresa com os dados do pré-cadastro, marca o pedido
-- como aprovado e liga o login à empresa. O resultado mostra a empresa.
-- Se o link do convite for usado antes deste comando, o painel avisa que
-- o login ainda não está ligado a uma empresa; é só rodar o comando.
--
-- Empresa que já existe (de vagas curadas): ponha o id dela como segundo
-- valor na última linha, por exemplo:
--   select * from pg_temp.aprovar_pre_cadastro('rh@empresa.com.br', '<id da empresa>');
-- Aí o pedido e o login são ligados a ela, e as vagas antigas aparecem no
-- painel da empresa (ela pode encerrar e duplicar essas vagas).
--
-- Nada aqui fica salvo no banco: a função é temporária (pg_temp) e some
-- quando o SQL Editor termina.
-- =====================================================================

create or replace function pg_temp.aprovar_pre_cadastro(email_do_pedido text, empresa_existente uuid default null)
returns table (empresa_aprovada text, cnpj_da_empresa text, login_da_empresa text, resultado text)
language plpgsql
as $$
declare
  pedido public.pedidos_cadastro;
  id_login uuid;
  id_empresa uuid;
begin
  select p.* into pedido
    from public.pedidos_cadastro p
   where p.email = lower(trim(email_do_pedido))
     and p.status = 'pendente'
   order by p.criado_em desc
   limit 1;
  if not found then
    raise exception 'Nenhum pré-cadastro pendente com o e-mail %.', email_do_pedido
      using hint = 'Confira se é o mesmo e-mail do pré-cadastro e se o pedido já não foi aprovado.';
  end if;

  select u.id into id_login from auth.users u where lower(u.email) = lower(trim(email_do_pedido));
  if id_login is null then
    raise exception 'O e-mail % ainda não foi convidado.', email_do_pedido
      using hint = 'Convide em Authentication > Users > Add user > Send invitation e rode este comando de novo.';
  end if;

  if empresa_existente is null then
    insert into public.empresas (nome_fantasia, razao_social, cnpj, email_contato, telefone)
    values (pedido.nome_fantasia, pedido.razao_social, pedido.cnpj, pedido.email, pedido.telefone)
    returning id into id_empresa;
  else
    update public.empresas e
       set razao_social = pedido.razao_social,
           cnpj = pedido.cnpj,
           email_contato = pedido.email,
           telefone = pedido.telefone
     where e.id = empresa_existente
       and e.status = 'ativa'
    returning e.id into id_empresa;
    if id_empresa is null then
      raise exception 'Empresa % não encontrada, ou não está ativa.', empresa_existente;
    end if;
  end if;

  update public.pedidos_cadastro p
     set status = 'aprovado', empresa_id = id_empresa, avaliado_em = now()
   where p.id = pedido.id;

  insert into public.usuarios (id, papel, empresa_id) values (id_login, 'empresa', id_empresa);

  return query
    select e.nome_fantasia, e.cnpj, u.email::text, 'Aprovada: o login já entra no painel.'
      from public.empresas e, auth.users u
     where e.id = id_empresa and u.id = id_login;
end;
$$;

select * from pg_temp.aprovar_pre_cadastro('TROQUE-PELO-EMAIL@exemplo.com.br');

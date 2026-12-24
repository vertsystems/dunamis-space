-- ============================================================
-- Segurança: conta logada não basta, precisa ser da equipe
--
-- Em 24/12/2026 o cadastro de contas do Supabase estava aberto: qualquer pessoa
-- criava um login com o próprio e-mail, direto na API. Com ele, lia e apagava os
-- pagamentos do Pag's Up (política `using (true)`) e podia se inserir em
-- colaboradores como social_media, ganhando as permissões do cargo.
-- Não houve invasão: as 5 contas eram da equipe.
--
-- O que muda:
--   1. auth.users só aceita e-mail @dunamiscompany.com.br ou já cadastrado em
--      Equipe. Pessoa de fora: cadastrar em Equipe ANTES de criar o login.
--   2. Ninguém se cadastra sozinho em colaboradores.
--   3. Tabelas com `using (true)` passam a olhar o módulo, ou, nas que são de
--      todo mundo (Organyze, rotina), se a pessoa é da equipe ativa.
--   4. Arquivos (pagsup-docs, clientes, sos): gravar e apagar pede o módulo.
--
-- Não mexe em nenhum dado. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0121_fechar_a_quem_nao_e_da_equipe.sql
--
-- Para desfazer só a trava de contas novas:
--   drop trigger if exists somente_equipe_trg on auth.users;
-- Para desfazer as regras de uma tabela (reabre a qualquer conta logada):
--   drop policy if exists <tabela>_eq_<sel|ins|upd|del> on public.<tabela>;
--   create policy auth_all on public.<tabela> for all to authenticated using (true) with check (true);
-- Para desfazer as de colaboradores:
--   recriar colaboradores_sel com using (true) e colaboradores_ins com
--   (tem_permissao('equipe','editar') or email = auth.jwt() ->> 'email')
-- ============================================================

begin;
set local lock_timeout = '5s';

create or replace function public.equipe_ativa()
returns boolean
language sql stable security definer set search_path to 'public'
as $$
	select exists (
		select 1 from public.colaboradores
		where id = public.colaborador_atual() and ativo
	);
$$;
revoke all on function public.equipe_ativa() from public, anon;
grant execute on function public.equipe_ativa() to authenticated, service_role;

-- 1. Conta nova
create or replace function public.somente_equipe()
returns trigger
language plpgsql security definer set search_path to 'public'
as $$
begin
	if lower(coalesce(new.email, '')) like '%@dunamiscompany.com.br'
		or exists (
			select 1 from public.colaboradores c
			where c.ativo and lower(c.email) = lower(new.email)
		) then
		return new;
	end if;
	raise exception 'Conta não autorizada: cadastre a pessoa em Equipe antes de criar o login.'
		using errcode = '42501';
end;
$$;
revoke all on function public.somente_equipe() from public, anon, authenticated;

drop trigger if exists somente_equipe_trg on auth.users;
create trigger somente_equipe_trg before insert or update of email on auth.users
	for each row execute function public.somente_equipe();

-- 2. Colaboradores
drop policy if exists colaboradores_sel on public.colaboradores;
create policy colaboradores_sel on public.colaboradores for select to authenticated
	using ((select public.equipe_ativa()) or id = (select public.colaborador_atual()));
drop policy if exists colaboradores_ins on public.colaboradores;
create policy colaboradores_ins on public.colaboradores for insert to authenticated
	with check ((select public.tem_permissao('equipe', 'editar')));

-- 3a. Tabelas governadas por um módulo
do $$
declare r record;
begin
	for r in select * from (values
		('pagsup_pagamentos', 'pagsup', 'auth_all'),
		('aprovacoes', 'conteudo', 'auth_all'),
		('jobs', 'administrativo', 'jobs_authenticated_all')
	) as t(tabela, modulo, antiga) loop
		execute format('drop policy if exists %I on public.%I', r.antiga, r.tabela);
		execute format('drop policy if exists %I on public.%I', r.tabela || '_eq_sel', r.tabela);
		execute format('drop policy if exists %I on public.%I', r.tabela || '_eq_ins', r.tabela);
		execute format('drop policy if exists %I on public.%I', r.tabela || '_eq_upd', r.tabela);
		execute format('drop policy if exists %I on public.%I', r.tabela || '_eq_del', r.tabela);
		execute format('create policy %I on public.%I for select to authenticated using ((select public.tem_permissao(%L, ''ver'')))',
			r.tabela || '_eq_sel', r.tabela, r.modulo);
		execute format('create policy %I on public.%I for insert to authenticated with check ((select public.tem_permissao(%L, ''editar'')))',
			r.tabela || '_eq_ins', r.tabela, r.modulo);
		execute format('create policy %I on public.%I for update to authenticated using ((select public.tem_permissao(%L, ''editar''))) with check ((select public.tem_permissao(%L, ''editar'')))',
			r.tabela || '_eq_upd', r.tabela, r.modulo, r.modulo);
		execute format('create policy %I on public.%I for delete to authenticated using ((select public.tem_permissao(%L, ''excluir'')))',
			r.tabela || '_eq_del', r.tabela, r.modulo);
	end loop;
end $$;

-- 3b. Organyze: a equipe inteira usa e vê o de todos, como já era
do $$
declare t text;
begin
	foreach t in array array['organyze_tarefas', 'organyze_metas', 'organyze_habitos'] loop
		execute format('drop policy if exists %I on public.%I', t || '_select', t);
		execute format('drop policy if exists %I on public.%I', t || '_insert', t);
		execute format('drop policy if exists %I on public.%I', t || '_update', t);
		execute format('drop policy if exists %I on public.%I', t || '_delete', t);
		execute format('create policy %I on public.%I for select to authenticated using ((select public.equipe_ativa()))', t || '_select', t);
		execute format('create policy %I on public.%I for insert to authenticated with check ((select public.equipe_ativa()))', t || '_insert', t);
		execute format('create policy %I on public.%I for update to authenticated using ((select public.equipe_ativa())) with check ((select public.equipe_ativa()))', t || '_update', t);
		execute format('create policy %I on public.%I for delete to authenticated using ((select public.equipe_ativa()))', t || '_delete', t);
	end loop;
end $$;

-- 3c. Rotina do Meu Dia: todos leem, só ceo/admin mudam os itens (a tela já
-- exigia isso), e cada um marca só o próprio dia
drop policy if exists auth_all on public.rotina_itens;
drop policy if exists rotina_itens_eq_sel on public.rotina_itens;
create policy rotina_itens_eq_sel on public.rotina_itens for select to authenticated
	using ((select public.equipe_ativa()));
drop policy if exists rotina_itens_eq_gestor on public.rotina_itens;
create policy rotina_itens_eq_gestor on public.rotina_itens for all to authenticated
	using ((select public.tem_permissao('permissoes', 'editar')))
	with check ((select public.tem_permissao('permissoes', 'editar')));

drop policy if exists auth_all on public.rotina_conclusoes;
drop policy if exists rotina_conclusoes_eq_sel on public.rotina_conclusoes;
create policy rotina_conclusoes_eq_sel on public.rotina_conclusoes for select to authenticated
	using ((select public.equipe_ativa()));
drop policy if exists rotina_conclusoes_eq_ins on public.rotina_conclusoes;
create policy rotina_conclusoes_eq_ins on public.rotina_conclusoes for insert to authenticated
	with check ((select public.equipe_ativa()) and colaborador_id = (select public.colaborador_atual()));
drop policy if exists rotina_conclusoes_eq_del on public.rotina_conclusoes;
create policy rotina_conclusoes_eq_del on public.rotina_conclusoes for delete to authenticated
	using ((select public.equipe_ativa()) and colaborador_id = (select public.colaborador_atual()));

-- 3d. Comentários: vê quem vê a tela onde o comentário está; escreve em nome próprio
drop policy if exists auth_all on public.comentarios;
drop policy if exists comentarios_eq_sel on public.comentarios;
create policy comentarios_eq_sel on public.comentarios for select to authenticated using (
	(entidade_tipo = 'cliente' and (select public.tem_permissao('clientes', 'ver')))
	or (entidade_tipo = 'projeto' and (select public.tem_permissao('projetos', 'ver')))
	or (entidade_tipo = 'conteudo' and (select public.tem_permissao('conteudo', 'ver'))));
drop policy if exists comentarios_eq_ins on public.comentarios;
create policy comentarios_eq_ins on public.comentarios for insert to authenticated with check (
	colaborador_id = (select public.colaborador_atual())
	and ((entidade_tipo = 'cliente' and (select public.tem_permissao('clientes', 'ver')))
		or (entidade_tipo = 'projeto' and (select public.tem_permissao('projetos', 'ver')))
		or (entidade_tipo = 'conteudo' and (select public.tem_permissao('conteudo', 'ver')))));
drop policy if exists comentarios_eq_del on public.comentarios;
create policy comentarios_eq_del on public.comentarios for delete to authenticated using (
	(select public.equipe_ativa()) and colaborador_id = (select public.colaborador_atual()));

-- 3e. Notificações: cada um lê as suas
drop policy if exists auth_all on public.notificacoes;
drop policy if exists notificacoes_eq_sel on public.notificacoes;
create policy notificacoes_eq_sel on public.notificacoes for select to authenticated
	using (colaborador_id = (select public.colaborador_atual()));
drop policy if exists notificacoes_eq_upd on public.notificacoes;
create policy notificacoes_eq_upd on public.notificacoes for update to authenticated
	using (colaborador_id = (select public.colaborador_atual()))
	with check (colaborador_id = (select public.colaborador_atual()));
drop policy if exists notificacoes_eq_del on public.notificacoes;
create policy notificacoes_eq_del on public.notificacoes for delete to authenticated
	using (colaborador_id = (select public.colaborador_atual()));
drop policy if exists notificacoes_eq_ins on public.notificacoes;
create policy notificacoes_eq_ins on public.notificacoes for insert to authenticated
	with check ((select public.equipe_ativa()));

-- 4. Arquivos. A leitura pública dos buckets não muda.
do $$
declare r record;
begin
	for r in select * from (values
		('pagsup_docs', 'pagsup-docs', 'pagsup'),
		('clientes_logo', 'clientes', 'clientes'),
		('sos_imagem', 'sos', 'sos')
	) as t(prefixo, bucket, modulo) loop
		execute format('drop policy if exists %I on storage.objects', r.prefixo || '_escrita');
		execute format('drop policy if exists %I on storage.objects', r.prefixo || '_update');
		execute format('drop policy if exists %I on storage.objects', r.prefixo || '_remocao');
		execute format('create policy %I on storage.objects for insert to authenticated with check (bucket_id = %L and (select public.tem_permissao(%L, ''editar'')))',
			r.prefixo || '_escrita', r.bucket, r.modulo);
		execute format('create policy %I on storage.objects for update to authenticated using (bucket_id = %L and (select public.tem_permissao(%L, ''editar''))) with check (bucket_id = %L and (select public.tem_permissao(%L, ''editar'')))',
			r.prefixo || '_update', r.bucket, r.modulo, r.bucket, r.modulo);
		execute format('create policy %I on storage.objects for delete to authenticated using (bucket_id = %L and (select public.tem_permissao(%L, ''editar'')))',
			r.prefixo || '_remocao', r.bucket, r.modulo);
	end loop;
end $$;
drop policy if exists pagsup_docs_leitura on storage.objects;
create policy pagsup_docs_leitura on storage.objects for select to authenticated
	using (bucket_id = 'pagsup-docs' and (select public.tem_permissao('pagsup', 'ver')));

commit;

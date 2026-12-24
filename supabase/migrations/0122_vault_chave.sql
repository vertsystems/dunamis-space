-- ============================================================
-- Vault: chave de 4 dígitos, válida por 7 dias em cada aparelho
--
-- Pedido do Bruno em 24/12/2026: a senha da conta deixa de bastar para abrir o
-- cofre. Uma chave só, da direção. Quem acerta libera a SESSÃO de login em que
-- está (o session_id do token) por 7 dias; outro aparelho, ou um login novo,
-- pede a chave de novo.
--
-- A trava é uma política RESTRITIVA em cliente_vault: soma-se às da 0116, que
-- continuam dizendo quem vê o quê. Sem chave criada, o cofre fica fechado.
--
-- Erros são contados por pessoa: a cada 5, trava 15 min, depois 1 h, depois 24 h.
--
-- Esqueceu a chave (apaga a chave e as liberações; nenhum acesso é perdido, e a
-- direção cria outra na tela):
--   delete from public.vault_chave; delete from public.vault_liberacoes;
--   delete from public.vault_tentativas;
--
-- Não mexe em nenhum dado. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0122_vault_chave.sql
--
-- Para desfazer (o cofre volta a abrir só com o login):
--   drop policy if exists cliente_vault_chave on public.cliente_vault;
-- ============================================================

begin;
set local lock_timeout = '5s';

create table if not exists public.vault_chave (
	id boolean primary key default true check (id),
	hash text not null,
	criada_por uuid,
	atualizada_em timestamptz not null default now()
);
create table if not exists public.vault_liberacoes (
	session_id uuid primary key,
	user_id uuid not null,
	aberta_em timestamptz not null default now(),
	ate timestamptz not null
);
create table if not exists public.vault_tentativas (
	user_id uuid primary key,
	erros integer not null default 0,
	travado_ate timestamptz
);

-- Só as funções abaixo tocam nestas tabelas.
alter table public.vault_chave enable row level security;
alter table public.vault_liberacoes enable row level security;
alter table public.vault_tentativas enable row level security;
revoke all on public.vault_chave, public.vault_liberacoes, public.vault_tentativas from public, anon, authenticated;

create or replace function public.vault_sessao()
returns uuid language sql stable set search_path to 'public'
as $$ select nullif(auth.jwt() ->> 'session_id', '')::uuid $$;

create or replace function public.vault_liberado()
returns boolean language sql stable security definer set search_path to 'public'
as $$
	select exists (
		select 1 from public.vault_liberacoes
		where session_id = public.vault_sessao() and user_id = auth.uid() and ate > now()
	);
$$;

create or replace function public.vault_estado()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
	if not public.tem_permissao('vault', 'ver') then
		raise exception 'Sem permissão para o Vault.' using errcode = '42501';
	end if;
	return jsonb_build_object(
		'criada', exists (select 1 from public.vault_chave),
		'liberado', public.vault_liberado(),
		'ate', (select ate from public.vault_liberacoes
			where session_id = public.vault_sessao() and user_id = auth.uid() and ate > now()),
		'travado_ate', (select travado_ate from public.vault_tentativas
			where user_id = auth.uid() and travado_ate > now()),
		'direcao', public.vault_direcao(false)
	);
end $$;

-- Recusa o que se adivinha primeiro. Devolve null quando a chave serve.
create or replace function public.vault_chave_problema(p_chave text)
returns text language sql immutable set search_path to 'public'
as $$
	select case
		when coalesce(p_chave, '') !~ '^[0-9]{4}$' then 'formato'
		when p_chave ~ '^(.)\1{3}$' or p_chave ~ '^(..)\1$' then 'obvia'
		when '01234567890' like '%' || p_chave || '%' or '09876543210' like '%' || p_chave || '%' then 'obvia'
		when p_chave ~ '^(19|20)' then 'obvia'
	end;
$$;

create or replace function public.vault_libera_sessao()
returns timestamptz language plpgsql security definer set search_path to 'public'
as $$
declare v_ate timestamptz := now() + interval '7 days';
begin
	delete from public.vault_liberacoes where ate <= now();
	insert into public.vault_liberacoes (session_id, user_id, ate)
	values (public.vault_sessao(), auth.uid(), v_ate)
	on conflict (session_id) do update set user_id = excluded.user_id, aberta_em = now(), ate = excluded.ate;
	return v_ate;
end $$;

-- Confere a chave contando os erros. A linha da pessoa fica presa durante a
-- conferência, para tentativas em paralelo não furarem o limite. O erro VOLTA
-- como resposta: um raise desfaria a contagem.
create or replace function public.vault_confere(p_chave text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions'
as $$
declare
	t public.vault_tentativas%rowtype;
	v_hash text;
begin
	insert into public.vault_tentativas (user_id) values (auth.uid()) on conflict do nothing;
	select * into t from public.vault_tentativas where user_id = auth.uid() for update;
	if t.travado_ate > now() then
		return jsonb_build_object('erro', 'travado', 'travado_ate', t.travado_ate);
	end if;
	select hash into v_hash from public.vault_chave;
	if v_hash is null then
		return jsonb_build_object('erro', 'sem_chave');
	end if;
	if extensions.crypt(coalesce(p_chave, ''), v_hash) = v_hash then
		update public.vault_tentativas set erros = 0, travado_ate = null where user_id = auth.uid();
		return '{}'::jsonb;
	end if;
	update public.vault_tentativas
		set erros = erros + 1,
			travado_ate = case when (erros + 1) % 5 <> 0 then null
				when erros + 1 = 5 then now() + interval '15 minutes'
				when erros + 1 = 10 then now() + interval '1 hour'
				else now() + interval '24 hours' end
		where user_id = auth.uid()
		returning * into t;
	if t.travado_ate is not null then
		return jsonb_build_object('erro', 'travado', 'travado_ate', t.travado_ate);
	end if;
	return jsonb_build_object('erro', 'errada', 'restam', 5 - t.erros % 5);
end $$;

create or replace function public.vault_criar_chave(p_chave text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions'
as $$
declare v_problema text := public.vault_chave_problema(p_chave);
begin
	if not public.vault_direcao(false) then
		raise exception 'Só a direção cria a chave do Vault.' using errcode = '42501';
	end if;
	if public.vault_sessao() is null then return jsonb_build_object('erro', 'sessao'); end if;
	if v_problema is not null then return jsonb_build_object('erro', v_problema); end if;
	insert into public.vault_chave (hash, criada_por)
	values (extensions.crypt(p_chave, extensions.gen_salt('bf', 10)), auth.uid())
	on conflict (id) do nothing;
	if not found then return jsonb_build_object('erro', 'ja_existe'); end if;
	return jsonb_build_object('ate', public.vault_libera_sessao());
end $$;

create or replace function public.vault_abrir(p_chave text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare r jsonb;
begin
	if not public.tem_permissao('vault', 'ver') then
		raise exception 'Sem permissão para o Vault.' using errcode = '42501';
	end if;
	if public.vault_sessao() is null then return jsonb_build_object('erro', 'sessao'); end if;
	r := public.vault_confere(p_chave);
	if r ? 'erro' then return r; end if;
	return jsonb_build_object('ate', public.vault_libera_sessao());
end $$;

-- Trocar exige a chave atual e fecha o cofre em todos os outros aparelhos.
create or replace function public.vault_trocar_chave(p_atual text, p_nova text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions'
as $$
declare r jsonb; v_problema text := public.vault_chave_problema(p_nova);
begin
	if not public.vault_direcao(false) then
		raise exception 'Só a direção troca a chave do Vault.' using errcode = '42501';
	end if;
	if public.vault_sessao() is null then return jsonb_build_object('erro', 'sessao'); end if;
	if v_problema is not null then return jsonb_build_object('erro', v_problema); end if;
	r := public.vault_confere(p_atual);
	if r ? 'erro' then return r; end if;
	update public.vault_chave
		set hash = extensions.crypt(p_nova, extensions.gen_salt('bf', 10)), criada_por = auth.uid(), atualizada_em = now()
		where id;
	delete from public.vault_liberacoes where true;
	return jsonb_build_object('ate', public.vault_libera_sessao());
end $$;

create or replace function public.vault_trancar()
returns void language sql security definer set search_path to 'public'
as $$ delete from public.vault_liberacoes where session_id = public.vault_sessao() and user_id = auth.uid() $$;

-- As internas não são chamadas pela API: vault_libera_sessao abriria sem chave.
revoke all on function public.vault_libera_sessao(), public.vault_confere(text), public.vault_chave_problema(text)
	from public, anon, authenticated;
revoke all on function public.vault_sessao(), public.vault_liberado(), public.vault_estado(), public.vault_criar_chave(text),
	public.vault_abrir(text), public.vault_trocar_chave(text, text), public.vault_trancar() from public, anon;
grant execute on function public.vault_sessao(), public.vault_liberado(), public.vault_estado(), public.vault_criar_chave(text),
	public.vault_abrir(text), public.vault_trocar_chave(text, text), public.vault_trancar() to authenticated;

drop policy if exists cliente_vault_chave on public.cliente_vault;
create policy cliente_vault_chave on public.cliente_vault as restrictive for all to authenticated
	using ((select public.vault_liberado()))
	with check ((select public.vault_liberado()));

-- A API passa a enxergar as funções novas na hora.
notify pgrst, 'reload schema';

commit;

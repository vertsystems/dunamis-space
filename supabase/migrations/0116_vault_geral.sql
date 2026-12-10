-- ============================================================
-- Vault (ferramenta em /dtools/vault): o cofre deixa de ser só do cliente
--
-- Até aqui o cofre vivia dentro da área de cada cliente (0051). O Bruno pediu, em
-- 09/12/2026, uma ferramenta única para guardar e achar qualquer acesso, escolhendo
-- de quem ele é: de um cliente, de um projeto ou de uma pessoa (ele e a Aline).
--
-- A tabela continua sendo a mesma (cliente_vault), para o cofre da área do cliente
-- e a ferramenta nova mostrarem o mesmo dado. O que entra:
--   1. Dono: escopo ('cliente', 'projeto' ou 'pessoa') e as colunas projeto_id e
--      pessoa_id. O cliente_id deixa de ser obrigatório, e uma regra garante que
--      cada acesso tem um dono só, do tipo que o escopo diz.
--   2. Campos que a planilha "Acessos e Senhas" tinha e o cofre não: entra_por
--      (conta que dá entrada, quando não há senha própria), dois_fatores,
--      recuperacao e situacao ('ativo', 'conferir', 'arquivado').
--   3. restrito: acesso de cliente que só a direção vê (banco, certificado).
--   4. Quem vê o quê:
--        cliente  -> quem tem o módulo 'vault' (como já era), menos o restrito
--        restrito -> direção (ceo, admin ou super-admin)
--        projeto  -> direção
--        pessoa   -> só ceo (o Bruno e a Aline veem os dois; mais ninguém)
--
-- As 20 linhas que já existem ficam como estão: nascem com escopo 'cliente',
-- situação 'ativo' e sem restrição, que é o que elas já eram.
--
-- Só acrescenta. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0116_vault_geral.sql
--
-- Para desfazer (antes, apagar ou mover os acessos de projeto e de pessoa: eles
-- não têm cliente, e o cliente_id não volta a ser obrigatório com eles lá):
--   drop policy if exists cliente_vault_perm_sel on public.cliente_vault;
--   drop policy if exists cliente_vault_perm_ins on public.cliente_vault;
--   drop policy if exists cliente_vault_perm_upd on public.cliente_vault;
--   drop policy if exists cliente_vault_perm_del on public.cliente_vault;
--   -- recriar as quatro policies da 0051 (só tem_permissao('vault', ...))
--   alter table public.cliente_vault drop constraint if exists cliente_vault_dono_chk;
--   alter table public.cliente_vault drop constraint if exists cliente_vault_escopo_chk;
--   alter table public.cliente_vault drop constraint if exists cliente_vault_situacao_chk;
--   drop index if exists public.idx_cliente_vault_projeto;
--   drop index if exists public.idx_cliente_vault_pessoa;
--   alter table public.cliente_vault
--     drop column if exists escopo, drop column if exists projeto_id,
--     drop column if exists pessoa_id, drop column if exists entra_por,
--     drop column if exists dois_fatores, drop column if exists recuperacao,
--     drop column if exists situacao, drop column if exists restrito;
--   alter table public.cliente_vault alter column cliente_id set not null;
--   drop function if exists public.vault_direcao(boolean);
-- ============================================================

-- ---------- 1. Dono e campos novos ----------
alter table public.cliente_vault alter column cliente_id drop not null;

alter table public.cliente_vault
	add column if not exists escopo text not null default 'cliente',
	add column if not exists projeto_id uuid references public.projetos (id) on delete cascade,
	add column if not exists pessoa_id uuid references public.colaboradores (id) on delete cascade,
	add column if not exists entra_por text,
	add column if not exists dois_fatores text,
	add column if not exists recuperacao text,
	add column if not exists situacao text not null default 'ativo',
	add column if not exists restrito boolean not null default false;

alter table public.cliente_vault drop constraint if exists cliente_vault_escopo_chk;
alter table public.cliente_vault add constraint cliente_vault_escopo_chk
	check (escopo in ('cliente', 'projeto', 'pessoa'));

alter table public.cliente_vault drop constraint if exists cliente_vault_situacao_chk;
alter table public.cliente_vault add constraint cliente_vault_situacao_chk
	check (situacao in ('ativo', 'conferir', 'arquivado'));

-- Um dono só, e do tipo que o escopo diz.
alter table public.cliente_vault drop constraint if exists cliente_vault_dono_chk;
alter table public.cliente_vault add constraint cliente_vault_dono_chk check (
	(escopo = 'cliente' and cliente_id is not null and projeto_id is null and pessoa_id is null)
	or (escopo = 'projeto' and projeto_id is not null and cliente_id is null and pessoa_id is null)
	or (escopo = 'pessoa' and pessoa_id is not null and cliente_id is null and projeto_id is null)
);

create index if not exists idx_cliente_vault_projeto
	on public.cliente_vault (projeto_id, posicao, titulo)
	where projeto_id is not null;

create index if not exists idx_cliente_vault_pessoa
	on public.cliente_vault (pessoa_id, posicao, titulo)
	where pessoa_id is not null;

comment on column public.cliente_vault.escopo is
	'De quem é o acesso: cliente, projeto ou pessoa. Decide quem pode ver (0116).';
comment on column public.cliente_vault.entra_por is
	'Conta que dá entrada quando o acesso não tem senha própria (ex.: "Google: fulano@gmail.com").';
comment on column public.cliente_vault.restrito is
	'Acesso de cliente que só a direção vê (banco, certificado digital).';
comment on table public.cliente_vault is
	'Cofre de acessos (login/senha) de cliente, projeto e pessoa. Aparece na área do cliente e na ferramenta Vault (/dtools/vault). Quem vê o quê: migration 0116.';

-- ---------- 2. Quem é direção ----------
-- Mesma leitura de cargos da perm_nivel_efetivo (0034): vale a lista `funcoes`
-- quando existe, senão o cargo único. p_so_ceo = true deixa de fora admin e
-- super-admin: é a régua dos acessos pessoais.
create or replace function public.vault_direcao(p_so_ceo boolean default false)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
	select exists (
		select 1
		from public.colaboradores c
		where c.id = public.colaborador_atual()
			and (
				(case when coalesce(array_length(c.funcoes, 1), 0) > 0
					then c.funcoes::text[] else array[c.funcao::text] end)
					&& (case when p_so_ceo then array['ceo'] else array['ceo', 'admin'] end)
				or (not p_so_ceo and coalesce(c.super_admin, false))
			)
	);
$$;

revoke all on function public.vault_direcao(boolean) from public, anon;
grant execute on function public.vault_direcao(boolean) to authenticated;

comment on function public.vault_direcao(boolean) is
	'Vault: a pessoa logada é da direção (ceo, admin ou super-admin)? Com p_so_ceo, só ceo. Usada no RLS do cliente_vault.';

-- ---------- 3. RLS: quem vê o quê ----------
-- Cada ramo é um (select ...) sem coluna da linha: o Postgres calcula uma vez
-- por consulta, e não linha a linha (a regra do CLAUDE.md, medida no DMetric).
do $$
declare pol record;
begin
	for pol in
		select policyname from pg_policies
		where schemaname = 'public' and tablename = 'cliente_vault'
	loop
		execute format('drop policy %I on public.cliente_vault', pol.policyname);
	end loop;
end $$;

alter table public.cliente_vault enable row level security;

create policy cliente_vault_perm_sel on public.cliente_vault
	for select to authenticated using (
		case
			when escopo = 'pessoa' then (select public.vault_direcao(true))
			when escopo = 'projeto' or restrito then (select public.vault_direcao(false))
			else (select public.tem_permissao('vault', 'ver'))
		end
	);

create policy cliente_vault_perm_ins on public.cliente_vault
	for insert to authenticated with check (
		case
			when escopo = 'pessoa' then (select public.vault_direcao(true))
			when escopo = 'projeto' or restrito then (select public.vault_direcao(false))
			else (select public.tem_permissao('vault', 'editar'))
		end
	);

create policy cliente_vault_perm_upd on public.cliente_vault
	for update to authenticated
	using (
		case
			when escopo = 'pessoa' then (select public.vault_direcao(true))
			when escopo = 'projeto' or restrito then (select public.vault_direcao(false))
			else (select public.tem_permissao('vault', 'editar'))
		end
	)
	with check (
		case
			when escopo = 'pessoa' then (select public.vault_direcao(true))
			when escopo = 'projeto' or restrito then (select public.vault_direcao(false))
			else (select public.tem_permissao('vault', 'editar'))
		end
	);

create policy cliente_vault_perm_del on public.cliente_vault
	for delete to authenticated using (
		case
			when escopo = 'pessoa' then (select public.vault_direcao(true))
			when escopo = 'projeto' or restrito then (select public.vault_direcao(false))
			else (select public.tem_permissao('vault', 'excluir'))
		end
	);

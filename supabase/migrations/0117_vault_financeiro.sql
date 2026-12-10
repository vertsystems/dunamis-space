-- ============================================================
-- Vault: bancos, cartões, apps de pagamento e carteiras de cripto
--
-- O Bruno pediu, em 09/12/2026, para trazer também a aba Financeiro da planilha
-- "Acessos e Senhas". Esse dado não entra em texto: agência, conta, número e
-- código do cartão, senhas, Pix e a frase da carteira viajam juntos num JSON
-- criptografado no servidor (AES-256-GCM, variável CHAVE_CRIPTOGRAFIA_VAULT da
-- Vercel) e ficam na coluna `segredos`. Quem tiver só o banco ou um backup não lê.
--
-- O que entra no cliente_vault:
--   1. tipo: 'acesso' (login e senha, o que já existia) ou 'financeiro'.
--   2. titular: nome de quem a conta ou o cartão está (texto livre; não é o dono).
--   3. segredos: o JSON criptografado. Só o servidor grava e abre.
--   4. Três travas: registro financeiro nunca guarda senha em texto; acesso comum
--      nunca usa `segredos`; e financeiro de cliente nasce sempre "só a direção".
--
-- Quem vê cada linha continua sendo a regra da 0116 (dono e restrito).
--
-- Só acrescenta. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0117_vault_financeiro.sql
--
-- Para desfazer (antes, apagar os registros financeiros: sem a coluna eles perdem o conteúdo):
--   alter table public.cliente_vault drop constraint if exists cliente_vault_tipo_chk;
--   alter table public.cliente_vault drop constraint if exists cliente_vault_financeiro_chk;
--   alter table public.cliente_vault
--     drop column if exists tipo, drop column if exists titular, drop column if exists segredos;
-- ============================================================

alter table public.cliente_vault
	add column if not exists tipo text not null default 'acesso',
	add column if not exists titular text,
	add column if not exists segredos text;

alter table public.cliente_vault drop constraint if exists cliente_vault_tipo_chk;
alter table public.cliente_vault add constraint cliente_vault_tipo_chk
	check (tipo in ('acesso', 'financeiro'));

alter table public.cliente_vault drop constraint if exists cliente_vault_financeiro_chk;
alter table public.cliente_vault add constraint cliente_vault_financeiro_chk check (
	case tipo
		when 'financeiro' then senha is null and (escopo <> 'cliente' or restrito)
		else segredos is null
	end
);

comment on column public.cliente_vault.tipo is
	'acesso (login e senha) ou financeiro (banco, cartão, pagamento, carteira). O financeiro guarda o sigilo em `segredos`.';
comment on column public.cliente_vault.titular is
	'Financeiro: em nome de quem está a conta ou o cartão. Texto livre; o dono continua nas colunas de dono.';
comment on column public.cliente_vault.segredos is
	'Financeiro: JSON criptografado no servidor (AES-256-GCM, CHAVE_CRIPTOGRAFIA_VAULT). Nunca vai ao navegador sem passar pela ação que confere a permissão.';

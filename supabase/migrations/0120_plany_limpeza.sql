-- ============================================================
-- Plany: apagar o arquivo da mídia 1 dia depois de publicada
--
-- A mídia de um post publicado ficava no bucket para sempre, e vídeo pesa (até
-- 50 MB cada). O Bruno pediu, em 15/12/2026, a limpeza automática 1 dia depois
-- da publicação ("não duplicamos conteúdos").
--
-- Quem apaga é a faxina diária (/api/plany/faxina), pela regra de
-- src/lib/plany/limpeza.ts. A linha da mídia continua, com a miniatura, para o
-- calendário e o histórico. Esta coluna diz que o arquivo original não existe
-- mais: a tela deixa de apontar para ele e não oferece Duplicar.
--
-- Só acrescenta. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0120_plany_limpeza.sql
--
-- Para desfazer (o arquivo apagado não volta; só a marca some, e a faxina
-- precisa voltar junto, senão ela falha ao gravar a marca):
--   alter table public.plany_midias drop column if exists arquivo_apagado_em;
-- ============================================================

alter table public.plany_midias add column if not exists arquivo_apagado_em timestamptz;

comment on column public.plany_midias.arquivo_apagado_em is
	'Quando a faxina apagou o arquivo original do bucket (1 dia depois de publicado). A miniatura continua.';

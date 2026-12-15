-- ============================================================
-- Pag's Up — PDFs de NF/recibo até 250 KB (eram 70 KB)
--
-- No teto de 70 KB o recibo digitalizado saía sem cor, em quatro tons de cinza
-- e, quando não cabia, em preto e branco puro com a letra serrilhada. O Bruno
-- achou a qualidade ruim e pediu, em 15/12/2026, 250 KB com cor.
--
-- Com 250 KB o app guarda a página em cor a 200 DPI (ver
-- src/lib/pagsup/compactarPdf.ts), e mais NFs cabem como vieram, com o texto
-- intacto. Os PDFs ficam guardados por 3 meses: com uns 100 por trimestre, o
-- bucket passa de ~5 MB para ~20 MB.
--
-- Só o teto do bucket muda; os PDFs já enviados ficam como estão.
--
-- Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0118_pagsup_docs_250kb.sql
--
-- Para desfazer (o LIMITE_DOC do compactarPdf.ts precisa voltar junto, senão o
-- bucket recusa o que o app manda; os PDFs acima de 70 KB já guardados continuam lá):
--   update storage.buckets set file_size_limit = 71680 where id = 'pagsup-docs';
-- ============================================================

update storage.buckets
	set file_size_limit = 256000
	where id = 'pagsup-docs';

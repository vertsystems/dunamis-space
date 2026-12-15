-- ============================================================
-- Plany: gravar vários posts de um envio só
--
-- O Bruno pediu, em 15/12/2026, três coisas no editor do Plany:
--   1. Story aceitar até 10 fotos e vídeos de uma vez;
--   2. Feed ser um campo só (1 foto = post único, várias = carrossel);
--   3. agendar o mesmo conteúdo em vários dias.
--
-- O Instagram publica story um a um, e cada data é uma publicação. Então um envio
-- do editor passa a virar vários posts: um por story e um por data. A conta de
-- quais posts nascem é do aplicativo (src/lib/plany/lote.ts); esta função só
-- grava a lista inteira numa transação: ou entram todos, ou nenhum.
--
-- Cada item passa por plany_salvar_post, com as mesmas travas e o mesmo histórico
-- de sempre. O primeiro item atualiza o post aberto (p_id), quando é edição; os
-- outros nascem novos. As tabelas não mudam.
--
-- "Publicar agora" com vários stories: o primeiro sai na hora e cada um dos
-- seguintes um minuto depois (atraso_min). O robô publica junto tudo o que está
-- na hora, então é o minuto de diferença que garante a ordem.
--
-- Arquivos a apagar do bucket: a lista é refeita no fim. Um arquivo que saiu do
-- post aberto pode ter entrado num dos posts novos do mesmo envio (trocar a ordem
-- dos stories numa edição), e aí ele não pode ser apagado.
--
-- Só acrescenta. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0119_plany_lote.sql
--
-- Para desfazer (o aplicativo precisa voltar junto: a ação "salvar" chama esta função):
--   drop function if exists public.plany_salvar_lote(uuid, text, jsonb);
-- ============================================================

create or replace function public.plany_salvar_lote(p_id uuid, p_acao text, p_itens jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
	v_total integer;
	v_item jsonb;
	v_n integer := 0;
	v_r jsonb;
	v_id uuid;
	v_ids uuid[] := '{}';
	v_saiu text[] := '{}';
	v_apagar text[];
	v_atraso integer;
begin
	if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
		raise exception 'PLANY: Nada para gravar.';
	end if;
	v_total := jsonb_array_length(p_itens);
	if v_total > 200 then
		raise exception 'PLANY: São % posts de uma vez. O limite é 200: diminua as datas ou as mídias.', v_total;
	end if;

	for v_item in
		select t.item from jsonb_array_elements(p_itens) with ordinality as t(item, posicao) order by t.posicao
	loop
		v_r := public.plany_salvar_post(case when v_n = 0 then p_id end, p_acao, v_item -> 'post', v_item -> 'midias');
		v_id := (v_r ->> 'id')::uuid;
		v_ids := v_ids || v_id;
		v_saiu := v_saiu || array(select jsonb_array_elements_text(coalesce(v_r -> 'apagar', '[]'::jsonb)));

		-- "Publicar agora": plany_salvar_post marca todos para agora; os seguintes da
		-- fila de stories ficam um minuto um depois do outro.
		v_atraso := least(greatest(coalesce(nullif(v_item ->> 'atraso_min', '')::integer, 0), 0), 60);
		if p_acao = 'publicar' and v_atraso > 0 then
			update public.plany_posts set agendado_para = now() + make_interval(mins => v_atraso) where id = v_id;
		end if;
		v_n := v_n + 1;
	end loop;

	select coalesce(array_agg(distinct c), '{}') into v_apagar
	from unnest(v_saiu) as c
	where not exists (select 1 from public.plany_midias m where m.caminho_arquivo = c or m.miniatura_caminho = c)
		and not exists (select 1 from public.plany_posts p where p.capa_caminho = c);

	return jsonb_build_object('ids', to_jsonb(v_ids), 'apagar', to_jsonb(v_apagar));
end;
$$;

revoke all on function public.plany_salvar_lote(uuid, text, jsonb) from public, anon;
grant execute on function public.plany_salvar_lote(uuid, text, jsonb) to authenticated;

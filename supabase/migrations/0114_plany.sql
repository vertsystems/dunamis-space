-- ============================================================
-- Plany — agendamento de posts do Instagram (Fase 1: publicação simulada)
--
-- Roteiro do Bruno de 30/11/2026, "Dados que o sistema guarda" e "O robô de
-- publicação". O painel saiu como prévia em 30/11 (dados só no navegador); o
-- Bruno mandou seguir em 02/12/2026. Aqui entra o que faltava:
--
--   1. Quatro tabelas ligadas a clientes: plany_contas, plany_posts,
--      plany_midias e plany_eventos (o histórico). Nenhuma tem campo de senha.
--   2. plany_contas_chaves: a chave do Instagram da Fase 2, criptografada pelo
--      app. RLS ligado e nenhuma regra: só o servidor (service role) lê.
--   3. RLS pelo módulo 'plany' (ver, editar, excluir), sem seed: só ceo e admin
--      até alguém liberar na tela de Permissões.
--      O nome e o logo dos clientes vêm por plany_clientes(), sem abrir o cadastro.
--   4. Quem fez cada ação sai do login (gatilho em plany_eventos): ninguém
--      grava em nome de outra pessoa nem do robô.
--   5. Bucket público plany-midias: o Instagram baixa a mídia por link público
--      (Fase 2). Nome aleatório, só JPEG, MP4 e MOV, até 50 MB por arquivo.
--   6. O robô: o pg_cron roda plany_robo_chamar() a cada minuto. Ela só chama
--      o dspace (/api/plany/robo, pelo pg_net) quando há post na hora ou preso
--      em "Publicando". A rota confere o segredo guardado no Vault, pega os
--      posts com plany_robo_rodada() (um UPDATE ... WHERE status = 'agendado'
--      com SKIP LOCKED: dois robôs juntos nunca pegam o mesmo post) e publica
--      pelo Publicador da conta (o Simulado, na Fase 1).
--   7. Faxina diária do histórico do pg_cron (cron.job_run_details cresce
--      1.440 linhas por dia).
--
-- Idempotente.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0114_plany.sql
--
-- Para desfazer (apaga todos os posts e contas do Plany; perguntar antes):
--   select cron.unschedule('plany-robo');
--   select cron.unschedule('cron-faxina-historico');
--   drop function if exists public.plany_robo_chamar, public.plany_robo_segredo_ok, public.plany_clientes,
--     public.plany_robo_rodada, public.plany_acao, public.plany_salvar_post,
--     public.plany_evento_autor, public.plany_atualizado_em cascade;
--   drop table if exists public.plany_eventos, public.plany_midias, public.plany_posts,
--     public.plany_contas_chaves, public.plany_contas cascade;
--   delete from vault.secrets where name = 'plany_robo_segredo';
--   as políticas plany_midias_* em storage.objects; o bucket plany-midias pela API do
--   Storage (esvaziar antes). pg_cron e pg_net podem ficar ligados.
-- ============================================================

-- ------------------------------------------------------------ 1. Contas

create table if not exists public.plany_contas (
	id uuid primary key default gen_random_uuid(),
	cliente_id uuid not null references public.clientes (id) on delete cascade,
	rede text not null default 'instagram' check (rede in ('instagram')),
	modo text not null default 'simulada' check (modo in ('simulada', 'real')),
	usuario text not null check (usuario ~ '^[A-Za-z0-9._]{1,30}$'),
	nome_exibicao text,
	foto_url text,
	ig_user_id text,
	token_expira_em timestamptz,
	status text not null default 'simulada'
		check (status in ('simulada', 'conectada', 'expirando', 'desconectada', 'erro')),
	ultimo_erro text,
	criado_por uuid references public.colaboradores (id) on delete set null,
	criado_em timestamptz not null default now(),
	atualizado_em timestamptz not null default now(),
	-- o post aponta para (conta, cliente): a conta tem de ser do cliente do post
	unique (id, cliente_id)
);

comment on table public.plany_contas is
	'Plany: contas do Instagram dos clientes. Sem senha, nunca. A chave da Fase 2 fica em plany_contas_chaves.';
comment on column public.plany_contas.modo is 'simulada (Fase 1, publica de mentira) ou real (Fase 2, login oficial).';

create unique index if not exists plany_contas_usuario_unico on public.plany_contas (rede, lower(usuario));
create index if not exists plany_contas_cliente on public.plany_contas (cliente_id);

-- A chave do Instagram (Fase 2). Fica fora de plany_contas para nunca descer ao
-- navegador por engano num select('*'): esta tabela não tem regra de leitura.
create table if not exists public.plany_contas_chaves (
	conta_id uuid primary key references public.plany_contas (id) on delete cascade,
	token_criptografado text not null,
	atualizado_em timestamptz not null default now()
);
comment on table public.plany_contas_chaves is
	'Plany (Fase 2): chave de acesso do Instagram, criptografada pelo app com CHAVE_CRIPTOGRAFIA_TOKENS. Só o servidor lê (RLS sem regra).';

-- ------------------------------------------------------------ 2. Posts

create table if not exists public.plany_posts (
	id uuid primary key default gen_random_uuid(),
	cliente_id uuid not null references public.clientes (id) on delete cascade,
	conta_id uuid not null,
	tipo text not null check (tipo in ('feed_foto', 'carrossel', 'reels', 'story_foto', 'story_video')),
	legenda text not null default '' check (char_length(legenda) <= 2200),
	colaboradores text[] not null default '{}' check (cardinality(colaboradores) <= 3),
	texto_alternativo text check (char_length(texto_alternativo) <= 1000),
	capa_url text,
	capa_caminho text,
	capa_momento_ms integer check (capa_momento_ms >= 0),
	mostrar_no_feed boolean not null default true,
	agendado_para timestamptz,
	status text not null default 'rascunho'
		check (status in ('rascunho', 'agendado', 'publicando', 'publicado', 'erro', 'cancelado')),
	tentativas integer not null default 0,
	proxima_tentativa_em timestamptz,
	publicando_desde timestamptz,
	ig_container_id text,
	ig_media_id text,
	link_publicado text,
	erro_mensagem text,
	erro_tecnico text,
	criado_por uuid references public.colaboradores (id) on delete set null,
	publicado_em timestamptz,
	criado_em timestamptz not null default now(),
	atualizado_em timestamptz not null default now(),
	foreign key (conta_id, cliente_id) references public.plany_contas (id, cliente_id) on delete cascade,
	constraint plany_posts_agendado_tem_hora check (status in ('rascunho', 'cancelado') or agendado_para is not null)
);

comment on table public.plany_posts is
	'Plany: posts. Horários em UTC (a tela mostra Brasília). Só o robô leva de agendado para publicando.';
comment on column public.plany_posts.publicando_desde is
	'Quando o robô pegou o post. Preso há mais de 15 min vira erro: o robô nunca republica sozinho.';
comment on column public.plany_posts.capa_caminho is 'Caminho da capa do Reels no bucket plany-midias.';

-- o robô procura o que chegou na hora
create index if not exists plany_posts_na_fila
	on public.plany_posts ((coalesce(proxima_tentativa_em, agendado_para)))
	where status = 'agendado';
create index if not exists plany_posts_publicando on public.plany_posts (publicando_desde) where status = 'publicando';
create index if not exists plany_posts_erro on public.plany_posts (status) where status = 'erro';
create index if not exists plany_posts_agendado_para on public.plany_posts (agendado_para);
create index if not exists plany_posts_conta on public.plany_posts (conta_id, cliente_id);

-- ------------------------------------------------------------ 3. Mídias

create table if not exists public.plany_midias (
	id uuid primary key default gen_random_uuid(),
	post_id uuid not null references public.plany_posts (id) on delete cascade,
	ordem smallint not null check (ordem between 1 and 10),
	tipo text not null check (tipo in ('imagem', 'video')),
	url_publica text not null,
	caminho_arquivo text not null,
	miniatura_url text,
	miniatura_caminho text,
	largura integer,
	altura integer,
	duracao_seg numeric(8, 1),
	tamanho_bytes bigint,
	formato text,
	criado_em timestamptz not null default now(),
	unique (post_id, ordem)
);

comment on table public.plany_midias is
	'Plany: fotos (JPEG sRGB, convertidas no navegador) e vídeos de cada post, no bucket plany-midias. Um arquivo pode servir a mais de um post (Duplicar).';
comment on column public.plany_midias.miniatura_url is 'Quadro do vídeo em JPEG pequeno, para o calendário e a fila.';

create index if not exists plany_midias_caminho on public.plany_midias (caminho_arquivo);

-- ------------------------------------------------------------ 4. Histórico

create table if not exists public.plany_eventos (
	id uuid primary key default gen_random_uuid(),
	post_id uuid not null references public.plany_posts (id) on delete cascade,
	evento text not null
		check (evento in ('criado', 'editado', 'agendado', 'tentativa', 'publicado', 'erro', 'cancelado')),
	detalhes jsonb not null default '{}'::jsonb,
	usuario_id uuid references public.colaboradores (id) on delete set null,
	-- clock_timestamp: os eventos de uma mesma gravação saem em ordem (now() é um só por transação)
	criado_em timestamptz not null default clock_timestamp()
);

comment on table public.plany_eventos is
	'Plany: a linha do tempo de cada post. usuario_id vazio = o robô.';

create index if not exists plany_eventos_post on public.plany_eventos (post_id, criado_em);

-- ------------------------------------------------------------ 5. Gatilhos

create or replace function public.plany_atualizado_em()
returns trigger
language plpgsql
as $$
begin
	new.atualizado_em := now();
	return new;
end;
$$;

drop trigger if exists plany_contas_atualizado_em on public.plany_contas;
create trigger plany_contas_atualizado_em before update on public.plany_contas
	for each row execute function public.plany_atualizado_em();
drop trigger if exists plany_posts_atualizado_em on public.plany_posts;
create trigger plany_posts_atualizado_em before update on public.plany_posts
	for each row execute function public.plany_atualizado_em();

-- Quem fez: com login, é sempre a própria pessoa (o que vier no insert é
-- ignorado). Sem login (o robô, pela service role), fica vazio.
create or replace function public.plany_evento_autor()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if auth.uid() is not null then
		new.usuario_id := public.colaborador_atual();
	end if;
	return new;
end;
$$;

drop trigger if exists plany_eventos_autor on public.plany_eventos;
create trigger plany_eventos_autor before insert on public.plany_eventos
	for each row execute function public.plany_evento_autor();

-- criado_por também sai do login
create or replace function public.plany_criado_por()
returns trigger
language plpgsql
set search_path = public
as $$
begin
	if auth.uid() is not null then
		new.criado_por := public.colaborador_atual();
	end if;
	return new;
end;
$$;

drop trigger if exists plany_contas_criado_por on public.plany_contas;
create trigger plany_contas_criado_por before insert on public.plany_contas
	for each row execute function public.plany_criado_por();
drop trigger if exists plany_posts_criado_por on public.plany_posts;
create trigger plany_posts_criado_por before insert on public.plany_posts
	for each row execute function public.plany_criado_por();

-- ------------------------------------------------------------ 6. RLS

alter table public.plany_contas enable row level security;
alter table public.plany_contas_chaves enable row level security;
alter table public.plany_posts enable row level security;
alter table public.plany_midias enable row level security;
alter table public.plany_eventos enable row level security;

revoke all on public.plany_contas_chaves from anon, authenticated;

drop policy if exists plany_contas_ver on public.plany_contas;
create policy plany_contas_ver on public.plany_contas
	for select to authenticated using ((select public.tem_permissao('plany', 'ver')));
drop policy if exists plany_contas_criar on public.plany_contas;
create policy plany_contas_criar on public.plany_contas
	for insert to authenticated with check ((select public.tem_permissao('plany', 'editar')));
drop policy if exists plany_contas_editar on public.plany_contas;
create policy plany_contas_editar on public.plany_contas
	for update to authenticated
	using ((select public.tem_permissao('plany', 'editar')))
	with check ((select public.tem_permissao('plany', 'editar')));
drop policy if exists plany_contas_excluir on public.plany_contas;
create policy plany_contas_excluir on public.plany_contas
	for delete to authenticated using ((select public.tem_permissao('plany', 'excluir')));

drop policy if exists plany_posts_ver on public.plany_posts;
create policy plany_posts_ver on public.plany_posts
	for select to authenticated using ((select public.tem_permissao('plany', 'ver')));
drop policy if exists plany_posts_criar on public.plany_posts;
create policy plany_posts_criar on public.plany_posts
	for insert to authenticated with check ((select public.tem_permissao('plany', 'editar')));
drop policy if exists plany_posts_editar on public.plany_posts;
create policy plany_posts_editar on public.plany_posts
	for update to authenticated
	using ((select public.tem_permissao('plany', 'editar')))
	with check ((select public.tem_permissao('plany', 'editar')));
drop policy if exists plany_posts_excluir on public.plany_posts;
create policy plany_posts_excluir on public.plany_posts
	for delete to authenticated using ((select public.tem_permissao('plany', 'excluir')));

drop policy if exists plany_midias_ver on public.plany_midias;
create policy plany_midias_ver on public.plany_midias
	for select to authenticated using ((select public.tem_permissao('plany', 'ver')));
drop policy if exists plany_midias_mexer on public.plany_midias;
create policy plany_midias_mexer on public.plany_midias
	for all to authenticated
	using ((select public.tem_permissao('plany', 'editar')))
	with check ((select public.tem_permissao('plany', 'editar')));

-- o histórico só cresce: ninguém edita nem apaga evento pela API
drop policy if exists plany_eventos_ver on public.plany_eventos;
create policy plany_eventos_ver on public.plany_eventos
	for select to authenticated using ((select public.tem_permissao('plany', 'ver')));
drop policy if exists plany_eventos_criar on public.plany_eventos;
create policy plany_eventos_criar on public.plany_eventos
	for insert to authenticated with check ((select public.tem_permissao('plany', 'editar')));

-- ------------------------------------------------------------ 6b. Clientes para o Plany

-- O Plany precisa do nome e do logo dos clientes, mas quem só tem o Plany liberado não lê a
-- tabela clientes (ela pede 'clientes' ver e guarda CNPJ, contatos e valores). Esta função
-- entrega só id, nome, logo e status, e só para quem vê o Plany.
create or replace function public.plany_clientes()
returns table (id uuid, nome text, logo_url text, status text)
language sql
stable
security definer
set search_path = public
as $$
	select c.id, c.nome, c.logo_url, c.status::text
	from public.clientes c
	where (select public.tem_permissao('plany', 'ver'))
	order by c.nome;
$$;

revoke all on function public.plany_clientes() from public, anon;
grant execute on function public.plany_clientes() to authenticated;

-- ------------------------------------------------------------ 7. Gravar post (tela Criar/Editar)

-- Grava o post e as mídias numa transação só, com o histórico. Roda com o RLS de
-- quem chama (security invoker). O app confere as regras do Instagram antes
-- (src/lib/plany/regras.ts); aqui ficam as travas que não podem falhar:
--   - em "Publicando", "Publicado" ou "Cancelado" a edição está travada (a linha
--     fica presa durante a gravação: o robô espera ou já pegou o post antes);
--   - agendar pede pelo menos 4 min de folga (a tela pede 5);
--   - agendar e publicar pedem mídia.
-- p_acao: 'rascunho', 'agendar' ou 'publicar' (agenda para agora).
-- Devolve { id, apagar: [caminhos no bucket que nenhum post usa mais] }.
create or replace function public.plany_salvar_post(p_id uuid, p_acao text, p_post jsonb, p_midias jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
	v_antigo public.plany_posts;
	v_id uuid;
	v_status text := case when p_acao = 'rascunho' then 'rascunho' else 'agendado' end;
	v_para timestamptz := case when p_acao = 'publicar' then now() else nullif(p_post ->> 'agendado_para', '')::timestamptz end;
	v_campos text[] := '{}';
	v_midias_antes text;
	v_midias_depois text;
	v_caminhos_antes text[];
	v_apagar text[];
begin
	if p_acao not in ('rascunho', 'agendar', 'publicar') then
		raise exception 'PLANY: Ação desconhecida.';
	end if;
	if p_acao = 'agendar' and (v_para is null or v_para < now() + interval '4 minutes') then
		raise exception 'PLANY: Agende com pelo menos 5 minutos de antecedência. Para sair agora, use "Publicar agora".';
	end if;
	if p_acao <> 'rascunho' and jsonb_array_length(coalesce(p_midias, '[]'::jsonb)) = 0 then
		raise exception 'PLANY: Adicione a mídia do post.';
	end if;

	if p_id is null then
		insert into public.plany_posts (
			cliente_id, conta_id, tipo, legenda, colaboradores, texto_alternativo, capa_url, capa_caminho,
			capa_momento_ms, mostrar_no_feed, agendado_para, status
		) values (
			(p_post ->> 'cliente_id')::uuid,
			(p_post ->> 'conta_id')::uuid,
			p_post ->> 'tipo',
			coalesce(p_post ->> 'legenda', ''),
			coalesce(array(select jsonb_array_elements_text(p_post -> 'colaboradores')), '{}'),
			nullif(p_post ->> 'texto_alternativo', ''),
			nullif(p_post ->> 'capa_url', ''),
			nullif(p_post ->> 'capa_caminho', ''),
			nullif(p_post ->> 'capa_momento_ms', '')::integer,
			coalesce((p_post ->> 'mostrar_no_feed')::boolean, true),
			v_para,
			v_status
		)
		returning id into v_id;
	else
		select * into v_antigo from public.plany_posts where id = p_id for update;
		if not found then
			raise exception 'PLANY: Post não encontrado. Ele pode ter sido apagado.';
		end if;
		if v_antigo.status not in ('rascunho', 'agendado', 'erro') then
			raise exception 'PLANY: %', case v_antigo.status
				when 'publicando' then 'O robô começou a publicar este post: a edição ficou travada.'
				when 'publicado' then 'Este post já foi publicado. Para repetir, use Duplicar.'
				else 'Este post foi cancelado. Para usar de novo, use Duplicar.' end;
		end if;
		v_id := p_id;

		if v_antigo.conta_id is distinct from (p_post ->> 'conta_id')::uuid then v_campos := array_append(v_campos, 'conta'); end if;
		if v_antigo.tipo is distinct from p_post ->> 'tipo' then v_campos := array_append(v_campos, 'tipo'); end if;
		if v_antigo.legenda is distinct from coalesce(p_post ->> 'legenda', '') then v_campos := array_append(v_campos, 'legenda'); end if;
		if v_antigo.colaboradores is distinct from coalesce(array(select jsonb_array_elements_text(p_post -> 'colaboradores')), '{}') then
			v_campos := array_append(v_campos, 'colaboradores');
		end if;
		if v_antigo.texto_alternativo is distinct from nullif(p_post ->> 'texto_alternativo', '') then
			v_campos := array_append(v_campos, 'texto alternativo');
		end if;
		if v_antigo.capa_url is distinct from nullif(p_post ->> 'capa_url', '')
			or v_antigo.capa_momento_ms is distinct from nullif(p_post ->> 'capa_momento_ms', '')::integer then
			v_campos := array_append(v_campos, 'capa');
		end if;
		if v_antigo.mostrar_no_feed is distinct from coalesce((p_post ->> 'mostrar_no_feed')::boolean, true) then
			v_campos := array_append(v_campos, 'mostrar no feed');
		end if;
		if v_status = 'rascunho' and v_antigo.status <> 'rascunho' then v_campos := array_append(v_campos, 'voltou para rascunho'); end if;

		select string_agg(caminho_arquivo || '@' || ordem, ',' order by ordem),
			array_remove(array_agg(caminho_arquivo) || array_agg(miniatura_caminho), null)
		into v_midias_antes, v_caminhos_antes
		from public.plany_midias where post_id = p_id;
		if v_antigo.capa_caminho is not null then v_caminhos_antes := v_caminhos_antes || v_antigo.capa_caminho; end if;

		update public.plany_posts set
			cliente_id = (p_post ->> 'cliente_id')::uuid,
			conta_id = (p_post ->> 'conta_id')::uuid,
			tipo = p_post ->> 'tipo',
			legenda = coalesce(p_post ->> 'legenda', ''),
			colaboradores = coalesce(array(select jsonb_array_elements_text(p_post -> 'colaboradores')), '{}'),
			texto_alternativo = nullif(p_post ->> 'texto_alternativo', ''),
			capa_url = nullif(p_post ->> 'capa_url', ''),
			capa_caminho = nullif(p_post ->> 'capa_caminho', ''),
			capa_momento_ms = nullif(p_post ->> 'capa_momento_ms', '')::integer,
			mostrar_no_feed = coalesce((p_post ->> 'mostrar_no_feed')::boolean, true),
			agendado_para = v_para,
			status = v_status,
			tentativas = 0,
			proxima_tentativa_em = null,
			erro_mensagem = null,
			erro_tecnico = null
		where id = p_id;

		delete from public.plany_midias where post_id = p_id;
	end if;

	insert into public.plany_midias (
		id, post_id, ordem, tipo, url_publica, caminho_arquivo, miniatura_url, miniatura_caminho,
		largura, altura, duracao_seg, tamanho_bytes, formato
	)
	select coalesce(m.id, gen_random_uuid()), v_id, m.ordem, m.tipo, m.url_publica, m.caminho_arquivo, m.miniatura_url,
		m.miniatura_caminho, m.largura, m.altura, m.duracao_seg, m.tamanho_bytes, m.formato
	from jsonb_to_recordset(coalesce(p_midias, '[]'::jsonb)) as m (
		id uuid, ordem smallint, tipo text, url_publica text, caminho_arquivo text, miniatura_url text,
		miniatura_caminho text, largura integer, altura integer, duracao_seg numeric, tamanho_bytes bigint, formato text
	);

	if p_id is null then
		insert into public.plany_eventos (post_id, evento) values (v_id, 'criado');
		if v_status = 'agendado' then
			insert into public.plany_eventos (post_id, evento, detalhes)
			values (v_id, 'agendado', jsonb_strip_nulls(jsonb_build_object('para', v_para, 'publicarAgora', case when p_acao = 'publicar' then true end)));
		end if;
		return jsonb_build_object('id', v_id, 'apagar', '[]'::jsonb);
	end if;

	select string_agg(caminho_arquivo || '@' || ordem, ',' order by ordem)
	into v_midias_depois from public.plany_midias where post_id = v_id;
	if v_midias_antes is distinct from v_midias_depois then v_campos := array_append(v_campos, 'mídias'); end if;

	if cardinality(v_campos) > 0 then
		insert into public.plany_eventos (post_id, evento, detalhes)
		values (v_id, 'editado', jsonb_build_object('campos', to_jsonb(v_campos)));
	end if;
	if v_status = 'agendado' and (v_antigo.status <> 'agendado' or v_antigo.agendado_para is distinct from v_para) then
		insert into public.plany_eventos (post_id, evento, detalhes)
		values (v_id, 'agendado', jsonb_strip_nulls(jsonb_build_object(
			'de', case when v_antigo.status = 'agendado' then v_antigo.agendado_para end,
			'para', v_para,
			'publicarAgora', case when p_acao = 'publicar' then true end)));
	end if;

	-- arquivos que saíram e não servem a mais nenhum post (Duplicar divide arquivos)
	select coalesce(array_agg(distinct c), '{}') into v_apagar
	from unnest(coalesce(v_caminhos_antes, '{}')) as c
	where not exists (select 1 from public.plany_midias m where m.caminho_arquivo = c or m.miniatura_caminho = c)
		and not exists (select 1 from public.plany_posts p where p.capa_caminho = c);

	return jsonb_build_object('id', v_id, 'apagar', to_jsonb(v_apagar));
end;
$$;

-- ------------------------------------------------------------ 8. Ações da fila e do calendário

-- p_acao:
--   'cancelar'        rascunho, agendado ou com erro → cancelado
--   'publicar_agora'  rascunho, agendado ou com erro → agendado para agora (o robô
--                     pega em até 1 minuto, pelo mesmo caminho do agendado)
--   'remarcar'        agendado → outro horário (p_para), com 4 min de folga
--   'duplicar'        cópia como rascunho, sem data, com as mesmas mídias
-- Devolve { id } (o da cópia, no duplicar).
create or replace function public.plany_acao(p_id uuid, p_acao text, p_para timestamptz default null)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
	v public.plany_posts;
	v_novo uuid;
begin
	select * into v from public.plany_posts where id = p_id for update;
	if not found then
		raise exception 'PLANY: Post não encontrado. Ele pode ter sido apagado.';
	end if;

	if p_acao = 'duplicar' then
		insert into public.plany_posts (
			cliente_id, conta_id, tipo, legenda, colaboradores, texto_alternativo, capa_url, capa_caminho,
			capa_momento_ms, mostrar_no_feed, status
		) values (
			v.cliente_id, v.conta_id, v.tipo, v.legenda, v.colaboradores, v.texto_alternativo, v.capa_url, v.capa_caminho,
			v.capa_momento_ms, v.mostrar_no_feed, 'rascunho'
		) returning id into v_novo;
		insert into public.plany_midias (post_id, ordem, tipo, url_publica, caminho_arquivo, miniatura_url, miniatura_caminho,
			largura, altura, duracao_seg, tamanho_bytes, formato)
		select v_novo, ordem, tipo, url_publica, caminho_arquivo, miniatura_url, miniatura_caminho,
			largura, altura, duracao_seg, tamanho_bytes, formato
		from public.plany_midias where post_id = p_id;
		insert into public.plany_eventos (post_id, evento, detalhes)
		values (v_novo, 'criado', jsonb_build_object('copiaDe', p_id));
		return jsonb_build_object('id', v_novo);
	end if;

	if p_acao in ('cancelar', 'publicar_agora') and v.status not in ('rascunho', 'agendado', 'erro') then
		raise exception 'PLANY: %', case v.status
			when 'publicando' then 'O robô já está publicando este post.'
			when 'publicado' then 'Este post já foi publicado.'
			else 'Este post já está cancelado.' end;
	end if;

	if p_acao = 'cancelar' then
		update public.plany_posts set status = 'cancelado', proxima_tentativa_em = null where id = p_id;
		insert into public.plany_eventos (post_id, evento, detalhes)
		values (p_id, 'cancelado', jsonb_build_object('estava', v.status));
	elsif p_acao = 'publicar_agora' then
		if not exists (select 1 from public.plany_midias where post_id = p_id) then
			raise exception 'PLANY: O post não tem mídia. Abra e adicione antes de publicar.';
		end if;
		update public.plany_posts set
			status = 'agendado', agendado_para = now(), tentativas = 0, proxima_tentativa_em = null,
			erro_mensagem = null, erro_tecnico = null
		where id = p_id;
		insert into public.plany_eventos (post_id, evento, detalhes)
		values (p_id, 'agendado', jsonb_strip_nulls(jsonb_build_object(
			'de', case when v.status = 'agendado' then v.agendado_para end, 'para', now(), 'publicarAgora', true)));
	elsif p_acao = 'remarcar' then
		if v.status <> 'agendado' then
			raise exception 'PLANY: Só post agendado muda de dia no calendário.';
		end if;
		if p_para is null or p_para < now() + interval '4 minutes' then
			raise exception 'PLANY: Agende com pelo menos 5 minutos de antecedência.';
		end if;
		update public.plany_posts set agendado_para = p_para, proxima_tentativa_em = null where id = p_id;
		insert into public.plany_eventos (post_id, evento, detalhes)
		values (p_id, 'agendado', jsonb_build_object('de', v.agendado_para, 'para', p_para));
	else
		raise exception 'PLANY: Ação desconhecida.';
	end if;
	return jsonb_build_object('id', p_id);
end;
$$;

revoke all on function public.plany_salvar_post(uuid, text, jsonb, jsonb) from public, anon;
revoke all on function public.plany_acao(uuid, text, timestamptz) from public, anon;
grant execute on function public.plany_salvar_post(uuid, text, jsonb, jsonb) to authenticated;
grant execute on function public.plany_acao(uuid, text, timestamptz) to authenticated;

-- ------------------------------------------------------------ 9. O robô

-- Uma rodada: (1) post preso em "Publicando" há mais de 15 min vai para Erro
-- (nunca é republicado sozinho, para não sair duas vezes); (2) pega até
-- p_limite posts cuja hora chegou, mudando para "Publicando" num UPDATE que só
-- vale se ele ainda estiver "Agendado". SKIP LOCKED: dois robôs ao mesmo tempo
-- dividem a fila, nunca pegam o mesmo post. Devolve cada post pego com a conta
-- (sem chave) e as mídias. Só a service role roda.
create or replace function public.plany_robo_rodada(p_limite integer default 10)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
	v_saida jsonb;
begin
	with presos as (
		update public.plany_posts set
			status = 'erro',
			publicando_desde = null,
			erro_mensagem = 'O robô parou no meio da publicação. Verificar no Instagram antes de reagendar.',
			erro_tecnico = 'preso em publicando desde ' || publicando_desde::text
		where status = 'publicando' and publicando_desde < now() - interval '15 minutes'
		returning id, erro_mensagem
	)
	insert into public.plany_eventos (post_id, evento, detalhes)
	select id, 'erro', jsonb_build_object('mensagem', erro_mensagem, 'preso', true) from presos;

	with alvo as (
		select id from public.plany_posts
		where status = 'agendado' and coalesce(proxima_tentativa_em, agendado_para) <= now()
		order by coalesce(proxima_tentativa_em, agendado_para)
		limit greatest(1, least(p_limite, 50))
		for update skip locked
	), pegos as (
		update public.plany_posts p set
			status = 'publicando',
			tentativas = p.tentativas + 1,
			publicando_desde = now()
		from alvo
		where p.id = alvo.id and p.status = 'agendado'
		returning p.*
	), registro as (
		insert into public.plany_eventos (post_id, evento, detalhes)
		select id, 'tentativa', jsonb_build_object('numero', tentativas) from pegos
	)
	select coalesce(jsonb_agg(jsonb_build_object(
		'post', to_jsonb(pg),
		'conta', to_jsonb(c),
		'midias', (select coalesce(jsonb_agg(to_jsonb(m) order by m.ordem), '[]'::jsonb) from public.plany_midias m where m.post_id = pg.id)
	)), '[]'::jsonb)
	into v_saida
	from pegos pg
	join public.plany_contas c on c.id = pg.conta_id;

	return v_saida;
end;
$$;

revoke all on function public.plany_robo_rodada(integer) from public, anon, authenticated;
grant execute on function public.plany_robo_rodada(integer) to service_role;

-- O segredo que o pg_cron manda e a rota confere. Nasce aqui, aleatório, e só
-- existe no Vault: não está no código, no repositório nem na Vercel.
do $$
begin
	if not exists (select 1 from vault.secrets where name = 'plany_robo_segredo') then
		perform vault.create_secret(
			replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
			'plany_robo_segredo',
			'Plany: o pg_cron manda este segredo para /api/plany/robo, que confere em plany_robo_segredo_ok'
		);
	end if;
end;
$$;

create or replace function public.plany_robo_segredo_ok(p_segredo text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
	select coalesce(length(p_segredo) >= 32 and p_segredo = (
		select decrypted_secret from vault.decrypted_secrets where name = 'plany_robo_segredo'
	), false);
$$;

revoke all on function public.plany_robo_segredo_ok(text) from public, anon, authenticated;
grant execute on function public.plany_robo_segredo_ok(text) to service_role;

-- ------------------------------------------------------------ 10. O agendamento de cada minuto

-- como o painel do Supabase liga (o pg_net cria o esquema net sozinho)
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Chamada pelo pg_cron. Só bate no dspace quando há trabalho: post agendado cuja
-- hora chegou, ou preso em "Publicando". Sem trabalho, é uma consulta e acabou.
create or replace function public.plany_robo_chamar()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
	v_pedido bigint;
begin
	if not exists (
		select 1 from public.plany_posts
		where (status = 'agendado' and coalesce(proxima_tentativa_em, agendado_para) <= now())
			or (status = 'publicando' and publicando_desde < now() - interval '15 minutes')
	) then
		return null;
	end if;
	select net.http_post(
		url := 'https://dspace.verts.me/api/plany/robo',
		body := '{}'::jsonb,
		headers := jsonb_build_object(
			'content-type', 'application/json',
			'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'plany_robo_segredo')
		),
		timeout_milliseconds := 55000
	) into v_pedido;
	return v_pedido;
end;
$$;

revoke all on function public.plany_robo_chamar() from public, anon, authenticated;

do $$
begin
	if exists (select 1 from cron.job where jobname = 'plany-robo') then
		perform cron.unschedule('plany-robo');
	end if;
	perform cron.schedule('plany-robo', '* * * * *', 'select public.plany_robo_chamar()');

	-- o pg_cron guarda cada execução e não apaga sozinho
	if exists (select 1 from cron.job where jobname = 'cron-faxina-historico') then
		perform cron.unschedule('cron-faxina-historico');
	end if;
	perform cron.schedule('cron-faxina-historico', '17 6 * * *',
		$faxina$delete from cron.job_run_details where end_time < now() - interval '2 days'$faxina$);
end;
$$;

-- ------------------------------------------------------------ 11. Mídias no Storage

-- Público: o Instagram baixa a mídia pelo link (Fase 2). Os nomes são aleatórios
-- (uuid), então ninguém adivinha um arquivo. Teto de 50 MB por arquivo: é o máximo do
-- plano atual do Supabase (medido em 02/12/2026; acima disso volta EntityTooLarge). O
-- Instagram aceita mais (Story 100 MB, Reels 300 MB): subir o teto pede o plano pago, e
-- TETO_DO_BUCKET em src/lib/plany/armazenamento.ts muda junto.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plany-midias', 'plany-midias', true, 52428800, array['image/jpeg', 'video/mp4', 'video/quicktime'])
on conflict (id) do update set
	public = excluded.public,
	file_size_limit = excluded.file_size_limit,
	allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "plany_midias_leitura" on storage.objects;
create policy "plany_midias_leitura" on storage.objects
	for select to authenticated
	using (bucket_id = 'plany-midias' and (select public.tem_permissao('plany', 'ver')));

drop policy if exists "plany_midias_envio" on storage.objects;
create policy "plany_midias_envio" on storage.objects
	for insert to authenticated
	with check (bucket_id = 'plany-midias' and (select public.tem_permissao('plany', 'editar')));

drop policy if exists "plany_midias_remocao" on storage.objects;
create policy "plany_midias_remocao" on storage.objects
	for delete to authenticated
	using (bucket_id = 'plany-midias' and (select public.tem_permissao('plany', 'editar')));

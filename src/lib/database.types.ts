// GERADO AUTOMATICAMENTE — não edite à mão.
// Regenerar:  PGPASSWORD='<senha-postgres>' node scripts/gen-types.mjs
//
// Reflete o schema public do Supabase (2026-12-24).

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
	public: {
		Tables: {
			adm_acessos: {
				Row: {
					id: string
					plataforma: string
					login: string | null
					url: string | null
					local_senha: string | null
					responsavel_id: string | null
					observacoes: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					plataforma: string
					login?: string | null
					url?: string | null
					local_senha?: string | null
					responsavel_id?: string | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					plataforma?: string
					login?: string | null
					url?: string | null
					local_senha?: string | null
					responsavel_id?: string | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			adm_ferramentas: {
				Row: {
					id: string
					nome: string
					categoria: string | null
					url: string | null
					custo_mensal: number
					ciclo: string
					proxima_renovacao: string | null
					responsavel_id: string | null
					ativo: boolean
					observacoes: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					nome: string
					categoria?: string | null
					url?: string | null
					custo_mensal?: number
					ciclo?: string
					proxima_renovacao?: string | null
					responsavel_id?: string | null
					ativo?: boolean
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					nome?: string
					categoria?: string | null
					url?: string | null
					custo_mensal?: number
					ciclo?: string
					proxima_renovacao?: string | null
					responsavel_id?: string | null
					ativo?: boolean
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			adm_fornecedores: {
				Row: {
					id: string
					nome: string
					tipo: string
					especialidade: string | null
					email: string | null
					telefone: string | null
					custo_referencia: number | null
					avaliacao: number | null
					ativo: boolean
					observacoes: string | null
					created_at: string
					updated_at: string
					site: string | null
					instagram: string | null
					cidade: string | null
				}
				Insert: {
					id?: string
					nome: string
					tipo?: string
					especialidade?: string | null
					email?: string | null
					telefone?: string | null
					custo_referencia?: number | null
					avaliacao?: number | null
					ativo?: boolean
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					site?: string | null
					instagram?: string | null
					cidade?: string | null
				}
				Update: {
					id?: string
					nome?: string
					tipo?: string
					especialidade?: string | null
					email?: string | null
					telefone?: string | null
					custo_referencia?: number | null
					avaliacao?: number | null
					ativo?: boolean
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					site?: string | null
					instagram?: string | null
					cidade?: string | null
				}
				Relationships: []
			}
			adm_onboarding_itens: {
				Row: {
					id: string
					cliente_id: string
					texto: string
					concluido: boolean
					ordem: number
					responsavel_id: string | null
					concluido_em: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					cliente_id: string
					texto: string
					concluido?: boolean
					ordem?: number
					responsavel_id?: string | null
					concluido_em?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					cliente_id?: string
					texto?: string
					concluido?: boolean
					ordem?: number
					responsavel_id?: string | null
					concluido_em?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			aprovacoes: {
				Row: {
					id: string
					conteudo_id: string
					status: 'pendente' | 'aprovado' | 'alteracao_solicitada'
					comentario_cliente: string | null
					token_publico: string
					data_envio: string
					data_resposta: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					conteudo_id: string
					status?: 'pendente' | 'aprovado' | 'alteracao_solicitada'
					comentario_cliente?: string | null
					token_publico?: string
					data_envio?: string
					data_resposta?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					conteudo_id?: string
					status?: 'pendente' | 'aprovado' | 'alteracao_solicitada'
					comentario_cliente?: string | null
					token_publico?: string
					data_envio?: string
					data_resposta?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			cliente_interacoes: {
				Row: {
					id: string
					cliente_id: string
					colaborador_id: string | null
					tipo: 'reuniao' | 'ligacao' | 'email' | 'whatsapp' | 'nota'
					descricao: string | null
					data: string
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					cliente_id: string
					colaborador_id?: string | null
					tipo?: 'reuniao' | 'ligacao' | 'email' | 'whatsapp' | 'nota'
					descricao?: string | null
					data?: string
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					cliente_id?: string
					colaborador_id?: string | null
					tipo?: 'reuniao' | 'ligacao' | 'email' | 'whatsapp' | 'nota'
					descricao?: string | null
					data?: string
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			cliente_vault: {
				Row: {
					id: string
					cliente_id: string | null
					titulo: string
					categoria: string | null
					url: string | null
					login: string | null
					senha: string | null
					observacoes: string | null
					responsavel_id: string | null
					posicao: number
					created_at: string
					updated_at: string
					escopo: string
					projeto_id: string | null
					pessoa_id: string | null
					entra_por: string | null
					dois_fatores: string | null
					recuperacao: string | null
					situacao: string
					restrito: boolean
					tipo: string
					titular: string | null
					segredos: string | null
				}
				Insert: {
					id?: string
					cliente_id?: string | null
					titulo: string
					categoria?: string | null
					url?: string | null
					login?: string | null
					senha?: string | null
					observacoes?: string | null
					responsavel_id?: string | null
					posicao?: number
					created_at?: string
					updated_at?: string
					escopo?: string
					projeto_id?: string | null
					pessoa_id?: string | null
					entra_por?: string | null
					dois_fatores?: string | null
					recuperacao?: string | null
					situacao?: string
					restrito?: boolean
					tipo?: string
					titular?: string | null
					segredos?: string | null
				}
				Update: {
					id?: string
					cliente_id?: string | null
					titulo?: string
					categoria?: string | null
					url?: string | null
					login?: string | null
					senha?: string | null
					observacoes?: string | null
					responsavel_id?: string | null
					posicao?: number
					created_at?: string
					updated_at?: string
					escopo?: string
					projeto_id?: string | null
					pessoa_id?: string | null
					entra_por?: string | null
					dois_fatores?: string | null
					recuperacao?: string | null
					situacao?: string
					restrito?: boolean
					tipo?: string
					titular?: string | null
					segredos?: string | null
				}
				Relationships: []
			}
			clientes: {
				Row: {
					id: string
					nome: string
					razao_social: string | null
					cnpj_cpf: string | null
					contato_nome: string | null
					contato_email: string | null
					contato_whatsapp: string | null
					status: 'ativo' | 'standby' | 'pausado' | 'inativo'
					responsavel_id: string | null
					segmento: string | null
					data_inicio: string | null
					mrr: number | null
					observacoes: string | null
					created_at: string
					updated_at: string
					endereco: string | null
					cidade: string | null
					estado: string | null
					cep: string | null
					dia_vencimento: number | null
					forma_pagamento: string | null
					plano_ref: string | null
					contato_financeiro: string | null
					contato_financeiro_email: string | null
					contato_financeiro_whatsapp: string | null
					contato_operacao: string | null
					contato_operacao_email: string | null
					contato_operacao_whatsapp: string | null
					responsaveis_ids: string[]
					logo_url: string | null
					enderecos: Json
				}
				Insert: {
					id?: string
					nome: string
					razao_social?: string | null
					cnpj_cpf?: string | null
					contato_nome?: string | null
					contato_email?: string | null
					contato_whatsapp?: string | null
					status?: 'ativo' | 'standby' | 'pausado' | 'inativo'
					responsavel_id?: string | null
					segmento?: string | null
					data_inicio?: string | null
					mrr?: number | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					endereco?: string | null
					cidade?: string | null
					estado?: string | null
					cep?: string | null
					dia_vencimento?: number | null
					forma_pagamento?: string | null
					plano_ref?: string | null
					contato_financeiro?: string | null
					contato_financeiro_email?: string | null
					contato_financeiro_whatsapp?: string | null
					contato_operacao?: string | null
					contato_operacao_email?: string | null
					contato_operacao_whatsapp?: string | null
					responsaveis_ids?: string[]
					logo_url?: string | null
					enderecos?: Json
				}
				Update: {
					id?: string
					nome?: string
					razao_social?: string | null
					cnpj_cpf?: string | null
					contato_nome?: string | null
					contato_email?: string | null
					contato_whatsapp?: string | null
					status?: 'ativo' | 'standby' | 'pausado' | 'inativo'
					responsavel_id?: string | null
					segmento?: string | null
					data_inicio?: string | null
					mrr?: number | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					endereco?: string | null
					cidade?: string | null
					estado?: string | null
					cep?: string | null
					dia_vencimento?: number | null
					forma_pagamento?: string | null
					plano_ref?: string | null
					contato_financeiro?: string | null
					contato_financeiro_email?: string | null
					contato_financeiro_whatsapp?: string | null
					contato_operacao?: string | null
					contato_operacao_email?: string | null
					contato_operacao_whatsapp?: string | null
					responsaveis_ids?: string[]
					logo_url?: string | null
					enderecos?: Json
				}
				Relationships: []
			}
			colaboradores: {
				Row: {
					id: string
					auth_user_id: string | null
					nome: string
					email: string
					funcao: 'admin' | 'gestor' | 'social_media' | 'designer' | 'trafego' | 'ceo' | 'comercial' | 'digital_creator' | 'growth_manager' | 'financeiro' | 'videomaker'
					custo_hora: number | null
					ativo: boolean
					created_at: string
					updated_at: string
					telefone: string | null
					local: string | null
					avatar_url: string | null
					cor_tema: string | null
					idioma: string
					funcoes: string[]
					super_admin: boolean
					jornada_minutos: number
					jornada_dias: number[]
				}
				Insert: {
					id?: string
					auth_user_id?: string | null
					nome: string
					email: string
					funcao?: 'admin' | 'gestor' | 'social_media' | 'designer' | 'trafego' | 'ceo' | 'comercial' | 'digital_creator' | 'growth_manager' | 'financeiro' | 'videomaker'
					custo_hora?: number | null
					ativo?: boolean
					created_at?: string
					updated_at?: string
					telefone?: string | null
					local?: string | null
					avatar_url?: string | null
					cor_tema?: string | null
					idioma?: string
					funcoes?: string[]
					super_admin?: boolean
					jornada_minutos?: number
					jornada_dias?: number[]
				}
				Update: {
					id?: string
					auth_user_id?: string | null
					nome?: string
					email?: string
					funcao?: 'admin' | 'gestor' | 'social_media' | 'designer' | 'trafego' | 'ceo' | 'comercial' | 'digital_creator' | 'growth_manager' | 'financeiro' | 'videomaker'
					custo_hora?: number | null
					ativo?: boolean
					created_at?: string
					updated_at?: string
					telefone?: string | null
					local?: string | null
					avatar_url?: string | null
					cor_tema?: string | null
					idioma?: string
					funcoes?: string[]
					super_admin?: boolean
					jornada_minutos?: number
					jornada_dias?: number[]
				}
				Relationships: []
			}
			comentarios: {
				Row: {
					id: string
					entidade_tipo: 'projeto' | 'tarefa' | 'conteudo' | 'cliente'
					entidade_id: string
					colaborador_id: string | null
					texto: string
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					entidade_tipo: 'projeto' | 'tarefa' | 'conteudo' | 'cliente'
					entidade_id: string
					colaborador_id?: string | null
					texto: string
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					entidade_tipo?: 'projeto' | 'tarefa' | 'conteudo' | 'cliente'
					entidade_id?: string
					colaborador_id?: string | null
					texto?: string
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			conteudos: {
				Row: {
					id: string
					cliente_id: string
					responsavel_id: string | null
					tipo: 'feed' | 'reels' | 'carrossel' | 'story'
					titulo: string | null
					legenda: string | null
					arte_url: string | null
					data_publicacao: string | null
					status: 'rascunho' | 'em_aprovacao' | 'aprovado' | 'programado' | 'publicado' | 'escrever_conteudo' | 'ideia' | 'aguardando_material' | 'pausar_material' | 'editar_video' | 'gravar_video' | 'criar_design' | 'aprovar_roteiro' | 'aprovar_conteudo' | 'programado_parcial' | 'programar' | 'programar_feed' | 'programar_stories' | 'programar_reels'
					publicado_manual: boolean
					created_at: string
					updated_at: string
					redes: string[]
					tipos: string[]
					campanha: string | null
				}
				Insert: {
					id?: string
					cliente_id: string
					responsavel_id?: string | null
					tipo?: 'feed' | 'reels' | 'carrossel' | 'story'
					titulo?: string | null
					legenda?: string | null
					arte_url?: string | null
					data_publicacao?: string | null
					status?: 'rascunho' | 'em_aprovacao' | 'aprovado' | 'programado' | 'publicado' | 'escrever_conteudo' | 'ideia' | 'aguardando_material' | 'pausar_material' | 'editar_video' | 'gravar_video' | 'criar_design' | 'aprovar_roteiro' | 'aprovar_conteudo' | 'programado_parcial' | 'programar' | 'programar_feed' | 'programar_stories' | 'programar_reels'
					publicado_manual?: boolean
					created_at?: string
					updated_at?: string
					redes?: string[]
					tipos?: string[]
					campanha?: string | null
				}
				Update: {
					id?: string
					cliente_id?: string
					responsavel_id?: string | null
					tipo?: 'feed' | 'reels' | 'carrossel' | 'story'
					titulo?: string | null
					legenda?: string | null
					arte_url?: string | null
					data_publicacao?: string | null
					status?: 'rascunho' | 'em_aprovacao' | 'aprovado' | 'programado' | 'publicado' | 'escrever_conteudo' | 'ideia' | 'aguardando_material' | 'pausar_material' | 'editar_video' | 'gravar_video' | 'criar_design' | 'aprovar_roteiro' | 'aprovar_conteudo' | 'programado_parcial' | 'programar' | 'programar_feed' | 'programar_stories' | 'programar_reels'
					publicado_manual?: boolean
					created_at?: string
					updated_at?: string
					redes?: string[]
					tipos?: string[]
					campanha?: string | null
				}
				Relationships: []
			}
			contratos: {
				Row: {
					id: string
					cliente_id: string
					plano_id: string | null
					valor_mensal: number
					data_inicio: string | null
					data_fim: string | null
					status: 'ativo' | 'suspenso' | 'encerrado'
					renovacao_automatica: boolean
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					cliente_id: string
					plano_id?: string | null
					valor_mensal?: number
					data_inicio?: string | null
					data_fim?: string | null
					status?: 'ativo' | 'suspenso' | 'encerrado'
					renovacao_automatica?: boolean
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					cliente_id?: string
					plano_id?: string | null
					valor_mensal?: number
					data_inicio?: string | null
					data_fim?: string | null
					status?: 'ativo' | 'suspenso' | 'encerrado'
					renovacao_automatica?: boolean
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			crm_atividades: {
				Row: {
					id: string
					negocio_id: string | null
					contato_id: string | null
					tipo: 'ligacao' | 'reuniao' | 'email' | 'whatsapp' | 'tarefa' | 'nota'
					titulo: string | null
					descricao: string | null
					data_hora: string | null
					concluida: boolean
					concluida_em: string | null
					responsavel_id: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					negocio_id?: string | null
					contato_id?: string | null
					tipo?: 'ligacao' | 'reuniao' | 'email' | 'whatsapp' | 'tarefa' | 'nota'
					titulo?: string | null
					descricao?: string | null
					data_hora?: string | null
					concluida?: boolean
					concluida_em?: string | null
					responsavel_id?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					negocio_id?: string | null
					contato_id?: string | null
					tipo?: 'ligacao' | 'reuniao' | 'email' | 'whatsapp' | 'tarefa' | 'nota'
					titulo?: string | null
					descricao?: string | null
					data_hora?: string | null
					concluida?: boolean
					concluida_em?: string | null
					responsavel_id?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			crm_contatos: {
				Row: {
					id: string
					nome: string
					empresa: string | null
					cargo: string | null
					email: string | null
					telefone: string | null
					whatsapp: string | null
					origem: string | null
					segmento: string | null
					tags: string[]
					responsavel_id: string | null
					cliente_id: string | null
					observacoes: string | null
					created_at: string
					updated_at: string
					instagram: string | null
					site: string | null
				}
				Insert: {
					id?: string
					nome: string
					empresa?: string | null
					cargo?: string | null
					email?: string | null
					telefone?: string | null
					whatsapp?: string | null
					origem?: string | null
					segmento?: string | null
					tags?: string[]
					responsavel_id?: string | null
					cliente_id?: string | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					instagram?: string | null
					site?: string | null
				}
				Update: {
					id?: string
					nome?: string
					empresa?: string | null
					cargo?: string | null
					email?: string | null
					telefone?: string | null
					whatsapp?: string | null
					origem?: string | null
					segmento?: string | null
					tags?: string[]
					responsavel_id?: string | null
					cliente_id?: string | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					instagram?: string | null
					site?: string | null
				}
				Relationships: []
			}
			crm_metas: {
				Row: {
					id: string
					colaborador_id: string
					ano: number
					mes: number
					valor_meta: number
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					colaborador_id: string
					ano: number
					mes: number
					valor_meta?: number
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					colaborador_id?: string
					ano?: number
					mes?: number
					valor_meta?: number
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			crm_negocios: {
				Row: {
					id: string
					titulo: string
					contato_id: string | null
					pipeline_id: string
					stage_id: string | null
					valor: number
					status: 'aberto' | 'ganho' | 'perdido'
					motivo_perda: string | null
					previsao_fechamento: string | null
					responsavel_id: string | null
					ordem: number
					ganho_em: string | null
					perdido_em: string | null
					observacoes: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					titulo: string
					contato_id?: string | null
					pipeline_id: string
					stage_id?: string | null
					valor?: number
					status?: 'aberto' | 'ganho' | 'perdido'
					motivo_perda?: string | null
					previsao_fechamento?: string | null
					responsavel_id?: string | null
					ordem?: number
					ganho_em?: string | null
					perdido_em?: string | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					titulo?: string
					contato_id?: string | null
					pipeline_id?: string
					stage_id?: string | null
					valor?: number
					status?: 'aberto' | 'ganho' | 'perdido'
					motivo_perda?: string | null
					previsao_fechamento?: string | null
					responsavel_id?: string | null
					ordem?: number
					ganho_em?: string | null
					perdido_em?: string | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			crm_pipelines: {
				Row: {
					id: string
					nome: string
					ordem: number
					ativo: boolean
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					nome: string
					ordem?: number
					ativo?: boolean
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					nome?: string
					ordem?: number
					ativo?: boolean
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			crm_stages: {
				Row: {
					id: string
					pipeline_id: string
					nome: string
					ordem: number
					cor: string
					probabilidade: number
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					pipeline_id: string
					nome: string
					ordem?: number
					cor?: string
					probabilidade?: number
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					pipeline_id?: string
					nome?: string
					ordem?: number
					cor?: string
					probabilidade?: number
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			dmetric_cidades_pais: {
				Row: {
					cidade: string
					pais: string
					atualizado_em: string
				}
				Insert: {
					cidade: string
					pais: string
					atualizado_em?: string
				}
				Update: {
					cidade?: string
					pais?: string
					atualizado_em?: string
				}
				Relationships: []
			}
			dmetric_config: {
				Row: {
					chave: string
					valor: string
				}
				Insert: {
					chave: string
					valor: string
				}
				Update: {
					chave?: string
					valor?: string
				}
				Relationships: []
			}
			dmetric_diario: {
				Row: {
					site_id: string
					dia: string
					dimensao: string
					valor: string
					visitas: number
					visualizacoes: number
					segundos: number
				}
				Insert: {
					site_id: string
					dia: string
					dimensao: string
					valor?: string
					visitas?: number
					visualizacoes?: number
					segundos?: number
				}
				Update: {
					site_id?: string
					dia?: string
					dimensao?: string
					valor?: string
					visitas?: number
					visualizacoes?: number
					segundos?: number
				}
				Relationships: []
			}
			dmetric_erros: {
				Row: {
					site_id: string
					dia: string
					tipo: string
					mensagem: string
					pagina: string
					origem: string
					ocorrencias: number
					ultimo_em: string
				}
				Insert: {
					site_id: string
					dia: string
					tipo: string
					mensagem: string
					pagina?: string
					origem?: string
					ocorrencias?: number
					ultimo_em?: string
				}
				Update: {
					site_id?: string
					dia?: string
					tipo?: string
					mensagem?: string
					pagina?: string
					origem?: string
					ocorrencias?: number
					ultimo_em?: string
				}
				Relationships: []
			}
			dmetric_historico: {
				Row: {
					id: string
					fonte: string
					propriedade: string
					site_id: string | null
					inicio: string
					fim: string
					pais: string | null
					pais_nome: string
					usuarios: number
					novos_usuarios: number
					sessoes_engajadas: number
					taxa_engajamento: number | null
					tempo_medio_s: number | null
					eventos: number
					created_at: string
				}
				Insert: {
					id?: string
					fonte?: string
					propriedade: string
					site_id?: string | null
					inicio: string
					fim: string
					pais?: string | null
					pais_nome: string
					usuarios?: number
					novos_usuarios?: number
					sessoes_engajadas?: number
					taxa_engajamento?: number | null
					tempo_medio_s?: number | null
					eventos?: number
					created_at?: string
				}
				Update: {
					id?: string
					fonte?: string
					propriedade?: string
					site_id?: string | null
					inicio?: string
					fim?: string
					pais?: string | null
					pais_nome?: string
					usuarios?: number
					novos_usuarios?: number
					sessoes_engajadas?: number
					taxa_engajamento?: number | null
					tempo_medio_s?: number | null
					eventos?: number
					created_at?: string
				}
				Relationships: []
			}
			dmetric_metas: {
				Row: {
					site_id: string
					valor: string
					criado_em: string
				}
				Insert: {
					site_id: string
					valor: string
					criado_em?: string
				}
				Update: {
					site_id?: string
					valor?: string
					criado_em?: string
				}
				Relationships: []
			}
			dmetric_paginas: {
				Row: {
					site_id: string
					caminho: string
					titulo: string
					atualizado_em: string
				}
				Insert: {
					site_id: string
					caminho: string
					titulo: string
					atualizado_em?: string
				}
				Update: {
					site_id?: string
					caminho?: string
					titulo?: string
					atualizado_em?: string
				}
				Relationships: []
			}
			dmetric_portais: {
				Row: {
					id: string
					site_id: string
					token: string
					contato: string | null
					senha_hash: string | null
					com_senha: boolean | null
					periodo: string
					ativo: boolean
					whatsapp: string | null
					relatorio_mensal: boolean
					falhas: number
					falhas_desde: string | null
					acessos: number
					ultimo_acesso: string | null
					criado_em: string
				}
				Insert: {
					id?: string
					site_id: string
					token: string
					contato?: string | null
					senha_hash?: string | null
					com_senha?: boolean | null
					periodo?: string
					ativo?: boolean
					whatsapp?: string | null
					relatorio_mensal?: boolean
					falhas?: number
					falhas_desde?: string | null
					acessos?: number
					ultimo_acesso?: string | null
					criado_em?: string
				}
				Update: {
					id?: string
					site_id?: string
					token?: string
					contato?: string | null
					senha_hash?: string | null
					com_senha?: boolean | null
					periodo?: string
					ativo?: boolean
					whatsapp?: string | null
					relatorio_mensal?: boolean
					falhas?: number
					falhas_desde?: string | null
					acessos?: number
					ultimo_acesso?: string | null
					criado_em?: string
				}
				Relationships: []
			}
			dmetric_recentes: {
				Row: {
					id: number
					site_id: string
					em: string
					tipo: string
					visitante: string | null
					caminho: string | null
					origem: string | null
					campanha: string | null
					pais: string | null
					cidade: string | null
					dispositivo: string | null
					navegador: string | null
					sistema: string | null
					valor: string | null
					segundos: number
					dia: string
					chegada: boolean
				}
				Insert: {
					id: number
					site_id: string
					em?: string
					tipo: string
					visitante?: string | null
					caminho?: string | null
					origem?: string | null
					campanha?: string | null
					pais?: string | null
					cidade?: string | null
					dispositivo?: string | null
					navegador?: string | null
					sistema?: string | null
					valor?: string | null
					segundos?: number
					dia: string
					chegada?: boolean
				}
				Update: {
					id?: number
					site_id?: string
					em?: string
					tipo?: string
					visitante?: string | null
					caminho?: string | null
					origem?: string | null
					campanha?: string | null
					pais?: string | null
					cidade?: string | null
					dispositivo?: string | null
					navegador?: string | null
					sistema?: string | null
					valor?: string | null
					segundos?: number
					dia?: string
					chegada?: boolean
				}
				Relationships: []
			}
			dmetric_redes_robo: {
				Row: {
					rede: string
					nome: string
					fonte: string
					atualizado_em: string
				}
				Insert: {
					rede: string
					nome: string
					fonte: string
					atualizado_em?: string
				}
				Update: {
					rede?: string
					nome?: string
					fonte?: string
					atualizado_em?: string
				}
				Relationships: []
			}
			dmetric_relatorios: {
				Row: {
					id: string
					portal_id: string
					mes: string
					mensagem: string
					status: string
					criado_em: string
					enviado_em: string | null
					enviado_por: string | null
				}
				Insert: {
					id?: string
					portal_id: string
					mes: string
					mensagem: string
					status?: string
					criado_em?: string
					enviado_em?: string | null
					enviado_por?: string | null
				}
				Update: {
					id?: string
					portal_id?: string
					mes?: string
					mensagem?: string
					status?: string
					criado_em?: string
					enviado_em?: string | null
					enviado_por?: string | null
				}
				Relationships: []
			}
			dmetric_sites: {
				Row: {
					id: string
					nome: string
					dominio: string | null
					chave: string
					ativo: boolean
					ultima_visita: string | null
					created_at: string
					updated_at: string
					automatico: boolean
					caminho: string
					titulo: string | null
					nome_manual: boolean
					juntar_paginas: boolean
				}
				Insert: {
					id?: string
					nome: string
					dominio?: string | null
					chave?: string
					ativo?: boolean
					ultima_visita?: string | null
					created_at?: string
					updated_at?: string
					automatico?: boolean
					caminho?: string
					titulo?: string | null
					nome_manual?: boolean
					juntar_paginas?: boolean
				}
				Update: {
					id?: string
					nome?: string
					dominio?: string | null
					chave?: string
					ativo?: boolean
					ultima_visita?: string | null
					created_at?: string
					updated_at?: string
					automatico?: boolean
					caminho?: string
					titulo?: string | null
					nome_manual?: boolean
					juntar_paginas?: boolean
				}
				Relationships: []
			}
			dmetric_vistos: {
				Row: {
					site_id: string
					dia: string
					visitante: string
				}
				Insert: {
					site_id: string
					dia: string
					visitante: string
				}
				Update: {
					site_id?: string
					dia?: string
					visitante?: string
				}
				Relationships: []
			}
			dmetric_vitais: {
				Row: {
					site_id: string
					dia: string
					metrica: string
					bons: number
					medios: number
					ruins: number
					soma: number
				}
				Insert: {
					site_id: string
					dia: string
					metrica: string
					bons?: number
					medios?: number
					ruins?: number
					soma?: number
				}
				Update: {
					site_id?: string
					dia?: string
					metrica?: string
					bons?: number
					medios?: number
					ruins?: number
					soma?: number
				}
				Relationships: []
			}
			jobs: {
				Row: {
					id: string
					tipo: string
					payload: Json
					status: string
					resultado: Json | null
					erro: string | null
					tentativas: number
					criado_por: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					tipo: string
					payload?: Json
					status?: string
					resultado?: Json | null
					erro?: string | null
					tentativas?: number
					criado_por?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					tipo?: string
					payload?: Json
					status?: string
					resultado?: Json | null
					erro?: string | null
					tentativas?: number
					criado_por?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			kb_artigos: {
				Row: {
					id: string
					titulo: string
					categoria: string | null
					conteudo: string | null
					tags: string[] | null
					cliente_id: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					titulo: string
					categoria?: string | null
					conteudo?: string | null
					tags?: string[] | null
					cliente_id?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					titulo?: string
					categoria?: string | null
					conteudo?: string | null
					tags?: string[] | null
					cliente_id?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			notificacoes: {
				Row: {
					id: string
					colaborador_id: string | null
					tipo: string | null
					mensagem: string
					link: string | null
					lida: boolean
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					colaborador_id?: string | null
					tipo?: string | null
					mensagem: string
					link?: string | null
					lida?: boolean
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					colaborador_id?: string | null
					tipo?: string | null
					mensagem?: string
					link?: string | null
					lida?: boolean
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			organyze_habitos: {
				Row: {
					id: string
					colaborador_id: string | null
					user_id: string | null
					mes: string
					nome: string
					dias: Json
					posicao: number
					criada_em: string
				}
				Insert: {
					id?: string
					colaborador_id?: string | null
					user_id?: string | null
					mes: string
					nome: string
					dias?: Json
					posicao?: number
					criada_em?: string
				}
				Update: {
					id?: string
					colaborador_id?: string | null
					user_id?: string | null
					mes?: string
					nome?: string
					dias?: Json
					posicao?: number
					criada_em?: string
				}
				Relationships: []
			}
			organyze_metas: {
				Row: {
					id: string
					colaborador_id: string | null
					user_id: string | null
					mes: string
					titulo: string
					alvo: number
					atual: number
					unidade: string
					posicao: number
					criada_em: string
				}
				Insert: {
					id?: string
					colaborador_id?: string | null
					user_id?: string | null
					mes: string
					titulo: string
					alvo?: number
					atual?: number
					unidade?: string
					posicao?: number
					criada_em?: string
				}
				Update: {
					id?: string
					colaborador_id?: string | null
					user_id?: string | null
					mes?: string
					titulo?: string
					alvo?: number
					atual?: number
					unidade?: string
					posicao?: number
					criada_em?: string
				}
				Relationships: []
			}
			organyze_tarefas: {
				Row: {
					id: string
					user_id: string | null
					titulo: string
					concluida: boolean
					data: string
					posicao: number
					criada_em: string
					colaborador_id: string | null
					prioridade: string
					prazo: string | null
					status: string
					descricao: string
					subtarefas: Json
					responsaveis: string[]
					deleted_at: string | null
					categoria: string
					hora: string | null
				}
				Insert: {
					id?: string
					user_id?: string | null
					titulo: string
					concluida?: boolean
					data?: string
					posicao?: number
					criada_em?: string
					colaborador_id?: string | null
					prioridade?: string
					prazo?: string | null
					status?: string
					descricao?: string
					subtarefas?: Json
					responsaveis?: string[]
					deleted_at?: string | null
					categoria?: string
					hora?: string | null
				}
				Update: {
					id?: string
					user_id?: string | null
					titulo?: string
					concluida?: boolean
					data?: string
					posicao?: number
					criada_em?: string
					colaborador_id?: string | null
					prioridade?: string
					prazo?: string | null
					status?: string
					descricao?: string
					subtarefas?: Json
					responsaveis?: string[]
					deleted_at?: string | null
					categoria?: string
					hora?: string | null
				}
				Relationships: []
			}
			pagsup_clientes: {
				Row: {
					id: string
					nome: string
					created_at: string
					updated_at: string
					token_publico: string | null
				}
				Insert: {
					id?: string
					nome: string
					created_at?: string
					updated_at?: string
					token_publico?: string | null
				}
				Update: {
					id?: string
					nome?: string
					created_at?: string
					updated_at?: string
					token_publico?: string | null
				}
				Relationships: []
			}
			pagsup_cronograma: {
				Row: {
					id: string
					cliente_id: string
					prestador_id: string
					data: string | null
					valor: number | null
					observacoes: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					cliente_id: string
					prestador_id: string
					data?: string | null
					valor?: number | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					cliente_id?: string
					prestador_id?: string
					data?: string | null
					valor?: number | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			pagsup_negociacoes: {
				Row: {
					id: string
					cliente_id: string
					empresa: string
					servico: string | null
					fornecedor: string | null
					valor_contrato: number
					pix: string | null
					regiao: string | null
					ddv: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					cliente_id: string
					empresa: string
					servico?: string | null
					fornecedor?: string | null
					valor_contrato?: number
					pix?: string | null
					regiao?: string | null
					ddv?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					cliente_id?: string
					empresa?: string
					servico?: string | null
					fornecedor?: string | null
					valor_contrato?: number
					pix?: string | null
					regiao?: string | null
					ddv?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			pagsup_negociacoes_agendadas: {
				Row: {
					id: string
					cliente_id: string
					negociacao_id: string
					data: string | null
					valor: number | null
					observacoes: string | null
					created_at: string
					updated_at: string
					mes_fechado: string | null
				}
				Insert: {
					id?: string
					cliente_id: string
					negociacao_id: string
					data?: string | null
					valor?: number | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					mes_fechado?: string | null
				}
				Update: {
					id?: string
					cliente_id?: string
					negociacao_id?: string
					data?: string | null
					valor?: number | null
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					mes_fechado?: string | null
				}
				Relationships: []
			}
			pagsup_pagamentos: {
				Row: {
					id: string
					cliente_id: string
					prestador_id: string | null
					prestador_nome: string
					servico: string
					regiao: string | null
					valor: number
					data_pagamento: string
					observacoes: string | null
					created_at: string
					updated_at: string
					lj: string | null
					doc_tipo: string | null
					doc_arquivo: string | null
					doc_nome: string | null
					doc_bytes: number | null
					doc_enviado_em: string | null
					doc_apagado_em: string | null
					ordem: number
				}
				Insert: {
					id?: string
					cliente_id: string
					prestador_id?: string | null
					prestador_nome: string
					servico: string
					regiao?: string | null
					valor?: number
					data_pagamento: string
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					lj?: string | null
					doc_tipo?: string | null
					doc_arquivo?: string | null
					doc_nome?: string | null
					doc_bytes?: number | null
					doc_enviado_em?: string | null
					doc_apagado_em?: string | null
					ordem: number
				}
				Update: {
					id?: string
					cliente_id?: string
					prestador_id?: string | null
					prestador_nome?: string
					servico?: string
					regiao?: string | null
					valor?: number
					data_pagamento?: string
					observacoes?: string | null
					created_at?: string
					updated_at?: string
					lj?: string | null
					doc_tipo?: string | null
					doc_arquivo?: string | null
					doc_nome?: string | null
					doc_bytes?: number | null
					doc_enviado_em?: string | null
					doc_apagado_em?: string | null
					ordem?: number
				}
				Relationships: []
			}
			pagsup_prestadores: {
				Row: {
					id: string
					cliente_id: string
					nome: string
					servico: string
					regiao: string | null
					valor_padrao: number
					cpf: string | null
					pix: string | null
					created_at: string
					updated_at: string
					lj: string | null
					whatsapp: string | null
					especialidade: string | null
				}
				Insert: {
					id?: string
					cliente_id: string
					nome: string
					servico: string
					regiao?: string | null
					valor_padrao?: number
					cpf?: string | null
					pix?: string | null
					created_at?: string
					updated_at?: string
					lj?: string | null
					whatsapp?: string | null
					especialidade?: string | null
				}
				Update: {
					id?: string
					cliente_id?: string
					nome?: string
					servico?: string
					regiao?: string | null
					valor_padrao?: number
					cpf?: string | null
					pix?: string | null
					created_at?: string
					updated_at?: string
					lj?: string | null
					whatsapp?: string | null
					especialidade?: string | null
				}
				Relationships: []
			}
			permissoes_cargo: {
				Row: {
					funcao: 'admin' | 'gestor' | 'social_media' | 'designer' | 'trafego' | 'ceo' | 'comercial' | 'digital_creator' | 'growth_manager' | 'financeiro' | 'videomaker'
					modulo: string
					nivel: 'nenhum' | 'ver' | 'editar' | 'excluir'
				}
				Insert: {
					funcao: 'admin' | 'gestor' | 'social_media' | 'designer' | 'trafego' | 'ceo' | 'comercial' | 'digital_creator' | 'growth_manager' | 'financeiro' | 'videomaker'
					modulo: string
					nivel?: 'nenhum' | 'ver' | 'editar' | 'excluir'
				}
				Update: {
					funcao?: 'admin' | 'gestor' | 'social_media' | 'designer' | 'trafego' | 'ceo' | 'comercial' | 'digital_creator' | 'growth_manager' | 'financeiro' | 'videomaker'
					modulo?: string
					nivel?: 'nenhum' | 'ver' | 'editar' | 'excluir'
				}
				Relationships: []
			}
			permissoes_colaborador: {
				Row: {
					colaborador_id: string
					modulo: string
					nivel: 'nenhum' | 'ver' | 'editar' | 'excluir'
				}
				Insert: {
					colaborador_id: string
					modulo: string
					nivel: 'nenhum' | 'ver' | 'editar' | 'excluir'
				}
				Update: {
					colaborador_id?: string
					modulo?: string
					nivel?: 'nenhum' | 'ver' | 'editar' | 'excluir'
				}
				Relationships: []
			}
			planos: {
				Row: {
					id: string
					nome: string
					descricao: string | null
					valor_mensal: number
					limite_posts: number | null
					limite_stories: number | null
					limite_reels: number | null
					escopo: Json | null
					ativo: boolean
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					nome: string
					descricao?: string | null
					valor_mensal?: number
					limite_posts?: number | null
					limite_stories?: number | null
					limite_reels?: number | null
					escopo?: Json | null
					ativo?: boolean
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					nome?: string
					descricao?: string | null
					valor_mensal?: number
					limite_posts?: number | null
					limite_stories?: number | null
					limite_reels?: number | null
					escopo?: Json | null
					ativo?: boolean
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			plany_contas: {
				Row: {
					id: string
					cliente_id: string
					rede: string
					modo: string
					usuario: string
					nome_exibicao: string | null
					foto_url: string | null
					ig_user_id: string | null
					token_expira_em: string | null
					status: string
					ultimo_erro: string | null
					criado_por: string | null
					criado_em: string
					atualizado_em: string
				}
				Insert: {
					id?: string
					cliente_id: string
					rede?: string
					modo?: string
					usuario: string
					nome_exibicao?: string | null
					foto_url?: string | null
					ig_user_id?: string | null
					token_expira_em?: string | null
					status?: string
					ultimo_erro?: string | null
					criado_por?: string | null
					criado_em?: string
					atualizado_em?: string
				}
				Update: {
					id?: string
					cliente_id?: string
					rede?: string
					modo?: string
					usuario?: string
					nome_exibicao?: string | null
					foto_url?: string | null
					ig_user_id?: string | null
					token_expira_em?: string | null
					status?: string
					ultimo_erro?: string | null
					criado_por?: string | null
					criado_em?: string
					atualizado_em?: string
				}
				Relationships: []
			}
			plany_contas_chaves: {
				Row: {
					conta_id: string
					token_criptografado: string
					atualizado_em: string
					meta_usuario_id: string | null
				}
				Insert: {
					conta_id: string
					token_criptografado: string
					atualizado_em?: string
					meta_usuario_id?: string | null
				}
				Update: {
					conta_id?: string
					token_criptografado?: string
					atualizado_em?: string
					meta_usuario_id?: string | null
				}
				Relationships: []
			}
			plany_eventos: {
				Row: {
					id: string
					post_id: string
					evento: string
					detalhes: Json
					usuario_id: string | null
					criado_em: string
				}
				Insert: {
					id?: string
					post_id: string
					evento: string
					detalhes?: Json
					usuario_id?: string | null
					criado_em?: string
				}
				Update: {
					id?: string
					post_id?: string
					evento?: string
					detalhes?: Json
					usuario_id?: string | null
					criado_em?: string
				}
				Relationships: []
			}
			plany_midias: {
				Row: {
					id: string
					post_id: string
					ordem: number
					tipo: string
					url_publica: string
					caminho_arquivo: string
					miniatura_url: string | null
					miniatura_caminho: string | null
					largura: number | null
					altura: number | null
					duracao_seg: number | null
					tamanho_bytes: number | null
					formato: string | null
					criado_em: string
					arquivo_apagado_em: string | null
				}
				Insert: {
					id?: string
					post_id: string
					ordem: number
					tipo: string
					url_publica: string
					caminho_arquivo: string
					miniatura_url?: string | null
					miniatura_caminho?: string | null
					largura?: number | null
					altura?: number | null
					duracao_seg?: number | null
					tamanho_bytes?: number | null
					formato?: string | null
					criado_em?: string
					arquivo_apagado_em?: string | null
				}
				Update: {
					id?: string
					post_id?: string
					ordem?: number
					tipo?: string
					url_publica?: string
					caminho_arquivo?: string
					miniatura_url?: string | null
					miniatura_caminho?: string | null
					largura?: number | null
					altura?: number | null
					duracao_seg?: number | null
					tamanho_bytes?: number | null
					formato?: string | null
					criado_em?: string
					arquivo_apagado_em?: string | null
				}
				Relationships: []
			}
			plany_posts: {
				Row: {
					id: string
					cliente_id: string
					conta_id: string
					tipo: string
					legenda: string
					colaboradores: string[]
					texto_alternativo: string | null
					capa_url: string | null
					capa_caminho: string | null
					capa_momento_ms: number | null
					mostrar_no_feed: boolean
					agendado_para: string | null
					status: string
					tentativas: number
					proxima_tentativa_em: string | null
					publicando_desde: string | null
					ig_container_id: string | null
					ig_media_id: string | null
					link_publicado: string | null
					erro_mensagem: string | null
					erro_tecnico: string | null
					criado_por: string | null
					publicado_em: string | null
					criado_em: string
					atualizado_em: string
				}
				Insert: {
					id?: string
					cliente_id: string
					conta_id: string
					tipo: string
					legenda?: string
					colaboradores?: string[]
					texto_alternativo?: string | null
					capa_url?: string | null
					capa_caminho?: string | null
					capa_momento_ms?: number | null
					mostrar_no_feed?: boolean
					agendado_para?: string | null
					status?: string
					tentativas?: number
					proxima_tentativa_em?: string | null
					publicando_desde?: string | null
					ig_container_id?: string | null
					ig_media_id?: string | null
					link_publicado?: string | null
					erro_mensagem?: string | null
					erro_tecnico?: string | null
					criado_por?: string | null
					publicado_em?: string | null
					criado_em?: string
					atualizado_em?: string
				}
				Update: {
					id?: string
					cliente_id?: string
					conta_id?: string
					tipo?: string
					legenda?: string
					colaboradores?: string[]
					texto_alternativo?: string | null
					capa_url?: string | null
					capa_caminho?: string | null
					capa_momento_ms?: number | null
					mostrar_no_feed?: boolean
					agendado_para?: string | null
					status?: string
					tentativas?: number
					proxima_tentativa_em?: string | null
					publicando_desde?: string | null
					ig_container_id?: string | null
					ig_media_id?: string | null
					link_publicado?: string | null
					erro_mensagem?: string | null
					erro_tecnico?: string | null
					criado_por?: string | null
					publicado_em?: string | null
					criado_em?: string
					atualizado_em?: string
				}
				Relationships: []
			}
			ponto_ajustes: {
				Row: {
					id: string
					colaborador_id: string
					data: string
					entrada: string | null
					almoco_saida: string | null
					almoco_volta: string | null
					saida: string | null
					motivo: string
					status: string
					resposta: string | null
					decidido_por: string | null
					decidido_em: string | null
					created_at: string
				}
				Insert: {
					id?: string
					colaborador_id: string
					data: string
					entrada?: string | null
					almoco_saida?: string | null
					almoco_volta?: string | null
					saida?: string | null
					motivo: string
					status?: string
					resposta?: string | null
					decidido_por?: string | null
					decidido_em?: string | null
					created_at?: string
				}
				Update: {
					id?: string
					colaborador_id?: string
					data?: string
					entrada?: string | null
					almoco_saida?: string | null
					almoco_volta?: string | null
					saida?: string | null
					motivo?: string
					status?: string
					resposta?: string | null
					decidido_por?: string | null
					decidido_em?: string | null
					created_at?: string
				}
				Relationships: []
			}
			ponto_registros: {
				Row: {
					id: string
					colaborador_id: string
					data: string
					entrada: string | null
					almoco_saida: string | null
					almoco_volta: string | null
					saida: string | null
					observacao: string | null
					editado_por: string | null
					editado_em: string | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					colaborador_id: string
					data: string
					entrada?: string | null
					almoco_saida?: string | null
					almoco_volta?: string | null
					saida?: string | null
					observacao?: string | null
					editado_por?: string | null
					editado_em?: string | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					colaborador_id?: string
					data?: string
					entrada?: string | null
					almoco_saida?: string | null
					almoco_volta?: string | null
					saida?: string | null
					observacao?: string | null
					editado_por?: string | null
					editado_em?: string | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			processos: {
				Row: {
					id: string
					numero: string | null
					nome: string
					secretaria: string | null
					responsavel: string | null
					prazo: string | null
					situacao: string
					etapas: Json
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					numero?: string | null
					nome: string
					secretaria?: string | null
					responsavel?: string | null
					prazo?: string | null
					situacao?: string
					etapas?: Json
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					numero?: string | null
					nome?: string
					secretaria?: string | null
					responsavel?: string | null
					prazo?: string | null
					situacao?: string
					etapas?: Json
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			projeto_templates: {
				Row: {
					id: string
					nome: string
					tipo: 'social_media' | 'design' | 'trafego' | 'impresso' | 'site' | 'outro'
					checklist: Json | null
					tarefas_padrao: Json | null
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					nome: string
					tipo?: 'social_media' | 'design' | 'trafego' | 'impresso' | 'site' | 'outro'
					checklist?: Json | null
					tarefas_padrao?: Json | null
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					nome?: string
					tipo?: 'social_media' | 'design' | 'trafego' | 'impresso' | 'site' | 'outro'
					checklist?: Json | null
					tarefas_padrao?: Json | null
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			projetos: {
				Row: {
					id: string
					responsavel_id: string | null
					template_id: string | null
					nome: string
					descricao: string | null
					status: 'suspenso' | 'em_construcao' | 'em_producao'
					created_at: string
					updated_at: string
					url: string | null
					repositorio: string | null
					hospedagem: string | null
					banco_dados: string | null
				}
				Insert: {
					id?: string
					responsavel_id?: string | null
					template_id?: string | null
					nome: string
					descricao?: string | null
					status?: 'suspenso' | 'em_construcao' | 'em_producao'
					created_at?: string
					updated_at?: string
					url?: string | null
					repositorio?: string | null
					hospedagem?: string | null
					banco_dados?: string | null
				}
				Update: {
					id?: string
					responsavel_id?: string | null
					template_id?: string | null
					nome?: string
					descricao?: string | null
					status?: 'suspenso' | 'em_construcao' | 'em_producao'
					created_at?: string
					updated_at?: string
					url?: string | null
					repositorio?: string | null
					hospedagem?: string | null
					banco_dados?: string | null
				}
				Relationships: []
			}
			rotina_conclusoes: {
				Row: {
					id: string
					item_id: string
					colaborador_id: string
					data: string
					created_at: string
				}
				Insert: {
					id?: string
					item_id: string
					colaborador_id: string
					data: string
					created_at?: string
				}
				Update: {
					id?: string
					item_id?: string
					colaborador_id?: string
					data?: string
					created_at?: string
				}
				Relationships: []
			}
			rotina_itens: {
				Row: {
					id: string
					cargo: string
					dia_semana: number
					titulo: string
					ordem: number
					created_at: string
				}
				Insert: {
					id?: string
					cargo?: string
					dia_semana: number
					titulo: string
					ordem?: number
					created_at?: string
				}
				Update: {
					id?: string
					cargo?: string
					dia_semana?: number
					titulo?: string
					ordem?: number
					created_at?: string
				}
				Relationships: []
			}
			sos_chamados: {
				Row: {
					id: string
					titulo: string
					descricao: string | null
					autor_nome: string | null
					autor_email: string | null
					rota: string | null
					status: string
					created_at: string
					updated_at: string
					imagem_url: string | null
					imagens: string[]
				}
				Insert: {
					id?: string
					titulo: string
					descricao?: string | null
					autor_nome?: string | null
					autor_email?: string | null
					rota?: string | null
					status?: string
					created_at?: string
					updated_at?: string
					imagem_url?: string | null
					imagens?: string[]
				}
				Update: {
					id?: string
					titulo?: string
					descricao?: string | null
					autor_nome?: string | null
					autor_email?: string | null
					rota?: string | null
					status?: string
					created_at?: string
					updated_at?: string
					imagem_url?: string | null
					imagens?: string[]
				}
				Relationships: []
			}
			transacoes: {
				Row: {
					id: string
					tipo: 'receita' | 'despesa'
					categoria: string | null
					descricao: string | null
					valor: number
					cliente_id: string | null
					contrato_id: string | null
					recorrente: boolean
					data_competencia: string
					data_pagamento: string | null
					status: 'previsto' | 'pago' | 'atrasado'
					created_at: string
					updated_at: string
				}
				Insert: {
					id?: string
					tipo: 'receita' | 'despesa'
					categoria?: string | null
					descricao?: string | null
					valor?: number
					cliente_id?: string | null
					contrato_id?: string | null
					recorrente?: boolean
					data_competencia?: string
					data_pagamento?: string | null
					status?: 'previsto' | 'pago' | 'atrasado'
					created_at?: string
					updated_at?: string
				}
				Update: {
					id?: string
					tipo?: 'receita' | 'despesa'
					categoria?: string | null
					descricao?: string | null
					valor?: number
					cliente_id?: string | null
					contrato_id?: string | null
					recorrente?: boolean
					data_competencia?: string
					data_pagamento?: string | null
					status?: 'previsto' | 'pago' | 'atrasado'
					created_at?: string
					updated_at?: string
				}
				Relationships: []
			}
			vault_chave: {
				Row: {
					id: boolean
					hash: string
					criada_por: string | null
					atualizada_em: string
				}
				Insert: {
					id?: boolean
					hash: string
					criada_por?: string | null
					atualizada_em?: string
				}
				Update: {
					id?: boolean
					hash?: string
					criada_por?: string | null
					atualizada_em?: string
				}
				Relationships: []
			}
			vault_liberacoes: {
				Row: {
					session_id: string
					user_id: string
					aberta_em: string
					ate: string
				}
				Insert: {
					session_id: string
					user_id: string
					aberta_em?: string
					ate: string
				}
				Update: {
					session_id?: string
					user_id?: string
					aberta_em?: string
					ate?: string
				}
				Relationships: []
			}
			vault_tentativas: {
				Row: {
					user_id: string
					erros: number
					travado_ate: string | null
				}
				Insert: {
					user_id: string
					erros?: number
					travado_ate?: string | null
				}
				Update: {
					user_id?: string
					erros?: number
					travado_ate?: string | null
				}
				Relationships: []
			}
		}
		Views: {
			v_financeiro_totais: {
				Row: {
					receitas: number | null
					despesas: number | null
				}
				Insert: {
					receitas?: number | null
					despesas?: number | null
				}
				Update: {
					receitas?: number | null
					despesas?: number | null
				}
				Relationships: []
			}
			v_lucro_cliente: {
				Row: {
					cliente_id: string | null
					nome: string | null
					receitas: number | null
					despesas: number | null
					lucro: number | null
				}
				Insert: {
					cliente_id?: string | null
					nome?: string | null
					receitas?: number | null
					despesas?: number | null
					lucro?: number | null
				}
				Update: {
					cliente_id?: string | null
					nome?: string | null
					receitas?: number | null
					despesas?: number | null
					lucro?: number | null
				}
				Relationships: []
			}
		}
		Functions: {
			[nome: string]: { Args: Record<string, unknown>; Returns: unknown }
		}
		Enums: {
			aprovacao_status: 'pendente' | 'aprovado' | 'alteracao_solicitada'
			cliente_status: 'ativo' | 'standby' | 'pausado' | 'inativo'
			colaborador_funcao: 'admin' | 'gestor' | 'social_media' | 'designer' | 'trafego' | 'ceo' | 'comercial' | 'digital_creator' | 'growth_manager' | 'financeiro' | 'videomaker'
			comentario_entidade: 'projeto' | 'tarefa' | 'conteudo' | 'cliente'
			conteudo_status: 'rascunho' | 'em_aprovacao' | 'aprovado' | 'programado' | 'publicado' | 'escrever_conteudo' | 'ideia' | 'aguardando_material' | 'pausar_material' | 'editar_video' | 'gravar_video' | 'criar_design' | 'aprovar_roteiro' | 'aprovar_conteudo' | 'programado_parcial' | 'programar' | 'programar_feed' | 'programar_stories' | 'programar_reels'
			conteudo_tipo: 'feed' | 'reels' | 'carrossel' | 'story'
			contrato_status: 'ativo' | 'suspenso' | 'encerrado'
			crm_atividade_tipo: 'ligacao' | 'reuniao' | 'email' | 'whatsapp' | 'tarefa' | 'nota'
			crm_negocio_status: 'aberto' | 'ganho' | 'perdido'
			interacao_tipo: 'reuniao' | 'ligacao' | 'email' | 'whatsapp' | 'nota'
			perm_nivel: 'nenhum' | 'ver' | 'editar' | 'excluir'
			projeto_status: 'suspenso' | 'em_construcao' | 'em_producao'
			projeto_tipo: 'social_media' | 'design' | 'trafego' | 'impresso' | 'site' | 'outro'
			transacao_status: 'previsto' | 'pago' | 'atrasado'
			transacao_tipo: 'receita' | 'despesa'
		}
		CompositeTypes: Record<string, never>
	}
}

/** Atalho: linha de uma tabela. Ex.: Row<'clientes'> */
export type Row<T extends keyof Database['public']['Tables']> =
	Database['public']['Tables'][T]['Row'];
/** Atalho: payload de insert. Ex.: Insert<'cliente_vault'> */
export type Insert<T extends keyof Database['public']['Tables']> =
	Database['public']['Tables'][T]['Insert'];
/** Atalho: payload de update. */
export type Update<T extends keyof Database['public']['Tables']> =
	Database['public']['Tables'][T]['Update'];

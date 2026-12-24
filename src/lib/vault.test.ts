import { describe, it, expect } from 'vitest';
import {
	DONO_NOVO,
	VAULT_CAMPOS_SEGREDO,
	acessoFromForm,
	agruparPorDono,
	casaComBusca,
	chaveDono,
	colunasDoDono,
	donoDoAcesso,
	filtrarAcessos,
	limparSegredos,
	segredosFromForm,
	semAcento,
	senhasRepetidas,
	validarAcesso,
	type VaultAcesso,
	type VaultDono,
	type VaultFiltro
} from './vault';

function acesso(parcial: Partial<VaultAcesso> & { id: string }): VaultAcesso {
	return {
		titulo: 'Acesso',
		categoria: null,
		url: null,
		login: null,
		senha: null,
		observacoes: null,
		responsavel_id: null,
		posicao: 0,
		updated_at: null,
		escopo: 'cliente',
		cliente_id: 'c1',
		projeto_id: null,
		pessoa_id: null,
		entra_por: null,
		dois_fatores: null,
		recuperacao: null,
		situacao: 'ativo',
		restrito: false,
		tipo: 'acesso',
		titular: null,
		tem_segredos: false,
		...parcial
	};
}

const DONOS: VaultDono[] = [
	{ escopo: 'cliente', id: 'c1', nome: 'Lojas Mari', imagem: null, detalhe: null },
	{ escopo: 'cliente', id: 'c2', nome: 'Casa do Tita', imagem: null, detalhe: null },
	{ escopo: 'projeto', id: 'p1', nome: 'DSpace', imagem: null, detalhe: null },
	{ escopo: 'pessoa', id: 'u1', nome: 'Bruno Santana', imagem: null, detalhe: null }
];
const nome = (chave: string) => DONOS.find((d) => chaveDono(d.escopo, d.id) === chave)?.nome ?? '';

const ITENS: VaultAcesso[] = [
	acesso({ id: '1', titulo: 'Instagram', categoria: 'Redes sociais', login: 'lojasmari', senha: 'abc' }),
	acesso({ id: '2', titulo: 'Domínio e hospedagem', cliente_id: 'c2', login: 'tita@x.com', senha: 'abc' }),
	acesso({ id: '3', titulo: 'Supabase', escopo: 'projeto', cliente_id: null, projeto_id: 'p1', senha: 'Abc' }),
	acesso({ id: '4', titulo: 'Netflix', escopo: 'pessoa', cliente_id: null, pessoa_id: 'u1', situacao: 'arquivado' }),
	acesso({ id: '5', titulo: 'Gmail', escopo: 'pessoa', cliente_id: null, pessoa_id: 'u1', situacao: 'conferir', senha: 'xyz' })
];

const FILTRO: VaultFiltro = { termo: '', escopo: 'tudo', dono: null, categoria: '', recorte: 'todos' };
const ids = (lista: VaultAcesso[]) => lista.map((a) => a.id);

describe('dono do acesso', () => {
	it('monta a chave pelo escopo', () => {
		expect(donoDoAcesso(ITENS[0])).toBe('cliente:c1');
		expect(donoDoAcesso(ITENS[2])).toBe('projeto:p1');
		expect(donoDoAcesso(ITENS[3])).toBe('pessoa:u1');
	});

	it('grava só a coluna do escopo', () => {
		expect(colunasDoDono('pessoa', 'u1')).toEqual({
			escopo: 'pessoa',
			cliente_id: null,
			projeto_id: null,
			pessoa_id: 'u1'
		});
		expect(colunasDoDono('cliente', 'c1').cliente_id).toBe('c1');
		expect(colunasDoDono('cliente', 'c1').pessoa_id).toBeNull();
	});
});

describe('busca', () => {
	it('ignora acento e maiúscula', () => {
		expect(semAcento('Domínio É')).toBe('dominio e');
		expect(casaComBusca(ITENS[1], 'DOMINIO', 'Casa do Tita')).toBe(true);
	});

	it('exige todas as palavras, em qualquer campo, inclusive o nome do dono', () => {
		expect(casaComBusca(ITENS[0], 'insta mari', 'Lojas Mari')).toBe(true);
		expect(casaComBusca(ITENS[0], 'insta tita', 'Lojas Mari')).toBe(false);
	});

	it('acha pelo texto das observações, sem as marcações', () => {
		const a = acesso({ id: 'o', observacoes: '<p>Recupera pelo <strong>celular</strong> da loja</p>' });
		expect(casaComBusca(a, 'celular loja', '')).toBe(true);
		expect(casaComBusca(a, 'strong', '')).toBe(false);
	});

	it('nunca procura dentro da senha', () => {
		expect(casaComBusca(ITENS[0], 'abc', 'Lojas Mari')).toBe(false);
	});

	it('busca vazia casa com tudo', () => {
		expect(casaComBusca(ITENS[0], '   ', '')).toBe(true);
	});
});

describe('senhas repetidas', () => {
	it('marca os dois lados da repetição e respeita maiúscula', () => {
		const r = senhasRepetidas(ITENS);
		expect([...r].sort()).toEqual(['1', '2']);
		expect(r.has('3')).toBe(false);
	});

	it('acesso sem senha nunca é repetido', () => {
		expect(senhasRepetidas([acesso({ id: 'a' }), acesso({ id: 'b' })]).size).toBe(0);
	});
});

describe('filtrarAcessos', () => {
	const repetidas = senhasRepetidas(ITENS);
	const filtrar = (f: Partial<VaultFiltro>) => ids(filtrarAcessos(ITENS, { ...FILTRO, ...f }, nome, repetidas));

	it('sem filtro mostra tudo menos o arquivado', () => {
		expect(filtrar({})).toEqual(['1', '2', '3', '5']);
	});

	it('a busca também acha o arquivado', () => {
		expect(filtrar({ termo: 'netflix' })).toEqual(['4']);
	});

	it('filtra por escopo e por dono (o dono vence o escopo)', () => {
		expect(filtrar({ escopo: 'cliente' })).toEqual(['1', '2']);
		expect(filtrar({ escopo: 'cliente', dono: 'pessoa:u1' })).toEqual(['5']);
	});

	it('recortes: repetidas, a conferir e arquivados', () => {
		expect(filtrar({ recorte: 'repetidas' })).toEqual(['1', '2']);
		expect(filtrar({ recorte: 'conferir' })).toEqual(['5']);
		expect(filtrar({ recorte: 'arquivados' })).toEqual(['4']);
	});

	it('filtra por categoria exata', () => {
		expect(filtrar({ categoria: 'Redes sociais' })).toEqual(['1']);
	});
});

describe('agruparPorDono', () => {
	it('ordena cliente, projeto, pessoa e depois por nome', () => {
		const grupos = agruparPorDono(ITENS, DONOS);
		expect(grupos.map((g) => g.dono.nome)).toEqual(['Casa do Tita', 'Lojas Mari', 'DSpace', 'Bruno Santana']);
	});

	it('dentro do dono, vale a posição e depois o nome', () => {
		const grupos = agruparPorDono(ITENS, DONOS);
		expect(ids(grupos[3].itens)).toEqual(['5', '4']);
	});

	it('dono que o cadastro não devolveu não some: entra com nome genérico', () => {
		const grupos = agruparPorDono([acesso({ id: 'z', cliente_id: 'sumido' })], DONOS);
		expect(grupos).toHaveLength(1);
		expect(grupos[0].dono).toMatchObject({ escopo: 'cliente', id: 'sumido', nome: 'Cliente' });
	});
});

describe('formulário', () => {
	function form(campos: Record<string, string>) {
		const fd = new FormData();
		for (const [k, v] of Object.entries(campos)) fd.set(k, v);
		return fd;
	}

	it('lê o dono, os campos novos e não mexe no responsável', () => {
		const v = acessoFromForm(
			form({ titulo: ' Gmail ', escopo: 'pessoa', dono_id: 'u1', entra_por: 'Google: a@b.com', situacao: 'conferir' })
		);
		expect(v).toMatchObject({
			titulo: 'Gmail',
			escopo: 'pessoa',
			dono_id: 'u1',
			entra_por: 'Google: a@b.com',
			situacao: 'conferir',
			restrito: false
		});
		expect('responsavel_id' in v).toBe(false);
		expect(validarAcesso(v)).toBeNull();
	});

	it('"só a direção" vale só em acesso de cliente', () => {
		expect(acessoFromForm(form({ titulo: 'x', escopo: 'cliente', dono_id: 'c1', restrito: 'on' })).restrito).toBe(true);
		expect(acessoFromForm(form({ titulo: 'x', escopo: 'pessoa', dono_id: 'u1', restrito: 'on' })).restrito).toBe(false);
	});

	it('escopo e situação desconhecidos não passam', () => {
		const v = acessoFromForm(form({ titulo: 'x', escopo: 'agencia', dono_id: 'c1', situacao: 'apagado' }));
		expect(v.escopo).toBeNull();
		expect(v.situacao).toBe('ativo');
		expect(validarAcesso(v)).toBe('Escolha de quem é este acesso.');
	});

	it('exige o nome do acesso', () => {
		expect(validarAcesso(acessoFromForm(form({ escopo: 'cliente', dono_id: 'c1' })))).toBe(
			'O nome do acesso é obrigatório.'
		);
	});
});

describe('financeiro', () => {
	function form(campos: Record<string, string>) {
		const fd = new FormData();
		for (const [k, v] of Object.entries(campos)) fd.set(k, v);
		return fd;
	}

	it('nunca guarda senha em texto e leva o titular', () => {
		const v = acessoFromForm(
			form({ tipo: 'financeiro', titulo: 'Banco', escopo: 'pessoa', dono_id: 'u1', senha: 'nao-pode', titular: 'Fulano' })
		);
		expect(v).toMatchObject({ tipo: 'financeiro', senha: null, titular: 'Fulano', restrito: false });
	});

	it('financeiro de cliente é sempre "só a direção"', () => {
		const v = acessoFromForm(form({ tipo: 'financeiro', titulo: 'Banco', escopo: 'cliente', dono_id: 'c1' }));
		expect(v.restrito).toBe(true);
	});

	it('acesso comum não ganha titular', () => {
		const v = acessoFromForm(form({ titulo: 'Gmail', escopo: 'pessoa', dono_id: 'u1', titular: 'Fulano' }));
		expect(v).toMatchObject({ tipo: 'acesso', titular: null });
	});

	it('lê só os campos sigilosos preenchidos', () => {
		const s = segredosFromForm(form({ segredo_agencia: ' 0001 ', segredo_conta: '', segredo_codigo: '123', segredo_invasor: 'x' }));
		expect(s).toEqual({ agencia: '0001', codigo: '123' });
	});

	it('o que volta do banco passa por uma lista fechada de campos', () => {
		expect(limparSegredos({ agencia: '0001', conta: 12345, estranho: 'x', pix: '  ' })).toEqual({ agencia: '0001' });
		expect(limparSegredos(null)).toEqual({});
		expect(limparSegredos('texto')).toEqual({});
	});

	it('o recorte financeiro mostra só banco, cartão e carteira', () => {
		const itens = [...ITENS, acesso({ id: 'f', titulo: 'Banco', tipo: 'financeiro', titular: 'Ciclano Souza', tem_segredos: true })];
		const r = filtrarAcessos(itens, { ...FILTRO, recorte: 'financeiro' }, nome, new Set());
		expect(ids(r)).toEqual(['f']);
		// e a busca acha pelo titular
		expect(ids(filtrarAcessos(itens, { ...FILTRO, termo: 'ciclano' }, nome, new Set()))).toEqual(['f']);
	});

	it('os campos sigilosos têm ids únicos', () => {
		const idsDosCampos = VAULT_CAMPOS_SEGREDO.map((c) => c.id);
		expect(new Set(idsDosCampos).size).toBe(idsDosCampos.length);
	});

	it('projeto novo só vale quando o dono é projeto', () => {
		const fd = (escopo: string) => {
			const f = new FormData();
			f.set('titulo', 'GitHub');
			f.set('escopo', escopo);
			f.set('dono_id', DONO_NOVO);
			return acessoFromForm(f);
		};
		expect(validarAcesso(fd('projeto'))).toBeNull();
		expect(validarAcesso(fd('cliente'))).toBe('Escolha de quem é este acesso.');
	});
});

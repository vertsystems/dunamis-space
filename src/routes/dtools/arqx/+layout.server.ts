import { exigirPermissao } from '$lib/server/permissao';
import type { LayoutServerLoad } from './$types';

// ARQx: o trabalho todo acontece no navegador e nada é gravado no banco. O servidor só confere
// se a pessoa pode abrir a ferramenta (módulo 'arqx', nível 'ver').
export const load: LayoutServerLoad = async ({ locals }) => {
	exigirPermissao(locals, 'arqx', 'ver');
	return {};
};

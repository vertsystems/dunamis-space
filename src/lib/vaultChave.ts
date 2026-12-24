// Chave de 4 dígitos do Vault (migration 0122): o que a tela sabe sobre ela.
// Quem confere, conta os erros e segura os 7 dias é o banco; aqui só há textos e datas.

export type EstadoChave = {
	/** Já existe uma chave? Sem ela o cofre fica fechado até a direção criar. */
	criada: boolean;
	/** Este login, neste aparelho, está dentro dos 7 dias. */
	liberado: boolean;
	ate: string | null;
	travado_ate: string | null;
	/** Só a direção cria e troca a chave. */
	direcao: boolean;
	/** Falha ao consultar o banco: a tela mostra e o cofre continua fechado. */
	falha?: string | null;
};

export type RespostaChave = { ate?: string; erro?: string; restam?: number; travado_ate?: string };

export const CHAVE_RX = /^[0-9]{4}$/;

/** "às 14:30", com o dia quando não é hoje. */
export function quando(iso: string, agora = new Date()): string {
	const fuso = { timeZone: 'America/Sao_Paulo' } as const;
	const d = new Date(iso);
	const dia = (x: Date) => x.toLocaleDateString('pt-BR', { ...fuso, day: '2-digit', month: '2-digit' });
	const hora = d.toLocaleTimeString('pt-BR', { ...fuso, hour: '2-digit', minute: '2-digit' });
	return dia(d) === dia(agora) ? `às ${hora}` : `em ${dia(d)}, às ${hora}`;
}

/** Texto para a pessoa, a partir da resposta do banco. */
export function mensagemDaChave(r: RespostaChave, agora = new Date()): string {
	switch (r.erro) {
		case 'errada':
			return r.restam === 1
				? 'Chave errada. Mais um erro trava o Vault por um tempo.'
				: `Chave errada. Restam ${r.restam ?? 0} tentativas.`;
		case 'travado':
			return r.travado_ate
				? `Muitas tentativas erradas. Tente de novo ${quando(r.travado_ate, agora)}.`
				: 'Muitas tentativas erradas. Tente de novo mais tarde.';
		case 'formato':
			return 'A chave tem 4 números.';
		case 'obvia':
			return 'Chave fácil de adivinhar. Evite sequência, número repetido e ano.';
		case 'ja_existe':
			return 'A chave já foi criada. Recarregue a página e digite-a.';
		case 'sem_chave':
			return 'A chave ainda não foi criada.';
		case 'sessao':
			return 'Seu login não foi reconhecido. Saia da conta e entre de novo.';
		default:
			return 'Não foi possível conferir a chave. Tente de novo.';
	}
}

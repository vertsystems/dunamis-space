// ARQx — ícone e cor de cada ferramenta (topo, tela inicial) e ícone de cada tipo de arquivo
// (lista e resultado). Ferramenta nova ganha ícone e tom aqui.
import { Combine, FileArchive, FileImage, FileText, Image, Images, LayoutGrid, Shrink } from '@lucide/svelte';
import { toneClasses } from '$lib/components/ui';
import type { TipoArquivo } from '$lib/arqx/arquivos';
import type { FerramentaId, TipoDeSaida } from '$lib/arqx/tipos';

export type IconeLucide = typeof Combine;

export const ICONE_INICIO: IconeLucide = LayoutGrid;

export const ICONE_DA_FERRAMENTA: Record<FerramentaId, IconeLucide> = {
	juntar: Combine,
	comprimir: Shrink,
	'pdf-para-jpg': FileImage,
	'jpg-para-pdf': Images
};

/**
 * Um tom por ferramenta, como no iLovePDF: depois de umas vezes a pessoa acha a ferramenta pela
 * cor. São os tons do Badge (já medidos para contraste AA), então seguem o tema do dspace.
 */
export const TOM_DA_FERRAMENTA: Record<FerramentaId, string> = {
	juntar: toneClasses.brand,
	comprimir: toneClasses.success,
	'pdf-para-jpg': toneClasses.warning,
	'jpg-para-pdf': toneClasses.info
};

/** PDF e arquivo desconhecido: folha; qualquer imagem (até a recusada, como HEIC): foto. */
export function iconeDoArquivo(tipo: TipoArquivo): IconeLucide {
	return tipo === 'pdf' || tipo === 'outro' ? FileText : Image;
}

export function iconeDaSaida(tipo: TipoDeSaida): IconeLucide {
	if (tipo === 'application/zip') return FileArchive;
	if (tipo === 'image/jpeg') return FileImage;
	return FileText;
}

/** Nome curto do formato, para botão e texto ("Baixar PDF"). */
export function formatoDaSaida(tipo: TipoDeSaida): string {
	if (tipo === 'application/zip') return 'ZIP';
	if (tipo === 'image/jpeg') return 'JPG';
	return 'PDF';
}

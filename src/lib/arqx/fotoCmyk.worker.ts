// ARQx — worker do Comprimir: refaz as fotos cinza e CMYK (abrir o JPEG, reduzir e gravar de novo)
// fora da aba principal, para a tela seguir respondendo (ver refazedorNoWorker em comprimir.ts).
// Roda no próprio navegador, como o resto do ARQx: nada sai do aparelho.
//
// Importa tudo de forma estática (sem import()): o Vite empacota worker como um arquivo só, e
// import() dentro dele pediria outro formato de build.

// @ts-ignore -- o pdf.js não publica tipos para os decodificadores de imagem
import { JpegImage, setVerbosityLevel } from 'pdfjs-dist/image_decoders/pdf.image_decoders.min.mjs';
import { refazerFoto, type ClasseJpegImage, type PedidoFoto } from './jpegCru';

(setVerbosityLevel as ((nivel: number) => void) | undefined)?.(0); // sem aviso de ICC no console a cada foto

type Pedido = { id: number; pedido: PedidoFoto };

self.onmessage = (e: MessageEvent<Pedido>) => {
	const { id, pedido } = e.data;
	try {
		const jpeg = refazerFoto(pedido, JpegImage as ClasseJpegImage);
		// O JPEG novo volta sem cópia (transfer).
		self.postMessage({ id, jpeg }, { transfer: jpeg ? [jpeg.buffer] : [] });
	} catch (erro) {
		// Foto que não abriu: a aba deixa a original no lugar.
		self.postMessage({ id, erro: String((erro as Error)?.message ?? erro) });
	}
};

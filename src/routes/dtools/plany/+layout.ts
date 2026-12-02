// O estado do Plany ($lib/plany/estado.svelte) é um só por aba: sem SSR, ele não é montado
// no servidor nem dividido entre quem acessa. Os dados vêm do +layout.server.ts.
export const ssr = false;

// A DataTable passa o data e o columns ao TanStack como getters, para seguir o que a tela
// manda. Só que o createTable() do table-core espalha as opções ({ ...padrões, ...opções }):
// o getter é lido uma vez, e a tabela fica presa às linhas do momento em que nasceu. Trocar
// de aba, filtrar ou recarregar com a tabela na tela continuava mostrando as linhas antigas
// (achado na Fila do Plany em 02/12/2026; vinha desde a primeira DataTable, em julho).
// Isto recoloca os dois como leitura viva no table.options, que o table-core consulta a
// cada getRowModel() e getHeaderGroups().

import type { ColumnDef, Table } from '@tanstack/table-core';

export function manterVivos<T>(table: Table<T>, ler: { data: () => T[]; columns: () => ColumnDef<T, unknown>[] }): Table<T> {
	Object.defineProperty(table.options, 'data', { get: ler.data, enumerable: true, configurable: true });
	Object.defineProperty(table.options, 'columns', { get: ler.columns, enumerable: true, configurable: true });
	return table;
}

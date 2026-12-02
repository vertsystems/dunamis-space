import { describe, expect, it } from 'vitest';
import { createTable, getCoreRowModel, type ColumnDef } from '@tanstack/table-core';
import { manterVivos } from './tabelaViva';

type L = { a: number };
const criar = (ler: () => L[]) =>
	createTable<L>({
		get data() {
			return ler();
		},
		columns: [{ accessorKey: 'a' }] as ColumnDef<L, unknown>[],
		state: { columnPinning: { left: [], right: [] } },
		onStateChange() {},
		getCoreRowModel: getCoreRowModel(),
		renderFallbackValue: null
	});

describe('DataTable segue o data da tela', () => {
	it('sem o conserto, o table-core fica com as linhas do começo', () => {
		let data: L[] = [{ a: 1 }, { a: 2 }];
		const t = criar(() => data);
		data = [{ a: 9 }];
		expect(t.getRowModel().rows).toHaveLength(2);
	});
	it('com manterVivos, trocar o data troca as linhas (aba, filtro, recarga)', () => {
		let data: L[] = [{ a: 1 }, { a: 2 }];
		let columns: ColumnDef<L, unknown>[] = [{ accessorKey: 'a' }];
		const t = manterVivos(criar(() => data), { data: () => data, columns: () => columns });
		expect(t.getRowModel().rows).toHaveLength(2);
		data = [{ a: 9 }];
		expect(t.getRowModel().rows.map((r) => r.original.a)).toEqual([9]);
		columns = [{ accessorKey: 'a', id: 'outra' }];
		expect(t.getAllLeafColumns().map((c) => c.id)).toEqual(['outra']);
	});
});

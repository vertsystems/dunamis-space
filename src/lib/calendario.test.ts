import { describe, expect, it } from 'vitest';
import { diaInicialDaAgenda } from './calendario';

describe('diaInicialDaAgenda', () => {
	it('abre em hoje quando hoje cai no mês', () => {
		expect(diaInicialDaAgenda(2026, 11, '2026-12-01', ['2026-12-05'])).toBe('2026-12-01');
	});

	it('fora do mês de hoje, abre no primeiro dia do mês com post', () => {
		expect(
			diaInicialDaAgenda(2027, 0, '2026-12-01', ['2027-01-20', '2027-01-07', '2027-01-12'])
		).toBe('2027-01-07');
	});

	it('ignora posts dos dias que vazam do mês vizinho na grade', () => {
		// A grade de janeiro começa em 28/12: post ali não é "do mês".
		expect(diaInicialDaAgenda(2027, 0, '2026-12-01', ['2026-12-28', '2027-01-15'])).toBe(
			'2027-01-15'
		);
	});

	it('mês sem post nenhum abre no dia 1', () => {
		expect(diaInicialDaAgenda(2027, 1, '2026-12-01', [])).toBe('2027-02-01');
	});
});

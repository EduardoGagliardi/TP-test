import { describe, it, expect } from 'vitest';
import { simplifyDebts } from '../../src/domain/simplify';

describe('simplifyDebts', () => {
  it('returns no settlements for empty balances', () => {
    expect(simplifyDebts({})).toEqual([]);
  });

  it('produces one settlement for two members', () => {
    const result = simplifyDebts({ a: 10, b: -10 });
    expect(result).toEqual([{ from: 'b', to: 'a', amount: 10 }]);
  });

  it('ignores members with zero balance', () => {
    const result = simplifyDebts({ a: 10, b: 0, c: -10 });
    expect(result).toEqual([{ from: 'c', to: 'a', amount: 10 }]);
  });

  it('settles multiple debtors against one creditor with minimal settlements', () => {
    const result = simplifyDebts({ a: 30, b: -20, c: -10 });
    expect(result).toHaveLength(2);
    expect(result).toContainEqual({ from: 'b', to: 'a', amount: 20 });
    expect(result).toContainEqual({ from: 'c', to: 'a', amount: 10 });
  });

  it('handles multiple creditors and debtors with minimum settlement count', () => {
    // a: +30, b: -20, c: -10, d: 0
    // Minimum: 2 settlements — b→a:20 and c→a:10
    const result = simplifyDebts({ a: 30, b: -20, c: -10, d: 0 });
    expect(result).toHaveLength(2);
    expect(result).toContainEqual({ from: 'b', to: 'a', amount: 20 });
    expect(result).toContainEqual({ from: 'c', to: 'a', amount: 10 });
  });

  it('resolves cross-debts between two creditors and two debtors', () => {
    // a: +10, b: +5, c: -10, d: -5
    const result = simplifyDebts({ a: 10, b: 5, c: -10, d: -5 });
    expect(result).toHaveLength(2);
    const total = result.reduce((sum, s) => sum + s.amount, 0);
    expect(total).toBeCloseTo(15, 2);
    result.forEach(s => expect(s.amount).toBeGreaterThan(0));
  });

  it('produces amounts rounded to two decimal places', () => {
    const result = simplifyDebts({ a: 10.005, b: -10.005 });
    expect(result).toHaveLength(1);
    expect(result[0].amount).toBe(Math.round(10.005 * 100) / 100);
  });

  it('produces the minimum number of settlements for a complex case', () => {
    // 4 people, a gets +30, b owes -20, c owes -10
    const result = simplifyDebts({ a: 30, b: -20, c: -10, d: 0 });
    expect(result).toHaveLength(2);
  });

  it('stops when all debtors are resolved (more creditors than debtors)', () => {
    // a: +20, b: +10, c: -30 → 2 settlements max: c→a:20, c→b:10
    const result = simplifyDebts({ a: 20, b: 10, c: -30 });
    expect(result).toHaveLength(2);
    const total = result.reduce((s, r) => s + r.amount, 0);
    expect(total).toBeCloseTo(30, 2);
    expect(result.every(s => s.from === 'c')).toBe(true);
  });

  it('stops when all creditors are resolved (more debtors than creditors)', () => {
    // a: +30, b: -10, c: -10, d: -10 → 3 settlements: b→a:10, c→a:10, d→a:10
    const result = simplifyDebts({ a: 30, b: -10, c: -10, d: -10 });
    expect(result).toHaveLength(3);
    const total = result.reduce((s, r) => s + r.amount, 0);
    expect(total).toBeCloseTo(30, 2);
    expect(result.every(s => s.to === 'a')).toBe(true);
  });

  it('handles a debtor whose debt spans two creditors', () => {
    // a: +20, b: +10, c: -30 → c settles with a (20) then b (10)
    const result = simplifyDebts({ a: 20, b: 10, c: -30 });
    expect(result).toContainEqual(expect.objectContaining({ from: 'c', to: 'a', amount: 20 }));
    expect(result).toContainEqual(expect.objectContaining({ from: 'c', to: 'b', amount: 10 }));
  });
});

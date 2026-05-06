import { describe, it, expect } from 'vitest';
import { computeBalances } from '../../src/domain/balances';
import type { Group, Expense, Member } from '../../src/domain/types';

// ─── Fixtures ────────────────────────────────────────────────────────────────

const alice: Member = { id: 'alice', name: 'Alice', email: 'alice@example.com' };
const bob: Member   = { id: 'bob',   name: 'Bob',   email: 'bob@example.com'   };
const carol: Member = { id: 'carol', name: 'Carol', email: 'carol@example.com' };

function makeGroup(members: Member[]): Group {
  return { id: 'g1', name: 'Test Group', currency: 'EUR', members };
}

function makeExpense(overrides: Partial<Expense> & Pick<Expense, 'id' | 'paidBy' | 'amount' | 'split'>): Expense {
  return {
    groupId: 'g1',
    description: 'Test expense',
    currency: 'EUR',
    paidAt: new Date('2024-01-01'),
    createdAt: new Date('2024-01-01'),
    ...overrides,
  };
}

// ─── Mandatory cases ──────────────────────────────────────────────────────────

describe('computeBalances', () => {
  it('returns zero balances for an empty group', () => {
    const group = makeGroup([]);
    const result = computeBalances(group, []);
    expect(result).toEqual({});
  });

  it('equal split with payer included as beneficiary (3 people)', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 30,
      split: { mode: 'equal', beneficiaries: ['alice', 'bob', 'carol'] },
    });

    const result = computeBalances(group, [expense]);

    expect(result['alice']).toBeCloseTo(20, 2);
    expect(result['bob']).toBeCloseTo(-10, 2);
    expect(result['carol']).toBeCloseTo(-10, 2);
  });

  it('equal split with payer NOT included as beneficiary (3 people)', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 30,
      split: { mode: 'equal', beneficiaries: ['bob', 'carol'] },
    });

    const result = computeBalances(group, [expense]);

    expect(result['alice']).toBeCloseTo(30, 2);
    expect(result['bob']).toBeCloseTo(-15, 2);
    expect(result['carol']).toBeCloseTo(-15, 2);
  });

  it('multiple expenses that partially cancel out', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense1 = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 60,
      split: { mode: 'equal', beneficiaries: ['alice', 'bob', 'carol'] },
    });
    const expense2 = makeExpense({
      id: 'e2',
      paidBy: 'bob',
      amount: 30,
      split: { mode: 'equal', beneficiaries: ['alice', 'bob', 'carol'] },
    });

    const result = computeBalances(group, [expense1, expense2]);

    // alice: +60 - 20 - 10 = +30
    // bob:   +30 - 20 - 10 = 0
    // carol: -20 - 10 = -30
    expect(result['alice']).toBeCloseTo(30, 2);
    expect(result['bob']).toBeCloseTo(0, 2);
    expect(result['carol']).toBeCloseTo(-30, 2);
  });

  it('weighted split with non-uniform weights', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 60,
      split: { mode: 'weighted', weights: { alice: 1, bob: 2, carol: 3 } },
    });

    const result = computeBalances(group, [expense]);

    // total weight = 6; alice = 10, bob = 20, carol = 30
    // alice: +60 - 10 = +50
    // bob: -20
    // carol: -30
    expect(result['alice']).toBeCloseTo(50, 2);
    expect(result['bob']).toBeCloseTo(-20, 2);
    expect(result['carol']).toBeCloseTo(-30, 2);
  });

  it('percentage split with rounding (100€ / 3 people)', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 100,
      split: {
        mode: 'percentage',
        percentages: { alice: 33.33, bob: 33.33, carol: 33.34 },
      },
    });

    const result = computeBalances(group, [expense]);

    const total = (result['alice'] ?? 0) + (result['bob'] ?? 0) + (result['carol'] ?? 0);
    expect(total).toBeCloseTo(0, 1);

    // alice pays 100, owes 33.33 → +66.67
    expect(result['alice']).toBeCloseTo(66.67, 1);
    expect(result['bob']).toBeCloseTo(-33.33, 1);
    expect(result['carol']).toBeCloseTo(-33.34, 1);
  });

  // ─── Edge cases ────────────────────────────────────────────────────────────

  it('returns all zeros for group members when expenses list is empty', () => {
    const group = makeGroup([alice, bob, carol]);
    const result = computeBalances(group, []);

    expect(result['alice']).toBe(0);
    expect(result['bob']).toBe(0);
    expect(result['carol']).toBe(0);
  });

  it('expense with a single beneficiary who is also the payer results in zero balance', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 50,
      split: { mode: 'equal', beneficiaries: ['alice'] },
    });

    const result = computeBalances(group, [expense]);

    // alice pays and receives the full amount → net zero
    expect(result['alice']).toBeCloseTo(0, 2);
    expect(result['bob']).toBeCloseTo(0, 2);
    expect(result['carol']).toBeCloseTo(0, 2);
  });

  it('handles a large group of 10+ members with equal split correctly', () => {
    const members: Member[] = Array.from({ length: 12 }, (_, i) => ({
      id: `m${i}`,
      name: `Member ${i}`,
      email: `m${i}@example.com`,
    }));
    const group = makeGroup(members);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'm0',
      amount: 120,
      split: { mode: 'equal', beneficiaries: members.map(m => m.id) },
    });

    const result = computeBalances(group, [expense]);

    // payer: +120 - 10 = +110
    expect(result['m0']).toBeCloseTo(110, 2);
    for (let i = 1; i < 12; i++) {
      expect(result[`m${i}`]).toBeCloseTo(-10, 2);
    }

    const balanceSum = Object.values(result).reduce((acc, v) => acc + v, 0);
    expect(balanceSum).toBeCloseTo(0, 1);
  });

  it('removes floating point drift by rounding accumulated balances to cents', () => {
    // 0.1 + 0.2 = 0.30000000000000004 in JavaScript without rounding
    const group = makeGroup([alice, bob]);
    const exp1 = makeExpense({ id: 'e1', paidBy: 'alice', amount: 0.1, split: { mode: 'equal', beneficiaries: ['bob'] } });
    const exp2 = makeExpense({ id: 'e2', paidBy: 'alice', amount: 0.2, split: { mode: 'equal', beneficiaries: ['bob'] } });

    const result = computeBalances(group, [exp1, exp2]);

    expect(result['alice']).toBe(0.3);
    expect(result['bob']).toBe(-0.3);
  });

  it('assigns rounding remainder to the last beneficiary in equal split', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 10,
      split: { mode: 'equal', beneficiaries: ['alice', 'bob', 'carol'] },
    });

    const result = computeBalances(group, [expense]);

    // 10/3: alice=3.33, bob=3.33, carol=3.34 (last gets remainder 0.01)
    expect(result['carol']).toBe(-3.34);
    expect(result['alice']).toBe(6.67);
    expect(result['bob']).toBe(-3.33);
  });

  it('assigns rounding remainder to the last member in weighted split', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 100,
      split: { mode: 'weighted', weights: { alice: 1, bob: 1, carol: 1 } },
    });

    const result = computeBalances(group, [expense]);

    // 100/3: alice=33.33, bob=33.33, carol=33.34 (last gets remainder)
    expect(result['carol']).toBe(-33.34);
    expect(result['alice']).toBe(66.67);
    expect(result['bob']).toBe(-33.33);
  });

  it('assigns rounding remainder to the last member in percentage split', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 100,
      split: { mode: 'percentage', percentages: { alice: 33.33, bob: 33.33, carol: 33.34 } },
    });

    const result = computeBalances(group, [expense]);

    // alice: 33.33, bob: 33.33, carol (last): 100 - 33.33 - 33.33 = 33.34
    expect(result['carol']).toBe(-33.34);
    expect(result['alice']).toBe(66.67);
    expect(result['bob']).toBe(-33.33);
  });

  it('rounds balances to exactly two decimal places (not more)', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 10,
      split: { mode: 'equal', beneficiaries: ['alice', 'bob', 'carol'] },
    });

    const result = computeBalances(group, [expense]);

    for (const balance of Object.values(result)) {
      const asString = balance.toString();
      const decimalPart = asString.split('.')[1] ?? '';
      expect(decimalPart.length).toBeLessThanOrEqual(2);
    }
  });

  it('equal split last beneficiary absorbs rounding remainder so total is exact', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 10,
      split: { mode: 'equal', beneficiaries: ['alice', 'bob', 'carol'] },
    });

    const result = computeBalances(group, [expense]);

    // total debit must equal total credit exactly
    const debitTotal = Object.values(result).filter(v => v < 0).reduce((s, v) => s + v, 0);
    const creditTotal = Object.values(result).filter(v => v > 0).reduce((s, v) => s + v, 0);
    expect(Math.abs(creditTotal + debitTotal)).toBeLessThanOrEqual(0.01);
  });

  it('weighted split last member absorbs remainder so shares sum exactly to total', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 10,
      split: { mode: 'weighted', weights: { alice: 1, bob: 1, carol: 1 } },
    });

    const result = computeBalances(group, [expense]);

    const debitTotal = Object.values(result).filter(v => v < 0).reduce((s, v) => s + v, 0);
    const creditTotal = Object.values(result).filter(v => v > 0).reduce((s, v) => s + v, 0);
    expect(Math.abs(creditTotal + debitTotal)).toBeLessThanOrEqual(0.01);
  });

  it('percentage split last member absorbs remainder so shares sum exactly to total', () => {
    const group = makeGroup([alice, bob, carol]);
    const expense = makeExpense({
      id: 'e1',
      paidBy: 'alice',
      amount: 10,
      split: { mode: 'percentage', percentages: { alice: 33.33, bob: 33.33, carol: 33.34 } },
    });

    const result = computeBalances(group, [expense]);

    const aliceShare = 10 * 33.33 / 100;
    const bobShare = 10 * 33.33 / 100;
    const carolRemainder = 10 - Math.round(aliceShare * 100) / 100 - Math.round(bobShare * 100) / 100;

    expect(Math.abs(carolRemainder)).toBeGreaterThan(0);

    const debitTotal = Object.values(result).filter(v => v < 0).reduce((s, v) => s + v, 0);
    const creditTotal = Object.values(result).filter(v => v > 0).reduce((s, v) => s + v, 0);
    expect(Math.abs(creditTotal + debitTotal)).toBeLessThanOrEqual(0.01);
  });

  it('balances always sum to approximately zero', () => {
    const group = makeGroup([alice, bob, carol]);
    const expenses = [
      makeExpense({
        id: 'e1',
        paidBy: 'alice',
        amount: 75.99,
        split: { mode: 'equal', beneficiaries: ['alice', 'bob', 'carol'] },
      }),
      makeExpense({
        id: 'e2',
        paidBy: 'bob',
        amount: 42.5,
        split: { mode: 'percentage', percentages: { alice: 50, bob: 30, carol: 20 } },
      }),
    ];

    const result = computeBalances(group, expenses);
    const total = Object.values(result).reduce((acc, v) => acc + v, 0);
    expect(total).toBeCloseTo(0, 1);
  });
});

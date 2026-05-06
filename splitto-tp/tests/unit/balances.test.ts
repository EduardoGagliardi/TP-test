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

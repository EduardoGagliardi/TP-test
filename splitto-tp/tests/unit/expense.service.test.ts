import { describe, it, expect, vi } from 'vitest';
import { ExpenseService } from '../../src/domain/expense.service';
import type { ExpenseRepository } from '../../src/ports/expense.repository';
import type { EmailNotifier } from '../../src/ports/notifier';
import type { Clock } from '../../src/ports/clock';
import type { IdGenerator } from '../../src/ports/id-generator';
import type { Logger } from '../../src/ports/logger';
import type { Expense } from '../../src/domain/types';

// ─── DUMMY ───────────────────────────────────────────────────────────────────
// A logger whose output we do not care about at all in these tests.
const dummyLogger: Logger = {
  info: () => {},
  error: () => {},
};

// ─── STUB ────────────────────────────────────────────────────────────────────
// Returns pre-programmed values: a fixed timestamp and a fixed id.
const FIXED_DATE = new Date('2024-06-01T12:00:00Z');
const FIXED_ID = 'expense-fixed-id';

const stubClock: Clock = {
  now: () => FIXED_DATE,
};

const stubIdGenerator: IdGenerator = {
  next: () => FIXED_ID,
};

// ─── FAKE ────────────────────────────────────────────────────────────────────
// A real working implementation of ExpenseRepository backed by an in-memory Map.
class FakeExpenseRepository implements ExpenseRepository {
  private readonly store = new Map<string, Expense>();

  async save(expense: Expense): Promise<void> {
    this.store.set(expense.id, expense);
  }

  async findById(id: string): Promise<Expense | null> {
    return this.store.get(id) ?? null;
  }

  async findByGroupId(groupId: string): Promise<Expense[]> {
    return [...this.store.values()].filter(e => e.groupId === groupId);
  }

  async findInDateRange(groupId: string, from: Date, to: Date): Promise<Expense[]> {
    return [...this.store.values()].filter(
      e => e.groupId === groupId && e.paidAt >= from && e.paidAt <= to,
    );
  }

  has(id: string): boolean {
    return this.store.has(id);
  }
}

// ─── SPY ─────────────────────────────────────────────────────────────────────
// Records calls to notifyGroupMembers so we can assert on them.
function makeSpyNotifier() {
  const calls: Array<{ groupId: string; message: string }> = [];
  const notifier: EmailNotifier = {
    async notifyGroupMembers(groupId, message) {
      calls.push({ groupId, message });
    },
  };
  return { notifier, calls };
}

// ─── MOCK ────────────────────────────────────────────────────────────────────
// Strict: throws if notifyGroupMembers is called when it should not be.
const mockNotifierThatMustNotBeCalled: EmailNotifier = {
  async notifyGroupMembers(groupId, message) {
    throw new Error(
      `notifyGroupMembers must NOT be called, but was called with groupId=${groupId}, message=${message}`,
    );
  },
};

// ─── Shared input factory ─────────────────────────────────────────────────────

function baseInput(amount: number) {
  return {
    groupId: 'group-1',
    description: 'Dinner',
    amount,
    currency: 'EUR' as const,
    paidBy: 'alice',
    paidAt: new Date('2024-06-01'),
    split: { mode: 'equal' as const, beneficiaries: ['alice', 'bob'] },
  };
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('ExpenseService.create()', () => {
  describe('when amount >= 100 (notification threshold)', () => {
    it('returns an expense with the correct generated id and timestamp', async () => {
      const fakeRepo = new FakeExpenseRepository();
      const { notifier } = makeSpyNotifier();

      const service = new ExpenseService(fakeRepo, notifier, stubClock, stubIdGenerator, dummyLogger);
      const result = await service.create(baseInput(150));

      expect(result.id).toBe(FIXED_ID);
      expect(result.createdAt).toEqual(FIXED_DATE);
      expect(result.amount).toBe(150);
      expect(result.groupId).toBe('group-1');
    });

    it('saves the expense in the repository', async () => {
      const fakeRepo = new FakeExpenseRepository();
      const { notifier } = makeSpyNotifier();

      const service = new ExpenseService(fakeRepo, notifier, stubClock, stubIdGenerator, dummyLogger);
      await service.create(baseInput(150));

      expect(fakeRepo.has(FIXED_ID)).toBe(true);
      const saved = await fakeRepo.findById(FIXED_ID);
      expect(saved?.amount).toBe(150);
    });

    it('calls notifyGroupMembers once with the correct groupId', async () => {
      const fakeRepo = new FakeExpenseRepository();
      const { notifier, calls } = makeSpyNotifier();

      const service = new ExpenseService(fakeRepo, notifier, stubClock, stubIdGenerator, dummyLogger);
      await service.create(baseInput(100));

      expect(calls).toHaveLength(1);
      expect(calls[0].groupId).toBe('group-1');
    });
  });

  describe('when amount < 100 (below notification threshold)', () => {
    it('does NOT call notifyGroupMembers', async () => {
      const fakeRepo = new FakeExpenseRepository();

      const service = new ExpenseService(
        fakeRepo,
        mockNotifierThatMustNotBeCalled,
        stubClock,
        stubIdGenerator,
        dummyLogger,
      );

      await expect(service.create(baseInput(99))).resolves.not.toThrow();
    });

    it('still saves the expense in the repository', async () => {
      const fakeRepo = new FakeExpenseRepository();
      const { notifier } = makeSpyNotifier();

      const service = new ExpenseService(fakeRepo, notifier, stubClock, stubIdGenerator, dummyLogger);
      await service.create(baseInput(50));

      expect(fakeRepo.has(FIXED_ID)).toBe(true);
    });
  });
});

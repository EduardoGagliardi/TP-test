import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Pool } from 'pg';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PgExpenseRepository } from '../../src/infrastructure/pg-expense.repository';
import type { Expense } from '../../src/domain/types';

const __dirname = dirname(fileURLToPath(import.meta.url));

let container: StartedPostgreSqlContainer;
let pool: Pool;
let repo: PgExpenseRepository;

// ─── Fixtures ────────────────────────────────────────────────────────────────

const GROUP_ID = 'group-test-1';
const OTHER_GROUP_ID = 'group-test-2';
const MEMBER_ID = 'member-alice';
const OTHER_MEMBER_ID = 'member-bob';

async function insertFixtureGroup(groupId: string, memberId: string) {
  await pool.query(
    `INSERT INTO groups (id, name, currency) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [groupId, `Group ${groupId}`, 'EUR'],
  );
  await pool.query(
    `INSERT INTO members (id, group_id, name, email) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
    [memberId, groupId, 'Alice', 'alice@example.com'],
  );
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: `expense-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    groupId: GROUP_ID,
    description: 'Test dinner',
    amount: 45.0,
    currency: 'EUR',
    paidBy: MEMBER_ID,
    paidAt: new Date('2024-03-15T12:00:00Z'),
    split: { mode: 'equal', beneficiaries: [MEMBER_ID] },
    createdAt: new Date('2024-03-15T12:00:00Z'),
    ...overrides,
  };
}

// ─── Setup ───────────────────────────────────────────────────────────────────

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine')
    .withDatabase('splitto_test')
    .withUsername('splitto')
    .withPassword('splitto')
    .start();

  pool = new Pool({
    host: container.getHost(),
    port: container.getPort(),
    database: container.getDatabase(),
    user: container.getUsername(),
    password: container.getPassword(),
  });

  const migrationSql = readFileSync(
    join(__dirname, '..', '..', 'migrations', '001-initial.sql'),
    'utf-8',
  );
  await pool.query(migrationSql);

  repo = new PgExpenseRepository(pool);
}, 60_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

beforeEach(async () => {
  await pool.query('TRUNCATE expenses CASCADE');
  await pool.query('TRUNCATE members CASCADE');
  await pool.query('TRUNCATE groups CASCADE');
  await insertFixtureGroup(GROUP_ID, MEMBER_ID);
  await insertFixtureGroup(OTHER_GROUP_ID, OTHER_MEMBER_ID);
});

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('PgExpenseRepository', () => {
  describe('save() then findById()', () => {
    it('returns the stored expense with identical values', async () => {
      const expense = makeExpense();
      await repo.save(expense);

      const found = await repo.findById(expense.id);

      expect(found).not.toBeNull();
      expect(found!.id).toBe(expense.id);
      expect(found!.groupId).toBe(expense.groupId);
      expect(found!.description).toBe(expense.description);
      expect(found!.amount).toBe(expense.amount);
      expect(found!.currency).toBe(expense.currency);
      expect(found!.paidBy).toBe(expense.paidBy);
      expect(found!.paidAt.toISOString()).toBe(expense.paidAt.toISOString());
      expect(found!.split).toEqual(expense.split);
    });

    it('returns null for a non-existent id', async () => {
      const result = await repo.findById('does-not-exist');
      expect(result).toBeNull();
    });
  });

  describe('findByGroupId()', () => {
    it('returns only expenses belonging to the requested group', async () => {
      const expenseInGroup = makeExpense({ id: 'e-in-group', groupId: GROUP_ID });
      const expenseInOther = makeExpense({ id: 'e-in-other', groupId: OTHER_GROUP_ID, paidBy: OTHER_MEMBER_ID });

      await repo.save(expenseInGroup);
      await repo.save(expenseInOther);

      const results = await repo.findByGroupId(GROUP_ID);

      expect(results).toHaveLength(1);
      expect(results[0].id).toBe('e-in-group');
    });

    it('returns an empty list when the group has no expenses', async () => {
      const results = await repo.findByGroupId(GROUP_ID);
      expect(results).toEqual([]);
    });
  });

  describe('findInDateRange()', () => {
    it('returns only expenses within the given date range (inclusive on both bounds)', async () => {
      const insideLow = makeExpense({ id: 'e-low', paidAt: new Date('2024-01-01T00:00:00Z') });
      const insideHigh = makeExpense({ id: 'e-high', paidAt: new Date('2024-01-31T23:59:59Z') });
      const before = makeExpense({ id: 'e-before', paidAt: new Date('2023-12-31T23:59:59Z') });
      const after = makeExpense({ id: 'e-after', paidAt: new Date('2024-02-01T00:00:00Z') });

      await repo.save(insideLow);
      await repo.save(insideHigh);
      await repo.save(before);
      await repo.save(after);

      const results = await repo.findInDateRange(
        GROUP_ID,
        new Date('2024-01-01T00:00:00Z'),
        new Date('2024-01-31T23:59:59Z'),
      );

      const ids = results.map(e => e.id);
      expect(ids).toContain('e-low');
      expect(ids).toContain('e-high');
      expect(ids).not.toContain('e-before');
      expect(ids).not.toContain('e-after');
    });
  });

  describe('UNIQUE constraint', () => {
    it('rejects a duplicate (group_id, paid_at, amount, paid_by)', async () => {
      const expense = makeExpense({ id: 'e-original' });
      const duplicate = makeExpense({ id: 'e-duplicate' });

      await repo.save(expense);
      await expect(repo.save(duplicate)).rejects.toThrow();
    });
  });

  describe('transaction rollback', () => {
    it('does not persist any row when a transaction fails mid-way', async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO expenses
             (id, group_id, description, amount, currency, paid_by, paid_at, split_mode, split_data)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
          [
            'txn-expense-1',
            GROUP_ID,
            'First item',
            10,
            'EUR',
            MEMBER_ID,
            new Date('2024-05-01'),
            'equal',
            JSON.stringify({ mode: 'equal', beneficiaries: [MEMBER_ID] }),
          ],
        );
        // Intentionally insert a duplicate to trigger constraint failure
        await client.query(
          `INSERT INTO expenses
             (id, group_id, description, amount, currency, paid_by, paid_at, split_mode, split_data)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
          [
            'txn-expense-2-same-constraint',
            GROUP_ID,
            'Second item same unique key',
            10,
            'EUR',
            MEMBER_ID,
            new Date('2024-05-01'),
            'equal',
            JSON.stringify({ mode: 'equal', beneficiaries: [MEMBER_ID] }),
          ],
        );
        await client.query('COMMIT');
      } catch {
        await client.query('ROLLBACK');
      } finally {
        client.release();
      }

      const result = await repo.findById('txn-expense-1');
      expect(result).toBeNull();
    });
  });
});

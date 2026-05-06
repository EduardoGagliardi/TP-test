import type { Pool } from 'pg';
import type { Expense, ExpenseSplit } from '../domain/types';
import type { ExpenseRepository } from '../ports/expense.repository';

interface ExpenseRow {
  id: string;
  group_id: string;
  description: string;
  amount: string;
  currency: string;
  paid_by: string;
  paid_at: Date;
  split_mode: string;
  split_data: ExpenseSplit;
  category: string | null;
  created_at: Date;
}

function rowToExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    groupId: row.group_id,
    description: row.description,
    amount: parseFloat(row.amount),
    currency: row.currency as Expense['currency'],
    paidBy: row.paid_by,
    paidAt: new Date(row.paid_at),
    split: row.split_data,
    category: row.category ?? undefined,
    createdAt: new Date(row.created_at),
  };
}

export class PgExpenseRepository implements ExpenseRepository {
  constructor(private readonly pool: Pool) {}

  async save(expense: Expense): Promise<void> {
    await this.pool.query(
      `INSERT INTO expenses
         (id, group_id, description, amount, currency, paid_by, paid_at, split_mode, split_data, category)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
      [
        expense.id,
        expense.groupId,
        expense.description,
        expense.amount,
        expense.currency,
        expense.paidBy,
        expense.paidAt,
        expense.split.mode,
        JSON.stringify(expense.split),
        expense.category ?? null,
      ],
    );
  }

  async findById(id: string): Promise<Expense | null> {
    const { rows } = await this.pool.query<ExpenseRow>(
      `SELECT id, group_id, description, amount, currency, paid_by, paid_at,
              split_mode, split_data, category, created_at
       FROM expenses
       WHERE id = $1`,
      [id],
    );
    return rows.length > 0 ? rowToExpense(rows[0]) : null;
  }

  async findByGroupId(groupId: string): Promise<Expense[]> {
    const { rows } = await this.pool.query<ExpenseRow>(
      `SELECT id, group_id, description, amount, currency, paid_by, paid_at,
              split_mode, split_data, category, created_at
       FROM expenses
       WHERE group_id = $1
       ORDER BY paid_at DESC, id`,
      [groupId],
    );
    return rows.map(rowToExpense);
  }

  async findInDateRange(groupId: string, from: Date, to: Date): Promise<Expense[]> {
    const { rows } = await this.pool.query<ExpenseRow>(
      `SELECT id, group_id, description, amount, currency, paid_by, paid_at,
              split_mode, split_data, category, created_at
       FROM expenses
       WHERE group_id = $1
         AND paid_at >= $2
         AND paid_at <= $3
       ORDER BY paid_at ASC, id`,
      [groupId, from, to],
    );
    return rows.map(rowToExpense);
  }
}

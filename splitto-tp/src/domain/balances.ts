import type { Group, Expense, Balances } from './types';

export function computeBalances(group: Group, expenses: Expense[]): Balances {
  const balances: Balances = {};

  for (const member of group.members) {
    balances[member.id] = 0;
  }

  for (const expense of expenses) {
    balances[expense.paidBy] = (balances[expense.paidBy] ?? 0) + expense.amount;

    const share = computeShare(expense);
    for (const [beneficiaryId, amount] of Object.entries(share)) {
      balances[beneficiaryId] = (balances[beneficiaryId] ?? 0) - amount;
    }
  }

  for (const memberId of Object.keys(balances)) {
    balances[memberId] = roundToCents(balances[memberId]);
  }

  return balances;
}

function computeShare(expense: Expense): Record<string, number> {
  const { split, amount } = expense;

  if (split.mode === 'equal') {
    const count = split.beneficiaries.length;
    const baseShare = Math.floor((amount / count) * 100) / 100;
    const remainder = roundToCents(amount - baseShare * count);
    const share: Record<string, number> = {};
    split.beneficiaries.forEach((id, index) => {
      share[id] = index === split.beneficiaries.length - 1
        ? roundToCents(baseShare + remainder)
        : baseShare;
    });
    return share;
  }

  if (split.mode === 'weighted') {
    const totalWeight = Object.values(split.weights).reduce((sum, w) => sum + w, 0);
    const share: Record<string, number> = {};
    const ids = Object.keys(split.weights);
    let assigned = 0;
    ids.forEach((id, index) => {
      if (index === ids.length - 1) {
        share[id] = roundToCents(amount - assigned);
      } else {
        const portion = roundToCents((split.weights[id] / totalWeight) * amount);
        share[id] = portion;
        assigned += portion;
      }
    });
    return share;
  }

  // percentage mode
  const share: Record<string, number> = {};
  const ids = Object.keys(split.percentages);
  let assigned = 0;
  ids.forEach((id, index) => {
    if (index === ids.length - 1) {
      share[id] = roundToCents(amount - assigned);
    } else {
      const portion = roundToCents((split.percentages[id] / 100) * amount);
      share[id] = portion;
      assigned += portion;
    }
  });
  return share;
}

function roundToCents(value: number): number {
  return Math.round(value * 100) / 100;
}

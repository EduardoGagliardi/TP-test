import type { Balances, Settlement } from './types';

export function simplifyDebts(balances: Balances): Settlement[] {
  const credits = new Map<string, number>();
  const debts = new Map<string, number>();

  for (const [memberId, balance] of Object.entries(balances)) {
    if (balance > 0) credits.set(memberId, balance);
    else if (balance < 0) debts.set(memberId, -balance);
  }

  const settlements: Settlement[] = [];

  for (const [debtorId, debtAmount] of debts.entries()) {
    for (const [creditorId, creditAmount] of credits.entries()) {
      const amount = Math.min(debtAmount, creditAmount);
      settlements.push({ from: debtorId, to: creditorId, amount });
    }
  }

  return settlements;
}

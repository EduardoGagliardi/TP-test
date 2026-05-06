import type { Balances, Settlement } from './types';

export function simplifyDebts(balances: Balances): Settlement[] {
  const debtors = extractDebtors(balances);
  const creditors = extractCreditors(balances);

  const settlements: Settlement[] = [];

  let debtorIndex = 0;
  let creditorIndex = 0;
  let remainingDebt = debtors.length > 0 ? debtors[0][1] : 0;
  let remainingCredit = creditors.length > 0 ? creditors[0][1] : 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtorId = debtors[debtorIndex][0];
    const creditorId = creditors[creditorIndex][0];
    const amount = Math.min(remainingDebt, remainingCredit);

    settlements.push({ from: debtorId, to: creditorId, amount: roundToCents(amount) });

    remainingDebt -= amount;
    remainingCredit -= amount;

    if (remainingDebt === 0) {
      debtorIndex++;
      remainingDebt = debtorIndex < debtors.length ? debtors[debtorIndex][1] : 0;
    }
    if (remainingCredit === 0) {
      creditorIndex++;
      remainingCredit = creditorIndex < creditors.length ? creditors[creditorIndex][1] : 0;
    }
  }

  return settlements;
}

function extractDebtors(balances: Balances): [string, number][] {
  return Object.entries(balances)
    .filter(([, balance]) => balance < 0)
    .map(([id, balance]) => [id, -balance]);
}

function extractCreditors(balances: Balances): [string, number][] {
  return Object.entries(balances)
    .filter(([, balance]) => balance > 0);
}

function roundToCents(value: number): number {
  return Math.round(value * 100) / 100;
}

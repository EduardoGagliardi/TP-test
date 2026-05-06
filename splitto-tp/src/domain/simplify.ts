import type { Balances, Settlement } from './types';

export function simplifyDebts(balances: Balances): Settlement[] {
  const credits = new Map<string, number>();
  const debts = new Map<string, number>();

  for (const [memberId, balance] of Object.entries(balances)) {
    if (balance > 0) credits.set(memberId, balance);
    else if (balance < 0) debts.set(memberId, -balance);
  }

  const settlements: Settlement[] = [];

  const debtorList = [...debts.entries()];
  const creditorList = [...credits.entries()];

  let debtorIndex = 0;
  let creditorIndex = 0;
  let remainingDebt = debtorList.length > 0 ? debtorList[0][1] : 0;
  let remainingCredit = creditorList.length > 0 ? creditorList[0][1] : 0;

  while (debtorIndex < debtorList.length && creditorIndex < creditorList.length) {
    const debtorId = debtorList[debtorIndex][0];
    const creditorId = creditorList[creditorIndex][0];
    const amount = Math.min(remainingDebt, remainingCredit);

    settlements.push({ from: debtorId, to: creditorId, amount });

    remainingDebt -= amount;
    remainingCredit -= amount;

    if (remainingDebt === 0) {
      debtorIndex++;
      remainingDebt = debtorIndex < debtorList.length ? debtorList[debtorIndex][1] : 0;
    }
    if (remainingCredit === 0) {
      creditorIndex++;
      remainingCredit = creditorIndex < creditorList.length ? creditorList[creditorIndex][1] : 0;
    }
  }

  return settlements;
}

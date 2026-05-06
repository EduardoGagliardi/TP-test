import type { Page, Locator } from '@playwright/test';

export class GroupPage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async clickAddExpense() {
    await this.page.getByRole('button', { name: 'Ajouter une dépense' }).click();
  }

  expenseRow(description: string): Locator {
    return this.page.getByRole('table', { name: 'Liste des dépenses' }).getByRole('row').filter({ hasText: description });
  }

  balanceCellByTestId(memberId: string): Locator {
    return this.page.getByTestId(`balance-${memberId}`);
  }

  settlementRow(index: number): Locator {
    return this.page.getByTestId(`settlement-row-${index}`);
  }

  async settleAt(index: number) {
    await this.settlementRow(index).getByRole('button', { name: 'Régler' }).click();
  }
}

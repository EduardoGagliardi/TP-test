import type { Page } from '@playwright/test';

export class NewExpenseDialog {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async fillDescription(description: string) {
    await this.page.getByLabel('Description').fill(description);
  }

  async fillAmount(amount: number) {
    await this.page.getByLabel('Montant').fill(String(amount));
  }

  async selectPaidBy(memberName: string) {
    await this.page.getByLabel('Payé par').selectOption({ label: memberName });
  }

  async submit() {
    await this.page.getByRole('dialog', { name: 'Ajouter une dépense' }).getByRole('button', { name: 'Ajouter' }).click();
  }
}

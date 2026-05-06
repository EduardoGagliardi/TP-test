import type { Page } from '@playwright/test';

export class NewGroupDialog {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async fillName(name: string) {
    await this.page.getByLabel('Nom du groupe').fill(name);
  }

  async fillMembers(membersText: string) {
    await this.page.getByLabel(/Membres/).fill(membersText);
  }

  async submit() {
    await this.page.getByRole('dialog', { name: 'Créer un groupe' }).getByRole('button', { name: 'Créer' }).click();
  }

  async cancel() {
    await this.page.getByRole('button', { name: 'Annuler' }).first().click();
  }
}

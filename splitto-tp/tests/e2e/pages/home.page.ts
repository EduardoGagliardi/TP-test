import type { Page, Locator } from '@playwright/test';

export class HomePage {
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto('/');
  }

  async clickNewGroup() {
    await this.page.getByRole('button', { name: 'Nouveau groupe' }).click();
  }

  async clickHome() {
    await this.page.getByRole('button', { name: 'Accueil' }).click();
  }

  groupCard(name: string): Locator {
    return this.page.getByRole('listitem').filter({ hasText: name });
  }

  async openGroup(name: string) {
    await this.groupCard(name).click();
  }

  async isGroupVisible(name: string): Promise<boolean> {
    return this.groupCard(name).isVisible();
  }
}

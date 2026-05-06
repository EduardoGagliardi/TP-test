import { test, expect } from '@playwright/test';
import { HomePage } from './pages/home.page';
import { NewGroupDialog } from './pages/new-group.dialog';
import { NewExpenseDialog } from './pages/new-expense.dialog';
import { GroupPage } from './pages/group.page';

test.beforeEach(async ({ request }) => {
  await request.post('/_test/reset');
});

// ─── Helper to create a group and return to home ──────────────────────────────

async function createGroup(
  page: Parameters<typeof test>[1] extends (args: infer A) => unknown ? A : never,
  groupName: string,
  members: string,
) {
  const home = new HomePage(page.page);
  const dialog = new NewGroupDialog(page.page);

  await home.clickNewGroup();
  await dialog.fillName(groupName);
  await dialog.fillMembers(members);
  await dialog.submit();
}

// ─── Scenario 1: create a group with 3 members ───────────────────────────────

test('can create a group with 3 members and see it in the list', async ({ page }) => {
  const home = new HomePage(page);

  await home.goto();
  await home.clickNewGroup();

  const dialog = new NewGroupDialog(page);
  await dialog.fillName('Weekend Trip');
  await dialog.fillMembers(
    'Alice <alice@example.com>\nBob <bob@example.com>\nCharlie <charlie@example.com>',
  );
  await dialog.submit();

  await expect(home.groupCard('Weekend Trip')).toBeVisible();
});

// ─── Scenario 2: add an expense and see it in the list ───────────────────────

test('can add an expense and see it in the expenses table', async ({ page }) => {
  const home = new HomePage(page);
  const groupPage = new GroupPage(page);
  const expenseDialog = new NewExpenseDialog(page);

  await home.goto();
  await home.clickNewGroup();
  const newGroupDialog = new NewGroupDialog(page);
  await newGroupDialog.fillName('Shared Lunch');
  await newGroupDialog.fillMembers('Alice <alice@example.com>\nBob <bob@example.com>');
  await newGroupDialog.submit();

  await home.openGroup('Shared Lunch');

  await groupPage.clickAddExpense();
  await expenseDialog.fillDescription('Pizza');
  await expenseDialog.fillAmount(24);
  await expenseDialog.submit();

  await expect(groupPage.expenseRow('Pizza')).toBeVisible();
});

// ─── Scenario 3: balances update after adding an expense ─────────────────────

test('shows correct balances after Alice pays 30€ for 3 people', async ({ page }) => {
  const home = new HomePage(page);
  const groupPage = new GroupPage(page);
  const expenseDialog = new NewExpenseDialog(page);

  await home.goto();
  await home.clickNewGroup();
  const newGroupDialog = new NewGroupDialog(page);
  await newGroupDialog.fillName('Balance Test');
  await newGroupDialog.fillMembers(
    'Alice <alice@example.com>\nBob <bob@example.com>\nCarol <carol@example.com>',
  );
  await newGroupDialog.submit();

  await home.openGroup('Balance Test');

  await groupPage.clickAddExpense();
  await expenseDialog.fillDescription('Dinner');
  await expenseDialog.fillAmount(30);
  await expenseDialog.selectPaidBy('Alice');
  await expenseDialog.submit();

  // Wait for the balances table to appear
  await expect(page.getByRole('table', { name: 'Soldes des membres' })).toBeVisible();

  // Discover balance cells by reading the balance table rows
  const balanceTable = page.getByRole('table', { name: 'Soldes des membres' });
  const aliceRow = balanceTable.getByRole('row').filter({ hasText: 'Alice' });
  const bobRow = balanceTable.getByRole('row').filter({ hasText: 'Bob' });
  const carolRow = balanceTable.getByRole('row').filter({ hasText: 'Carol' });

  // Alice paid 30 for 3 → +20 net
  await expect(aliceRow).toContainText('20.00');
  // Bob and Carol owe 10 each
  await expect(bobRow).toContainText('-10.00');
  await expect(carolRow).toContainText('-10.00');
});

// ─── Scenario 4: settle a settlement row ─────────────────────────────────────

test('can mark a settlement as settled and it disappears', async ({ page }) => {
  const home = new HomePage(page);
  const groupPage = new GroupPage(page);
  const expenseDialog = new NewExpenseDialog(page);

  await home.goto();
  await home.clickNewGroup();
  const newGroupDialog = new NewGroupDialog(page);
  await newGroupDialog.fillName('Settlement Test');
  await newGroupDialog.fillMembers('Alice <alice@example.com>\nBob <bob@example.com>');
  await newGroupDialog.submit();

  await home.openGroup('Settlement Test');

  await groupPage.clickAddExpense();
  await expenseDialog.fillDescription('Taxi');
  await expenseDialog.fillAmount(20);
  await expenseDialog.selectPaidBy('Alice');
  await expenseDialog.submit();

  // Wait for settlements table
  await expect(page.getByRole('table', { name: 'Règlements' })).toBeVisible();

  const firstSettlementRow = groupPage.settlementRow(0);
  await expect(firstSettlementRow).toBeVisible();

  await groupPage.settleAt(0);

  await expect(firstSettlementRow).not.toBeVisible();
});

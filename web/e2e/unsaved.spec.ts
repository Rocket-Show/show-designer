import { Page } from '@playwright/test';
import { templateProject } from './fake-api';
import { expect, jane, test } from './designer';

// What the user has not saved is not lost: the browser asks before the page is left, keeps the changes all the while,
// and the designer offers to go on with them the next time.
test.describe('Unsaved changes', () => {
  test.use({ previewHidden: true });

  // the changes are kept as soon as the user has come to a rest, and dropped a moment after they are not needed anymore
  async function rest(page: Page) {
    await page.waitForTimeout(1500);
  }

  // leave the designer without a word, e.g. with a swipe on the touchpad which was confirmed, or a crash
  async function leave(page: Page) {
    await rest(page);
    await page.goto('about:blank');
  }

  test('are offered on the next visit, and go on until they are saved', async ({ designer, page }) => {
    await designer.open();
    await designer.masterDimmer.fill('40');
    await leave(page);

    await designer.open();
    const offer = designer.dialog('Unsaved changes');
    await expect(offer).toContainText(/There is a project from .*20\d\d.* which was never saved\. Do you want to go on with it\?/);
    await offer.getByRole('button', { name: 'Restore' }).click();
    await expect(offer).toBeHidden();
    await expect(designer.masterDimmer).toHaveValue('40');

    // still not saved
    await leave(page);
    await designer.open();
    await designer.dialog('Unsaved changes').getByRole('button', { name: 'Discard' }).click();
    await expect(designer.dialog('Unsaved changes')).toBeHidden();
    await expect(designer.masterDimmer).toHaveValue('100');

    // and gone for good
    await rest(page);
    await designer.reload();
    await rest(page);
    await expect(designer.dialog('Unsaved changes')).toBeHidden();
  });

  test('are asked about before the page is left, but only if there are any', async ({ designer, page }) => {
    const questions: string[] = [];
    page.on('dialog', async (dialog) => {
      questions.push(dialog.type());
      await dialog.dismiss();
    });

    await designer.open();
    // the user has done something, but nothing to be saved
    await designer.panel('Scenes').click();
    await designer.reload();
    expect(questions).toEqual([]);

    await designer.masterDimmer.fill('40');
    // (a reload of Playwright would wait for the page which doesn't come)
    await page.evaluate(() => setTimeout(() => location.reload()));
    await expect.poll(() => questions).toEqual(['beforeunload']);
    // the user stays
    await expect(designer.masterDimmer).toHaveValue('40');

    // undone, there is nothing to be asked about anymore
    await designer.menu('Edit', 'Undo');
    await expect(designer.masterDimmer).toHaveValue('100');
    await designer.reload();
    expect(questions).toEqual(['beforeunload']);
  });

  test('are not left behind by two fingers on the touchpad', async ({ designer, page }) => {
    await designer.open();

    for (const element of ['html', 'body']) {
      expect(await page.locator(element).evaluate((node) => getComputedStyle(node).overscrollBehaviorX)).toBe('none');
    }
  });

  test('are asked about before another project is started', async ({ designer, page }) => {
    await designer.open();
    await designer.masterDimmer.fill('40');

    await designer.menu('Project', 'New');
    const warning = designer.dialog('Unsaved changes will be lost. Do you really want to proceed?');
    await warning.getByRole('button', { name: 'Cancel' }).click();
    await expect(warning).toBeHidden();
    await expect(designer.masterDimmer).toHaveValue('40');

    await designer.menu('Project', 'New');
    await warning.getByRole('button', { name: 'OK' }).click();
    await expect(designer.masterDimmer).toHaveValue('100');

    // the user has let go of them: they are not offered again
    await rest(page);
    await designer.reload();
    await rest(page);
    await expect(designer.dialog('Unsaved changes')).toBeHidden();
  });

  test.describe('signed in', () => {
    test.use({ signedIn: true });

    test('of a saved project are offered when it is opened, and saved into it', async ({ designer, api, page }) => {
      const id = api.addProject(jane.email, { ...templateProject(), uuid: 'rock', name: 'Rock night' });
      await designer.open('/?id=' + id);
      await designer.masterDimmer.fill('40');
      await leave(page);

      await designer.open('/?id=' + id);
      const offer = designer.dialog('“Rock night” has changes from');
      await offer.getByRole('button', { name: 'Restore' }).click();
      await expect(designer.masterDimmer).toHaveValue('40');
      await expect(page).toHaveURL(new RegExp('id=' + id + '&'));

      await designer.menu('Project', 'Save');
      await expect(designer.toast('The project has been saved.')).toBeVisible();
      expect(api.savedProject(id)).toMatchObject({ id, name: 'Rock night', masterDimmerValue: 0.4 });

      // nothing left to be offered
      await rest(page);
      await designer.reload();
      await expect(designer.masterDimmer).toHaveValue('40');
      await rest(page);
      await expect(designer.dialog('Unsaved changes')).toBeHidden();
    });
  });
});

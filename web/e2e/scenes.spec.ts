import { templateProject } from './fake-api';
import { expect, test } from './designer';

// Going through the scenes with the keyboard, like through a list of cues: enter plays the next one, shift and enter
// the one before
test.describe('The scenes', () => {
  test.beforeEach(({ api }) => {
    const template = api.projects.get(1).object;
    template.scenes = Array.from({ length: 30 }, (_, index) => ({
      ...templateProject().scenes[0],
      uuid: 'scene-' + index,
      name: 'Cue ' + (index + 1),
      sortIndex: index,
    }));
    template.selectedSceneUuids = ['scene-0'];
  });

  test('are played one after the other with the enter key', async ({ designer, page }) => {
    await designer.open();
    const scenes = designer.panel('Scenes');
    const selected = scenes.locator('.tree-node.selected');
    const playing = designer.previewPanel.getByText(/^Cue \d+$/);
    await expect(playing).toHaveText('Cue 1');

    await page.keyboard.press('Enter');
    await expect(playing).toHaveText('Cue 2');
    await expect(selected).toContainText('Cue 2');

    // the list follows
    for (let cue = 3; cue <= 25; cue++) {
      await page.keyboard.press('Enter');
      await expect(playing).toHaveText('Cue ' + cue);
    }
    await expect(selected).toBeInViewport();

    await page.keyboard.press('Shift+Enter');
    await expect(playing).toHaveText('Cue 24');

    // from a scene clicked with the mouse as well
    await designer.row(scenes, 'Cue 20').click();
    await page.keyboard.press('Enter');
    await expect(playing).toHaveText('Cue 21');
  });

  test('are played on after a button was clicked, which the enter key does not press once more', async ({ designer, page }) => {
    await designer.open();
    const scenes = designer.panel('Scenes');

    // above the first one
    await designer.clickTool(scenes, 'fa-plus', 'Add scene');
    await expect(scenes.locator('.tree-node.selected')).toContainText('New Scene');
    const rows = await scenes.locator('.tree-node').count();
    await page.keyboard.press('Enter');
    await expect(scenes.locator('.tree-node.selected')).toContainText('Cue 1');
    expect(await scenes.locator('.tree-node').count()).toBe(rows);

    // got to with the tab key, a button is pressed
    await designer.tool(scenes, 'fa-folder-o').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(scenes.locator('.tree-node')).toHaveCount(rows + 1);
  });

  test('stay as they are while the enter key is needed for something else', async ({ designer, page }) => {
    await designer.open();
    const playing = designer.previewPanel.getByText(/^Cue \d+$/);

    // a name typed in
    await designer.projectName.click();
    await page.getByRole('navigation').getByRole('textbox').fill('My Show');
    await page.keyboard.press('Enter');
    await expect(designer.projectName).toHaveText('My Show');
    await expect(playing).toHaveText('Cue 1');

    // a question answered (the project has been changed)
    await designer.menu('Project', 'New');
    const warning = designer.dialog('Unsaved changes will be lost. Do you really want to proceed?');
    await expect(warning).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(warning).toBeHidden();
    await expect(designer.names(designer.panel('Scenes'))).toHaveText(['New Scene', 'New Preset']);
  });
});

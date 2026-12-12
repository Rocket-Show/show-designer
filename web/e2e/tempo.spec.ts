import { expect, test } from './designer';

// The tempo in the bar of the timeline: the one of the project while there is no composition (the scenes played without
// one follow it, and a new composition starts at it), else the one of the composition selected
test.describe('The tempo', () => {
  test.use({ signedIn: true });

  test('is set and tapped without a composition, saved with the project, and new compositions start at it', async ({
    designer,
    api,
    page,
  }) => {
    await designer.open();
    const tempo = page.getByRole('textbox', { name: 'Tempo' });
    await expect(tempo).toHaveValue('120');

    await tempo.fill('96');
    await tempo.press('Enter');
    await expect(tempo).toHaveValue('96');

    // undone and redone like any other edit
    await designer.menu('Edit', 'Undo');
    await expect(tempo).toHaveValue('120');
    await designer.menu('Edit', 'Redo');
    await expect(tempo).toHaveValue('96');

    // a tempo which is none leaves the one there
    await tempo.fill('fast');
    await tempo.press('Enter');
    await expect(tempo).toHaveValue('96');

    // tapped along to the beat (how fast the clicks of the test come varies: the tempo of the taps is in the unit tests)
    const tap = page.getByRole('button', { name: 'Tap', exact: true });
    for (let beat = 0; beat < 4; beat++) {
      await tap.click();
      await page.waitForTimeout(400);
    }
    await expect(tempo).not.toHaveValue('96');
    expect(Number(await tempo.inputValue())).toBeGreaterThanOrEqual(20);
    expect(Number(await tempo.inputValue())).toBeLessThanOrEqual(400);

    // saved with the project
    await tempo.fill('96');
    await tempo.press('Enter');
    await designer.menu('Project', 'Save');
    const save = designer.dialog('Save project');
    await save.getByRole('textbox').fill('Tempo test');
    await save.getByRole('button', { name: 'OK' }).click();
    await expect(designer.toast('The project has been saved.')).toBeVisible();
    expect(api.savedProject(2)).toMatchObject({ name: 'Tempo test', beatsPerMinute: 96 });

    // a new composition starts at it, and the field sets the tempo of the composition then
    await page.getByRole('link', { name: 'Create a composition to synchronize the scenes' }).click();
    const settings = designer.dialog('Synchronization');
    await settings.getByRole('textbox').first().fill('Opener');
    await settings.getByRole('combobox').selectOption({ label: 'None' });
    await settings.getByRole('button', { name: 'OK' }).click();
    await expect(settings).toBeHidden();
    await expect(tempo).toHaveValue('96');

    await tempo.fill('140');
    await tempo.press('Enter');
    await expect(tempo).toHaveValue('140');
    await designer.menu('Project', 'Save');
    await expect(designer.toast('The project has been saved.').last()).toBeVisible();
    await expect.poll(() => api.savedProject(2).compositions?.[0]?.beatsPerMinute).toBe(140);
    expect(api.savedProject(2).beatsPerMinute).toBe(96);
  });
});

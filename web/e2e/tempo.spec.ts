import { expect, test } from './designer';

// The tempo in the bar of the timeline: the one of the project (the scenes played without a composition and the
// compositions without a tempo of their own follow it, and a new composition starts at it). A composition with a tempo of
// its own shows it there, and it is set in the settings of the composition.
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

    // a new composition starts at it with a tempo of its own, set in its settings: the field only shows it then
    await page.getByRole('link', { name: 'Create a composition to synchronize the scenes' }).click();
    const settings = designer.dialog('Timed by');
    await settings.getByRole('textbox').first().fill('Opener');
    await settings.getByRole('combobox').selectOption({ label: 'Its own clock (no audio)' });
    await expect(settings.getByRole('checkbox', { name: 'Override project-wide tempo' })).toBeChecked();
    const ownTempo = settings.getByRole('textbox', { name: 'Tempo' });
    await expect(ownTempo).toHaveValue('96');
    await ownTempo.fill('140');
    await settings.getByRole('button', { name: 'OK' }).click();
    await expect(settings).toBeHidden();
    await expect(tempo).toHaveValue('140');
    await expect(tempo).toHaveAttribute('readonly', '');

    await designer.menu('Project', 'Save');
    await expect(designer.toast('The project has been saved.').last()).toBeVisible();
    await expect.poll(() => api.savedProject(2).compositions?.[0]?.beatsPerMinute).toBe(140);
    expect(api.savedProject(2).beatsPerMinute).toBe(96);

    // without a tempo of its own it plays at the one of the project, which the field sets for both
    await page.locator('lib-app-timeline a.btn:has(.fa-cog)').click();
    const again = designer.dialog('Timed by');
    // clicked like a user does, on its box or its text (the input itself is hidden behind them)
    await again.getByText('Override project-wide tempo').click();
    await expect(again.getByRole('checkbox', { name: 'Override project-wide tempo' })).not.toBeChecked();
    await expect(again.getByText('Plays at the tempo of the project: 96 BPM')).toBeVisible();
    await again.getByRole('button', { name: 'OK' }).click();
    await expect(again).toBeHidden();
    await expect(tempo).toHaveValue('96');

    await tempo.fill('100');
    await tempo.press('Enter');
    await designer.menu('Project', 'Save');
    await expect.poll(() => api.savedProject(2).beatsPerMinute).toBe(100);
    expect(api.savedProject(2).compositions[0]).toMatchObject({ ownTempo: false, beatsPerMinute: 100 });
  });
});

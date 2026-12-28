import { expect, test } from './designer';

// The preview played by the lighting engine (engine.wasm), the only engine of the designer: an edit reaches the preview
// and the DMX channels show the values the engine sends. Without engine.wasm the stage stays dark and says why.
// engine.wasm is not in git (see engine/build.sh): without it the specs which need it are skipped.
test.describe('The lighting engine', () => {
  test.beforeEach(async ({ api, request }) => {
    const engine = await request.get('/assets/engine/engine.wasm');
    test.skip(!engine.ok(), 'engine.wasm is not built (engine/build.sh)');
    api.patchTemplate({ profile: 'test/rgb-par', name: 'Par left' }, { profile: 'test/rgb-par', name: 'Par right' });
  });

  test('plays the preview and the DMX channels', async ({ designer, page }) => {
    const loaded = page.waitForResponse((response) => response.url().includes('/assets/engine/engine.wasm?v='));
    await designer.open();
    expect((await loaded).ok()).toBe(true);

    const presets = designer.panel('Presets');
    await designer.clickTool(presets, 'fa-plus', 'Add preset');
    const fixtures = designer.panel('Fixtures');
    await designer.row(fixtures, 'Par left').getByRole('checkbox').check();
    await designer.row(fixtures, 'Par right').getByRole('checkbox').check();

    expect(await designer.previewLitIn('red')).toBeLessThan(0.001);
    await designer.dimmerField.fill('100');
    await designer.pickHue(0);

    // the edit compiled the project again, and the engine lights the pars red
    await expect.poll(() => designer.previewLitIn('red')).toBeGreaterThan(0.01);

    // the DMX channels: the values the engine sends
    await designer.menu('Settings', 'DMX channels');
    const dmx = designer.dialog('DMX channels');
    const par = dmx.locator('.dmx-group').filter({ hasText: 'Par left' });
    await expect(par.locator('.dmx-strip').first().locator('.dmx-value')).toHaveText('255');
    await dmx.getByRole('button', { name: 'OK' }).click();
    await expect(dmx).toBeHidden();

    // nothing says the stage is dark
    await expect(page.locator('.preview-engine-off')).toHaveCount(0);
  });

  test('fades to the next scene with the enter key, but switches at once with a click', async ({ designer, page }) => {
    await designer.open();
    const scenes = designer.panel('Scenes');
    const fixtures = designer.panel('Fixtures');

    // the scene of the template lights the pars red, a new one above it leaves them dark
    await designer.row(designer.panel('Presets'), 'New Preset').click();
    await designer.row(fixtures, 'Par left').getByRole('checkbox').check();
    await designer.row(fixtures, 'Par right').getByRole('checkbox').check();
    await designer.dimmerField.fill('100');
    await designer.pickHue(0);
    await designer.clickTool(scenes, 'fa-plus', 'Add scene');
    await expect(scenes.locator('.tree-node.selected')).toHaveCount(1);
    const red = scenes.locator('.tree-node').nth(1);

    // it fades in over 10 seconds
    await red.getByRole('button', { name: '...' }).click();
    const settings = page.getByRole('dialog').filter({ hasText: 'Fade In' });
    await settings.locator('.form-group').filter({ hasText: 'Fade In' }).getByRole('textbox').fill('10');
    await settings.getByRole('button', { name: 'OK' }).click();
    await expect(settings).toBeHidden();
    await scenes.locator('.tree-node').nth(0).click();
    await expect.poll(() => designer.previewLitIn('red')).toBeLessThan(0.001);

    // how bright the red of the stage is
    const brightness = () => designer.previewBrightness('red');
    await red.click();
    await expect.poll(() => designer.previewLitIn('red')).toBeGreaterThan(0.01);
    const full = await brightness();

    await scenes.locator('.tree-node').nth(0).click();
    await expect.poll(() => designer.previewLitIn('red')).toBeLessThan(0.001);
    const dark = await brightness();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1500);
    const between = await brightness();
    expect(between).toBeGreaterThan(dark + (full - dark) * 0.05);
    expect(between).toBeLessThan(dark + (full - dark) * 0.9);
    await expect.poll(brightness, { timeout: 25_000 }).toBeGreaterThan(dark + (full - dark) * 0.97);
  });
});

test('moves the heads from one position to the next while the scenes fade', async ({ designer, api, page, request }) => {
  test.skip(!(await request.get('/assets/engine/engine.wasm')).ok(), 'engine.wasm is not built (engine/build.sh)');

  // two scenes pointing the head to one side and to the other, over ten seconds
  api.patchTemplate({ profile: 'test/moving-head', name: 'Head' });
  const template = api.projects.get(1).object;
  const [scene, preset, fixtures] = [template.scenes[0], template.presets[0], template.presetFixtures];
  const pointed = (uuid: string, pan: number) => ({
    ...preset,
    uuid,
    name: uuid,
    fixtures,
    steps: [{ uuid: uuid + '-step', startMillis: 0, fixtureCapabilityValues: [{ type: 'Pan', valuePercentage: pan }] }],
  });
  template.presets = [pointed('left', 0.2), pointed('right', 0.8)];
  template.scenes = ['left', 'right'].map((name, sortIndex) => ({
    ...scene,
    uuid: 'scene-' + name,
    name,
    sortIndex,
    presetUuids: [name],
    fadeInMillis: 10000,
    fadeOutMillis: 10000,
  }));
  template.selectedSceneUuids = ['scene-left'];
  template.selectedPresetUuid = 'left';
  await designer.open();

  // the DMX channels show where the head is sent, and leave the enter key to the scenes
  await designer.menu('Settings', 'DMX channels');
  const pan = designer.dialog('DMX channels').locator('.dmx-group').filter({ hasText: 'Head' }).locator('.dmx-value').first();
  const value = async () => Number(await pan.textContent());
  await expect.poll(value).toBe(51);

  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  const between = await value();
  expect(between).toBeGreaterThan(55);
  expect(between).toBeLessThan(195);
  await expect.poll(value, { timeout: 25_000 }).toBe(204);
});

test('leaves the stage dark and says why without the lighting engine', async ({ designer, page }) => {
  await page.route('**/assets/engine/engine.wasm*', (route) => route.fulfill({ status: 404, body: '' }));

  await designer.open();

  await expect(page.locator('.preview-engine-off')).toContainText('The lighting engine could not be loaded');
});

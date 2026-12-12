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
    const loaded = page.waitForResponse((response) => response.url().endsWith('/assets/engine/engine.wasm'));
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
});

test('leaves the stage dark and says why without the lighting engine', async ({ designer, page }) => {
  await page.route('**/assets/engine/engine.wasm', (route) => route.fulfill({ status: 404, body: '' }));

  await designer.open();

  await expect(page.locator('.preview-engine-off')).toContainText('The lighting engine could not be loaded');
});

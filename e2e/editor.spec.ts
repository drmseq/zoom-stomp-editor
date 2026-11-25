import { expect, test, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { FakeZoomPedal } from '../src/testing/FakeZoomPedal';

type W = { __fakePedal: FakeZoomPedal };

/**
 * End-to-end flows in real Chromium, against the demo pedal (?demo): a simulated
 * MS-70CDR+ reached through the regular Web MIDI code path. Assertions look at what
 * the simulated pedal received / holds, i.e. the SysEx actually sent.
 */

async function open(page: Page) {
  await page.goto('/?demo');
  await expect(page.getByRole('region', { name: 'Signal chain' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Patch name' })).toHaveValue('C-D-R+');
}

const pedalIds = (page: Page) =>
  page.evaluate(() => {
    const p = (window as unknown as { __fakePedal: { editBuffer: Uint8Array } }).__fakePedal;
    const b = p.editBuffer;
    const n = b[12];
    return Array.from({ length: n }, (_, i) => {
      const o = 36 + 4 * i;
      return ((b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0).toString(16);
    });
  });

const forbidden = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __fakePedal: { forbidden: unknown[] } }).__fakePedal.forbidden.length,
  );

async function drag(page: Page, from: Locator, to: Locator | { x: number; y: number }, dx = 0) {
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 });
  let target: { x: number; y: number };
  if ('x' in to && 'y' in to && !('boundingBox' in to)) target = to as { x: number; y: number };
  else {
    const b = (await (to as Locator).boundingBox())!;
    target = { x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 };
  }
  await page.mouse.move(target.x, target.y, { steps: 20 });
  await page.waitForTimeout(150);
  await page.mouse.move(target.x + 1, target.y, { steps: 2 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => open(page));
test.afterEach(async ({ page }) => expect(await forbidden(page)).toBe(0));

test('connects to the (simulated) pedal and lists its patches', async ({ page }) => {
  await expect(page.getByText('MS-70CDR+ · fw 1.00')).toBeVisible();
  await expect(page.getByTestId('slot-99')).toContainText('USER-001', { timeout: 15_000 });
  expect(await pedalIds(page)).toEqual(['7000f00', '6000061', '800007a', '9000081']);
});

test('knob edits go to the pedal', async ({ page }) => {
  await page.getByTestId('pedal-1').click();
  const knob = page
    .getByLabel('Stereo Chorus parameters')
    .getByRole('slider', { name: 'Stereo Chorus Depth' });
  await knob.focus();
  await page.keyboard.press('End');
  await expect(knob).toHaveAttribute('aria-valuenow', '100');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).__fakePedal.editPatch.effects[1].params[0]))
    .toBe(100);
});

test('footswitch toggles the effect', async ({ page }) => {
  await page.getByRole('button', { name: /Stereo Delay on — toggle/ }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as W).__fakePedal.editPatch.effects[2].enabled))
    .toBe(false);
  await expect(page.getByText('Edited')).toBeVisible();
});

test('drag from the library onto a pedal changes its type', async ({ page }) => {
  await page.getByRole('tab', { name: /Modulation/ }).click();
  await drag(page, page.getByTestId('lib-06000020'), page.getByTestId('pedal-1'));
  await expect.poll(() => pedalIds(page)).toEqual(['7000f00', '6000020', '800007a', '9000081']);
  await expect(page.getByTestId('pedal-1')).toHaveAttribute('aria-label', '2: Clone Chorus');
});

test('drag from the library into a gap adds an effect', async ({ page }) => {
  await page.getByRole('tab', { name: /Reverb/ }).click();
  const src = page.getByTestId('lib-09000051'); // Plate
  await src.scrollIntoViewIfNeeded();
  const a = (await src.boundingBox())!;
  await page.mouse.move(a.x + 40, a.y + 10);
  await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y + 20, { steps: 5 });
  const gap = page.getByTestId('gap-4');
  await expect(gap.locator('.rounded-full')).toBeVisible();
  const g = (await gap.boundingBox())!;
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2, { steps: 20 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect.poll(() => pedalIds(page)).toEqual(['7000f00', '6000061', '800007a', '9000081', '9000051']);
});

test('drag a pedal to reorder, and to the trash to delete', async ({ page }) => {
  await drag(page, page.getByTestId('pedal-0'), page.getByTestId('pedal-2'), 30);
  await expect.poll(() => pedalIds(page)).toEqual(['6000061', '800007a', '7000f00', '9000081']);
  const p = page.getByTestId('pedal-3');
  const a = (await p.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + 30, { steps: 5 });
  const trash = page.getByTestId('trash');
  const t = (await trash.boundingBox())!;
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 20 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect.poll(() => pedalIds(page)).toEqual(['6000061', '800007a', '7000f00']);
  // and undo brings it back
  await page.keyboard.press('Control+z');
  await expect.poll(() => pedalIds(page)).toEqual(['6000061', '800007a', '7000f00', '9000081']);
});

test('save writes the edit buffer into the memory slot', async ({ page }) => {
  await page.getByRole('button', { name: /Stereo Delay on — toggle/ }).click();
  await expect(page.getByText('Edited')).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Saved “C-D-R+” to memory 001')).toBeVisible();
  await expect(page.getByText('Edited')).toBeHidden();
  const stored = await page.evaluate(() => {
    const p = (window as unknown as W).__fakePedal;
    return (
      Array.from(p.slots[0].subarray(0, 300)).join() === Array.from(p.editBuffer.subarray(0, 300)).join()
    );
  });
  expect(stored).toBe(true);
});

test('backup downloads all 100 patches; restore writes chosen ones back', async ({ page }) => {
  await expect(page.getByTestId('slot-99')).toContainText('USER-001', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Backup' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download backup/ }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^MS-70CDR\+-backup-.*\.json$/);
  const file = await download.path();
  const json = JSON.parse(readFileSync(file!, 'utf8'));
  expect(json.format).toBe('zoom-stomp-editor/backup');
  expect(json.slots).toHaveLength(100);
  expect(json.slots[12].name).toBe('Pop Chorus');

  // Clobber memories 013, 014 and 015 on the pedal, then restore just those from the file.
  await page.evaluate(() => {
    const p = (window as unknown as W).__fakePedal;
    for (const i of [12, 13, 14]) p.slots[i] = p.slots[80].slice();
  });
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Backup' }).click();
  await page.getByTestId('restore-file').setInputFiles(file!);
  await page.getByRole('checkbox', { name: 'Select all' }).check();
  await page.getByRole('checkbox', { name: 'Select all' }).uncheck();
  for (const n of ['Pop Chorus', 'Deep Blue', 'Dual Reverb'])
    await page.getByRole('checkbox', { name: `Restore ${n}` }).check();
  await page.getByRole('button', { name: 'Write 3 to pedal…' }).click();
  const confirm = page.getByRole('dialog', { name: /Overwrite 3 patch memories/ });
  await expect(confirm).toContainText('013, 014, 015');
  await confirm.getByRole('button', { name: 'Overwrite' }).click();
  await expect(page.getByText('Restored 3 patches')).toBeVisible();
  const names = await page.evaluate(() =>
    [12, 13, 14].map((i) =>
      String.fromCharCode(
        ...((window as unknown as W).__fakePedal.slots[i] as Uint8Array).subarray(26, 36),
      ).trim(),
    ),
  );
  expect(names).toEqual(['Pop Chorus', 'Deep Blue', 'Dual Rever']); // 10-char short names in the PTCF header
  // what was overwritten went to the browser library first
  await page.getByRole('button', { name: 'Library' }).click();
  await expect(page.getByText(/Auto-backup of memory 013 before restore/)).toBeVisible();
});

test('factory presets: an edited memory is put back to its factory version', async ({ page }) => {
  await expect(page.getByTestId('slot-99')).toContainText('USER-001', { timeout: 15_000 });
  // change memory 001 and save it
  await page.getByRole('button', { name: /Stereo Delay on — toggle/ }).click();
  await page.keyboard.press('Control+s');
  await expect(page.getByText('Saved “C-D-R+” to memory 001')).toBeVisible();
  await expect(page.getByTestId('slot-0').getByLabel('changed from factory')).toBeVisible();

  await page.getByRole('button', { name: /^Factory reset$/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Factory presets' });
  await expect(dialog.getByTestId('factory-summary')).toHaveText('1 memory differs from factory');
  await dialog.getByRole('button', { name: 'Restore 1 to factory…' }).click();
  await page
    .getByRole('dialog', { name: 'Restore 1 memory to factory?' })
    .getByRole('button', { name: 'Restore factory presets' })
    .click();
  await expect(dialog.getByTestId('factory-summary')).toHaveText('Every memory matches its factory preset');
  const stillDelayOn = await page.evaluate(() => {
    const p = (window as unknown as W).__fakePedal;
    return p.editPatch.effects[2].enabled;
  });
  expect(stillDelayOn).toBe(true); // current memory reloaded with the factory version
});

test('tooltips explain every effect in the library', async ({ page }) => {
  await page.getByRole('tab', { name: /Modulation/ }).click();
  await page.getByTestId('lib-06000056').hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toContainText('BOSS CE-5 Chorus Ensemble');
  await expect(tip).toContainText('Best for');
  await page.getByRole('button', { name: /Compare modulation/ }).click();
  await expect(page.getByRole('dialog', { name: /Compare Modulation \(43\)/ })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(44);
});

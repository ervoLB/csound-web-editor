import { expect, test } from '@playwright/test';

async function openEditor(page: import('@playwright/test').Page) {
  await page.goto('/csound-web-editor/');
  await page.locator('.cm-content').waitFor({ timeout: 20_000 });
}

test('loads the editor and examples, plays audio and loads the WASM once', async ({ page }) => {
  const wasmRequests: string[] = [];
  const errors: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('.wasm')) wasmRequests.push(req.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await openEditor(page);
  await expect(page.locator('.cswe-item')).toHaveCount(10);
  await expect(page.locator('.cswe-doc-name')).toContainText('Basic Synth');
  await expect(page.locator('.cp-knob')).toHaveCount(3);

  await page.getByRole('button', { name: /^Play$/ }).click();
  await expect(page.locator('.cp-status').first()).toContainText('Playing', { timeout: 60_000 });
  await expect.poll(() => wasmRequests.length, { timeout: 60_000 }).toBe(1);
  expect(wasmRequests[0]).toContain('unpkg.com/@csound/wasm-bin@7.0.0/lib/csound.wasm');

  // A different example updates the editor and widget board and stops this player's sound.
  await page.locator('.cswe-item').filter({ hasText: 'Level Meter' }).click();
  await expect(page.locator('.cswe-doc-name')).toContainText('Level Meter');
  await expect(page.locator('.cp-meter')).toHaveCount(1);
  await expect(page.locator('.cp-status').first()).toContainText('Stopped');
  await page.getByRole('button', { name: /^Play$/ }).click();
  await expect(page.locator('.cp-status').first()).toContainText('Playing', { timeout: 60_000 });
  expect(wasmRequests).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('saves files explicitly to localStorage, reloads, opens and deletes them', async ({ page }) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('input').fill('my_synth.csd');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.cswe-saved-file')).toHaveCount(1);
  await expect(page.locator('.cswe-saved-file')).toContainText('my_synth.csd');

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('cswe:files:v1');
    return raw ? JSON.parse(raw) : null;
  });
  expect(stored.files).toHaveLength(1);
  expect(stored.files[0].name).toBe('my_synth.csd');
  expect(stored.files[0].code).toContain('<CsoundSynthesizer>');

  // Edit and save again: overwrites the open file without a dialog.
  await page.locator('.cm-content').click();
  await page.keyboard.type('; edit ');
  await expect(page.locator('.cswe-dirty')).toHaveCount(1);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.cswe-dirty')).toHaveCount(0);
  const updated = await page.evaluate(() => JSON.parse(localStorage.getItem('cswe:files:v1') || '{}'));
  expect(updated.files[0].code).toContain('; edit');

  // Reload: the saved file is still there and can be opened.
  await page.reload();
  await page.locator('.cm-content').waitFor({ timeout: 20_000 });
  await expect(page.locator('.cswe-saved-file')).toHaveCount(1);
  await page.locator('.cswe-saved-file .cswe-item').click();
  await expect(page.locator('.cswe-doc-name')).toContainText('my_synth.csd');
  await expect(page.locator('.cm-content')).toContainText('; edit');

  // Delete with confirmation.
  await page.getByRole('button', { name: 'Delete my_synth.csd' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('.cswe-saved-file')).toHaveCount(0);
  const afterDelete = await page.evaluate(() => JSON.parse(localStorage.getItem('cswe:files:v1') || '{}'));
  expect(afterDelete.files).toEqual([]);
});

test('warns before discarding edits and resets undo history when switching files', async ({ page }) => {
  await openEditor(page);
  await page.locator('.cm-content').click();
  await page.keyboard.type('; changed ');
  await expect(page.locator('.cswe-dirty')).toHaveCount(1);

  await page.locator('.cswe-item').filter({ hasText: 'Vibrato Synth' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Discard unsaved changes?');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.cswe-doc-name')).toContainText('Basic Synth');
  await expect(page.locator('.cm-content')).toContainText('; changed');

  await page.locator('.cswe-item').filter({ hasText: 'Vibrato Synth' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.locator('.cswe-doc-name')).toContainText('Vibrato Synth');
  await expect(page.locator('.cm-content')).not.toContainText('; changed');

  // Undo must not bring back text from the previous document.
  await page.locator('.cm-content').click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect(page.locator('.cm-content')).not.toContainText('; changed');
  await expect(page.locator('.cm-content')).toContainText('Vibrato Synth');
});

test('runs from the editor keyboard shortcut and supports a second namespace-less embed', async ({ page }) => {
  await openEditor(page);
  await page.locator('.cm-content').click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
  await expect(page.locator('.cp-status').first()).toContainText('Playing', { timeout: 60_000 });

  await page.evaluate(() => {
    const second = document.createElement('csound-web-editor');
    second.id = 'second-editor';
    document.body.appendChild(second);
  });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.getElementById('second-editor') as HTMLElement & { shadowRoot: ShadowRoot | null };
        return !!el?.shadowRoot?.querySelector('.cm-content');
      }),
    )
    .toBe(true);
  const secondState = await page.evaluate(() => {
    const el = document.getElementById('second-editor') as HTMLElement & { shadowRoot: ShadowRoot | null };
    const root = el.shadowRoot!;
    return {
      examples: root.querySelectorAll('.cswe-item').length,
      hasSave: [...root.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Save'),
      headings: [...root.querySelectorAll('.cswe-section__title')].map((h) => h.textContent),
    };
  });
  expect(secondState.examples).toBe(10);
  expect(secondState.hasSave).toBe(false);
  expect(secondState.headings).not.toContain('Saved files');

  // Mounting the second editor must not have interrupted the first one's playback.
  await expect(page.locator('.cp-status').first()).toContainText('Playing');

  await page.evaluate(() => document.getElementById('second-editor')?.remove());
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.getElementById('second-editor') as (HTMLElement & { shadowRoot: ShadowRoot | null }) | null;
        return !el || !el.shadowRoot?.querySelector('.cswe-mount');
      }),
    )
    .toBe(true);
});

test('traps and restores dialog focus inside the shadow root', async ({ page }) => {
  await openEditor(page);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const activeTag = await page.evaluate(() => {
    const root = document.querySelector('csound-web-editor')?.shadowRoot;
    return root?.activeElement?.tagName ?? null;
  });
  expect(activeTag).toBe('INPUT');
  await page.keyboard.press('Shift+Tab');
  const trapped = await dialog.evaluate((el) => el.contains(el.getRootNode() && (el.getRootNode() as ShadowRoot).activeElement));
  expect(trapped).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const restored = await page.evaluate(() => {
    const root = document.querySelector('csound-web-editor')?.shadowRoot;
    return root?.activeElement?.textContent?.trim() ?? null;
  });
  expect(restored).toBe('Save');
});

test('saving keeps editor undo history and a failed load keeps the current document', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openEditor(page);
  const content = page.locator('.cm-content');
  await content.click();
  await page.keyboard.type('; keepundo ');
  await expect(page.locator('.cswe-dirty')).toHaveCount(1);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input').fill('undo.csd');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await content.click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect(content).not.toContainText('; keepundo');

  // Inject an invalid saved CSD and try to open it: current document stays visible.
  await page.evaluate(() => {
    localStorage.setItem(
      'cswe:files:v1',
      JSON.stringify({ version: 1, files: [{ id: 'bad', name: 'bad.csd', code: 'not a csd', createdAt: 1, updatedAt: 1 }] }),
    );
  });
  await page.reload();
  await content.waitFor({ timeout: 20_000 });
  await page.locator('.cswe-saved-file .cswe-item').click();
  await expect(page.locator('.cswe-notice')).toContainText('not a CSD');
  await expect(page.locator('.cswe-doc-name')).toContainText('Basic Synth');
  await expect(content).toContainText('<CsoundSynthesizer>');
  expect(errors).toEqual([]);
});

test('rejects duplicate save names and keeps the file identity across a save retry', async ({ page }) => {
  await openEditor(page);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  let dialog = page.getByRole('dialog');
  await dialog.locator('input').fill('first.csd');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.cswe-saved-file')).toHaveCount(1);

  // New document with the same name is rejected instead of creating a duplicate.
  await page.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.locator('.cswe-doc-name')).toContainText('Untitled');
  await save.click();
  dialog = page.getByRole('dialog');
  await dialog.locator('input').fill('first.csd');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog.locator('.cswe-form-error')).toContainText('already exists');
  await dialog.locator('input').fill('second.csd');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.cswe-saved-file')).toHaveCount(2);

  // Make the next localStorage write fail once; saving an open file and retrying updates the same entry.
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    let failOnce = true;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (failOnce && key === 'cswe:files:v1') {
        failOnce = false;
        throw new DOMException('QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  });
  await page.locator('.cm-content').click();
  await page.keyboard.type('; retry ');
  await save.click();
  dialog = page.getByRole('dialog');
  await expect(dialog.locator('.cswe-form-error')).toContainText('could not be saved');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const files = await page.evaluate(() => JSON.parse(localStorage.getItem('cswe:files:v1') || '{}').files);
  expect(files).toHaveLength(2);
  expect(files.filter((f: { name: string }) => f.name === 'second.csd')).toHaveLength(1);
  expect(files.find((f: { name: string }) => f.name === 'second.csd').code).toContain('; retry');
});

test('toggles theme inside the component and remembers it for a storage namespace', async ({ page }) => {
  await page.goto('/csound-web-editor/');
  await page.locator('.cm-content').waitFor({ timeout: 20_000 });
  const host = page.locator('csound-web-editor');
  const shadowHasEditor = await host.evaluate((el) => !!el.shadowRoot?.querySelector('.cm-content'));
  expect(shadowHasEditor).toBe(true);

  const app = page.locator('.cswe-app');
  const before = await app.getAttribute('data-theme');
  await page.getByRole('button', { name: /Switch to (dark|light) theme/ }).click();
  const after = await app.getAttribute('data-theme');
  expect(after).not.toBe(before);
  expect(['dark', 'light']).toContain(after);

  await page.reload();
  await page.locator('.cm-content').waitFor({ timeout: 20_000 });
  await expect(page.locator('.cswe-app')).toHaveAttribute('data-theme', after!);
});

import { expect, test, type Page } from '@playwright/test';

async function openEditor(page: Page) {
  await page.goto('/csound-web-editor/');
  await page.locator('.cm-content').waitFor({ timeout: 20_000 });
}

async function fileAction(page: Page, label: 'New' | 'Save' | 'Open' | 'Download') {
  await page.locator('.cp-toolbar .cp-more__button').filter({ hasText: /^file$/i }).click();
  await page.locator('.cp-more__item').filter({ hasText: new RegExp(`^${label}$`, 'i') }).click();
}

async function openSection(page: Page, name: 'Saved files' | 'Examples') {
  const summary = page.locator('.cswe-section__summary').filter({ hasText: new RegExp(name, 'i') });
  const details = summary.locator('..');
  if (!(await details.evaluate((el) => el.hasAttribute('open')))) await summary.click();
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
  await expect(page.locator('.cp-toolbar__name')).toContainText('Basic Synth');
  await expect(page.locator('.cp-knob')).toHaveCount(3);
  await expect(page.locator('.cswe-actions')).toHaveCount(0);

  await page.getByRole('button', { name: /^Play$/ }).click();
  await expect(page.locator('.cp-status').first()).toContainText('Playing', { timeout: 60_000 });
  await expect.poll(() => wasmRequests.length, { timeout: 60_000 }).toBe(1);
  expect(wasmRequests[0]).toContain('unpkg.com/@csound/wasm-bin@7.0.0/lib/csound.wasm');

  // A different example updates the editor and widget board and stops this player's sound.
  await openSection(page, 'Examples');
  await page.locator('.cswe-item').filter({ hasText: 'Level Meter' }).click();
  await expect(page.locator('.cp-toolbar__name')).toContainText('Level Meter');
  await expect(page.locator('.cp-meter')).toHaveCount(1);
  await expect(page.locator('.cp-status').first()).toContainText('Stopped');
  await page.getByRole('button', { name: /^Play$/ }).click();
  await expect(page.locator('.cp-status').first()).toContainText('Playing', { timeout: 60_000 });
  expect(wasmRequests).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('sidebar starts open with collapsed lists in order, can hide/show and toggles examples', async ({ page }) => {
  await openEditor(page);
  const sidebar = page.locator('.cswe-sidebar');
  await expect(sidebar).toBeVisible();
  await expect(page.locator('.cswe-section')).toHaveCount(2);
  await expect(page.locator('.cswe-section[open]')).toHaveCount(0);
  const headings = await page.locator('.cswe-section__summary').allInnerTexts();
  expect(headings[0]).toMatch(/saved files/i);
  expect(headings[1]).toMatch(/examples/i);
  await expect(page.locator('.cswe-sidebar__note')).toHaveCount(0);

  await page.getByRole('button', { name: 'Hide sidebar' }).click();
  await expect(sidebar).toBeHidden();
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await expect(sidebar).toBeVisible();

  await openSection(page, 'Examples');
  await expect(page.locator('.cswe-section[open]')).toHaveCount(1);
  await expect(sidebar.locator('.cswe-item')).toHaveCount(10);
});

test('narrow screens start with the sidebar closed and dismiss it after picking a document', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  const sidebar = page.locator('.cswe-sidebar');
  await expect(sidebar).toBeHidden();
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await expect(sidebar).toBeVisible();
  const sidebarBox = await sidebar.boundingBox();
  expect(sidebarBox!.width).toBeLessThanOrEqual(374);
  await openSection(page, 'Examples');
  await page.locator('.cswe-item').filter({ hasText: 'Vibrato Synth' }).click();
  await expect(page.locator('.cp-toolbar__name')).toContainText('Vibrato Synth');
  await expect(sidebar).toBeHidden();
});

test('file menu saves files explicitly to localStorage, reloads, opens and deletes them', async ({ page }) => {
  await openEditor(page);
  await page.locator('.cp-toolbar .cp-more__button').filter({ hasText: /^file$/i }).click();
  const labels = (await page.locator('.cp-more__item').allInnerTexts()).map((t) => t.toLowerCase());
  expect(labels).toEqual(['new', 'save', 'open', 'download']);
  await page.keyboard.press('Escape');

  await fileAction(page, 'Save');
  let dialog = page.getByRole('dialog');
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
  await expect(page.getByRole('button', { name: 'Reset code' })).toBeVisible();
  await fileAction(page, 'Save');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cswe:files:v1') || '{}').files?.[0]?.code ?? ''))
    .toContain('; edit');

  // Reload: the saved file is still there and can be opened.
  await page.reload();
  await page.locator('.cm-content').waitFor({ timeout: 20_000 });
  await openSection(page, 'Saved files');
  await expect(page.locator('.cswe-saved-file')).toHaveCount(1);
  await page.locator('.cswe-saved-file .cswe-item').click();
  await expect(page.locator('.cp-toolbar__name')).toContainText('my_synth.csd');
  await expect(page.locator('.cswe-saved-file .cswe-item.is-active')).toHaveCount(1);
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
  await openSection(page, 'Examples');
  await page.locator('.cm-content').click();
  await page.keyboard.type('; changed ');
  await expect(page.getByRole('button', { name: 'Reset code' })).toBeVisible();

  await page.locator('.cswe-item').filter({ hasText: 'Vibrato Synth' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Discard unsaved changes?');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.cp-toolbar__name')).toContainText('Basic Synth');
  await expect(page.locator('.cm-content')).toContainText('; changed');

  await page.locator('.cswe-item').filter({ hasText: 'Vibrato Synth' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.locator('.cp-toolbar__name')).toContainText('Vibrato Synth');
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
      headings: [...root.querySelectorAll('.cswe-section__summary')].map((h) => h.textContent),
    };
  });
  expect(secondState.examples).toBe(10);
  expect(secondState.hasSave).toBe(false);
  expect(secondState.headings.some((h) => /saved files/i.test(h ?? ''))).toBe(false);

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
  await fileAction(page, 'Save');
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
  expect(restored).toBe('File');
});

test('saving keeps editor undo history and a failed load keeps the current document', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openEditor(page);
  const content = page.locator('.cm-content');
  await content.click();
  await page.keyboard.type('; keepundo ');
  await expect(page.getByRole('button', { name: 'Reset code' })).toBeVisible();
  await fileAction(page, 'Save');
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
  await openSection(page, 'Saved files');
  await page.locator('.cswe-saved-file .cswe-item').click();
  await expect(page.locator('.cswe-notice')).toContainText('not a CSD');
  await expect(page.locator('.cp-toolbar__name')).toContainText('Basic Synth');
  await expect(content).toContainText('<CsoundSynthesizer>');
  expect(errors).toEqual([]);
});

test('rejects duplicate save names and keeps the file identity across a save retry', async ({ page }) => {
  await openEditor(page);
  await fileAction(page, 'Save');
  let dialog = page.getByRole('dialog');
  await dialog.locator('input').fill('first.csd');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.cswe-saved-file')).toHaveCount(1);

  // New document with the same name is rejected instead of creating a duplicate.
  await fileAction(page, 'New');
  await expect(page.locator('.cp-toolbar__name')).toContainText('Untitled');
  await fileAction(page, 'Save');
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
  await fileAction(page, 'Save');
  dialog = page.getByRole('dialog');
  await expect(dialog.locator('.cswe-form-error')).toContainText('could not be saved');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const files = await page.evaluate(() => JSON.parse(localStorage.getItem('cswe:files:v1') || '{}').files);
  expect(files).toHaveLength(2);
  expect(files.filter((f: { name: string }) => f.name === 'second.csd')).toHaveLength(1);
  expect(files.find((f: { name: string }) => f.name === 'second.csd').code).toContain('; retry');
});

test('switchable panel/manpage themes, dark mode persistence and visible editor selection', async ({ page }) => {
  await openEditor(page);
  const app = page.locator('.cswe-app');
  await expect(app).toHaveAttribute('data-layout', 'panel');
  await page.getByRole('button', { name: 'Manpage', exact: true }).click();
  await expect(app).toHaveAttribute('data-layout', 'manpage');
  await expect(page.locator('.cp-board--text')).toHaveCount(1);
  await page.getByRole('button', { name: 'Panel', exact: true }).click();
  await expect(app).toHaveAttribute('data-layout', 'panel');
  await page.getByRole('button', { name: 'Manpage', exact: true }).click();

  const before = await app.getAttribute('data-theme');
  await page.getByRole('button', { name: /Switch to (dark|light) theme/ }).click();
  const after = await app.getAttribute('data-theme');
  expect(after).not.toBe(before);
  await page.reload();
  await page.locator('.cm-content').waitFor({ timeout: 20_000 });
  await expect(page.locator('.cswe-app')).toHaveAttribute('data-layout', 'manpage');
  await expect(page.locator('.cswe-app')).toHaveAttribute('data-theme', after!);
  expect(await page.evaluate(() => localStorage.getItem('cswe:layout'))).toBe('manpage');

  // Selecting code must be visibly highlighted (the active-line overlay must not cover it).
  await page.getByRole('button', { name: 'Panel', exact: true }).click();
  const line = page.locator('.cm-line').first();
  const box = await line.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + 200, box!.y + box!.height / 2, { steps: 5 });
  await page.mouse.up();
  const selection = await page.evaluate(() => {
    const root = document.querySelector('csound-web-editor')?.shadowRoot;
    const sel = root?.querySelector('.cm-selectionBackground');
    const active = root?.querySelector('.cm-activeLine');
    return {
      hasSelection: !!sel,
      selectionBg: sel ? getComputedStyle(sel).backgroundColor : null,
      activeBg: active ? getComputedStyle(active).backgroundColor : null,
    };
  });
  expect(selection.hasSelection).toBe(true);
  expect(selection.selectionBg).not.toBe('rgba(0, 0, 0, 0)');
  expect(selection.activeBg).toBe('rgba(0, 0, 0, 0)');
});

test('collapses long @WIDGET and @INSTRUMENT comments, expands by click/keyboard and re-collapses', async ({ page }) => {
  await openEditor(page);
  await expect(page.locator('.cm-meta-ellipsis').first()).toBeVisible();
  const instrument = page.locator('.cm-line').filter({ hasText: '@INSTRUMENT' }).first();
  const instrumentCollapsed = await instrument.innerText();
  expect(instrumentCollapsed).toContain('<@INSTRUMENT');
  expect(instrumentCollapsed).toContain('…');
  expect(instrumentCollapsed).not.toContain('description');

  const widget = page.locator('.cm-line').filter({ hasText: '@WIDGET' }).first();
  const widgetCollapsed = await widget.innerText();
  expect(widgetCollapsed).toMatch(/<@WIDGET\s+knob:\{id:\s*"knob_/i);
  expect(widgetCollapsed).toContain('…');
  expect(widgetCollapsed).not.toContain('range:');

  // Selecting the whole document does not expand every crossed meta line.
  await page.locator('.cm-line').first().click({ position: { x: 2, y: 5 } });
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a');
  await expect(page.locator('.cm-meta-ellipsis')).toHaveCount(4);

  // Keyboard navigation into the hidden suffix expands it (no invisible typing).
  await page.locator('.cm-line').first().click({ position: { x: 2, y: 5 } });
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await expect(instrument).toContainText('description');

  // Inserting a line above an expanded line keeps its timer remapped; it still collapses.
  await page.locator('.cm-line').first().click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  const shifted = page.locator('.cm-line').filter({ hasText: '@INSTRUMENT' }).first();
  await expect(shifted).toContainText('description');
  await page.waitForTimeout(5400);
  await expect(shifted).not.toContainText('description');
  await expect(shifted).toContainText('…');

  await shifted.click();
  await expect(shifted).toContainText('description');
  await widget.click();
  await expect(widget).toContainText('range:');
  await page.waitForTimeout(5400);
  await expect(shifted).not.toContainText('description');
  await expect(widget).not.toContainText('range:');
});

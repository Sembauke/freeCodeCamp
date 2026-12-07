import { test as base, expect, type Page } from '@playwright/test';
import { nvda } from '@guidepup/guidepup';
import { writeFile } from 'node:fs/promises';
import os from 'node:os';

const root = '/learn/responsive-web-design-v9/';
const css = root + 'lecture-what-is-css/what-is-css';
const workshop = root + 'workshop-debug-coding-journey-blog-page/step-2';
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
type Entry = { label: string; key?: string; speech: string[]; state: unknown };
const test = base.extend<{ speech: Entry[] }>({
  speech: async ({ page, browser }, use, info) => {
    const speech: Entry[] = [];
    try {
      await nvda.start({ capture: true, settings: {
        virtualBuffers: { autoSayAllOnPageLoad: false },
        speech: { symbolLevel: 300 }
      } });
      await use(speech);
    } finally {
      await writeFile(info.outputPath('speech.json'), JSON.stringify({
        nvda: nvda.version, browser: browser.version(), os: os.release(),
        test: info.title, status: info.status, speech
      }, null, 2));
      try { await nvda.stop(); } catch { /* Preserve original test result. */ }
    }
  }
});

async function state(page: Page) {
  return page.evaluate(() => ({
    saved: localStorage.getItem('accessibilityMode'),
    editors: [...document.querySelectorAll<HTMLTextAreaElement>('textarea.inputarea')].map(n => ({
      focused: document.activeElement === n,
      label: n.getAttribute('aria-label'), value: n.value,
      start: n.selectionStart, end: n.selectionEnd,
      cursor: n.closest('.monaco-editor')?.querySelector('.cursor')?.getAttribute('style')
    }))
  }));
}

async function press(page: Page, speech: Entry[], label: string, key: string, expected?: RegExp) {
  await nvda.clearSpokenPhraseLog();
  await nvda.press(key, { capture: true });
  const spoken = [...await nvda.spokenPhraseLog()];
  const current = await state(page);
  speech.push({ label, key, speech: spoken, state: current });
  console.log(JSON.stringify({ label, key, speech: spoken, focused: current.editors.findIndex(e => e.focused) }));
  if (expected) {
    expect.soft(current.editors.some(e => e.focused), label + ': editor focus').toBe(true);
    expect.soft(spoken.join(' ').trim(), label + ': actual NVDA speech').toMatch(expected);
  }
}

async function focusCode(page: Page, speech: Entry[], index = 0) {
  await page.bringToFront();
  await nvda.perform(nvda.keyboardCommands.reportTitle);
  for (let attempt = 0; attempt < 8 && !/free.?code.?camp|chrom(?:e|ium)|firefox|nightly/i.test(await nvda.lastSpokenPhrase()); attempt++) {
    await nvda.press('Alt+Escape', { capture: false });
    await wait(300);
    await nvda.perform(nvda.keyboardCommands.reportTitle);
  }
  console.log(JSON.stringify({ foreground: await nvda.lastSpokenPhrase() }));
  expect(await nvda.lastSpokenPhrase(), 'Windows browser must be foreground').toMatch(/free.?code.?camp|chrom(?:e|ium)|firefox|nightly/i);
  await page.locator('.monaco-editor').nth(index).click({ position: { x: 130, y: 10 } });
  await wait(400);
  await expect(page.locator('textarea.inputarea').nth(index)).toBeFocused();
  await nvda.clearSpokenPhraseLog();
  await nvda.perform(nvda.keyboardCommands.reportCurrentFocus);
  speech.push({ label: 'focused editor', speech: [...await nvda.spokenPhraseLog()], state: await state(page) });
}

async function firstLine(page: Page, speech: Entry[], index = 0) {
  await focusCode(page, speech, index);
  await nvda.press('Control+Home', { capture: true });
  await expect(page.locator('textarea.inputarea').nth(index)).toHaveJSProperty('selectionStart', 0);
}

async function lecture(page: Page, speech: Entry[], url: string) {
  await page.goto(url);
  const toggle = page.getByRole('button', { name: /interactive editor/i });
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.press('Enter');
  await expect(page.locator('.monaco-editor').first()).toBeVisible();
  await firstLine(page, speech);
}

test('CSS lecture speaks after toggle, reload, file and example changes', async ({ page, speech }) => {
  await lecture(page, speech, css);
  await press(page, speech, 'enable explicit accessibility', 'Control+e');
  await expect(page.locator('textarea.inputarea').first()).toHaveAccessibleName(/mode set to 'on'/);
  await press(page, speech, 'CSS right before reload', 'ArrowRight', /^l$/i);
  await press(page, speech, 'CSS next character', 'ArrowRight', /^i$/i);
  await page.reload();
  await firstLine(page, speech);
  await expect(page.locator('textarea.inputarea').first()).toHaveAccessibleName(/mode set to 'on'/);
  await press(page, speech, 'CSS right after reload', 'ArrowRight', /^l$/i);
  await press(page, speech, 'CSS left after reload', 'ArrowLeft', /^(?:<|less|less than)$/i);
  await press(page, speech, 'CSS empty line', 'ArrowDown', /blank/i);
  await press(page, speech, 'CSS nav line', 'ArrowDown', /nav.*navbar/i);
  await page.getByRole('tab', { name: 'styles.css', exact: true }).first().click();
  await firstLine(page, speech);
  await press(page, speech, 'CSS file switch', 'ArrowDown', /margin.*0/i);
  await firstLine(page, speech, 1);
  await press(page, speech, 'second example', 'ArrowRight', /^l$/i);
});

for (const [name, path] of [
  ['early HTML', 'lecture-understanding-html-attributes/what-is-html'],
  ['later HTML', 'lecture-accessible-media-elements/what-are-some-ways-to-make-web-applications-keyboard-accessible']
]) {
  test(name + ' speaks on direct load and reload with saved accessibility', async ({ page, speech }) => {
    await page.addInitScript(() => {
      if (localStorage.getItem('accessibilityMode') === null) localStorage.setItem('accessibilityMode', 'true');
    });
    await lecture(page, speech, root + path);
    const expected = name === 'early HTML' ? /^h$/i : /^b$/i;
    await press(page, speech, name + ' direct', 'ArrowRight', expected);
    await page.reload();
    await firstLine(page, speech);
    await press(page, speech, name + ' reload', 'ArrowRight', expected);
    await press(page, speech, name + ' left', 'ArrowLeft', /^(?:<|less|less than)$/i);
  });
}

async function jump(page: Page) {
  await nvda.press('Control+g', { capture: false });
  const input = page.locator('.quick-input-widget input');
  await expect(input).toBeVisible();
  await input.fill(':20:25');
  await expect(input).toHaveValue(':20:25');
  await nvda.press('Enter', { capture: true });
  await expect(page.locator('textarea.inputarea').first()).toBeFocused();
  if ((await page.locator('textarea.inputarea').first().getAttribute('aria-label'))?.includes("mode set to 'on'")) {
    expect(await page.locator('textarea.inputarea').first().evaluate(n => n.value.slice(n.selectionStart, n.selectionStart + 5))).toBe('</h4>');
  }
}

async function closingTag(page: Page, speech: Entry[], label: string, assertSpeech = true) {
  await jump(page);
  const expected = [/^(?:\/|slash|forward slash)$/i, /^h$/i, /^(?:4|four)$/i, /^(?:>|greater|greater than)$/i];
  for (let i = 0; i < expected.length; i++) {
    await press(page, speech, label + ' character ' + (i + 1), 'ArrowRight', assertSpeech ? expected[i] : undefined);
  }
}

test('later workshop: explicit on, automatic, restored on and reload', async ({ page, speech }) => {
  await page.goto(workshop);
  await focusCode(page, speech);
  await press(page, speech, 'workshop enable explicit', 'Control+e');
  await expect(page.locator('textarea.inputarea').first()).toHaveAccessibleName(/mode set to 'on'/);
  await closingTag(page, speech, 'workshop on');
  await press(page, speech, 'workshop select automatic', 'Control+e');
  await closingTag(page, speech, 'workshop automatic diagnostic', false);
  await press(page, speech, 'workshop restore explicit', 'Control+e');
  await expect(page.locator('textarea.inputarea').first()).toHaveAccessibleName(/mode set to 'on'/);
  await closingTag(page, speech, 'workshop restored');
  await page.reload();
  await focusCode(page, speech);
  await expect(page.locator('textarea.inputarea').first()).toHaveAccessibleName(/mode set to 'on'/);
  await closingTag(page, speech, 'workshop reload');
});

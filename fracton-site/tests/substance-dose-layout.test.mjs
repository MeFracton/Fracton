import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const css = await readFile(new URL('../src/styles/substance-pages.css', import.meta.url), 'utf8');

test('desktop dose ROA controls stay inside the available card width', () => {
  const desktopDoseLayout = css.match(
    /@media \(min-width: 64rem\) \{[\s\S]*?\.dosing-substance-page \.dosing-dose-controls \{[\s\S]*?\.dosing-substance-page \.dosing-dose-card \.dosing-dose-rows/,
  )?.[0];

  assert.ok(desktopDoseLayout, 'expected the desktop dose layout styles');
  assert.match(
    desktopDoseLayout,
    /\.dosing-substance-page \.dosing-dose-controls \.dosing-route-controls \{[\s\S]*?width: 100%;[\s\S]*?min-width: 0;[\s\S]*?max-width: 100%;[\s\S]*?overflow: hidden;/,
  );
  assert.match(
    desktopDoseLayout,
    /\.dosing-substance-page \.dosing-dose-controls \.dosing-route-pills \{[\s\S]*?width: 100%;[\s\S]*?min-width: 0;[\s\S]*?max-width: 100%;[\s\S]*?overflow-x: auto;/,
  );
});

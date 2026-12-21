import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const styles=fs.readFileSync(path.join(root,'styles.css'),'utf8');
const contrast=fs.readFileSync(path.join(root,'css','ui-contrast-fixes.css'),'utf8');

test('planning uses a compact agenda selector and structured event cards',()=>{
  assert.match(app,/calendar-filter-menu/);
  assert.match(app,/data-calendar-toggle/);
  assert.match(app,/calendar-event-copy/);
  assert.match(app,/calendar-event-time/);
  assert.match(styles,/\.calendar-filter-menu summary/);
  assert.match(styles,/\.calendar-event\{position:relative;display:grid/);
});

test('calendar cards use a foreground derived from the card surface',()=>{
  assert.match(app,/--st-paper-ink/);
  assert.match(contrast,/calendar-event strong \{ color: var\(--st-paper-ink/);
  assert.match(contrast,/calendar-filter\.active \{ border-color: var\(--calendar-color\)/);
});
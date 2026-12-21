import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const source=fs.readFileSync(path.join(root,'apple-agenda.js'),'utf8');

test('visibility recovery only reveals paired, hidden calendars',()=>{
  assert.match(source,/function restoreVisibleCalendars\(\)/);
  assert.match(source,/const allowed=new Set\(cfg\.allowed\.map\(core\.nameKey\)\)/);
  assert.match(source,/allowed\.has\(core\.nameKey\(calendar\.name\)\)&&calendar\.visible===false/);
  assert.match(source,/hiddenIds\.has\(calendar\.id\)\?\{\.\.\.calendar,visible:true\}:calendar/);
  assert.match(source,/Je afspraken zijn niet gewijzigd/);
});

test('settings expose the recovery action only after hidden linked items are diagnosed',()=>{
  assert.match(source,/Number\(cfg\.lastDiagnostics\?\.hiddenItems\|\|0\)>0/);
  assert.match(source,/data-apple-show-calendars/);
  assert.match(source,/if\(e\.target\.closest\('\[data-apple-show-calendars\]'\)\)restoreVisibleCalendars\(\)/);
});
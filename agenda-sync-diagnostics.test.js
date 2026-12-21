const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('agenda diagnostics expose counts and date range without appointment content', () => {
  const app = fs.readFileSync(__dirname + '/app.js', 'utf8');
  const receiver = fs.readFileSync(__dirname + '/apple-agenda.js', 'utf8');
  assert.match(app, /function agendaImportDiagnostics\(scope = \[\], source = ''\)/);
  assert.match(app, /planningTotal.*scopedItems.*visibleItems.*hiddenItems/s);
  assert.match(receiver, /lastDiagnostics:\{\.\.\.diagnostics,received:snapshot\.events\.length/);
  assert.match(receiver, /function diagnosticsMarkup\(d\)/);
  assert.match(receiver, /Geen afspraakinhoud; alleen technische aantallen/);
  assert.doesNotMatch(receiver, /lastDiagnostics:[\s\S]*event\.title/);
});

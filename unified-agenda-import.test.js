const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('manual and automatic Apple Agenda intake share one canonical importer', () => {
  const app = fs.readFileSync(__dirname + '/app.js', 'utf8');
  const receiver = fs.readFileSync(__dirname + '/apple-agenda.js', 'utf8');
  assert.match(app, /function applyCalendarEvents\(events,/);
  assert.match(app, /function finishCalendarImport\(events, choices = new Map\(\)\) \{\n  const result = applyCalendarEvents\(events, \{ choices \}\);/);
  assert.match(receiver, /applyCalendarEvents\(safeSnapshot\.events,\{source:i\.accountId,/);
  assert.doesNotMatch(receiver, /core\.reconcile\(data\.planning/);
});

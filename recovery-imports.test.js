import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require=createRequire(import.meta.url);
const importer=require('./import-core.js');
const root=path.dirname(fileURLToPath(import.meta.url));
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');

test('task recovery imports parse, deduplicate and preserve existing data',()=>{
  const text='taken | Belastingaangifte | 2027-03-01 | Kees | hoog | nee | Aangifte voorbereiden';
  const analysis=importer.analyse([importer.textRead(text)],{target:'auto',today:'2026-12-21',data:{tasks:[]}});
  assert.equal(analysis.entries.length,1);
  const entry=analysis.entries[0];
  assert.equal(entry.target,'tasks');
  assert.equal(entry.rec.title,'Belastingaangifte');
  assert.equal(entry.rec.deadline,'2027-03-01');
  assert.equal(entry.rec.person,'Kees');
  assert.equal(entry.rec.priority,'hoog');
  const data={tasks:[]};
  const applied=importer.applyEntries(data,[entry],{id:()=> 'imported-task'});
  assert.equal(applied.counts.tasks,1);
  assert.deepEqual(data.tasks,[{id:'imported-task',title:'Belastingaangifte',due:'2027-03-01',person:'Kees',priority:'hoog',done:false,note:'Aangifte voorbereiden'}]);
  const duplicate=importer.analyse([importer.textRead(text)],{target:'auto',today:'2026-12-21',data});
  assert.equal(duplicate.entries[0].duplicate,true);
  assert.equal(duplicate.entries[0].selected,false);
});

test('tasks are a real app destination with a recovery import entry point',()=>{
  assert.match(app,/tasks: renderTasks/);
  assert.match(app,/function renderTasks\(\)/);
  assert.match(app,/data-toggle="tasks:/);
  assert.match(app,/tasks:\{label:'Taken'/);
  assert.match(app,/Taken herstellen of importeren/);
  assert.match(app, /name === 'title' \|\| \(name === 'due' && current === 'chores'\)/);
});
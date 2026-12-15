const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('./data-core.js');
const source = fs.readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
const start = source.indexOf('function migrateData(raw) {');
const end = source.indexOf('const RECOVERY_KEYS',start);
assert.ok(start >= 0 && end > start);
const clone = x => JSON.parse(JSON.stringify(x));
const initialData = Object.fromEntries(['planning','meals','groceries','chores','stock','ideas','home','trips','freezer','tripFolders','tripSections'].map(k=>[k,[]]));
const migrate = vm.runInNewContext(source.slice(start,end)+'\nmigrateData', {
  clone, initialData, SamenThuisCore:core,
  migrateLegacyFreezerStock:()=>{}, defaultCalendars:()=>[],
  calendarNameKey:x=>x, validCalendarPerson:x=>x, inferCalendarPerson:()=> 'Samen',
  todayISO:()=> '2026-12-15'
});
const fixtures = {
  groceries:[{id:'g',stockReceipt:{stockId:'s',quantity:2,date:'2026-12-15'}}],
  meals:[{id:'m',stockConsumption:{date:'2026-12-15',changes:[{id:'s',quantity:1}]}}],
  planning:[{id:'p',tripItemId:'t'},{id:'b',billAgendaKey:'bill:2026-12-15'}],
  chores:[{id:'c',homeItemId:'h',completedDates:['2026-12-15']}],
  budgetV23:{goals:[{id:'goal',tripFolderId:'trip'}],financialLedger:{transactions:[{externalId:'fuel:f'},{externalId:'grocery:r'}]}},
  tripFolders:[{id:'trip',name:'Reis'}], tripSections:[], trips:[]
};
test('integration metadata survives repeated JSON migration',()=>{
  let value=clone(fixtures);
  for(let i=0;i<2;i++) value=clone(migrate(value));
  for(const [key,field] of [['groceries','stockReceipt'],['meals','stockConsumption'],['chores','homeItemId'],['chores','completedDates']])
    assert.deepEqual(value[key][0][field],fixtures[key][0][field]);
  assert.equal(value.planning[0].tripItemId,'t');
  assert.equal(value.planning[1].billAgendaKey,'bill:2026-12-15');
  assert.deepEqual(value.budgetV23,fixtures.budgetV23);
});

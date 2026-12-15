const test=require('node:test');const assert=require('node:assert/strict');const s=require('node:fs').readFileSync(require('node:path').join(__dirname,'app.js'),'utf8');
test('today retains widgets and prioritizes daily actions',()=>{const t=s.slice(s.indexOf('function renderToday()'),s.indexOf('function sortPlanning'));for(const x of ['todayStats','todayChores','todayAgenda','todayGroceries','lowStock','renderDailyQuestion()','renderTravelActions()','st-today-priorities'])assert.ok(t.includes(x),x);assert.ok(t.indexOf('todayAgenda')<t.indexOf('renderDailyQuestion()'));});

test('enhanced dashboard uses authenticated greeting too',()=>{const t=s.slice(s.indexOf('function html18()'),s.indexOf('async function weather18'));assert.ok(t.includes('data-today-greeting'));assert.ok(t.includes('esc(todayGreeting())'));assert.ok(!t.includes('<span>K</span><span>D</span>'));});

test('dashboard provides meal shortcut and explicit empty day state',()=>{const t=s.slice(s.indexOf('function html18()'),s.indexOf('async function weather18'));assert.ok(t.includes('data-view="meals"'));assert.ok(t.includes('Geen taken gepland'));assert.ok(t.includes('Alles afgerond'));});

const test=require('node:test');
const assert=require('node:assert/strict');
const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'shell.css'),'utf8');
test('responsive shell preserves mobile navigation and adds desktop rail',()=>{for(const t of ['@media (min-width: 768px)','@media (min-width: 1180px)','--st-rail-width: 96px','--st-rail-width: 224px','padding-inline-start: var(--st-rail-width)','flex-direction: column','flex-direction: row','bottom: 0'])assert.ok(css.includes(t),t);});

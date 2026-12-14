const test=require('node:test');
const assert=require('node:assert/strict');
const css=require('node:fs').readFileSync(require('node:path').join(__dirname,'shell.css'),'utf8');
test('shell uses existing appearance tokens and accessible controls',()=>{for(const t of ['var(--radius-md,14px)','var(--shadow-xs,none)','var(--shadow-sm,none)','html[data-appearance="minimal"] body.st-shell .st-tile','min-height: 44px','var(--st-focus,var(--st-accent))'])assert.ok(css.includes(t),t);});

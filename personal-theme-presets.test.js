import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require=createRequire(import.meta.url);
const preferences=require('./personal-preferences-core.js');
const colorRoles=['background','card','accent','button','buttonText','navigation','activeItem','inactiveItem','icon','border','link','table','chart','success','warning','error'];

test('complete theme presets provide every color role',()=>{
  const presets=preferences.THEME_PRESETS;
  assert.deepEqual(Object.keys(presets).sort(),['forest','lavender','midnight','ocean','sunrise']);
  for(const preset of Object.values(presets)){
    assert.match(preset.label,/\S/);
    assert.ok(['light','dark'].includes(preset.ui.theme));
    assert.match(preset.ui.textColor,/^#[0-9a-f]{6}$/i);
    assert.match(preset.ui.secondaryTextColor,/^#[0-9a-f]{6}$/i);
    assert.deepEqual(Object.keys(preset.ui.colors).sort(),colorRoles.slice().sort());
    for(const value of Object.values(preset.ui.colors)) assert.match(value,/^#[0-9a-f]{6}$/i);
  }
});

test('theme preset selection survives preference normalization',()=>{
  assert.equal(preferences.normalize({ui:{themePreset:'forest'}},[]).ui.themePreset,'forest');
  assert.equal(preferences.normalize({ui:{themePreset:'unknown'}},[]).ui.themePreset,'custom');
});
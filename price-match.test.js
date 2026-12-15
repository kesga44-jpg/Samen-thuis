const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync(__dirname+'/app.js','utf8');
test('prijsreferenties gebruiken hele productnamen en negeren deelwoorden',()=>{
  const data = {priceReferences:['IJs','Houdbare melk','Olijfolie extra vierge','Rijst basmati','Kaas (jong belegen)'].map(product=>({product}))};
  const match = require('node:vm').runInNewContext(
    source.slice(source.indexOf('const norm15 ='),source.indexOf('const esc15 ='))+
    source.slice(source.indexOf('function bestRefs15'),source.indexOf('function priceBadge15'))+';bestRefs15',{data});
  for (const label of ['BOODSCHAPPENLIJST','590 ml kokosmelk','500 g spinazie + extra spinazie','kaas-tortellini','5 tenen knoflook + een beetje extra']) {
    assert.equal(match(label).length,0,label);
  }
  assert.equal(match('Rijst')[0].product,'Rijst basmati');
  assert.equal(match('1 liter houdbare melk')[0].product,'Houdbare melk');
});

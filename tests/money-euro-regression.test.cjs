// Tests de non-régression du clavier monétaire en euros (sans navigateur).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../refonte/course-ui.js'), 'utf8');
const begin = source.indexOf('function moneyFormat(');
const end = source.indexOf('moneyPad.addEventListener("pointerdown"', begin);
assert.ok(begin >= 0 && end > begin, 'Clavier monétaire introuvable');
const code = source.slice(begin, end);
const context = {
 document: {addEventListener() {}, createElement() {return {setAttribute() {}, append() {}, dataset: {}, className: '', hidden: true};}},
 HTMLInputElement: class {},
};
vm.createContext(context);
vm.runInContext(code, context);
const format = value => vm.runInContext('moneyFormat('+JSON.stringify(value)+')', context);
const normalize = value => vm.runInContext('moneyNormalize('+JSON.stringify(value)+')', context);
const key = (value, button) => vm.runInContext('moneyKeyValue('+JSON.stringify(value)+','+JSON.stringify(button)+')', context);
for (const n of ['5','10','12','25','30','150']) {
 assert.equal(format(n), n+',00');
}
assert.equal(key('','3'),'3,00');
assert.equal(key('3,00','0'),'30,00');
assert.equal(key('30,00','00'),'3000,00');
assert.equal(key('30,00','back'),'3,00');
assert.equal(key('3,00','clear'),'');
assert.equal(normalize('30'),'30,00');
assert.equal(normalize('30,50'),'30,50');
assert.equal(normalize('0,30'),'0,30');
assert.equal(normalize('30.50'),'30,50');
assert.throws(()=>normalize('30,501'));
assert.throws(()=>normalize('abc'));
console.log('Saisie euros : tests de régression réussis');

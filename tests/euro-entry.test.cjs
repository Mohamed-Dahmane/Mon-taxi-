const assert=require('node:assert/strict');
const {parse,display,cents}=require('../euro-entry.js');
for(const [typed,expected] of [['30',30],['5',5],['30,50',30.5],['0,50',0.5],['0.30',0.3],['30,00',30]]){
 assert.equal(parse(typed),expected,typed);
 assert.equal(cents(typed),Math.round(expected*100),typed);
 assert.equal(display(typed),expected.toFixed(2).replace('.',','),typed);
}
for(const bad of ['','abc','30,123','1,2,3','-','Infinity'])assert.equal(parse(bad),null,bad);
console.log('Euro-entry parsing tests passed');

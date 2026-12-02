const assert=require("node:assert/strict");
const commission=require("./commission-euros.js");
assert.deepEqual(commission.parse("0"),{valid:true,amount:0});
assert.deepEqual(commission.parse("10"),{valid:true,amount:10});
assert.equal(commission.format("0"),"0,00 €");
assert.equal(commission.format("10"),"10,00 €");
for(const invalid of ["","10,50","10.50","-1","abc"])assert.equal(commission.parse(invalid).valid,false);
assert.equal(commission.shouldShow({commissionApplicable:true}),true);
assert.equal(commission.shouldShow({commissionApplicable:false}),false);
console.log("Commission integer rules: OK");

assert.deepEqual(commission.validatePerVehicle("10",3),{valid:true,amount:10,total:30});
assert.deepEqual(commission.validatePerVehicle("0",3),{valid:true,amount:0,total:0});
assert.equal(commission.validatePerVehicle("10.50",2).valid,false);
assert.equal(commission.validatePerVehicle("10",0).valid,false);

assert.equal(commission.validatePerVehicle(String(Number.MAX_SAFE_INTEGER),2).valid,false);
assert.equal(commission.validatePerVehicle("10",1.5).valid,false);

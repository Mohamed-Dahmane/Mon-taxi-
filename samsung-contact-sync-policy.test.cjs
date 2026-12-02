const assert=require("node:assert/strict");
const {preview,approvedChanges}=require("./samsung-contact-sync-policy.js");
const app=[{name:"TX Alice",phone:"+32470112233"},{name:"TX Bob",phone:"+32470112244"}];
const phone=[{name:"Alice",phone:"+32470112233"},{name:"TX Charlie",phone:"+32470112255"}];
const plan=preview(app,phone,["tel:+32470112255"]);
assert.equal(plan.toApp.length,0);
assert.deepEqual(plan.toPhone.map(c=>c.name),["TX Bob"]);
assert.equal(plan.conflicts.length,1);
assert.equal(plan.requiresConfirmation,true);
assert.equal(approvedChanges(plan).toPhone.length,0);
assert.equal(approvedChanges(plan,true).toPhone.length,1);
console.log("Samsung sync preview and confirmation: OK");

const reverse=preview([{name:"TX Exclu",phone:"+32479999999"}],[],["tel:+32479999999"]);
assert.equal(reverse.toPhone.length,0);
assert.equal(approvedChanges(plan,true).conflicts.length,0);
assert.equal(plan.conflicts.length,1);

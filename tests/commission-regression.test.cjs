const test=require("node:test");
const assert=require("node:assert/strict");
const core=require("../refonte/clean-core.js");
const makeController=require("../refonte/course-controller.js");
test("free commissions: total includes other driver, cash does not",()=>{
 const s=core.empty();s.freeCommissions=[
  {id:"mine",day:"2026-11-30",amountCents:1000,beneficiary:"",paidByMe:true},
  {id:"other",day:"2026-11-30",amountCents:2500,beneficiary:"",paidByMe:false}
 ];
 const row=core.dayTotals(core.validateState(s),"2026-11-30");
 assert.equal(row.commission,3500);assert.equal(row.cashCommission,1000);assert.equal(row.cashReal,-1000);
});
test("backup restores free commissions and rejects duplicates",()=>{
 const s=core.empty();s.freeCommissions=[{id:"one",day:"2026-11-30",amountCents:1700,beneficiary:"",paidByMe:true}];
 assert.deepEqual(core.readBackup(core.backup(s)).freeCommissions,s.freeCommissions);
 assert.throws(()=>core.validateState({...s,freeCommissions:[...s.freeCommissions,...s.freeCommissions]}),/doublon|invalide/i);
});
test("edited commission persists, restores, and rejects decimals",()=>{
 const c=makeController({load:()=>core.empty(),save:()=>{}});
 c.plan({id:"ride-1",kind:"reservation",from:"A",to:"B",date:"2026-11-30",time:"08:00",commissionCents:1000,driverIsMe:true});
 c.editCourse("ride-1",{commissionCents:1700});
 assert.equal(c.snapshot().courses[0].commissionCents,1700);
 assert.equal(core.readBackup(c.backup()).courses[0].commissionCents,1700);
 c.editCourse("ride-1",{commissionCents:0});
 assert.equal(c.snapshot().courses[0].commissionCents,0);
 assert.throws(()=>c.editCourse("ride-1",{commissionCents:1250}),/entiers/);
});

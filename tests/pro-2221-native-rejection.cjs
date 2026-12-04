// Regression contract: a refused checkout never becomes a paid transaction.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const native=fs.readFileSync('app/src/main/java/be/montaxi/gestion/MainActivity.java','utf8');
const ui=fs.readFileSync('refonte/course-ui.js','utf8');
const sumup=require('../refonte/sumup-course-payment');
assert.match(native,/native_sdk_active/);
assert.match(native,/archived_attempt_/);
assert.match(native,/taxi-sumup-start-rejected/);
assert.match(native,/Fermer l’écran SumUp en cours puis relancer/);
assert.match(ui,/taxi-sumup-start-rejected/);
assert.match(ui,/\["native_sdk_active","duplicate_attempt_id","invalid_request","native_setup_failed"\]\.includes\(d\.reason\)/);
assert.match(ui,/c\.payment\?\.attemptId!==d\.attemptId/);
assert.match(ui,/controller\.receiveSumUp\(c\.id,\{attemptId:d\.attemptId,status:"cancelled"\}\)/);
const rejectedHandler=ui.split('window.addEventListener("taxi-sumup-start-rejected",e=>{')[1].split('window.addEventListener("mon-taxi-sumup-result"')[0];
assert.doesNotMatch(rejectedHandler,/associateSumUp|beginSumUp|checkoutWithLocalReceipt|TaxiSumUp\.checkout\(/);
assert.match(rejectedHandler,/controller\.receiveSumUp/);
assert.equal(sumup({status:'payment_pending',payment:{method:'sumup',attemptId:'A',amountCents:7000}},{attemptId:'A',status:'cancelled'}).type,'paymentFailed');
assert.throws(()=>sumup({status:'payment_pending',payment:{method:'sumup',attemptId:'A',amountCents:7000}},{attemptId:'B',status:'success',transactionCode:'T',amountCents:7000,currency:'EUR'}),/non associé/);
// Real controller state transitions: rejected pre-checkout is NOT a paid ride.
const controller=require('../refonte/course-controller')();
for(const id of ['new-refused','other-pending','independent-external']){
 controller.plan({id,kind:'direct',from:'The Dominican',to:'BRU',driverIsMe:true,commissionCents:0});
 controller.load(id);controller.start(id);controller.finish(id);
}
controller.beginSumUp('new-refused',7000,'new-attempt');
assert.equal(controller.snapshot().courses.find(c=>c.id==='new-refused').status,'payment_pending');
assert.throws(()=>controller.receiveSumUp('new-refused',{attemptId:'old-native-attempt',status:'cancelled'}),/non associé/);
assert.equal(controller.snapshot().courses.find(c=>c.id==='new-refused').status,'payment_pending');
controller.receiveSumUp('new-refused',{attemptId:'new-attempt',status:'cancelled'});
assert.equal(controller.snapshot().courses.find(c=>c.id==='new-refused').status,'awaiting_payment');
assert.equal(controller.snapshot().courses.find(c=>c.id==='new-refused').lastPaymentAttempt.attemptId,'new-attempt');
assert.equal(controller.snapshot().ledger.length,0);
controller.beginSumUp('other-pending',100,'other-attempt');
controller.beginSumUp('new-refused',7000,'another-attempt');
assert.equal(controller.snapshot().courses.find(c=>c.id==='new-refused').status,'payment_pending');
assert.equal(controller.snapshot().courses.find(c=>c.id==='other-pending').status,'payment_pending');
assert.equal(controller.snapshot().ledger.length,0);
// An external payment on a different device is not evidence that the SDK attempt succeeded.
assert.equal(controller.snapshot().courses.find(c=>c.id==='independent-external').status,'awaiting_payment');
assert.throws(()=>controller.associateSumUp('other-pending',6900,0,'EXTERNAL70','2026-12-03T05:25:00Z'),/Montant du reçu différent/);
assert.equal(controller.snapshot().ledger.length,0);
controller.associateSumUp('other-pending',100,0,'VERIFIED-ONE','2026-12-03T05:25:00Z');
assert.equal(controller.snapshot().courses.find(c=>c.id==='other-pending').status,'archived');
assert.equal(controller.snapshot().ledger.length,1);
assert.equal(controller.snapshot().ledger[0].attemptId,'other-attempt');
assert.equal(controller.snapshot().ledger[0].reference,'VERIFIED-ONE');
assert.throws(()=>controller.associateSumUp('other-pending',100,0,'VERIFIED-ONE','2026-12-03T05:25:00Z'),/attente/);
assert.match(ui,/sumup-associate-external/);
assert.match(ui,/controller\.associateSumUp\(c\.id,d\.amountCents,pending\?/);
assert.match(ui,/\["awaiting_payment","payment_pending"\]\.includes\(c\.status\)/);
assert.match(native,/private void findSumUpReceipt\(String courseId,int cents\)/);
assert.match(native,/new TaxiReceiptOAuthClient\(\)\.payment\(token,reference,null,cents\)/);

assert.match(ui,/TaxiSumUp\.findReceipt\(c\.id,c\.payment\.amountCents\)/);

assert.match(native,/private void resolvePreCheckoutSumUp\(String nativeAttempt\)/);
assert.match(native,/last_precheckout_recovery/);
assert.match(native,/activeSumUpAttempt!=null\|\|current==null/);
assert.match(native,/resolvePreCheckout\(String nativeAttemptId\)/);
assert.match(ui,/sumup-release-precheckout/);
assert.match(ui,/taxi-sumup-precheckout-released/);
assert.match(ui,/\["setup","login","reconnecting","reader"\]/);
assert.doesNotMatch(native.slice(native.indexOf("private void resolvePreCheckoutSumUp("),native.indexOf("private void beginSumUpPayment(")),/SumUpAPI\.checkout\(/);
console.log('Contrats refus natif et anti-double encaissement : OK');

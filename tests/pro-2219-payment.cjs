const assert=require('node:assert/strict'),fs=require('node:fs'),c=require('../refonte/course-controller')();
for(const id of ['pending','already-paid','cash','delete']){
 c.plan({id,kind:'direct',from:'A',to:'B',driverIsMe:true,commissionCents:0});c.load(id);c.start(id);c.finish(id);
}
c.beginSumUp('pending',2000,'attempt1');
assert.throws(()=>c.removeCourse('pending'),/confirmation du paiement/);
c.beginSumUp('already-paid',2000,'attempt2');
assert.equal(c.snapshot().courses.find(c=>c.id==='already-paid').status,'payment_pending');
c.associateSumUp('already-paid',2000,0,'T20','2026-12-03T09:00:00Z');
c.cash('cash',2000);c.removeCourse('delete');
assert.equal(c.snapshot().courses.find(c=>c.id==='pending').status,'payment_pending');
assert.equal(c.snapshot().ledger.length,2);
c.receiveSumUp('pending',{attemptId:'attempt1',status:'cancelled',amountCents:2000,currency:'EUR',transactionCode:'T21',verifiedBy:'sumup_transactions_api'});
c.removeCourse('pending');assert.equal(c.snapshot().trash.length,2);
const native=fs.readFileSync('app/src/main/java/be/montaxi/gestion/MainActivity.java','utf8');
assert.doesNotMatch(native,/Clé API SumUp|sumUpRead\(/);
assert.match(native,/new TaxiReceiptOAuthClient\(\)\.payment\(token,null,attempt,cents\)/);
assert.match(fs.readFileSync('app/build.gradle','utf8'),/applicationId 'be\.montaxi\.pro'/);
assert.doesNotMatch(fs.readFileSync('app/src/main/AndroidManifest.xml','utf8'),/be\.montaxi\.gestion\.empreinte/);
console.log('Paiement confirmé indépendant, espèces, suppression, protection anti-double débit et identité Pro : OK');

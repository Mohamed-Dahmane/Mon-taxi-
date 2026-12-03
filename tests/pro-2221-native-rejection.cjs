// Regression contract: a refused checkout never becomes a paid transaction.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const native=fs.readFileSync('app/src/main/java/be/montaxi/gestion/MainActivity.java','utf8');
const ui=fs.readFileSync('refonte/course-ui.js','utf8');
const sumup=require('../refonte/sumup-course-payment');
assert.match(native,/native_journal_occupied/);
assert.match(native,/taxi-sumup-start-rejected/);
assert.match(native,/publishSumUp\(\);showSumUpMessage\("Une tentative SumUp reste à vérifier/);
assert.match(ui,/taxi-sumup-start-rejected/);
assert.match(ui,/\["native_journal_occupied","invalid_request","native_setup_failed"\]\.includes\(d\.reason\)/);
assert.match(ui,/c\.payment\?\.attemptId!==d\.attemptId/);
assert.match(ui,/controller\.receiveSumUp\(c\.id,\{attemptId:d\.attemptId,status:"cancelled"\}\)/);
const rejectedHandler=ui.split('window.addEventListener("taxi-sumup-start-rejected",e=>{')[1].split('window.addEventListener("mon-taxi-sumup-result"')[0];
assert.doesNotMatch(rejectedHandler,/associateSumUp|beginSumUp|checkoutWithLocalReceipt|TaxiSumUp\.checkout\(/);
assert.match(rejectedHandler,/controller\.receiveSumUp/);
assert.equal(sumup({status:'payment_pending',payment:{method:'sumup',attemptId:'A',amountCents:7000}},{attemptId:'A',status:'cancelled'}).type,'paymentFailed');
assert.throws(()=>sumup({status:'payment_pending',payment:{method:'sumup',attemptId:'A',amountCents:7000}},{attemptId:'B',status:'success',transactionCode:'T',amountCents:7000,currency:'EUR'}),/non associé/);
console.log('Contrats refus natif et anti-double encaissement : OK');

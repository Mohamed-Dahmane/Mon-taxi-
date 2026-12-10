"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const base={kind:"direct",from:"Hôtel Démo",to:"Brussels Airport (BRU)",driverIsMe:true};
const original=create();
function pending(t,id){t.plan({id,client:id,...base});t.load(id);t.start(id);t.finish(id);}
pending(original,"legacy-cash");original.cash("legacy-cash",6480);
original.setReceiptProfile({driverNumber:"PROTECTED-LEGACY",enabled:true,strokes:[[[10,20],[30,40]]]});
for(const id of ["modern-cash","modern-card","modern-recovery"])pending(original,id);
pending(original,"previous-model-cash");original.cash("previous-model-cash",6480);
pending(original,"previous-v2-cash");original.cash("previous-v2-cash",6480);
const before=original.snapshot();
before.courses.find(x=>x.id==="previous-model-cash").paymentReceiptLayout="transport-taxi-v1";
before.courses.find(x=>x.id==="previous-v2-cash").paymentReceiptLayout="transport-taxi-v2";
const changed=create({load:()=>before,save:()=>{}},{transportTaxiReceipt:true});
changed.cash("modern-cash",6480,100);
changed.beginSumUp("modern-card",6480,"test-card");
changed.receiveSumUp("modern-card",{status:"success",transactionCode:"CARD-FIXTURE",attemptId:"test-card",amountCents:6480,currency:"EUR",verifiedBy:"sumup_transactions_api",paidAt:"2026-12-10T23:10:00Z"});
changed.associateSumUp("modern-recovery",6480,0,"CARD-RECOVERY","2026-12-10T23:10:00Z");
const fixture=changed.snapshot(),byId=id=>fixture.courses.find(x=>x.id===id);
assert.equal(byId("legacy-cash").paymentReceiptLayout,undefined);
for(const id of ["modern-cash","modern-card","modern-recovery"])assert.equal(byId(id).paymentReceiptLayout,"transport-taxi-v3");
assert.equal(byId("previous-model-cash").paymentReceiptLayout,"transport-taxi-v1");
assert.deepEqual(fixture.ledger.map(p=>[p.courseId,p.method,p.amountCents]),[["legacy-cash","cash",6480],["previous-model-cash","cash",6480],["previous-v2-cash","cash",6480],["modern-cash","cash",6480],["modern-card","sumup",6480],["modern-recovery","sumup",6480]]);
assert.deepEqual(core.readBackup(changed.backup()),fixture);
assert.deepEqual(["modern-cash","modern-card","modern-recovery"].map(id=>core.customerReceiptCode(byId(id))),["ESP-15000","CB-15001","CB-15002"]);
assert.equal(fixture.lastCustomerReceiptNumber,15002);
assert.ok(core.archivedMatches(byId("modern-card"),{query:"CB-15001"}));
const duplicate=structuredClone(fixture);
duplicate.courses.find(x=>x.id==="modern-cash").customerReceiptNumber=15001;
assert.throws(()=>core.validateState(duplicate),/doublon/);
const restored=create({load:()=>core.readBackup(changed.backup()),save:()=>{}},{transportTaxiReceipt:true});
restored.removeCourse("modern-recovery");restored.restoreCourse("modern-recovery");
assert.equal(core.customerReceiptCode(restored.snapshot().courses.find(x=>x.id==="modern-recovery")),"CB-15002");
restored.clearRideHistory();restored.restore(original.backup());
assert.equal(restored.snapshot().lastCustomerReceiptNumber,15002);
pending(restored,"next-cash");
assert.equal(core.customerReceiptCode(restored.cash("next-cash",6480)),"ESP-15003");
const failing=create({load:()=>before,save:()=>{throw Error("disk");}},{transportTaxiReceipt:true});
assert.throws(()=>failing.cash("modern-cash",6480),/disk/);
assert.equal(failing.snapshot().lastCustomerReceiptNumber,undefined);
assert.equal(failing.snapshot().courses.find(x=>x.id==="modern-cash").payment,null);
const pixel="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVJkAAAAASUVORK5CYII=";
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true,timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const url=new URL(route.request().url()),file=url.pathname.slice(1)||"interface.html";
   if(url.origin!=="http://receipt.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(({fixture,pixel})=>{
   localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:fixture}));
   window.receiptCalls=[];
   const fire=(type,detail)=>window.dispatchEvent(new CustomEvent(type,{detail}));
   window.TaxiReceipt={
    previewPdf:(token,raw,card)=>{receiptCalls.push({kind:"preview",raw,card});fire("taxi-receipt-preview",{token,png:pixel});},
    confirmPng:(token,raw,card)=>{receiptCalls.push({kind:"confirmed",raw,card});fire("taxi-receipt-confirmation",{token,saved:true});},
    showQr:(token,raw,card)=>receiptCalls.push({kind:"qr",raw,card}),
    emailPdf:(token,raw,card,email)=>receiptCalls.push({kind:"email",raw,card,email}),
    sharePdf:(token,raw,card)=>receiptCalls.push({kind:"file",raw,card}),
    sharePng:(token,raw,card)=>receiptCalls.push({kind:"share",raw,card})
   };
  },{fixture,pixel});
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.goto("http://receipt.test/");await p.locator("#menu-toggle").click();await p.locator("#main-menu summary").filter({hasText:"Historique"}).click();await p.locator('#main-menu [data-go="archives"]').click();
  for(const [id,card,layout] of [["legacy-cash",false,undefined],["previous-model-cash",false,"transport-taxi-v1"],["previous-v2-cash",false,"transport-taxi-v2"],["modern-cash",false,"transport-taxi-v3"],["modern-card",true,"transport-taxi-v3"]]){
   await p.evaluate(()=>{window.receiptCalls.length=0;});
   await p.locator('[data-receipt-course="'+id+'"]').click();await p.locator("#receipt-pdf-preview").waitFor();
   const preview=(await p.evaluate(()=>window.receiptCalls))[0],payload=JSON.parse(preview.raw);
   assert.equal(preview.card,card);
   assert.equal(payload.layout,layout);
   assert.equal(payload.amountCents,6480);
   if(layout){
    assert.deepEqual([payload.from,payload.to],[base.from,base.to]);
    const summary=await p.locator("#receipt-summary").textContent();
    assert.match(summary,/TRANSPORT TAXI[\s\S]*PICK-UP[\s\S]*DESTINATION[\s\S]*TOTAL PAID/);
    const modern=layout!=="transport-taxi-v1";
    if(layout==="transport-taxi-v3"){
     assert.equal(payload.customerReceiptCode,card?"CB-15001":"ESP-15000");
     assert.ok(summary.includes(payload.customerReceiptCode));
     assert.ok(!summary.includes(payload.reference),"technical reference is not customer-facing");
     assert.doesNotMatch(summary,/supplementary payment|taxi-meter|vat invoice/i);
    }else{
     assert.equal(payload.customerReceiptCode,undefined);
     assert.match(summary,/Not a taxi-meter ticket or VAT invoice/);
    }
    assert.match(summary,new RegExp("PAYMENT METHOD · "+(modern?(card?"Card":"Cash"):(card?"CARD":"CASH")+" · PAID")));
    assert.equal(summary.includes("BRUSSELS · BELGIUM"),!modern);
    assert.doesNotMatch(summary,/Taximo|PROTECTED-LEGACY|\b[0-9]{2}:[0-9]{2}\b/i);
    assert.match(await p.locator("#receipt-privacy").textContent(),/ne remplace ni le ticket réglementaire/);
    if(card)assert.equal(await p.locator("#receipt-date").getAttribute("aria-label"),"FRIDAY, 11 December 2026");
    else assert.deepEqual([payload.driverNumber,payload.strokes,payload.signaturePng],["",[],""]);
    if(!card)await p.locator("#receipt-confirm-preview").click();
    await p.locator("#receipt-share-pdf").click();await p.locator("#receipt-print-pdf").click();await p.locator('[data-receipt-channel="qr"]').click();
    await p.locator("#receipt-email").fill("demo@example.test");await p.locator('[data-receipt-channel="email"]').click();
    const calls=await p.evaluate(()=>window.receiptCalls);
    assert.deepEqual(calls.map(x=>x.kind),["preview","confirmed","share","file","qr","email"]);
    assert.ok(calls.every(x=>x.raw===preview.raw),"all delivery channels pass the same payload");
   }
   await p.locator("#receipt-back").click();
  }
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.ledger),fixture.ledger);
  assert.deepEqual(errors,[]);await ctx.close();
  console.log(`Reçu commun : espèces / carte, ancien modèle protégé, date Bruxelles, QR et PDF, comptes inchangés à ${width} px.`);
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

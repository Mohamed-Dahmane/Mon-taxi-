"use strict";
const assert=require("node:assert/strict"),core=require("../refonte/clean-core"),create=require("../refonte/course-controller");
const clone=x=>JSON.parse(JSON.stringify(x));
let saved=null,fail=false;
const store={load:()=>saved&&clone(saved),save:s=>{if(fail)throw Error("Disque indisponible");saved=clone(s)}};
let c=create(store);
function ready(id){c.startFree({id,driverIsMe:true,from:"Départ",to:"Arrivée"});c.finish(id);}
ready("cash");c.cash("cash",6480);const before=c.snapshot(),day=core.paymentDay(before.ledger[0].paidAt);
function unchanged(fn){const previous=c.snapshot(),disk=clone(saved);assert.throws(fn);assert.deepEqual(c.snapshot(),previous);assert.deepEqual(saved,disk);}
for(const value of [0,-1,1.5,9999901])unchanged(()=>c.correctCash("cash",value,6480));
fail=true;unchanged(()=>c.correctCash("cash",7000,6480));fail=false;
c.correctCash("cash",7000,6480);
let course=c.snapshot().courses[0];
assert.deepEqual(course.payment,before.courses[0].payment);assert.deepEqual(c.snapshot().ledger,before.ledger);
assert.deepEqual(core.cashActual(course),{amountCents:7000,tipCents:520});
assert.equal(c.daily(day).cash,7000);assert.equal(c.daily(day).tips,520);assert.equal(c.daily(day).courseFareGross,6480);
assert.equal(c.period(day,day).paidCourses,1);assert.equal(c.period(day,day).averageCourse,7000);
assert.equal(c.monthly(day.slice(0,7)).cash,7000);
unchanged(()=>c.correctCash("cash",7100,6480));c.correctCash("cash",7000,7000);assert.equal(c.snapshot().courses[0].cashCorrections.length,1);
c.correctCash("cash",6000,7000);assert.equal(c.daily(day).cash,6000);assert.equal(c.daily(day).tips,0);
c.correctCash("cash",7000,6000);assert.equal(c.snapshot().courses[0].cashCorrections.length,3);
c=create(store);assert.equal(c.daily(day).cash,7000);
let b=JSON.parse(c.backup());b.state.courses[0].cashCorrections[1].previousCents=99;unchanged(()=>c.restore(JSON.stringify(b)));
const copy=create();copy.restore(c.backup());assert.deepEqual(copy.snapshot(),c.snapshot());
c.removeCourse("cash");assert.equal(c.daily(day).cash,0);c.restoreCourse("cash");assert.equal(c.daily(day).cash,7000);
unchanged(()=>c.refund("cash",day,7001));c.refund("cash",day,7000);assert.equal(c.daily(day).cash,0);unchanged(()=>c.correctCash("cash",7200,7000));
ready("card");c.beginSumUp("card",1000,"attempt-card");c.receiveSumUp("card",{attemptId:"attempt-card",status:"success",transactionCode:"tx-card",amountCents:1000,currency:"EUR"});unchanged(()=>c.correctCash("card",2000,1000));
assert.equal(c.daily(day).cardGross,1000);assert.equal(c.daily(day).fee,17);
console.log("Correction espèces : 64,80 → 70,00, pourboire 5,20, réduction, répétition, historique, reçu initial immuable, refus carte, sauvegarde, corbeille et remboursement corrigé validés.");
if(process.argv.includes("--browser"))(async()=>{
 const fs=require("node:fs"),{chromium}=require("playwright");
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of [360,412,840]){
  const ctx=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true});
  await ctx.route("**/*",r=>{const u=new URL(r.request().url()),f=u.pathname.slice(1)||"interface.html";if(u.origin!=="http://taxi.test")return r.abort();if(f==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(f)});if(!["interface.html","clean-core.js","course-controller.js","course-ui.js","sumup-course-payment.js"].includes(f))return r.abort();return r.fulfill({contentType:f.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+f)});});
  const prep=create();prep.startFree({id:"cash-demo",from:"Cash correction",to:"Test",driverIsMe:true});prep.finish("cash-demo");prep.cash("cash-demo",6480);
  await ctx.addInitScript(state=>{const key="mon-taxi-android-refonte:v1";if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state}));window.receiptPreviews=[];window.confirmedReceipts=0;window.TaxiReceipt={previewPdf:(token,raw)=>receiptPreviews.push(JSON.parse(raw)),confirmPng:()=>confirmedReceipts++};},prep.snapshot());
  const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());await page.goto("http://taxi.test/");
  const go=async()=>{await page.locator("#menu-toggle").click();if(!(await page.locator('#main-menu [data-go=archives]').isVisible()))await page.locator('#main-menu summary').filter({hasText:"Historique"}).click();await page.locator('#main-menu [data-go=archives]').click();};
  await go();const card=page.locator("#archive-list article").filter({hasText:"Cash correction"});
  const amountButton=card.getByRole("button",{name:"Corriger le montant encaissé en espèces"});
  await amountButton.click();await card.getByRole("textbox",{name:"Montant réellement encaissé (€)"}).fill("70,00");await card.getByRole("button",{name:"Annuler la correction"}).click();assert.match(await amountButton.innerText(),/64,80/);
  await amountButton.click();const field=card.getByRole("textbox",{name:"Montant réellement encaissé (€)"});await field.click();await page.locator('[data-money-key="clear"]').click();await page.locator('[data-money-key="7"]').click();await page.locator('[data-money-key="0"]').click();await page.locator('[data-money-key="done"]').click();await card.getByRole("button",{name:"Enregistrer la correction espèces"}).click();
  assert.match(await amountButton.innerText(),/70,00/);
  await card.getByText("Corrections espèces · 1",{exact:true}).click();assert.match(await card.innerText(),/5,20/);
  assert.deepEqual(await page.evaluate(()=>receiptPreviews),[]);assert.equal(await page.evaluate(()=>confirmedReceipts),0);
  await page.reload();await go();assert.match(await amountButton.innerText(),/70,00/);
  await card.getByRole("button",{name:"Justificatif de paiement initial",exact:true}).click();let payload=await page.evaluate(()=>receiptPreviews.at(-1));assert.equal(payload.amountCents,6480);assert.equal(payload.reference,"cash:cash-demo");assert.equal(payload.correctionRevision,undefined);
  await page.locator("#receipt-back").click();await card.getByRole("button",{name:"Justificatif rectificatif",exact:true}).click();payload=await page.evaluate(()=>receiptPreviews.at(-1));assert.equal(payload.amountCents,7000);assert.equal(payload.originalAmountCents,6480);assert.equal(payload.reference,"cash:cash-demo:rectif:1");assert.equal(payload.tipIncluded,true);assert.equal(await page.evaluate(()=>confirmedReceipts),0);
  await page.locator("#receipt-back").click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
  console.log("Correction espèces navigateur, clavier, sauvegarde, original/rectificatif distincts et aucune publication automatique : "+width+" px");await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

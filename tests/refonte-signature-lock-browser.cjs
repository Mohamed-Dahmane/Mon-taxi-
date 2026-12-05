"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),{chromium}=require("playwright"),create=require("../refonte/course-controller");
const key="mon-taxi-android-refonte:v1",c=create(),original={driverNumber:"FICTIF",enabled:true,strokes:[[[10,20],[30,40]]]};
c.setReceiptProfile(original);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of [320,360,720]){
  const ctx=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true});
  await ctx.route("**/*",r=>{const u=new URL(r.request().url()),f=u.pathname.slice(1)||"interface.html";if(u.origin!=="http://taxi.test"||!["interface.html","clean-core.js","course-controller.js","course-ui.js","sumup-course-payment.js"].includes(f))return r.abort();return r.fulfill({contentType:f.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+f)});});
  await ctx.addInitScript(state=>{localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state}));},c.snapshot());
  const p=await ctx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto("http://taxi.test/");
  const profile=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).state.receiptProfile,key);
  await p.locator("#menu-toggle").click();await p.locator('#main-menu [data-go=accounts]').filter({hasText:"Comptabilité"}).click();
  assert.equal(await p.locator("#signature-enabled").isDisabled(),true);
  assert.equal(await p.locator("#receipt-driver").isDisabled(),true);
  assert.equal(await p.locator("#signature-clear").isVisible(),false);
  assert.equal(await p.locator("#signature-pad").evaluate(e=>getComputedStyle(e).pointerEvents),"none");
  const imported={driverNumber:"AUTRE",enabled:true,strokes:[[[100,200],[300,400]]]};
  const importProfile=()=>p.evaluate(profile=>window.dispatchEvent(new CustomEvent("taxi-receipt-profile",{detail:{content:JSON.stringify({format:"taximo-receipt-profile-v1",profile})}})),imported);
  await importProfile();assert.deepEqual(await profile(),original);
  await p.locator("#signature-edit").click();
  p.once("dialog",d=>d.dismiss());await p.locator("#signature-clear").click();assert.equal(await p.locator("#signature-enabled").isChecked(),true);
  p.once("dialog",d=>d.accept());await p.locator("#signature-clear").click();assert.equal(await p.locator("#signature-enabled").isChecked(),false);
  assert.deepEqual(await profile(),original);
  await p.locator("#signature-cancel").click();assert.equal(await p.locator("#signature-enabled").isChecked(),true);assert.deepEqual(await profile(),original);
  await p.locator("#signature-edit").click();await importProfile();assert.equal(await p.locator("#receipt-driver").inputValue(),"AUTRE");assert.deepEqual(await profile(),original);
  p.once("dialog",d=>d.dismiss());await p.locator("#receipt-profile-save").click();assert.deepEqual(await profile(),original);
  p.once("dialog",d=>d.accept());await p.locator("#receipt-profile-save").click();assert.deepEqual(await profile(),imported);
  assert.equal(await p.locator("#signature-enabled").isDisabled(),true);
  await p.locator("#signature-edit").click();await p.locator("#receipt-driver").fill("NON CONFIRME");
  await p.locator('[data-page="home"]').click();await p.locator("#menu-toggle").click();await p.locator('#main-menu [data-go=accounts]').filter({hasText:"Comptabilité"}).click();
  assert.equal(await p.locator("#receipt-driver").inputValue(),"AUTRE");assert.equal(await p.locator("#receipt-driver").isDisabled(),true);
  assert.deepEqual(errors,[]);console.log("Signature protégée : PASS "+width+" px");await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

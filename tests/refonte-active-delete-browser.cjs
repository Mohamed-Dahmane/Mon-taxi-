"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),assert=require("node:assert/strict");
const create=require("../refonte/course-controller");
const c=create();
for(const id of ["active","loaded","pending","other","due","association"]){
 c.plan({id,kind:"direct",client:id,from:"Départ "+id,to:"Destination "+id,driverIsMe:true,commissionCents:0});
 if(id!=="other")c.load(id);
 if(["active","pending","due","association"].includes(id))c.start(id);
 if(["pending","due","association"].includes(id))c.finish(id);
 if(id==="pending")c.beginSumUp(id,3000,"attempt-test");
}
const fixture=c.snapshot();
assert.throws(()=>c.removeCourse("pending"),/confirmation du paiement/);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const context=await browser.newContext({viewport:{width,height:780},hasTouch:true,isMobile:true});
  await context.route("**/*",r=>{const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";if(u.origin!=="http://taxi.test")return r.abort();if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});});
  await context.addInitScript(state=>{const key="mon-taxi-android-refonte:v1";if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state}));window.active="active";window.TaxiSumUp={findReceipt:(courseId,cents)=>{window.lookup={courseId,cents};window.dispatchEvent(new CustomEvent("taxi-sumup-receipt-found",{detail:{courseId,amountCents:cents,reference:"T20",paidAt:"2026-12-03T09:00:00Z"}}));}};window.TaxiContacts={syncWazeCourses:raw=>{if(active&&!JSON.parse(raw).includes(active))active=null;}};},fixture);
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://taxi.test/");await page.locator('[data-page=planning]').click();
  const card=id=>page.locator("#course-list article").filter({has:page.locator(".course-card-person",{hasText:new RegExp("^"+id+"$")})});
  const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const active=card("active"),remove=active.getByRole("button",{name:"Supprimer cette course",exact:true});
  await active.locator("summary").click();assert.equal(await active.locator("details > button").first().innerText(),"Supprimer cette course");
  await remove.click();const yes=active.getByRole("button",{name:"Confirmer la suppression",exact:true}),no=active.getByRole("button",{name:"Garder la course",exact:true});
  assert.ok(await yes.isVisible());assert.ok(await no.isVisible());assert.ok(await yes.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height>=48;}));
  await no.click();assert.deepEqual(await state(),fixture);assert.ok(await remove.isVisible());
  await remove.click();await active.locator("summary").click();await active.locator("summary").click();assert.ok(await remove.isVisible());assert.equal(await yes.isVisible(),false);
  await remove.click();await yes.click();assert.equal(await active.count(),0);assert.equal(await page.evaluate(()=>window.active),null);
  assert.equal((await state()).trash[0].course.id,"active");assert.deepEqual((await state()).courses,fixture.courses.filter(x=>x.id!=="active"));assert.deepEqual((await state()).ledger,fixture.ledger);
  await page.reload();await page.locator('[data-page=planning]').click();assert.equal(await card("active").count(),0);
  await card("loaded").locator("summary").click();await card("loaded").getByRole("button",{name:"Supprimer cette course",exact:true}).click();await card("loaded").getByRole("button",{name:"Confirmer la suppression",exact:true}).click();assert.equal(await card("loaded").count(),0);
  // Une tentative SumUp incertaine reste protégée.
  await card("pending").locator("summary").click();await card("pending").getByRole("button",{name:"Vérifier le paiement avant suppression",exact:true}).click();assert.ok(await page.locator("#sumup").isVisible());await page.locator("#sumup-back").click();assert.ok(await card("pending").isVisible());assert.equal((await state()).courses.find(x=>x.id==="pending").status,"payment_pending");
  await card("pending").locator("summary").click();
  const external=card("pending");await external.getByRole("button",{name:"Supprimer la course encaissée hors application",exact:true}).click();
  const confirmExternal=external.getByRole("button",{name:"Supprimer cette course sans remboursement",exact:true});
  await confirmExternal.click();assert.equal((await state()).courses.find(x=>x.id==="pending").status,"payment_pending");
  await external.getByRole("textbox",{name:"Référence du paiement externe SumUp"}).fill("TTEST12345");
  await external.getByRole("button",{name:"Conserver la course",exact:true}).click();assert.equal((await state()).courses.find(x=>x.id==="pending").status,"payment_pending");
  await page.locator("#menu-toggle").click();await page.locator('#main-menu [data-go=trash]').click();await page.locator("#trash-list article").filter({hasText:"Départ active"}).getByRole("button",{name:"Restaurer",exact:true}).click();assert.equal((await state()).courses.find(x=>x.id==="active").status,"in_progress");assert.deepEqual((await state()).ledger,fixture.ledger);
  await page.locator('[data-page=planning]').click();
  for(const id of ["due","other"]){await card(id).locator("summary").click();await card(id).getByRole("button",{name:"Supprimer cette course",exact:true}).click();await card(id).getByRole("button",{name:"Confirmer la suppression",exact:true}).click();assert.equal(await card(id).count(),0);}
  await card("association").getByRole("button",{name:"Ouvrir le paiement",exact:true}).click();
  await page.locator("#amount").click();await page.locator('[data-money-key="clear"]').click();await page.locator('[data-money-key="2"]').click();await page.locator('[data-money-key="0"]').click();await page.locator('[data-money-key="done"]').click();
  assert.equal(await page.locator("#associate-sumup").isVisible(),false);
  await page.locator("#payment-open-settings").click();
  assert.ok(await page.locator("#payment-settings").isVisible());
  page.once("dialog",d=>d.accept());await page.locator("#associate-sumup").click();
  assert.deepEqual(await page.evaluate(()=>window.lookup),{courseId:"association",cents:2000});
  assert.equal((await state()).courses.find(x=>x.id==="association").status,"archived");assert.equal((await state()).courses.find(x=>x.id==="pending").status,"payment_pending");
  await page.locator('[data-page=planning]').click();
  await card("pending").locator("summary").click();
  await card("pending").getByRole("button",{name:"Supprimer la course encaissée hors application",exact:true}).click();
  await card("pending").getByRole("textbox",{name:"Référence du paiement externe SumUp"}).fill("TTEST12345");
  await card("pending").getByRole("checkbox").check();
  const before=await state();
  await card("pending").getByRole("button",{name:"Supprimer cette course sans remboursement",exact:true}).click();
  assert.equal(await card("pending").count(),0);
  const after=await state();assert.deepEqual(after.ledger,before.ledger);
  assert.equal(after.trash.find(x=>x.course.id==="pending").externalPaymentEvidence.reference,"TTEST12345");
  await page.reload();await page.locator('[data-page=planning]').click();assert.equal(await card("pending").count(),0);
  assert.deepEqual(await state(),after);
  assert.deepEqual(errors,[]);await context.close();console.log("Suppression course en cours, annulation, persistance, corbeille et protection SumUp : "+width+" px OK");
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

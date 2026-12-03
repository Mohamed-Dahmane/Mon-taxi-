"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),assert=require("node:assert/strict");
const create=require("../refonte/course-controller");
const c=create();
for(const id of ["active","loaded","pending","other"]){
 c.plan({id,kind:"direct",client:id,from:"Départ "+id,to:"Destination "+id,driverIsMe:true,commissionCents:0});
 if(id!=="other")c.load(id);
 if(["active","pending"].includes(id))c.start(id);
 if(id==="pending"){c.finish(id);c.beginSumUp(id,3000,"attempt-test");}
}
const fixture=c.snapshot();
assert.throws(()=>c.removeCourse("pending"),/confirmation du paiement/);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const context=await browser.newContext({viewport:{width,height:780},hasTouch:true,isMobile:true});
  await context.route("**/*",r=>{const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";if(u.origin!=="http://taxi.test")return r.abort();if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});});
  await context.addInitScript(state=>{const key="mon-taxi-android-refonte:v1";if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state}));window.active="active";window.TaxiContacts={syncWazeCourses:raw=>{if(active&&!JSON.parse(raw).includes(active))active=null;}};},fixture);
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
  await page.locator("#menu-toggle").click();await page.locator('#main-menu [data-go=trash]').click();await page.locator("#trash-list article").filter({hasText:"Départ active"}).getByRole("button",{name:"Restaurer",exact:true}).click();assert.equal((await state()).courses.find(x=>x.id==="active").status,"in_progress");assert.deepEqual((await state()).ledger,fixture.ledger);
  assert.deepEqual(errors,[]);await context.close();console.log("Suppression course en cours, annulation, persistance, corbeille et protection SumUp : "+width+" px OK");
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

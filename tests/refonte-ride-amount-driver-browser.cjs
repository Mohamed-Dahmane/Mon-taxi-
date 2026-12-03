"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller");
const c=create();
c.saveDirectory("drivers",{id:"car",name:"Chauffeur voiture",category:"car",phone:"+32470000001"});
c.saveDirectory("drivers",{id:"van",name:"Chauffeur van",category:"van",phone:"+32470000002"});
for(const [id,vehicle] of [["active","car"],["planned-car","car"],["planned-van","van"]]){
 c.plan({id,kind:"direct",client:id,from:"Départ "+id,to:"Destination "+id,vehicle,driverIsMe:true,commissionCents:0});
}
c.load("active");c.start("active");
const fixture=c.snapshot();
assert.throws(()=>c.assignDriver("planned-van","car"),/Van/);
assert.throws(()=>c.assignDriver("active","van"),/déjà commencé/);
assert.throws(()=>c.saveRideAmount("planned-car",3000),/Course non disponible/);
c.saveRideAmount("active",3000);assert.equal(c.snapshot().courses.find(x=>x.id==="active").paymentDraftCents,3000);
assert.equal(c.snapshot().courses.find(x=>x.id==="active").status,"in_progress");assert.deepEqual(c.snapshot().ledger,[]);
c.saveRideAmount("active",0);assert.deepEqual(c.snapshot(),fixture);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({viewport:{width,height:780},hasTouch:true,isMobile:true});
  await ctx.route("**/*",r=>{const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";if(u.origin!=="http://taxi.test")return r.abort();if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});});
  await ctx.addInitScript(state=>{const key="mon-taxi-android-refonte:v1";if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state}));window.wazeActive="active";window.calls=[];window.TaxiContacts={syncWazeCourses:r=>{if(!JSON.parse(r).includes(window.wazeActive))window.wazeActive=null;},navigateWaze:(...args)=>window.calls.push(args),ackWazeReturn:()=>{}};window.TaxiSumUp={checkout:()=>window.calls.push("payment"),checkoutWithLocalReceipt:()=>window.calls.push("payment")};},fixture);
  const p=await ctx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto("http://taxi.test/");
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const course=async id=>(await state()).courses.find(x=>x.id===id);
  const planning=()=>p.locator('[data-page=planning]').click();
  const card=id=>p.locator("#course-list article").filter({has:p.locator(".course-card-person",{hasText:new RegExp("^"+id+"$")})});
  await planning();await card("active").locator(".course-card-route").click();
  await p.locator("#ride-amount-open").click();assert.ok(await p.locator("#ride-amount").isVisible());assert.equal(await p.locator("#pay-cash").isVisible(),false);assert.equal(await p.locator("#pay-sumup").isVisible(),false);assert.equal(await p.locator("#finish-unpaid").isVisible(),false);
  await p.locator("#ride-amount-value").click();for(const k of ["3","0","done"])await p.locator('[data-money-key="'+k+'"]').click();
  assert.equal(await p.locator("#ride-amount-value").inputValue(),"30,00");
  assert.equal((await course("active")).paymentDraftCents,3000);assert.equal((await course("active")).status,"in_progress");
  await p.locator("#ride-amount-return").click();assert.ok(await p.locator("#ride").isVisible());
  await p.locator("#ride-amount-open").click();assert.equal(await p.locator("#ride-amount-value").inputValue(),"30,00");
  await p.locator("#ride-amount-value").click();for(const k of ["4","2","decimal","5","0","done"])await p.locator('[data-money-key="'+k+'"]').click();
  assert.equal(await p.locator("#ride-amount-value").inputValue(),"42,50");await p.locator("#ride-amount-return").click();
  assert.equal(await p.evaluate(()=>window.wazeActive),"active");assert.deepEqual(await p.evaluate(()=>window.calls),[]);assert.deepEqual((await state()).ledger,[]);
  await p.reload();await planning();await card("active").locator(".course-card-route").click();await p.locator("#ride-amount-open").click();assert.equal(await p.locator("#ride-amount-value").inputValue(),"42,50");
  await p.evaluate(()=>window.taxiSystemNavigateBack());assert.ok(await p.locator("#ride").isVisible());
  await p.locator("#ride-next").click();assert.ok(await p.locator("#payment").isVisible());assert.equal(await p.locator("#amount").inputValue(),"42,50");assert.equal((await course("active")).status,"awaiting_payment");assert.deepEqual((await state()).ledger,[]);
  await planning();const van=card("planned-van"),car=card("planned-car");
  await van.locator("summary").click();await van.getByRole("button",{name:"Attribuer chauffeur",exact:true}).click();
  assert.equal(await van.getByLabel("Critère véhicule").inputValue(),"van");
  assert.equal(await van.getByRole("button",{name:"Chauffeur voiture · Voiture",exact:true}).count(),0);
  await van.getByRole("button",{name:"Chauffeur van · Van",exact:true}).click();
  assert.equal((await course("planned-van")).driverId,"van");
  await car.locator("summary").click();await car.getByRole("button",{name:"Attribuer chauffeur",exact:true}).click();
  assert.equal(await car.getByLabel("Critère véhicule").inputValue(),"car");assert.ok(await car.getByRole("button",{name:"Chauffeur voiture · Voiture",exact:true}).isVisible());assert.ok(await car.getByRole("button",{name:"Chauffeur van · Van",exact:true}).isVisible());
  await car.getByLabel("Critère véhicule").selectOption("van");assert.equal(await car.getByRole("button",{name:"Chauffeur voiture · Voiture",exact:true}).count(),0);
  await car.getByLabel("Critère véhicule").selectOption("car");await car.getByRole("button",{name:"Chauffeur voiture · Voiture",exact:true}).click();
  assert.equal((await course("planned-car")).driverId,"car");
  await car.locator("summary").click();await car.getByRole("button",{name:"Attribuer chauffeur",exact:true}).click();await car.getByRole("button",{name:"Moi",exact:true}).click();assert.equal((await course("planned-car")).driverIsMe,true);
  assert.equal((await course("planned-car")).status,"planned");assert.equal((await course("planned-van")).status,"planned");
  assert.deepEqual((await state()).ledger,[]);assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await ctx.close();
  console.log("Saisie anticipée, reprise Waze, attribution Van/Voiture et absence d’encaissement : "+width+" px OK");
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

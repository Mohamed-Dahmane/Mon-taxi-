"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),app=create(),core=require("../refonte/clean-core");
const bru=to=>core.rideFareProposal(core.empty(),{to,kind:"direct",driverIsMe:true}).cents;
for(const name of ["Airport BRU","Aéroport de Bruxelles-National","Brussels Airport (BRU), Leopoldlaan 1, Zaventem","Luchthaven Brussel Nationaal","https://waze.com/ul/hu151tct9s"])assert.equal(bru(name),6480,name);
for(const name of ["Airport Charleroi","CRL","Zaventem","Gare de Zaventem","Sheraton Brussels Airport Hotel","Brussels Airport Hotel","Rue de l’Aéroport 12"])assert.equal(bru(name),0,name);
const pin=core.savedPlaceRef({point:{latitude:50.8971906,longitude:4.4791818}},false);
assert.equal(core.rideFareProposal(core.empty(),{to:"Dépose terminal",placeRefs:{to:pin},vehicleType:"van"}).cents,7640);
assert.equal(core.rideFareProposal(core.empty(),{from:"Airport BRU",to:"Hôtel",placeRefs:{from:pin},stops:["Airport BRU"]}).cents,0);
for(const [id,vehicle,to,fixedPriceCents] of [
 ["c-voiture","car","Airport BRU",0],
 ["c-van","van","Luchthaven Brussel Nationaal",0],
 ["c-fixe","van","Airport BRU",8300],
 ["c-else","car","Zaventem centre",0]
]){
 app.plan({id,kind:id==="c-van"?"reservation":"direct",vehicle,to,from:id==="c-else"?"Airport BRU":"Bruxelles",client:id,fixedPriceCents});
}
const changed=create({load:()=>app.snapshot(),save:()=>{}});
changed.load("c-van");changed.start("c-van");changed.changeDestination("c-van","Gare du Midi");
assert.equal(core.rideFareProposal(changed.snapshot(),changed.snapshot().courses.find(c=>c.id==="c-van")).cents,0);
const preferred=create({load:()=>app.snapshot(),save:()=>{}});
preferred.saveRideAmount("c-van",7200);preferred.load("c-van");preferred.start("c-van");preferred.changeDestination("c-van","Gare du Midi");
assert.equal(core.rideFareProposal(preferred.snapshot(),preferred.snapshot().courses.find(c=>c.id==="c-van")).cents,7200);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({isMobile:true,viewport:{width,height:780},hasTouch:true,timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s}));
   window.charges=[];
   window.TaxiContacts={syncWazeCourses(){},armWazeArrival(){},activateCourseBubble(){},navigateWaze(){},navigateWazeBru(){}};
   window.TaxiSumUp={checkout(){charges.push("carte");},checkoutWithLocalReceipt(){charges.push("carte");}};
  },app.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  const snapshot=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const c=async id=>(await snapshot()).courses.find(x=>x.id===id);
  const tab=label=>p.locator('[data-course-shortcut='+label+']'),editor=p.locator("#ride-amount-value"),hint=p.locator("#ride-amount-source");
  const open=async id=>{
   await p.locator('[data-page=planning]').click();
   const card=p.locator("#course-list article").filter({hasText:id}).first();
   await card.locator(".course-card-route").click();
   if(await p.locator("#planning").isVisible())await card.getByRole("button",{name:"Ouvrir la course",exact:true}).click();
   await tab("payment").click();
  };
  await p.goto("http://taxi.test/");
  await open("c-voiture");assert.equal(await editor.inputValue(),"64,80");assert.match(await hint.innerText(),/Airport BRU/);
  assert.equal((await c("c-voiture")).paymentDraftCents,undefined);
  await open("c-fixe");assert.equal(await editor.inputValue(),"83,00");assert.equal(await hint.isVisible(),false);
  await open("c-else");assert.equal(await editor.inputValue(),"");
  await open("c-van");assert.equal(await editor.inputValue(),"76,40");assert.ok(await hint.isVisible());
  await editor.fill("");assert.equal((await c("c-van")).paymentDraftCleared,true);
  await tab("pickup").click();await tab("payment").click();assert.equal(await editor.inputValue(),"");
  await p.locator("#ride-amount-return").click();
  await p.locator("#ride-confirm-loaded").click();await p.locator("#ride-next").click();
  assert.equal((await c("c-van")).status,"loaded");
  await tab("payment").click();await editor.fill("72,50");assert.equal(await hint.isVisible(),false);
  await tab("start").click();await p.locator("#ride-next").click();assert.equal((await c("c-van")).status,"in_progress");
  await p.locator("#ride-next").click();
  assert.equal(await editor.inputValue(),"72,50");
  assert.ok(await p.locator("#ride-amount-finish").isVisible());
  assert.equal((await c("c-van")).status,"in_progress");
  await p.locator("#ride-amount-finish").click();
  assert.equal(await p.locator("#amount").inputValue(),"72,50");
  assert.equal((await c("c-van")).status,"awaiting_payment");
  await open("c-voiture");
  await tab("pickup").click();await p.locator("#ride-confirm-loaded").click();await p.locator("#ride-next").click();
  await p.locator("#ride-next").click();
  await p.setViewportSize({width,height:580});
  await p.locator("#ride-next").click();
  assert.equal(await editor.inputValue(),"64,80");
  assert.ok(await hint.isVisible());
  const finishBounds=await p.locator("#ride-amount-finish").boundingBox();
  assert.ok(finishBounds.y>=0&&finishBounds.y+finishBounds.height<=581,"Le montant proposé et l’action restent visibles avec le pavé.");
  const amountBounds=await editor.boundingBox();
  assert.ok(amountBounds.y>=0&&amountBounds.y+amountBounds.height<=581);
  assert.ok(await p.evaluate(()=>scrollY>0));
  assert.equal((await c("c-voiture")).paymentDraftCents,undefined);
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.deepEqual(await p.evaluate(()=>charges),[]);
  assert.deepEqual(errors,[]);
  console.log("Tarif BRU : voiture 64,80 €, van 76,40 €, montant libre prioritaire, aucune écriture de paiement ; "+width+" px");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),app=create(),core=require("../refonte/clean-core");
const precision={latitude:50.8458,longitude:4.3572};
const to=core.savedPlaceRef({point:precision},false);
for(const [id,kind,fixedPriceCents] of [["direct-fixe","direct",6480],["reservation-libre","reservation",0]]){
 app.plan({id,kind,fixedPriceCents,from:"Prise en charge Démo",to:"Dépose "+id,placeRefs:{to},client:id});
 app.load(id);app.start(id);
}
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
   const key="mon-taxi-android-refonte:v1";if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state:s}));
   window.wazeLegs=[];window.nav=[];window.callsToPay=[];window.arrivals=[];
   window.TaxiContacts={syncWazeCourses(){},armWazeArrival(id,leg){wazeLegs.push({courseId:id,arrivalLeg:leg});},navigateWazeCoordinates(id,lat,lon){nav.push([id,lat,lon]);},navigateWaze(){},activateCourseBubble(){},ackWazeReturn(){},logArrivalScreen(id){arrivals.push(id);}};
   window.TaxiSumUp={checkout(){callsToPay.push("card");},checkoutWithLocalReceipt(){callsToPay.push("card");}};
  },app.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  const snapshot=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const course=async id=>(await snapshot()).courses.find(x=>x.id===id);
  const open=async id=>{
   await p.locator('[data-page=planning]').click();
   await p.locator("#course-list article").filter({hasText:id}).first().locator(".course-card-route").click();
  };
  const editor=p.locator("#ride-amount-value"),finish=p.locator("#ride-amount-finish");
  const key=k=>p.locator('[data-money-key="'+k+'"]').click();
  const nativeArrival=()=>p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:wazeLegs.at(-1)})));
  await p.goto("http://taxi.test/");
  await open("direct-fixe");
  assert.equal(await finish.isVisible(),false);
  await p.locator("#waze-reopen").click();
  assert.deepEqual(await p.evaluate(()=>nav.at(-1)),["direct-fixe",precision.latitude,precision.longitude]);
  await nativeArrival();
  assert.equal(await p.locator("#ride-amount-heading").innerText(),"Arrivée à destination");
  assert.equal(await editor.inputValue(),"64,80");
  assert.ok(await finish.isVisible());
  assert.equal(await p.locator("#payment").isVisible(),false);
  assert.equal((await course("direct-fixe")).status,"in_progress");
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await editor.click();
  for(const k of ["7","1","decimal","5","0"])await key(k);
  await nativeArrival();  // A repeated event must not reset the draft or remove the keypad.
  assert.equal(await editor.inputValue(),"71,50");
  assert.ok(await p.locator(".money-pad").isVisible());
  assert.equal(await p.locator('[data-money-key="done"]').isVisible(),false);
  assert.equal((await course("direct-fixe")).paymentDraftCents,7150);
  assert.equal((await course("direct-fixe")).status,"in_progress");
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.deepEqual(await p.evaluate(()=>arrivals),["direct-fixe"]);
  await finish.click();
  assert.equal(await p.locator("#amount").inputValue(),"71,50");
  assert.equal((await course("direct-fixe")).status,"awaiting_payment");
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.deepEqual(await p.evaluate(()=>callsToPay),[]);
  await open("reservation-libre");
  await p.locator("#waze-reopen").click();
  await p.locator("#ride-amount-open").click();
  assert.equal(await editor.inputValue(),"");
  assert.equal(await finish.isVisible(),false);
  await editor.click();
  for(const k of ["2","7","decimal","4","0"])await key(k);
  await nativeArrival(); // Amount entry already open when the first arrival occurs.
  assert.equal(await editor.inputValue(),"27,40");
  assert.ok(await p.locator(".money-pad").isVisible());
  assert.ok(await finish.isVisible());
  assert.equal(await p.locator('[data-money-key="done"]').isVisible(),false);
  assert.equal((await course("reservation-libre")).status,"in_progress");
  await finish.click();
  assert.equal(await p.locator("#amount").inputValue(),"27,40");
  assert.equal((await course("reservation-libre")).status,"awaiting_payment");
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.deepEqual(await p.evaluate(()=>callsToPay),[]);
  assert.deepEqual(errors,[]);
  console.log("Arrivée : montant fixe repris et corrigé, montant libre, saisie préservée, confirmation et aucun encaissement automatique ; "+width+" px");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

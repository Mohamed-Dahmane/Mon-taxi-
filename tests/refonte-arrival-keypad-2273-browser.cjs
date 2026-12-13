"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),app=create();
app.plan({id:"price",kind:"reservation",fixedPriceCents:6000,from:"Départ fictif",to:"Dépose fictive",client:"Démo arrivée"});
app.load("price");app.start("price");
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({isMobile:true,viewport:{width,height:780},hasTouch:true,timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const url=new URL(route.request().url()),file=url.pathname.slice(1)||"interface.html";
   if(url.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s}));
   window.wazeLegs=[];window.payCalls=[];
   window.TaxiContacts={navigateWaze(){},armWazeArrival(courseId,arrivalLeg){wazeLegs.push({courseId,arrivalLeg});},ackWazeReturn(){},syncWazeCourses(){},activateCourseBubble(){}};
   window.TaxiSumUp={checkout(){payCalls.push("payment");},checkoutWithLocalReceipt(){payCalls.push("payment");}};
  },app.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  const snapshot=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const review=p.locator("#ride-amount"),amount=p.locator("#ride-amount-value"),finish=p.locator("#ride-amount-finish");
  const key=k=>review.locator('[data-money-key="'+k+'"]');
  const nativeArrival=()=>p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:wazeLegs.at(-1)})));
  await p.goto("http://taxi.test/");
  await p.locator('[data-page="planning"]').click();
  await p.locator("#course-list article").filter({hasText:"Démo arrivée"}).locator(".course-card-route").click();
  await p.locator("#ride-amount-open").click();
  await amount.click();
  assert.ok(await key("done").isVisible());
  assert.ok(await key("00").isVisible());
  assert.equal(await finish.isVisible(),false);
  await key("done").click();
  await p.locator('#course-shortcuts [data-course-shortcut="start"]').click();
  await p.locator("#waze-reopen").click();
  await p.setViewportSize({width,height:580});
  await nativeArrival();
  assert.ok(await review.isVisible());
  assert.equal(await amount.inputValue(),"60,00");
  assert.notEqual(await p.evaluate(()=>document.activeElement?.id),"ride-amount-value");
  assert.equal(await review.locator(".money-pad button:visible").count(),12);
  for(const name of ["00","clear","done"])assert.equal(await key(name).isVisible(),false);
  for(const id of ["#tip-toggle","#pay-sumup","#pay-cash"])assert.equal(await p.locator(id).isVisible(),false);
  assert.ok(await finish.isVisible());
  assert.equal(await p.locator("#course-shortcuts button:visible").count(),4);
  const geom=await p.evaluate(()=>{
   const input=document.querySelector("#ride-amount-value"),box=input.getBoundingClientRect();
   const finish=document.querySelector("#ride-amount-finish").getBoundingClientRect();
   const keys=[...document.querySelectorAll(".money-pad button")].filter(b=>b.getClientRects().length).map(b=>b.getBoundingClientRect());
   return {font:getComputedStyle(input).fontSize,height:box.height,amountAtTop:box.top>=0&&box.top<innerHeight/2,allFit:keys.every(k=>k.height>=48&&k.width>=48&&k.right<=innerWidth)&&finish.top>=Math.max(...keys.map(k=>k.bottom))&&finish.bottom<=innerHeight,horizontal:document.documentElement.scrollWidth<=innerWidth+1};
  });
  assert.ok(parseFloat(geom.font)>=38&&geom.height>=90&&geom.amountAtTop&&geom.allFit&&geom.horizontal,JSON.stringify(geom));
  for(const digit of ["7","1","decimal","5","back","4","0"])await key(digit).click();
  assert.equal(await amount.inputValue(),"71,40");
  await nativeArrival();
  assert.equal(await amount.inputValue(),"71,40");
  assert.ok(await key("back").isVisible());
  assert.equal((await snapshot()).courses[0].status,"in_progress");
  assert.equal((await snapshot()).courses[0].paymentDraftCents,7140);
  assert.deepEqual((await snapshot()).ledger,[]);
  await finish.click();
  assert.ok(await p.locator("#payment").isVisible());
  assert.equal(await p.locator("#amount").inputValue(),"71,40");
  assert.ok(await p.evaluate(()=>{
   const rect=id=>document.getElementById(id).getBoundingClientRect();
   const amount=rect("amount"),cash=rect("pay-cash"),card=rect("pay-sumup");
   return scrollY===0&&[amount,cash,card].every(r=>r.top>=0&&r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.height>=48)&&
     amount.bottom<=cash.top&&Math.abs(cash.top-card.top)<1&&cash.right<=card.left;
  }),"montant et deux moyens de paiement visibles sans défilement");

  assert.equal(await p.locator("#amount").evaluate(e=>getComputedStyle(e).fontSize),geom.font);
  assert.equal((await snapshot()).courses[0].status,"awaiting_payment");
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.deepEqual(await p.evaluate(()=>payCalls),[]);
  assert.deepEqual(errors,[]);
  console.log(`Arrivée : montant grandeur paiement, pavé 12 touches directement visible, retouche sans encaissement, pas de débordement ; ${width}px`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs");
const {chromium}=require("playwright"),create=require("../refonte/course-controller");
const initial=create(),day=new Date().toISOString().slice(0,10);
initial.addAppReceipt({id:"old",day,platform:"heetch",amountCents:500,from:"",to:""});
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of [320,360,412,720,920]){
  const ctx=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true});
  await ctx.route("**/*",r=>{
   const u=new URL(r.request().url()),f=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test"||!["interface.html","clean-core.js","course-controller.js","course-ui.js","sumup-course-payment.js"].includes(f))return r.abort();
   return r.fulfill({contentType:f.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+f)});
  });
  await ctx.addInitScript(state=>{
   if(!localStorage.getItem("mon-taxi-android-refonte:v1"))localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state}));
   window.appNav=[];window.gpsCalls=0;
   window.TaxiContacts={navigateAppWaze:address=>window.appNav.push(address)};
   window.TaxiLocation={requestPosition:()=>{window.gpsCalls++;window.dispatchEvent(new CustomEvent("taxi-location",{detail:{latitude:50.85,longitude:4.35,accuracy:15}}));},nearby:(token)=>window.dispatchEvent(new CustomEvent("taxi-nearby",{detail:{token,data:{provider:"google-places",street:"Rue GPS",elements:[]}}}))};
  },initial.snapshot());
  const p=await ctx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto("http://taxi.test/");
  const open=async()=>p.locator('#home [data-go="apps"]').click();
  await open();await p.waitForFunction(()=>document.getElementById("apps-from").value==="Rue GPS");
  assert.equal(await p.evaluate(()=>window.gpsCalls),1);
  assert.equal(await p.locator("#apps h2").innerText(),"Course Appli");
  assert.deepEqual(await p.locator("#apps-platform-buttons button").allTextContents(),["Uber","Bolt"]);
  for(const id of ["apps-from","apps-to","apps-amount","apps-waze"])assert.equal(await p.locator("#"+id).isVisible(),true);
  assert.equal(await p.locator("#apps-entry details").count(),0);
  const finish=p.locator('#apps-entry button[type="submit"]');
  assert.equal(await finish.innerText(),"Terminer");
  const geometry=await finish.evaluate(e=>({bottom:Math.round(e.getBoundingClientRect().bottom),height:innerHeight}));
  assert.ok(geometry.bottom<=geometry.height,"Terminer hors écran "+width+" "+JSON.stringify(geometry));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await p.locator("#apps-amount").fill("99");
  p.once("dialog",d=>d.accept());await p.locator("#apps-entry [data-clear-draft]").click();
  assert.equal(await p.locator("#apps-amount").inputValue(),"");
  assert.equal(await p.locator('[data-app-platform="uber"]').getAttribute("aria-pressed"),"true");
  const afterClear=await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  assert.equal(afterClear.appReceipts.length,1);
  await p.locator("#apps-location").click();
  await p.waitForFunction(()=>document.getElementById("apps-from").value==="Rue GPS");
  await p.locator("#apps-amount").fill("30");await finish.click();
  assert.equal(await p.locator("#home").isVisible(),true);
  await open();await p.locator('[data-app-platform="bolt"]').click();
  await p.locator("#apps-to").fill("Gare Centrale");await p.locator("#apps-waze").click();assert.deepEqual(await p.evaluate(()=>window.appNav),["Gare Centrale"]);
  await p.locator("#apps-amount").fill("12");await finish.click();
  assert.equal(await p.locator("#home").isVisible(),true);
  const data=await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  assert.deepEqual(data.appReceipts.map(({platform,amountCents})=>({platform,amountCents})),[{platform:"heetch",amountCents:500},{platform:"uber",amountCents:3000},{platform:"bolt",amountCents:1200}]);
  assert.equal(data.appReceipts[1].from,"Rue GPS");assert.equal(data.appReceipts[1].to,"");assert.equal(data.appReceipts[2].to,"Gare Centrale");
  assert.equal(data.entries[data.appReceipts[1].day].appli,data.appReceipts[1].day===day?4700:4200);
  assert.equal(data.courses.length,0);assert.equal(data.ledger.length,0);
  await p.reload();await open();assert.equal(await p.locator('[data-app-platform="bolt"]').getAttribute("aria-pressed"),"true");
  assert.deepEqual(errors,[]);console.log("Course Appli : PASS "+width+" px — GPS simulé, Waze, montant seul, conservation, plateforme mémorisée");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

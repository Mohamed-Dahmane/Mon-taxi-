"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const create=require("../refonte/course-controller");
const c=create();
c.saveDirectory("hotels",{id:"hotel",name:"The Standard"});
c.plan({id:"audit",kind:"reservation",client:"M. Dupont",room:"204",phone:"+32470000000",from:"The Standard",to:"Aéroport de Bruxelles",date:"2026-12-02",time:"21:30",direction:"dropoff",vehicle:"van",driverIsMe:true,hotelId:"hotel",hotelName:"The Standard",commissionCents:1500});
const widths=[320,360,412];
const failures=[];
function check(label,fn){try{fn()}catch(e){failures.push(label+": "+e.message)}}
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{
 for(const width of widths){
  const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true});
  await context.route("**/*",r=>{
   const u=new URL(r.request().url()),f=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test"||!["interface.html","clean-core.js","course-controller.js","course-ui.js","sumup-course-payment.js"].includes(f))return r.abort();
   return r.fulfill({contentType:f.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+f)});
  });
  await context.addInitScript(state=>{localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state}));window.TaxiCourseVoice={start:()=>{}};},c.snapshot());
  const p=await context.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto("http://taxi.test/");
  async function metric(screen,selectors=[]){
   let r=await p.evaluate(({screen,selectors})=>{
    const root=document.querySelector("#"+screen);
    const isVisible=e=>e&&!!e.getClientRects().length&&getComputedStyle(e).visibility!=="hidden";
    const rect=e=>{if(!isVisible(e))return null;const r=e.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),height:Math.round(r.height),width:Math.round(r.width),aboveFold:r.bottom<=innerHeight}};
    return {screen,width:innerWidth,height:innerHeight,root:rect(root),bodyHeight:document.documentElement.scrollHeight,horizontalOverflow:document.documentElement.scrollWidth>innerWidth,visibleButtons:[...root.querySelectorAll("button")].filter(isVisible).length,firstViewportButtons:[...root.querySelectorAll("button")].filter(e=>isVisible(e)&&rect(e).aboveFold).map(e=>e.innerText.trim()),smallButtons:[...root.querySelectorAll("button")].filter(e=>isVisible(e)&&rect(e).height<47.5).map(e=>e.innerText.trim()),sections:Object.fromEntries(selectors.map(s=>[s,rect(document.querySelector(s))])),theme:getComputedStyle(document.documentElement).colorScheme};
   },{screen,selectors}); console.log("AUDIT "+JSON.stringify(r));check(screen+" horizontal "+width,()=>assert.equal(r.horizontalOverflow,false));return r;
  }
  const home=()=>p.locator('[data-page="home"]').click();
  const homeMetrics=await metric("home",["header","main>.notice",".nav","#home>.overview","#taxi-confirmation-sounds","#home [data-go=reservation]","#home [data-go=free-ride]","#home [data-go=apps]"]);
  check("home "+width,()=>assert.equal(homeMetrics.horizontalOverflow,false));check("home actions "+width,()=>assert.deepEqual(homeMetrics.firstViewportButtons,["Réservation","Immédiate","Appli","Répertoire"]));
  check("cloche tactile "+width,()=>assert.ok(homeMetrics.sections["#taxi-confirmation-sounds"].height>=48));
  for(const [id,fields] of [
   ["reservation",["#reservation-from","#reservation-to","#reservation-room","#reservation-client","#reservation-date","#reservation-time","#reservation-vehicle","#reservation form button[type=submit]"]],
   ["free-ride",["#free-ride-form [name=from]","#free-ride-form [name=to]","#free-ride-form button[type=submit]"]],
   ["apps",["#apps-amount","#apps-entry button[type=submit]"]]
  ]){await home();await p.locator('#home [data-go="'+id+'"]').click();const metrics=await metric(id,fields);check(id+" horizontal "+width,()=>assert.equal(metrics.horizontalOverflow,false));if(id==="reservation"){
   assert.equal(await p.locator("#reservation form").evaluate(form=>form.lastElementChild.type),"submit");
   const save=p.locator("#reservation button[type=submit]");await save.scrollIntoViewIfNeeded();
   assert.ok(await save.isVisible());
  }else check(id+" action "+width,()=>assert.ok(Object.values(metrics.sections).at(-1)?.aboveFold,id+" : action principale visible à "+width+" px"));}
  await p.locator('[data-page=planning]').click();await metric("planning",["#course-list article","#course-list article h3","#course-list article .planning-waze","#course-list article summary"]);
  const card=p.locator("#course-list article").first();
  console.log("PLANNING_CARD "+(await card.innerText()).replaceAll("\n"," | "));
  assert.ok(await card.locator("summary .course-card-time").isVisible());
  assert.doesNotMatch(await card.innerText(),/Commission|15,00/);
  await card.locator(".course-card-route").click();
  if(await card.getAttribute("data-compact-reservation")!==null)await card.getByRole("button",{name:"Ouvrir la course",exact:true}).click();
  assert.equal(await p.locator("#ride").isVisible(),true);await p.locator('[data-page=planning]').click();
  await p.locator("#menu-toggle").click();await p.locator('#main-menu [data-go=directory][data-jump=hotels-sort]').click();await metric("directory",["#hotel-form","#hotels-list","#pick-driver","#pick-drivers","#add-contact"]);
  await p.locator("#menu-toggle").click();await p.locator('#main-menu [data-go=accounts]').filter({hasText:"Comptabilité"}).click();await metric("accounts",["#daily-entry","#fixed-entry","#receipt-profile","#backup-export"]);
  await p.locator("#menu-toggle").click();console.log("MENU "+(await p.locator("#main-menu").innerText()).replaceAll("\n"," | "));await p.locator("#main-menu [data-go=settings]").click();await metric("settings",["#settings .card:first-of-type"]);
  await home();await p.locator('#home [data-go=free-ride]').click();await p.locator('#free-ride-form button[type=submit]').click();await metric("ride",["#ride-next","#ride-stops-editor","#waze-reopen"]);await p.locator("#ride-next").click();await metric("payment",["#amount","#pay-cash","#pay-sumup","#finish-unpaid","#continue-course"]);
  await p.locator("#amount").click();console.log("KEYPAD "+JSON.stringify(await p.evaluate(()=>{const pad=document.querySelector(".money-pad"),r=pad.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),visible:!pad.hidden,viewport:innerHeight,keys:[...pad.querySelectorAll("button")].map(x=>x.innerText)}})));
  await p.locator("#amount").fill("30");
  await p.locator("#tip-toggle").click();await p.locator('[data-tip="15"]').click();assert.equal(await p.locator("#amount").inputValue(),"34,50");
  await p.locator("#tip-toggle").click();await p.locator('[data-tip="20"]').click();assert.equal(await p.locator("#amount").inputValue(),"36,00");
  await p.locator("#tip-toggle").click();await p.locator("#tip-none").click();assert.equal(await p.locator("#amount").inputValue(),"30,00");
  await p.evaluate(()=>{for(const e of document.querySelectorAll(".screen"))e.hidden=e.id!=="receipt";document.querySelector("#receipt-share-options").hidden=false});
  await metric("receipt",["#receipt-confirm-preview","#receipt-share-options","#receipt-phone","#receipt-email","#receipt-back"]);
  check("page errors "+width,()=>assert.deepEqual(errors,[]));await context.close();
 }
 }finally{await browser.close()}
 if(failures.length)throw new Error("AUDIT GLOBAL:\n"+failures.join("\n"));
})().catch(e=>{console.error(e);process.exitCode=1});

"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const app=create();
function archive(id,hotelName,contactName,amount,extras={}){
 app.plan({id,kind:"reservation",client:id,from:hotelName||"Origine",to:"Airport BRU",hotelName,contactName,commissionCents:amount,driverIsMe:true,...extras});app.load(id);app.start(id);app.finish(id);
}
archive("dt-day","Double Tree by Hilton","Day",1000);
archive("dt-day2","Double Tree by Hilton","Day",1200);
archive("dt-night","DoubleTree","Night",2000);
archive("dt-papa","DoubleTree","Papa",1000);
archive("dt-legacy","DoubleTree","Ancien contact",500);
archive("std-a","The Standard","Élise Témoin",800);
archive("std-a2","The Standard Hotel","Élise Témoin",1000);
archive("std-b","The Standard","Loïc Témoin",1500);
archive("other","Cardo","Hassan Démo",1000);
archive("other-2","Bloom","Hassan Démo",700);
archive("other-direct","Cardo","Contact hôtel",1000,{orderer:"Donneur témoin",ordererPhone:"+32470000001"});
archive("older","The Standard","Élise Témoin",3000);
app.plan({id:"unrealized",kind:"reservation",client:"À faire",from:"DoubleTree",to:"Airport BRU",hotelName:"DoubleTree",contactName:"Day",commissionCents:9000,driverIsMe:true});
app.saveFreeCommission({id:"manual-1",day:"2026-12-10",amountCents:300,beneficiary:"Hassan Démo",paidByMe:true});
app.saveFreeCommission({id:"manual-2",day:"2026-12-11",amountCents:400,beneficiary:"Autre libre",paidByMe:false});
const initial=app.snapshot();
for(const c of initial.courses)if(c.finishedAt)c.finishedAt=c.id==="older"?"2026-11-30T22:59:59Z":"2026-11-30T23:00:00Z";
core.validateState(initial);
const before=JSON.stringify(initial),totals=core.monthlyHotelCommissions(initial,"2026-12");
assert.deepEqual(totals.doubleTree.pots,{Day:2200,Night:2000,Papa:1000});
assert.equal(totals.doubleTree.totalCents,5700);
assert.deepEqual(totals.standard.rows.map(x=>[x.name,x.amountCents]),[["Élise Témoin",1800],["Loïc Témoin",1500]]);
assert.equal(totals.standard.totalCents,3300);
assert.deepEqual(totals.other.rows.map(x=>[x.name,x.amountCents]),[["Autre libre",400],["Donneur témoin",1000],["Hassan Démo",2000]]);
assert.equal(totals.other.totalCents,3400);
assert.equal(core.monthlyHotelCommissions(initial,"2026-11").standard.totalCents,3000);
assert.equal(JSON.stringify(initial),before,"aucune réécriture des archives ni des comptes");

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width,height:780},timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s})),initial);
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.goto("http://taxi.test/");
  await p.locator("#menu-toggle").click();await p.locator('#main-menu [data-go="commissions"]').click();
  await p.locator("#commission-month").fill("2026-12");
  const carousel=p.locator("#commission-report");
  const tab=i=>p.locator('[data-commission-tab="'+i+'"]');
  const settled=async(i)=>p.waitForFunction(i=>{
   const el=document.getElementById("commission-report"),target=el.children[i];
   return document.querySelector('[data-commission-tab="'+i+'"]').getAttribute("aria-pressed")==="true"&&Math.abs(el.scrollLeft-target.offsetLeft)<3;
  },i);
  const panel=id=>p.locator("#commission-"+id);
  await settled(0);
  assert.match(await panel("doubletree").innerText(),/Total Day\s+22,00\s*€/);
  assert.match(await panel("doubletree").innerText(),/Total Night\s+20,00\s*€/);
  assert.match(await panel("doubletree").innerText(),/Total Papa\s+10,00\s*€/);
  assert.match(await panel("doubletree").innerText(),/Total DoubleTree\s+57,00\s*€/);
  assert.doesNotMatch(await panel("doubletree").innerText(),/Hassan Démo|Élise Témoin/);
  const input=await ctx.newCDPSession(p);
  async function swipe(ltr){
   await carousel.scrollIntoViewIfNeeded();
   const box=await carousel.boundingBox(),x=box.x+box.width*(ltr?.19:.82),y=Math.min(660,box.y+55);
   await input.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
   for(let i=1;i<=10;i++)await input.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+(ltr?1:-1)*i*box.width*.06,y}]});
   await p.waitForTimeout(140); // End a controlled drag rather than simulating a high-speed fling.
   await input.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  }
  await swipe(false);await settled(1);
  assert.match(await panel("standard").innerText(),/Élise Témoin\s+18,00\s*€/);
  assert.match(await panel("standard").innerText(),/Total The Standard\s+33,00\s*€/);
  await swipe(false);await settled(2);
  assert.match(await panel("other").innerText(),/Hassan Démo[\s\S]*20,00\s*€/);
  assert.match(await panel("other").innerText(),/Total Autres\s+34,00\s*€/);
  await swipe(true);await settled(1);
  await p.locator("#commission-month").fill("2026-11");await settled(1);
  assert.match(await panel("standard").innerText(),/Total The Standard\s+30,00\s*€/);
  await tab(0).click();await settled(0);
  assert.match(await panel("doubletree").innerText(),/Total DoubleTree\s+0,00\s*€/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  console.log("Commissions : trois panneaux tactiles, totaux mensuels, changement de mois et zéro débordement à "+width+" px.");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

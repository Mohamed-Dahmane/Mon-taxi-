"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),controller=create();
controller.saveHotel({id:"hotel",name:"Hôtel Démonstration"},{id:"contact",name:"Contact Démonstration",phone:"+32470000101"});
const ride={kind:"reservation",client:"Client fictif",room:"0204",phone:"+32470000199",notes:"Entrée côté réception, deux bagages",from:"Hôtel Démonstration, avenue de l’Exemple 123 à Bruxelles",to:"Aéroport Bruxelles-National, hall des départs",driverIsMe:true,hotelId:"hotel",hotelName:"Hôtel Démonstration",contactId:"contact",contactName:"Contact Démonstration",commissionCents:1500,fixedPriceCents:6480,vehicle:"van",stops:["Rue de l’Exemple 12"]};
controller.plan({id:"clarity",...ride});
const state=controller.snapshot();
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs"))for(const colorScheme of ["dark","light"]){
  const ctx=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width,height:780},timezoneId:"Europe/Brussels",colorScheme});
  await ctx.route("**/*",route=>{
   const url=new URL(route.request().url()),file=url.pathname.slice(1)||"interface.html";
   if(url.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s}));
   window.effects=[];
   window.TaxiContacts={open:(...args)=>effects.push(["open",...args]),navigateWaze:(...args)=>effects.push(["waze",...args])};
   window.TaxiSumUp={checkout:(...args)=>effects.push(["checkout",...args])};
  },state);
  const p=await ctx.newPage();p.setDefaultTimeout(7500);const errors=[];p.on("pageerror",error=>errors.push(error.message));
  const l=id=>p.locator("#"+id),snapshot=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  await p.goto("http://taxi.test/");await p.locator('[data-page="planning"]').click();
  const card=p.locator("#course-list article").filter({hasText:ride.client});
  await card.locator("summary").click();
  await card.getByRole("button",{name:"Ouvrir la course",exact:true}).click();
  await p.evaluate(()=>scrollTo(0,0));
  const main=await l("ride-next").boundingBox(),onSite=await l("ride-confirm-loaded").boundingBox(),sms=await l("ride-commission-sms").boundingBox(),bar=await l("course-shortcuts").boundingBox();
  console.log(`Écran course ${width}px / ${colorScheme} : action ${Math.round(main.y)}–${Math.round(main.y+main.height)} px, SMS ${Math.round(sms.y)} px`);
  assert.match(await l("ride-next").innerText(),/Naviguer vers la prise en charge/);
  assert.match(await l("ride-route").innerText(),/Hôtel Démonstration[\s\S]*Rue de l’Exemple 12[\s\S]*Aéroport/);
  assert.match(await l("ride-course-info").innerText(),/Chambre 0204/);
  assert.ok(main.height>=48&&onSite.height>=48&&main.y+main.height<=onSite.y);
  assert.ok(onSite.y+onSite.height<=bar.y&&bar.y+bar.height<=sms.y);
  assert.ok(onSite.y+onSite.height<=780);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.ok(await p.evaluate(()=>{const b=document.querySelector("#ride-next"),z=b.getBoundingClientRect();return document.elementFromPoint(z.x+z.width/2,z.y+z.height/2)===b;}));
  assert.deepEqual(await p.evaluate(()=>effects),[]);
  assert.deepEqual(await snapshot(),state);
  await l("ride-confirm-loaded").click();
  assert.equal(await l("ride-next").innerText(),"Charger");
  assert.equal((await snapshot()).courses[0].status,"planned");
  await l("ride-next").click();
  assert.equal(await l("ride-next").innerText(),"Démarrer la course");
  assert.equal((await snapshot()).courses[0].status,"loaded");
  assert.deepEqual(await p.evaluate(()=>effects.filter(row=>row[0]!=="open")),[]);
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.deepEqual(errors,[]);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

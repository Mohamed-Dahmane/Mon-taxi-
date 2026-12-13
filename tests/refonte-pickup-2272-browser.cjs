"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const app=create(),pickup={latitude:50.89842,longitude:4.48422},destination={latitude:50.84114,longitude:4.35732};
app.plan({id:"personal-res",kind:"reservation",client:"Démo réservation",room:"0204",time:"07:45",vehicle:"van",from:"Départ réservation",to:"Destination réservation",driverIsMe:true,placeRefs:{from:core.savedPlaceRef({point:pickup},true),to:core.savedPlaceRef({point:destination},false)}});
app.plan({id:"personal-direct",kind:"direct",client:"Démo direct",vehicle:"car",from:"Départ direct",to:"Destination directe",driverIsMe:true});
app.saveDirectory("drivers",{id:"driver-demo",name:"Chauffeur témoin",phone:"+32470000011"});
app.plan({id:"assigned",kind:"reservation",client:"Démo attribuée",from:"Adresse autre",to:"Destination autre",commissionCents:1500,driverIsMe:true});
app.assignDriver("assigned","driver-demo");
const initial=app.snapshot(),navLabel="Naviguer vers la prise en charge";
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
   window.calls=[];window.legs=[];window.acks=[];window.charges=[];
   window.TaxiContacts={
    armWazeArrival:(courseId,arrivalLeg)=>legs.push({courseId,arrivalLeg}),
    navigateWazeCoordinates:(...args)=>calls.push(args),navigateWaze:(...args)=>calls.push(args),
    ackWazeReturn:id=>acks.push(id),syncWazeCourses:()=>{},activateCourseBubble:()=>{}
   };
   window.TaxiSumUp={checkout:()=>charges.push("checkout"),checkoutWithLocalReceipt:()=>charges.push("checkout")};
  },initial);
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  const snapshot=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const course=async id=>(await snapshot()).courses.find(c=>c.id===id);
  const planning=()=>p.locator('[data-page="planning"]').click(),next=p.locator("#ride-next");
  const card=name=>p.locator("#course-list article").filter({hasText:name});
  await p.goto("http://taxi.test/");await planning();
  const reservation=card("Démo réservation");
  await reservation.locator("summary").click();
  const nav=reservation.getByRole("button",{name:navLabel,exact:true});
  assert.equal(await nav.count(),1);
  assert.ok(await nav.evaluate(e=>{const r=e.getBoundingClientRect();return r.height>=48&&r.left>=0&&r.right<=innerWidth;}));
  await nav.click();
  assert.ok(await p.locator("#ride").isVisible(),JSON.stringify(await p.evaluate(()=>({status:document.querySelector("#status").textContent, calls, legs, selected:[...document.querySelectorAll(".screen:not([hidden])")].map(e=>e.id)}))));
  assert.equal(await next.innerText(),navLabel);
  assert.ok(await p.locator("#pickup-overview").isHidden());
  assert.equal(await p.locator("#waze-reopen").isVisible(),false);
  assert.ok(await p.locator("#ride-confirm-loaded").isVisible());
  assert.equal((await course("personal-res")).status,"planned");
  assert.deepEqual(await p.evaluate(()=>calls),[["personal-res",pickup.latitude,pickup.longitude]]);
  await p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:{...legs[0],arrivalLeg:"stale"}})));
  assert.equal(await next.innerText(),navLabel);
  await p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs[0]})));
  assert.equal(await next.innerText(),"Charger");
  assert.ok(await p.locator("#pickup-overview").isVisible());
  for(const [id,value] of [["time","07:45"],["room","0204"],["vehicle","Van"],["origin","Départ réservation"],["destination","Destination réservation"]]){
   assert.equal(await p.locator("#pickup-"+id).innerText(),value);
  }
  assert.ok(await p.locator("#pickup-overview").evaluate(el=>{
   const end=document.getElementById("ride-next").getBoundingClientRect();
   const box=el.getBoundingClientRect();
   return box.bottom<=end.top&&end.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1&&
     [...el.querySelectorAll("dd")].every(dd=>parseFloat(getComputedStyle(dd).fontSize)>=18);
  }));

  assert.equal(await p.locator("#ride-confirm-loaded").isVisible(),false);
  assert.equal((await course("personal-res")).status,"planned");
  await next.click();
  assert.equal(await next.innerText(),"Démarrer la course");
  assert.ok(await p.locator("#pickup-overview").isHidden());
  assert.equal((await course("personal-res")).status,"loaded");
  assert.equal(await p.evaluate(()=>calls.length),1);
  await next.click();
  assert.equal((await course("personal-res")).status,"in_progress");
  assert.deepEqual(await p.evaluate(()=>calls),[["personal-res",pickup.latitude,pickup.longitude],["personal-res",destination.latitude,destination.longitude]]);
  await p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs[0]})));
  assert.equal((await course("personal-res")).status,"in_progress");
  await planning();
  const direct=card("Démo direct");
  await direct.getByRole("button",{name:"Déjà sur place",exact:true}).click();
  assert.equal(await next.innerText(),"Charger");
  assert.equal((await course("personal-direct")).status,"planned");
  assert.equal(await p.locator("#pickup-vehicle").innerText(),"Voiture");
  assert.equal(await p.locator("#pickup-room").innerText(),"Non renseigné");

  assert.equal(await p.evaluate(()=>calls.length),2,"aucune navigation vers la prise en charge");
  await next.click();
  assert.equal(await next.innerText(),"Démarrer la course");
  assert.equal((await course("personal-direct")).status,"loaded");
  assert.equal(await p.evaluate(()=>calls.length),2);
  await next.click();
  assert.equal((await course("personal-direct")).status,"in_progress");
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),["personal-direct","Destination directe"]);
  await planning();
  const assigned=card("Démo attribuée");
  await assigned.locator("summary").click();
  await assigned.getByRole("button",{name:"Chargé par Chauffeur témoin",exact:true}).click();
  const done=await course("assigned");
  assert.equal(done.status,"archived");
  assert.equal(done.commissionCents,1500);
  assert.ok(done.chargedByOtherAt);
  assert.equal(await p.evaluate(()=>calls.length),3);
  assert.deepEqual(await p.evaluate(()=>charges),[]);
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.deepEqual(errors,[]);
  console.log(`Prise en charge : navigation distincte, arrivée sans chargement automatique, bouton Charger, reprise manuelle, destination GPS, commission et aucun paiement ; ${width}px`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

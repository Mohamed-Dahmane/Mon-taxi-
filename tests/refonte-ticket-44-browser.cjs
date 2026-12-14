"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const c=create(),start={latitude:50.897276,longitude:4.479053},end={latitude:50.8971906,longitude:4.4791818};
c.saveHotel({id:"standard",name:"The Standard",alias:"Standard Rogier",address:"Boulevard du Roi Albert II 1, Bruxelles"},{id:"standard-day",name:"Standard Accueil",phone:"+32470000001"});
c.saveDirectory("contacts",{id:"standard-backup",hotelId:"standard",name:"Standard Secours",phone:"+32470000002"});
c.saveHotel({id:"doubletree",name:"DoubleTree",address:"Rue Gineste 3, Bruxelles"},{id:"double-day",name:"Day",phone:"+32470000003"});
c.saveDirectory("contacts",{id:"double-night",hotelId:"doubletree",name:"Night",phone:"+32470000004"});
c.saveDirectory("contacts",{id:"double-papa",hotelId:"doubletree",name:"Papa",phone:"+32470000005"});
c.saveHotel({id:"cardo",name:"Cardo",address:"Avenue du Boulevard 14, Bruxelles"},{id:"cardo-main",name:"Réception",phone:"+32470000006"});
c.plan({id:"legacy-demo",kind:"reservation",from:"Rue du Départ 40, Bruxelles",to:"Rue d’Arrivée 30, Bruxelles",placeRefs:{from:"legacy-pickup-id",to:"legacy-destination-id"},client:"Ancienne course"});
c.plan({id:"airport-demo",kind:"reservation",from:"BRU",to:"BRU",placeRefs:{from:core.savedPlaceRef({point:start},true),to:core.savedPlaceRef({point:end},false)},client:"Vol démo"});
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({isMobile:true,viewport:{width,height:780},hasTouch:true,timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",r=>{
   const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return r.abort();
   if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();
   return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s}));
   window.calls=[];window.legs=[];window.fixCount=0;window.routeState={};
   window.TaxiContacts={
    armWazeArrival(id,leg){legs.push({courseId:id,arrivalLeg:leg});},activateCourseBubble(){},ackWazeReturn(){},
    syncWazeCourses(ids,routes){routeState=JSON.parse(routes);},
    navigateWaze(id,address){calls.push([id,address]);},navigateWazeCoordinates(id,lat,lon){calls.push([id,lat,lon]);},
    navigateWazePlace(){throw Error("Quota Google Places épuisé : navigation interdite par ce chemin");},
    navigateWazeSearch(id,address){calls.push(["search",id,address]);}
   };
   window.TaxiLocation={
    requestPosition(){fixCount++;window.dispatchEvent(new CustomEvent("taxi-location",{detail:{latitude:50.85,longitude:4.35,accuracy:8}}));},
    nearby(token){window.dispatchEvent(new CustomEvent("taxi-nearby",{detail:{token,data:{street:"Rue du GPS 12, 1000 Bruxelles",elements:[],provider:"google-places"}}}));},
    searchAddress(token){window.dispatchEvent(new CustomEvent("taxi-address",{detail:{token,provider:"google-places",ok:true,results:[{placeId:"demo-id",label:"Avenue de la Liberté 83, 1081 Bruxelles",types:["street_address"]}]}}));}
   };
  },c.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(9000);p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
  await p.goto("http://taxi.test/");
  await p.locator('[data-go=reservation]').click();
  const form=p.locator('#reservation form');
  assert.equal(await form.locator(':is(input[name=from],input[name=to])').count(),2);
  assert.equal(await p.evaluate(()=>fixCount),0);
  const fFrom=form.locator('[name=from]'),fTo=form.locator('[name=to]'),contact=form.locator('[name=contactId]');
  await fFrom.fill("Standard Rogier");await fTo.fill("BRU");
  assert.ok(await contact.isVisible());
  assert.equal(await contact.inputValue(),"standard-day");
  await contact.selectOption("standard-backup");
  assert.equal(await contact.inputValue(),"standard-backup");
  await fFrom.fill("Rue Gineste 3, Bruxelles");
  await form.locator('[name=time]').fill("05:30");
  await form.locator('[name=time]').dispatchEvent("change");
  assert.equal(await contact.inputValue(),"double-night");
  assert.ok(await p.locator("#reservation-doubletree-papa-field").isHidden());
  assert.ok(await contact.isDisabled());
  await fFrom.fill("Avenue du Boulevard 14, Bruxelles");
  assert.equal(await contact.inputValue(),"cardo-main");
  await fFrom.fill("");
  await p.locator('[data-order-kind=direct]').click();
  await p.waitForFunction(()=>fixCount===1);
  assert.equal(await form.locator('[name=from]').inputValue(),"Position actuelle");
  await form.locator('[name=from]').fill("Rue de la saisie libre 22, 1000 Bruxelles");
  await form.locator('[name=to]').fill("Adresse directe, 1900");
  assert.equal(await form.locator('[name=from]').inputValue(),"Rue de la saisie libre 22, 1000 Bruxelles");
  await form.locator('button[type=submit]').click();
  const direct=await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.at(-1));
  assert.equal(direct.kind,"direct");
  await p.locator('[data-page=planning]').click();
  const directCard=p.locator('#course-list article').filter({hasText:"Rue de la saisie libre 22"});
  await directCard.getByRole('button',{name:'Naviguer vers la prise en charge',exact:true}).click();
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),[direct.id,"Rue de la saisie libre 22, 1000 Bruxelles"]);
  await p.locator("#ride-confirm-loaded").click();
  await p.locator("#ride-next").click();await p.locator("#ride-next").click();
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),[direct.id,"Adresse directe, 1900"]);
  await p.locator('[data-page=home]').click();
  await p.locator('[data-go=free-ride]').click();
  await p.waitForFunction(()=>fixCount===2);
  const free=p.locator('#free-ride-form');
  assert.equal(await free.locator('[name=from]').inputValue(),"Position actuelle");
  await free.locator('[name=from]').fill("Rue du départ 11, 1000 Bruxelles");
  await free.locator('[name=to]').fill("Rue jamais enregistrée 91, 1000 Bruxelles");
  await free.locator('button[type=submit]').click();
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const ride=(await state()).courses.at(-1);
  assert.equal(ride.from,"Rue du départ 11, 1000 Bruxelles");assert.equal(ride.to,"Rue jamais enregistrée 91, 1000 Bruxelles");
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),[ride.id,ride.to]);
  assert.deepEqual((await state()).savedPlaces||[],[]);
  await p.locator('#change-destination').click();
  await p.locator('#new-destination').fill("Avenue de la Liberté");
  await p.locator('#destination-change [data-place-kind=Adresse]').click();
  await p.locator('#destination-launch').click();
  assert.equal((await state()).courses.at(-1).to,"Avenue de la Liberté 83, 1081 Bruxelles");
  assert.deepEqual((await state()).savedPlaces||[],[]);
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),[ride.id,"Avenue de la Liberté 83, 1081 Bruxelles"]);
  await p.evaluate(id=>window.dispatchEvent(new CustomEvent("taxi-waze-result",{detail:{courseId:id,status:"error",error:"Waze indisponible"}})),ride.id);
  await p.locator('#waze-search-fallback').click();
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),["search",ride.id,"Avenue de la Liberté 83, 1081 Bruxelles"]);
  await p.locator('[data-page=planning]').click();
  await p.locator('#course-list article').filter({hasText:"Vol démo"}).locator('summary').click();
  await p.locator('#course-list article').filter({hasText:"Vol démo"}).getByRole('button',{name:'Naviguer vers la prise en charge',exact:true}).click();
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),["airport-demo",50.897276,4.479053]);
  await p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs.at(-1)})));
  assert.equal(await p.locator('#ride-next').innerText(),'Charger');
  await p.locator('#ride-next').click();await p.locator('#ride-next').click();
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),["airport-demo",50.8971906,4.4791818]);
  await p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs.at(-1)})));
  assert.ok(await p.locator("#ride-amount").isVisible());
  assert.equal(await p.locator("#ride-amount-finish").innerText(),"Terminer la course");
  assert.equal((await state()).courses.find(x=>x.id==="airport-demo").status,"in_progress");
  assert.equal((await state()).ledger.length,0);
  await p.locator('[data-page=planning]').click();
  const old=p.locator('#course-list article').filter({hasText:"Ancienne course"});
  await old.locator('summary').click();
  await old.getByRole('button',{name:'Naviguer vers la prise en charge',exact:true}).click();
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),["legacy-demo","Rue du Départ 40, Bruxelles"]);
  await p.locator("#ride-confirm-loaded").click();
  await p.locator("#ride-next").click();await p.locator("#ride-next").click();
  assert.deepEqual(await p.evaluate(()=>calls.at(-1)),["legacy-demo","Rue d’Arrivée 30, Bruxelles"]);
  assert.deepEqual((await state()).courses.find(x=>x.id==="legacy-demo").placeRefs,{from:"legacy-pickup-id",to:"legacy-destination-id"});
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log("Ticket 44 : GPS par défaut, adresse libre, Places sans sauvegarde, secours, contacts Standard/DoubleTree/Cardo et navigation BRU à "+width+" px");
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

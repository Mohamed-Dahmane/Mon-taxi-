"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const core=require("../refonte/clean-core");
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
  const errors=[];
  await ctx.addInitScript(()=>{
   window.routeCalls=[];window.mapCalls=[];window.pointWazeCalls=[];
   window.TaxiContacts={
    openSavedPlaceWaze(...args){pointWazeCalls.push(args);},
    pasteWazePoint(){window.dispatchEvent(new CustomEvent("taxi-waze-point-paste",{detail:{text:"Utilisez Waze : https://waze.com/ul/hu151tct9s"}}));},
    navigateWaze(){routeCalls.push(["fallback"]);},activateCourseBubble(){},syncWazeCourses(){},armWazeArrival(id,leg){window.leg={courseId:id,arrivalLeg:leg};},
    navigateWazeCoordinates(id,lat,lon){routeCalls.push([id,lat,lon]);},
    logArrivalScreen(id){routeCalls.push(["arrived",id]);},ackWazeReturn(){}
   };
   window.TaxiLocation={placeMap(tok,s,...bounds){mapCalls.push([s,...bounds]);window.dispatchEvent(new CustomEvent("taxi-place-map",{detail:{token:tok,image:""}}));},checkArrival(){},checkArrivalCoordinates(){}};
  });
  const p=await ctx.newPage();p.setDefaultTimeout(7500);p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
  await p.goto("http://taxi.test/",{waitUntil:"domcontentloaded"});
  const menu=p.locator('#main-menu');
  await p.locator('#menu-toggle').click();
  await menu.locator("button[data-go=saved-places]").click();
  await p.locator("#saved-place-add").click();
  await p.locator("#saved-place-label").fill("Test Bruxelles–National");
  await p.locator("#saved-place-address").fill("Leopoldlaan, Zaventem");
  await p.locator('[data-map-role="point"]').click();
  await p.locator("#saved-waze-open").click();
  assert.deepEqual(await p.evaluate(()=>pointWazeCalls.at(-1)),["Leopoldlaan, Zaventem",false,0,0]);
  await p.locator("#saved-waze-link").fill("https://example.test/ul?ll=50.9,4.48");
  assert.ok(await p.locator("#saved-waze-confirm").isDisabled());
  await p.locator("#saved-waze-paste").click();
  assert.match(await p.locator("#saved-waze-state").innerText(),/50\.8971906, 4\.4791818/);
  const known=await p.locator("#saved-waze-link").inputValue();
  await p.locator("#saved-waze-preview").click();
  const map=p.locator("#saved-map-view");
  await map.waitFor();
  await p.locator("#saved-map-layer").click();
  await p.locator("#saved-map-plus").click();
  await p.waitForFunction(()=>mapCalls.some(x=>x[0]));
  const b=await map.boundingBox();
  assert.ok(b.width<=width&&b.height>=130);
  await p.mouse.click(b.x+b.width*.75,b.y+b.height*.65);
  assert.equal(await p.locator("#saved-map-confirm").count(),0);
  assert.equal(await p.evaluate(()=>taxiSystemNavigateBack()),true);
  assert.equal(await p.locator("#saved-waze-link").inputValue(),known);
  await p.locator("#saved-waze-confirm").click();
  async function point(role,lat,lon){
   await p.locator('[data-map-role="'+role+'"]').click();
   await p.locator("#saved-waze-link").fill("https://waze.com/ul?ll="+lat+","+lon);
   await p.locator("#saved-waze-confirm").click();
  }
  await point("pickup","50.899","4.481");await point("dropoff","50.901","4.479");
  await p.locator("#saved-place-form button[type=submit]").click();
  await p.locator("#saved-place-search").fill("Leopoldlaan");
  const list=p.locator("#personal-places-list");
  assert.match(await list.innerText(),/Test Bruxelles/);
  await list.getByRole("button",{name:"Modifier"}).click();
  await point("dropoff","50.902","4.479");
  await p.locator("#saved-place-form button[type=submit]").click();
  await p.locator("#saved-place-add").click();
  await p.locator("#saved-place-label").fill("Test Bruxelles National");
  await p.locator("#saved-place-address").fill("Autre adresse");
  await p.locator("#saved-place-form button[type=submit]").click();
  assert.match(await p.locator("#saved-place-error").innerText(),/déjà enregistré/);
  assert.equal(await p.evaluate(()=>taxiSystemNavigateBack()),true);
  assert.equal(await p.locator("#saved-place-editor").isVisible(),false);
  await p.evaluate(()=>taxiSystemNavigateBack());
  await p.locator('#home button[data-go="free-ride"]').click();
  const form=p.locator("#free-ride-form");
  await form.locator("summary").click();
  for(const name of ["from","to"]){
   await form.locator('[data-favorite-toggle="'+name+'"]').click();
   await form.locator('.address-favorites:not([hidden]) [data-place-source="saved"]').click();
  }
  await form.locator('button[type=submit]').click();
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const c=(await state()).courses.at(-1);
  assert.deepEqual(core.parseSavedPlaceRef(c.placeRefs.from),{latitude:50.899,longitude:4.481});
  assert.deepEqual(core.parseSavedPlaceRef(c.placeRefs.to),{latitude:50.902,longitude:4.479});
  await p.locator("#waze-reopen").click();
  assert.deepEqual(await p.evaluate(()=>routeCalls.at(-1)),[c.id,50.902,4.479]);
  await p.evaluate(()=>{for(let i=0;i<2;i++)window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:leg}));});
  assert.deepEqual((await p.evaluate(()=>routeCalls)).filter(x=>x[0]==="arrived"),[["arrived",c.id]]);
  assert.equal((await state()).courses.at(-1).status,"in_progress");
  assert.equal((await state()).ledger.length,0);
  await p.locator('#menu-toggle').click();
  await menu.locator("button[data-go=saved-places]").click();
  await list.getByRole("button",{name:"Supprimer"}).click();
  assert.equal((await state()).savedPlaces.length,0);
  assert.deepEqual((await state()).courses.at(-1),c);
  const midi="https://waze.com/ul?h=u1515wbn1";
  const midiPoint=core.parseWazePoint("https://waze.com/ul/hu1515wbn1");
  const expectedMidi=core.parseSavedPlaceRef(core.savedPlaceRef({point:midiPoint},false));
  const depart="https://waze.com/ul?ll=50.8402%2C4.3457";
  await p.evaluate(({midi,depart})=>{
   const key="mon-taxi-android-refonte:v1",data=JSON.parse(localStorage.getItem(key));
   data.state.savedPlaces=[
    {id:"midi-demo",label:"Gare du Midi",address:midi},
    {id:"autre-demo",label:depart,address:"Porte de Hal"}
   ];
   data.state.courses.push({id:"old-midi",kind:"reservation",status:"planned",driverIsMe:true,client:"Déjà réservée",from:depart,to:midi,commissionCents:0});
   localStorage.setItem(key,JSON.stringify(data));
  },{midi,depart});
  await p.reload();
  const old=(await state()).courses.find(x=>x.id==="old-midi");
  assert.deepEqual([old.from,old.to],["Porte de Hal","Gare du Midi"]);
  assert.deepEqual(core.parseSavedPlaceRef(old.placeRefs.to),expectedMidi);
  assert.ok(await p.evaluate(()=>!!localStorage.getItem("mon-taxi-android-refonte:v1:before-waze-labels-2289")));
  await p.locator('#home button[data-go="reservation"]').click();
  const res=p.locator("#reservation form");
  const departure=res.locator('[name=from]'),destination=res.locator('[name=to]');
  await res.locator('[data-favorite-toggle="from"]').click();
  await res.locator('.address-favorites:not([hidden])').getByRole("button",{name:"Porte de Hal",exact:true}).click();
  await destination.fill("Gare du Mi");
  await res.locator('[data-address-suggestions] button[data-place-source="saved"]').filter({hasText:"Gare du Midi"}).click();
  assert.equal(await departure.inputValue(),"Porte de Hal");
  assert.equal(await destination.inputValue(),"Gare du Midi");
  await p.locator("#reservation-options-open").click();
  await res.locator('[name=client]').fill("Réservation Midi neuve");
  await res.locator('[name=time]').fill("1800");
  await res.evaluate(form=>form.requestSubmit());
  const booking=(await state()).courses.find(x=>x.client==="Réservation Midi neuve");
  assert.ok(booking,await p.locator("#status").innerText());
  assert.equal(booking.to,"Gare du Midi");
  assert.deepEqual(core.parseSavedPlaceRef(booking.placeRefs.to),expectedMidi);
  assert.deepEqual(core.parseSavedPlaceRef(booking.placeRefs.from),{latitude:50.8402,longitude:4.3457});
  await p.locator('[data-page="planning"]').click();
  const card=p.locator("#course-list article").filter({hasText:"Réservation Midi neuve"});
  await card.locator("summary").click();
  assert.match(await card.innerText(),/Gare du Midi/);
  assert.doesNotMatch(await card.innerText(),/waze\.com/);
  await card.getByRole("button",{name:"Naviguer vers la prise en charge",exact:true}).click();
  assert.deepEqual(await p.evaluate(()=>routeCalls.at(-1)),[booking.id,50.8402,4.3457]);
  await p.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:leg})));
  await p.locator("#ride-next").click();await p.locator("#ride-next").click();
  assert.deepEqual(await p.evaluate(()=>routeCalls.at(-1)),[booking.id,expectedMidi.latitude,expectedMidi.longitude]);
  // The actual pickup entry: a legacy link in a draft and in a planned
  // booking, while the saved favourite has a more recent role-specific pin.
  const rendezVous="https://waze.com/ul?ll=50.8361%2C4.3342";
  const currentPickup={latitude:50.8362,longitude:4.3343};
  await p.evaluate(({rendezVous,currentPickup})=>{
   const key="mon-taxi-android-refonte:v1",data=JSON.parse(localStorage.getItem(key));
   data.state.savedPlaces=[{id:"midi-pickup",label:"Gare du Midi",address:rendezVous,pickup:currentPickup}];
   data.state.courses.push({id:"old-midi-pickup",kind:"reservation",status:"planned",driverIsMe:true,client:"Rendez-vous Midi",from:rendezVous,to:"Porte de Hal",commissionCents:0});
   localStorage.setItem(key,JSON.stringify(data));
   localStorage.setItem("mon-taxi-pro:draft:v1:reservation",JSON.stringify({from:rendezVous,to:"Porte de Hal"}));
  },{rendezVous,currentPickup});
  await p.reload();
  const oldPickup=(await state()).courses.find(x=>x.id==="old-midi-pickup");
  assert.equal(oldPickup.from,"Gare du Midi");
  assert.deepEqual(core.parseSavedPlaceRef(oldPickup.placeRefs.from),{latitude:50.8361,longitude:4.3342});
  await p.locator('#home button[data-go="reservation"]').click();
  assert.equal(await departure.inputValue(),"Gare du Midi");
  assert.equal(await destination.inputValue(),"Porte de Hal");
  await res.locator('[name=time]').fill("1830");
  await res.evaluate(form=>form.requestSubmit());
  const recovered=(await state()).courses.at(-1);
  assert.equal(recovered.from,"Gare du Midi");
  assert.deepEqual(core.parseSavedPlaceRef(recovered.placeRefs.from),{latitude:50.8361,longitude:4.3342});
  await p.locator('[data-page="planning"]').click();
  const oldCard=p.locator("#course-list article").filter({hasText:"Rendez-vous Midi"});
  await oldCard.locator("summary").click();
  assert.match(await oldCard.innerText(),/Gare du Midi/);
  assert.doesNotMatch(await oldCard.innerText(),/waze\.com/);
  await oldCard.getByRole("button",{name:"Naviguer vers la prise en charge",exact:true}).click();
  assert.deepEqual(await p.evaluate(()=>routeCalls.at(-1)),[oldPickup.id,50.8361,4.3342]);
  await p.locator('[data-page="home"]').click();
  await p.locator('#home button[data-go="reservation"]').click();
  await res.locator('[data-favorite-toggle="from"]').click();
  await res.locator('.address-favorites:not([hidden])').getByRole("button",{name:"Gare du Midi",exact:true}).click();
  assert.equal(await departure.inputValue(),"Gare du Midi");
  await destination.fill("Porte de Hal");await res.locator('[name=time]').fill("1900");
  await res.evaluate(form=>form.requestSubmit());
  const fresh=(await state()).courses.at(-1);
  assert.notEqual(fresh.id,recovered.id);
  assert.equal(fresh.from,"Gare du Midi");
  assert.deepEqual(core.parseSavedPlaceRef(fresh.placeRefs.from),currentPickup);
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log("Ticket 43 Chrome "+width+" px : sélection Waze, aperçu en lecture seule, rôles, doublons, retour et aucune clôture automatique.");
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

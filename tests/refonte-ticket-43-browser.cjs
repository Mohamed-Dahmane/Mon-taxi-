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
   await form.locator('input[name="'+name+'"]').fill("Test Bruxelles");
   await form.locator('input[name="'+name+'"] ~ [data-address-suggestions] [data-place-source="saved"]').click();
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
  assert.deepEqual(errors,[]);
  await ctx.close();
  console.log("Ticket 43 Chrome "+width+" px : sélection Waze, aperçu en lecture seule, rôles, doublons, retour et aucune clôture automatique.");
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

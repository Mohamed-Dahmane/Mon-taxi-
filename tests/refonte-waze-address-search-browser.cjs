"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const core=require("../refonte/clean-core"),create=require("../refonte/course-controller");
const c=create(),gps={latitude:50.8471,longitude:4.3522};
c.saveSavedPlace({id:"old-favorite",label:"Un seul favori existant",address:"Bruxelles",point:{latitude:50.8522,longitude:4.3555}});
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
   window.wazeSearchCalls=[];window.googleCalls=[];window.wazeRouteCalls=[];
   window.clip="https://invalid.test/ul?ll=50.8471,4.3522";
   window.TaxiContacts={
    openSavedPlaceWaze(...args){wazeSearchCalls.push(args);},
    pasteWazePoint(){window.dispatchEvent(new CustomEvent("taxi-waze-point-paste",{detail:{text:clip}}));},
    activateCourseBubble(){},syncWazeCourses(){},armWazeArrival(){},
    navigateWaze(){wazeRouteCalls.push([...arguments]);},
    navigateWazeCoordinates(){wazeRouteCalls.push([...arguments]);}
   };
   window.TaxiLocation={searchAddress(token,query){
    googleCalls.push(query);
    window.dispatchEvent(new CustomEvent("taxi-address",{detail:{token,provider:"google-places",ok:true,results:[{placeId:"demo-parliament",label:"Rue de la Loi 16, Bruxelles",types:["street_address"]}]}}));
   }};
  },c.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",e=>errors.push(e.message));
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  await p.goto("http://taxi.test/");
  await p.locator('[data-go=reservation]').click();
  const form=p.locator("#reservation form"),departure=form.locator("[name=from]"),destination=form.locator("[name=to]");
  const star=form.locator("[data-favorite-toggle=to]");
  await star.click();
  assert.ok(await destination.isEditable());
  assert.equal(await destination.getAttribute("inputmode"),"text");
  assert.ok(await form.locator(".address-favorites:not([hidden])").isVisible());
  await destination.tap();await p.keyboard.type("Rue de la Loi");
  assert.equal(await destination.inputValue(),"Rue de la Loi");
  assert.equal(await star.getAttribute("aria-pressed"),"false");
  await form.locator("[data-place-provider=google-places]").first().waitFor();
  assert.equal(await p.evaluate(()=>googleCalls.at(-1)),"Rue de la Loi");
  assert.deepEqual(await p.evaluate(()=>wazeSearchCalls),[]);
  const waze=destination.locator("xpath=../button[contains(@class,'address-waze-search')]");
  await waze.click();
  assert.deepEqual(await p.evaluate(()=>wazeSearchCalls),[["Rue de la Loi",false,0,0]]);
  assert.ok(await p.locator("#saved-place-waze").isVisible());
  const apply=p.locator("#saved-waze-confirm"),paste=p.locator("#saved-waze-paste");
  await paste.click();
  assert.ok(await apply.isDisabled());
  await p.evaluate(()=>{clip="Lieu de démonstration https://waze.com/ul?ll=50.8471,4.3522";});
  await paste.click();
  await p.locator("#ride-waze-label").fill("Rue de la Loi 16, Bruxelles");
  await apply.click();
  assert.equal(await destination.inputValue(),"Rue de la Loi 16, Bruxelles");
  assert.equal((await state()).savedPlaces.length,1);
  // An empty field can open Waze too. Closing it must not overwrite the form.
  await departure.tap();
  await departure.locator("xpath=../button[contains(@class,'address-waze-search')]").click();
  assert.deepEqual(await p.evaluate(()=>wazeSearchCalls.at(-1)),["",false,0,0]);
  await paste.click();
  assert.ok(await apply.isDisabled());
  await p.locator("#saved-waze-cancel").click();
  assert.equal(await departure.inputValue(),"");
  await departure.fill("Rue manuelle 9, Bruxelles");
  await form.locator("[name=client]").fill("Recherche démo");
  await form.locator("[name=time]").fill("15:15");
  await form.locator("button[type=submit]").click();
  const saved=await state(),ride=saved.courses.at(-1);
  assert.equal(ride.from,"Rue manuelle 9, Bruxelles");
  assert.deepEqual(core.parseSavedPlaceRef(ride.placeRefs.to),gps);
  assert.equal(saved.savedPlaces.length,1);
  assert.deepEqual(saved.ledger,[]);
  assert.deepEqual(await p.evaluate(()=>wazeRouteCalls),[]);
  assert.deepEqual(errors,[]);
  console.log("Recherche : saisie et clavier sollicitables depuis les favoris, Google par défaut, Waze sans trajet ni favori ; "+width+" px");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

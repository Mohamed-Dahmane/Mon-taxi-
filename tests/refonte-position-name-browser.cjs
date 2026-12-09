"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),assert=require("node:assert/strict");
(async()=>{const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
try{for(const width of require("./refonte-browser-widths.cjs")){
 const context=await browser.newContext({viewport:{width,height:780},hasTouch:true,isMobile:true});
 await context.route("**/*",r=>{const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";if(file==="app/mercedes-foreground.webp"&&u.origin==="http://taxi.test")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});if(u.origin!=="http://taxi.test"||!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});});
 await context.addInitScript(()=>{
  if(!localStorage.getItem("mon-taxi-android-refonte:v1"))localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:{hotels:[{id:"h-registered",name:"DoubleTree",defaultContactId:null},{id:"h-away",name:"Grand Hôtel éloigné",defaultContactId:null},{id:"central-hotel",name:"Central Hôtel",defaultContactId:null}],contacts:[],drivers:[],courses:Array.from({length:15},(_,i)=>({id:"history-"+i,kind:"direct",status:"planned",from:"Central adresse ancienne "+i,to:"Autre",payment:null,driverIsMe:true,commissionCents:0,...(i===0?{placeRefs:{to:"station-google"}}:{})})),ledger:[],entries:{},fixed:{}}}));
  window.fix={latitude:50.85,longitude:4.35,accuracy:8};
  window.nearbyResponse={elements:[]};
  window.googleSearchResponse={results:[{label:"50.85, 4.35"},{label:"Rue de la Loi 16, Bruxelles"}],ok:true};
  window.navCalls=[];window.TaxiContacts={activateCourseBubble:()=>{},navigateWaze:(id,label)=>navCalls.push({id,label}),navigateWazePlace:(id,placeId)=>navCalls.push({id,placeId})};
  window.TaxiLocation={searchAddress:(token,query)=>window.dispatchEvent(new CustomEvent("taxi-address",{detail:{token,provider:"google-places",...googleSearchResponse}})),requestPosition:()=>window.dispatchEvent(new CustomEvent("taxi-location",{detail:fix})),nearby:(token)=>{const detail={token,data:nearbyResponse};if(window.deferNearby){window.lateNearby=()=>window.dispatchEvent(new CustomEvent("taxi-nearby",{detail}));}else window.dispatchEvent(new CustomEvent("taxi-nearby",{detail}));}};
 });
 const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));let ownLabel="Institution indiquée par le client";page.on("dialog",d=>d.type()==="prompt"?d.accept(ownLabel):d.accept());await page.goto("http://taxi.test/");
 const placeResults=[
  {placeId:"foreign",label:"Central Café, Bruxelles",types:["cafe","establishment"]},
  {placeId:"street",label:"Rue Centrale 16, Bruxelles",types:["street_address"]},
  {placeId:"registered",label:"Central Hôtel, Bruxelles",types:["lodging","establishment"]}
 ];
 await page.evaluate(results=>googleSearchResponse={results,ok:true},placeResults);
 await page.locator('[data-go=reservation]').click();
 const form=page.locator('#reservation form'),field=form.locator('input[name=from]');
 const menu=field.locator('xpath=following-sibling::div[@data-address-suggestions][1]');
 await field.fill("Central");
 await menu.locator('[data-place-provider="google-places"]').first().waitFor();
 assert.equal(await menu.getByRole('button',{name:/Café/}).count(),0);
 await menu.locator('[data-place-kind="Adresse"]').click();
 assert.equal(await field.inputValue(),"Rue Centrale 16, Bruxelles");
 const star=form.locator('[data-favorite-toggle=from]');
 await star.click();assert.ok(await field.isEditable());
 assert.equal(await star.getAttribute("aria-pressed"),"true");
 await form.locator('[data-personal-place-rename]').click();
 await page.locator('#saved-place-label').fill("Accès Central");
 await page.locator('#saved-place-form button[type=submit]').click();
 assert.equal(await star.getAttribute("aria-pressed"),"false");
 await star.click();assert.ok(await field.isEditable());
 await form.locator('.address-favorites:not([hidden]) [data-place-source="saved"]').click();
 assert.equal(await field.inputValue(),"Accès Central");
 assert.equal(await star.getAttribute("aria-pressed"),"false");
 await star.click();
 assert.ok(await field.isEditable());
 await field.fill("Rue choisie à la main");
 assert.equal(await field.inputValue(),"Rue choisie à la main");
 assert.equal(await star.getAttribute("aria-pressed"),"true");
 assert.match(await form.locator(".address-favorites:not([hidden])").innerText(),/Aucun favori trouvé/);
 await star.click();
 assert.equal(await star.getAttribute("aria-pressed"),"false");
 assert.deepEqual(errors,[]);console.log("Suggestions du répertoire, adresse normale, favori séparé et saisie libre — "+width+" px");
 await context.close();
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});

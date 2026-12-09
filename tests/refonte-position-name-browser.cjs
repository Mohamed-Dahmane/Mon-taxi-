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
  {placeId:"route-google",label:"Rue Centrale, Bruxelles",types:["route"]},
  {placeId:"hotel-google",label:"Central Palace Hotel, Bruxelles",types:["lodging","establishment"]},
  {placeId:"institution-google",label:"Central Institution, Bruxelles",types:["local_government_office","establishment"]},
  {placeId:"shop-google",label:"Central Enseigne, Bruxelles",types:["store","establishment"]},
  {placeId:"station-google",label:"Central Gare, Bruxelles",types:["train_station","point_of_interest"]},
  {placeId:"street-google",label:"Rue Centrale 16, Bruxelles",types:["street_address"]}
 ];
 await page.evaluate(results=>googleSearchResponse={results,ok:true},placeResults);
 const assertSearch=async(field,select=false)=>{
  await field.fill("Central");
  const menu=field.locator('xpath=following-sibling::div[@data-address-suggestions][1]');
  await menu.locator('[data-place-provider="google-places"]').first().waitFor();
  const buttons=menu.locator("button");
  assert.equal(await buttons.first().innerText(),"Rue Centrale 16, Bruxelles");
  assert.equal(await buttons.nth(1).innerText(),"Central Hôtel");
  assert.equal(await buttons.nth(1).getAttribute("data-place-source"),"directory");
  assert.deepEqual(await menu.locator('[data-place-provider="google-places"]').allTextContents(),[5,4,1,2].map(i=>placeResults[i].label));
  assert.deepEqual(await menu.locator('[data-place-provider="google-places"]').evaluateAll(es=>es.map(e=>e.dataset.placeKind)),["Adresse","Établissement / enseigne","Hôtel","Institution"]);
  assert.equal(await menu.locator('[data-place-attribution="google-places"]').innerText(),"Google Maps");
  assert.equal(await buttons.count(),5);
  if(select){await menu.locator('[data-place-kind="Institution"]').click();assert.equal(await field.inputValue(),"Central");}
  await field.fill("");await field.press("Escape");
 };
 for(const screen of ["reservation","direct"]){
  await page.locator('[data-go=reservation]').click();
  await page.locator(`[data-order-kind="${screen}"]`).click();
  const scope=page.locator("#reservation");
  await assertSearch(scope.locator('[name=from]'));await assertSearch(scope.locator('[name=to]'),true);
  // These entry forms currently expose departure and destination, not a stop editor.
  await page.locator('[data-page=home]').click();
 }
 await page.locator('[data-go=free-ride]').click();await page.locator('#free-ride-form summary').click();
 const dou=page.locator('#free-ride-form [name=from]');
 const douMenu=dou.locator('xpath=following-sibling::div[@data-address-suggestions][1]');
 const firstDoubleTree={placeId:"hotel-doubletree-unique",label:"DoubleTree by Hilton Brussels City",types:["lodging","establishment"]};
 await page.evaluate(one=>googleSearchResponse={results:[one],ok:true},firstDoubleTree);
 await dou.fill("DOU");await douMenu.locator('[data-place-provider="google-places"]').waitFor();
 assert.deepEqual(await douMenu.locator("button").allTextContents(),[firstDoubleTree.label,"DoubleTree"]);
 await douMenu.locator('[data-place-provider="google-places"]').click();
 assert.equal(await dou.inputValue(),"DOU");
 const selectedAddress=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-pro:draft:v1:free")));
 assert.equal(selectedAddress.placeRefs.from,"hotel-doubletree-unique");
 await page.evaluate(one=>googleSearchResponse={results:[one,{...one,placeId:"other-doubletree",label:"DoubleTree by Hilton Liège"}],ok:true},firstDoubleTree);
 await dou.fill("DOU");await douMenu.locator('[data-place-provider="google-places"]').last().waitFor();
 assert.deepEqual(await douMenu.locator("button").allTextContents(),[firstDoubleTree.label,"DoubleTree by Hilton Liège","DoubleTree"]);
 await dou.fill("");await dou.press("Escape");
 await page.evaluate(results=>googleSearchResponse={results,ok:true},placeResults);
 const to=page.locator('#free-ride-form [name=to]');
 const toMenu=to.locator('xpath=following-sibling::div[@data-address-suggestions][1]');
 await page.evaluate(results=>googleSearchResponse={results:results.map((place,i)=>({...place,distanceMeters:(6-i)*50})),ok:true},placeResults);
 await to.fill("Central");
 await toMenu.locator('[data-place-provider="google-places"]').first().waitFor();
 assert.deepEqual(await toMenu.locator('[data-place-provider="google-places"]').allTextContents(),[5,4,3,2].map(i=>placeResults[i].label));
 await toMenu.locator('[data-place-provider="google-places"]').first().click();
 assert.equal(await to.inputValue(),"Rue Centrale 16, Bruxelles");
 await to.fill("");
 await page.evaluate(()=>googleSearchResponse={results:[{label:"50.85, 4.35"},{placeId:"street-test",label:"Rue de la Loi 16, Bruxelles",types:["street_address"]}],ok:true});
 const form=page.locator('#free-ride-form'),field=form.locator('[name=from]'),position=form.getByRole("button",{name:"Position actuelle",exact:true});
 await field.fill("Rue de la Loi");
 const googleChoice=form.locator('[data-place-provider="google-places"]');
 await googleChoice.waitFor();assert.equal(await googleChoice.innerText(),"Rue de la Loi 16, Bruxelles");assert.equal(await googleChoice.count(),1);
 assert.equal(await form.locator('[data-place-attribution="google-places"]').innerText(),"Google Maps");
 await googleChoice.click();assert.equal(await field.inputValue(),"Rue de la Loi 16, Bruxelles");
 await page.evaluate(()=>googleSearchResponse={results:[],ok:false});
 await field.fill("Adresse inconnue");
 await form.getByText("Google Places indisponible — saisie manuelle possible.").waitFor();
 assert.equal(await field.inputValue(),"Adresse inconnue");
 await field.fill("");
 await page.evaluate(()=>nearbyResponse={elements:[
  {tags:{name:"Hôtel plus éloigné"},lat:50.8507,lon:4.35},
  {tags:{name:"Hôtel le plus proche"},lat:50.85005,lon:4.35},
  {tags:{name:"Hôtel hors rayon"},lat:50.853,lon:4.35},
  {tags:{name:"Hôtel le plus proche"},lat:50.85006,lon:4.35}
 ]});
 await position.click();await page.waitForFunction(()=>document.querySelector('#free-ride-form [name=from]').value==="Hôtel le plus proche");
 assert.equal(await form.getByRole("button",{name:"Hôtel hors rayon",exact:true}).count(),0);
 const candidates=form.getByRole("button",{name:/^Hôtel /});assert.deepEqual(await candidates.allTextContents(),["Hôtel le plus proche","Hôtel plus éloigné"]);
 await form.getByRole("button",{name:"Hôtel plus éloigné",exact:true}).click();assert.equal(await field.inputValue(),"Hôtel plus éloigné");
 await page.evaluate(()=>nearbyResponse={provider:"google-places",elements:[
  {placeId:"cafe-google",types:["cafe","establishment"],tags:{name:"Café juste devant"},lat:50.85001,lon:4.35},
  {placeId:"hotel-nearby-google",types:["lodging","establishment"],tags:{name:"DoubleTree by Hilton Brussels City"},lat:50.8504,lon:4.35},
  {placeId:"far-hotel-google",types:["lodging"],tags:{name:"Grand Hôtel éloigné"},lat:50.853,lon:4.35}
 ]});
 await position.click();await page.waitForFunction(()=>document.querySelector('#free-ride-form [name=from]').value==="Position actuelle");
 assert.equal(await form.getByRole("button",{name:"Grand Hôtel éloigné",exact:true}).count(),0);
 assert.equal(await form.getByRole("button",{name:"Café juste devant",exact:true}).isVisible(),true);
 assert.equal(await form.getByText("Google Maps",{exact:true}).isVisible(),true);
 const registeredDraft=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-pro:draft:v1:free")));
 assert.equal(registeredDraft.from,"Position actuelle");assert.equal(registeredDraft.placeRefs.from,"cafe-google");
 assert.doesNotMatch(JSON.stringify(registeredDraft),/DoubleTree by Hilton Brussels City|Café juste devant|50\.85/);
 ownLabel="Café communiqué par le client";
 await form.getByRole("button",{name:"Café juste devant",exact:true}).click();
 assert.equal(await field.inputValue(),"Position actuelle");
 const ownDraft=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-pro:draft:v1:free")));
 assert.equal(ownDraft.placeRefs.from,"cafe-google");assert.doesNotMatch(JSON.stringify(ownDraft),/Café juste devant|50\.85/);
 ownLabel="Institution indiquée par le client";
 await page.evaluate(()=>nearbyResponse={provider:"google-places",placesAvailable:false,streetProvider:"android",elements:[],street:"Rue de la Loi 16, 1000 Bruxelles",streetApproximate:true});
 await position.click();await page.waitForFunction(()=>document.querySelector('#free-ride-form [name=from]').value==="Rue de la Loi 16, 1000 Bruxelles");
 await form.getByText("Adresse à proximité détectée — modifiable.").waitFor();
 assert.equal(await form.getByText("Adresse issue du service de localisation Android").isVisible(),true);
 await field.fill("Rue de la Loi 18, 1000 Bruxelles");assert.equal(await field.inputValue(),"Rue de la Loi 18, 1000 Bruxelles");
 await page.evaluate(()=>nearbyResponse={provider:"google-places",elements:[{tags:{name:"50.85, 4.35"},lat:50.85,lon:4.35}],street:"Rue de la Loi 20, 1000 Bruxelles",streetApproximate:true});
 await position.click();await page.waitForFunction(()=>document.querySelector('#free-ride-form [name=from]').value==="Rue de la Loi 20, 1000 Bruxelles");
 await form.getByText("Adresse à proximité détectée — modifiable.").waitFor();
 assert.equal(await form.getByText("Adresse issue du service de localisation Android").isVisible(),true);
 await page.evaluate(()=>nearbyResponse={provider:"google-places",elements:[],street:"50.85, 4.35"});
 await position.click();await form.getByText("Aucun établissement ni rue identifiable.",{exact:false}).waitFor();
 assert.equal(await field.inputValue(),"Rue de la Loi 20, 1000 Bruxelles");
 await page.evaluate(()=>nearbyResponse={elements:[],street:"Rue de la Loi, 1000 Bruxelles"});
 await position.click();await page.waitForFunction(()=>document.querySelector('#free-ride-form [name=from]').value==="Rue de la Loi, 1000 Bruxelles");
 await page.evaluate(()=>nearbyResponse={elements:[]});
 await position.click();await form.getByText("Aucun établissement ni rue identifiable.",{exact:false}).waitFor();assert.equal(await field.inputValue(),"Rue de la Loi, 1000 Bruxelles");
 await page.evaluate(()=>{fix.accuracy=200;});await position.click();await form.getByText("Position trop imprécise.",{exact:false}).waitFor();assert.equal(await field.inputValue(),"Rue de la Loi, 1000 Bruxelles");
 await page.evaluate(()=>{fix.accuracy=8;nearbyResponse={elements:[],street:"Rue tardive"};window.deferNearby=true;});
 await position.click();await field.fill("Mon départ saisi");await page.evaluate(()=>lateNearby());await page.waitForTimeout(30);assert.equal(await field.inputValue(),"Mon départ saisi");
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-pro:draft:v1:free")).from),"Mon départ saisi");
 await page.evaluate(()=>{window.deferNearby=false;nearbyResponse={elements:[],street:"Rue de la Loi, 1000 Bruxelles"};});
 await position.click();await page.waitForFunction(()=>document.querySelector('#free-ride-form [name=from]').value==="Rue de la Loi, 1000 Bruxelles");
 await form.locator('button[type=submit]').click();assert.ok(await page.locator('#ride').isVisible());
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.at(-1));assert.equal(saved.from,"Rue de la Loi, 1000 Bruxelles");
 await page.evaluate(results=>googleSearchResponse={results,ok:true},placeResults);
 await page.locator("#change-destination").click();await assertSearch(page.locator("#new-destination"),true);
 await page.locator("#destination-cancel").click();
 // A newly selected POI is recorded under our own label and routed via its opaque ID.
 await page.locator("#change-destination").click();
 const destination=page.locator("#new-destination");
 await destination.fill("Central");
 await destination.locator('xpath=following-sibling::div[@data-address-suggestions][1]').locator('[data-place-kind="Institution"]').click();
 await page.locator("#destination-launch").click();
 const routed=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.at(-1));
 assert.equal(routed.to,"Central");
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.savedPlaces||[]),[]);
 assert.equal(routed.placeRefs.to,"institution-google");
 assert.doesNotMatch(JSON.stringify(routed),/Central Institution, Bruxelles|50\.85/);
 assert.deepEqual(await page.evaluate(()=>navCalls.at(-1)),{id:routed.id,placeId:"institution-google"});
 // Rename a selected access, verify local persistence and find it again by its short name.
 await page.locator("#change-destination").click();
 await destination.fill("Central");
 await destination.locator('xpath=following-sibling::div[@data-address-suggestions][1]').locator('[data-place-kind="Institution"]').click();
 ownLabel="Accès Gare du Midi";
 await page.locator('#destination-change [data-personal-place-rename]').click();
 await page.locator('#saved-place-label').fill('Accès Gare du Midi');
 await page.locator('#saved-place-form button[type=submit]').click();
 assert.equal(await destination.inputValue(),"Accès Gare du Midi");
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.savedPlaces.find(row=>row.googleId==="institution-google").label),"Accès Gare du Midi");
 await destination.fill("Accès Gare");
 await destination.locator('xpath=following-sibling::div[@data-address-suggestions][1]').locator('[data-place-source="saved"]').click();
 assert.equal(await destination.inputValue(),"Accès Gare du Midi");
 await page.locator("#destination-launch").click();
 const renamed=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.at(-1));
 assert.equal(renamed.placeRefs.to,"institution-google");
 assert.deepEqual(await page.evaluate(()=>navCalls.at(-1)),{id:renamed.id,placeId:"institution-google"});
 await page.locator("#change-destination").click();
 await destination.fill("Destination saisie personnellement");
 await page.locator("#destination-launch").click();
 const edited=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.at(-1));
 assert.equal(edited.placeRefs?.to,undefined);
 assert.deepEqual(await page.evaluate(()=>navCalls.at(-1)),{id:routed.id,label:"Destination saisie personnellement"});
 await page.reload();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.savedPlaces.find(row=>row.googleId==="institution-google").label),"Accès Gare du Midi");
 assert.deepEqual(errors,[]);console.log("Position actuelle : établissement, rue, échec et saisie manuelle préservée — "+width+" px");
 await context.close();
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});

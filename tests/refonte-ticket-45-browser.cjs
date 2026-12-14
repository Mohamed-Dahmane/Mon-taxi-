"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const core=require("../refonte/clean-core"),create=require("../refonte/course-controller");
const c=create(),gps={latitude:50.8471,longitude:4.3522};
c.saveHotel({id:"std",name:"The Standard",address:"Rue Hôtel 11, Bruxelles"},{id:"hotel-contact",name:"Accueil démo",phone:"+32470000001"});
c.saveHotel({id:"demo",name:"Hôtel Éclat Montagne"});
c.saveSavedPlace({id:"fav-std",hotelId:"std",label:"Porte Standard sur Waze",address:"Rue Hôtel 11, Bruxelles",point:gps});
c.saveSavedPlace({id:"fav-accent",label:"Parking de l’Étoile",address:"Bruxelles",point:{latitude:50.8522,longitude:4.3555}});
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
   window.remote=[];window.route=[];window.keyboardDismissed=0;
   window.reply=(request,ok,results)=>window.dispatchEvent(new CustomEvent("taxi-address",{detail:{token:request.token,provider:"google-places",ok,results}}));
   window.TaxiContacts={
    dismissAddressKeyboard(){keyboardDismissed++;},
    activateCourseBubble(){},syncWazeCourses(){},armWazeArrival(){},
    navigateWaze(){route.push(["text",...arguments]);},
    navigateWazeCoordinates(){route.push(["gps",...arguments]);},
    navigateWazePlace(){throw Error("Quota Google Places épuisé : navigation interdite par ce chemin");}
   };
   window.TaxiLocation={
    requestPosition(){window.dispatchEvent(new CustomEvent("taxi-location",{detail:{latitude:50.85,longitude:4.35,accuracy:4}}));},
    searchAddress(token,query){remote.push({token,query});}
   };
  },c.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const local=(input)=>input.locator("xpath=../div[@data-address-suggestions]");
  const resetHome=async()=>{await p.locator('[data-page=home]').click();};
  await p.goto("http://taxi.test/");
  await p.locator('#home [data-go=free-ride]').click();
  const free=p.locator("#free-ride-form"),fTo=free.locator("[name=to]"),fStar=free.locator("[data-favorite-toggle=to]"),fMenu=local(fTo);
  assert.equal(await free.locator("[name=from]").inputValue(),"Position actuelle");
  assert.equal(await free.locator("input[name=to]").count(),1);
  await fTo.tap();assert.ok(await fTo.evaluate(el=>document.activeElement===el&&!el.readOnly&&el.inputMode==="text"));
  await p.keyboard.type("s");
  assert.equal(await fMenu.locator("[data-place-source]").first().getAttribute("data-place-source"),"saved");
  assert.ok(await fMenu.getByRole("button",{name:/^The Standard/}).isVisible());
  await fTo.fill("tand");
  await p.waitForFunction(()=>remote.some(x=>x.query==="tand"));
  await fMenu.getByRole("button",{name:/^The Standard/}).click();
  const chosen=await fTo.inputValue();
  assert.ok(await fTo.evaluate(el=>document.activeElement!==el));
  assert.equal(await p.evaluate(()=>keyboardDismissed),1);
  await p.evaluate(()=>reply(remote.find(x=>x.query==="tand"),true,[{placeId:"obsolete",label:"Rue Obsolète 5",types:["street_address"]}]));
  assert.equal(await fMenu.locator("button").count(),0);
  assert.equal(await fTo.inputValue(),chosen);
  await fStar.click();assert.equal(await fStar.getAttribute("aria-pressed"),"true");
  await fTo.tap();await fTo.fill("etoile");
  const fm=free.locator(".address-favorites:not([hidden])");
  assert.ok(await fm.getByRole("button",{name:"Parking de l’Étoile"}).isVisible());
  assert.equal(await fm.getByRole("button",{name:"Porte Standard sur Waze"}).count(),0);
  await fTo.fill("elat mont");
  assert.match(await fm.innerText(),/Aucun favori trouvé/);
  await fStar.click();
  await fTo.fill("clat");
  assert.ok(await fMenu.getByRole("button",{name:/Hôtel Éclat Montagne/}).isVisible());
  await fTo.fill("std adresse obsolète");await p.waitForFunction(()=>remote.some(x=>x.query==="std adresse obsolète"));
  await fTo.fill("Rue de la Loi");await p.waitForFunction(()=>remote.some(x=>x.query==="Rue de la Loi"));
  await p.evaluate(()=>{
   reply(remote.find(x=>x.query==="std adresse obsolète"),true,[{placeId:"obsolete",label:"Rue Obsolète 5",types:["street_address"]}]);
   reply(remote.find(x=>x.query==="Rue de la Loi"),true,[{placeId:"exact-place-id",label:"Rue de la Loi 16, Bruxelles",types:["street_address"]}]);
  });
  assert.equal(await fMenu.getByRole("button",{name:/Obsolète/}).count(),0);
  await fMenu.getByRole("button",{name:"Rue de la Loi 16, Bruxelles"}).click();
  await free.locator("button[type=submit]").click();
  const external=(await state()).courses.at(-1);
  assert.equal(external.placeRefs.to,"exact-place-id");
  assert.deepEqual(await p.evaluate(()=>route.at(-1)),["text",external.id,"Rue de la Loi 16, Bruxelles"]);
  await resetHome();
  await p.locator('#home [data-go=reservation]').click();
  const form=p.locator("#reservation form"),departure=form.locator("[name=from]"),destination=form.locator("[name=to]");
  await p.locator('[data-order-kind=direct]').click();
  await p.waitForFunction(()=>document.querySelector("#reservation-from").value==="Position actuelle");
  await departure.fill("stan");
  await p.waitForFunction(()=>remote.some(x=>x.query==="stan"));
  await p.evaluate(()=>reply(remote.find(x=>x.query==="stan"),false,[]));
  await local(departure).getByRole("button",{name:/^The Standard/}).click();
  assert.equal(await form.locator("[name=hotelId]").inputValue(),"std");
  assert.equal(await form.locator("[name=contactId]").inputValue(),"hotel-contact");
  await p.locator('[data-order-kind=reservation]').click();
  await departure.fill("tand");
  await local(departure).getByRole("button",{name:/^The Standard/}).click();
  await destination.fill("Adresse libre 9, Bruxelles");
  await p.locator("#reservation-options-open").click();
  await form.locator("[name=client]").fill("Recherche démo");
  await form.locator("[name=time]").fill("15:15");
  await form.locator("button[type=submit]").click();
  const saved=await state(),ride=saved.courses.at(-1);
  assert.equal(ride.hotelId,"std");
  assert.equal(ride.contactId,"hotel-contact");
  assert.deepEqual(core.parseSavedPlaceRef(ride.placeRefs.from),gps);
  assert.equal(ride.to,"Adresse libre 9, Bruxelles");
  assert.equal(saved.savedPlaces.length,2);
  assert.deepEqual(saved.ledger,[]);
  assert.deepEqual(errors,[]);
  console.log("Ticket 45 : clavier sollicitables, sous-chaînes, accents, filtres, réponses périmées, coordonnées et contacts ; "+width+" px");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

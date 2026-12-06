"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller");

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{
  for(const width of require("./refonte-browser-widths.cjs")){
   const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true,timezoneId:"Europe/Brussels"});
   const fixture=create();
   fixture.saveDirectory("hotels",{id:"doubletree",name:"DoubleTree"});
   fixture.saveDirectory("hotels",{id:"thon",name:"Thon Rogier"});
   fixture.saveDirectory("hotels",{id:"amigo",name:"Hôtel Amigo"});
   for(const [id,name,phone] of [["day","Day","+32470000011"],["night","Night","+32470000012"],["papa","Papa","+32470000013"]]){
    fixture.saveDirectory("contacts",{id,name,hotelId:"doubletree",phone});
   }
   for(const [id,name,phone,category] of [
    ["yassine","TX Van Yassine Bekay","+32470000021","van"],
    ["mohamed","TX Mohamed Nuit","+32470000027","van"],
    ["alex","TX Alexy Hybride","+32470000022","car"],
    ["marc","Marc TX","+32470000023","car"],
    ["apit","TX Calipit","+32470000024","car"],
    ["redouane","Redouane Chicago Back","+32470000025","car"],
    ["seb","Sébastien Dupont","+32470000026","car"]
   ])fixture.saveDirectory("drivers",{id,name,phone,category});
   await context.addInitScript(state=>{
    const key="mon-taxi-android-refonte:v1";
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state}));
    window.TaxiCourseVoice={start:token=>{window.voiceToken=token;}};
    window.smsLinks=[];window.TaxiContacts={navigateWaze:()=>{},activateCourseBubble:()=>{},open:url=>window.smsLinks.push(url)};
   },fixture.snapshot());
   await context.route("**/*",route=>{
    const url=new URL(route.request().url()),file=url.pathname.slice(1)||"interface.html";
    if(url.origin!=="http://taxi.test"||!["interface.html","course-ui.js","clean-core.js","course-controller.js","sumup-course-payment.js"].includes(file))return route.abort();
    return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
   });
   const page=await context.newPage(),errors=[];
   page.on("pageerror",error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date("2026-12-05T11:00:00Z"));
   await page.goto("http://taxi.test/");
   const input=await context.newCDPSession(page);
   async function longPress(selector){
    const button=page.locator(selector);
    await button.scrollIntoViewIfNeeded();
    const box=await button.boundingBox();
    await input.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
    await new Promise(resolve=>setTimeout(resolve,560));
    await input.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   }
   await longPress('#home [data-go=reservation]');
   await page.locator("#reservation-room").fill("999");
   const dictation=page.locator("#reservation-dictate");
   const receive=transcript=>page.evaluate(transcript=>window.dispatchEvent(new CustomEvent("taxi-course-dictation",{detail:{token:window.voiceToken,transcript}})),transcript);
   const fields=names=>Promise.all(names.map(name=>page.locator("#reservation-"+name).inputValue()));
   const courses=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses);
   assert.ok(await dictation.isDisabled());
   await receive("Nous sommes le 5. Demain réservation au double tri à 5h15 un van pour aller à Charleroi. La chambre numéro deux cent quatre. Il y a une commission de 10 euros.");
   assert.deepEqual(await fields(["from","to","date","time","vehicle","commission","room","hotel"]),["DoubleTree","Aéroport de Charleroi","2026-12-06","05:15","van","10","204","doubletree"]);
   assert.deepEqual(await courses(),[]);
   assert.equal(await page.locator("#reservation-contact").inputValue(),"night");

   await dictation.tap();
   await receive("J’ai un aéroport pour demain au double tree pour aller à Charleroi Airport à 4h15 il me fallait un van et c’était pour Yacine comme chauffeur chambre 4015");
   assert.deepEqual(await fields(["from","to","date","time","vehicle","room","driver"]),["DoubleTree","Aéroport de Charleroi","2026-12-06","04:15","van","4015","yassine"]);
   await dictation.tap();
   await receive("C’est pour Monsieur John Payne et la chambre est la 4015 le prix fixe est de 65 euros et la commission est de 10 euros fais d’abord un arrêt à l’hôtel Amigo avant de continuer, tu vois.");
   assert.deepEqual(await fields(["client","room","fixed-price","commission","to","driver"]),["Monsieur John Payne","4015","65,00","10","Aéroport de Charleroi","yassine"]);
   assert.deepEqual(await page.locator("#reservation [data-stop-address]").evaluateAll(inputs=>inputs.map(input=>input.value)),["Hôtel Amigo"]);

   await dictation.tap();
   await receive("Départ DoubleTree destination Charleroi Airport pour le DoubleTree.");
   assert.deepEqual(await fields(["from","to","room","driver"]),["DoubleTree","Aéroport de Charleroi","4015","yassine"]);
   assert.deepEqual(await courses(),[]);

   await dictation.tap();
   await receive("C’est pour Charleroi Airport la 2016.");
   assert.deepEqual(await fields(["to","room"]),["Aéroport de Charleroi","2016"]);
   await dictation.tap();
   await receive("Destination rue de Charleroi 2016");
   assert.deepEqual(await fields(["to","room"]),["rue de Charleroi 2016","2016"]);
   await dictation.tap();
   await receive("C’est pour Charleroi Airport, la 4015 à 4h15.");
   assert.deepEqual(await fields(["to","room","time"]),["Aéroport de Charleroi","4015","04:15"]);
   for(const [phrase,id] of [["c’est Mohamed Nui","mohamed"],["surferciassin","yassine"],["surfeur c’est Yassin","yassine"]]){
    await page.locator("#reservation-driver").selectOption("");
    await dictation.tap();
    await receive(phrase);
    assert.equal(await page.locator("#reservation-driver").inputValue(),id);
    assert.deepEqual(await page.evaluate(()=>window.smsLinks),[]);
   }

   await dictation.tap();
   await receive("Quatorze heures vingt-cinq, commission de douze euros. Deux valises, trois personnes. Aider la cliente. Chambre 305. Client Jean Dupont. Prix fixe 70,50 euros.");
   assert.deepEqual(await fields(["from","time","commission","room","client","fixed-price"]),["DoubleTree","14:25","12","305","Jean Dupont","70,50"]);
   assert.match((await fields(["notes"]))[0],/2 valises.*3 personnes.*Aider la cliente/);
   assert.equal(await page.locator("#reservation-contact").inputValue(),"day");
   for(const phrase of ["Papa est là.","Papa.","Pour Papa, je vais pour aller à Charleroi."]){
    await page.locator("#reservation-contact").selectOption("day");
    await dictation.tap();
    await receive(phrase);
    assert.equal(await page.locator("#reservation-contact").inputValue(),"papa");
    assert.equal(await page.locator("#reservation-to").inputValue(),"Aéroport de Charleroi");
   }

   await dictation.tap();
   await receive(null);
   assert.deepEqual(await fields(["time","commission"]),["14:25","12"]);
   assert.deepEqual(errors,[]);
   await page.locator("#reservation-vehicle").selectOption("car");
   for(const [name,id] of [["Alex","alex"],["T X Alexy hybride","alex"],["Marc","marc"],["Apit","apit"],["Redouane Chicago Bak","redouane"],["Yacine","yassine"]]){
    await page.locator("#reservation details").evaluate(el=>el.open=false);
    await dictation.tap();
    await receive("Et le chauffeur ce sera "+name);
    assert.ok(await page.locator("#reservation-driver").isVisible());
    assert.equal(await page.locator("#reservation-driver").inputValue(),id);
    assert.deepEqual(await page.evaluate(()=>window.smsLinks),[]);
   }
   await dictation.tap();
   await receive("Envoyer un message à Sebastiem");
   assert.equal((await page.evaluate(()=>window.smsLinks)).length,0);
   assert.ok(await page.getByRole("button",{name:"Sébastien Dupont",exact:true}).isVisible());
   await dictation.tap();
   await receive("Envoyer la course à Yacine.");
   const [sms]=await page.evaluate(()=>window.smsLinks);
   assert.match(sms,/^sms:\+32470000021\?body=/);
   assert.match(decodeURIComponent(sms),/Départ : DoubleTree.*Destination : Aéroport de Charleroi.*Chambre : 305.*Prix fixe : 70,50 €/s);
   assert.doesNotMatch(decodeURIComponent(sms),/commission/i);
   assert.deepEqual(await courses(),[]);
   await page.locator("#reservation form button[type=submit]").click();
   const [course]=await courses();
   assert.equal(course.scheduledAt,"2026-12-06T14:25");
   assert.equal(course.commissionCents,1200);
   assert.equal(course.room,"305");
   assert.equal(course.contactId,"papa");
   assert.equal(course.fixedPriceCents,7050);

   await page.locator("#home [data-dictate-reservation]").tap();
   assert.ok(await dictation.isDisabled());
   await receive("Destination Airport BRU en van, dépose.");
   assert.deepEqual(await fields(["from","to","date","time","vehicle","direction","commission"]),["","Aéroport de Bruxelles","","","van","dropoff","15"]);
   assert.match(await page.locator("#status").innerText(),/départ, date, heure/);
   assert.ok(await page.locator("#reservation-fixed-price").isVisible());
   await page.locator("#reservation-commission").fill("18");
   await page.locator("#reservation-vehicle").selectOption("car");
   assert.equal(await page.locator("#reservation-commission").inputValue(),"18");
   await page.locator("#reservation-commission-default").click();
   assert.equal(await page.locator("#reservation-commission").inputValue(),"10");
   await dictation.tap();
   await receive("Donneur d’ordre Donneur test, téléphone du donneur d’ordre +32 470 00 00 99.");
   assert.deepEqual(await fields(["orderer","orderer-phone","phone"]),["Donneur test","+32470000099",""]);
   await page.locator("#reservation form button[type=submit]").click();
   const incomplete=(await courses()).at(-1);
   assert.equal(incomplete.scheduledAt,undefined);
   assert.equal(incomplete.from,"");
   assert.equal(incomplete.commissionCents,1000);
   await page.locator('[data-page=planning]').click();
   await page.locator("#course-list article").filter({hasText:"Donneur test"}).getByRole("button",{name:"Préparer le SMS de commission"}).click();
   assert.match(decodeURIComponent(await page.evaluate(()=>window.smsLinks.at(-1))),/^sms:\+32470000099\?body=Commission · 10 €.*Aéroport de Bruxelles/);
   await page.locator("#planning [data-dictate-reservation]").tap();
   await receive("Destination Aéroport de Charleroi en van, dépose.");
   assert.equal(await page.locator("#reservation-commission").inputValue(),"30");
   await page.locator("#reservation-commission-payment").selectOption("on-site");
   await page.locator("#reservation form button[type=submit]").click();
   await page.locator('[data-page=planning]').click();
   assert.equal(await page.getByText("Réglé sur place",{exact:true}).filter({visible:true}).count(),1);
   await page.locator("[data-page=home]").click();
   await page.locator('#home [data-go=direct]').click();
   await page.locator("#direct-dictate").tap();
   await receive("Départ du Thon Rogier vers Gare Centrale. Prix fixe 35 euros. Pour Papa. Arrêt à Rue Neuve.");
   assert.equal(await page.locator("#direct-from").inputValue(),"Thon Rogier");
   assert.equal(await page.locator("#direct-to").inputValue(),"Gare Centrale");
   assert.equal(await page.locator("#direct-fixed-price").inputValue(),"35,00");
   assert.equal(await page.locator("#direct [data-stop-address]").inputValue(),"Rue Neuve");
   for(const name of ["fixed-price","commission","commission-payment","vehicle","driver"]){
    assert.equal(await page.locator("#direct-"+name).evaluate(field=>field.closest("details")),null);
   }
   await page.locator("#direct-vehicle").selectOption("van");
   await page.locator("#direct-commission-payment").selectOption("on-site");
   await page.locator("#direct form button[type=submit]").click();
   assert.equal((await courses()).at(-1).fixedPriceCents,3500);
   await page.locator('[data-page=planning]').click();
   const directCard=page.locator("#course-list article").filter({hasText:"Gare Centrale"});
   assert.match(await directCard.locator(".course-alert--fixed-price").innerText(),/35,00/);
   assert.match(await directCard.locator(".course-alert--on-site").innerText(),/Réglé sur place/);
   assert.match(await directCard.locator(".course-alert--van").innerText(),/Van/);
   await page.locator('[data-page=home]').click();

   await page.locator('#home [data-go=free-ride]').click();
   await page.locator("#free-dictate").tap();
   await receive("Je suis devant l'hôtel Ton Roger et je vais pour l'aéroport. Prépare-moi un prix de 64,80 euros.");
   const free=page.locator("#free-ride-form");
   assert.equal(await free.locator('[name=from]').inputValue(),"Thon Rogier");
   assert.equal(await free.locator('[name=to]').inputValue(),"l'aéroport");
   assert.equal(await free.locator('[name=fixedPrice]').inputValue(),"64,80");
   assert.equal((await courses()).length,4);
   await free.locator('[name=fixedPrice]').fill("65,00");
   await free.locator("[type=submit]").click();
   assert.equal((await courses()).at(-1).fixedPriceCents,6500);
   assert.ok(await page.locator("#ride").isVisible());
   await page.locator("#ride-amount-open").click();
   assert.equal(await page.locator("#ride-amount-value").inputValue(),"65,00");
   await page.locator('[data-page=home]').click();
   await longPress('#home [data-go=apps]');
   assert.ok(await page.locator("#apps-dictate").isDisabled());
   await receive("Course Bolt. Départ du Thon Rogier vers Gare Centrale. Montant de 64,80 euros.");
   assert.equal(await page.locator("#apps-platform").inputValue(),"bolt");
   assert.equal(await page.locator("#apps-from").inputValue(),"Thon Rogier");
   assert.equal(await page.locator("#apps-to").inputValue(),"Gare Centrale");
   assert.equal(await page.locator("#apps-amount").inputValue(),"64,80");
   const appReceipts=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.appReceipts||[]);
   assert.deepEqual(await appReceipts(),[]);
   await page.locator("#apps-amount").fill("65,00");
   await page.locator("#apps-entry [type=submit]").click();
   const [receipt]=await appReceipts();
   assert.equal(receipt.platform,"bolt");
   assert.equal(receipt.amountCents,6500);
   assert.equal((await courses()).length,5);
   assert.deepEqual(errors,[]);
   await context.close();
   console.log("Dictée des champs, brouillon et enregistrement volontaire : "+width+" px");
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

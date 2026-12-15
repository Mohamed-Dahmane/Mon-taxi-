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
   fixture.saveDirectory("hotels",{id:"deux",name:"Deux Dominicaines"});
   fixture.saveDirectory("contacts",{id:"deux-a",hotelId:"deux",name:"Contact Alpha",phone:"+32470000091"});
   fixture.saveDirectory("contacts",{id:"deux-b",hotelId:"deux",name:"Contact Bravo",phone:"+32470000092"});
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
   const fields=names=>Promise.all(names.map(name=>page.locator("#reservation-"+name).inputValue()));
   const courses=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses);
   const reservation=page.locator("#reservation");
   const openReservation=()=>page.locator("#home [data-go=reservation]").click();
   await openReservation();
   assert.ok(await reservation.isVisible());
   assert.equal(await page.evaluate(()=>window.voiceToken),undefined);
   assert.equal(await reservation.locator("[data-dictate-course]:visible").count(),0);
   assert.equal(await page.locator("[data-dictate-reservation]").count(),0);
   assert.deepEqual(await reservation.locator("form > .reservation-pair").evaluateAll(rows=>rows.map(row=>Array.from(row.querySelectorAll("label[for]"),label=>label.htmlFor))),[
    ["reservation-room","reservation-commission"],["reservation-date","reservation-time"],["reservation-vehicle","reservation-fixed-price"]
   ]);
   assert.equal(await reservation.locator("#reservation-contact-field").evaluate(row=>row.nextElementSibling.id),"reservation-doubletree");
   assert.equal(await reservation.locator("#reservation-doubletree").evaluate(row=>row.nextElementSibling.id),"reservation-options-open");
   assert.equal(await reservation.locator("#reservation-options-open").evaluate(row=>row.nextElementSibling.id),"reservation-options");
   assert.equal(await reservation.locator("#reservation-options #reservation-client").isVisible(),false);
   await page.locator("#reservation-from").fill("DoubleTree");
   await page.locator("#reservation-to").fill("Aéroport de Charleroi");
   await page.locator("#reservation-date").fill("2026-12-06");
   await page.locator("#reservation-time").fill("1425");
   await page.locator("#reservation-room").fill("305");
   if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-client").fill("Jean Dupont");
   await page.locator("#reservation-fixed-price").fill("70,50");
   if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-direction").selectOption("dropoff");
   await page.locator("#reservation-vehicle").selectOption("van");
   assert.deepEqual(await fields(["commission","room","client","fixed-price"]),["20","305","Jean Dupont","70,50"]);
   await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-doubletree-papa").check();
   assert.deepEqual(await courses(),[]);
   await reservation.locator("button[type=submit]").click();
   const [course]=await courses();
   assert.equal(course.scheduledAt,"2026-12-06T14:25");
   assert.equal(course.room,"305");
   assert.equal(course.contactId,"papa");
   assert.equal(course.fixedPriceCents,7050);

   await openReservation();
   await page.locator("#reservation-from").fill("Deux Dominicaines");
   await page.locator("#reservation-to").fill("Aéroport de Bruxelles");
   if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-direction").selectOption("dropoff");
   await page.locator("#reservation-vehicle").selectOption("van");
   assert.deepEqual(await fields(["from","to","date","time","vehicle","direction","commission"]),["Deux Dominicaines","Aéroport de Bruxelles","2026-12-05","","van","dropoff","15"]);
   await page.locator("#reservation-commission").fill("18");
   await page.locator("#reservation-vehicle").selectOption("car");
   assert.equal(await page.locator("#reservation-commission").inputValue(),"18");
   await page.locator("#reservation-commission-default").click();
   assert.equal(await page.locator("#reservation-commission").inputValue(),"10");
   assert.equal(await page.locator("#reservation-options-open").getAttribute("aria-expanded"),"true");
   assert.equal(await page.locator("#reservation-orderer").isVisible(),false,"pas de double saisie d’apporteur pour un hôtel");
   if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-client").fill("Course commission test");
   await reservation.locator("button[type=submit]").click();
   const incomplete=(await courses()).at(-1);
   assert.equal(incomplete.scheduledAt,undefined);
   assert.equal(incomplete.from,"Deux Dominicaines");
   assert.equal(incomplete.commissionCents,1000);
   await page.locator('[data-page=planning]').click();
   const orderCard=page.locator("#course-list article").filter({hasText:"Course commission test"});
   await orderCard.locator("summary").click();
   await orderCard.locator("[data-commission-recipient]").click();
   const recipientPicker=page.getByRole("dialog",{name:"Destinataire du SMS de commission"});
   assert.ok(await recipientPicker.isVisible());
   assert.deepEqual(await page.evaluate(()=>window.smsLinks),[]);
   assert.ok(await recipientPicker.getByRole("button",{name:/Contact Alpha/}).isVisible());
   await recipientPicker.getByRole("button",{name:/Contact Bravo/}).click();
   assert.deepEqual(await page.evaluate(()=>window.smsLinks),[]);
   await orderCard.getByRole("button",{name:"Confirmer et ouvrir Messages"}).click();
   assert.equal(decodeURIComponent(await page.evaluate(()=>window.smsLinks.at(-1))),"sms:+32470000092?body=Deux Dominicaines   10 €");
   assert.equal((await courses()).at(-1).contactId,"deux-b");
   await page.locator("#planning [data-planning-create=reservation]").tap();
   await page.locator("#reservation-to").fill("Aéroport de Charleroi");
   if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-direction").selectOption("dropoff");
   await page.locator("#reservation-vehicle").selectOption("van");
   assert.equal(await page.locator("#reservation-commission").inputValue(),"15");
   if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-commission-payment").check();
   await reservation.locator("button[type=submit]").click();
   await page.locator('[data-page=planning]').click();
   const paidOrder=page.locator("#course-list article").filter({has:page.locator(".course-alert--on-site")});
   assert.equal(await paidOrder.locator(".course-alert--on-site").isVisible(),true);
   await paidOrder.locator("summary").click();
   assert.equal(await paidOrder.locator(".course-alert--on-site").isVisible(),true);
   await page.locator("[data-page=home]").click();
   await page.locator('#home [data-go=reservation]').click();
   await page.locator('[data-order-kind="direct"]').click();
   assert.equal(await reservation.getByRole("button",{name:/dicter|dictée/i}).count(),0);
   await page.locator("#reservation-from").fill("Thon Rogier");
   await page.locator("#reservation-to").fill("Gare Centrale");
   await page.locator("#reservation-fixed-price").fill("35,00");
   await page.locator("#reservation-options-open").click();
   await reservation.getByRole("button",{name:"+ Ajouter un arrêt",exact:true}).click();
   await reservation.locator("[data-stop-address]").fill("Rue Neuve");
   assert.equal(await page.locator("#reservation-from").inputValue(),"Thon Rogier");
   assert.equal(await page.locator("#reservation-to").inputValue(),"Gare Centrale");
   assert.equal(await page.locator("#reservation-fixed-price").inputValue(),"35,00");
   assert.equal(await page.locator("#reservation-options-open").getAttribute("aria-expanded"),"true");
   for(const name of ["commission-payment","driver"]){
    assert.equal(await page.locator("#reservation-"+name).evaluate(field=>field.closest("details")?.id),"reservation-options");
   }
   assert.equal(await page.locator("#reservation [data-stop-address]").inputValue(),"Rue Neuve");
   for(const name of ["fixed-price","commission","vehicle"]){
    assert.equal(await page.locator("#reservation-"+name).evaluate(field=>field.closest("details")),null);
   }
   await page.locator("#reservation-vehicle").selectOption("van");
   if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await page.locator("#reservation-commission-payment").check();
   await page.locator("#reservation form button[type=submit]").click();
   assert.equal((await courses()).at(-1).fixedPriceCents,3500);
   await page.locator('[data-page=planning]').click();
   const directCard=page.locator("#course-list article").filter({hasText:"Gare Centrale"});
   assert.match(await directCard.locator(".course-alert--fixed-price").innerText(),/35,00/);
   assert.match(await directCard.locator(".course-alert--on-site").innerText(),/Payé directement/);
   assert.match(await directCard.locator(".course-alert--van").innerText(),/Van/);
   await page.locator('[data-page=home]').click();

   await page.locator('#home [data-go=free-ride]').click();
   const free=page.locator("#free-ride-form");
   assert.equal(await page.locator("#free-ride").getByRole("button",{name:/dicter|dictée/i}).count(),0);
   await free.locator('[name=from]').fill("Thon Rogier");
   await free.locator('[name=to]').fill("l'aéroport");
   await free.locator('summary').click();
   await free.locator('[name=fixedPrice]').fill("64,80");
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
   assert.equal(await page.evaluate(()=>window.voiceToken),undefined);
   if(!await page.locator("#apps").isVisible())await page.locator('#home [data-go=apps]').click();
   assert.equal(await page.locator("#apps").getByRole("button",{name:/dicter|dictée/i}).count(),0);
   await page.locator('[data-app-platform="bolt"]').click();
   await page.locator("#apps-from").fill("Thon Rogier");
   await page.locator("#apps-to").fill("Gare Centrale");
   await page.locator("#apps-amount").fill("64,80");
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
   console.log("Saisie manuelle sans dictée, brouillon et enregistrement : "+width+" px");
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

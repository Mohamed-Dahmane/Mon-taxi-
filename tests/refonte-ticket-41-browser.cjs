"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const c=create();
c.saveHotel({id:"hotel",name:"The Standard"},{id:"hotel-contact",name:"Contact hôtel",phone:"+32470000001"});
for(const [id,name,phone] of [["alice","TX Alice","+32470000002"],["alex","TX Alex","+32470000003"],["driver","Conducteur Beta","+32470000004"]])
 c.saveDirectory("drivers",{id,name,phone});
const base={kind:"reservation",client:"Course apporteur",from:"The Standard",to:"BRU",hotelId:"hotel",hotelName:"The Standard",contactId:"hotel-contact",contactName:"Contact hôtel",driverIsMe:true,commissionCents:1500,fixedPriceCents:6500,phone:"+32470000999"};
c.plan({id:"test-ride",...base});c.plan({id:"test-receipt",...base,client:"Course reçue"});
c.load("test-receipt");c.start("test-receipt");c.finish("test-receipt");c.cash("test-receipt",6500);
const before=c.snapshot();const receipt=before.courses.find(x=>x.id==="test-receipt");receipt.payment.paidAt="2026-12-09T08:02:00.000Z";before.ledger[0].paidAt=receipt.payment.paidAt;
const unit=create({load:()=>before,save:()=>{}});
unit.editCourse("test-ride",{ordererDriverId:"alice",orderer:"Fake",ordererPhone:"Fake"});
unit.assignDriver("test-ride","driver");const archived=unit.load("test-ride");
assert.deepEqual([archived.driverId,archived.ordererDriverId,archived.orderer,archived.ordererPhone,archived.contactId,archived.phone],["driver","alice","TX Alice","+32470000002","hotel-contact","+32470000999"]);
assert.equal(unit.snapshot().hotels[0].defaultContactId,"hotel-contact");
assert.equal(core.commissionMessage(archived).channel,"sms");
assert.equal(unit.daily(core.paymentDay(archived.loadedAt)).hotelCommission,3000);
assert.deepEqual(core.readBackup(unit.backup()),unit.snapshot());
assert.throws(()=>unit.editCourse("test-ride",{ordererDriverId:"absent"}),/introuvable/);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({isMobile:true,viewport:{width,height:780},hasTouch:true,timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",r=>{const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";if(u.origin!=="http://taxi.test")return r.abort();if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});});
  await ctx.addInitScript(s=>{const k="mon-taxi-android-refonte:v1";if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({version:1,state:s}));window.calls=[];window.TaxiContacts={open:url=>window.calls.push(url)};},before);
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(5500);p.on("pageerror",e=>errors.push(e.message));await p.goto("http://taxi.test/");
  await p.locator('#home [data-go=reservation]').click();
  const options=p.locator("#reservation-options-open");
  assert.ok((await options.boundingBox()).y<780);await options.click();assert.equal(await options.getAttribute("aria-expanded"),"true");
  const opts=async(sel)=>p.locator(sel+" option").evaluateAll(xs=>xs.filter(o=>o.value).map(o=>o.value));
  for(const [section,sel] of [["reservation","#reservation-driver"],["reservation","#reservation-orderer-driver"],["direct","#reservation-driver"]]){
   if(section==="direct")await p.locator('[data-order-kind=direct]').click();
   const lens=p.locator(sel).locator("xpath=following-sibling::button[1]");
   if(await lens.getAttribute("aria-expanded")==="false")await lens.click();
   const search=p.locator(sel).locator("xpath=preceding-sibling::input[1]");
   await search.fill("tX");assert.deepEqual((await opts(sel)).sort(),["alex","alice"]);
   await search.fill("tx ali");assert.deepEqual(await opts(sel),["alice"]);
  }
  await p.locator('[data-page=home]').click();await p.locator('#home [data-go=reservation]').click();
  const date=p.locator("#reservation-date");await date.fill("2026-12-09");assert.equal(await p.locator("#reservation-weekday").textContent(),"mercredi");
  const price=p.locator("#reservation-fixed-price");await price.fill("65");assert.match(await p.locator("#reservation-fixed-indicator").textContent(),/PRIX FIXE.*65,00/);
  await price.fill("");assert.equal(await p.locator("#reservation-fixed-indicator .fixed-price-triangle").count(),0);
  await p.locator('[data-page=planning]').click();
  const card=p.locator("#course-list article").filter({hasText:"Course apporteur"});
  assert.match(await card.locator(".course-alert--fixed-price").textContent(),/PRIX FIXE.*65,00/);
  await card.locator("summary").click();await card.getByRole("button",{name:"Modifier",exact:true}).click();
  await card.locator('select[name=ordererDriverId]').selectOption("alice");await card.getByRole("button",{name:"Enregistrer les modifications"}).click();
  await card.locator("summary").click();await card.getByRole("button",{name:"Attribuer à un chauffeur"}).click();
  const search=card.getByRole("searchbox",{name:"Rechercher un chauffeur"});await search.fill("tx");assert.equal(await card.locator("dialog button[data-driver-service]").count(),2);
  await search.fill("beta");await card.getByRole("button",{name:/Conducteur Beta/}).click();
  await card.locator("summary").click();
  await card.getByRole("button",{name:"Préparer le SMS de commission"}).click();
  assert.match(await p.evaluate(()=>window.calls.at(-2)),/^sms:\+32470000004/);
  assert.match(await p.evaluate(()=>window.calls.at(-1)),/^sms:\+32470000002/);
  assert.equal(await card.getByRole("button",{name:"WhatsApp · Contact hôtel"}).count(),0);
  await p.locator("#menu-toggle").click();await p.locator('#main-menu summary').filter({hasText:"Historique"}).click();await p.locator('#main-menu [data-go=archives]').click();
  await p.locator("#archive-list article").filter({hasText:"Course reçue"}).getByRole("button",{name:"Justificatif de paiement"}).click();
  assert.match(await p.locator("#receipt-date").textContent(),/Wednesday09\/12\/202609:02/);
  assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await ctx.close();
  console.log("Ticket 41 : apporteur et chauffeur séparés, SMS, recherche, prix fixe et reçu : "+width+" px OK");
 }}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

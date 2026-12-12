"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{
  for(const width of require("./refonte-browser-widths.cjs")){
   const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true,timezoneId:"Europe/Brussels"});
   await context.route("**/*",route=>{
    const url=new URL(route.request().url()),file=url.pathname.slice(1)||"interface.html";
    if(url.origin!=="http://taxi.test"||!["interface.html","course-ui.js","clean-core.js","course-controller.js","sumup-course-payment.js"].includes(file))return route.abort();
    return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
   });
   await context.addInitScript(()=>localStorage.setItem("mon-taxi-pro:draft:v1:direct",JSON.stringify({from:"Départ ancien",to:"Arrivée ancienne"})));
   const page=await context.newPage(),errors=[];
   page.on("pageerror",error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date("2026-12-05T11:00:00Z"));
   await page.goto("http://taxi.test/");
   const open=async kind=>{
    await page.locator('#home [data-go="reservation"]').click();
    await page.locator(`[data-order-kind="${kind}"]`).click();
   };
   const courses=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")||"null")?.state.courses||[]);
   const date=page.locator("#reservation-date");
   const choose=async value=>{
    await date.fill(value);
    assert.equal(await date.inputValue(),value);
   };
   const pReloadWithDraft=async()=>{await page.reload();await open("direct");};
   const submit=kind=>page.locator("#reservation"+' form button[type=submit]').click();
   async function fill(kind,origin,time){
    await page.locator("#reservation"+"-from").fill(origin);
    await page.locator("#reservation"+"-to").fill("Gare fictive");
    const field=page.locator("#reservation"+"-time");
    assert.equal(await field.getAttribute("inputmode"),"numeric");
    await field.fill(time);
   }

   async function checkFieldSpacing(kind){
    const options=page.locator("#reservation-options-open");
    await options.click();
    const contact=page.locator("#reservation"+"-contact");
    const contactRow=contact.locator("..");
    assert.equal(await contactRow.locator("select").count(),1,"un seul sélecteur de contact");
    assert.equal(await contactRow.locator("input[type=checkbox]").count(),1,"la case apporteur est à côté du contact");
    const commission=await page.locator("#reservation"+"-commission").boundingBox();
    const payment=await page.locator("#reservation"+"-commission-payment").boundingBox();
    assert.ok(commission&&payment);
    assert.ok(commission.y+commission.height<=payment.y,"Commission et paiement direct, dans deux groupes distincts");
    const direction=await page.locator("#reservation"+"-direction").boundingBox();
    const vehicle=await page.locator("#reservation"+"-vehicle").boundingBox();
    const fixedPrice=await page.locator("#reservation-fixed-price").boundingBox();
    assert.ok(direction&&vehicle&&fixedPrice&&fixedPrice.x>=vehicle.x+vehicle.width+8&&vehicle.y+vehicle.height<=direction.y);
    await options.click();
   }
   await open("reservation");
   await checkFieldSpacing("reservation");
   assert.equal(await date.inputValue(),"2026-12-05");
   const onSite=page.locator("#reservation-commission-payment");
   assert.equal(await onSite.isVisible(),false);
   assert.equal(await onSite.isChecked(),false);
   await page.locator("#reservation-options-open").click();
   await onSite.check();
   assert.equal(await page.locator("#reservation-date-open").count(),0);
   const price=page.locator("#reservation-fixed-price");
   assert.equal(await price.getAttribute("inputmode"),"decimal");
   assert.equal(await price.getAttribute("data-money"),null);
   await page.locator("#reservation-options-open").click();
   assert.equal(await page.getByRole("combobox",{name:"Destinations fréquentes"}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Reprendre l’ancien brouillon direct"}).count(),0);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-pro:draft:v1:direct")).from),"Départ ancien");
   const destination=page.locator("#reservation-to");
   for(const station of ["Gare du Midi","Gare du Nord","Gare Centrale"]){
    await destination.fill("gare");
    await page.locator("#reservation [data-address-suggestions]").getByRole("button",{name:station,exact:true}).click();
    assert.equal(await destination.inputValue(),station);
   }
   await choose("2026-12-10");
   assert.deepEqual(await courses(),[]);
   await fill("reservation","Hôtel fictif","715");
   await submit("reservation");
   assert.equal((await courses())[0].commissionPaidOnSite,true);
   await open("direct");
   assert.equal(await onSite.isChecked(),false);
   await checkFieldSpacing("direct");
   assert.equal(await date.inputValue(),"2026-12-05");
   await choose("2027-01-02");
   await fill("direct","Départ fictif","2499");
   await submit("direct");
   assert.equal((await courses()).length,1);
   await page.locator("#reservation-time").fill("0715");
   await submit("direct");
   await open("direct");
   await fill("direct","Course immédiate fictive","");
   await submit("direct");
   assert.deepEqual((await courses()).map(c=>[c.kind,c.scheduledAt,c.directScheduled]),[
    ["reservation","2026-12-10T07:15",undefined],
    ["direct","2027-01-02T07:15",true],
    ["direct","2026-12-05T12:00",false]
   ]);
   await open("reservation");
   assert.equal(await date.inputValue(),"2026-12-05");
   assert.equal(await date.getAttribute("min"),null);
   await fill("reservation","Départ de nuit","315");
   assert.equal(await date.inputValue(),"2026-12-06","date ajustée dès la saisie");
   assert.match(await page.locator("#reservation-weekday").innerText(),/Demain/);
   await submit("reservation");
   assert.equal((await courses()).at(-1).scheduledAt,"2026-12-06T03:15");
   assert.match(await page.locator("#status").innerText(),/demain à 03:15/);
   await open("direct");
   await fill("direct","Départ de nuit","0315");
   await submit("direct");
   assert.equal((await courses()).at(-1).scheduledAt,"2026-12-06T03:15");
   await open("direct");
   await fill("direct","Départ cet après-midi","1515");
   await submit("direct");
   assert.equal((await courses()).at(-1).scheduledAt,"2026-12-05T15:15");
   await page.clock.setFixedTime(new Date("2026-12-05T20:10:00Z"));
   await open("reservation");
   await fill("reservation","Réservation rétroactive","650");
   assert.equal(await date.inputValue(),"2026-12-06");
   await choose("2026-12-05");
   await page.locator("#reservation-time").fill("0655");
   assert.equal(await date.inputValue(),"2026-12-05","le choix explicite prime");
   await submit("reservation");
   assert.equal((await courses()).at(-1).scheduledAt,"2026-12-05T06:55");
   await open("direct");
   await fill("direct","Direct rétroactif","0650");
   assert.equal(await date.inputValue(),"2026-12-06");
   await choose("2026-12-04");
   await pReloadWithDraft();
   assert.equal(await date.inputValue(),"2026-12-04","la date passée reste après réouverture");
   await submit("direct");
   assert.equal((await courses()).at(-1).scheduledAt,"2026-12-04T06:50");
   assert.deepEqual(errors,[]);
   console.log("Calendrier et heures de réservation / Direct : "+width+" px OK");
   await context.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

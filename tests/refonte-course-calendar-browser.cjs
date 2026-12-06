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
   const page=await context.newPage(),errors=[];
   page.on("pageerror",error=>errors.push(error.message));
   await page.clock.setFixedTime(new Date("2026-12-05T11:00:00Z"));
   await page.goto("http://taxi.test/");
   const open=async kind=>{
    await page.locator('#home [data-go="reservation"]').click();
    await page.locator(`[data-order-kind="${kind}"]`).click();
   };
   const courses=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")||"null")?.state.courses||[]);
   const calendar=page.locator("#course-calendar");
   const choose=async(kind,label,value)=>{
    await page.locator("#reservation"+"-date-open").tap();
    assert.ok(await calendar.isVisible());
    await calendar.getByRole("button",{name:label,exact:true}).click();
    assert.equal(await calendar.isVisible(),false);
    assert.equal(await page.locator("#reservation"+"-date").inputValue(),value);
   };
   const submit=kind=>page.locator("#reservation"+' form button[type=submit]').click();
   async function fill(kind,origin,time){
    await page.locator("#reservation"+"-from").fill(origin);
    await page.locator("#reservation"+"-to").fill("Gare fictive");
    const field=page.locator("#reservation"+"-time");
    assert.equal(await field.getAttribute("inputmode"),"numeric");
    await field.fill(time);
   }

   async function checkFieldSpacing(kind){
    const options=page.locator("#reservation"+" form > details");
    await options.locator("summary").click();
    const contact=page.locator("#reservation"+"-contact");
    assert.equal(await contact.locator("..").locator("input,select").count(),1);
    const commission=await page.locator("#reservation"+"-commission").boundingBox();
    const payment=await page.locator("#reservation"+"-commission-payment").boundingBox();
    assert.ok(commission&&payment);
    assert.ok(commission.y>payment.y+payment.height);
    const direction=await page.locator("#reservation"+"-direction").boundingBox();
    const vehicle=await page.locator("#reservation"+"-vehicle").boundingBox();
    assert.ok(direction&&vehicle&&vehicle.x>=direction.x+direction.width+8);
    await options.locator("summary").click();
   }
   await open("reservation");
   await checkFieldSpacing("reservation");
   await choose("reservation","jeudi 10 décembre 2026","2026-12-10");
   assert.deepEqual(await courses(),[]);
   await fill("reservation","Hôtel fictif","715");
   await submit("reservation");
   await open("direct");
   await checkFieldSpacing("direct");
   await page.locator("#reservation-date-open").tap();
   await calendar.getByRole("button",{name:"Mois suivant"}).click();
   assert.equal(await calendar.locator("#course-calendar-month").innerText(),"janvier 2027");
   assert.equal(await calendar.locator("#course-calendar-days button").count(),31);
   await calendar.getByRole("button",{name:"samedi 2 janvier 2027",exact:true}).click();
   assert.equal(await page.locator("#reservation-date").inputValue(),"2027-01-02");
   assert.equal(await calendar.isVisible(),false);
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
   await page.locator("#reservation-date-open").tap();
   assert.ok(await calendar.getByRole("button",{name:"vendredi 4 décembre 2026",exact:true}).isDisabled());
   await calendar.getByRole("button",{name:"samedi 5 décembre 2026",exact:true}).click();
   await fill("reservation","Départ de nuit","315");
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
   await open("reservation");
   await fill("reservation","Brouillon périmé","1500");
   await page.locator("#reservation-date").evaluate(field=>{field.value="2026-12-04";});
   await submit("reservation");
   assert.equal((await courses()).length,6);
   assert.match(await page.locator("#status").innerText(),/date à venir/);
   assert.deepEqual(errors,[]);
   console.log("Calendrier et heures de réservation / Direct : "+width+" px OK");
   await context.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

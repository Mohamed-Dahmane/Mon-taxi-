"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),assert=require("node:assert/strict");
const create=require("../refonte/course-controller");
const c=create();
for(const [id,kind] of [["reservation","reservation"],["direct","direct"]])c.plan({id,kind,from:"Départ "+id,to:"Destination "+id,driverIsMe:id==="reservation",driverName:id==="reservation"?"Moi":"Autre",date:id==="reservation"?"2026-12-05":"2026-12-06",commissionCents:0,...(id==="reservation"?{time:"14:05",vehicle:"van",fixedPriceCents:6500,commissionPaidOnSite:true}:{}),room:id==="reservation"?"204":""});
(async()=>{const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
try{for(const width of require("./refonte-browser-widths.cjs")){
const context=await browser.newContext({isMobile:true,viewport:{width,height:780},colorScheme:width===320?"dark":"light",hasTouch:true});
await context.route("**/*",r=>{const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";if(file==="app/mercedes-foreground.webp"&&u.origin==="http://taxi.test")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});if(u.origin!=="http://taxi.test"||!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});});
await context.addInitScript(state=>{localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state}));window.calls=[];window.active=null;window.soundCalls=0;window.TaxiPaymentSound={play:()=>soundCalls++};window.legs=[];window.TaxiContacts={armWazeArrival:(courseId,arrivalLeg)=>legs.push({courseId,arrivalLeg}),activateCourseBubble:id=>{active=id;},navigateWaze:(id,address)=>calls.push([id,address]),syncWazeCourses:raw=>{if(active&&!JSON.parse(raw).includes(active))active=null;},ackWazeReturn:()=>{}};window.TaxiReceipt={previewPdf:(token)=>window.dispatchEvent(new CustomEvent("taxi-receipt-preview",{detail:{token,png:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVJkAAAAASUVORK5CYII="}})),confirmPng:(token)=>window.dispatchEvent(new CustomEvent("taxi-receipt-confirmation",{detail:{token,saved:true}}))};window.returnBubble=()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:{courseId:active}}));},c.snapshot());
const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));await page.clock.setFixedTime(new Date("2026-12-05T12:00:00Z"));await page.goto("http://taxi.test/");
const headerLogo=page.locator("#taxi-header-logo");
await headerLogo.waitFor();assert.equal(await headerLogo.evaluate(e=>e.complete&&e.naturalWidth>0&&e.naturalHeight>0),true);
assert.equal(await headerLogo.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.width===36&&r.height===36}),true);
assert.ok(await page.locator("#taxi-header-clock").innerText());
assert.equal(await headerLogo.getAttribute("src"),"app/mercedes-foreground.webp");
const sound=page.locator("#taxi-confirmation-sounds"),slash=sound.locator(".taxi-bell-slash");
assert.equal(await sound.getAttribute("aria-pressed"),"true");assert.equal(await slash.isVisible(),false);
assert.ok(await page.evaluate(()=>{const logo=document.querySelector("#taxi-header-logo").getBoundingClientRect(),bell=document.querySelector("#taxi-confirmation-sounds").getBoundingClientRect(),clock=document.querySelector("#taxi-header-clock").getBoundingClientRect(),menu=document.querySelector("#menu-toggle").getBoundingClientRect();return logo.bottom<=clock.top&&clock.bottom<=bell.top&&bell.left>=clock.left&&bell.right<=clock.right&&bell.width>=48&&bell.height>=48&&clock.right<=innerWidth&&menu.right<=innerWidth;}));
await sound.click();assert.equal(await sound.getAttribute("aria-pressed"),"false");assert.equal(await slash.isVisible(),true);
assert.equal(await page.evaluate(()=>localStorage.getItem("taxiQuietSounds")),"off");
await page.reload();assert.equal(await sound.getAttribute("aria-pressed"),"false");assert.equal(await slash.isVisible(),true);
await sound.click();assert.equal(await sound.getAttribute("aria-pressed"),"true");assert.equal(await slash.isVisible(),false);
assert.equal(await page.evaluate(()=>localStorage.getItem("taxiQuietSounds")),"on");
await page.locator('[data-page=planning]').click();
const waze=page.locator('[data-planning-waze=reservation]');
assert.equal(await page.locator('[data-planning-waze=direct]').isVisible(),true);
assert.equal(await page.locator('#course-list details[open]').count(),0);
assert.equal(await page.locator("#planning-date").innerText(),"Aujourd’hui · 05/12/2026");
assert.equal(await page.locator("#planning-today").innerText(),"1");
assert.equal(await page.locator("#planning-total").innerText(),"2");
const todayCard=page.locator("#course-list article[data-planning-today]");
assert.equal(await todayCard.count(),1);
assert.equal(await page.locator("#planning-date").isVisible(),false,"la date courante n’est plus répétée");
assert.equal(await page.locator("#planning .planning-counts").isVisible(),false,"les compteurs ne sont affichés qu’en navigation");
assert.match(await page.locator('.nav [data-page="planning"]').getAttribute("aria-label"),/2 au total, 1 aujourd’hui/);
assert.match(await page.locator("#taxi-header-clock").innerText(),/05\/12\/2026/);
assert.ok(await page.evaluate(()=>{
 const box=id=>document.getElementById(id).getBoundingClientRect();
 const bell=box("taxi-confirmation-sounds"),clock=box("taxi-header-clock"),menu=box("menu-toggle");
 return [bell,menu].every(r=>r.height>=48&&r.width>=48&&r.right<=innerWidth)&&clock.right<=bell.left&&bell.right<=menu.left;
}));
// Compare both densities in the same viewport and font engine. Fixed pixel limits
// would reject a legitimate second text line on runners that use different fonts.
const density=await todayCard.evaluate(card=>{
 const styles=document.getElementById("planning-density-style").sheet;
 const repeated=document.querySelectorAll("#planning-date,#planning .planning-counts");
 const bounds=()=>({card:card.getBoundingClientRect().height,header:document.querySelector("header").getBoundingClientRect().height});
 const compact=bounds();
 try{
  styles.disabled=true;
  repeated.forEach(node=>node.hidden=false);
  return {compact,before:bounds()};
 }finally{
  styles.disabled=false;repeated.forEach(node=>node.hidden=true);
 }
});
assert.ok(density.before.card-density.compact.card>=18,JSON.stringify(density));
assert.ok(density.before.header-density.compact.header>=12,JSON.stringify(density));

assert.equal(await todayCard.locator(".course-card-kind").innerText(),"Réservation");
assert.equal(await page.locator('#course-list [data-course-kind="direct"] .course-card-kind').innerText(),"Course directe");
assert.ok(await page.locator("#course-list").evaluate(list=>{
 const [first,second]=list.querySelectorAll("article");
 const colors=["time","origin","destination","room"].map(field=>getComputedStyle(list.querySelector("[data-planning-today]").querySelector(".course-card-"+field)).color);
 return getComputedStyle(first).backgroundColor!==getComputedStyle(second).backgroundColor&&new Set(colors).size===colors.length;
}));
assert.equal(await todayCard.locator("summary .course-card-time").innerText(),"14:05");
assert.match(await todayCard.locator("summary").innerText(),/Départ reservation[\s\S]*Destination reservation/);
assert.equal(await waze.isVisible(),false);
const room=todayCard.locator("summary .course-card-room");
assert.ok(await room.isVisible());
assert.equal(await room.innerText(),"Chambre 204");
const alerts=todayCard.locator("summary .course-alerts");
for(const [kind,text] of [["van","Van"],["fixed-price","PRIX FIXE"],["on-site","Payé directement"]]){
 assert.ok(await alerts.locator(".course-alert--"+kind).isVisible());
 assert.ok((await alerts.locator(".course-alert--"+kind).innerText()).includes(text));
}
assert.equal(await alerts.locator(".course-alert--fixed-price strong").innerText(),"PRIX FIXE");
assert.ok(await alerts.locator(".fixed-price-triangle").isVisible());
assert.ok(await todayCard.locator("summary").evaluate(summary=>{
 const time=summary.querySelector(".course-card-time");
 const route=summary.querySelector(".course-card-route");
 const room=summary.querySelector(".course-card-room");
 const date=summary.querySelector(".course-card-schedule");
 const timeBox=time.getBoundingClientRect(),routeBox=route.getBoundingClientRect();
 const roomBox=room.getBoundingClientRect(),dateBox=date.getBoundingClientRect();
 return Math.abs(timeBox.top-routeBox.top)<2&&timeBox.right<=routeBox.left&&
  roomBox.top>=routeBox.bottom&&roomBox.bottom<=dateBox.top&&
  parseFloat(getComputedStyle(time).fontSize)>=26&&parseFloat(getComputedStyle(room).fontSize)>=21;
}));
assert.equal(await page.locator('#course-list article:not([data-planning-today]) .course-card-route').getByText(/Chambre/).count(),0);
await todayCard.locator("summary").click();
assert.ok(await room.isVisible());
assert.equal(await room.innerText(),"Chambre 204");
assert.equal(await todayCard.locator(".course-card-schedule").innerText(),"Aujourd’hui · 05/12/2026");
assert.ok(await waze.isVisible());
assert.equal(await waze.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height>=48}),true);
await waze.click();
assert.deepEqual(await page.evaluate(()=>calls),[["reservation","Départ reservation"]]);
assert.equal(await page.locator('#ride').isVisible(),true);
await page.locator('[data-page=home]').click();assert.equal(await page.evaluate(()=>active),"reservation");
// Simulate a Fold configuration change and the Android resume event while the course is active.
await page.setViewportSize({width:width<560?840:320,height:780});
await page.evaluate(()=>window.dispatchEvent(new Event("taxi-native-resume")));
assert.equal(await page.evaluate(()=>active),"reservation");
await page.setViewportSize({width,height:780});
await page.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs[0]})));
assert.equal(await page.locator('#ride').isVisible(),true);
assert.equal(await page.locator('#ride-next').innerText(),"Charger");
await page.locator('#ride-next').click();await page.locator('#ride-next').click();
assert.deepEqual(await page.evaluate(()=>calls),[["reservation","Départ reservation"],["reservation","Destination reservation"]]);
await page.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs[0]})));
assert.equal(await page.locator('#payment').isVisible(),false,"Un signal de prise en charge ancien ne termine pas le trajet.");
await page.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs[1]})));
assert.equal(await page.locator('#ride-amount').isVisible(),true);
assert.equal(await page.locator('#ride-amount-finish').innerText(),"Terminer la course");
assert.equal(await page.evaluate(()=>active),"reservation");
const arrivalState=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
assert.equal((await arrivalState()).courses.find(x=>x.id==="reservation").status,"in_progress");
await page.evaluate(()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:legs[1]})));
assert.equal(await page.locator('#payment').isVisible(),false);
assert.equal((await arrivalState()).ledger.length,0);
await page.locator('#ride-amount-finish').click();
assert.equal(await page.locator('#payment').isVisible(),true);
assert.equal((await arrivalState()).courses.find(x=>x.id==="reservation").status,"awaiting_payment");
await page.locator('#amount').fill('25,00');await page.locator('#finish-unpaid').click();assert.equal(await page.evaluate(()=>active),null);
assert.equal(await page.locator('[data-planning-waze=reservation]').count(),0);
await page.locator('[data-planning-waze=direct]').click();await page.evaluate(()=>returnBubble());
await page.locator('#ride-confirm-loaded').click();await page.locator('#ride-next').click();await page.locator('#ride-next').click();await page.locator('#ride-next').click();await page.locator('#ride-amount-finish').click();
await page.locator('#amount').fill('30,00');await page.locator('#pay-cash').click();assert.equal(await page.evaluate(()=>soundCalls),1);
await page.locator('#receipt-confirm-preview').click();
assert.equal(await page.evaluate(()=>active),"direct");
await page.locator('#receipt-email').click();
let kb=page.locator('.receipt-keyboard');const key=k=>kb.locator('button[data-receipt-key='+JSON.stringify(k)+']');
const layout=()=>kb.locator('.receipt-keyboard-row').nth(1).innerText();
assert.match(await layout(),/^q\s*w\s*e\s*r\s*t\s*y/);
await key('🌐').click();assert.match(await layout(),/^a\s*z\s*e\s*r\s*t\s*y/);
await key('🌐').click();assert.match(await layout(),/^q\s*w\s*e\s*r\s*t\s*y/);
for(const k of ['q','@','a','.','b'])await key(k).click();
assert.equal(await page.locator('#receipt-email').inputValue(),'q@a.b');
assert.ok(await page.locator('#receipt-email').evaluate(e=>e.getBoundingClientRect().height>=80));
await key('Terminé').click();
await page.locator('#receipt-tab-phone').click();await page.locator('#receipt-phone').click();
for(const k of ['+','3','2','4','7','0','⌫','1'])await key(k).click();
assert.equal(await page.locator('#receipt-phone').inputValue(),'+32471');
assert.ok(await page.locator('#receipt-phone').evaluate(e=>e.getBoundingClientRect().height>=80));
assert.ok(await kb.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
await key('Terminé').click();
await page.evaluate(()=>returnBubble());assert.equal(await page.locator('#receipt-phone').inputValue(),'+32471');
await page.locator('#receipt-close-course').click();assert.equal(await page.evaluate(()=>active),null);
await page.locator('[data-page=home]').click();await page.locator('[data-go=free-ride]').click();await page.locator('#free-ride-form button[type=submit]').click();
const freeId=await page.evaluate(()=>active);assert.ok(freeId);assert.equal(await page.locator('#ride').isVisible(),true);
await page.locator('[data-page=home]').click();assert.equal(await page.evaluate(()=>active),freeId);await page.evaluate(()=>returnBubble());
await page.locator('#ride-next').click();assert.equal(await page.locator('#payment').isVisible(),true);
await page.locator('#amount').fill('0,00');await page.locator('#finish-unpaid').click();assert.equal(await page.evaluate(()=>active),null);
const freeState=await page.evaluate(id=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.find(c=>c.id===id),freeId);
assert.equal(freeState.unpaidExplicit,true);assert.equal(freeState.paymentDraftCents,0);
// The same payment success must remain silent with the bell crossed.
await sound.click();assert.equal(await sound.getAttribute("aria-pressed"),"false");
await page.locator('[data-page=home]').click();await page.locator('[data-go=free-ride]').click();await page.locator('#free-ride-form button[type=submit]').click();
await page.locator('#ride-next').click();await page.locator('#amount').fill('12,00');await page.locator('#pay-cash').click();assert.equal(await page.evaluate(()=>soundCalls),1);
await page.locator('#receipt-close-course').click();assert.equal(await page.evaluate(()=>active),null);
assert.deepEqual(errors,[]);console.log("Planning Waze et cycle du bouton flottant simulé : "+width+" px");
await context.close();
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});

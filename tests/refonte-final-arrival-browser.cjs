"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),assert=require("node:assert/strict");
const create=require("../refonte/course-controller");
const c=create();
c.plan({id:"reservation",kind:"reservation",from:"Départ",to:"Destination",driverIsMe:true,driverName:"Moi",commissionCents:0,stops:["Arrêt"]});
(async()=>{const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
try{for(const width of require("./refonte-browser-widths.cjs")){
const context=await browser.newContext({viewport:{width,height:780},hasTouch:true,isMobile:true});
await context.route("**/*",r=>{const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";if(file==="app/mercedes-foreground.webp"&&u.origin==="http://taxi.test")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});if(u.origin!=="http://taxi.test"||!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});});
await context.addInitScript(state=>{localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state}));window.calls=[];window.watches=[];window.acks=[];window.TaxiLocation={watchFinalArrival:(key,address,place)=>watches.push({key,address,place}),syncFinalArrival:()=>{},requestFinalArrival:()=>{},ackFinalArrival:key=>acks.push(key),checkArrival:()=>{}};window.active=null;window.soundCalls=0;window.TaxiPaymentSound={play:()=>soundCalls++};window.TaxiContacts={activateCourseBubble:id=>{active=id;},navigateWaze:(id,address)=>calls.push([id,address]),syncWazeCourses:raw=>{if(active&&!JSON.parse(raw).includes(active))active=null;},ackWazeReturn:()=>{}};window.TaxiReceipt={previewPdf:(token)=>window.dispatchEvent(new CustomEvent("taxi-receipt-preview",{detail:{token,png:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVJkAAAAASUVORK5CYII="}})),confirmPng:(token)=>window.dispatchEvent(new CustomEvent("taxi-receipt-confirmation",{detail:{token,saved:true}}))};window.returnBubble=()=>window.dispatchEvent(new CustomEvent("taxi-return-active-course",{detail:{courseId:active}}));},c.snapshot());
const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto("http://taxi.test/");
assert.equal(await page.locator(".notice").count(),0);
assert.equal(await page.getByText("Version de test locale",{exact:false}).count(),0);
assert.equal(await page.getByText("Connexion Gmail",{exact:true}).count(),1);
assert.equal(await page.getByText("Confirme uniquement après réception des espèces.",{exact:true}).count(),1);
await page.locator('[data-page=planning]').click();
await page.locator('[data-planning-waze=reservation]').click();
await page.evaluate(()=>returnBubble());
await page.locator('#ride-next').click();await page.locator('#ride-next').click();
assert.equal(await page.locator('#ride').isVisible(),true);
assert.equal(await page.evaluate(()=>watches.length),0,"Aucun suivi final pendant un arrêt intermédiaire");
const fire=(key,distance=15,accuracy=8)=>page.evaluate(d=>window.dispatchEvent(new CustomEvent("taxi-final-arrival",{detail:d})),{key,distance,accuracy});
await fire(JSON.stringify(["reservation",0,0,0,"Destination",null]));
assert.equal(await page.locator('#ride').isVisible(),true);
await page.locator('#ride-next').click(); // validation manuelle de l'arrêt
assert.equal(await page.evaluate(()=>watches.length),1);
const oldKey=await page.evaluate(()=>watches[0].key);
await fire(oldKey,16,8);assert.equal(await page.locator('#ride').isVisible(),true);
await fire(oldKey,15,16);assert.equal(await page.locator('#ride').isVisible(),true);
await fire("obsolete");assert.equal(await page.locator('#ride').isVisible(),true);
await page.locator('[data-page=home]').click(); 
await fire(oldKey);assert.equal(await page.locator('#payment').isVisible(),true);
const course=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.find(c=>c.id==="reservation"));
assert.equal((await course()).status,"awaiting_payment");assert.ok(!(await course()).payment);
await fire(oldKey);assert.equal((await course()).status,"awaiting_payment");
assert.deepEqual(errors,[]);await context.close();console.log("Arrivée finale sans encaissement ni clôture automatique : "+width+" px");
}}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});

"use strict";
const {chromium}=require("playwright");
const fs=require("node:fs"),assert=require("node:assert/strict");
const manifest=fs.readFileSync("app/src/main/AndroidManifest.xml","utf8");
const mainActivity=manifest.match(/<activity\b[^>]*android:name="be\.montaxi\.gestion\.MainActivity"[^>]*>/)?.[0];
assert.ok(mainActivity);
assert.match(mainActivity,/android:screenOrientation="portrait"/);
assert.match(mainActivity,/android:configChanges="orientation\|screenSize\|smallestScreenSize\|screenLayout(?:\|keyboardHidden)?"/);
assert.match(manifest,/android:allowBackup="false"/);
const assets=["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"];
async function createPage(browser,width,height){
 const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true});
 await context.route("**/*",r=>{
  const u=new URL(r.request().url()),file=u.pathname.slice(1)||"interface.html";
  if(u.origin!=="http://taxi.test")return r.abort();
  if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
  if(!assets.includes(file))return r.abort();
  return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
 });
 await context.addInitScript(()=>{
  window.active=null;
  window.TaxiContacts={activateCourseBubble:id=>{window.active=id},syncWazeCourses:raw=>{if(window.active&&!JSON.parse(raw).includes(window.active))window.active=null;}};
 });
 const page=await context.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://taxi.test/");
 await page.locator("#home").waitFor();
 return {page,context,errors};
}
async function widthIs(page,width){
 await page.waitForFunction(w=>Math.abs(document.body.getBoundingClientRect().width-w)<1,width);
 const geometry=await page.evaluate(()=>{
  const r=document.body.getBoundingClientRect();
  return {left:r.left,right:innerWidth-r.right,overflow:document.documentElement.scrollWidth>innerWidth};
 });
 assert.ok(Math.abs(geometry.left-geometry.right)<1,"Écran centré");
 assert.equal(geometry.overflow,false,"Pas de défilement horizontal");
}
async function metrics(page,selector){
 return page.locator(selector).evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {width:r.width,height:r.height,font:s.fontSize,columns:s.gridTemplateColumns};});
}
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{
  const {page,context,errors}=await createPage(browser,360,780);
  await widthIs(page,360);
  const actions=await metrics(page,"#home .actions");
  const touch=await context.newCDPSession(page);
  const swipe=async(screen,left)=>{
   await page.evaluate(()=>window.scrollTo(0,0));
   const box=await page.locator("#"+screen).boundingBox(),y=Math.round(box.y+12);
   const from=left?263:75,to=left?75:263;
   await touch.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:from,y}]});
   await touch.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:to,y}]});
   await touch.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  };
  for(const left of [false,true]){
   await swipe("home",left);
   await page.locator("#planning").waitFor();
   await swipe("planning",left);
   await page.locator("#home").waitFor();
  }
  const receipts=await page.locator("#home-receipts").innerText();
  const fuel=page.locator("#home-fuel-form");
  await fuel.locator('[name="amount"]').fill("35,20");
  await fuel.getByRole("button",{name:"Ajouter le carburant"}).click();
  await fuel.locator('[name="fuelPayment"]').selectOption("other");
  await fuel.locator('[name="amount"]').fill("12,30");
  await fuel.getByRole("button",{name:"Ajouter le carburant"}).click();
  const miscellaneous=page.locator("#home-misc-form");
  await miscellaneous.locator('[name="nature"]').fill("Parking");
  await miscellaneous.locator('[name="amount"]').fill("5,00");
  await miscellaneous.getByRole("button",{name:"Ajouter la dépense"}).click();
  const entries=await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.expenseRows);
  assert.deepEqual(entries.map(row=>[row.label,row.amountCents,row.monthlyOnly]),[
   ["Carburant · Carte diesel",3520,true],["Carburant · Hors carte diesel",1230,true],["Parking",500,true]
  ]);
  assert.equal(await page.locator("#home-receipts").innerText(),receipts);
  assert.match(await page.locator("#home-month-costs").innerText(),/52,50/);
  assert.match(await page.locator("#home-month-profit").innerText(),/[-−]52,50/);
  assert.equal(await page.locator("#home-month-average").innerText(),"—");
  assert.equal(await page.locator("#home-month-days").innerText(),"0 jour travaillé");
  await page.locator('[data-go="reservation"]').click();
  const client=page.locator("#reservation-client"),destination=page.locator("#reservation-to");
  if(await page.locator("#reservation-options-open").getAttribute("aria-expanded")==="false")await page.locator("#reservation-options-open").click();
   await client.fill("Client fictif");
  await destination.fill("Rue du Test 12");
  await destination.focus();
  const fieldMetrics=await metrics(page,"#reservation-to"),nav=await metrics(page,".nav");
  await page.setViewportSize({width:840,height:780});
  await widthIs(page,360);
  assert.deepEqual(await metrics(page,".nav"),nav);
  assert.deepEqual(await metrics(page,"#reservation-to"),fieldMetrics);
  assert.equal(await client.inputValue(),"Client fictif");
  assert.equal(await destination.inputValue(),"Rue du Test 12");
  assert.equal(await destination.evaluate(e=>e===document.activeElement),true);
  assert.equal(await page.locator("#reservation").isVisible(),true);
  await page.setViewportSize({width:840,height:440});
  await widthIs(page,360);
  assert.equal(await destination.inputValue(),"Rue du Test 12");
  await page.setViewportSize({width:360,height:780});
  await widthIs(page,360);
  assert.equal(await destination.inputValue(),"Rue du Test 12");
  await page.locator('[data-page="home"]').click();
  assert.deepEqual(await metrics(page,"#home .actions"),actions);
  await page.locator('[data-go="free-ride"]').click();
  await page.locator('#free-ride-form button[type=submit]').click();
  const courseId=await page.evaluate(()=>window.active);
  assert.ok(courseId);
  await page.locator("#ride-next").click();
  await page.locator("#payment").waitFor();
  await page.locator("#amount").fill("25,00");
  const amountMetrics=await metrics(page,"#amount");
  await page.setViewportSize({width:840,height:780});
  await widthIs(page,360);
  await page.evaluate(()=>window.dispatchEvent(new Event("taxi-native-resume")));
  assert.equal(await page.evaluate(()=>window.active),courseId);
  assert.equal(await page.locator("#payment").isVisible(),true);
  assert.equal(await page.locator("#amount").inputValue(),"25,00");
  assert.deepEqual(await metrics(page,"#amount"),amountMetrics);
  await page.setViewportSize({width:360,height:780});
  await widthIs(page,360);
  assert.equal(await page.locator("#amount").inputValue(),"25,00");
  assert.deepEqual(errors,[]);
  await context.close();
  // One narrow-screen geometry check, not a repeated business-flow test.
  const narrow=await createPage(browser,320,640);
  await widthIs(narrow.page,320);
  assert.equal((await metrics(narrow.page,"#home .overview")).columns.split(" ").length,1);
  assert.deepEqual(narrow.errors,[]);
  await narrow.context.close();
  // A direct launch on the unfolded screen uses the neutral phone-width limit.
  const wide=await createPage(browser,840,780);
  await widthIs(wide.page,412);
  assert.equal((await metrics(wide.page,".nav")).columns.split(" ").length,2);
  assert.deepEqual(wide.errors,[]);
  await wide.context.close();
  console.log("Portrait : largeur conservée, brouillon, course et paiement actifs, clavier et écran large contrôlés.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

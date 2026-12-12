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
 const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,colorScheme:'dark',locale:'fr-BE'});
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
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try {
 for(const width of require("./refonte-browser-widths.cjs")){
  const {page,context,errors}=await createPage(browser,width,780);
  await page.locator('[data-go="reservation"]').click();
  page.setDefaultTimeout(4500);
  const options=page.locator('#reservation-options-open');
  const from=page.locator('#reservation-from'), to=page.locator('#reservation-to');
  const client=page.locator('#reservation-client');
  const save=page.locator('#reservation button[type=submit]');
  const check=async()=>page.evaluate(()=>{
   const bounds=id=>{const el=document.querySelector(id),r=el.getBoundingClientRect();return [r.x,r.y+scrollY,r.width,r.height]};
   return {body:document.body.scrollWidth, viewport:innerWidth, height:innerHeight, save:bounds('#reservation button[type=submit]'), gps:bounds('#reservation-location'), options:bounds('#reservation-options-open'), from:bounds('#reservation-from'), to:bounds('#reservation-to'), header:bounds('header')};
  });
  assert.equal(await options.getAttribute('aria-expanded'),'false');
  assert.equal(await client.isVisible(),false);
  console.log(width,'blank',await check());
  await page.locator('#reservation-hotel-search').click();
  page.setDefaultTimeout(4500);
  assert.equal(await from.evaluate(el=>el===document.activeElement),true);
  const address='Rue du Marché aux Herbes 104, Bruxelles';
  await from.fill(address);await from.blur();
  await to.fill('Gare du Midi');await to.blur();
  await page.locator('#reservation-room').fill('0204');
  await page.locator('#reservation-time').fill('0715');
  await page.locator('#reservation-date').fill('2026-12-14');
  await page.locator('#reservation-from').focus();
  await from.blur();
  await page.evaluate(()=>window.scrollTo(0,0));
  const result=await check();
  assert.equal(result.body,result.viewport);
  assert.ok(result.gps[2]>=48&&result.gps[3]>=48);
  assert.ok(result.from[1]+result.from[3]<=result.to[1]);
  assert.equal(await from.inputValue(),address);
  assert.equal(await page.locator('#reservation-from ~ .reservation-address-text').textContent(),address);
  assert.ok(result.save[1]+result.save[3]<=780);console.log(width,'long',result);
  await page.setViewportSize({width,height:440});await save.scrollIntoViewIfNeeded();assert.equal(await save.isVisible(),true);
  await page.setViewportSize({width,height:780});
  await options.click();await client.fill('Client fictif');
  await options.click();assert.equal(await client.inputValue(),'Client fictif');
  await page.locator('[data-order-kind="direct"]').click();
  assert.equal(await from.inputValue(),address);
  assert.deepEqual(errors,[]);
  await context.close();
 }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

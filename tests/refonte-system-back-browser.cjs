"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller");

const native=fs.readFileSync("app/src/main/java/be/montaxi/gestion/MainActivity.java","utf8");
const manifest=fs.readFileSync("app/src/main/AndroidManifest.xml","utf8");
assert.match(manifest,/<activity android:name="be.montaxi.gestion.MainActivity" android:enableOnBackInvokedCallback="true"/);
assert.match(native,/androidBackCallback=this::handleSystemBack;\s*getOnBackInvokedDispatcher\(\)\.registerOnBackInvokedCallback/);
assert.match(native,/onBackPressed\(\)\{handleSystemBack\(\);\}/);
assert.match(native,/taxiSystemNavigateBack\(true\)[\s\S]*?if\(!"\\"launcher\\"".equals\(result\)[\s\S]*?return;\s*Intent home=new Intent\(Intent.ACTION_MAIN\).addCategory\(Intent.CATEGORY_HOME\)/);

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{
  for(const width of require("./refonte-browser-widths.cjs")){
   const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true});
   const fixture=create();
   fixture.saveDirectory("drivers",{id:"fictif",name:"Chauffeur fictif",phone:"+32470000001"});
   await context.addInitScript(state=>{
    const key="mon-taxi-android-refonte:v1";
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state}));
   },fixture.snapshot());
   await context.route("**/*",route=>{
    const url=new URL(route.request().url()),file=url.pathname.slice(1)||"interface.html";
    if(url.origin!=="http://taxi.test"||!["interface.html","course-ui.js","clean-core.js","course-controller.js","sumup-course-payment.js"].includes(file))return route.abort();
    return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
   });
   const page=await context.newPage(),errors=[];
   page.on("pageerror",error=>errors.push(error.message));
   await page.goto("http://taxi.test/");
   const back=()=>page.evaluate(()=>window.taxiSystemNavigateBack(true));
   async function onScreen(id){assert.ok(await page.locator("#"+id).isVisible(),id);}
   await page.locator('[data-page=planning]').click();
   await page.locator('[data-planning-create=reservation]').click();
   await page.locator("#reservation-date-open").tap();
   assert.ok(await page.locator("#course-calendar").isVisible());
   assert.equal(await back(),true);
   assert.equal(await page.locator("#course-calendar").isVisible(),false);
   await onScreen("reservation");
   await page.locator("#reservation-room").fill("204");
   assert.equal(await back(),true);
   await onScreen("planning");
   assert.equal(await back(),true);
   await onScreen("home");
   assert.equal(await back(),"launcher");
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-pro:draft:v1:reservation")).room),"204");

   await page.locator("#menu-toggle").click();
   assert.equal(await back(),true);
   assert.equal(await page.locator("#main-menu").isVisible(),false);
   await page.locator("#menu-toggle").click();
   await page.locator('#main-menu [data-jump=drivers-sort]').click();
   await page.locator('#drivers-list [data-dir-id=fictif]').click();
   await onScreen("directory-detail");
   assert.equal(await back(),true);
   await onScreen("drivers-list");
   assert.equal(await back(),true);
   await onScreen("home");
   assert.equal(await back(),"launcher");
   assert.deepEqual(errors,[]);
   console.log("Retour système : formulaire, planning, répertoire et demande d’accueil Samsung à "+width+" px");
   await context.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

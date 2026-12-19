"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),{execFileSync}=require("node:child_process");
const previousRelease="2707bcd5b3642527cd712fc598d99b6e5607682c";
const previous=path=>execFileSync("git",["show",previousRelease+":"+path],{encoding:"utf8",maxBuffer:10*1024*1024});
const json=value=>JSON.parse(JSON.stringify(value));
const old=vm.createContext({});
old.window=old;
for(const file of ["clean-core.js","sumup-course-payment.js","course-controller.js"])vm.runInContext(previous("refonte/"+file),old,{filename:"2208/"+file});
const core=require("../refonte/clean-core"),create=require("../refonte/course-controller");
let oldDisk=null;
const oldStorage={load:()=>oldDisk&&json(oldDisk),save:s=>{oldDisk=json(s);}};
const c=old.createTaxiCourseController(oldStorage);
c.saveDirectory("hotels",{id:"hotel-test",name:"Hôtel fictif"});
c.saveDirectory("contacts",{id:"contact-test",hotelId:"hotel-test",name:"Contact fictif",phone:"+32470000001"});
c.saveDirectory("drivers",{id:"driver-test",name:"Chauffeur fictif",phone:"+32470000002",nativeId:"fictif"});
c.setReceiptProfile({driverNumber:"TEST-2208",enabled:true,strokes:[[[10,20],[30,40]]]});
const day=core.paymentDay(new Date().toISOString()),month=day.slice(0,7);
c.setDay(day,{cash:7000,appli:4200,commission:1000,fuel:1200,expense:700,invoiceHt:10000});
c.setFixed(month,3000);
c.saveFreeCommission({id:"commission-test",day,amountCents:500,paidByMe:true,beneficiary:"Fictif"});
const plan=id=>c.plan({id,kind:"reservation",from:"Hôtel fictif",to:"Destination fictive",date:day,time:"12:00",scheduledAt:day+"T12:00",client:"Client "+id,hotelId:"hotel-test",contactId:"contact-test",driverIsMe:true,commissionCents:1000});
const ready=id=>{plan(id);c.load(id);c.start(id);c.finish(id);};
ready("cash");c.cash("cash",5000);c.refund("cash",day,500);
ready("card");c.beginSumUp("card",6500,"test-card");c.receiveSumUp("card",{attemptId:"test-card",status:"success",transactionCode:"TEST-TX",amountCents:6500,currency:"EUR"});
ready("deferred");c.savePaymentDraft("deferred",3500,true);
plan("planned");plan("loaded");c.load("loaded");
plan("active");c.load("active");c.start("active");c.setStops("active",["Arrêt fictif"]);
plan("trash");c.removeCourse("trash");
const backup=c.backup(),beforeBackup=json(c.snapshot());
// Les trois nouvelles colonnes TIP ne changent aucune colonne comptable antérieure.
function assertLegacyAccounting(actual,prior){
 const {paidCourseGross,tips,courseFareGross,...legacy}=actual;
 assert.deepEqual(legacy,prior);assert.equal(tips,0);assert.equal(courseFareGross,paidCourseGross);
}
const restored=create();restored.restore(backup);assert.deepEqual(restored.snapshot(),beforeBackup);
assertLegacyAccounting(restored.daily(day),json(c.daily(day)));assertLegacyAccounting(restored.monthly(month),json(c.monthly(month)));
ready("pending");c.beginSumUp("pending",3000,"test-pending");
const before=json(c.snapshot()),daily=json(c.daily(day)),monthly=json(c.monthly(month));
let disk=json(oldDisk),writes=0;
const storage={load:()=>json(disk),save:s=>{disk=json(s);writes++;}};
let upgraded=create(storage);
assert.deepEqual(upgraded.snapshot(),before);
assert.equal(writes,0,"L'ouverture de la nouvelle version ne doit rien réécrire.");
assertLegacyAccounting(upgraded.daily(day),daily);assertLegacyAccounting(upgraded.monthly(month),monthly);
assert.throws(()=>upgraded.cash("pending",3000));assert.equal(writes,0);
upgraded.receiveSumUp("pending",{attemptId:"test-pending",status:"success",transactionCode:"TEST-PENDING-TX",amountCents:3000,currency:"EUR"});
upgraded=create(storage);assert.equal(upgraded.snapshot().ledger.filter(p=>p.courseId==="pending").length,1);
assert.throws(()=>upgraded.receiveSumUp("pending",{attemptId:"test-pending",status:"success",transactionCode:"TEST-PENDING-TX",amountCents:3000,currency:"EUR"}));
assert.deepEqual(upgraded.snapshot().ledger.filter(p=>p.courseId!=="pending"),before.ledger);
for(const id of ["zero-cash","zero-card"]){upgraded.startFree({id,from:"Départ fictif",to:""});upgraded.finish(id);upgraded.savePaymentDraft(id,0,true);assert.equal(upgraded.snapshot().courses.find(x=>x.id===id).paymentDraftCents,0);}
upgraded=create(storage);
upgraded.cash("zero-cash",1200);
upgraded.beginSumUp("zero-card",1400,"zero-card-attempt");
upgraded.receiveSumUp("zero-card",{attemptId:"zero-card-attempt",status:"success",transactionCode:"ZERO-CARD-TX",amountCents:1400,currency:"EUR"});
upgraded=create(storage);
for(const id of ["zero-cash","zero-card"]){assert.equal(upgraded.snapshot().courses.find(x=>x.id===id).status,"archived");assert.equal(upgraded.snapshot().ledger.filter(p=>p.courseId===id).length,1);}
assert.deepEqual(core.readBackup(upgraded.backup()),upgraded.snapshot());
// Preserve the app identity and the actual production WebView storage origin.
const oldGradle=previous("app/build.gradle"),newGradle=fs.readFileSync("app/build.gradle","utf8"),oldNative=previous("app/src/main/java/be/montaxi/gestion/MainActivity.java"),native=fs.readFileSync("app/src/main/java/be/montaxi/gestion/MainActivity.java","utf8"),oldUI=previous("refonte/course-ui.js"),ui=fs.readFileSync("refonte/course-ui.js","utf8");
for(const gradle of [oldGradle,newGradle])assert.match(gradle,/applicationId 'be\.montaxi\.pro'/);
for(const source of [oldNative,native]){assert.match(source,/LOCAL_APP_URL="file:\/\/\/android_asset\/index\.html"/);assert.match(source,/setDomStorageEnabled\(true\)/);}
for(const source of [oldUI,ui]){assert.match(source,/storeKey="mon-taxi-android-refonte:v1"/);assert.match(source,/mon-taxi-pro:draft:v1:/);assert.match(source,/taxiQuietSounds/);}
const release=fs.readFileSync(".github/workflows/android-apk.yml","utf8");
assert.match(release,/TAXI_INSTALLED_SIGNING_CERT_SHA256/);
assert.match(release,/test "\$actual" = "\$expected"/);
const previousVersion=Number(oldGradle.match(/versionCode\s+(\d+)/)?.[1]);
const nextVersion=Number(newGradle.match(/versionCode\s+(\d+)/)?.[1]);
assert.equal(previousVersion,2208);
assert.ok(Number.isSafeInteger(nextVersion)&&nextVersion>previousVersion,"Le code version doit permettre une mise à jour Android de 2208.");
const validationBranch=nextVersion===2305?"validation/mon-taxi-pro-2305":nextVersion===2304?"validation/mon-taxi-pro-2304":nextVersion===2303?"validation/mon-taxi-pro-2303":nextVersion===2302?"validation/mon-taxi-pro-2302":nextVersion===2301?"validation/mon-taxi-pro-2301":nextVersion===2300?"validation/mon-taxi-pro-2300":nextVersion===2299?"validation/mon-taxi-pro-2299":nextVersion===2298?"validation/mon-taxi-pro-2298":nextVersion===2297?"validation/mon-taxi-pro-2297":nextVersion===2296?"validation/mon-taxi-pro-2296":nextVersion===2295?"validation/mon-taxi-pro-2295":nextVersion===2294?"validation/mon-taxi-pro-2294":nextVersion===2293?"validation/mon-taxi-pro-2293":nextVersion===2292?"validation/mon-taxi-pro-2292":nextVersion===2291?"feature/montant-arrivee-2291":nextVersion===2290?"feature/brouillon-sms-2290":nextVersion===2289?"feature/libelles-lieux-waze-2289":nextVersion===2288?"feature/sms-commission-2288":nextVersion===2287?"feature/planning-dates-attribution-2287":nextVersion===2286?"feature/appel-client-2286":nextVersion===2285?"feature/planning-hotels-2285":nextVersion===2284?"feature/repertoire-hotels-2284":nextVersion===2283?"feature/commissions-corbeille-2283":nextVersion===2282?"feature/sons-et-libelles-2282":nextVersion===2281?"feature/reservation-prise-en-charge-2281":nextVersion===2280?"feature/cloture-sans-encaissement-2280":nextVersion===2279?"feature/paiement-simple-2279":nextVersion===2278?"feature/recu-sans-mention-2278":nextVersion===2277?"feature/numeros-recus-2277":nextVersion===2276?"feature/recu-transport-taxi-2276":nextVersion===2275?"feature/recu-transport-taxi-2275":nextVersion===2274?"feature/beneficiaire-commission-2274":nextVersion===2273?"feature/tarif-bru-arrivee-2273":nextVersion===2272?"feature/parcours-course-2272":nextVersion===2271?"feature/hotels-pseudos-contacts-2271":nextVersion===2270?"feature/selection-repertoire-2270":nextVersion===2269?"feature/adresses-waze-contacts-2269":nextVersion===2268?"feature/mes-lieux-chauffeurs-2268":nextVersion===2267?"feature/ticket-44-final-2267":nextVersion===2266?"feature/mes-lieux-waze-2266":nextVersion===2265?"feature/ticket-43-mes-lieux":nextVersion===2264?"fix/pro-2263-adaptive-arrival-gps":[2246,2247,2248].includes(nextVersion)?"codex/reservations-vocales":[2244,2245].includes(nextVersion)?"codex/pro-2243-contacts-sons-dictee":[2234,2235,2236,2237,2238,2239,2240,2241,2242,2243].includes(nextVersion)?"prepare/pro-2234-remasterisation":nextVersion===2232?"fix/pro-2232-compact-keyboard":[2230,2231].includes(nextVersion)?"fix/mon-taxi-pro-2230-sumup":nextVersion===2227?"release/mon-taxi-pro-2227":nextVersion===2226?"fix/2226-sumup-retry":nextVersion===2225?"fix/2225-arrival-selected-access":nextVersion===2220?"fix/pro-2220-sumup-link-settings":nextVersion===2221?"fix/pro-2221-sumup-journal-recovery":[2222,2223,2224].includes(nextVersion)?"fix/pro-2222-sumup-reconciliation":`release/mon-taxi-pro-${nextVersion}`;
const activeWorkflow=[2233,2234,2235,2236,2237,2238,2239,2240,2241,2242,2243,2244,2245,2246,2247,2248,2249,2250,2251,2252,2253,2254,2255,2256,2257,2258,2259,2260,2261,2262,2263,2264,2265,2266,2267,2268,2269,2270,2271,2272,2273,2274,2275,2276,2277,2278,2279,2280,2281,2282,2283,2284,2285,2286,2287,2288,2289,2290,2291,2292,2293,2294,2295,2296,2297,2298,2299,2300,2301,2302,2303,2304,2305].includes(nextVersion)?fs.readFileSync(`.github/workflows/android-apk-${nextVersion}-validation.yml`,"utf8"):[2230,2231,2232].includes(nextVersion)?fs.readFileSync(".github/workflows/android-apk-2229-validation.yml","utf8"):[2225,2226,2227,2228,2229].includes(nextVersion)?fs.readFileSync(`.github/workflows/android-apk-${nextVersion}-validation.yml`,"utf8"):nextVersion===2220?fs.readFileSync('.github/workflows/android-apk-validation.yml','utf8'):nextVersion===2221?fs.readFileSync('.github/workflows/android-apk-2221-validation.yml','utf8'):[2222,2223,2224].includes(nextVersion)?fs.readFileSync('.github/workflows/android-apk-2223-validation.yml','utf8'):release;
assert.ok(activeWorkflow.includes(`if: github.ref_name == '${validationBranch}'`),"Seule la branche prévue pour la nouvelle version doit compiler.");
assert.ok(activeWorkflow.includes(`versionCode='${nextVersion}'`),"L'APK produite doit être vérifiée avant publication.");
assert.match(release,/workflow_dispatch:/);
assert.match(release,/PLACES_VERIFIED/);
console.log("2208 → branche de préparation : données, sauvegarde, historique, corbeille, répertoire, comptabilité, signature, paiement en attente et encaissement différé à 0 € validés (données fictives).");

if(process.argv.includes("--browser"))(async()=>{
 const {chromium}=require("playwright");
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),headless:true,args:["--no-sandbox"]});
 const files=["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"];
 const oldFiles=Object.fromEntries(files.map(f=>[f,previous("refonte/"+f)]));
 const key="mon-taxi-android-refonte:v1",draftKey="mon-taxi-pro:draft:v1:reservation";
 const draft={date:day,time:"13:35",from:"Départ brouillon 2208",to:"Destination brouillon 2208",stops:["Arrêt brouillon"]};
 const original={version:1,state:before};
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const context=await browser.newContext({viewport:{width,height:780},hasTouch:true,isMobile:true});
  let upgradedUI=false;
  await context.route("**/*",r=>{
   const url=new URL(r.request().url()),file=url.pathname.slice(1)||"interface.html";
   if(url.origin!=="http://upgrade.test")return r.abort();
   if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!files.includes(file))return r.abort();
   return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:upgradedUI?fs.readFileSync("refonte/"+file):oldFiles[file]});
  });
  await context.addInitScript(({key,draftKey,original,draft})=>{
   if(!localStorage.getItem(key)){
    localStorage.setItem(key,JSON.stringify(original));localStorage.setItem(draftKey,JSON.stringify(draft));localStorage.setItem("taxiQuietSounds","off");
   }
  },{key,draftKey,original,draft});
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://upgrade.test/");
  const initialSounds=page.locator("#taxi-confirmation-sounds");
  const pressed=await initialSounds.getAttribute("aria-pressed");
  assert.equal(pressed===null?await initialSounds.isChecked():pressed==="true",false);
  await page.locator('[data-go=reservation]:not([data-jump])').click();
  assert.equal(await page.locator("#reservation-time").inputValue(),draft.time);
  assert.equal(await page.locator('#reservation [name=from]').inputValue(),draft.from);
  assert.equal(await page.locator("#reservation [data-stop-address]").inputValue(),draft.stops[0]);
  const beforeUpgrade=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.deepEqual(beforeUpgrade,original);
  upgradedUI=true;await page.reload();
  assert.equal(await page.locator("#taxi-confirmation-sounds").getAttribute("aria-pressed"),"false");
  assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),beforeUpgrade);
  await page.locator('[data-go=reservation]:not([data-jump])').click();
  assert.equal(await page.locator("#reservation-time").inputValue(),draft.time);
  assert.equal(await page.locator('#reservation [name=from]').inputValue(),draft.from);
  assert.equal(await page.locator("#reservation [data-stop-address]").inputValue(),draft.stops[0]);
  await page.locator("[data-page=planning]").click();
  await page.locator("#course-list [data-compact-reservation] summary").click();
  for(const id of ["planned","loaded","active","pending"])assert.equal(await page.locator('#course-list [data-course="'+id+'"]').isVisible(),true);
  await page.locator("#menu-toggle").click();if(!(await page.locator("#main-menu [data-go=archives]").isVisible()))await page.locator("#main-menu summary").filter({hasText:"Historique"}).click();await page.locator("#main-menu [data-go=archives]").click();
  for(const id of ["cash","card"])assert.equal(await page.locator('#archive-list [data-receipt-course="'+id+'"]').isVisible(),true);
  assert.equal(await page.locator('#archive-list [data-course="deferred"]').isVisible(),true);
  assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),beforeUpgrade);
  assert.deepEqual(errors,[]);
  console.log("Reprise réelle du stockage navigateur 2208, brouillon, son et historique : "+width+" px");
  await context.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),app=create();
app.saveDirectory("drivers",{id:"driver-demo",name:"Chauffeur témoin",phone:"+32470000001"});
for(const [id,date,kind] of [["jour","2026-12-31","reservation"],["lendemain","2027-01-01","reservation"],["plus-tard","2027-01-02","direct"],["aucune","","reservation"]]){
 app.plan({id,date,kind,client:"Démo "+id,from:"Rue "+id,to:"Gare Centrale",time:date?"07:50":"",directScheduled:kind==="direct",driverIsMe:true,commissionPaidOnSite:true});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs"))for(const colorScheme of ["dark","light"]){
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width,height:780},timezoneId:"Europe/Brussels",colorScheme});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s})),app.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.clock.setFixedTime(new Date("2026-12-31T17:00:00Z"));await p.goto("http://taxi.test/");await p.locator('[data-page="planning"]').click();
  const card=id=>p.locator("#course-list article").filter({hasText:"Rue "+id});
  const date=id=>card(id).locator(".course-card-schedule");
  assert.equal(await p.locator("#planning-date").innerText(),"Aujourd’hui · 31/12/2026");
  assert.equal(await date("jour").innerText(),"Aujourd’hui · 31/12/2026");
  assert.equal(await date("lendemain").innerText(),"Demain · Vendredi · 01/01/2027");
  assert.equal(await date("plus-tard").innerText(),"Samedi · 02/01/2027");
  assert.equal(await date("aucune").innerText(),"Date à préciser");
  assert.equal(await date("lendemain").getAttribute("datetime"),"2027-01-01");
  assert.ok(await date("lendemain").evaluate(e=>{const r=e.getBoundingClientRect();return parseFloat(getComputedStyle(e).fontSize)>=17&&r.left>=0&&r.right<=innerWidth;}));
  const pending=card("lendemain"),color=()=>pending.evaluate(e=>getComputedStyle(e).backgroundColor);
  const old=await color();
  await pending.locator("summary").click();
  const assign=pending.getByRole("button",{name:"Attribuer à un chauffeur",exact:true});
  const palette=locator=>locator.evaluate(el=>{const style=getComputedStyle(el);return [style.backgroundColor,style.color];});
  const assignPalette=await palette(assign);
  assert.deepEqual(assignPalette,["rgb(255, 211, 158)","rgb(39, 26, 16)"]);
  assert.ok(await assign.evaluate(e=>{
   const r=e.getBoundingClientRect();
   const expanded=e.closest(".reservation-card-expanded"),group=e.closest(".planning-quick-actions");
   return r.height>=48&&r.left>=0&&r.right<=innerWidth&&expanded.firstElementChild===group&&
    [...group.querySelectorAll("button")].map(b=>b.textContent).join("|")==="Naviguer vers la prise en charge|Attribuer à un chauffeur|Déjà sur place|Ouvrir la course";
  }));
  const before=await p.evaluate(()=>localStorage.getItem("mon-taxi-android-refonte:v1"));
  await assign.click();
  await pending.getByRole("button",{name:"Annuler l’attribution"}).click();
  assert.equal(await p.evaluate(()=>localStorage.getItem("mon-taxi-android-refonte:v1")),before);
  await assign.click();
  await pending.getByRole("button",{name:/^Chauffeur témoin/}).click();
  assert.notEqual(await color(),old);
  assert.equal(await pending.locator("details").evaluate(e=>e.open),false);
  const badge=pending.locator(".course-assignment-alert");
  assert.ok(await badge.isVisible());
  assert.deepEqual(await palette(badge),assignPalette);
  assert.match(await badge.innerText(),/Attribué à Chauffeur témoin[\s\S]*Chargement à confirmer/);
  assert.equal(await badge.evaluate(e=>getComputedStyle(e).animationName),"none");
  await pending.locator("summary").click();
  await pending.getByRole("button",{name:"Chargé par Chauffeur témoin",exact:true}).click();
  assert.equal(await pending.count(),0);
  assert.equal(await p.locator("#course-list .course-assignment-alert").count(),0);
  const entry=await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses.find(x=>x.id==="lendemain"));
  assert.equal(entry.status,"archived");assert.equal(entry.driverId,"driver-demo");assert.ok(entry.chargedByOtherAt);
  assert.deepEqual(errors,[]);
  console.log("Planning : aujourd’hui/demain/jour daté, alerte non clignotante et retrait à la confirmation · "+width+" px / "+colorScheme);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

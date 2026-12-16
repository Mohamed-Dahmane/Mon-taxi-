"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const c=create(),quai="Quai de Hembeek",midi="Gare du Midi",phone="+32470000970",van="Tx Van Mohamed 70";
c.saveHotel({id:"double-tree",name:"DoubleTree",address:"Rue Gineste 3"});
c.saveHotel({id:"standard",name:"The Standard Hotel",address:"Boulevard du Roi Albert II 30"});
c.saveDirectory("drivers",{id:"almost",name:"Mohamed 70",phone:"+32470000971"});
c.saveDirectory("drivers",{id:"exact",name:van,phone});
const s=c.snapshot();
s.savedPlaces=[{id:"midi-pin",label:midi,address:"https://waze.com/ul?h=u1515wbn1"}];
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width,height:780},timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",r=>{
   const url=new URL(r.request().url()),file=url.pathname.slice(1)||"interface.html";
   if(url.origin!=="http://taxi.test")return r.abort();
   if(file==="app/mercedes-foreground.webp")return r.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return r.abort();
   return r.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   const key="mon-taxi-android-refonte:v1";
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state:s}));
   window.calls=[];
   window.TaxiContacts={open:url=>calls.push(url)};
  },s);
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.clock.setFixedTime(new Date("2026-12-16T05:30:00Z"));
  const state=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const home=()=>p.locator('[data-page="home"]').click(),planning=()=>p.locator('[data-page="planning"]').click();
  const open=async()=>{await home();await p.locator('#home [data-go="reservation"]').click();};
  const form=p.locator("#reservation form"),to=p.locator("#reservation-to"),from=p.locator("#reservation-from"),amount=p.locator("#reservation-commission");
  const savedMidi=async()=>{
   await to.fill("Gare du Mi");
   await form.locator('[data-address-suggestions] button[data-place-source="saved"]').getByRole("button",{name:midi,exact:true}).or(form.locator('[data-address-suggestions] button[data-place-source="saved"]').filter({hasText:midi})).click();
   assert.equal(await to.inputValue(),midi);
  };
  const submit=async()=>{
   await form.locator('[name=time]').fill("0830");
   await form.evaluate(f=>f.requestSubmit());
   return (await state()).courses.at(-1);
  };
  await p.goto("http://taxi.test/");
  for(const name of ["DoubleTree","The Standard Hotel"]){
   await open();await from.fill(name);await to.fill("Airport BRU");assert.equal(await amount.inputValue(),"10");
   await savedMidi();assert.equal(await amount.inputValue(),"");
   const course=await submit();
   assert.equal(course.commissionCents,0);assert.equal(course.to,midi);
   assert.ok(core.parseSavedPlaceRef(course.placeRefs.to));
  }
  await open();await from.fill(quai);await savedMidi();assert.equal(await amount.inputValue(),"10");
  const course=await submit();
  assert.equal(course.ordererDriverId,"exact");assert.equal(course.orderer,van);assert.equal(course.commissionCents,1000);
  assert.equal(course.driverIsMe,true);
  await planning();
  const card=p.locator("#course-list article").filter({hasText:quai});
  const link=card.locator('[data-course="'+course.id+'"]').first();
  if(!(await link.isVisible()))await card.locator("summary").click();
  await link.click();
  await p.locator("#ride-confirm-loaded").click();await p.locator("#ride-next").click();
  const sms=p.locator("#ride-commission-sms"),body=sms.locator("textarea");
  assert.match(await sms.innerText(),/Tx Van Mohamed 70/);
  const text=quai+" 🕒 08:30   10 €";
  assert.equal(await body.inputValue(),text);assert.deepEqual(await p.evaluate(()=>calls),[]);
  await body.fill(text+" Merci");await sms.getByRole("button",{name:"Confirmer et ouvrir Messages"}).click();
  assert.deepEqual(await p.evaluate(()=>calls),["sms:"+phone+"?body="+encodeURIComponent(text+" Merci")]);
  await open();await form.locator('[data-order-kind="direct"]').click();
  await from.fill(quai);await to.fill("Airport Charleroi");
  await form.locator('[name=vehicle]').selectOption("van");assert.equal(await amount.inputValue(),"10");
  const direct=await submit();assert.equal(direct.kind,"direct");assert.equal(direct.ordererDriverId,"exact");assert.equal(direct.commissionCents,1000);
  await open();await from.fill("Airport BRU");await to.fill(quai);
  assert.equal(await amount.inputValue(),"");
  const reverse=await submit();assert.equal(reverse.commissionCents,0);assert.equal(reverse.ordererDriverId,undefined);
  assert.deepEqual(errors,[]);
  await ctx.close();console.log("Quai de Hembeek, destinataire exact, Dépose Midi sans commission et GPS ("+width+" px).");
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

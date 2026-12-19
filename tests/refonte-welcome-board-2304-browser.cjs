"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const app=require("../refonte/course-controller")();
app.saveHotel({id:"hotel",name:"Hôtel Test"},{id:"hotel-contact",name:"Contact Hôtel",phone:"+32470000099"});
for(const [id,kind,direction,client,phone] of [
 ["pickup","reservation","pickup","Émilie Van den Berg","+33 (0)1 22 33 44 55"],
 ["empty","reservation","pickup","",""],
 ["belgian","reservation","pickup","Client Belgique","0470 00 00 01"],
 ["dropoff","reservation","dropoff","Client dépose","+32470000222"],
 ["direct","direct","pickup","Client direct",""],
]){
 app.plan({id,kind,direction,from:"Rue témoin "+id,to:"Gare centrale",date:"2026-12-19",time:"12:00",client,phone:id==="pickup"?"0033 6 22 33 44 55":phone,hotelId:"hotel",hotelName:"Hôtel Test",contactId:"hotel-contact",contactName:"Contact Hôtel"});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width,height:780},timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(/^app\/mercedes-(foreground|studio)\.webp$/.test(file))return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s}));
   window.calls=[];window.awake=[];window.TaxiContacts={open:(...args)=>window.calls.push(args)};
   window.TaxiWelcomeBoard={keepScreenOn:value=>window.awake.push(value)};
  },app.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.goto("http://taxi.test/");await p.locator('[data-page="planning"]').click();
  const card=id=>p.locator("#course-list article").filter({hasText:new RegExp("Rue témoin "+id+"(?![a-z])")});
  const message=(element,label)=>element.getByRole("button",{name:label,exact:true});
  const open=id=>card(id).getByRole("button",{name:"Ouvrir la course",exact:true}).click();
  const pickup=card("pickup"),ride=p.locator("#ride"),dialog=p.locator("#welcome-board"),board=ride.locator("#ride-welcome-board");
  for(const id of ["dropoff","empty","direct"])assert.equal(await card(id).locator(".pickup-client-messaging").count(),0);
  assert.deepEqual(await p.evaluate(()=>calls),[]);
  await pickup.locator("summary").click();
  await message(pickup,"WhatsApp").click();await message(pickup,"SMS").click();
  assert.deepEqual(await p.evaluate(()=>calls),[["https://wa.me/33622334455"],["sms:+33622334455"]]);
  await card("belgian").locator("summary").click();
  await message(card("belgian"),"WhatsApp").click();
  assert.deepEqual((await p.evaluate(()=>calls)).at(-1),["https://wa.me/32470000001"]);
  if(!(await pickup.getByRole("button",{name:"Ouvrir la course",exact:true}).isVisible()))await pickup.locator("summary").click();
  await open("pickup");
  await message(ride,"SMS").click();
  assert.deepEqual((await p.evaluate(()=>calls)).at(-1),["sms:+33622334455"]);
  await board.click();
  assert.equal(await dialog.locator("#welcome-board-input").inputValue(),"Émilie");
  assert.equal(await dialog.locator("#welcome-board-surname").inputValue(),"Van den Berg");
  assert.deepEqual(await p.evaluate(()=>awake),[]);
  await dialog.locator("#welcome-board-input").fill("Émilie & Jean <Test>");
  await dialog.locator("#welcome-board-surname").fill("Van-de-Berg ".repeat(9).trim());
  await dialog.getByRole("button",{name:"Afficher le panneau"}).click();
  const banner=dialog.locator("#welcome-board-name");
  assert.deepEqual((await banner.textContent()).split("\n"),["Émilie & Jean <Test>","Van-de-Berg ".repeat(9).trim()]);
  assert.equal(await banner.locator("*").count(),0);
  assert.ok(await banner.evaluate(e=>{const r=e.getBoundingClientRect(),a=e.parentElement.getBoundingClientRect();return e.scrollWidth<=e.clientWidth&&r.width>0&&r.left>=0&&r.right<=innerWidth&&r.top>=a.top&&r.bottom<=a.bottom;}));
  assert.deepEqual(await p.evaluate(()=>awake),[true]);
  assert.equal(await p.evaluate(()=>window.taxiSystemNavigateBack(true)),true);
  await p.waitForFunction(()=>!document.getElementById("welcome-board").open&&awake.at(-1)===false);
  assert.ok(await ride.isVisible());
  await board.click(); assert.equal(await dialog.locator("#welcome-board-input").inputValue(),"Émilie");
  assert.equal(await dialog.locator("#welcome-board-surname").inputValue(),"Van den Berg");
  await dialog.getByRole("button",{name:"Annuler"}).click();
  await p.locator('[data-page="planning"]').click();
  await card("dropoff").locator("summary").click();await open("dropoff");
  assert.equal(await board.count(),0);assert.equal(await ride.locator(".pickup-client-messaging").count(),0);
  await p.locator('[data-page="planning"]').click();
  await card("empty").locator("summary").click();await open("empty");await board.click();
  assert.equal(await dialog.locator("#welcome-board-input").inputValue(),"");
  await dialog.getByRole("button",{name:"Afficher le panneau"}).click();
  assert.ok(await dialog.locator("#welcome-board-input").isVisible());
  await dialog.locator("#welcome-board-input").fill("Passager");
  await dialog.getByRole("button",{name:"Afficher le panneau"}).click();
  assert.equal(await banner.textContent(),"Passager");
  await dialog.getByRole("button",{name:"Retour à la course"}).click();
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses),app.snapshot().courses);
  assert.equal((await p.evaluate(()=>calls)).length,4);
  assert.deepEqual(errors,[]);
  console.log("Pick-up : panneau et messageries, retour sans modifier les courses · "+width+" px");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

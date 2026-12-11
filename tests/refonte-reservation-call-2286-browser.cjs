"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),app=create();
app.saveHotel({id:"hotel",name:"Hôtel Test"},{id:"hotel-contact",name:"Contact Hôtel",phone:"+32470000099"});
for(const [id,kind,phone] of [["avec","reservation","0032 470 00 00 01"],["sans","reservation",""],["invalide","reservation","appel?123"],["direct","direct","+32470000222"]]){
 app.plan({id,kind,from:"Rue témoin",to:"Gare centrale",date:"2026-12-11",time:"12:00",client:"Témoin "+id,phone,hotelId:"hotel",hotelName:"Hôtel Test",contactId:"hotel-contact",contactName:"Contact Hôtel"});
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width,height:780},timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state:s}));
   window.calls=[];window.TaxiContacts={open:(...args)=>window.calls.push(args)};
  },app.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.goto("http://taxi.test/");await p.locator('[data-page="planning"]').click();
  const card=id=>p.locator("#course-list article").filter({hasText:"Témoin "+id});
  const call=element=>element.getByRole("button",{name:"Appeler le client",exact:true});
  for(const id of ["sans","invalide","direct"])assert.equal(await call(card(id)).count(),0);
  assert.deepEqual(await p.evaluate(()=>calls),[]);
  await card("avec").locator("summary").click();
  assert.ok(await call(card("avec")).isVisible());
  assert.ok(await call(card("avec")).evaluate(e=>{const b=e.getBoundingClientRect();return b.height>=48&&b.left>=0&&b.right<=innerWidth;}));
  await call(card("avec")).click();
  assert.deepEqual(await p.evaluate(()=>calls),[["tel:+32470000001"]]);
  await card("avec").getByRole("button",{name:"Ouvrir la course",exact:true}).click();
  await call(p.locator("#ride")).click();
  assert.deepEqual(await p.evaluate(()=>calls),[["tel:+32470000001"],["tel:+32470000001"]]);
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses),app.snapshot().courses);
  assert.deepEqual(errors,[]);
  console.log("Appel client : fiche, Planning, téléphone du client uniquement et aucun appel avant le toucher · "+width+" px");
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

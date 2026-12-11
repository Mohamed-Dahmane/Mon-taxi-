"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),controller=create();
const cases=[
 ["past","reservation","2026-12-10","06:30"],
 ["today","reservation","2026-12-11","14:05"],
 ["today-direct","direct","2026-12-11","14:45"],
 ["future","reservation","2026-12-12","05:15"],
 ["unscheduled","direct","2026-12-11",""],
 ["archive","reservation","2026-12-11","16:05"],
];
for(const [id,kind,date,time] of cases)controller.plan({id,kind,date,time,from:"Départ "+id,to:"Destination "+id,driverIsMe:true,...(kind==="direct"?{directScheduled:!!time}:{})});
controller.load("archive");controller.start("archive");controller.finish("archive");controller.cash("archive",4000);
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs"))for(const colorScheme of ["dark","light"]){
  const ctx=await browser.newContext({isMobile:true,viewport:{width,height:780},hasTouch:true,colorScheme,timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(state=>localStorage.setItem("mon-taxi-android-refonte:v1",JSON.stringify({version:1,state})),controller.snapshot());
  const page=await ctx.newPage(),errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-12-11T12:00:00Z"));
  await page.goto("http://taxi.test/");
  await page.locator('[data-page=planning]').click();
  const clock=(time)=>page.locator("#course-list .course-card-time").filter({hasText:new RegExp("^"+time+"$")});
  const styles=el=>el.evaluate(n=>{
   const css=getComputedStyle(n),box=n.getBoundingClientRect();
   return {color:css.color,background:css.backgroundColor,shadow:css.textShadow,marked:n.closest("article").hasAttribute("data-planning-today"),right:box.right,left:box.left};
  });
  const grey=colorScheme==="dark"?"rgb(172, 168, 178)":"rgb(96, 91, 103)";
  for(const time of ["14:05","14:45"]){
   const hour=await styles(clock(time));
   assert.equal(hour.color,"rgb(255, 255, 255)");
   assert.ok(hour.marked&&hour.left>=0&&hour.right<=width);
   assert.notEqual(hour.shadow,"none");
   if(colorScheme==="light")assert.equal(hour.background,"rgb(70, 67, 76)");
  }
  for(const time of ["06:30","05:15"]){
   const hour=await styles(clock(time));
   assert.equal(hour.color,grey);
   assert.ok(!hour.marked&&hour.left>=0&&hour.right<=width);
   assert.equal(hour.shadow,"none");
  }
  assert.notEqual((await styles(clock("Direct"))).color,"rgb(255, 255, 255)","ne pas recolorer un libellé sans heure");
  const origin=page.locator("#course-list [data-planning-today] .course-card-origin").first();
  assert.equal(await origin.evaluate(n=>getComputedStyle(n).color),colorScheme==="dark"?"rgb(246, 236, 250)":"rgb(48, 35, 59)");
  const archived=page.locator("#archive-list .course-card-time").filter({hasText:"16:05"});
  assert.equal(await archived.count(),1);
  assert.equal(await archived.getAttribute("data-planning-hour"),null);
  assert.equal(await archived.evaluate(el=>getComputedStyle(el).textShadow),"none");
  assert.deepEqual(errors,[]);
  console.log(`Heures Planning : blanc aujourd’hui, gris passé/futur, autres libellés et historique inchangés · ${width}px / ${colorScheme}`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

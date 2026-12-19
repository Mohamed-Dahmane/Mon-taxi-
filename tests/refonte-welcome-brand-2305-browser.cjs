"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const app=require("../refonte/course-controller")();
const fixtures=[
 ["DT","DoubleTree by Hilton Brussels City","JEAN VAN DEN BERG"],
 ["ST","The Standard Brussels","Élodie Laurent"],
 ["BA","Baxter Lessines","Sam Dupont"],
 ["OT","Rue Standard, 7","Test standard sans marque"]
];
for(const [id,to,client] of fixtures)app.plan({id,kind:"reservation",direction:"pickup",from:"Aéroport BRU",to,client,date:"2026-12-19",time:"12:00"});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{
  const ctx=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:360,height:720},timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(/^app\/mercedes-(foreground|studio)\.webp$/.test(file))return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(s=>{
   const key="mon-taxi-android-refonte:v1";
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({version:1,state:s}));
  },app.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.goto("http://taxi.test/");
  const dialog=p.locator("#welcome-board"),display=dialog.locator("#welcome-board-display");
  const brand=display.locator("#welcome-board-brand"),logo=brand.locator("img"),title=brand.locator("span"),name=display.locator("#welcome-board-name");
  const choose=async id=>{
   if(!(await p.locator("#planning").isVisible()))await p.locator('[data-page="planning"]').click();
   const card=p.locator(`#course-list [data-course-card="${id}"]`);
   const open=card.getByRole("button",{name:"Ouvrir la course",exact:true});
   if(!(await open.isVisible()))await card.locator("summary").click();
   await open.click();await p.locator("#ride-welcome-board").click();
  };
  const show=()=>dialog.getByRole("button",{name:"Afficher le panneau"}).click();
  const close=()=>display.getByRole("button",{name:"Retour à la course"}).click();
  await choose("DT");await show();
  assert.equal(await title.textContent(),"DoubleTree by Hilton Brussels City");
  assert.ok(await title.isVisible());
  assert.equal(await name.textContent(),fixtures[0][2].replace(" ","\n"));
  const titleFits=()=>title.evaluate(e=>getComputedStyle(e).whiteSpace==="nowrap"&&e.scrollWidth<=e.clientWidth);
  assert.ok(await titleFits());
  const narrow=await name.evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
  for(const [width,height] of [[720,840],[840,720],[920,720]]){
   await p.setViewportSize({width,height});
   await p.waitForFunction(({width,old})=>{
    const board=document.getElementById("welcome-board"), name=document.getElementById("welcome-board-name");
    const box=name.getBoundingClientRect(),area=name.parentElement.getBoundingClientRect();
    return Math.abs(innerWidth-width)<=1&&board.getBoundingClientRect().width>=innerWidth-1
     &&parseFloat(getComputedStyle(name).fontSize)>old&&box.top>=area.top&&box.bottom<=area.bottom;
   },{width,old:narrow});
   assert.ok(await titleFits());
  }
  assert.ok(await title.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>32));
  await close();await choose("ST");await show();
  assert.equal(await title.textContent(),"The Standard, Brussels");await close();
  await choose("OT");await show();assert.equal(await brand.isVisible(),false);await close();
  await choose("BA");
  await dialog.locator("#welcome-board-brand-config summary").click();
  const image=await p.evaluate(()=>{
   const c=document.createElement("canvas");c.width=320;c.height=100;
   const ctx=c.getContext("2d");ctx.fillStyle="#315b8e";ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle="white";ctx.font="36px sans-serif";ctx.fillText("TEST",35,57);
   return c.toDataURL("image/png").split(",")[1];
  });
  await dialog.locator("#welcome-board-brand-file").setInputFiles({name:"logo-test.png",mimeType:"image/png",buffer:Buffer.from(image,"base64")});
  await dialog.locator("#welcome-board-brand-preview").waitFor({state:"visible"});
  await dialog.getByRole("button",{name:"Mémoriser pour cette destination"}).click();
  assert.match(await dialog.locator("#welcome-board-brand-message").textContent(),/Mémorisé/);
  await show();await logo.waitFor({state:"visible"});
  await p.waitForFunction(()=>document.getElementById("welcome-board-brand-logo").naturalWidth>0);
  assert.match(await logo.getAttribute("src"),/^data:image\/webp;base64,/);
  assert.equal(await logo.getAttribute("alt"),"Baxter");
  await close();await p.reload();await choose("BA");
  await dialog.locator("#welcome-board-brand-enabled").uncheck();await show();
  assert.equal(await brand.isVisible(),false);await close();
  await choose("BA");await show();assert.ok(await logo.isVisible());await close();
  await choose("BA");await dialog.locator("#welcome-board-brand-config summary").click();
  await dialog.getByRole("button",{name:"Retirer le logo et le nom enregistrés"}).click();
  await show();assert.equal(await logo.isVisible(),false);assert.equal(await title.textContent(),"Baxter");await close();
  assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state.courses),app.snapshot().courses);
  assert.deepEqual(errors,[]);
  console.log("Panneau : logo local mémorisé par lieu, Fold déplié simulé, noms de référence, masquage et retrait sans modifier les courses.");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

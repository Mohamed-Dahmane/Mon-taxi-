"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs");
const {chromium}=require("playwright");
const widths=require("./refonte-browser-widths.cjs");
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox"]});
 try{
  for(const width of widths){
   const ctx=await browser.newContext({viewport:{width,height:820},isMobile:true,hasTouch:true});
   await ctx.route("**/*",r=>{
    const u=new URL(r.request().url()),f=u.pathname.slice(1)||"interface.html";
    if(u.origin!=="http://taxi.test"||!["interface.html","clean-core.js","course-controller.js","course-ui.js","sumup-course-payment.js"].includes(f))return r.abort();
    return r.fulfill({contentType:f.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+f)});
   });
   const p=await ctx.newPage();await p.goto("http://taxi.test/");
   async function inspect(selector){
    const result=await p.locator(selector).evaluate(el=>{
     const rect=el.getBoundingClientRect(),buttons=[...el.children].filter(x=>x.tagName==="BUTTON"&&!x.hidden&&x.getBoundingClientRect().height>0).map(x=>{const r=x.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height}});
     const style=getComputedStyle(el);return {buttons,left:rect.left+parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth),right:rect.right-parseFloat(style.paddingRight)-parseFloat(style.borderRightWidth),overflow:document.documentElement.scrollWidth>innerWidth};
    });
    assert.ok(result.buttons.length>=2,selector+" : groupe d’actions");
    assert.equal(result.overflow,false,selector+" : défilement horizontal");
    for(const [i,b] of result.buttons.entries()){
     assert.ok(b.height>=48&&Math.abs(b.left-result.left)<1.1&&Math.abs(b.right-result.right)<1.1,selector+" : bouton pleine largeur, min. 48 px");
     if(i)assert.ok(b.top-result.buttons[i-1].bottom>=13.9,selector+" : séparation d’au moins 14 px");
    }
   }
   await inspect("#home>.actions");
   await p.locator("#menu-toggle").click();await inspect("#main-menu .menu-group:first-child");await p.locator("#menu-toggle").click();
   await p.locator("#menu-toggle").click();await p.locator('#main-menu [data-go=directory][data-jump=drivers-sort]').click();
   // Reproduce the visible batch review without accessing real Samsung contacts.
   await p.locator("#driver-batch").evaluate(e=>{e.hidden=false});await inspect("#driver-batch");
   await p.locator('[data-page="home"]').click();await p.locator('[data-go="direct"]').click();await inspect('#direct form');
   await p.locator('[data-page="home"]').click();await p.locator('[data-go="reservation"]').click();await inspect('#reservation form');
   await p.locator('[data-page="home"]').click();await p.locator('[data-go="free-ride"]').click();await inspect('#free-ride form');
   // Validate the shared styling of sensitive receipt and payment actions without a real transaction.
   await p.evaluate(()=>{for(const x of document.querySelectorAll(".screen"))x.hidden=x.id!=="receipt";document.querySelector("#receipt-share-options").hidden=false});
   await p.locator("#receipt-tab-phone").click();await inspect("#receipt-share-options .grid");
   await p.evaluate(()=>{for(const x of document.querySelectorAll(".screen"))x.hidden=x.id!=="payment"});
   await inspect("#payment .pay");
   console.log("PASS espacement "+width+" px");await ctx.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

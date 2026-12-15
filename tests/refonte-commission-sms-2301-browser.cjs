"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const standard={kind:"reservation",hotelName:"The Standard",contactName:"Hotel",commissionCents:1000,loadedAt:"2026-12-15T07:15:00Z"};
assert.deepEqual(core.commissionMessage(standard),{channel:"whatsapp",text:""});
for(const doubleTreeCommissionPot of ["Day","Night","Papa"])
 assert.equal(core.commissionMessage({...standard,hotelName:"DoubleTree",doubleTreeCommissionPot}),null);
for(const [kind,directScheduled,time,head] of [
 ["reservation",undefined,"06:30"," Time: 06:30"],
 ["direct",true,"07:15"," Time: 07:15"],
 ["direct",false,"07:15",""],
 ["direct",undefined,"07:15",""], // provenance absente dans les anciennes données
 ["free",undefined,"07:15",""]
])for(const room of ["","0425"])for(const commissionCents of [0,1000,1050]){
 const expected="DoubleTree"+(room?" #"+room:"")+head+"   "+({0:"",1000:"10 €",1050:"10,50 €"})[commissionCents];
 assert.equal(core.commissionSmsText({kind,directScheduled,time,hotelName:"DoubleTree",room,commissionCents}),expected);
}
const c=create(),hotel="Hôtel Essai",phone="+32470000101";
c.saveHotel({id:"hotel",name:hotel,address:"Rue de la Loi 80, Bruxelles"},{id:"hotel-person",name:"Contact Hôtel",phone});
c.saveDirectory("drivers",{id:"driver",name:"Chauffeur témoin",phone:"+32470000102"});
const base={kind:"direct",from:hotel,to:"Adresse test",hotelId:"hotel",hotelName:hotel,
 contactId:"hotel-person",contactName:"Contact Hôtel",driverIsMe:true,date:"2026-12-15",time:"07:15",directScheduled:false,commissionCents:0};
c.plan({...base,id:"edited",client:"Heure modifiée"});
const edited=c.editCourse("edited",{time:"07:15",commissionTimeEdited:true});
assert.equal(edited.directScheduled,false);
assert.equal(edited.commissionTimeSource,"manual");
assert.equal(core.commissionSmsText(edited),hotel+" Time: 07:15   ");
assert.equal(core.readBackup(c.backup()).courses[0].commissionTimeSource,"manual");
assert.equal(c.editCourse("edited",{time:"",commissionTimeEdited:true}).commissionTimeSource,"automatic");
const cases=[];
for(const [kind,directScheduled,hour] of [["reservation",undefined,true],["direct",true,true],["direct",false,false]])
 for(const room of ["","0425"])for(const commissionCents of [0,1000]){
  const id="case-"+cases.length;
  c.plan({...base,id,kind,directScheduled,room,commissionCents,client:id});
  cases.push({id,hour,room,commissionCents});
 }
c.plan({...base,id:"assigned",client:"Course déléguée",room:"003"});
c.assignDriver("assigned","driver");
c.plan({...base,id:"paid",client:"Payée",commissionPaidOnSite:true});
const state=c.snapshot();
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
   const k="mon-taxi-android-refonte:v1";if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({version:1,state:s}));
   window.calls=[];window.ime=[];
   window.TaxiContacts={open:url=>calls.push(url)};
   window.TaxiCommissionKeyboard={show:()=>ime.push(document.activeElement?.value)};
  },state);
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",err=>errors.push(err.message));
  await p.clock.setFixedTime(new Date("2026-12-15T06:15:00Z"));
  const snapshot=()=>p.evaluate(()=>JSON.parse(localStorage.getItem("mon-taxi-android-refonte:v1")).state);
  const planning=()=>p.locator('[data-page="planning"]').click(),home=()=>p.locator('[data-page="home"]').click();
  await p.goto("http://taxi.test/");
  // Vérifier l'origine à l'encodage avec deux valeurs strictement identiques.
  for(const manual of [false,true]){
   await home();await p.locator('#home [data-go="reservation"]').click();
   await p.locator('#reservation [name="orderKind"]').evaluate(el=>{el.value="direct";el.dispatchEvent(new Event("change",{bubbles:true}));});
   await p.locator("#reservation-from").fill(hotel);await p.locator("#reservation-to").fill("Rue Neuve 1");
   if(manual)await p.locator("#reservation-time").fill("0715");
   await p.locator('#reservation form').evaluate(form=>form.requestSubmit());
   const row=(await snapshot()).courses.at(-1);
   assert.deepEqual([row.kind,row.time,row.directScheduled],["direct","07:15",manual]);
   assert.equal(core.commissionSmsText(row).includes("Time: 07:15"),manual);
  }
  async function load(id){
   await planning();const link=p.locator('#course-list [data-course="'+id+'"]').first();
   if(!(await link.isVisible()))await p.locator("#course-list article").filter({has:p.locator('[data-course="'+id+'"]')}).locator("summary").click();
   await link.click();
   await p.locator("#ride-confirm-loaded").click();
   await p.locator("#ride-next").click();
   assert.equal((await snapshot()).courses.find(x=>x.id===id).status,"loaded");
  }
  const body=p.locator("#ride-commission-sms textarea"),confirm=p.locator("#ride-commission-sms").getByRole("button",{name:"Confirmer et ouvrir Messages"});
  let opens=0,focuses=0;
  for(const {id,hour,room,commissionCents} of cases){
   await load(id);
   const prefix=hotel+(room?" #"+room:"")+(hour?" Time: 07:15":"")+"   ",text=prefix+(commissionCents?"10 €":"");
   assert.equal(await body.inputValue(),text);
   assert.equal(await p.evaluate(()=>calls.length),opens);
   if(!commissionCents){
    assert.deepEqual(await body.evaluate(el=>[document.activeElement===el,el.selectionStart,el.selectionEnd]),[true,text.length,text.length]);
    assert.deepEqual(await p.evaluate(()=>[ime.length,ime.at(-1)]),[++focuses,text]);
    // Contrôler aussi les espaces sur le passage à l'app SMS, sans rien envoyer.
    await confirm.click();
    assert.equal(await p.evaluate(()=>calls.at(-1)),"sms:"+phone+"?body="+encodeURIComponent(text));
    opens++;
    await body.focus();await body.press("End");await p.keyboard.insertText("12 €");
    assert.equal(await body.inputValue(),prefix+"12 €");
   }else{
    assert.equal(await p.evaluate(()=>ime.length),focuses);
    await body.fill(text+" Merci");
   }
   await confirm.click();
   assert.equal(await p.evaluate(()=>calls.length),++opens);
   assert.equal(await p.evaluate(()=>calls.at(-1)),"sms:"+phone+"?body="+encodeURIComponent(commissionCents?text+" Merci":prefix+"12 €"));
  }
  await load("paid");assert.equal(await body.count(),0);assert.equal(await p.evaluate(()=>ime.length),focuses);
  await planning();
  const assigned=p.locator("#course-list article").filter({hasText:"Course déléguée"});
  await assigned.locator("summary").click();
  await assigned.getByRole("button",{name:"Chargé par Chauffeur témoin",exact:true}).click();
  const dialog=p.getByRole("dialog",{name:"SMS de commission"});
  const delegated=dialog.getByRole("textbox",{name:"Message"});
  const delegatedText=hotel+" #003   ";
  assert.equal(await delegated.inputValue(),delegatedText);
  assert.deepEqual(await delegated.evaluate(el=>[document.activeElement===el,el.selectionEnd]),[true,delegatedText.length]);
  assert.match(await dialog.innerText(),/Contact Hôtel/);
  assert.equal((await snapshot()).courses.find(x=>x.id==="assigned").status,"archived");
  assert.deepEqual((await snapshot()).ledger,[]);
  assert.equal(await p.evaluate(()=>calls.length),opens);
  assert.deepEqual(errors,[]);
  await ctx.close();console.log(`SMS commission : provenance identique à l'encodage, 12 chargements, espaces et clavier (${width}px)`);
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

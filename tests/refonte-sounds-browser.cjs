"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),{chromium}=require("playwright");
const create=require("../refonte/course-controller"),base=create();
const initial=new Date(Date.now()+4*3600e3).toISOString().slice(0,16);
base.plan({id:"reminder1",kind:"reservation",client:"Futur client",driverIsMe:true,from:"Départ",to:"Destination",date:initial.slice(0,10),time:initial.slice(11),scheduledAt:initial});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
 try{for(const width of require("./refonte-browser-widths.cjs")){
  const ctx=await browser.newContext({isMobile:true,viewport:{width,height:780},hasTouch:true,timezoneId:"Europe/Brussels"});
  await ctx.route("**/*",route=>{
   const u=new URL(route.request().url()),file=u.pathname.slice(1)||"interface.html";
   if(u.origin!=="http://taxi.test")return route.abort();
   if(file==="app/mercedes-foreground.webp")return route.fulfill({contentType:"image/webp",body:fs.readFileSync(file)});
   if(!["interface.html","clean-core.js","course-controller.js","sumup-course-payment.js","course-ui.js"].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith(".js")?"application/javascript":"text/html",body:fs.readFileSync("refonte/"+file)});
  });
  await ctx.addInitScript(state=>{
   const k="mon-taxi-android-refonte:v1",pref="taxi:action-sounds:v1";
   if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({version:1,state}));
   if(!localStorage.getItem(pref))localStorage.setItem(pref,JSON.stringify({loaded:"soft",started:"chime",arrived:"silent",paid:"original"}));
   window.soundTrace={tones:[],original:[],reminders:[],permission:[]};
   const trace=window.soundTrace;
   window.TaxiReminder={schedule:value=>trace.reminders.push(JSON.parse(value)),setSoundEnabled:value=>trace.permission.push(value)};
   window.TaxiPaymentSound={rideCue:name=>trace.original.push(name),play:()=>trace.original.push("paid")};
   window.AudioContext=class{
    constructor(){this.currentTime=20;this.state="running";this.destination={};}
    createGain(){return {connect(){},disconnect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){},cancelScheduledValues(){},setTargetAtTime(){}}};}
    createOscillator(){
     const tone={type:"",frequency:{value:0},connect(){},disconnect(){},start(at){tone.trace={type:tone.type,hz:tone.frequency.value,start:at};trace.tones.push(tone.trace);},stop(at){(tone.trace.stops||=[]).push(at);}};
     return tone;
    }
   };
  },base.snapshot());
  const p=await ctx.newPage(),errors=[];p.setDefaultTimeout(7500);p.on("pageerror",error=>errors.push(error.message));
  const select=id=>p.locator("#sound-"+id),preview=label=>p.getByRole("button",{name:"Écouter · "+label});
  const tones=()=>p.evaluate(()=>soundTrace.tones);
  const openSounds=async()=>{await p.getByRole("button",{name:"Menu",exact:true}).click();await p.getByRole("button",{name:"Sons",exact:true}).click();};
  const goHome=()=>p.locator('[data-page=home]').click();
  await p.goto("http://taxi.test/");
  await openSounds();
  assert.equal(await select("loaded").inputValue(),"soft");
  assert.equal(await select("started").inputValue(),"chime");
  assert.equal(await select("arrived").inputValue(),"silent");
  assert.equal(await select("paid").inputValue(),"original");
  assert.equal(await preview("Arrivée").isDisabled(),true);
  assert.deepEqual(await select("started").locator("option").evaluateAll(rows=>rows.map(r=>r.value)),
   ["chime","soft","taxi-bell","warm-pluck","clear-pulse","arrival-chord","original","silent"]);
  await preview("Paiement confirmé").click();
  assert.deepEqual(await p.evaluate(()=>soundTrace.original),["paid"]);
  const signatures=new Set();
  for(const id of ["taxi-bell","warm-pluck","clear-pulse","arrival-chord"]){
   await select("started").selectOption(id);
   const count=(await tones()).length;
   await preview("Départ de la course").click();
   const notes=(await tones()).slice(count);
   signatures.add(JSON.stringify(notes.map(({type,hz,start,stops})=>[type,hz,start,stops[0]])));
   assert.ok(notes.length>=3&&Math.max(...notes.map(n=>n.stops[0]))-notes[0].start<.6);
  }
  assert.equal(signatures.size,4);
  const one=await tones();
  await preview("Départ de la course").click();
  const next=await tones();
  assert.ok(next.slice(0,one.length).some((n,i)=>n.stops.length>one[i].stops.length),"une nouvelle écoute arrête la précédente");
  await goHome();
  await p.getByRole("button",{name:"Sons activés",exact:true}).click();
  assert.equal(await p.getByRole("button",{name:"Sons désactivés",exact:true}).getAttribute("aria-pressed"),"false");
  assert.equal(await p.evaluate(()=>soundTrace.permission.at(-1)),false);
  assert.equal(await p.evaluate(()=>soundTrace.reminders.at(-1).length),2);
  await p.reload();
  await openSounds();
  assert.equal(await select("started").inputValue(),"arrival-chord");
  assert.equal(await p.getByRole("button",{name:"Sons désactivés",exact:true}).getAttribute("aria-pressed"),"false");
  await preview("Départ de la course").click();
  assert.ok((await tones()).length>0,"la préécoute explicite fonctionne en mode silencieux");
  await goHome();
  const startTrip=async()=>{
   await p.locator('#home [data-go=free-ride]').click();
   await p.locator('#free-ride-form [name=to]').fill("Destination du test");
   await p.locator('#free-ride-form button[type=submit]').click();
   await p.locator('#ride').waitFor();
  };
  const muted=(await tones()).length;
  await startTrip();
  assert.equal((await tones()).length,muted,"aucun signal de course quand la cloche est coupée");
  assert.equal(await p.evaluate(()=>soundTrace.reminders.at(-1).length),2,"les rappels restent programmés sans son");
  await goHome();
  await p.getByRole("button",{name:"Sons désactivés",exact:true}).click();
  assert.equal(await p.evaluate(()=>soundTrace.permission.at(-1)),true);
  const before=(await tones()).length;
  await startTrip();
  assert.deepEqual((await tones()).slice(before).map(n=>n.hz),[392,588,523,784.5,659,988.5],"la course joue le nouveau son choisi");
  assert.deepEqual(errors,[]);
  console.log(`Sons : quatre sons distincts, écoute, arrêt précédent, choix conservés et rappels actifs en mode muet · ${width}px`);
  await ctx.close();
 }}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

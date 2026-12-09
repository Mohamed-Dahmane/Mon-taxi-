"use strict";
const assert=require("node:assert/strict");
const core=require("../refonte/clean-core.js");
const create=require("../refonte/course-controller.js");
let persisted=null, fail=false;
const clone=x=>JSON.parse(JSON.stringify(x));
const storage={load:()=>persisted&&clone(persisted),save:s=>{if(fail)throw Error("Disque indisponible");persisted=clone(s);}};
let c=create(storage);
const reopen=()=>{c=create(storage);assert.deepEqual(c.snapshot(),persisted);};
function unchanged(fn){const before=c.snapshot(),disk=clone(persisted);assert.throws(fn);assert.deepEqual(c.snapshot(),before);assert.deepEqual(persisted,disk);}
function prepare(id){c.plan({id,from:"Départ fictif",to:"Arrivée fictive",driverIsMe:true,commissionCents:0});unchanged(()=>c.finish(id));c.load(id);reopen();c.start(id);reopen();c.finish(id);reopen();}
assert.deepEqual(c.snapshot(),core.empty());
c.saveDirectory("hotels",{id:"h",name:"Hôtel fictif"});
c.saveDirectory("contacts",{id:"contact",hotelId:"h",name:"Contact fictif",phone:"+32470000001"});
c.saveDirectory("drivers",{id:"driver",name:"Chauffeur fictif",phone:"+32470000002",nativeId:"test"});
let expected=0,completed=0;
for(let i=0;i<24;i++){
 const id="ride-"+i,amount=1000+i*17;
 prepare(id);
 fail=true;
 unchanged(()=>c.cash(id,amount));
 unchanged(()=>c.beginSumUp(id,amount,"failed-"+i));
 fail=false;reopen();
 if(i%2===0){
  c.cash(id,amount);reopen();unchanged(()=>c.cash(id,amount));
 }else{
  const attempt="attempt-"+i;
  c.beginSumUp(id,amount,attempt);reopen();
  unchanged(()=>c.cash(id,amount));unchanged(()=>c.backup());
  unchanged(()=>c.restore(core.backup(core.empty())));
  const result={attemptId:attempt,status:"success",transactionCode:"tx-"+i,amountCents:amount,currency:"EUR"};
  unchanged(()=>c.receiveSumUp(id,{...result,amountCents:amount+1}));
  unchanged(()=>c.receiveSumUp(id,{...result,currency:"USD"}));
  unchanged(()=>c.receiveSumUp(id,{...result,attemptId:"foreign"}));
  assert.equal(c.receiveSumUp(id,{attemptId:attempt,status:"uncertain"}).status,"payment_pending");reopen();
  fail=true;unchanged(()=>c.receiveSumUp(id,result));fail=false;reopen();
  c.receiveSumUp(id,result);reopen();unchanged(()=>c.receiveSumUp(id,result));
 }
 expected+=amount;completed++;
 assert.equal(c.snapshot().ledger.length,completed);
 assert.equal(c.snapshot().ledger.reduce((sum,p)=>sum+p.amountCents,0),expected);
}
prepare("a");prepare("b");
c.savePaymentDraft("b",100);reopen();
assert.equal(c.snapshot().courses.find(x=>x.id==="b").paymentDraftCents,100);
c.beginSumUp("a",1000,"single-pending");
unchanged(()=>c.savePaymentDraft("a",100));
c.beginSumUp("b",1000,"second-pending");reopen();
c.receiveSumUp("b",{attemptId:"second-pending",status:"cancelled"});reopen();
c.savePaymentDraft("b",100);reopen();
c.receiveSumUp("a",{attemptId:"single-pending",status:"declined"});reopen();
assert.equal(c.snapshot().courses.find(x=>x.id==="a").paymentDraftCents,1000);
assert.equal(c.snapshot().courses.find(x=>x.id==="b").paymentDraftCents,100);
unchanged(()=>c.beginSumUp("a",1000,"single-pending"));
c.beginSumUp("a",1000,"new-attempt");
c.receiveSumUp("a",{attemptId:"new-attempt",status:"cancelled"});reopen();
c.cash("a",1000);c.cash("b",1000);reopen();
const before=c.snapshot();
c.removeDirectory("hotels","h");c.removeDirectory("drivers","driver");reopen();
assert.deepEqual(c.snapshot().courses,before.courses);assert.deepEqual(c.snapshot().ledger,before.ledger);
const backup=c.backup();assert.deepEqual(core.readBackup(backup),c.snapshot());
unchanged(()=>c.restore('{"hotels":[],"courses":[]}'));
const damaged=JSON.parse(backup);damaged.state.ledger.push(damaged.state.ledger[0]);unchanged(()=>c.restore(JSON.stringify(damaged)));
const day=core.paymentDay(c.snapshot().ledger[0].paidAt);
assert.ok(c.daily(day).cardGross+c.daily(day).cash>0);
console.log("Point 10 : 26 courses fictives, redémarrages, écritures interrompues, refus, annulations, paiements incertains, absence de doublon, sauvegarde et indépendance des archives vérifiés.");

// Régression : l'ordre des archives dépend de l'exécution, jamais de l'encaissement.
const fs=require("node:fs"),vm=require("node:vm");
const ui=fs.readFileSync(require("node:path").join(__dirname,"../refonte/course-ui.js"),"utf8");
const render=ui.slice(ui.indexOf("function renderLists(){"),ui.indexOf("function show(id){"));
assert.ok(render.startsWith("function renderLists(){"),"Tri des archives introuvable");
const archiveSort=render.slice(render.indexOf("const executionTime="),render.indexOf(' const archiveMonth='));
assert.ok(archiveSort.includes("c.finishedAt"),"Tri par heure de course requis");
const rides=[
 {id:"lundi",status:"archived",finishedAt:"2026-11-23T10:00:00Z",payment:{paidAt:"2026-11-24T17:00:00Z"}},
 {id:"mardi",status:"archived",finishedAt:"2026-11-24T09:00:00Z",payment:{paidAt:"2026-11-24T09:30:00Z"}},
 {id:"ancienne",status:"archived",finishedAt:"2026-11-22T18:00:00Z",payment:{paidAt:"2026-11-25T08:00:00Z"}}
];
const order=vm.runInNewContext("const all=rides;"+archiveSort+";archived.map(c=>c.id)",{rides});
assert.deepEqual(Array.from(order),["mardi","lundi","ancienne"]);
console.log("Historique : ordre des courses indépendant des paiements différés OK.");

// Régression : planning trié par date/heure, courses directes sans horaire toujours visibles.
const planningSort=render.slice(render.indexOf("const planningTime="),render.indexOf(" const executionTime="));
assert.ok(planningSort.includes("c.date")&&planningSort.includes("c.time"));
const planned=[
 {id:"sans-heure",status:"planned"},
 {id:"demain",status:"planned",date:"2026-11-28",time:"08:00"},
 {id:"aujourdhui",status:"planned",date:"2026-11-27",time:"17:00"}
];
const planningOrder=vm.runInNewContext("const all=planned;"+planningSort+";active.map(c=>c.id)",{planned});
assert.deepEqual(Array.from(planningOrder),["aujourdhui","demain","sans-heure"]);
console.log("Planning : ordre chronologique et courses sans horaire conservées OK.");

// Une course archivée avec date/heure mais sans finishedAt reste classée par sa course.
const datedRides=[
 {id:"lundi",status:"archived",date:"2026-11-23",time:"10:00",payment:{paidAt:"2026-11-27T12:00:00Z"}},
 {id:"mardi",status:"archived",date:"2026-11-24",time:"09:00",payment:{paidAt:"2026-11-24T10:00:00Z"}}
];
const datedOrder=vm.runInNewContext("const all=rides;"+archiveSort+";archived.map(c=>c.id)",{rides:datedRides});
assert.deepEqual(Array.from(datedOrder),["mardi","lundi"]);
console.log("Historique : repli sur la date et l'heure de course sans timestamp OK.");
 
// Régression comptable : un paiement le mardi ne déplace pas une course du lundi.
let deferred=core.addCourse(core.empty(),{id:"deferred",date:"2026-11-23",time:"10:00"});
for(const type of ["load","start","finish"])deferred=core.apply(deferred,"deferred",{type});
deferred=core.recordCash(deferred,"deferred",4200);
deferred.courses[0].finishedAt="2026-11-23T10:00:00Z";
deferred.ledger[0].paidAt="2026-11-24T11:00:00Z";
deferred.courses[0].payment.paidAt="2026-11-24T11:00:00Z";
assert.equal(core.dayTotals(deferred,"2026-11-23").cash,4200);
assert.equal(core.dayTotals(deferred,"2026-11-24").cash,0);
assert.equal(core.monthTotals(deferred,"2026-11").revenue,4200);
console.log("Comptabilité : course lundi, paiement mardi, recette lundi OK.");
const dated=core.addCourse(core.empty(),{id:"dated-only",date:"2026-11-23"});
let paid=dated;
for(const type of ["load","start","finish"])paid=core.apply(paid,"dated-only",{type});
paid=core.recordCash(paid,"dated-only",1200);
delete paid.courses[0].startedAt;
delete paid.courses[0].finishedAt;
paid.ledger[0].paidAt="2026-11-24T11:00:00Z";
paid.courses[0].payment.paidAt="2026-11-24T11:00:00Z";
assert.equal(core.dayTotals(paid,"2026-11-23").cash,1200);
assert.equal(core.dayTotals(paid,"2026-11-24").cash,0);
console.log("Comptabilité : date de course seule sans heure conservée OK.");
 
// Régression : remboursement le mois suivant, sans déplacer la recette d'origine.
let refundState=core.addCourse(core.empty(),{id:"refundable",date:"2026-10-23",time:"14:00"});
for(const type of ["load","start","finish"])refundState=core.apply(refundState,"refundable",{type});
refundState=core.recordCash(refundState,"refundable",6000);
refundState.courses[0].finishedAt="2026-10-23T14:00:00Z";
refundState.ledger[0].paidAt="2026-10-24T10:00:00Z";
refundState.courses[0].payment.paidAt="2026-10-24T10:00:00Z";
refundState=core.recordRefund(refundState,"refundable","2026-11-01",2000);
assert.equal(core.monthTotals(refundState,"2026-10").cash,6000);
assert.equal(core.monthTotals(refundState,"2026-11").cash,-2000);
assert.equal(core.monthTotals(refundState,"2026-10").revenue,6000);
assert.equal(core.monthTotals(refundState,"2026-11").revenue,-2000);
console.log("Comptabilité : remboursement du mois suivant sans déplacement de la recette initiale OK.");

// Répétition du changement d’exercice sur une sauvegarde fictive.
{
 const c=create();
 c.plan({id:"old-year",kind:"reservation",from:"Départ",to:"Arrivée",date:"2026-12-31",time:"23:50"});
 c.load("old-year");c.start("old-year");c.finish("old-year");c.cash("old-year",6000);
 c.plan({id:"next-booking",kind:"reservation",from:"Hôtel",to:"Gare",date:"2027-01-01",time:"06:00"});
 c.saveRecurring({id:"insurance",label:"Assurance",amountCents:10000,from:"2026-12",to:null});
 const fixture=c.snapshot();
 const old=fixture.courses.find(ride=>ride.id==="old-year");
 old.startedAt="2026-12-31T22:50:00Z";
 old.finishedAt="2026-12-31T22:59:00Z";
 old.payment.paidAt=fixture.ledger[0].paidAt="2026-12-31T23:00:00Z";
 old.refund={amountCents:2000,day:"2027-01-02",recordedAt:"2027-01-02T09:00:00Z"};
 const copy=create();
 copy.restore(core.backup(fixture));
 const original=copy.snapshot();
 assert.equal(core.paymentDay(old.finishedAt),"2026-12-31");
 assert.equal(core.paymentDay(old.payment.paidAt),"2027-01-01");
 assert.equal(copy.period("2026-12-01","2026-12-31").cash,6000);
 assert.equal(copy.period("2027-01-01","2027-01-01").paidCourses,0);
 assert.equal(copy.period("2027-01-01","2027-01-31").cash,-2000);
 assert.equal(copy.period("2027-01-01","2027-01-31").fixed,10000);
 assert.equal(original.courses.find(ride=>ride.id==="next-booking").status,"planned");
 assert.deepEqual(copy.snapshot(),original);
 const restarted=create();restarted.restore(copy.backup());
 assert.deepEqual(restarted.snapshot(),original);
}
console.log("Passage 2026–2027 : minuit Bruxelles, recette différée, remboursement, réservation future et frais préservés.");


 // Regression: unpaid closure, delayed payment, and repeated commission amount edits.
{
 const h=create();
 h.saveDirectory("hotels",{id:"std",name:"The Standard"});
 h.saveDirectory("contacts",{id:"person",hotelId:"std",name:"Contact fictif",phone:"+32470000001"});
 h.plan({id:"history-commission",from:"A",to:"B",hotelId:"std",hotelName:"The Standard",contactId:"person",contactName:"Contact fictif",driverIsMe:true,commissionCents:1000});
 h.load("history-commission");h.start("history-commission");h.finish("history-commission");
 h.savePaymentDraft("history-commission",5000,true);
 assert.equal(h.snapshot().ledger.length,0);
 h.cash("history-commission",5000);
 const ride=()=>h.snapshot().courses[0];
 const day=core.paymentDay(ride().loadedAt);
 assert.equal(h.daily(day).cashReal,4000);
 h.markCommissionMessage(ride().id,'commission:'+JSON.stringify(["person",1000]));
 h.editCourse(ride().id,{commissionEuros:"15"});
 assert.equal(ride().commissionRevision,1);
 assert.equal(ride().commissionCorrections.length,1);
 assert.equal(h.daily(day).cashReal,3500);
 h.markCommissionMessage(ride().id,'commission:'+JSON.stringify(["person",1500,1]));
 h.editCourse(ride().id,{commissionEuros:"0"});
 assert.equal(ride().commissionRevision,2);
 assert.equal(ride().commissionCorrections.length,2);
 assert.equal(h.daily(day).cashReal,5000);
 assert.equal(h.snapshot().ledger.length,1);
 assert.throws(()=>h.cash(ride().id,5000));
}
console.log("Historique : paiement différé, corrections de commission et caisse sans doublon OK.");

 // Destination changes must preserve identity, original loading time and ledger.
{
 const h=create();
 h.plan({id:"destination-test",from:"Hotel",to:"BRU",driverIsMe:true});
 h.load("destination-test");h.start("destination-test");
 const before=h.snapshot().courses[0];
 h.changeDestination(before.id,"CRL");
 h.finish(before.id);h.savePaymentDraft(before.id,5000);
 h.changeDestination(before.id,"Hotel");
 const resumed=h.snapshot().courses[0];
 assert.equal(resumed.status,"in_progress");
 assert.equal(resumed.loadedAt,before.loadedAt);
 assert.equal(resumed.paymentDraftCents,5000);
 assert.equal(resumed.destinationHistory.length,2);
 assert.equal(h.snapshot().courses.length,1);
 assert.equal(h.snapshot().ledger.length,0);
 h.finish(before.id);h.savePaymentDraft(before.id,5000,true);
 assert.throws(()=>h.changeDestination(before.id,"BRU"));
 assert.equal(h.snapshot().ledger.length,0);
}
console.log("Destination modifiée et reprise sans double encaissement OK.");

 // Arrival bridge: no speed dependency, two independent GPS readings, identical destination and one transition.
{
 const vm=require("node:vm"),fs=require("node:fs");
 const source=fs.readFileSync("refonte/course-ui.js","utf8");
 const start=source.indexOf("let arrivalCheck=null"),end=source.indexOf("const actions=",start);
 assert.ok(start>=0&&end>start);
 let c={id:"gps",to:"BRU",status:"in_progress"},token,finished=0,arrivals=0,page="ride",now=100000,bridgeCalls=[];
 const events={};
 const ctx={Date:{now:()=>now},current:()=>c,$:id=>({hidden:page!==id}),window:{TaxiCleanCore:require("../refonte/clean-core"),TaxiLocation:{checkArrival:(t,label)=>{token=t;bridgeCalls.push(label)},checkArrivalBru:t=>{token=t;bridgeCalls.push("BRU fixed")},checkArrivalLuxembourg:t=>{token=t;bridgeCalls.push("Luxembourg fixed")},checkArrivalPlace:(t,id)=>{token=t;bridgeCalls.push(id)}},addEventListener:(k,f)=>events[k]=f,confirm:()=>false},safe:f=>f(),controller:{finish:()=>{finished++;c.status="awaiting_payment";},completeStop:(id,index,revision)=>{assert.equal(id,c.id);assert.equal(index,c.stopIndex||0);assert.equal(revision,c.routeRevision||0);c.stopIndex=index+1;return c;}},show:p=>page=p,message:()=>{},resumeWaze:()=>{},playRideSound:cue=>{assert.equal(cue,"arrived");arrivals++;}};
 const helpersStart=source.indexOf("const nextStop="),helpersEnd=source.indexOf("const route=",helpersStart);
 const continueStart=source.indexOf("function continueAfterStop("),continueEnd=source.indexOf("function resumeWaze(",continueStart);
 vm.createContext(ctx);vm.runInContext(source.slice(helpersStart,helpersEnd)+source.slice(continueStart,continueEnd)+source.slice(start,end),ctx);
 for(const label of ["BRU","Brussels Airport","Aéroport de Bruxelles-National","Zaventem","Brussels Airport, Zaventem, Belgique","https://waze.com/ul/hu151tctd1","https://waze.com/ul/hu151tctde"])assert.equal(vm.runInContext("isBrusselsAirport("+JSON.stringify(label)+")",ctx),true,label);
 for(const label of ["CRL","Charleroi Airport","Sheraton Brussels Airport Hotel","Rue de l’Aéroport 12","Zaventem, Kerkplein","Brussels South Charleroi Airport"])assert.equal(vm.runInContext("isBrusselsAirport("+JSON.stringify(label)+")",ctx),false,label);
 const navStart=source.indexOf("function wazeArrivalLeg("),navEnd=source.indexOf("function continueAfterStop(",navStart);
 ctx.activateCourseBubble=()=>{};ctx.window.TaxiContacts={navigateWaze:(id,label)=>bridgeCalls.push(label),navigateWazeBru:id=>bridgeCalls.push("BRU navigation"),navigateWazeLuxembourg:id=>bridgeCalls.push("Luxembourg navigation"),navigateWazePlace:(id,place)=>bridgeCalls.push(place)};
 vm.runInContext(source.slice(navStart,navEnd),ctx);
 for(const [ride,expected] of [
  [{id:"p",status:"planned",from:"BRU",placeRefs:{from:"google-id"}},"google-id"],
  [{id:"r",status:"in_progress",to:"Brussels Airport",placeRefs:{to:"google-id"}},"google-id"],
  [{id:"s",status:"in_progress",to:"Hotel",stops:["Aéroport de Bruxelles"],stopIndex:0},"BRU navigation"],
  [{id:"c",status:"in_progress",to:"CRL",placeRefs:{to:"crl-place"}},"crl-place"],
  [{id:"l",status:"planned",from:"Place du Luxembourg, Bruxelles"},"Luxembourg navigation"],
  [{id:"l",status:"in_progress",to:"https://waze.com/ul/hu1515wbn1"},"Luxembourg navigation"],
  [{id:"l",status:"in_progress",to:"Place du Luxembourg",placeRefs:{to:"precise-place"}},"precise-place"],
  [{id:"l",status:"in_progress",to:"Rue du Luxembourg"},"Rue du Luxembourg"],
  [{id:"h",status:"in_progress",to:"Sheraton Brussels Airport Hotel"},"Sheraton Brussels Airport Hotel"]
 ]){ctx.ride=ride;vm.runInContext("launchWaze(ride)",ctx);assert.equal(bridgeCalls.at(-1),expected);}
 const native=fs.readFileSync("app/src/main/java/be/montaxi/gestion/TaxiBrusselsAirport.java","utf8");
 assert.match(native,/PICKUP_WAZE_URL="https:\/\/waze\.com\/ul\?ll=50\.897276,4\.479053/);
 assert.match(native,/LATITUDE=50\.8971906/);assert.match(native,/LONGITUDE=4\.4791818/);
 const lux=fs.readFileSync("app/src/main/java/be/montaxi/gestion/TaxiLuxembourgSquare.java","utf8");assert.match(lux,/LATITUDE=50\.838912/);assert.match(lux,/LONGITUDE=4\.372623/);
 const check=()=>vm.runInContext("checkArrival()",ctx),retry=()=>{now+=16000;check();};
 const emit=(distance,accuracy=10,speed=0,fixTime=10000,t=token,latitude=50.897276,longitude=4.479053)=>events["taxi-arrival"]({detail:{token:t,distance,accuracy,speed,fixTime,latitude,longitude}});
 check();assert.equal(bridgeCalls.at(-1),"BRU fixed");
 emit(16);emit(10,31,0,12000);assert.equal(finished,0);
 emit(12,5,5/3.6,14000);assert.equal(finished,0);
 emit(5,5,0,16000,"stale");assert.equal(finished,0);
 emit(9,10,0,18000);emit(9,10,0,18000);assert.equal(finished,0);
 emit(9,10,0,19000);assert.equal(finished,0);
 emit(9,10,0,20000,token,50.898362);assert.equal(finished,0);
 emit(9,10,0,22000);assert.equal(finished,0);
 c.to="Place du Luxembourg";retry();assert.equal(bridgeCalls.at(-1),"Luxembourg fixed");
 c.to="CRL";emit(9,10,0,24000);assert.equal(finished,0);
 retry();assert.equal(bridgeCalls.at(-1),"CRL");
 emit(24,27,null,26000);assert.equal(finished,0);
 emit(24,27,null,29000);assert.equal(finished,0);assert.equal(arrivals,1);assert.equal(page,"ride");
 emit(9,10,0,31000);assert.equal(arrivals,1);
 c={id:"free-gps",to:"",stops:["A","B"],stopIndex:0,status:"in_progress"};page="ride";
 retry();const oldToken=token;
 emit(9,10,0,35000);emit(9,10,0,38000);assert.equal(c.stopIndex,1);assert.equal(finished,0);assert.equal(page,"ride");
 retry();emit(9,10,0,40000,oldToken);assert.equal(c.stopIndex,1);
 emit(9,10,0,42000);emit(9,10,0,45000);assert.equal(c.stopIndex,2);assert.equal(finished,0);
}
console.log("GPS : BRU fixe, précision adaptative 10–30 m, vitesse facultative, deux positions cohérentes, arrêts et événement répété OK.");

 // Reminder scheduling must be read-only and preserve both distinct alarm identifiers.
{
 const vm=require("node:vm"),fs=require("node:fs");
 const source=fs.readFileSync("refonte/course-ui.js","utf8");
 const start=source.indexOf('if(typeof window.TaxiReminder?.schedule==="function")');
 const end=source.indexOf('catch(e){console.warn("Rappels Android indisponibles",e);}',start);
 assert.ok(start>=0&&end>start);
 const block=source.slice(start,end)+'catch(e){console.warn("Rappels Android indisponibles",e);}}';
 const pickup=Date.now()+7200000;
 const all=[{id:"r",kind:"reservation",status:"planned",driverIsMe:true,scheduledAt:new Date(pickup).toISOString(),from:"Hotel",to:"BRU"},{id:"other",kind:"reservation",status:"planned",driverIsMe:false,scheduledAt:new Date(pickup).toISOString()}];
 let rows;const ctx={all,window:{TaxiReminder:{schedule:s=>rows=JSON.parse(s)}},console};
 const before=JSON.stringify(all);
 vm.runInNewContext(block,ctx);
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(x=>x.id),["r:60","r:30"]);
 assert.equal(rows[0].at,pickup-3600000);
 assert.equal(rows[1].at,pickup-1800000);
 assert.equal(JSON.stringify(all),before);
 vm.runInNewContext(block,ctx);assert.equal(rows.length,2);
 all[0].status="in_progress";vm.runInNewContext(block,ctx);assert.equal(rows.length,0);
}
console.log("Rappels : deux échéances distinctes, aucune mutation et retrait après chargement OK.");

{
 const t=create();
 t.plan({id:"papa-check",hotelName:"DoubleTree",contactName:"Papa",driverIsMe:true,commissionCents:1000});
 t.load("papa-check");t.start("papa-check");t.finish("papa-check");t.cash("papa-check",5000);
 const s=t.snapshot(),day=core.paymentDay(s.courses[0].loadedAt);
 assert.equal(core.doubleTreePot(s.courses[0]),"Papa");
 assert.equal(core.dayTotals(s,day).cashReal,4000);
 let next=core.saveFreeCommission(s,{id:"free-check",day,amountCents:500,paidByMe:true,beneficiary:"A"});
 assert.equal(core.dayTotals(next,day).cashReal,3500);
 next=core.saveFreeCommission(next,{id:"free-check",day,amountCents:500,paidByMe:true,beneficiary:"B"});
 assert.equal(next.freeCommissions.length,1);
 assert.equal(core.dayTotals(next,day).cashReal,3500);
 next=core.saveFreeCommission(next,{id:"free-other",day,amountCents:700,paidByMe:false,beneficiary:"C"});
 assert.equal(core.dayTotals(next,day).freeCommission,1200);
 assert.equal(core.dayTotals(next,day).cashReal,3500);
 console.log("Papa, commissions libres et changement de bénéficiaire sans doublon : OK");
}

// Round-trip into an independent installation, preserving the complete accounting state.
{
 const original=c.snapshot();
 const fresh=create();
 fresh.restore(c.backup());
 assert.deepEqual(fresh.snapshot(),original);
 assert.deepEqual(core.readBackup(fresh.backup()),original);
 console.log("Restauration complète sur installation indépendante : OK");
}

{
 const t=create();
 t.saveDirectory("hotels",{id:"std",name:"The Standard"});
 for(const id of ["a","b"])t.saveDirectory("contacts",{id,hotelId:"std",name:id,phone:id==="a"?"+32470000001":"+32470000002"});
 t.plan({id:"rectification",hotelId:"std",hotelName:"The Standard",contactId:"a",contactName:"a",from:"A",to:"B",driverIsMe:true,commissionCents:1000});
 t.load("rectification");t.start("rectification");t.finish("rectification");t.cash("rectification",5000);
 const key="commission:"+JSON.stringify(["a",1000]);
 t.markCommissionMessage("rectification",key);t.markCommissionMessage("rectification",key);
 const next=t.editCourse("rectification",{commissionContactId:"b"});
 assert.equal(next.contactId,"b");assert.equal(next.commissionCorrections.length,1);
 assert.equal(next.commissionCorrections[0].id,"a");assert.equal(next.commissionCorrections[0].channel,"whatsapp");
 assert.equal(core.commissionMessage(next).channel,"whatsapp");
 assert.equal(next.commissionMessagesSent.length,1);
 assert.equal(t.editCourse("rectification",{commissionContactId:"b"}).commissionCorrections.length,1);
 assert.equal(t.snapshot().ledger.length,1);
 console.log("Rectificatif ancien bénéficiaire, nouveau bénéficiaire et absence de doublon : OK");
}


{
 const day="2026-10-31",next="2026-11-01";
 let s=core.setDay(core.empty(),day,{cash:10000,appli:2000,commission:1000,fuel:1500,expense:700,invoiceHt:10001});
 s=core.setFixed(s,"2026-10",1000);
 const d=core.dayTotals(s,day),m=core.monthTotals(s,"2026-10");
 assert.equal(d.invoiceTtc,10601);
 assert.equal(d.cashReal,9000);
 assert.equal(d.revenue,21601);
 assert.equal(m.fixed,1000);
 assert.equal(m.result,18401);
 assert.equal(core.monthTotals(s,"2026-11").revenue,0);
 let saved=null;
 const t=create({load:()=>saved,save:x=>{saved=x;}});
 t.plan({id:"fee-round",from:"A",to:"B",driverIsMe:true,commissionCents:0});
 t.load("fee-round");t.start("fee-round");t.finish("fee-round");
 t.beginSumUp("fee-round",10001,"fee-attempt");
 t.receiveSumUp("fee-round",{attemptId:"fee-attempt",status:"success",transactionCode:"fee-tx",amountCents:10001,currency:"EUR"});
 let state=JSON.parse(JSON.stringify(t.snapshot()));
 state.courses[0].finishedAt=day+"T12:00:00Z";
 state.courses[0].payment.paidAt=day+"T12:00:00Z";
 state.ledger[0].paidAt=day+"T12:00:00Z";
 assert.equal(core.dayTotals(state,day).fee,169);
 assert.equal(core.dayTotals(state,day).cardNet,9832);
 state=core.recordRefund(state,"fee-round",next,2500);
 assert.equal(core.monthTotals(state,"2026-10").fee,169);
 assert.equal(core.monthTotals(state,"2026-11").cardNet,-2500);
 assert.throws(()=>core.recordRefund(state,"fee-round",next,100));
 console.log("Comptabilité : arrondis TVA/SumUp, frais fixes, dépenses mensuelles et remboursement inter-mois OK.");
}

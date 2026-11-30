const test=require("node:test");
const assert=require("node:assert/strict");
const core=require("../refonte/clean-core.js");
const makeController=require("../refonte/course-controller.js");
test("free commissions: total includes other driver, cash does not",()=>{
 const s=core.empty();s.freeCommissions=[
  {id:"mine",day:"2026-11-30",amountCents:1000,beneficiary:"",paidByMe:true},
  {id:"other",day:"2026-11-30",amountCents:2500,beneficiary:"",paidByMe:false}
 ];
 const row=core.dayTotals(core.validateState(s),"2026-11-30");
 assert.equal(row.commission,3500);assert.equal(row.cashCommission,1000);assert.equal(row.cashReal,-1000);
});
test("backup restores free commissions and rejects duplicates",()=>{
 const s=core.empty();s.freeCommissions=[{id:"one",day:"2026-11-30",amountCents:1700,beneficiary:"",paidByMe:true}];
 assert.deepEqual(core.readBackup(core.backup(s)).freeCommissions,s.freeCommissions);
 assert.throws(()=>core.validateState({...s,freeCommissions:[...s.freeCommissions,...s.freeCommissions]}),/doublon|invalide/i);
});
test("edited commission persists, restores, and rejects decimals",()=>{
 const c=makeController({load:()=>core.empty(),save:()=>{}});
 c.plan({id:"ride-1",kind:"reservation",from:"A",to:"B",date:"2026-11-30",time:"08:00",commissionCents:1000,driverIsMe:true});
 c.editCourse("ride-1",{commissionCents:1700});
 assert.equal(c.snapshot().courses[0].commissionCents,1700);
 assert.equal(core.readBackup(c.backup()).courses[0].commissionCents,1700);
 c.editCourse("ride-1",{commissionCents:0});
 assert.equal(c.snapshot().courses[0].commissionCents,0);
 assert.throws(()=>c.editCourse("ride-1",{commissionCents:1250}),/entiers/);
});

test("editing an archived cash ride replaces commission without duplicating payment",()=>{
 const c=makeController({load:()=>core.empty(),save:()=>{}});
 c.plan({id:"cash-ride",kind:"reservation",from:"A",to:"B",date:"2026-11-30",time:"08:00",commissionCents:1000,driverIsMe:true});
 c.load("cash-ride");c.start("cash-ride");c.finish("cash-ride");c.cash("cash-ride",5000);
 const initial=c.snapshot();assert.equal(initial.ledger.length,1);
 const day=core.paymentDay(initial.courses[0].finishedAt);
 assert.equal(c.daily(day).hotelCommission,1000);
 c.editCourse("cash-ride",{commissionCents:1700});
 assert.equal(c.snapshot().ledger.length,1);
 assert.equal(c.daily(day).hotelCommission,1700);
 assert.equal(c.daily(day).cashReal,3300);
 assert.equal(core.readBackup(c.backup()).courses[0].commissionCents,1700);
});
test("editing a free commission replaces the entry instead of adding a duplicate",()=>{
 const c=makeController({load:()=>core.empty(),save:()=>{}});
 const item={id:"free-1",day:"2026-11-30",amountCents:1000,beneficiary:"",paidByMe:true};
 c.saveFreeCommission(item);c.saveFreeCommission({...item,amountCents:1700});
 assert.equal(c.snapshot().freeCommissions.length,1);
 assert.equal(c.daily("2026-11-30").freeCommission,1700);
 assert.equal(c.daily("2026-11-30").cashCommission,1700);
});

test("older backup without freeCommissions restores with an empty register",()=>{
 const old=core.empty();delete old.freeCommissions;
 const raw=JSON.stringify({format:"mon-taxi-android-autonome",version:1,createdAt:"2026-11-29T12:00:00Z",state:old});
 const restored=core.readBackup(raw);
 assert.deepEqual(restored.freeCommissions,[]);
});
test("restored free commissions preserve payer distinction and totals",()=>{
 const c=makeController({load:()=>core.empty(),save:()=>{}});
 c.saveFreeCommission({id:"mine",day:"2026-11-30",amountCents:1000,beneficiary:"",paidByMe:true});
 c.saveFreeCommission({id:"other",day:"2026-11-30",amountCents:2500,beneficiary:"",paidByMe:false});
 const restored=core.readBackup(c.backup());
 const row=core.dayTotals(restored,"2026-11-30");
 assert.equal(row.commission,3500);
 assert.equal(row.cashCommission,1000);
});

// Les limites horaires utilisent l'heure initiale, jamais l'heure de prise en charge modifiée.
test("DoubleTree day/night boundaries and Papa eligibility",()=>{
 const cases=[["06:59","night"],["07:00","day"],["22:59","day"],["23:00","night"],["2026-11-30T23:15","night"]];
 for(const [time,period] of cases){const result=core.doubleTreePriority(time);assert.equal(result.period,period);assert.equal(result.papaEligible,period==="day");}
 assert.deepEqual(core.doubleTreePriority("14:00").priority,["Day","Papa","Solat","Night"]);
 assert.deepEqual(core.doubleTreePriority("02:30").priority,["Night","Day","Papa","Solat"]);
 assert.throws(()=>core.doubleTreePriority("25:00"),/invalide/);
});

test("DoubleTree pots never send messages, Solat requires SMS",()=>{
 for(const name of ["Day","Night","Papa"]){const route=core.doubleTreeCommissionRouting(name,"14:00");assert.equal(route.pot,name);assert.equal(route.channel,"pot");assert.equal(route.notify,false);}
 const solat=core.doubleTreeCommissionRouting("Solat","23:15");assert.equal(solat.pot,null);assert.equal(solat.channel,"sms");assert.equal(solat.notify,true);
 assert.throws(()=>core.doubleTreeCommissionRouting("Papa","23:00"),/Papa ne fait pas Night/);
 assert.throws(()=>core.doubleTreeCommissionRouting("Inconnu","10:00"),/inconnu/);
});

test("DoubleTree pot totals include paid courses only, with no double count",()=>{
 const state=core.empty();state.hotels=[{id:"hotel-dt",name:"DoubleTree"}];
 state.courses=[
  {id:"paid-day",hotelId:"hotel-dt",doubleTreeAssignee:"Day",scheduledAt:"2026-11-30T14:00",commissionCents:1000},
  {id:"unpaid-papa",hotelId:"hotel-dt",doubleTreeAssignee:"Papa",scheduledAt:"2026-11-30T15:00",commissionCents:1000},
  {id:"paid-solat",hotelId:"hotel-dt",doubleTreeAssignee:"Solat",scheduledAt:"2026-11-30T23:30",commissionCents:1500},
  {id:"paid-other",hotelId:"other",doubleTreeAssignee:"Night",scheduledAt:"2026-11-30T23:30",commissionCents:2000}
 ];
 state.ledger=[{courseId:"paid-day"},{courseId:"paid-solat"},{courseId:"paid-other"}];
 assert.deepEqual(core.doubleTreePotTotals(state),{Day:1000,Night:0,Papa:0});
});

test("Solat SMS draft includes DoubleTree hotel and original exact time",()=>{
 assert.equal(core.doubleTreeSolatSms("DoubleTree Brussels","2026-11-30T23:15"),"DoubleTree Brussels — réservation à 23h15 (Solat).");
 assert.throws(()=>core.doubleTreeSolatSms("Other Hotel","14:00"),/DoubleTree/);
});

test("driver filters preserve manual priority and van can serve car",()=>{
 const state=core.empty();state.drivers=[
  {id:"a",name:"Zed",phone:"12345",vehicle:"van",shift:"night"},
  {id:"b",name:"Alice",phone:"23456",vehicle:"car",shift:"day"},
  {id:"c",name:"Bob",phone:"34567",vehicle:"van",shift:"both"}
 ];
 assert.deepEqual(core.filteredDrivers(state,{vehicle:"car"}).map(x=>x.id),["a","b","c"]);
 assert.deepEqual(core.filteredDrivers(state,{vehicle:"van"}).map(x=>x.id),["a","c"]);
 assert.deepEqual(core.filteredDrivers(state,{shift:"day",vehicle:"van"}).map(x=>x.id),["c"]);
 assert.deepEqual(core.filteredDrivers(state,{sort:"az"}).map(x=>x.id),["b","c","a"]);
 assert.deepEqual(core.filteredDrivers(state,{sort:"priority"}).map(x=>x.id),["a","b","c"]);
});

test("unexpected expenses are dated daily but deducted only from monthly result",()=>{
 const state=core.empty();
 state.entries["2026-12-12"]={cash:30000,cardGross:0,appli:0,commission:0,fuel:3000,expense:4000,invoiceHt:0};
 const daily=core.dayTotals(state,"2026-12-12");
 assert.equal(daily.expense,4000);
 assert.equal(daily.result,27000);
 const monthly=core.monthTotals(state,"2026-12");
 assert.equal(monthly.expense,4000);
 assert.equal(monthly.result,23000);
});

const assert=require("node:assert/strict");
const {display,chronological}=require("./planning-view.js");
const courses=[
 {id:"b",kind:"direct",date:"2026-12-03",time:"16:00",vehicle:"van",departure:"DoubleTree",destination:"BRU",room:"305",clientName:"Dupont",fixedPriceEnabled:true,fixedPrice:"45,00"},
 {id:"a",kind:"reservation",date:"2026-12-03",time:"09:00",departure:"Gare",destination:"Centre"},
 {id:"c",kind:"free",date:"2026-12-04",time:"08:00",departure:"GPS",destination:""}
];
assert.deepEqual(chronological(courses).map(c=>c.id),["a","b","c"]);
assert.deepEqual(chronological(courses,true).map(c=>c.id),["c","b","a"]);
assert.deepEqual(courses.map(c=>c.id),["b","a","c"]);
const view=display(courses[0],"2026-12-03");
assert.equal(view.date,"");
assert.equal(view.time,"16:00");
assert.equal(view.vehicle,"Van");
assert.equal(view.passenger,"Ch. 305 · Dupont");
assert.equal(view.fixedPrice,"45,00");
assert.equal(display(courses[1],"2026-12-02").date,"2026-12-03");
assert.equal(display({room:"",clientName:"Martin"}).passenger,"Martin");
assert.equal(display({room:"101",clientName:""}).passenger,"Ch. 101");
console.log("Planning presentation: OK");

const order=require("./planning-view.js").createPlanningOrder();
const dates=[{date:"03/12/2026",time:"08:00"},{date:"02/12/2026",time:"15:00"},{date:"02/12/2026",time:"09:00"}];
assert.deepEqual(order.list(dates).map(c=>c.time),["09:00","15:00","08:00"]);
order.toggle();
assert.deepEqual(order.list(dates).map(c=>c.time),["08:00","15:00","09:00"]);
order.enter();
assert.equal(order.descending,false);
assert.deepEqual(order.list(dates).map(c=>c.time),["09:00","15:00","08:00"]);

const {pickupNavigationUrl,reassignDriver}=require("./planning-view.js");
const original={id:"42",driver:"Moi",departure:"The Standard Hotel",destination:"BRU",status:"planned",amount:50};
const toOther=reassignDriver(original,"Chauffeur A");
assert.equal(toOther.driver,"Chauffeur A");
assert.equal(original.driver,"Moi");
assert.equal(toOther.status,"planned");
assert.equal(toOther.amount,50);
assert.equal(reassignDriver(toOther,"Moi").driver,"Moi");
assert.equal(reassignDriver(toOther,"Chauffeur B").driver,"Chauffeur B");
assert.throws(()=>reassignDriver(original," "));
assert.equal(pickupNavigationUrl(original),"https://waze.com/ul?q=The%20Standard%20Hotel&navigate=yes");
assert.equal(pickupNavigationUrl({destination:"BRU"}),null);
assert.equal(display(toOther).driver,"Chauffeur A");

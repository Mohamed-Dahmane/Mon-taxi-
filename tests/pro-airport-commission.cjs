"use strict";
const assert=require("node:assert/strict"),core=require("../refonte/clean-core");
for(const [hotel,brucar,bruvan,crlcar,crlvan] of [
 ["DoubleTree",10,10,20,20],["The Standard",10,15,25,25],
 ["Marriott Bourse",10,10,30,30],["Marriott Brussels",10,15,20,20],
 ["Brussels Marriott Grand Place",10,10,20,20],["Thon Rogier",10,15,20,20],
 ["Hôtel Autre",10,15,30,30],
])for(const [vehicle,bru,crl] of [["car",brucar,crlcar],["van",bruvan,crlvan]]){
 assert.equal(core.defaultAirportCommission(hotel,vehicle,hotel,"BRU","dropoff"),bru);
 assert.equal(core.defaultAirportCommission(hotel,vehicle,hotel,"CRL","dropoff"),crl);
 assert.equal(core.defaultAirportCommission(hotel,vehicle,hotel,"CRL","dropoff",true),crl);
 assert.equal(core.defaultAirportCommission(hotel,vehicle,hotel,"BRU","dropoff",true),bru);
 assert.equal(core.defaultAirportCommission(hotel,vehicle,"Airport Charleroi",hotel,"pickup"),crl);
}
assert.equal(core.defaultAirportCommission("Hôtel Autre","car","A","Rue de Charleroi","dropoff"),null);
assert.equal(core.defaultAirportCommission("","car","A","CRL","dropoff"),null);
assert.equal(core.defaultAirportCommission("", "van", "A", "BRU", "dropoff", true),15);
assert.equal(core.defaultAirportCommission("", "", "A", "CRL", "dropoff", true),30);
for(const [destination,car,van] of [["Airport BRU",10,15],["Airport Charleroi",10,15],["Gare du Midi",0,0]]){
 assert.equal(core.defaultAirportCommission("", "car","Hôtel",destination,"dropoff",true,true),car);
 assert.equal(core.defaultAirportCommission("", "van","Hôtel",destination,"dropoff",true,true),van);
}
assert.equal(core.defaultAirportCommission("Marriott Grand Place","van","Airport Charleroi","Hôtel","pickup",true,true),10);
for(const kind of ["reservation","direct"]){
 const fields={kind,commissionCents:2500,contactName:"Day",orderer:""};
 assert.deepEqual(core.commissionMessage({...fields,hotelName:"The Standard"}),{channel:"whatsapp",text:""});
 assert.deepEqual(core.commissionMessage({...fields,hotelName:"Deux Dominicaines",commissionCents:1000,to:"BRU",time:"12:00"}),{channel:"sms",text:kind==="reservation"?"Deux Dominicaines Time: 12:00   10 €":"Deux Dominicaines   10 €"});
 assert.equal(core.commissionMessage({...fields,hotelName:"DoubleTree"}),null);
 assert.equal(core.commissionMessage({...fields,hotelName:"The Standard",orderer:"Autre personne"}).channel,"sms");
}
console.log("PASS: BRU/CRL voiture/van, exceptions, autres hôtels 30 €, absence de tarif hors aéroport.");

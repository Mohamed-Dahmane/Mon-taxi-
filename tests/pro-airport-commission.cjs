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
for(const hotel of ["DoubleTree by Hilton Brussels City","The Standard Hotel"]){
 for(const vehicle of ["car","van"]){
  for(const orderDefaults of [false,true]){
   assert.equal(core.defaultAirportCommission(hotel,vehicle,hotel,"Gare du Midi","dropoff",true,orderDefaults),null);
   assert.equal(core.defaultAirportCommission(hotel,vehicle,hotel,"Bruxelles-Midi / Brussel-Zuid","dropoff",true,orderDefaults),null);
  }
  assert.equal(core.defaultAirportCommission(hotel,vehicle,"Gare du Midi",hotel,"pickup",true,true),0);
 }
}
for(const kind of ["reservation","direct"]){
 const fields={kind,commissionCents:2500,contactName:"Day",orderer:""};
 assert.deepEqual(core.commissionMessage({...fields,hotelName:"The Standard"}),{channel:"whatsapp",text:""});
 assert.deepEqual(core.commissionMessage({...fields,hotelName:"Deux Dominicaines",commissionCents:1000,to:"BRU",time:"12:00"}),{channel:"sms",text:kind==="reservation"?"Deux Dominicaines 🕒 12:00   10 €":"Deux Dominicaines   10 €"});
 assert.equal(core.commissionMessage({...fields,hotelName:"DoubleTree"}),null);
 assert.equal(core.commissionMessage({...fields,hotelName:"The Standard",orderer:"Autre personne"}).channel,"sms");
}
console.log("PASS: BRU/CRL voiture/van, exceptions, autres hôtels 30 €, absence de tarif hors aéroport.");
for(const origin of ["Gare du Midi","Bruxelles-Midi / Brussel-Zuid","Airport BRU","Aéroport de Charleroi"]){
 for(const vehicle of ["car","van"])assert.equal(core.defaultAirportCommission("",vehicle,"Quai de Hembeek 23, Bruxelles",origin,"dropoff",true,true),10);
}
assert.equal(core.defaultAirportCommission("","van","Airport BRU","Quai de Hembeek","pickup",true,true),15);
assert.equal(core.defaultAirportCommission("","van","Centre-ville","Quai de Hembeek","dropoff",true,true),null);
const named={id:"target",name:"Tx Van Mohamed 70",phone:"+32000000000"};
assert.equal(core.quaiHembeekContact([],[{id:"wrong",name:"Mohamed 70"},named]).row,named);
assert.equal(core.quaiHembeekContact([],[named,{...named,id:"duplicate"}]),null);
assert.equal(core.quaiHembeekContact([{...named,id:"linked",driverId:named.id}],[named]).kind,"contact");
assert.equal(core.commissionMessage({kind:"reservation",time:"08:00",from:"Quai de Hembeek",to:"Gare du Midi",orderer:named.name,commissionCents:1000}).text,"Quai de Hembeek 🕒 08:00   10 €");

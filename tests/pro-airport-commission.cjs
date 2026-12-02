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
 assert.equal(core.defaultAirportCommission(hotel,vehicle,"Airport Charleroi",hotel,"pickup"),crl);
}
assert.equal(core.defaultAirportCommission("Hôtel Autre","car","A","Rue de Charleroi","dropoff"),null);
assert.equal(core.defaultAirportCommission("","car","A","CRL","dropoff"),null);
console.log("PASS: BRU/CRL voiture/van, exceptions, autres hôtels 30 €, absence de tarif hors aéroport.");

"use strict";
const assert=require("node:assert/strict");
const create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const point=core.parseWazePoint;
assert.deepEqual(point("Utilisez Waze : https://waze.com/ul?ll=50.9%2C4.48&navigate=yes"),{latitude:50.9,longitude:4.48});
assert.deepEqual(point("waze://?ll=-3.2145678,-90.1234567"),{latitude:-3.2145678,longitude:-90.1234567});
const airport=point("https://waze.com/ul/hu151tct9s");
assert.equal(airport.latitude.toFixed(7),"50.8971906");
assert.equal(airport.longitude.toFixed(7),"4.4791818");
assert.deepEqual(point("https://www.waze.com/live-map?h=u151tct9s"),airport);
for(const value of ["https://waze.com/ul?ll=90.01,0","https://waze.com/ul?ll=0,180.01","https://waze.com/ul?ll=1,2&ll=3,4","https://waze.com/ul?h=u151tct9s&from=1,2","https://waze.com/ul?ll=0,0&to=ll.1,2","https://waze.com/ul/hu151tct9","https://waze.com/ul?q=Rogier","https://waze.com.evil.test/ul?ll=1,2","https://waze.com@outside.test/ul?ll=1,2","https://waze.com/drive/123?ll=1,2","https://waze.com/ul?ll=1,2 https://waze.com/ul?ll=3,4"])assert.equal(point(value),null,value);
const driverGps={latitude:50.850003,longitude:4.351002,accuracy:8,source:"driver-gps"};
const a=create();
for(const id of ["legacy-pickup","legacy-dropoff","legacy-shared","legacy-unclear","legacy-captured"])
 a.savePersonalPlace({id,label:id,...(id==="legacy-captured"?{gps:driverGps}:{})});
a.plan({id:"old-ride",kind:"reservation",from:"Original",to:"Avant",placeRefs:{from:"legacy-pickup",to:"legacy-dropoff"}});
a.plan({id:"old-shared",kind:"reservation",from:"Original",to:"Avant",placeRefs:{from:"legacy-shared",to:"legacy-shared"}});
a.plan({id:"old-gps",kind:"reservation",from:"Hotel",to:"original",placeRefs:{to:"legacy-captured"}});
a.plan({id:"paid",kind:"reservation",from:"Original",to:"Original"});
a.load("paid");a.start("paid");a.finish("paid");a.cash("paid",4200);
const before=a.snapshot(),raw=a.backup();
const failing=create({load:()=>before,save:()=>{throw Error("disk");}});
assert.throws(()=>failing.migrateSavedPlaces(()=>{throw Error("quota");}),/quota/);
assert.deepEqual(failing.snapshot(),before);
let backup;
a.migrateSavedPlaces(x=>{backup=x;});
assert.deepEqual(core.readBackup(backup),before);
const after=a.snapshot();
assert.deepEqual(after.personalPlaces.map(x=>x.id),["legacy-pickup","legacy-shared","legacy-unclear","legacy-captured"]);
for(const k of ["hotels","contacts","drivers","courses","ledger","entries","fixed"])assert.deepEqual(after[k],before[k],k);
a.migrateSavedPlaces(()=>{throw Error("must only run once");});
const row={id:"bru",label:"Bruxelles-National",address:"Leopoldlaan, Zaventem",point:{latitude:50.9,longitude:4.48},pickup:{latitude:50.899,longitude:4.481},dropoff:{latitude:50.901,longitude:4.479}};
a.saveSavedPlace(row);
assert.deepEqual(core.parseSavedPlaceRef(core.savedPlaceRef(row,true)),row.pickup);
assert.deepEqual(core.parseSavedPlaceRef(core.savedPlaceRef(row,false)),row.dropoff);
assert.deepEqual(core.parseSavedPlaceRef(core.savedPlaceRef({...row,pickup:null},true)),row.point);
assert.deepEqual(core.parseSavedPlaceRef(core.savedPlaceRef({...row,dropoff:null},false)),row.point);
assert.deepEqual(core.parseSavedPlaceRef(core.savedPlaceRef({point:{latitude:-3.2145678,longitude:-90.1234567}},true)),{latitude:-3.2145678,longitude:-90.1234567});
for(const invalid of [{...row,id:"dup",label:"Bruxelles National"},{...row,id:"same",label:"Autre"},{...row,dropoff:{latitude:91,longitude:0}}])
 assert.throws(()=>a.saveSavedPlace(invalid));
const current=a.backup();
a.restore(raw);
assert.deepEqual(a.snapshot().savedPlaces,[row]);
assert.ok(!a.snapshot().personalPlaces.some(x=>x.id==="legacy-dropoff"));
a.restore(current);
a.removeSavedPlace("bru");
assert.equal(a.snapshot().savedPlaces.length,0);
assert.deepEqual(a.snapshot().courses,before.courses);
console.log("Ticket 43 : sauvegarde avant migration, redémarrage, imports anciens, anciennes courses, écritures, points par rôle et doublons vérifiés.");

// A legacy Waze URL in the name/address is only routing data. An existing booking
// is repairable by exact, unambiguous point and never changes its own GPS ref.
{
 const link="https://waze.com/ul?ll=50.8361%2C4.3342";
 const extra="https://waze.com/ul?ll=50.8474%2C4.3572";
 const orphan="https://waze.com/ul?ll=50.88%2C4.29";
 const midi={id:"midi",label:"Gare du Midi",address:link,pickup:{latitude:50.836,longitude:4.335}};
 const ro={id:"rogier",label:extra,address:"Place Rogier"};
 const ref=(text)=>core.savedPlaceRef({point:core.parseWazePoint(text)},false);
 assert.equal(core.savedRoutingLabel(midi),"Gare du Midi");
 assert.equal(core.savedRoutingRef(midi,false),ref(link));
 assert.deepEqual(core.parseSavedPlaceRef(core.savedRoutingRef(midi,true)),midi.pickup);
 assert.equal(core.savedRoutingLabel(ro),"Place Rogier");
 const source={...core.empty(),savedPlaces:[midi,ro],courses:[
  {id:"old",status:"planned",from:"Départ",to:link,stops:[extra,orphan],commissionCents:1500},
  {id:"ref",status:"in_progress",from:"Départ",to:link,placeRefs:{to:ref(link)},routeRevision:3},
  {id:"fixed",status:"archived",to:link},
  {id:"unmatched",status:"planned",to:orphan}
 ]};
 const fixed=core.repairSavedWazeCourseLabels(source);
 assert.deepEqual(fixed.courses[0],{...source.courses[0],to:"Gare du Midi",stops:["Place Rogier",orphan],placeRefs:{to:ref(link),stops:[ref(extra),null]}});
 assert.deepEqual(fixed.courses[1],{...source.courses[1],to:"Gare du Midi"});
 assert.deepEqual(fixed.courses.slice(2),source.courses.slice(2));
 assert.equal(fixed.savedPlaces,source.savedPlaces);assert.equal(fixed.ledger,source.ledger);
 assert.equal(core.repairSavedWazeCourseLabels(fixed),fixed);
 const ambiguous={...source,savedPlaces:[...source.savedPlaces,{id:"second",label:"Autre accès",address:link}]};
 assert.equal(core.repairSavedWazeCourseLabels(ambiguous).courses[0].to,link);
 console.log("Libellés Waze : points exacts par rôle, anciens trajets, ambiguïtés et historique préservés.");
}

{
 const link="https://www.waze.com/ul?h=u151tct9s&navigate=yes";
 const point=core.parseWazePoint("https://www.waze.com/ul/hu151tct9s");
 assert.deepEqual(core.parseWazePoint(link),point);
 assert.equal(core.parseWazePoint(link+"&from=elsewhere"),null);
 assert.equal(core.parseWazePoint(link+"&ll=50.8,4.3"),null);
 const legacy="https://www.waze.com/fr/live-map/directions/lieu-personnel";
 const place={id:"midi-pin",label:legacy,address:"Gare du Midi",dropoff:{latitude:50.8361,longitude:4.3342}};
 const ref=core.savedPlaceRef(place,false);
 assert.equal(core.savedRoutingLabel(place),"Gare du Midi");
 const courses=[
  {id:"safe",status:"planned",from:"Départ",to:legacy,placeRefs:{to:ref}},
  {id:"other",status:"planned",to:"https://example.test/other",placeRefs:{to:ref}},
  {id:"unmapped",status:"planned",to:legacy}
 ];
 const fixed=core.repairSavedWazeCourseLabels({...core.empty(),savedPlaces:[place],courses});
 assert.deepEqual(fixed.courses,[{...courses[0],to:"Gare du Midi"},...courses.slice(1)]);
}

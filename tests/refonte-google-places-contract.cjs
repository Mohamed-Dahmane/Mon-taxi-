"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),vm=require("node:vm");
const ui=fs.readFileSync("refonte/course-ui.js","utf8"),native=fs.readFileSync("app/src/main/java/be/montaxi/gestion/MainActivity.java","utf8");
const adapter=fs.readFileSync("app/src/main/java/be/montaxi/gestion/TaxiGooglePlaces.java","utf8"),gradle=fs.readFileSync("app/build.gradle","utf8"),workflow=fs.readFileSync(".github/workflows/android-apk.yml","utf8");
assert.match(gradle,/System\.getenv\('TAXI_GOOGLE_PLACES_ANDROID_KEY'\)/);
assert.match(workflow,/secrets\.TAXI_GOOGLE_PLACES_ANDROID_KEY/);
assert.match(adapter,/initializeWithNewPlacesApiEnabled/);
assert.match(adapter,/CircularBounds\.newInstance\(new LatLng\(lat,lon\),150\)/);
assert.match(adapter,/RankPreference\.DISTANCE/);
assert.match(adapter,/getPlaceTypes\(\)/);
assert.match(adapter,/findAutocompletePredictions\(request\)/);
assert.match(adapter,/prediction\.getTypes\(\)/);
assert.match(adapter,/FetchPlaceRequest.builder\(id,Arrays.asList\(Place.Field.LOCATION\)\)/);
assert.match(adapter,/prediction\.getPlaceId\(\)/);
assert.match(adapter,/compareAndSet\(false,true\)/);
assert.doesNotMatch(adapter,/https?:\/\/|AIza[A-Za-z0-9_-]{25,}/);
assert.match(native,/if\(googlePlaces\(\)\.configured\(\)\)\{\s*googlePlaces\(\)\.nearby[\s\S]*?return;/);
assert.match(native,/if\(googlePlaces\(\)\.configured\(\)\)\{\s*googlePlaces\(\)\.autocomplete[\s\S]*?return;/);
const fallback=native.slice(native.indexOf("private void publishGoogleNearby"),native.indexOf("private void requestTaxiNearby"));
assert.match(fallback,/reverseAndroidStreet/);assert.doesNotMatch(fallback,/reverseTaxiStreet|taxiStreetDatabase|belgium-poi/);
assert.match(native,/else requestLocalNearby\(token,lat,lon\)/);
assert.match(native,/else searchLocalTaxiAddress\(token,query\)/);
for(const method of ["searchNearby","findAutocompletePredictions","fetchPlace"]){const call=adapter.indexOf("client()."+method+"("),guard=adapter.lastIndexOf("reserveRequest()",call);assert.ok(guard>0&&call-guard<160,method+" must reserve before dispatch");}
assert.match(adapter,/\.putInt\("count",count\)\.commit\(\)/);
assert.match(native,/getSubThoroughfare\(\)/);
assert.match(ui,/if\(key==="from"\|\|key==="to"\)\{attachAddressSuggestions\(input\)/);
assert.match(ui,/Google Maps/);
assert.match(ui,/Google Places indisponible — saisie manuelle possible/);
const config=fs.readFileSync(".github/workflows/pro-planning-waze-tests.yml","utf8");
assert.match(config,/GOOGLE_PLACES_CONFIGURATION=ABSENTE/);
assert.match(config,/GOOGLE_PLACES_CONFIGURATION=PRESENTE_FORMAT_OK/);
assert.doesNotMatch(config,/print\(key\)|echo.*TAXI_GOOGLE_PLACES_ANDROID_KEY/);
const readable=ui.slice(ui.indexOf("function isReadablePlaceLabel("),ui.indexOf("var addressSearchToken="));
const labels=vm.createContext({});vm.runInContext(readable,labels);
for(const value of ["50.85, 4.35","50,85; 4,35","50.85 4.35","",null])assert.equal(vm.runInContext("isReadablePlaceLabel("+JSON.stringify(value)+")",labels),false);
for(const value of ["DoubleTree","Rue de la Loi 16, 1000 Bruxelles","BRU"])assert.equal(vm.runInContext("isReadablePlaceLabel("+JSON.stringify(value)+")",labels),true);
assert.equal(vm.runInContext('placeKind(["lodging","establishment"])',labels),"Hôtel");
assert.equal(vm.runInContext('placeKind(["embassy","establishment"])',labels),"Institution");
assert.equal(vm.runInContext('placeKind(["store","establishment"])',labels),"Établissement / enseigne");
assert.equal(vm.runInContext('placeKind(["street_address"])',labels),"Adresse");
assert.match(ui,/if\(count>=limit\|\|!key\|\|seen\.has\(key\)\)return false/);
assert.match(ui,/if\(\["from","to"\]\.includes\(field\.name\)\)attachAddressSuggestions\(field\)/);
const helpers=ui.slice(ui.indexOf("function positionDistance("),ui.indexOf("function receiveTaxiLocation("));
const context=vm.createContext({});
vm.runInContext(helpers,context);
assert.equal(vm.runInContext('registeredPickupName("DoubleTree by Hilton Brussels City",[{name:"DoubleTree"}])',context),"DoubleTree");
assert.equal(vm.runInContext('registeredPickupName("Café autre",[{name:"DoubleTree"}])',context),null);
assert.ok(vm.runInContext('positionDistance(50.85,4.35,{latitude:50.85,longitude:4.35})',context)<1);
const bridge=fs.readFileSync("app/src/main/java/be/montaxi/gestion/TaxiContactsBridge.java","utf8");
assert.match(bridge,/navigateWazePlace/);
assert.match(bridge,/appendQueryParameter\("ll",coordinates\)/);
const googleNavigation=bridge.slice(bridge.indexOf("public void navigateWazePlace"),bridge.indexOf("private void openWaze"));
assert.doesNotMatch(googleNavigation,/appendQueryParameter\("q"/);
assert.match(googleNavigation,/seq!=navigationSequence/);
assert.match(native,/checkTaxiArrivalPlace/);
// A selected precise access must win over the generic Brussels Airport GPS fallback.
const arrivalBlock=ui.slice(ui.indexOf('function checkArrival(){'),ui.indexOf('function arrivalSampleValid('));
assert.ok(arrivalBlock.indexOf('if(arrivalCheck.placeId)')>=0,'Selected arrival place branch missing');
assert.ok(arrivalBlock.indexOf('if(arrivalCheck.placeId)')<arrivalBlock.indexOf('isBrusselsAirport(arrivalCheck.to)'),'BRU fallback must not override selected access');
console.log("Google Places: configuration externalisée, branches natives, attribution, rayon et repli Android vérifiés statiquement.");

// A course's opaque references are independent of the locally recorded labels.
const core=require("../refonte/clean-core"),makeController=require("../refonte/course-controller");
let disk=null;const storage={load:()=>disk,save:s=>{disk=JSON.parse(JSON.stringify(s));}};
let c=makeController(storage);
const planned=c.plan({id:"place-course",kind:"reservation",from:"Hôtel du répertoire",to:"CRL",stops:["Arrêt A","Arrêt B"],placeRefs:{from:"hotel-id",to:"airport-id",stops:["stop-a","stop-b"]}});
assert.deepEqual(planned.placeRefs,{from:"hotel-id",to:"airport-id",stops:["stop-a","stop-b"]});
assert.throws(()=>c.plan({id:"bad-ref",from:"Hôtel",to:"Autre",placeRefs:{from:"Google name copied",lat:50.85}}));
assert.throws(()=>c.plan({id:"bad-stop",from:"Hôtel",to:"Autre",stops:["Arrêt"],placeRefs:{stops:["one","two"]}}));
c.editCourse("place-course",{from:"Autre départ"});
assert.equal(c.snapshot().courses[0].placeRefs.from,undefined);
assert.equal(c.snapshot().courses[0].placeRefs.to,"airport-id");
c.load("place-course");c.start("place-course");c.completeStop("place-course",0,0);
assert.throws(()=>c.setStops("place-course",["Arrêt A","Nouveau"],["bad-old-id",null]));
c.setStops("place-course",["Arrêt A","Nouveau"],["stop-a","new-stop"]);
c.changeDestination("place-course","BRU","bru-id");
c=makeController(storage);
assert.deepEqual(c.snapshot().courses[0].placeRefs,{to:"bru-id",stops:["stop-a","new-stop"]});
assert.equal(c.snapshot().courses[0].destinationHistory[0].to,"CRL");
const backup=c.backup();const imported=makeController();imported.restore(backup);
assert.deepEqual(imported.snapshot(),c.snapshot());
c.changeDestination("place-course","Destination manuelle");
assert.equal(c.snapshot().courses[0].placeRefs.to,undefined);
console.log("Place IDs : validation, sauvegarde, arrêts terminés, modification et migration sans coordonnées : OK.");

// Personal labels are driver-authored, persisted locally, and editable without changing place IDs.
assert.match(ui,/personalPlaceLabelsKey="taxi:personal-place-labels:v1"/);
assert.match(ui,/localStorage\.setItem\(personalPlaceLabelsKey,JSON\.stringify\(labels\)\)/);
assert.match(ui,/personalPlaceLabel\(choice\.placeId\)/);
assert.match(ui,/dataset\.personalPlaceRename="true"/);
assert.match(ui,/controller\.saveSavedPlace\(row\)/);

assert.match(ui,/Object\.entries\(personalPlaceLabels\(\)\)/);
assert.match(ui,/choices\.push\(\{label,placeId,source:"personal"\}\)/);
assert.match(ui,/choice\.source==="personal"\?legacyPickupRef\(choice\.placeId\):null/);

// Both navigation and arrival must prioritize the selected precise airport access.
const wazeBlock=ui.slice(ui.indexOf("function launchWaze(c){"),ui.indexOf("function continueAfterStop("));
assert.ok(wazeBlock.indexOf("if(exact)")>=0&&wazeBlock.indexOf("if(exact)")<wazeBlock.indexOf("if(placeId)")&&wazeBlock.indexOf("if(placeId)")<wazeBlock.indexOf("isBrusselsAirport(address)"));

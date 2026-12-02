const assert=require("node:assert/strict");
const places=require("./google-place-search.js");
assert.equal(places.request("Br","session"),null);
assert.deepEqual(places.request("Brussels Airport","session",{regionCode:"BE"}),{input:"Brussels Airport",sessionToken:"session",languageCode:"fr",regionCode:"BE"});
const result=places.predictions({suggestions:[{placePrediction:{placeId:"place-1",text:{text:"Brussels Airport, Zaventem"},structuredFormat:{mainText:{text:"Brussels Airport"},secondaryText:{text:"Zaventem"}}}},{queryPrediction:{text:{text:"irrelevant"}}}]});
assert.equal(result.length,1);
assert.deepEqual(places.selected(result[0]),{label:"Brussels Airport, Zaventem",placeId:"place-1",provider:"google-places"});
assert.throws(()=>places.selected({label:"unknown"}));
console.log("Google Places mapping: OK");

assert.equal(places.endpoint(),"https://places.googleapis.com/v1/places:autocomplete");
assert.equal(places.headers("test-key")["X-Goog-Api-Key"],"test-key");
assert.throws(()=>places.headers(""),/absente/);

(async()=>{
 let called=0;
 const suggestions=await places.autocomplete("Grand Place","session-1",{apiKey:"example",regionCode:"BE",fetch:async(url,init)=>{called++;assert.equal(url,places.endpoint());assert.equal(init.method,"POST");assert.equal(JSON.parse(init.body).input,"Grand Place");return {ok:true,json:async()=>({suggestions:[{placePrediction:{placeId:"x",text:{text:"Grand Place, Bruxelles"}}}]})};}});
 assert.equal(called,1);
 assert.equal(suggestions[0].label,"Grand Place, Bruxelles");
 assert.deepEqual(await places.autocomplete("Gr","session-1",{fetch:()=>{throw Error("Unexpected request")}}),[]);
 await assert.rejects(places.autocomplete("Bruxelles","session-1",{apiKey:"example",fetch:async()=>({ok:false})}),/indisponible/);
})().catch(error=>{console.error(error);process.exitCode=1;});

(async()=>{
 let release;
 const first=new Promise(resolve=>{release=resolve;});
 const controller=places.createController({apiKey:"example",fetch:async(url,init)=>JSON.parse(init.body).input==="Brussels" ? first : {ok:true,json:async()=>({suggestions:[{placePrediction:{placeId:"new",text:{text:"Brussels Airport"}}}]})}});
 const old=controller.suggest("Brussels","token");
 const newer=await controller.suggest("Brussels Airport","token");
 release({ok:true,json:async()=>({suggestions:[{placePrediction:{placeId:"old",text:{text:"Brussels"}}}]})});
 assert.equal(newer[0].placeId,"new");
 assert.deepEqual(await old,[]);
})().catch(error=>{console.error(error);process.exitCode=1;});

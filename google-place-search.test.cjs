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

/* Google Places (New) suggestion adapter. No API key embedded. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TaxiPlaceSearch=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
function normalizePrediction(item){
 const p=item&&item.placePrediction;
 if(!p||typeof p.placeId!=="string")return null;
 const label=String(p.text?.text||"").trim();
 if(!label)return null;
 return {placeId:p.placeId,label,mainText:String(p.structuredFormat?.mainText?.text||label),secondaryText:String(p.structuredFormat?.secondaryText?.text||"")};
}
function predictions(payload){return (Array.isArray(payload?.suggestions)?payload.suggestions:[]).map(normalizePrediction).filter(Boolean);}
function request(input,sessionToken,options={}){
 const query=String(input||"").trim();
 if(query.length<3)return null;
 if(!sessionToken||typeof sessionToken!=="string")throw new Error("Session Google Places manquante");
 const body={input:query,sessionToken,languageCode:options.languageCode||"fr"};
 if(options.regionCode)body.regionCode=options.regionCode;
 if(options.locationBias)body.locationBias=options.locationBias;
 return body;
}
function endpoint(){return "https://places.googleapis.com/v1/places:autocomplete";}
function headers(apiKey){if(typeof apiKey!=="string"||!apiKey.trim())throw new Error("Clé Google Places absente");return {"Content-Type":"application/json","X-Goog-Api-Key":apiKey};}
async function autocomplete(input,sessionToken,config={}){
 const body=request(input,sessionToken,config);
 if(!body)return [];
 if(typeof config.fetch!=="function")throw new Error("Transport Google Places absent");
 const response=await config.fetch(endpoint(),{method:"POST",headers:headers(config.apiKey),body:JSON.stringify(body)});
 if(!response||!response.ok)throw new Error("Recherche Google Places indisponible");
 return predictions(await response.json());
}
function createController(config={}){
 let generation=0;
 return {
  async suggest(input,sessionToken){
   const current=++generation;
   const results=await autocomplete(input,sessionToken,config);
   return current===generation?results:[];
  },
  cancel(){generation++;}
 };
}
function selected(item){if(!item||!item.placeId||!item.label)throw new Error("Lieu non valide");return {label:item.label,placeId:item.placeId,provider:"google-places"};}
return {normalizePrediction,predictions,request,selected,endpoint,headers,autocomplete,createController};
});

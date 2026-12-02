/* User-owned place aliases and usage history. Google-derived place data must not be cached here. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TaxiLocalPlaces=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const normalize=value=>String(value||"").trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ");
function record(input,previous={},now=Date.now()){
 const alias=String(input?.alias||"").trim(),placeId=String(input?.placeId||"").trim();
 if(!alias||!placeId)throw new Error("Nom personnalisé et identifiant du lieu requis");
 return {placeId,alias,uses:Math.max(0,Number(previous.uses)||0)+1,lastUsed:now,favorite:Boolean(input.favorite??previous.favorite)};
}
function upsert(records,input,now=Date.now()){
 const items=Array.isArray(records)?records:[];
 const idx=items.findIndex(item=>item.placeId===input?.placeId);
 const next=record(input,idx>=0?items[idx]:{},now);
 return idx<0?[...items,next]:items.map((item,i)=>i===idx?next:item);
}
function search(records,query,limit=8){
 const q=normalize(query);
 if(!q)return [];
 return (Array.isArray(records)?records:[]).filter(item=>normalize(item.alias).includes(q))
 .sort((a,b)=>Number(Boolean(b.favorite))-Number(Boolean(a.favorite))||Number(b.uses||0)-Number(a.uses||0)||Number(b.lastUsed||0)-Number(a.lastUsed||0))
 .slice(0,limit).map(item=>({...item,source:"local"}));
}
return {record,upsert,search,normalize};
});

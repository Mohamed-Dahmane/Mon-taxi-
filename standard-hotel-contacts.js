"use strict";
// Import staging only. No Samsung writes and no existing directory mutation.
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TaxiStandardContacts=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
 const approved=["Fal","Moncef","Djo","Younes","Yaguy","Adelia","Diego","Soumira","Aline","Sophia","Élisa","Estella"];
 const key=value=>String(value||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g," ").trim();
 const lookup=new Map(approved.map(name=>[key(name),name]));
 function stage(contacts){
  const matches=new Map(),ignored=[];
  for(const entry of Array.isArray(contacts)?contacts:[]){
   const raw=String(entry?.name||"").trim();
   const prefix=/^(?:the\\s+)?standard\\s+hotel\\b[\\s:—–-]*/i;
   if(!prefix.test(raw)){ignored.push(raw);continue;}
   const first=key(raw.replace(prefix,""));
   const name=lookup.get(first);
   const phone=String(entry?.phone||"").trim();
   if(!name||!/^\\+?[0-9][0-9 ()-]{5,23}$/.test(phone)){ignored.push(raw);continue;}
   if(matches.has(name)){ignored.push(raw);continue;}
   matches.set(name,{name,phone,nativeId:String(entry.nativeId||"")});
  }
  return {matched:approved.filter(name=>matches.has(name)).map(name=>matches.get(name)),missing:approved.filter(name=>!matches.has(name)),ignored};
 }
 return Object.freeze({approved:Object.freeze(approved),stage});
});

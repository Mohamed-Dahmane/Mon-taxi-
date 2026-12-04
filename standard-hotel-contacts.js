"use strict";
// Import staging only. No Samsung writes and no existing directory mutation.
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TaxiStandardContacts=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
 const approved=["Fal","Moncef","Djo","Younes","Yaguy","Adelia","Diego","Soumira","Aline","Sophia","Élisa","Estella"];
 const key=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g," ").trim();
 const lookup=new Map(approved.map(name=>[key(name),name]));
 const phoneKey=value=>{let digits=String(value||"").replace(/\D/g,"");if(digits.startsWith("0032"))digits="32"+digits.slice(4);else if(digits.startsWith("0")&&digits.length===10)digits="32"+digits.slice(1);return digits;};
 function stage(contacts){
  const matches=new Map(),ignored=[],conflicts=[];
  for(const entry of Array.isArray(contacts)?contacts:[]){
   const raw=String(entry?.name||"").trim();
   const prefix=/^(?:the\s+)?standard\s+hotel\b[\s:—–-]*/i;
   if(!prefix.test(raw)){ignored.push(raw);continue;}
   const first=key(raw.replace(prefix,""));
   const name=lookup.get(first);
   const phone=String(entry?.phone||"").trim();
   if(!name||!/^\+?[0-9][0-9 ()-]{5,23}$/.test(phone)){ignored.push(raw);continue;}
   if(matches.has(name)){
    const prior=matches.get(name);
    if(phoneKey(prior.phone)!==phoneKey(phone))conflicts.push({type:"same-name-different-phone",name,phones:[prior.phone,phone]});
    ignored.push(raw);continue;
   }
   matches.set(name,{name,phone,nativeId:String(entry.nativeId||"")});
  }
  const owners=new Map();
  for(const entry of matches.values()){
   const number=phoneKey(entry.phone);
   if(owners.has(number)&&owners.get(number)!==entry.name)conflicts.push({type:"same-phone-different-name",names:[owners.get(number),entry.name],phone:entry.phone});
   else owners.set(number,entry.name);
  }
  return {matched:approved.filter(name=>matches.has(name)).map(name=>matches.get(name)),missing:approved.filter(name=>!matches.has(name)),ignored,conflicts};
 }
 function prepareReplacement(config,selection){
  if(!config||typeof config!=="object"||!Array.isArray(config.contacts)||!config.hotels||!config.allowedContacts)throw new TypeError("Répertoire invalide");
  if(!selection||!Array.isArray(selection.matched)||selection.missing?.length)throw new Error("Import incomplet : conserver le répertoire actuel");
  if(selection.conflicts?.length)throw new Error("Numéros ambigus : vérification manuelle obligatoire");
  const normalized=stage(selection.matched.map(c=>({name:"Standard Hotel "+c.name,phone:c.phone,nativeId:c.nativeId})));
  if(normalized.missing.length||normalized.ignored.length||normalized.conflicts.length)throw new Error("Contacts Standard non vérifiés ou numéros en conflit");
  const hotel=Object.keys(config.hotels).find(h=>h==="The Standard"||config.tariffNames?.[h]==="The Standard");
  if(!hotel)throw new Error("Hôtel The Standard introuvable");
  const next=JSON.parse(JSON.stringify(config));
  // Global contacts may also be drivers or referenced by other workflows. Never delete them.
  for(const name of approved)if(!next.contacts.some(c=>key(c)===key(name)))next.contacts.push(name);
  next.allowedContacts[hotel]=approved.slice();
  next.hotels[hotel]=approved[0];
  next.standardHotelPhones=Object.fromEntries(normalized.matched.map(c=>[c.name,c.phone]));
  next.standardHotelContactsRevision=1;
  return next;
 }
 function whatsappUrl(phone,message){
  const digits=String(phone||"").replace(/[ ()-]/g,"");
  if(!/^\+[1-9][0-9]{7,14}$/.test(digits))return null;
  return "https://wa.me/"+digits.slice(1)+"?text="+encodeURIComponent(String(message||""));
 }
 return Object.freeze({approved:Object.freeze(approved),stage,prepareReplacement,whatsappUrl});
});

/* Synchronisation Samsung : préparation et confirmation explicite, jamais d'écriture automatique. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;root.TaxiContactSyncPolicy=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
function key(contact){const phone=String(contact.phone??"").replace(/[^+0-9]/g,"").replace(/^00/,"+");return phone?"tel:"+phone:"nom:"+String(contact.name??"").trim().toLocaleLowerCase("fr");}
function preview(appContacts=[],phoneContacts=[],excluded=[]){
 const blocked=new Set(excluded),app=new Map(appContacts.map(c=>[key(c),c])),phone=new Map(phoneContacts.map(c=>[key(c),c]));
 const toApp=[],toPhone=[],conflicts=[];
 for(const [id,c] of phone)if(!app.has(id)&&!blocked.has(id))toApp.push(c);
 for(const [id,c] of app)if(!phone.has(id)&&!blocked.has(id))toPhone.push(c);
 for(const [id,c] of app)if(phone.has(id)){
  const other=phone.get(id);
  if(!blocked.has(id)&&String(c.name??"").trim()!==String(other.name??"").trim())conflicts.push({id,app:c,samsung:other});
 }
 return {toApp,toPhone,conflicts,requiresConfirmation:true};
}
function approvedChanges(plan,approved=false){
 if(!approved) return {toApp:[],toPhone:[],conflicts:[],approved:false};
 return {...plan,conflicts:[],approved:true}; // Les conflits restent à résoudre individuellement.
}
return {preview,approvedChanges};
});

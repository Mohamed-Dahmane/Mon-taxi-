/* Protection d'import Samsung : aucune suppression du répertoire du téléphone. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;root.TaxiContactImportPolicy=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const normalizePhone=value=>String(value??"").replace(/[^+0-9]/g,"").replace(/^00/,"+");
const normalizeName=value=>String(value??"").trim().replace(/\s+/g," ").toLocaleLowerCase("fr");
function fingerprint(contact){const phone=normalizePhone(contact.phone);return phone?"tel:"+phone:"nom:"+normalizeName(contact.name);}
function importContacts(existing=[],incoming=[],excluded=[],allowReimport=false){
 const blocked=new Set(excluded),seen=new Set(existing.map(fingerprint));
 const added=[],skipped=[];
 for(const item of incoming){
  const key=fingerprint(item);
  if(!key||key==="nom:"||(!allowReimport&&blocked.has(key))||seen.has(key)){skipped.push(item);continue;}
  seen.add(key);added.push({...item,source:"samsung"});
 }
 return {contacts:[...existing,...added],added,skipped,excluded:[...blocked]};
}
function excludeDeleted(excluded=[],contact){return [...new Set([...excluded,fingerprint(contact)])];}
return {fingerprint,importContacts,excludeDeleted};
});

(function(){
"use strict";
const KEY="montaxi:hotel-commissions:directory-v1";
const norm=s=>String(s||"").trim().toLocaleLowerCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const reserved=new Set(["night","day","papa","papas","fal","moncef","djo","jonas","yaguy","celine","adelia","diego","estella","sumira","aline","sophia"].map(norm));
function isProtectedHotel(d,name){return /^(?:double\s?tree|the standard)\b/.test(norm(d.tariffNames?.[name]||name))}
function reservedContacts(d){
  const names=new Set([...reserved,...(d.referralOnlyContacts||[]).map(norm),...(d.standardReceptionNames||[]).map(norm),...Object.values(d.doubleTreeContactNames||{}).map(norm)]);
  for(const [hotel,contact] of Object.entries(d.hotels)){
    if(!isProtectedHotel(d,hotel))continue;
    for(const name of [contact,...(d.allowedContacts?.[hotel]||[])])if(name&&!linkedDriver(d,name))names.add(norm(name));
  }
  return names;
}
const dialog=document.createElement("dialog");
dialog.id="taxiDirectoryEditor";
dialog.setAttribute("aria-labelledby","directoryTitle");
dialog.innerHTML=`
<div class="directory-head"><h2 id="directoryTitle"></h2><button type="button" id="directoryClose" aria-label="Fermer">✕</button></div>
<p id="directoryInfo" class="hint" role="status"></p>
<div class="directory-filters">
 <input id="directorySearch" type="search" autocomplete="off">
 <details id="directoryOptions"><summary>Options</summary>
  <label class="directory-sort" for="directorySort">Tri <select id="directorySort"><option value="priority">Pertinence</option><option value="az">Alphabétique A → Z</option><option value="za">Alphabétique Z → A</option></select></label>
  <div class="directory-add"><input id="directoryNew" placeholder="Nouveau nom" aria-label="Nouveau nom"><button type="button" id="directoryAdd">+ Ajouter</button></div>
  <p class="directory-note">Pour réordonner, maintiens un nom et fais-le glisser. Les contacts d’attribution DoubleTree et The Standard restent séparés des chauffeurs.</p>
 </details>
</div>
<div id="directoryRows"></div>`;
document.body.append(dialog);
const style=document.createElement("style");style.textContent='#taxiDirectoryEditor{width:min(680px,96vw);max-height:90dvh;overflow:auto;background:#111c30;color:#f5f7ff;border:1px solid #4c6485;border-radius:16px;padding:17px}#taxiDirectoryEditor::backdrop{background:#000b}#taxiDirectoryEditor .directory-head{display:flex;align-items:center;justify-content:space-between;gap:10px}#taxiDirectoryEditor button{cursor:pointer;border:1px solid #4c6485;border-radius:8px;background:#203856;color:white;padding:9px;font:inherit}#taxiDirectoryEditor .directory-row{padding:10px 0;border-bottom:1px solid #34435e;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px;align-items:center}#taxiDirectoryEditor .directory-actions{display:flex;flex-wrap:wrap;gap:4px}#taxiDirectoryEditor .directory-row small{display:block;color:#b5c6dc;margin-top:5px}#taxiDirectoryEditor .directory-add{display:flex;gap:8px;margin-top:15px}#taxiDirectoryEditor .directory-add input{flex:1;min-width:0}#taxiDirectoryEditor .directory-note{color:#b5c6dc;font-size:13px}#taxiDirectoryEditor select{width:100%;margin-top:5px}#taxiDirectoryEditor .directory-sort{display:flex;align-items:center;gap:10px;margin:12px 0}#taxiDirectoryEditor .directory-sort select{flex:1;width:auto}#taxiDirectoryEditor button:disabled{opacity:.35;cursor:default}';document.head.append(style);
const $=id=>document.getElementById(id);let mode="hotels";const sortMode={hotels:"priority",drivers:"priority"};const collator=new Intl.Collator("fr",{sensitivity:"base",numeric:true});
function load(){try{const d=JSON.parse(localStorage.getItem(KEY));return d?.hotels&&typeof d.hotels==="object"&&!Array.isArray(d.hotels)?d:null}catch{return null}}
window.taxiHotelDriverContactNames=()=>{
  const d=load();
  if(!d?.hotels)return new Set();
  const reservedNames=reservedContacts(d);
  const names=new Set();
  for(const [hotel,contact] of Object.entries(d.hotels)){
    for(const name of [contact,...(d.allowedContacts?.[hotel]||[])]){
      const key=norm(name).replace(/\s+/g," ");
      if(key&&!reservedNames.has(norm(name))&&(!isProtectedHotel(d,hotel)||linkedDriver(d,name)))names.add(key);
    }
  }
  return names;
};
function save(d){localStorage.setItem(KEY,JSON.stringify(d));window.dispatchEvent(new Event("hotel-commissions-updated"));window.dispatchEvent(new Event("mon-taxi-hotel-sync"));const frame=$("hotelCommissionsFrame");try{frame?.contentWindow?.dispatchEvent(new Event("mon-taxi-hotel-sync"))}catch{}render()}
function drivers(d){
  const reservedNames=reservedContacts(d);
  const contacts=new Map((d.contacts||[]).filter(name=>name&&!reservedNames.has(norm(name))).map(name=>[norm(name),name]));
  const names=[];
  for(const name of d.driverOrder||[]){
    const key=norm(name);
    if(contacts.has(key)){names.push(contacts.get(key));contacts.delete(key)}
  }
  return [...names,...[...contacts.values()].sort(collator.compare)];
}
function hotelNames(d){return [...new Set([...(d.hotelSequence||[]),...Object.keys(d.hotels||{})])].filter(n=>Object.hasOwn(d.hotels,n))}
function orderedNames(d){const base=mode==="hotels"?hotelNames(d):drivers(d);if(sortMode[mode]==="az")return base.slice().sort(collator.compare);if(sortMode[mode]==="za")return base.slice().sort((a,b)=>collator.compare(b,a));return base}
function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;b.addEventListener("click",fn);return b}
function rename(d,oldName,newName,isHotel){newName=newName.trim();if(!newName||oldName===newName)return false;if(isHotel){if(hotelNames(d).some(n=>norm(n)===norm(newName)))return false;Object.defineProperty(d.hotels,newName,{value:d.hotels[oldName],writable:true,enumerable:true,configurable:true});delete d.hotels[oldName];for(const field of ["allowedContacts","tariffNames","hotelAliases","hotelCodes"]){if(d[field]&&Object.hasOwn(d[field],oldName)){Object.defineProperty(d[field],newName,{value:d[field][oldName],writable:true,enumerable:true,configurable:true});delete d[field][oldName]}}for(const field of ["hotelSequence","inactiveCommissionHotels","deletedHotels"]){if(Array.isArray(d[field]))d[field]=d[field].map(n=>n===oldName?newName:n)}}else{if(drivers(d).some(n=>n!==oldName&&norm(n)===norm(newName))||reservedContacts(d).has(norm(newName)))return false;for(const field of ["contacts","driverOrder","archivedDriverNames","contactGroupSequence"]){if(Array.isArray(d[field]))d[field]=d[field].map(n=>n===oldName?newName:n)}for(const [h,n] of Object.entries(d.hotels))if(n===oldName)d.hotels[h]=newName;for(const h of Object.keys(d.allowedContacts||{}))d.allowedContacts[h]=(d.allowedContacts[h]||[]).map(n=>n===oldName?newName:n)}return true}
window.syncTaxiDriverLinks=function(checked,profiles){
  const d=load();
  if(!d||!checked.length)return {updated:0};
  const core=window.TaxiDriverDirectoryCore;
  const searchable=name=>norm(core.driverSearchName(name)).replace(/\s+/g," ");
  const reservedNames=reservedContacts(d);
  const links={...d.driverDirectoryLinks};
  const verified=new Set(checked.map(profile=>profile.id));
  let updated=0,ambiguous=0;
  for(const oldName of drivers(d)){
    const key=norm(oldName);
    const linkedId=links[key];
    let profile;
    if(linkedId){
      profile=checked.find(item=>item.id===linkedId);
    }else{
      const exact=profiles.filter(item=>norm(item.name)===key);
      const matches=exact.length?exact:profiles.filter(item=>searchable(item.name)===searchable(oldName));
      if(matches.length>1){ambiguous++;continue}
      profile=matches[0];
    }
    if(!profile||!verified.has(profile.id))continue;
    const name=profile.name.trim(),next=norm(name);
    if(reservedNames.has(next)||reservedNames.has(searchable(name)))continue;
    if(Object.entries(links).some(([other,id])=>other!==key&&id===profile.id))continue;
    if(oldName!==name&&!rename(d,oldName,name,false))continue;
    if(linkedId===profile.id&&oldName===name)continue;
    delete links[key];
    links[next]=profile.id;
    updated++;
  }
  if(updated){
    d.driverDirectoryLinks=links;
    try{save(d)}catch{return {updated:0,failed:true,ambiguous}}
  }
  return {updated,ambiguous};
};
function linkDirectoryDriver(oldName){
  const eligible=profile=>{
    const directory=load();
    const core=window.TaxiDriverDirectoryCore;
    const name=profile.name.trim();
    if(!directory||!core.validPhone(profile.phone)||!name)return false;
    const reservedNames=reservedContacts(directory);
    if(reservedNames.has(norm(name))||reservedNames.has(norm(core.driverSearchName(name))))return false;
    return !drivers(directory).some(existing=>existing!==oldName&&norm(existing)===norm(name));
  };
  window.openTaxiDrivers(null,{
    filter:eligible,
    selectionHint:"Choisis dans le répertoire la fiche à associer à "+oldName+".",
    onSelect:profile=>{
      const directory=load();
      if(!directory||!drivers(directory).includes(oldName)||!eligible(profile))return false;
      const name=profile.name.trim();
      if(name!==oldName&&!rename(directory,oldName,name,false))return false;
      const links={...directory.driverDirectoryLinks};
      delete links[norm(oldName)];
      links[norm(name)]=profile.id;
      directory.driverDirectoryLinks=links;
      try{save(directory)}catch{return false}
      return true;
    }
  });
}
const contactPanel=document.createElement("section");
contactPanel.hidden=true;
contactPanel.innerHTML=`
<label for="contactHotel">Hôtel</label>
<select id="contactHotel"></select>
<div id="contactHotelDetails" hidden>
 <p id="contactHotelIdentity"></p>
 <div class="directory-actions">
  <button type="button" id="editContactHotel">Modifier la fiche</button>
  <button type="button" id="contactHotelSettings">Paramètres de l’hôtel</button>
 </div>
 <form id="contactHotelForm" hidden>
  <label>Pseudo<input id="contactHotelAlias" autocomplete="off"></label>
  <label>Identifiant visible<input id="contactHotelCode" autocomplete="off"></label>
  <button type="submit">Enregistrer la fiche</button>
  <button type="button" id="cancelContactHotel">Annuler</button>
 </form>
 <h3>Contacts de l’hôtel</h3>
 <div id="hotelContactRows"></div>
 <div class="directory-actions">
  <button type="button" id="addHotelDriver">+ Ajouter un chauffeur</button>
  <button type="button" id="addHotelPerson">+ Ajouter une autre personne</button>
 </div>
 <form id="hotelPersonForm" hidden>
  <label>Nom du contact<input id="hotelPersonName" required autocomplete="off"></label>
  <label>Téléphone (facultatif)<input id="hotelPersonPhone" type="tel" autocomplete="off"></label>
  <button type="submit">Enregistrer le contact</button>
  <button type="button" id="cancelHotelPerson">Annuler</button>
 </form>
</div>`;
dialog.append(contactPanel);
style.textContent+=
  '#taxiDirectoryEditor [hidden]{display:none!important}#contactHotelDetails .directory-actions{margin-top:8px}#contactHotelDetails form{margin-top:12px;padding:12px;border:1px solid #34435e;border-radius:8px}#contactHotelDetails form label{display:block;margin-bottom:8px}#hotelContactRows{margin-bottom:12px}#contactHotelDetails .directory-row{grid-template-columns:1fr}#contactHotelDetails h3{margin-bottom:8px}';
let selectedHotel="",editedPerson="";
window.taxiHotelAlias=name=>{
  const aliases=load()?.hotelAliases;
  return aliases&&Object.hasOwn(aliases,name)?aliases[name]:"";
};
const hotelCaption=name=>window.taxiHotelAlias(name)||(window.TaxiDriverDirectoryCore?.hotelDisplayName(name)??name);
const contactNames=(d,hotel)=>[...new Set([d.hotels[hotel],...(d.allowedContacts?.[hotel]||[])].filter(Boolean))];
const contactPhoneKey=(d,hotel,name)=>JSON.stringify([norm(d.tariffNames?.[hotel]||hotel),norm(name)]);
const linkedDriver=(d,name)=>Object.hasOwn(d.driverDirectoryLinks||{},norm(name))?d.driverDirectoryLinks[norm(name)]:"";
const personOnly=(d,name)=>(d.referralOnlyContacts||[]).includes(norm(name));
function closeContactForms(){
  $("contactHotelForm").hidden=true;
  $("hotelPersonForm").hidden=true;
}
function changeHotelContacts(hotel,change){
  const current=load();
  if(!current||!Object.hasOwn(current.hotels,hotel))return false;
  const message=change(current);
  if(message){
    $("directoryInfo").textContent=message;
    return false;
  }
  try{save(current)}catch{
    $("directoryInfo").textContent="Enregistrement impossible. Réessaie.";
    return false;
  }
  closeContactForms();
  $("directoryInfo").textContent="Modification enregistrée.";
  return true;
}
function setHotelContacts(d,hotel,names,preferred=d.hotels[hotel]){
  d.allowedContacts={...d.allowedContacts,[hotel]:names};
  d.hotels[hotel]=names.includes(preferred)?preferred:"";
}
function renderHotelContacts(d){
  const select=$("contactHotel");
  const hotels=hotelNames(d).sort((a,b)=>collator.compare(hotelCaption(a),hotelCaption(b)));
  if(!hotels.includes(selectedHotel))selectedHotel="";
  select.replaceChildren(new Option("Choisir un hôtel…",""));
  for(const name of hotels){
    const caption=hotelCaption(name);
    select.add(new Option(caption===name?name:caption+" · "+name,name));
  }
  select.value=selectedHotel;
  $("contactHotelDetails").hidden=!selectedHotel;
  if(!selectedHotel)return;
  const hotel=selectedHotel;
  const details=[hotel,d.hotelCodes?.[hotel]].filter(Boolean);
  $("contactHotelIdentity").textContent=details.join(" · ");
  const rows=$("hotelContactRows");
  rows.replaceChildren();
  for(const name of contactNames(d,hotel)){
    const row=document.createElement("div");
    row.className="directory-row";
    const title=document.createElement("strong");
    title.textContent=name+(d.hotels[hotel]===name?" · Principal":"");
    const id=linkedDriver(d,name);
    const phone=id?window.TaxiDriverCommunication?.referrerNumber(name,id):
      d.referrerPhones?.[contactPhoneKey(d,hotel,name)];
    row.append(title);
    if(phone){
      const number=document.createElement("small");
      number.textContent=phone;
      row.append(number);
    }
    const actions=document.createElement("div");
    actions.className="directory-actions";
    if(d.hotels[hotel]!==name){
      actions.append(button("Définir comme principal",()=>changeHotelContacts(hotel,current=>{
        const names=contactNames(current,hotel);
        if(!names.includes(name))return "Ce contact a déjà été retiré.";
        setHotelContacts(current,hotel,names,name);
      })));
    }
    actions.append(id?
      button("Fiche chauffeur",()=>window.openTaxiDrivers(null,{driverId:id})):
      button("Modifier",()=>openPersonForm(d,hotel,name)));
    actions.append(button("Retirer",()=>changeHotelContacts(hotel,current=>{
      setHotelContacts(current,hotel,contactNames(current,hotel).filter(contact=>contact!==name));
    })));
    for(const action of actions.children)action.setAttribute("aria-label",action.textContent+" · "+name);
    row.append(actions);
    rows.append(row);
  }
  if(!rows.children.length)rows.textContent="Aucun contact pour cet hôtel.";
}
function openPersonForm(d,hotel,name=""){
  closeContactForms();
  editedPerson=name;
  $("hotelPersonName").value=name;
  $("hotelPersonPhone").value=name?d.referrerPhones?.[contactPhoneKey(d,hotel,name)]||"":"";
  $("hotelPersonForm").hidden=false;
  $("hotelPersonName").focus();
}
function addDriverContact(hotel){
  const original=load();
  if(!original)return;
  const reservedNames=reservedContacts(original);
  const assigned=contactNames(original,hotel);
  const associatedIds=new Set(assigned.map(name=>linkedDriver(original,name)).filter(Boolean));
  window.openTaxiDrivers(null,{
    selectionHint:"Choisis un chauffeur à ajouter à cet hôtel.",
    filter:profile=>!associatedIds.has(profile.id)&&
      !reservedNames.has(norm(profile.name))&&!$("hotelCommissionsFrame").contentWindow?.isSuspendedContact?.(hotel,profile.name),
    onSelect:profile=>changeHotelContacts(hotel,current=>{
      const key=norm(profile.name);
      const existingLink=Object.entries(current.driverDirectoryLinks||{}).find(([,id])=>id===profile.id);
      const existing=(current.contacts||[]).find(name=>norm(name)===(existingLink?.[0]||key));
      const name=existing||profile.name.trim();
      const names=contactNames(current,hotel);
      if(names.some(contact=>linkedDriver(current,contact)===profile.id))return;
      if($("hotelCommissionsFrame").contentWindow?.isSuspendedContact?.(hotel,name))return "Ce contact est indisponible pour cet hôtel.";
      if(reservedContacts(current).has(norm(name))||linkedDriver(current,name)&&linkedDriver(current,name)!==profile.id){
        return "Ce nom est déjà utilisé par une autre personne.";
      }
      current.contacts=[...new Set([...(current.contacts||[]),name])];
      current.driverDirectoryLinks={...current.driverDirectoryLinks,[norm(name)]:profile.id};
      setHotelContacts(current,hotel,[...new Set([...names,name])]);
    })
  });
}
$("contactHotel").onchange=()=>{
  selectedHotel=$("contactHotel").value;
  closeContactForms();
  render();
};
$("editContactHotel").onclick=()=>{
  const d=load();
  if(!d)return;
  closeContactForms();
  $("contactHotelAlias").value=d.hotelAliases?.[selectedHotel]||"";
  $("contactHotelCode").value=d.hotelCodes?.[selectedHotel]||"";
  $("contactHotelForm").hidden=false;
  $("contactHotelAlias").focus();
};
$("cancelContactHotel").onclick=closeContactForms;
$("contactHotelForm").onsubmit=event=>{
  event.preventDefault();
  const hotel=selectedHotel;
  const alias=$("contactHotelAlias").value.trim();
  const code=$("contactHotelCode").value.trim();
  changeHotelContacts(hotel,d=>{
    if(code&&hotelNames(d).some(name=>name!==hotel&&norm(d.hotelCodes?.[name])===norm(code))){
      return "Cet identifiant est déjà utilisé.";
    }
    d.hotelAliases={...d.hotelAliases,[hotel]:alias};
    d.hotelCodes={...d.hotelCodes,[hotel]:code};
  });
};
$("contactHotelSettings").onclick=()=>{
  dialog.close();
  window.openHotelModule("module",selectedHotel);
};
$("addHotelDriver").onclick=()=>addDriverContact(selectedHotel);
$("addHotelPerson").onclick=()=>{
  const d=load();
  if(d)openPersonForm(d,selectedHotel);
};
$("cancelHotelPerson").onclick=closeContactForms;
$("hotelPersonForm").onsubmit=event=>{
  event.preventDefault();
  const hotel=selectedHotel;
  const typedName=$("hotelPersonName").value.trim();
  const phone=$("hotelPersonPhone").value.trim();
  changeHotelContacts(hotel,d=>{
    if(!typedName)return "Saisis le nom du contact.";
    if(phone&&!window.TaxiDriverDirectoryCore.validPhone(phone))return "Saisis un numéro de téléphone valide.";
    const names=contactNames(d,hotel);
    if(editedPerson&&!names.includes(editedPerson))return "Ce contact a déjà été retiré.";
    const existing=(d.contacts||[]).find(name=>norm(name)===norm(typedName));
    if(existing&&existing!==editedPerson&&(linkedDriver(d,existing)||!personOnly(d,existing)&&!reservedContacts(d).has(norm(existing)))){
      return "Ce nom correspond à un chauffeur. Utilise « Ajouter un chauffeur ».";
    }
    const name=existing||typedName;
    if(names.includes(name)&&name!==editedPerson)return "Ce contact figure déjà dans la liste.";
    if($("hotelCommissionsFrame").contentWindow?.isSuspendedContact?.(hotel,name)){
      return "Ce contact est indisponible pour cet hôtel.";
    }
    if(!existing){
      d.contacts=[...new Set([...(d.contacts||[]),name])];
      d.referralOnlyContacts=[...new Set([...(d.referralOnlyContacts||[]),norm(name)])];
    }
    const phones={...d.referrerPhones};
    const key=contactPhoneKey(d,hotel,name);
    if(editedPerson)delete phones[contactPhoneKey(d,hotel,editedPerson)];
    if(phone)phones[key]=phone;
    d.referrerPhones=phones;
    const updated=editedPerson?names.map(contact=>contact===editedPerson?name:contact):[...names,name];
    setHotelContacts(d,hotel,updated,d.hotels[hotel]===editedPerson&&editedPerson?name:d.hotels[hotel]);
  });
};
function render(){
const d=load();
contactPanel.hidden=mode!=="contacts";
dialog.querySelector(".directory-filters").hidden=mode==="contacts";
$("directoryRows").hidden=mode==="contacts";
if(mode==="contacts"){
  $("directoryTitle").textContent="Personnes de contact (hôtel)";
  $("directoryInfo").textContent=d?"":"Chargement des listes…";
  if(d)renderHotelContacts(d);
  return;
}
$("directoryRows").replaceChildren();$("directoryTitle").textContent=mode==="hotels"?"Liste des hôtels":"Liste des chauffeurs";$("directoryInfo").textContent="";if(!d){$("directoryInfo").textContent="Chargement des listes…";return}$("directorySort").value=sortMode[mode];const base=orderedNames(d);
const query=$("directorySearch").value.trim();
const names=query?base.map(name=>{
  const rank=window.TaxiDriverDirectoryCore.nameSearchRank;
  const labels=mode==="hotels"?[name,hotelCaption(name)]:[name];
  const matches=labels.map(label=>rank(label,query)).filter(value=>value>=0);
  return {name,rank:Math.min(...matches)};
}).filter(item=>Number.isFinite(item.rank)).sort((a,b)=>a.rank-b.rank).map(item=>item.name):base;
if(!names.length)$("directoryRows").textContent=mode==="hotels"?"Aucun hôtel trouvé.":"Aucun chauffeur trouvé.";
names.forEach(name=>{const row=document.createElement("div");row.className="directory-row";const info=document.createElement("div");row.dataset.reorderKey=name;const strong=document.createElement("button");strong.type="button";strong.className="directory-name taxi-hold-handle";strong.textContent=mode==="hotels"?hotelCaption(name):name;strong.title="Maintenir puis déplacer pour changer l’ordre de pertinence";info.append(strong);if(mode==="drivers"&&d.driverDirectoryLinks?.[norm(name)]){const linked=document.createElement("small");linked.textContent="Fiche du répertoire associée";info.append(linked)}if(mode==="hotels"){
 const summary=document.createElement("small");
 const count=contactNames(d,name).length;
 summary.textContent=count?count+" contact"+(count===1?"":"s"):"Aucun contact";
 info.append(summary,button("Personnes de contact",()=>window.openTaxiDirectory("contacts",name)));
}const actions=document.createElement("div");actions.className="directory-actions";if(!(mode==="hotels"&&isProtectedHotel(d,name))){actions.append(button("Modifier",()=>{if(mode==="drivers"){linkDirectoryDriver(name);return}const next=prompt("Nouveau nom",name);if(next===null)return;if(!rename(d,name,next,true)){alert("Nom invalide ou déjà utilisé.");return}save(d)}));actions.append(button("Supprimer",()=>{if(!confirm("Supprimer « "+name+" » du référentiel ?"))return;if(mode==="hotels"){delete d.hotels[name];d.hotelSequence=(d.hotelSequence||[]).filter(n=>n!==name);delete d.allowedContacts?.[name];delete d.hotelAliases?.[name];delete d.hotelCodes?.[name];d.deletedHotels=[...new Set([...(d.deletedHotels||[]),name])]}else{delete d.driverDirectoryLinks?.[norm(name)];d.driverOrder=(d.driverOrder||[]).filter(n=>n!==name);d.contacts=(d.contacts||[]).filter(n=>norm(n)!==norm(name));d.archivedDriverNames=(d.archivedDriverNames||[]).filter(n=>norm(n)!==norm(name));d.contactGroupSequence=(d.contactGroupSequence||[]).filter(n=>norm(n)!==norm(name));for(const h of Object.keys(d.hotels))if(d.hotels[h]===name)d.hotels[h]="";for(const h of Object.keys(d.allowedContacts||{}))d.allowedContacts[h]=d.allowedContacts[h].filter(n=>n!==name)}save(d)}))}row.append(info,actions);$("directoryRows").append(row)})}
window.TaxiHoldReorder.bind($("directoryRows"),{item:'.directory-row',handle:'.directory-name',enabled:()=>sortMode[mode]==='priority'&&!$('directorySearch').value.trim(),onDrop(order){const d=load();if(!d)return false;if(mode==='hotels'){d.hotelSequence=order;d.manualHotelOrder=true}else d.driverOrder=order;save(d);return true;}});
$("directorySearch").oninput=render;
$("directorySort").onchange=()=>{sortMode[mode]=$("directorySort").value;render()};
$("directoryClose").onclick=()=>dialog.close();$("directoryAdd").onclick=()=>{const d=load(),name=$("directoryNew").value.trim();if(!d||!name)return;const existing=mode==="hotels"?hotelNames(d):drivers(d);if(existing.some(n=>norm(n)===norm(name))||(mode==="drivers"&&((d.contacts||[]).some(n=>norm(n)===norm(name))||reservedContacts(d).has(norm(name))))){alert("Ce nom existe déjà ou est réservé aux contacts d’attribution.");return}if(mode==="hotels"){Object.defineProperty(d.hotels,name,{value:"",writable:true,enumerable:true,configurable:true});d.hotelSequence=[...new Set([...(d.hotelSequence||[]),name])];d.allowedContacts=d.allowedContacts||{};Object.defineProperty(d.allowedContacts,name,{value:[],writable:true,enumerable:true,configurable:true});d.deletedHotels=(d.deletedHotels||[]).filter(n=>norm(n)!==norm(name));d.inactiveCommissionHotels=[...new Set([...(d.inactiveCommissionHotels||[]),name])]}else{d.contacts=[...new Set([...(d.contacts||[]),name])];d.driverOrder=[...new Set([...(d.driverOrder||[]),name])]}$("directoryNew").value="";save(d)};
$("directoryNew").addEventListener("keydown",e=>{if(e.key==="Enter")$("directoryAdd").click()});
$("hotelCommissionsFrame").addEventListener("load",()=>{if(dialog.open)render()});
window.addEventListener("mon-taxi-hotel-sync",()=>{if(dialog.open&&mode==="contacts")render()});
window.openTaxiDirectory=function(which,hotel=""){
  $("directorySearch").value="";
  mode=which==="drivers"||which==="contacts"?which:"hotels";
  if(mode==="contacts"){
    selectedHotel=hotel;
    closeContactForms();
  }
  const searchLabel=mode==="hotels"?"Rechercher un hôtel":"Rechercher un chauffeur";
  $("directorySearch").placeholder=searchLabel;
  $("directorySearch").setAttribute("aria-label",searchLabel);
  $("directoryOptions").open=false;
  render();
  if(!dialog.open)dialog.showModal();
  if(mode==="contacts")$("contactHotel").focus();
  if(!load())window.initializeHotelDirectory();
};
})();

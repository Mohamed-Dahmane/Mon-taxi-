/* Structure des menus textuels déroulants ; aucune action métier modifiée. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;root.TaxiMenuStructure=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const sections=[
 {id:"courses",label:"Courses",items:[{id:"reservation",label:"Réservation"},{id:"direct",label:"Course directe"},{id:"free",label:"Course libre"}]},
 {id:"planning",label:"Planning",items:[{id:"today",label:"Aujourd’hui"},{id:"upcoming",label:"À venir"}]},
 {id:"directory",label:"Répertoire",items:[{id:"drivers",label:"Chauffeurs"},{id:"hotels",label:"Hôtels et contacts"},{id:"import-contacts",label:"Importer depuis Samsung"},{id:"sync-contacts",label:"Synchroniser avec Samsung"}]},
 {id:"history",label:"Historique",items:[{id:"archive",label:"Courses terminées"},{id:"trash",label:"Corbeille"}]},
 {id:"settings",label:"Paramètres",items:[{id:"backup",label:"Sauvegarde et restauration"}]}
];
function render(container,onSelect){
 if(!container||typeof container.ownerDocument?.createElement!=="function")throw Error("Conteneur requis");
 const doc=container.ownerDocument;
 for(const section of sections){
  const details=doc.createElement("details"),summary=doc.createElement("summary");
  summary.textContent=section.label;details.append(summary);
  for(const item of section.items){
   const button=doc.createElement("button");button.type="button";button.textContent=item.label;
   button.dataset.action=item.id;button.addEventListener("click",()=>onSelect?.(item.id));
   details.append(button);
  }
  container.append(details);
 }
 return container;
}
return {sections,render};
});

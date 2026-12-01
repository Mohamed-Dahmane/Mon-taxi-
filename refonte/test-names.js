"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync(require("node:path").join(__dirname,"course-ui.js"),"utf8");
const start=source.indexOf("function titleName(value){");
const end=source.indexOf("\ndocument.addEventListener(\"focusout\"",start);
assert(start>=0&&end>start,"Fonction de mise en forme introuvable");
const titleName=vm.runInNewContext(source.slice(start,end)+"\ntitleName");
const cases=[
 ["the standard hôtel","The Standard Hôtel"],
 ["hôtel nh atlanta","Hôtel NH Atlanta"],
 ["ibis brussels","Ibis Brussels"],
 ["jean-pierre","Jean-Pierre"],
 ["d'angelo","D'Angelo"],
 ["mcdonald","McDonald"],
 ["mohamed dahmane","Mohamed Dahmane"],
 ["BRU","BRU"],
 ["",""]
];
for(const [input,expected] of cases)assert.equal(titleName(input),expected,input);
assert.equal(titleName("hôtel du parc"),"Hôtel Du Parc");
assert(source.includes('new Option(titleName(x.name),x.id)'),"Listes déroulantes : affichage uniformisé");
assert(source.includes('h.textContent=titleName(item.name)'),"Répertoires : affichage uniformisé");
assert(source.includes('name:titleName($(\'hotel-name\').value)'),"Nom hôtel normalisé à l'enregistrement");
assert(source.includes('name:titleName($(\'person-name\').value)'),"Nom contact normalisé à l'enregistrement");
assert(!source.includes('titleName($(\'receipt-remark\').value)'),"Les remarques doivent rester libres");
assert(source.includes('h.textContent=c.client?titleName(c.client)'),"Planning : noms clients uniformisés");
assert(source.includes('title.textContent=c.client?titleName(c.client)'),"Historique : noms clients uniformisés");
assert(source.includes('titleName(c.hotelName),titleName(c.driverName)'),"Planning : hôtels et chauffeurs uniformisés");
assert(source.includes('titleName(contact.name)'),"Prévisualisation commission : nom destinataire uniformisé");
assert(source.includes("$('person-name').value=titleName(item.name)"),"Modification : nom de contact mis en forme");
assert(source.includes("$('hotel-name').value=titleName(item.name)"),"Modification : nom d'hôtel mis en forme");
assert(source.includes('"Supprimer "+titleName(item.name)'),"Confirmation : nom mis en forme");
console.log("Capitalisation des noms : tests terminés");

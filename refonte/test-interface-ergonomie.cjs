"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const html = fs.readFileSync(path.join(__dirname, "interface.html"), "utf8");
const ui = fs.readFileSync(path.join(__dirname, "course-ui.js"), "utf8");
function check(pattern, description) { assert.match(html, pattern, description); }
check(/<html lang="fr">/, "Langue de l'interface");
check(/name="viewport"[^>]*viewport-fit=cover/, "Marges système Android");
check(/interactive-widget=resizes-content/, "Redimensionnement au clavier");
check(/\.brand-mark[^}]*\{[^}]*display:grid/, "Monogramme dans l'en-tête");
check(/id="menu-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="main-menu"/, "Menu accessible");
check(/id="main-menu"[^>]*hidden/, "Menu fermé au démarrage");
check(/<h3>Gestion<\/h3>/, "Rubrique Gestion");
check(/<h3>Paramètres<\/h3>/, "Rubrique Paramètres");
check(/data-go="archives">Historique<\/button>/, "Historique dans le menu");
const home = html.match(/<section class="screen" id="home">([\s\S]*?)<\/section>/);
assert.ok(home, "Accueil présent");
assert.doesNotMatch(home[1], /Historique/, "Pas de raccourci Historique en double sur l'accueil");
assert.match(home[1], /data-go="planning">Planning<\/button>/, "Planning accessible directement depuis l’accueil");
assert.match(home[1], /data-go="direct">Direct<\/button>/, "Accès direct à la course directe");
check(/@media\(max-width:350px\)/, "Adaptation aux écrans étroits");
check(/#receipt-share-options[^\n]*display:grid/, "Envoi reçu en grille sans superposition");
check(/#receipt-share-options input[^\n]*font-size:16px/, "Saisie reçu sans zoom automatique Android");
check(/button:focus-visible/, "Navigation clavier visible");
assert.match(ui, /function titleName\(value\)/, "Formatage des noms");
assert.match(ui, /#hotel-name,#person-name,#reservation-client,#direct-client/, "Champs de noms ciblés");
assert.doesNotMatch(ui, /titleName\(\$\('receipt-remark'\)\.value\)/, "Remarques préservées");
assert.match(ui, /successCourse=c\.id;\$\('success-receipt'\)\.hidden=c\.payment\.method==='cash'/, "Confirmation espèces simplifiée sans perdre le reçu en historique");
check(/id="receipt-tab-email"[^>]*aria-pressed="true"[^>]*aria-controls="receipt-email-panel"/, "Onglet e-mail initial");
check(/id="receipt-tab-phone"[^>]*aria-pressed="false"[^>]*aria-controls="receipt-phone-panel"/, "Onglet téléphone initial");
check(/id="receipt-phone-panel"[^>]*hidden/, "Téléphone masqué au démarrage");
check(/id="receipt-email-panel"/, "Panneau e-mail présent");
check(/data-receipt-channel="qr"/, "QR indépendant des onglets");
assert.match(ui, /function selectReceiptContactTab\(tab\)/, "Changement d'onglet défini");
assert.match(ui, /selectReceiptContactTab\("email"\)/, "Réinitialisation de l'onglet e-mail");
assert.match(ui, /b\.id==="receipt-tab-email"\|\|b\.id==="receipt-tab-phone"/, "Actions des deux onglets raccordées");
for (const kind of ["reservation","direct","immediate","free"]) {
 check(new RegExp('article\\[data-course-kind="'+kind+'"\\]'), "Couleur de course : "+kind);
}
assert.match(ui, /box\.dataset\.courseKind=/, "Type de course raccordé aux couleurs");
check(/\.reservation-slots\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, "Grille réservation à emplacements fixes");
assert.match(ui, /if\(c\.kind==="reservation"\)\{\s*const slots=document\.createElement\("div"\)/, "Réservation affichée avec grille dédiée");
assert.match(ui, /\["Date",c\.date\],\["Heure",c\.time\],\["Hôtel",titleName\(c\.hotelName\)\],\["Destination",c\.to\]/, "Date, heure, hôtel et destination dans le bon ordre");
assert.match(ui, /content\.textContent=value\|\|"—"/, "Emplacement préservé si donnée absente");
check(/@media\(max-width:420px\)\{#receipt-share-options>\.receipt-tabs\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/, "Onglets e-mail et téléphone côte à côte sur écran plié");
check(/id="receipt-email"[^>]*type="email"[^>]*inputmode="email"/, "Clavier e-mail adapté");
check(/id="receipt-phone"[^>]*type="tel"[^>]*inputmode="tel"/, "Clavier téléphone adapté");
for (const channel of ["email","whatsapp-link","whatsapp","sms","qr"]) {
 check(new RegExp('data-receipt-channel="'+channel+'"'), "Canal de reçu affiché : "+channel);
 assert.match(ui, new RegExp('b\\.dataset\\.receiptChannel==="'+channel+'"'), "Canal de reçu raccordé : "+channel);
}
assert.doesNotMatch(html, /id="receipt-email"[^>]*\sdisabled(?:\s|>)/, "E-mail non grisé dans le HTML");
assert.match(ui, /c\.kind==="immediate"\?"Course immédiate"/, "Course immédiate nommée correctement dans le planning");
check(/Course libre : démarrage immédiat sans réservation préalable/, "Course libre expliquée sans la confondre avec Immédiate");
assert.match(ui, /controller\.startFree\(\{id,from,to,client:/, "Course libre conservée dans son flux existant");
console.log("Bloc 1 : contrôles statiques interface et ergonomie OK");

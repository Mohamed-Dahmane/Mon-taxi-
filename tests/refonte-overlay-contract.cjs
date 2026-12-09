"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict");
const root="app/src/main/java/be/montaxi/gestion/";
const main=fs.readFileSync(root+"MainActivity.java","utf8"),bridge=fs.readFileSync(root+"TaxiContactsBridge.java","utf8"),overlay=fs.readFileSync(root+"TaxiCourseOverlay.java","utf8");
assert.match(overlay,/static TaxiCourseOverlay instance/);
assert.match(overlay,/new TaxiCourseOverlay\(context\.getApplicationContext\(\)\)/);
assert.match(overlay,/WeakReference<TaxiContactsBridge>/);
assert.match(overlay,/createWindowContext\(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY/);
assert.match(overlay,/registerComponentCallbacks\(configuration\)/);
assert.match(overlay,/onConfigurationChanged\(Configuration config\).*fit\(true\)/);
assert.match(overlay,/Math\.max\(0,Math\.min\(Math\.max\(0,available\.width\(\)-size\)/);
assert.match(overlay,/Math\.max\(0,Math\.min\(Math\.max\(0,available\.height\(\)-size\)/);
assert.match(overlay,/FLAG_NOT_FOCUSABLE/);
assert.match(overlay,/FLAG_ACTIVITY_NEW_TASK/);
assert.match(overlay,/returning\.equals\(state\.getString\("activeCourse",null\)\)/);
// Check the cleanup for the inactive course, not an exact sequence of Java source text.
const sync=bridge.slice(bridge.indexOf("public void syncWazeCourses("),bridge.indexOf("void detachOverlay("));
const missing=sync.match(/if\s*\(\s*!found\s*\)\s*\{([^{}]*)\}/)?.[1];
assert.ok(missing,"Une course absente doit déclencher son propre nettoyage Waze.");
assert.match(missing,/activity\.stopService\(\s*new Intent\(\s*activity\s*,\s*TaxiArrivalService\.class\s*\)\s*\)\s*;/,"Le suivi GPS de l’ancienne course doit s’arrêter.");
const edits=missing.match(/wazeState\(\)\.edit\(\)([\s\S]*?)\.apply\(\)\s*;/)?.[1];
assert.ok(edits,"Le nettoyage de l’état Waze doit être appliqué.");
for(const key of ["activeCourse","returnCourse","arrivalCourse"]){
 assert.ok(edits.includes('.remove("'+key+'")'),"Le nettoyage Waze doit effacer "+key+".");
}
assert.match(missing,/overlay\.hide\(\)\s*;/,"Le bouton flottant doit disparaître.");
assert.match(sync,/else\s*\{[\s\S]*overlay\.show\(active\)\s*;/,"Une course encore active conserve son bouton flottant.");
assert.doesNotMatch(sync.slice(0,sync.indexOf("if(!found)")),/\+\+navigationSequence/,"Une sauvegarde normale ne peut plus annuler Waze.");
assert.match(sync,/TaxiWazeFlow\.routeChanged\(active,navigationCourse,navigationLeg/);
// The archive biometric cancellation adds a nested block before overlay cleanup.
const destroy=main.slice(main.indexOf("protected void onDestroy(){"),main.indexOf("@Override public void onBackPressed()"));
assert.match(destroy,/if\(archivePurgeAuth!=null\)\{[^}]*signal\.cancel\(\);\}/);
assert.match(destroy,/stopTaxiArrivalListener\(\);\s*if\(taxiContacts!=null\)taxiContacts\.detachOverlay\(\);\s*super\.onDestroy\(\);/);
assert.doesNotMatch(main,/onDestroy\(\)[^\n]*hideBubble/);
assert.match(overlay,/detach\(TaxiContactsBridge owner\)\{if\(bridge\.get\(\)==owner\)bridge\.clear\(\);\}/);
const html=fs.readFileSync("refonte/interface.html","utf8");
assert.match(main,/getAssets\(\)\.open\("app\/mercedes-foreground\.webp"\)/);
assert.match(overlay,/getAssets\(\)\.open\("app\/mercedes-foreground\.webp"\)/);
assert.match(overlay,/view\.setImageBitmap\(bitmap\)/);
assert.match(html,/<img id="taxi-header-logo"[^>]+src="app\/mercedes-foreground\.webp"/);
assert.match(html,/<button id="taxi-confirmation-sounds" type="button" aria-pressed="true"/);
assert.doesNotMatch(overlay,/setText\("🚕"\)/);
console.log("Overlay : cycle d’activité indépendant, redimensionnement Fold, retrait sur clôture, retour sécurisé — contrat source OK.");

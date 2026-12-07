"use strict";
const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const ui=fs.readFileSync("refonte/course-ui.js","utf8");
const source=ui.slice(ui.indexOf("function commissionWhatsAppPhone("),ui.indexOf("function openDriverAssignmentSms("));
const opened=[],messages=[],state={contacts:[{id:"h",hotelId:"std",name:"Contact hôtel",phone:"+32470111222"},{id:"foreign",hotelId:"other",phone:"+32470333444"}]};
const course={id:"r",hotelName:"The Standard",hotelId:"std",contactId:"h",phone:"+32470999999",ordererPhone:"+32470888888"};
let confirm=true,loaded;
const ctx={window:{TaxiContacts:{open:url=>opened.push(url)},confirm:()=>confirm},controller:{snapshot:()=>state,load:()=>loaded},playRideSound(){},message:m=>messages.push(m),renderLists(){},renderCashTotals(){},syncCourseBubble(){},show(){},activateCourseBubble(){},selected:null};
vm.createContext(ctx);vm.runInContext(source,ctx);
for(const external of [false,true]){
 loaded={...course,...(external?{chargedByOtherAt:"now",driverName:"Autre"}:{})};
 ctx.loadFromPlanning(course);
 assert.equal(opened.at(-1),"https://wa.me/32470111222");
}
assert.equal(opened.length,2);
confirm=false;ctx.loadFromPlanning(course);assert.equal(opened.length,2);
confirm=true;loaded={...course,contactId:"foreign"};ctx.loadFromPlanning(course);assert.equal(opened.length,2);assert.match(messages.at(-1),/manquant/);
assert.throws(()=>ctx.openStandardHotelWhatsApp({...course,contactId:null},state),/contact/);assert.equal(opened.length,2);
loaded={...course,hotelName:"Autre hôtel"};ctx.loadFromPlanning(course);assert.equal(opened.length,2);
const native=fs.readFileSync("app/src/main/java/be/montaxi/gestion/TaxiReminderReceiver.java","utf8");
assert.match(native,/getBoolean\(SOUND_ENABLED, true\)/);
assert.match(native,/soundEnabled \? \(urgent \? URGENT_CHANNEL : CHANNEL\) : \(urgent \? SILENT_URGENT_CHANNEL : SILENT_CHANNEL\)/);
assert.match(native,/channel\.setSound\(soundEnabled \? ring : null, audio\)/);
const soundSetter=native.slice(native.indexOf("static void setSoundEnabled("),native.indexOf("private static PendingIntent alarm("));
assert.match(soundSetter,/putBoolean\(SOUND_ENABLED, enabled\)/);assert.doesNotMatch(soundSetter,/schedule\(|cancel\(/);
assert.match(native,/manager\.notify\(id, urgent \? 30 : 60, notice\)/);
console.log("Ticket 40 : contact hôtel strict, ouverture manuelle sans texte, aucun repli client, rappels visuels indépendants du son : OK (contrats source).");

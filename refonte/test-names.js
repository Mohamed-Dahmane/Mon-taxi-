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
 ["ibis brussels","IBIS Brussels"],
 ["jean-pierre","Jean-Pierre"],
 ["d'angelo","D'Angelo"],
 ["mcdonald","McDonald"],
 ["mohamed dahmane","Mohamed Dahmane"],
 ["BRU","BRU"],
 ["",""]
];
for(const [input,expected] of cases)assert.equal(titleName(input),expected,input);
assert.equal(titleName("hôtel du parc"),"Hôtel Du Parc");
console.log("Capitalisation des noms : tests terminés");

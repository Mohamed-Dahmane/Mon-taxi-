"use strict";
// Normal operation is the folded portrait screen. Keep the historical matrix
// available for explicit diagnostics and local runs.
const widths=process.env.TAXI_BROWSER_WIDTHS;
const result=widths?widths.split(",").map(Number):[320,350,360,412,560,720,840,920];
if(!result.length||result.some(w=>!Number.isInteger(w)||w<280||w>1200))throw Error("Largeurs de test invalides");
module.exports=result;

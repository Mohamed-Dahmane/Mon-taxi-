/* Commission-only euro integer validation; never applies to fares or payments. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.TaxiCommissionEuros=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
function parse(value){
 const raw=String(value??"").trim();
 if(!/^\d+$/.test(raw))return {valid:false,error:"Commission : saisir un montant entier en euros"};
 const amount=Number(raw);
 if(!Number.isSafeInteger(amount))return {valid:false,error:"Commission trop élevée"};
 return {valid:true,amount};
}
function format(value){
 const result=parse(value);
 return result.valid?result.amount.toLocaleString("fr-BE",{minimumFractionDigits:2,maximumFractionDigits:2})+" €":null;
}
function validatePerVehicle(value,quantity){
 const parsed=parse(value);
 if(!parsed.valid)return parsed;
 const count=Number(quantity);
 if(!Number.isSafeInteger(count)||count<1)return {valid:false,error:"Nombre de véhicules invalide"};
 const total=parsed.amount*count;
 if(!Number.isSafeInteger(total))return {valid:false,error:"Commission totale trop élevée"};
 return {valid:true,amount:parsed.amount,total};
}
function shouldShow(context={}){
 return Boolean(context.commissionApplicable);
}
return {parse,format,shouldShow,validatePerVehicle};
});

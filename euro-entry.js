/* Shared euro-entry parser. User-entered digits are euros, never implicit cents.
   Keep internal cents conversion at the accounting/payment boundary. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.TaxiEuroEntry=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  function parse(value){
    const raw=String(value??"").trim().replace(/\s|\u00a0|€/g,"").replace(",",".");
    if(!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw))return null;
    const euros=Number(raw);
    if(!Number.isFinite(euros)||!Number.isSafeInteger(Math.round(euros*100)))return null;
    return Math.round(euros*100)/100;
  }
  function display(value){
    const euros=parse(value);
    return euros===null?null:euros.toFixed(2).replace(".",",");
  }
  function cents(value){
    const euros=parse(value);
    return euros===null?null:Math.round(euros*100);
  }
  return Object.freeze({parse,display,cents});
});

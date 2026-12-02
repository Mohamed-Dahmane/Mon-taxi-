/* Mon Taxi Pro — normalisation commune Réservation / Course directe.
 * Module sans dépendance DOM : prêt à être branché aux deux formulaires.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  root.TaxiUnifiedBooking=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const clean=value=>String(value??"").trim();
  function normalize(input={},knownHotels=[]){
    const departure=clean(input.departure||input.depart||input.origin||input.hotel);
    const hotel=knownHotels.find(h=>clean(typeof h==="string"?h:h.name).toLocaleLowerCase("fr")===departure.toLocaleLowerCase("fr"));
    const hotelName=hotel?clean(typeof hotel==="string"?hotel:hotel.name):"";
    const contactEnabled=Boolean(hotelName&&input.contactEnabled);
    const contact=contactEnabled?clean(input.contact):"";
    const directTiming=input.kind==="direct"?(input.directTiming==="reserved"?"reserved":"immediate"):null;
    return {
      departure,hotel:hotelName,contactEnabled,contact,
      driver:clean(input.driver||input.chauffeur||"Moi"),
      destination:clean(input.destination),date:clean(input.date),
      time:directTiming==="immediate"?clean(input.now||input.time):clean(input.time),
      kind:input.kind==="direct"?"direct":"reservation",directTiming,
      room:clean(input.room),clientName:clean(input.clientName),
      vehicle:input.vehicle==="van"?"van":"voiture",
      fixedPriceEnabled:Boolean(input.fixedPriceEnabled),
      fixedPrice:input.fixedPriceEnabled?clean(input.fixedPrice):"",
      stops:Array.isArray(input.stops)?input.stops.map(clean).filter(Boolean):[],
      remarks:clean(input.remarks),bags:clean(input.bags)
    };
  }
  function validate(course){
    const errors=[];
    if(!course.departure)errors.push("Départ requis");
    if(!clean(course.driver))errors.push("Chauffeur requis");
    if(!course.destination)errors.push("Destination requise");
    if(!course.time)errors.push("Heure requise");
    if(course.kind==="reservation"&&!course.date)errors.push("Date requise");
    if(course.contactEnabled&&!course.contact)errors.push("Choisir un contact ou décocher Contact de l’hôtel");
    if(course.fixedPriceEnabled&&course.fixedPrice&&!/^\d+(?:[,.]\d{1,2})?$/.test(course.fixedPrice))errors.push("Prix fixe invalide");
    return errors;
  }
  // Mise à jour depuis Planning : ne jamais perdre l'identité, les statuts,
  // les paiements ou les informations métier absentes du formulaire.
  // Une modification de champs ne doit pas clôturer ni encaisser une course.
  const editableFields=new Set([
    "departure","hotel","contactEnabled","contact","destination","date","time",
    "room","clientName","vehicle","fixedPriceEnabled","fixedPrice",
    "stops","remarks","bags","phone","passengers","flight","train",
    "commission","commissionRecipient","kind","directTiming","driver"
  ]);
  function updateFromPlanning(existing={},changes={}){
    const updated={...existing};
    for(const [field,value] of Object.entries(changes)){
      if(!editableFields.has(field))continue;
      if(field==="stops"){
        if(Array.isArray(value))updated.stops=value.map(clean).filter(Boolean);
      }else if(field==="contactEnabled"||field==="fixedPriceEnabled"){
        updated[field]=Boolean(value);
      }else{
        updated[field]=typeof value==="string"?value.trim():value;
      }
    }
    if(Object.hasOwn(changes,"driver")&&!clean(updated.driver))throw new Error("Un chauffeur doit être sélectionné");
    if(updated.contactEnabled===false)updated.contact="";
    if(updated.fixedPriceEnabled===false)updated.fixedPrice="";
    return updated;
  }
  return {normalize,validate,updateFromPlanning};
});

/* Présentation Planning Mon Taxi Pro, sans effet sur les données enregistrées. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  root.TaxiPlanningView=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const str=v=>String(v??"").trim();
  function display(course={},today=""){
    const date=str(course.date);
    const time=str(course.time||course.pickupTime);
    const type=course.kind==="direct"?"Directe":course.kind==="free"?"Libre":"Réservation";
    const room=str(course.room),name=str(course.clientName);
    return {
      id:course.id,date:date&&date!==today?date:"",
      time,type,vehicle:course.vehicle==="van"?"Van":"Voiture",
      departure:str(course.departure||course.origin||course.hotel),
      destination:str(course.destination),
      passenger:[room?"Ch. "+room:"",name].filter(Boolean).join(" · "),
      fixedPrice:course.fixedPriceEnabled?str(course.fixedPrice):"",
      phone:str(course.phone),remarks:str(course.remarks),
      hasStops:Array.isArray(course.stops)&&course.stops.length>0
    };
  }
  function chronological(courses=[],descending=false){
    return [...courses].sort((a,b)=>{
      const key=c=>[str(c.date),str(c.time||c.pickupTime)].join("T");
      const comparison=key(a).localeCompare(key(b));
      return descending?-comparison:comparison;
    });
  }
  return {display,chronological};
});

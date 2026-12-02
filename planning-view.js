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
      driver:str(course.driver||course.chauffeur||"Moi"),
      departure:str(course.departure||course.origin||course.hotel),
      destination:str(course.destination),
      passenger:[room?"Ch. "+room:"",name].filter(Boolean).join(" · "),
      fixedPrice:course.fixedPriceEnabled?str(course.fixedPrice):"",
      phone:str(course.phone),remarks:str(course.remarks),
      hasStops:Array.isArray(course.stops)&&course.stops.length>0
    };
  }
  function pickupNavigationUrl(course={}){
    const pickup=str(course.departure||course.origin||course.hotel);
    if(!pickup)return null;
    return "https://waze.com/ul?q="+encodeURIComponent(pickup)+"&navigate=yes";
  }
  function reassignDriver(course={},driver){
    const selected=str(driver);
    if(!selected)throw new Error("Un chauffeur doit être sélectionné");
    return {...course,driver:selected};
  }
  function dateKey(value){
    const raw=str(value);
    const french=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw);
    if(french)return french[3]+"-"+french[2]+"-"+french[1];
    return raw;
  }
  function chronological(courses=[],descending=false){
    return [...courses].sort((a,b)=>{
      const key=c=>[dateKey(c.date),str(c.time||c.pickupTime)].join("T");
      const comparison=key(a).localeCompare(key(b));
      return descending?-comparison:comparison;
    });
  }
  function createPlanningOrder(){
    let descending=false;
    return {
      get descending(){return descending;},
      toggle(){descending=!descending;return descending;},
      enter(){descending=false;return descending;},
      list(courses){return chronological(courses,descending);}
    };
  }
  return {display,chronological,createPlanningOrder,pickupNavigationUrl,reassignDriver};
});

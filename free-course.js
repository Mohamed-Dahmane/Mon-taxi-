/* Course libre : modèle sans effets secondaires pour les écrans Android/Web. */
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  root.TaxiFreeCourse=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const clean=value=>String(value??"").trim();
  function start({id,departure="Position actuelle (GPS)",destination="",startedAt=""}={}){
    return {id,kind:"free",status:"active",departure:clean(departure),destination:clean(destination),stops:[],startedAt:clean(startedAt),navigationRequested:false};
  }
  function changeDestination(course,address){
    if(course.status!=="active")return course;
    return {...course,destination:clean(address),navigationRequested:false};
  }
  function addStop(course,address){
    const stop=clean(address);
    if(course.status!=="active"||!stop)return course;
    return {...course,stops:[...(course.stops||[]),stop],navigationRequested:false};
  }
  function removeStop(course,index){
    if(course.status!=="active"||!Number.isInteger(index)||index<0||index>=(course.stops||[]).length)return course;
    return {...course,stops:course.stops.filter((_,i)=>i!==index),navigationRequested:false};
  }
  function requestNavigation(course){
    if(course.status!=="active")return {course,error:"Course inactive"};
    const next=(course.stops||[])[0]||course.destination;
    if(!next)return {course,error:"Saisir une destination ou un arrêt pour Waze"};
    return {course:{...course,navigationRequested:true},target:next};
  }
  return {start,changeDestination,addStop,removeStop,requestNavigation};
});

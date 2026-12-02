/* Optional Places suggestions UI: activates only with an explicitly configured provider. */
(function(root){
"use strict";
function attach(input,options={}){
 if(!input||!root.TaxiPlaceSearch||typeof options.search!=="function")return null;
 const doc=input.ownerDocument;
 const list=doc.createElement("div");
 list.className="taxi-places-suggestions";
 list.setAttribute("role","listbox");
 list.setAttribute("aria-label","Suggestions de lieux");
 list.hidden=true;
 input.insertAdjacentElement("afterend",list);
 let timer=null,sequence=0,selecting=false;
 const delay=Number.isFinite(options.delay)?options.delay:250;
 const clear=()=>{list.replaceChildren();list.hidden=true;};
 const refresh=async()=>{
  const current=++sequence,query=input.value.trim();
  clear();
  if(query.length<3)return;
  try{
   const local=typeof options.localSearch==="function"?options.localSearch(query):[];
   const matches=Array.isArray(local)&&local.length&&options.preferLocal!==false?local:await options.search(query);
   if(current!==sequence||!Array.isArray(matches))return;
   for(const place of matches){
    if(!(place?.label||place?.alias)||!place?.placeId)continue;
    const button=doc.createElement("button");
    button.type="button";button.setAttribute("role","option");
    button.textContent=place.label||place.alias;
    button.addEventListener("click",()=>{
     input.value=place.label||place.alias;input.dataset.googlePlaceId=place.placeId;
     selecting=true;input.dispatchEvent(new Event("input",{bubbles:true}));selecting=false;
     options.onSelect?.(place.source==="local"?{label:place.alias,placeId:place.placeId,provider:"local"}:root.TaxiPlaceSearch.selected(place));
     ++sequence;clear();
    });
    list.append(button);
   }
   list.hidden=!list.childElementCount;
  }catch(error){if(current===sequence){clear();options.onError?.(error);}}
 };
 const changed=()=>{if(selecting)return;
  delete input.dataset.googlePlaceId;
  ++sequence;clear();if(timer!==null)clearTimeout(timer);
  timer=setTimeout(()=>{timer=null;refresh();},delay);
 };
 input.addEventListener("input",changed);
 return {refresh, destroy(){++sequence;if(timer!==null)clearTimeout(timer);input.removeEventListener("input",changed);list.remove();}};
}
root.TaxiPlacesInput={attach};
})(typeof window!=="undefined"?window:globalThis);

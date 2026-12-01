// Contrôleur indépendant de l'ancien planning et de l'ancien répertoire.
// Le stockage et le terminal seront injectés seulement après validation.
(function(root){
"use strict";
function create(core,sumupEvent,storage){
  let state=core.validateState(storage?.load()??core.empty());
  function commit(next){const validated=core.validateState(next);if(storage)storage.save(validated);state=validated;}
  function clone(value){return JSON.parse(JSON.stringify(value));}
  const get=id=>{const c=state.courses.find(c=>c.id===id);if(!c)throw Error("Course inconnue");return c};
  function active(id){const c=get(id);if(c.trashed)throw Error("Restaurer la course depuis la corbeille avant toute opération.");return c;}
  function apply(id,event){active(id);commit(core.apply(state,id,event));return clone(get(id))}
  return {
    snapshot:()=>clone(state),
    setStops(id,stops){active(id);commit(core.setStops(state,id,clone(stops)));return clone(get(id));},
    completeStop(id){active(id);commit(core.completeStop(state,id));return clone(get(id));},
    setReceiptProfile(p){commit(core.setReceiptProfile(state,clone(p)));},
    saveDirectory(kind,item,decision){commit(core.saveDirectory(state,kind,clone(item),decision));},
    removeDirectory(kind,id){commit(core.removeDirectory(state,kind,id));},
    moveDirectory(kind,id,delta){commit(core.moveDirectory(state,kind,id,delta));},
    setDay(day,entry){commit(core.setDay(state,day,entry));},
    setFixed(month,cents){commit(core.setFixed(state,month,cents));},
    daily:day=>core.dayTotals(state,day),
    monthly:month=>core.monthTotals(state,month),
    backup:()=>core.backup(state),
    trashCourse(id,excludeRevenue){
      const course=get(id);
      if(typeof excludeRevenue!=="boolean")throw Error("Choix comptable obligatoire.");
      if(course.trashed)throw Error("Course déjà dans la corbeille.");
      if(course.status==="payment_pending"||course.refundPending)throw Error("Paiement ou remboursement en attente.");
      commit({...state,courses:state.courses.map(x=>x.id===id?{...x,trashed:true,accountingExcluded:excludeRevenue?true:!!x.accountingExcluded,trashedAt:new Date().toISOString()}:x)});
    },
    restoreCourse(id,includeRevenue){
      const course=get(id);
      if(course.status==="payment_pending"||course.refundPending)throw Error("Paiement ou remboursement en attente.");
      if(!course.trashed||typeof includeRevenue!=="boolean")throw Error("Choix de restauration obligatoire.");
      commit({...state,courses:state.courses.map(x=>x.id===id?{...x,trashed:false,accountingExcluded:x.status==="archived"?(includeRevenue?false:!!x.accountingExcluded):false}:x)});
    },
    removeCourse(id){
      throw Error("Suppression définitive désactivée tant que la confirmation biométrique Android n’est pas raccordée.");
    },
    clearRideHistory(){
      throw Error("Effacement global désactivé tant que la confirmation biométrique Android n’est pas raccordée.");
    },
    restore(raw){
      if(state.courses.some(c=>c.status==="payment_pending"||c.refundPending))throw Error("Paiement en attente : restauration interdite.");
      const next=core.readBackup(raw);commit(clone(next));
    },
    plan(course){commit(core.addCourse(state,clone(course)));return clone(get(course.id))},
    startFree(course){
      const id=course?.id;
      const next=core.apply(core.apply(core.addCourse(state,{...clone(course),kind:"free",driverIsMe:true,commissionCents:0}),id,{type:"load"}),id,{type:"start"});
      commit(next);return clone(get(id));
    },
    markArrival(id){active(id);commit(core.markArrival(state,id));return clone(get(id));},
    markNoShow(id){const c=active(id);if(c.refundPending)throw Error("Remboursement en attente.");commit(core.markNoShow(state,id));return clone(get(id));},
    load:id=>apply(id,{type:"load"}),
    start:id=>apply(id,{type:"start"}),
    finish:id=>apply(id,{type:"finish"}),
    prepareRefund(id,amountCents){active(id);commit(core.prepareRefund(state,id,amountCents));return clone(get(id))},
    confirmRefund(id,result){active(id);commit(core.confirmRefund(state,id,result));return clone(get(id))},
    refund(id,day,amountCents){active(id);commit(core.recordRefund(state,id,day,amountCents));return clone(get(id))},
    cash(id,cents){active(id);commit(core.recordCash(state,id,cents));return clone(get(id))},
    savePaymentDraft(id,cents){active(id);commit(core.savePaymentDraft(state,id,cents));return clone(get(id));},
    beginSumUp(id,cents,attemptId){
      if(!Number.isSafeInteger(cents)||cents<=0)throw Error("Montant terminal invalide");
      return apply(id,{type:"beginPayment",method:"sumup",amountCents:cents,attemptId});
    },
    receiveSumUp(id,result){
      const event=sumupEvent(get(id),result);
      return event?apply(id,event):clone(get(id));
    }
  };
}
if(typeof module==="object"&&module.exports)module.exports=(storage)=>create(require("./clean-core"),require("./sumup-course-payment"),storage);
else root.createTaxiCourseController=(storage)=>create(root.TaxiCleanCore,root.TaxiSumUpEvent,storage);
})(typeof window==="undefined"?globalThis:window);

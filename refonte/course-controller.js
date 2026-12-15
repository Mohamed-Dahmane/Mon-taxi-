// Contrôleur indépendant de l'ancien planning et de l'ancien répertoire.
// Le stockage et le terminal seront injectés seulement après validation.
(function(root){
"use strict";
function create(core,sumupEvent,storage,options={}){
  let state=core.validateState(storage?.load()??core.empty());
  function commit(next){const validated=core.validateState(next);if(storage)storage.save(validated);state=validated;}
  function clone(value){return JSON.parse(JSON.stringify(value));}
  const get=id=>{const c=state.courses.find(c=>c.id===id);if(!c)throw Error("Course inconnue");return c};
  function commitNewReceipt(next,id){
    const course=next.courses.find(c=>c.id===id);
    if(!options.transportTaxiReceipt||course?.status!=="archived"||!course.payment||course.customerReceiptNumber!==undefined){commit(next);return;}
    const lastCustomerReceiptNumber=(state.lastCustomerReceiptNumber??14999)+1;
    commit({...next,lastCustomerReceiptNumber,courses:next.courses.map(c=>c.id===id?{
      ...c,paymentReceiptLayout:"transport-taxi-v3",customerReceiptNumber:lastCustomerReceiptNumber}:c)});
  }
  function apply(id,event){
    const next=core.apply(state,id,event);
    if(event.type==="paymentConfirmed")commitNewReceipt(next,id);else commit(next);
    return clone(get(id));
  }
  const canReopen=c=>!c.payment&&!c.refundPending&&!c.unresolvedPaymentAttempts?.length&&
    ((c.status==="archived"&&!!c.chargedByOtherAt)||(c.status==="awaiting_payment"&&c.unpaidExplicit===true));
  const canCancel=c=>["planned","loaded","in_progress","awaiting_payment"].includes(c.status)&&!c.cancelledAt&&!c.payment&&!c.refundPending;
  const canMarkFalse=c=>canCancel(c)&&c.status==="planned"&&!c.loadedAt&&!c.startedAt;
  function purgeTrashCourses(ids){
    if(!Array.isArray(ids)||!ids.length||ids.some(id=>typeof id!=="string"))throw Error("Sélection de la corbeille invalide.");
    const selected=new Set(ids);
    if(selected.size!==ids.length)throw Error("Sélection de la corbeille invalide.");
    const available=new Map((state.trash||[]).map(item=>[item.course.id,item]));
    const now=Date.now();
    // Check the whole batch before committing: no partial purge on a stale or protected item.
    for(const id of selected){
      const item=available.get(id);
      if(!item||now-Date.parse(item.deletedAt)>=30*86400000)throw Error("Une course sélectionnée n’est plus dans la corbeille.");
      if(item.course.status==="payment_pending")throw Error("Paiement externe à tracer : conserve cette preuve pendant le délai de récupération.");
    }
    commit({...state,trash:state.trash.filter(x=>!selected.has(x.course.id))});
  }
  return {
    snapshot:()=>clone(state),
    setStops(id,stops,placeIds){
      const c=get(id);
      if(!["planned","loaded","in_progress"].includes(c.status)||c.payment||c.cancelledAt)throw Error("Modification des arrêts impossible");
      if(!Array.isArray(stops)||stops.some(x=>typeof x!=="string"||!x.trim()||x.trim().length>250))throw Error("Arrêt invalide");
      const nextStops=stops.map(x=>x.trim()),index=c.stopIndex||0;
      if(index>nextStops.length||(c.stops||[]).slice(0,index).some((x,i)=>x!==nextStops[i]))throw Error("Les arrêts déjà effectués doivent être conservés");
      const refs=placeIds??nextStops.map((label,i)=>label===(c.stops||[])[i]?(c.placeRefs?.stops?.[i]||null):null);
      if(!Array.isArray(refs)||refs.length!==nextStops.length||refs.slice(0,index).some((v,i)=>v!==(c.placeRefs?.stops?.[i]||null)))throw Error("Les références des arrêts effectués doivent être conservées");
      const next=core.withPlaceRefs({...c,stops:nextStops,stopIndex:index,routeRevision:(c.routeRevision||0)+1},{...c.placeRefs,stops:refs});
      commit({...state,courses:state.courses.map(x=>x.id===id?next:x)});
      return clone(get(id));
    },
    completeStop(id,expectedIndex,expectedRevision){
      const c=get(id),index=c.stopIndex||0;
      if(c.status!=="in_progress"||index>=(c.stops||[]).length||index!==expectedIndex||(c.routeRevision||0)!==expectedRevision)throw Error("Arrêt non disponible ou itinéraire modifié");
      commit({...state,courses:state.courses.map(x=>x.id===id?{...x,stopIndex:index+1}:x)});
      return clone(get(id));
    },
    changeDestination(id,destination,placeId=null){
      const c=get(id),to=String(destination||"").trim();
      if(!["in_progress","awaiting_payment"].includes(c.status)||c.payment||c.unpaidExplicit||c.cancelledAt||!to||to.length>250)throw Error("Modification de destination impossible");
      const next=core.withPlaceRefs({...c,to,status:"in_progress",destinationHistory:[...(c.destinationHistory||[]),{to:c.to,changedAt:new Date().toISOString()}]},{...c.placeRefs,to:placeId});
      delete next.finishedAt;
      if(next.tipCents>0){if(next.paymentDraftCents>next.tipCents)next.paymentDraftCents-=next.tipCents;delete next.tipCents;}
      commit({...state,courses:state.courses.map(x=>x.id===id?next:x)});
      return clone(get(id));
    },
    setReceiptProfile(p){commit(core.setReceiptProfile(state,clone(p)));},
    importDrivers(items){
      let next=state,added=0,duplicates=0,invalid=0;
      for(const item of items){
        if(core.directoryMatches(next,"drivers",item).length){duplicates++;continue;}
        try{
          const candidate=core.saveDirectory(next,"drivers",item);
          core.validateState(candidate);next=candidate;added++;
        }catch(error){invalid++;}
      }
      if(added)commit(next);
      return {added,duplicates,invalid};
    },
    importHotelContacts(hotelId,items){
      if(!state.hotels.some(h=>h.id===hotelId)||!Array.isArray(items))throw Error("Import hôtel invalide.");
      let next=state,added=0,duplicates=0,invalid=0;
      for(const row of items){
        const item={...row,hotelId};
        const matches=core.directoryMatches(next,"contacts",item);
        if(next.contacts.some(c=>c.id===item.id)||matches.some(c=>c.hotelId===hotelId)){duplicates++;continue;}
        try{
          const candidate=core.saveDirectory(next,"contacts",item,matches.length?"keep":undefined);
          core.validateState(candidate);next=candidate;added++;
        }catch(error){invalid++;}
      }
      if(added)commit(next);
      return {added,duplicates,invalid};
    },
    replaceHotelContacts(hotelId,contacts){
      if(!state.hotels.some(h=>h.id===hotelId)||!Array.isArray(contacts)||contacts.length!==12)throw Error("Import hôtel incomplet.");
      const existing=state.contacts.filter(c=>c.hotelId===hotelId);
      const ids=new Set(),names=new Set(),phones=new Set();
      for(const item of contacts){
        if(item.hotelId!==hotelId||!item.id||ids.has(item.id)||names.has(item.name)||!item.phone)throw Error("Contacts hôtel invalides ou en doublon.");
        ids.add(item.id);names.add(item.name);
        let phone=String(item.phone).replace(/\\D/g,"");if(phone.startsWith("0032"))phone="32"+phone.slice(4);else if(/^0\\d{9}$/.test(phone))phone="32"+phone.slice(1);
        if(phones.has(phone))throw Error("Numéro partagé entre contacts.");phones.add(phone);
      }
      let next=clone(state);
      // Une seule validation et une seule sauvegarde : aucun import partiel.
      next.contacts=next.contacts.filter(c=>c.hotelId!==hotelId);
      next.hotels=next.hotels.map(h=>h.id===hotelId&&h.defaultContactId&&!contacts.some(c=>c.id===h.defaultContactId)?{...h,defaultContactId:null}:h);
      for(const item of contacts)next=core.saveDirectory(next,"contacts",clone(item));
      const hotel=next.hotels.find(h=>h.id===hotelId);
      if(hotel.defaultContactId&&!next.contacts.some(c=>c.id===hotel.defaultContactId))next.hotels=next.hotels.map(h=>h.id===hotelId?{...h,defaultContactId:null}:h);
      commit(next);
    },
    saveHotel(hotel,contact,links=[]){
      let next=core.saveDirectory(state,"hotels",{...hotel,defaultContactId:contact?null:hotel.defaultContactId});
      if(contact)next=core.saveDirectory(next,"contacts",{...contact,hotelId:hotel.id},"keep");
      for(const {driverId,id} of links){
        const driver=next.drivers.find(d=>d.id===driverId);
        if(!driver)throw Error("Chauffeur introuvable.");
        if(next.contacts.some(c=>c.hotelId===hotel.id&&c.driverId===driverId))continue;
        const matches=next.contacts.filter(c=>c.hotelId===hotel.id&&!c.driverId&&c.name===driver.name&&c.phone===driver.phone);
        const existing=matches.length===1?matches[0]:null;
        next=core.saveDirectory(next,"contacts",{...existing,id:existing?.id||id,hotelId:hotel.id,driverId,name:driver.name,phone:driver.phone},"keep");
      }
      if(contact)next=core.saveDirectory(next,"hotels",{...hotel,defaultContactId:contact.id});
      commit(next);
    },
    saveDirectory(kind,item,decision){commit(core.saveDirectory(state,kind,clone(item),decision));},
    linkHotelContact(sourceId,links){commit(core.linkHotelContact(state,sourceId,clone(links)));},
    consolidateRegisteredHotels(catalogue,backUp){
      const next=core.consolidateRegisteredHotels(state,catalogue);
      if(next===state)return false;
      core.validateState(next);
      if(typeof backUp!=="function")throw Error("Sauvegarde requise avant la fusion.");
      backUp(core.backup(state));
      commit(next);return true;
    },
    setHotelDirectorySimplified(enabled){commit({...state,hotelDirectorySimplified:enabled===true});},
    removeDirectory(kind,id){commit(core.removeDirectory(state,kind,id));},
    setDriverPriority(id,priorityClass){
      const driver=state.drivers.find(row=>row.id===id);
      if(!driver||![1,2,3].includes(priorityClass))throw Error("Priorité du chauffeur invalide.");
      if(driver.priorityClass===priorityClass)return;
      commit({...state,drivers:state.drivers.map(row=>row.id===id?{...row,priorityClass}:row)});
    },
    reorderVisibleDrivers(ids,from,to){
      if(new Set(ids).size!==ids.length||!ids.includes(from)||!ids.includes(to))throw Error("Sélection invalide.");
      const visible=new Set(ids),rows=state.drivers.filter(d=>visible.has(d.id));
      if(rows.length!==ids.length||rows.some((d,i)=>d.id!==ids[i]))throw Error("Le répertoire a changé. Recommence le déplacement.");
      if(from===to)return;
      const target=ids.indexOf(to);
      rows.splice(target,0,rows.splice(ids.indexOf(from),1)[0]);
      let i=0;
      commit({...state,drivers:state.drivers.map(d=>visible.has(d.id)?rows[i++]:d)});
    },
    moveDirectory(kind,id,delta){commit(core.moveDirectory(state,kind,id,delta));},
    saveFreeCommission(row){commit(core.saveFreeCommission(state,clone(row)));},
    removeFreeCommission(id){commit(core.removeFreeCommission(state,id));},
    setDay(day,entry){commit(core.setDay(state,day,entry));},
    addAppReceipt(row){commit(core.addAppReceipt(state,clone(row)));},
    appReceiptTotals:day=>clone(core.appReceiptTotals(state,day)),
    setFixed(month,cents){commit(core.setFixed(state,month,cents));},
    fixedRows:month=>clone(core.fixedRows(state,month)),
    saveFixedRow(month,row){commit(core.saveFixedRow(state,month,clone(row)));},
    removeFixedRow(month,id){commit(core.removeFixedRow(state,month,id));},
    daily:day=>core.dayTotals(state,day),
    monthly:month=>core.monthTotals(state,month),
    monthToDate:day=>core.monthToDate(state,day),
    period:(from,to)=>core.periodTotals(state,from,to),
    saveRecurring(row){commit(core.saveRecurring(state,clone(row)));},
    previewRecurringImport(rows,from){
      const {added,skipped}=core.importRecurring(state,rows,from);
      return clone({added,skipped});
    },
    importRecurring(rows,from){
      const {state:next,added}=core.importRecurring(state,rows,from);
      if(added.length)commit(next);
      return added.length;
    },
    reviseRecurring(id,row){commit(core.reviseRecurring(state,id,clone(row)));},
    suspendRecurring(id,from){commit(core.suspendRecurring(state,id,from));},
    removeRecurring(id){commit(core.removeRecurring(state,id));},
    recurringTotal:month=>core.recurringTotal(state,month),
    saveExpense(row){commit(core.saveExpense(state,clone(row)));},
    removeExpense(id){commit(core.removeExpense(state,id));},
    importPersonalPlaces(rows){if(state.personalPlaces!==undefined)throw Error("Noms déjà migrés");commit(core.importPersonalPlaces(state,clone(rows)));},
    savePersonalPlace(row){commit(core.savePersonalPlace(state,clone(row)));},
    removePersonalPlace(id){commit(core.removePersonalPlace(state,id));},
    migrateSavedPlaces(backup){
      if(state.placeMigration43||!state.personalPlaces?.length)return;
      backup(core.backup(state));
      commit(core.migrateSavedPlaces(state));
    },
    repairSavedWazeCourseLabels(backup){
      const next=core.repairSavedWazeCourseLabels(state);
      if(next===state)return;
      backup(core.backup(state));
      commit(next);
    },
    saveSavedPlace(row,legacyId){
      if(state.personalPlaces?.length&&!state.placeMigration43)throw Error("La sauvegarde des anciens lieux doit être terminée avant toute modification.");
      const next=core.saveSavedPlace(state,clone(row));
      commit(legacyId?core.removePersonalPlace(next,legacyId):next);
    },
    removeSavedPlace(id){commit({...state,savedPlaces:(state.savedPlaces||[]).filter(row=>row.id!==id)});},
    backup:()=>core.backup(state),
    canReopenCourse(id){return canReopen(get(id));},
    reopenCourse(id){
      const c=get(id);
      if(!canReopen(c))throw Error("Cette course ne peut pas être remise au planning.");
      const next={...c,status:"planned",payment:null};
      for(const field of ["chargedByOtherAt","loadedAt","startedAt","finishedAt","stopIndex","unpaidExplicit",
        "cancelledAt","closureType","nonCompletionReason","paymentDraftCents","paymentDraftCleared","tipCents"])delete next[field];
      commit({...state,courses:state.courses.map(course=>course.id===id?next:course)});
      return clone(get(id));
    },
    canCancelCourse(id){return canCancel(get(id));},
    canMarkFalseCourse(id){return canMarkFalse(get(id));},
    cancelCourse(id){
      const c=get(id);
      if(!canCancel(c))throw Error("Annulation impossible");
      commit({...state,courses:state.courses.map(x=>x.id===id?{...x,status:"awaiting_payment",unpaidExplicit:true,cancelledAt:new Date().toISOString(),commissionCents:c.status==="planned"?0:c.commissionCents}:x)});
      return clone(get(id));
    },
    markFalseCourse(id,reason=""){
      const c=get(id);
      if(!canMarkFalse(c)||typeof reason!=="string"||reason.length>500)throw Error("Fausse course : réservée à une course non chargée.");
      const next={...c,status:"awaiting_payment",unpaidExplicit:true,cancelledAt:new Date().toISOString(),closureType:"false",nonCompletionReason:reason.trim(),commissionCents:0};
      commit({...state,courses:state.courses.map(x=>x.id===id?next:x)});return clone(get(id));
    },
    removeExternallyPaidPendingCourse(id,reference){
      const course=get(id);
      if(course.status!=="payment_pending"||course.refundPending)throw Error("Suppression exceptionnelle indisponible.");
      if(typeof reference!=="string"||!/^T[A-Za-z0-9]{6,32}$/.test(reference.trim()))throw Error("Référence du paiement SumUp requise.");
      const at=new Date().toISOString();
      const evidence={kind:"external_sumup_user_attested",reference:reference.trim(),amountCents:course.payment?.amountCents||0,attestedAt:at,notApiVerified:true,noRefundRequested:true};
      const preserved={...course,externalPaymentDeletionEvidence:evidence};
      commit({...state,trash:[...(state.trash||[]),{course:preserved,ledger:state.ledger.filter(row=>row.courseId===id),deletedAt:at,deletionReason:"external_payment_attested",externalPaymentEvidence:evidence}],courses:state.courses.filter(c=>c.id!==id),ledger:state.ledger.filter(row=>row.courseId!==id)});
    },
    removeCourse(id){
      const course=get(id);
      if(course.status==="payment_pending"||course.refundPending)throw Error("Attends la confirmation du paiement ou du remboursement.");
      commit({...state,trash:[...(state.trash||[]),{course,ledger:state.ledger.filter(row=>row.courseId===id),deletedAt:new Date().toISOString()}],courses:state.courses.filter(c=>c.id!==id),ledger:state.ledger.filter(row=>row.courseId!==id)});
    },
    setDoubleTreeCommissionPot(id,pot){
      const current=get(id),next=core.changeDoubleTreePot(current,pot);
      if(next!==current)commit({...state,courses:state.courses.map(row=>row.id===id?next:row)});
      return clone(next);
    },
    assignDriver(id,driverId){
      const c=get(id);
      if(c.status!=="planned"||c.cancelledAt||c.payment)throw Error("La course a déjà commencé.");
      const driver=driverId?state.drivers.find(d=>d.id===driverId):null;
      if(driverId&&!driver)throw Error("Chauffeur introuvable.");
      const category=driver?.category||(/\bvan\b/i.test(driver?.name||"")?"van":"car");
      if(driver&&(c.vehicle==="van"||c.vehicleType==="van")&&category!=="van")throw Error("Cette course nécessite un chauffeur Van.");
      const next={...c,driverId:driver?.id||null,driverName:driver?.name||"Moi",driverPhone:driver?.phone||"",driverIsMe:!driver};
      commit({...state,courses:state.courses.map(x=>x.id===id?next:x)});
      return clone(get(id));
    },
    trashItems(){commit(state);return clone(state.trash||[]);},
    restoreCourse(id){
      commit(state);
      const item=(state.trash||[]).find(x=>x.course.id===id);
      if(!item)throw Error("Course absente ou délai de récupération dépassé.");
      commit({...state,trash:state.trash.filter(x=>x.course.id!==id),courses:[...state.courses,item.course],ledger:[...state.ledger,...item.ledger]});
    },
    purgeTrashCourse(id){purgeTrashCourses([id]);},
    purgeTrashCourses,
    clearRideHistory(){
      if(state.courses.some(c=>c.status==="payment_pending"||c.refundPending))throw Error("Attends la confirmation du paiement ou du remboursement en cours.");
      const entries=Object.fromEntries(Object.entries(state.entries||{}).map(([day,row])=>[
        day,{...row,cash:0,appli:0,commission:0,invoiceHt:0}
      ]));
      commit({...state,courses:[],ledger:[],entries,appReceipts:[]});
    },
    restore(raw){
      if(state.courses.some(c=>c.status==="payment_pending"||c.refundPending))throw Error("Paiement en attente : restauration interdite.");
      const next=core.readBackup(raw);
      // Une sauvegarde ancienne ne contenait pas les noms personnels : conserver les noms actuels.
      if(next.personalPlaces===undefined&&state.personalPlaces!==undefined)next.personalPlaces=clone(state.personalPlaces);
      // Old imports replace ordinary backup data as before, but cannot resurrect
      // an outdated place catalogue or erase custom points created after upgrade.
      if(state.placeMigration43&&!next.placeMigration43){
        next.personalPlaces=clone(state.personalPlaces||[]);
        next.savedPlaces=clone(state.savedPlaces||[]);
        next.placeMigration43=true;
      }
      if(state.lastCustomerReceiptNumber!==undefined)
        next.lastCustomerReceiptNumber=Math.max(next.lastCustomerReceiptNumber??14999,state.lastCustomerReceiptNumber);
      commit(clone(next));
    },
    markCommissionMessage(id,key){
      const c=get(id);
      if(typeof key!=="string"||!key||key.length>500)throw Error("Message invalide");
      const sent=[...new Set([...(c.commissionMessagesSent||[]),key])];
      commit({...state,courses:state.courses.map(x=>x.id===id?{...x,commissionMessagesSent:sent}:x)});
    },
    editCourse(id,patch){
      const c=get(id);
      if(c.refundPending||!["planned","loaded","in_progress","awaiting_payment","payment_pending","archived"].includes(c.status))throw Error("Paiement ou remboursement en attente : modification interdite.");
      if(c.status==="payment_pending"&&Object.keys(patch).some(key=>!["client","room","phone","from","to","date","time","notes","placeRefs","commissionTimeEdited"].includes(key)))throw Error("Paiement en attente : seuls les renseignements de la course sont modifiables.");
      const allowed=["client","room","phone","from","to","date","time"];
      const next={...c};
      for(const key of allowed)if(Object.prototype.hasOwnProperty.call(patch,key)){
        if(typeof patch[key]!=="string"||patch[key].length>(key==="room"?40:250))throw Error("Champ invalide");
        next[key]=patch[key].trim();
      }
      if(Object.prototype.hasOwnProperty.call(patch,"notes")){
        if(typeof patch.notes!=="string"||patch.notes.length>500)throw Error("Remarque invalide");
        next.notes=patch.notes.trim();
      }
      if(Object.prototype.hasOwnProperty.call(patch,"fixedPriceCents")){
        if(!Number.isSafeInteger(patch.fixedPriceCents)||patch.fixedPriceCents<0||patch.fixedPriceCents>99999999999)throw Error("Prix fixe invalide");
        next.fixedPriceCents=patch.fixedPriceCents;
      }
      if(c.kind==="direct"&&Object.prototype.hasOwnProperty.call(patch,"time")&&patch.time!==c.time)next.directScheduled=!!patch.time;
      if(Object.prototype.hasOwnProperty.call(patch,"driverId") && patch.driverId!==(c.driverId||"")){
        if(c.status!=="planned")throw Error("La course a déjà commencé.");
        const driver=state.drivers.find(item=>item.id===patch.driverId);
        if(patch.driverId&&!driver)throw Error("Chauffeur introuvable.");
        Object.assign(next,{driverId:driver?.id||null,driverName:driver?.name||"Moi",driverPhone:driver?.phone||"",driverIsMe:!driver});
      }
      if(Object.prototype.hasOwnProperty.call(patch,"commissionEuros")){
        const value=String(patch.commissionEuros).trim();
        if(value&&!/^\d{1,9}$/.test(value))throw Error("Commission : euros entiers uniquement");
        next.commissionCents=Number(value||0)*100;
      }
      if(Object.prototype.hasOwnProperty.call(patch,"commissionContactId")){
        const id=String(patch.commissionContactId||"");
        const contact=state.contacts.find(x=>x.id===id&&x.hotelId===c.hotelId);
        if(id&&!contact)throw Error("Bénéficiaire invalide");
        next.contactId=contact?.id||null;
        next.contactName=contact?.name||"";
      }
      if(["reservation","direct"].includes(c.kind)){
        for(const [key,allowed] of [["vehicle",["","car","van"]],["direction",["","pickup","dropoff"]],["commissionPayment",["","on-site"]]]){
          if(!Object.prototype.hasOwnProperty.call(patch,key))continue;
          if(!allowed.includes(patch[key]))throw Error("Champ invalide");
          if(key==="commissionPayment")next.commissionPaidOnSite=patch[key]==="on-site";
          else next[key]=patch[key];
        }
        for(const [key,limit] of [["orderer",160],["ordererPhone",40]]){
          if(!Object.prototype.hasOwnProperty.call(patch,key))continue;
          if(typeof patch[key]!=="string"||patch[key].length>limit)throw Error("Donneur d’ordre invalide");
          next[key]=patch[key].trim();
        }
      }
      if(Object.prototype.hasOwnProperty.call(patch,"ordererDriverId")){
        if(!["reservation","direct"].includes(c.kind)||c.closureType==="false")throw Error("Apporteur non modifiable.");
        const id=String(patch.ordererDriverId||"");
        if(id&&id!==(c.ordererDriverId||"")){
          const driver=state.drivers.find(row=>row.id===id);
          if(!driver)throw Error("Apporteur introuvable.");
          Object.assign(next,{orderer:driver.name,ordererPhone:driver.phone||""});
        }else if(id){next.orderer=c.orderer;next.ordererPhone=c.ordererPhone;}
        next.ordererDriverId=id||null;
      }
      if(Object.prototype.hasOwnProperty.call(patch,"commissionDirectoryPerson")){
        if(c.cancelledAt||c.closureType==="false"||!["reservation","direct"].includes(c.kind)||!["planned","loaded","in_progress","awaiting_payment"].includes(c.status))throw Error("Bénéficiaire non modifiable.");
        const {kind,id}=patch.commissionDirectoryPerson||{};
        const person=(kind==="contact"?state.contacts:kind==="driver"?state.drivers:[]).find(row=>row.id===id);
        if(!person)throw Error("Personne introuvable dans le répertoire.");
        const hotelContact=kind==="contact"&&person.hotelId===c.hotelId;
        if(hotelContact)Object.assign(next,{contactId:id,contactName:person.name,orderer:"",ordererPhone:""});
        else Object.assign(next,{orderer:person.name,ordererPhone:person.phone||""});
        next.ordererDriverId=kind==="driver"?id:null;
        next.commissionDirectoryContactId=kind==="contact"?id:null;
      }else if(c.commissionDirectoryContactId&&(
        (c.contactId||null)!==(next.contactId||null)||c.orderer!==next.orderer||
        c.ordererPhone!==next.ordererPhone||(c.ordererDriverId||null)!==(next.ordererDriverId||null)
      ))next.commissionDirectoryContactId=null;
      const previousContact=c.commissionDirectoryContactId||null;
      const directoryIdChanged=!!previousContact&&previousContact!==(next.commissionDirectoryContactId||null)||
        !!next.commissionDirectoryContactId&&next.commissionDirectoryContactId!==(previousContact||(!c.orderer?c.contactId:null));
      const recipientChanged=directoryIdChanged||(c.ordererDriverId||null)!==(next.ordererDriverId||null)||(c.orderer||next.orderer
        ? c.orderer!==next.orderer||c.ordererPhone!==next.ordererPhone
        : (c.contactId||"")!==(next.contactId||"")||(["reservation","direct"].includes(c.kind)&&(c.phone||"")!==(next.phone||"")));
      const amountChanged=(c.commissionCents||0)!==(next.commissionCents||0);
      if(recipientChanged||amountChanged){
        const revision=(c.commissionRevision||0)+1;
        const previous=core.commissionMessage(c);
        if(recipientChanged)next.commissionPreviousContact={id:c.ordererDriverId||c.commissionDirectoryContactId||c.contactId||null,name:c.orderer||c.contactName||"",amountCents:c.commissionCents||0};
        if(previous&&(c.commissionMessagesSent||[]).includes(core.commissionMessageKey(c))){
          const subject="Rectificatif : la commission de "+(c.commissionCents/100)+" €"+(c.hotelName?" pour "+c.hotelName:"");
          const text=subject+(recipientChanged?" ne vous est plus attribuée.":" est remplacée par "+((next.commissionCents||0)/100)+" €.");
          const phone=["reservation","direct"].includes(c.kind)?(c.orderer?c.ordererPhone:(state.contacts.find(row=>row.id===c.contactId&&row.hotelId===c.hotelId)?.phone||(!c.commissionDirectoryContactId?c.phone:""))):undefined;
          const correctionContact=c.orderer?(c.commissionDirectoryContactId||null):c.contactId;
          next.commissionCorrections=[...(c.commissionCorrections||[]),{
            id:correctionContact,name:c.orderer||c.contactName,channel:previous.channel,text,key:"correction:"+revision+":"+correctionContact,...(phone?{phone}:{})
          }];
        }
        next.commissionRevision=revision;
      }
      if(!["free","reservation"].includes(c.kind)&&(!next.from||!next.to))throw Error("Départ et destination obligatoires");
      // Ne pas confondre l'heure locale préremplie avec une heure saisie.
      // Un changement de provenance n'affecte ni le Planning ni le calcul des commissions.
      if(c.kind==="direct"&&Object.hasOwn(patch,"time")&&(next.time!==c.time||patch.commissionTimeEdited===true))
        next.commissionTimeSource=next.time?"manual":"automatic";
      if(next.date&&next.time){if(!/^\d{4}-\d{2}-\d{2}$/.test(next.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(next.time)||!Number.isFinite(Date.parse(next.date+"T"+next.time)))throw Error("Date ou heure invalide");next.scheduledAt=next.date+"T"+next.time;}
      else if(c.kind==="reservation")delete next.scheduledAt;
      if(c.kind==="reservation"&&!next.initialScheduledAt&&next.scheduledAt)next.initialScheduledAt=next.scheduledAt;
      const refs={...c.placeRefs};
      for(const key of ["from","to"])if(Object.prototype.hasOwnProperty.call(patch,key)){
       if(patch.placeRefs&&Object.prototype.hasOwnProperty.call(patch.placeRefs,key))refs[key]=patch.placeRefs[key];
       else if(next[key]!==c[key])delete refs[key];
      }
      const updated=core.withPlaceRefs(next,refs);
      commit({...state,courses:state.courses.map(x=>x.id===id?updated:x)});return clone(get(id));
    },
    plan(course){commit(core.addCourse(state,clone(course)));return clone(get(course.id))},
    startFree(course){
      const id=course?.id;
      const next=core.apply(core.apply(core.addCourse(state,{...clone(course),kind:"free",driverIsMe:true,commissionCents:0}),id,{type:"load"}),id,{type:"start"});
      commit(next);return clone(get(id));
    },
    load(id){
      const c=get(id);
      if(c.status==="planned"&&c.driverIsMe===false&&c.driverId){
        if(c.cancelledAt||c.payment||!c.driverName)throw Error("Course attribuée invalide.");
        const at=new Date().toISOString();
        const next={...c,status:"archived",loadedAt:at,finishedAt:at,chargedByOtherAt:at,payment:null};
        commit({...state,courses:state.courses.map(x=>x.id===id?next:x)});
        return clone(get(id));
      }
      return apply(id,{type:"load"});
    },
    start:id=>apply(id,{type:"start"}),
    finish(id){const c=get(id);if((c.stopIndex||0)<(c.stops||[]).length)throw Error("Des arrêts restent à effectuer.");return apply(id,{type:"finish"});},
    prepareRefund(id,amountCents){commit(core.prepareRefund(state,id,amountCents));return clone(get(id))},
    confirmRefund(id,result){commit(core.confirmRefund(state,id,result));return clone(get(id))},
    refund(id,day,amountCents){commit(core.recordRefund(state,id,day,amountCents));return clone(get(id))},
    correctCash(id,cents,expectedCents){commit(core.correctCash(state,id,cents,expectedCents));return clone(get(id));},
    cash(id,cents,tipCents=0){commitNewReceipt(core.recordCash(state,id,cents,tipCents),id);return clone(get(id))},
    savePaymentDraft(id,cents,explicit=false,tipCents=0){commit(core.savePaymentDraft(state,id,cents,explicit,tipCents));return clone(get(id));},
    closePendingWithoutCapture(id,expectedAttempt){
      const c=get(id);
      if(c.status!=="payment_pending"||c.payment?.attemptId!==expectedAttempt||c.unpaidExplicit)throw Error("Le statut du paiement a changé.");
      commit({...state,courses:state.courses.map(x=>x.id===id?{...x,unpaidExplicit:true}:x)});
      return clone(get(id));
    },
    saveRideAmount(id,cents){commit(core.saveRideAmount(state,id,cents));return clone(get(id));},
    releaseSumUpForRetry(id){
      const c=get(id);
      if(c.status!=="payment_pending"||!c.payment)throw Error("Aucune tentative en attente");
      const previous={...c.payment,status:"uncertain",releasedAt:new Date().toISOString()};
      const next={...c,status:"awaiting_payment",payment:null,paymentDraftCents:c.payment.amountCents,unresolvedPaymentAttempts:[...(c.unresolvedPaymentAttempts||[]),previous]};
      commit({...state,courses:state.courses.map(x=>x.id===id?next:x)});
      return clone(get(id));
    },
    beginSumUp(id,cents,attemptId){
      if(!Number.isSafeInteger(cents)||cents<=0)throw Error("Montant terminal invalide");
      return apply(id,{type:"beginPayment",method:"sumup",amountCents:cents,attemptId});
    },
    associateSumUp(id,cents,tip,reference,paidAt){
      const existing=get(id);
      if(!["awaiting_payment","payment_pending"].includes(existing.status))throw Error("La course n'est pas en attente de paiement.");
      if(existing.status==="payment_pending"&&existing.payment?.amountCents!==cents)throw Error("Montant du reçu différent de la tentative en attente.");
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(reference)||!Number.isFinite(Date.parse(paidAt)))throw Error("Reçu invalide.");
      const attemptId=existing.status==="payment_pending"?existing.payment.attemptId:"receipt-"+reference;
      let next=state;
      if(existing.status==="awaiting_payment"){
       next=core.savePaymentDraft(next,id,cents,false,tip);
       next=core.apply(next,id,{type:"beginPayment",method:"sumup",amountCents:cents,attemptId,externalVerified:true});
      }
      next=core.apply(next,id,{type:"paymentConfirmed",attemptId,result:"confirmed",reference,paidAt});
      commitNewReceipt(next,id);return clone(get(id));
    },
    receiveSumUp(id,result){
      const event=sumupEvent(get(id),result);
      return event?apply(id,event):clone(get(id));
    }
  };
}
if(typeof module==="object"&&module.exports)module.exports=(storage,options)=>create(require("./clean-core"),require("./sumup-course-payment"),storage,options);
else root.createTaxiCourseController=(storage,options)=>create(root.TaxiCleanCore,root.TaxiSumUpEvent,storage,options);
})(typeof window==="undefined"?globalThis:window);

// Noyau de refonte indépendant. Aucun accès réseau, stockage, ou paiement réel.
// Les résultats de paiement doivent être fournis par un adaptateur de confiance.
function makeCore(){
 const empty=()=>({hotels:[],contacts:[],drivers:[],courses:[],ledger:[],entries:{},fixed:{}});
 const states={load:"planned",start:"loaded",finish:"in_progress",beginPayment:"awaiting_payment",paymentConfirmed:"payment_pending",paymentFailed:"payment_pending"};
 const next={load:"loaded",start:"in_progress",finish:"awaiting_payment",beginPayment:"payment_pending",paymentConfirmed:"archived",paymentFailed:"awaiting_payment"};
 function transition(course,event){
  if(!course||!event||course.closureType==="false"||states[event.type]!==course.status)throw Error("Action incompatible avec le statut de la course");
  const c={...course,status:next[event.type]};
  if(event.type==="load")c.loadedAt=new Date().toISOString();
  if(event.type==="start")c.startedAt=new Date().toISOString();
  if(event.type==="finish")c.finishedAt=new Date().toISOString();
  if(event.type==="beginPayment"){
   if(event.method!=="sumup"||!Number.isSafeInteger(event.amountCents)||event.amountCents<=0||!event.attemptId)throw Error("Paiement invalide");
   if((c.tipCents||0)>0&&c.paymentDraftCents!==event.amountCents)throw Error("Montant avec pourboire modifié.");
   delete c.paymentDraftCleared;
   c.paymentDraftCents=event.amountCents;
   c.payment={method:event.method,amountCents:event.amountCents,attemptId:event.attemptId};
  }
  if(event.type==="paymentFailed"||event.type==="paymentConfirmed"){
   if(!course.payment||event.attemptId!==course.payment.attemptId)throw Error("Tentative de paiement inconnue");
   if(event.type==="paymentFailed"){
    if(!["cancelled","declined"].includes(event.result))throw Error("Statut incertain : ne pas relancer le paiement");
    c.paymentDraftCents=course.payment.amountCents;
    c.lastPaymentAttempt={attemptId:event.attemptId,status:event.result};
    if(event.verifiedBy==="sumup_transactions_api"){c.lastPaymentAttempt.reference=event.reference;c.lastPaymentAttempt.verifiedBy=event.verifiedBy;}
    c.payment=null;
   }else{
    if(event.result!=="confirmed"||!event.reference)throw Error("Confirmation de paiement manquante");
    delete c.unpaidExplicit;
    c.payment={...course.payment,reference:event.reference,paidAt:event.paidAt||new Date().toISOString()};
   }
  }
  return c;
 }
 function apply(state,id,event){
  const index=state.courses.findIndex(c=>c.id===id);
  if(index<0)throw Error("Course inconnue");
  if(event.type==="beginPayment"){
   if(typeof event.attemptId!=="string"||!event.attemptId.trim()||state.ledger.some(p=>p.attemptId===event.attemptId)||state.courses.some(c=>c.lastPaymentAttempt?.attemptId===event.attemptId))throw Error("Identifiant de tentative déjà utilisé ou invalide");
  }
  const course=transition(state.courses[index],event);
  const courses=state.courses.slice();courses[index]=course;
  let ledger=state.ledger;
  if(course.status==="archived"){
   if(ledger.some(x=>x.courseId===id||x.attemptId===course.payment.attemptId||x.method===course.payment.method&&x.reference===course.payment.reference))throw Error("Paiement déjà enregistré");
   ledger=[...ledger,{courseId:id,...course.payment}];
  }
  return {...state,courses,ledger};
 }
 // Le cash suit une action locale unique, sans adaptateur carte ni état de paiement externe.
 function validateReceiptProfile(p){
  if(!p||typeof p!=="object"||typeof p.driverNumber!=="string"||p.driverNumber.length>40||typeof p.enabled!=="boolean"||!Array.isArray(p.strokes)||p.strokes.length>40)throw Error("Profil reçu invalide");
  let n=0;for(const stroke of p.strokes){if(!Array.isArray(stroke)||stroke.length<2)throw Error("Signature invalide");for(const pt of stroke){if(!Array.isArray(pt)||pt.length!==2||!pt.every(v=>Number.isInteger(v)&&v>=0&&v<=1000)||++n>2500)throw Error("Signature invalide");}}
  const png=p.signaturePng;
  if(png!==undefined&&(typeof png!=="string"||png.length>20000||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png)))throw Error("Image de signature invalide");
  if(p.enabled&&n<2&&!png)throw Error("Signature manquante");
  return {driverNumber:p.driverNumber.trim(),enabled:p.enabled,strokes:p.strokes.map(s=>s.map(pt=>pt.slice())),...(png?{signaturePng:png}:{})};
 }
 function setReceiptProfile(s,p){return {...s,receiptProfile:validateReceiptProfile(p)};}
 function recordCash(state,id,amountCents,tipCents=0){
  if(!Number.isSafeInteger(tipCents)||tipCents<0||tipCents>=amountCents)throw Error("Pourboire invalide");
  if(!Number.isSafeInteger(amountCents)||amountCents<=0)throw Error("Montant espèces invalide");
  const index=state.courses.findIndex(c=>c.id===id);
  if(index<0||state.courses[index].closureType==="false"||state.courses[index].status!=="awaiting_payment")throw Error("Course non disponible pour le paiement en espèces");
  const reference="cash:"+id;
  if(state.ledger.some(x=>x.courseId===id||x.attemptId===reference))throw Error("Paiement déjà enregistré");
  const payment={method:"cash",amountCents,attemptId:reference,reference,paidAt:new Date().toISOString()};
  const courses=state.courses.slice();
  const profile=state.receiptProfile;
  const receiptIdentity=profile?validateReceiptProfile(profile):null;
  courses[index]={...courses[index],status:"archived",payment,tipCents,...(receiptIdentity?{receiptIdentity}: {})};
  // A course closed provisionally at zero can later be collected from History.
  // The old zero draft no longer describes the paid course.
  if(courses[index].paymentDraftCents===0)delete courses[index].paymentDraftCents;
  delete courses[index].paymentDraftCleared;
  return {...state,courses,ledger:[...state.ledger,{courseId:id,...payment}]};
 }
 function savePaymentDraft(state,id,cents,explicit=false,tipCents=0){
  if(!Number.isSafeInteger(tipCents)||tipCents<0||(tipCents>0&&tipCents>=cents))throw Error("Pourboire invalide");
  if(!Number.isSafeInteger(cents)||cents>(9999900)||cents<0||(cents<100&&!(explicit===true&&cents===0)))throw Error("Montant terminal invalide");
  const index=state.courses.findIndex(c=>c.id===id);
  if(index<0||state.courses[index].closureType==="false"||state.courses[index].status!=="awaiting_payment")throw Error("Course non disponible pour la saisie du montant");
  const courses=state.courses.slice();courses[index]={...courses[index],paymentDraftCents:cents,tipCents,unpaidExplicit:explicit===true};
  delete courses[index].paymentDraftCleared;
  return {...state,courses};
 }
 // Saisie anticipée : aucun changement de statut, ni écriture comptable.
 function canPrepareRideAmount(c){
  return !!c&&!c.payment&&!c.cancelledAt&&!c.unpaidExplicit&&
   (c.status==="in_progress"||(["planned","loaded"].includes(c.status)&&["direct","reservation"].includes(c.kind)&&c.driverIsMe!==false));
 }
 // The existing navigation matcher also accepts "Zaventem" alone. A tariff must not
 // treat a ride to the town, a nearby hotel or an airport pickup as a BRU drop-off.
 function bruFareName(value){
  return /^(?:airport bru|bru|bruxelles national|brussels airport|aeroport (?:de )?(?:bruxelles(?: national)?|zaventem)|(?:bruxelles|zaventem) (?:airport|aeroport|luchthaven)|luchthaven (?:brussel(?: nationaal)?|zaventem))(?:(?: bru| zaventem| bruxelles national| brussels| belgique| belgium| belgie| 1930| leopoldlaan(?: \d{1,4})?| departures| departs| terminal| arrivals| arrivees))*$/.test(locationKey(value));
 }
 function bruFarePoint(value){
  const point=parseSavedPlaceRef(value)||parseWazePoint(value);
  if(!point)return false;
  const known=[{latitude:50.8971906,longitude:4.4791818},{latitude:50.897276,longitude:4.479053},
   ...["hu151tct9s","hu151tctd1","hu151tctde"].map(code=>parseWazePoint("https://waze.com/ul/"+code))];
  return known.some(p=>p&&Math.abs(p.latitude-point.latitude)<0.000002&&Math.abs(p.longitude-point.longitude)<0.000002);
 }
 function isBruFareDestination(state,c){
  if(!c||!c.to)return false;
  const ref=c.placeRefs?.to;
  if(bruFareName(c.to)||bruFarePoint(c.to)||bruFarePoint(ref))return true;
  if(!ref)return false;
  return (state.savedPlaces||[]).some(row=>savedPlaceRef(row,false)===ref&&(bruFareName(row.label)||bruFareName(row.address)));
 }
 function rideFareProposal(state,c){
  if(c?.paymentDraftCents>0)return {cents:c.paymentDraftCents,source:"draft"};
  if(c?.paymentDraftCleared||c?.unpaidExplicit)return {cents:0,source:null};
  if(c?.fixedPriceCents>0)return {cents:c.fixedPriceCents,source:"fixed"};
  if(c&&c.driverIsMe!==false&&isBruFareDestination(state,c))return {cents:c.vehicle==="van"||c.vehicleType==="van"?7640:6480,source:"bru"};
  return {cents:0,source:null};
 }
 function saveRideAmount(state,id,cents){
  if(!Number.isSafeInteger(cents)||cents<0||cents>9999900)throw Error("Montant invalide : maximum 99 999 euros.");
  const index=state.courses.findIndex(c=>c.id===id);
  const c=state.courses[index];
  if(!canPrepareRideAmount(c))throw Error("Course non disponible pour la saisie du montant.");
  const next={...c};
  if(cents>0){next.paymentDraftCents=cents;delete next.paymentDraftCleared;}
  else{
   delete next.paymentDraftCents;
   if(isBruFareDestination(state,c))next.paymentDraftCleared=true;
   else delete next.paymentDraftCleared;
  }
  const courses=state.courses.slice();courses[index]=next;
  return {...state,courses};
 }
 function addCourse(state,course){
  if(!course?.id||state.courses.some(c=>c.id===course.id))throw Error("Identifiant de course manquant ou en double");
  const planned={...course,status:"planned",payment:null};
  return {...state,courses:[...state.courses,course.placeRefs===undefined?planned:withPlaceRefs(planned,course.placeRefs)]};
 }
 const fields=["cash","appli","commission","fuel","expense","invoiceHt"];
 const validAmount=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999999;
 const validDay=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(Date.parse(d+"T12:00:00Z"))&&new Date(d+"T12:00:00Z").toISOString().slice(0,10)===d;
 const validMonth=m=>typeof m==="string"&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
 const dayFormat=new Intl.DateTimeFormat("fr-CA",{timeZone:"Europe/Brussels",year:"numeric",month:"2-digit",day:"2-digit"});
 const dayOf=t=>dayFormat.formatToParts(new Date(t)).filter(p=>["year","month","day"].includes(p.type)).reduce((a,p)=>(a[p.type]=p.value,a),{});
 const paymentDay=t=>{const d=dayOf(t);return d.year+"-"+d.month+"-"+d.day};
 const blank=()=>Object.fromEntries(fields.map(k=>[k,0]));
 function setDay(s,day,entry){
  if(!validDay(day)||!entry||!fields.every(k=>validAmount(entry[k])))throw Error("Montants journaliers invalides");
  return {...s,entries:{...(s.entries||{}),[day]:Object.fromEntries(fields.map(k=>[k,entry[k]]))}};
 }
 const appPlatforms=["uber","bolt","heetch","other"];
 function appReceiptTotals(s,day){
  if(!validDay(day))throw Error("Jour invalide");
  const result=Object.fromEntries(appPlatforms.map(p=>[p,0]));
  for(const row of s.appReceipts||[])if(row.day===day)result[row.platform]+=row.amountCents;
  result.unallocated=(s.entries?.[day]?.appli||0)-Object.values(result).reduce((a,b)=>a+b,0);
  return result;
 }
 function addAppReceipt(s,row){
  if(!row||!validId(row.id)||!validDay(row.day)||!appPlatforms.includes(row.platform)||!validAmount(row.amountCents)||!row.amountCents||(s.appReceipts||[]).some(r=>r.id===row.id)||![row.from,row.to].every(x=>typeof x==="string"&&x.length<=250))throw Error("Recette appli invalide.");
  const entry={...blank(),...(s.entries?.[row.day]||{})};entry.appli+=row.amountCents;
  const next=setDay(s,row.day,entry);
  return {...next,appReceipts:[...(s.appReceipts||[]),{id:row.id,day:row.day,platform:row.platform,amountCents:row.amountCents,from:row.from.trim(),to:row.to.trim()}]};
 }
 function setFixed(s,month,cents){
  if(!validMonth(month)||!validAmount(cents))throw Error("Frais fixes invalides");
  const next={...s,fixed:{...(s.fixed||{}),[month]:cents}};
  // Compatibilité avec les sauvegardes et l'ancienne API de montant global.
  if(s.fixedDetails&&Object.hasOwn(s.fixedDetails,month)){
   next.fixedDetails={...s.fixedDetails};delete next.fixedDetails[month];
  }
  return next;
 }
 function fixedRows(s,month){
  if(!validMonth(month))throw Error("Mois invalide");
  if(Object.hasOwn(s.fixedDetails||{},month))return s.fixedDetails[month];
  const total=s.fixed?.[month]||0;
  return total?[{id:"legacy-fixed",label:"Frais fixes existants",amountCents:total}]:[];
 }
 function writeFixedRows(s,month,rows){
  const total=rows.reduce((sum,row)=>sum+row.amountCents,0);
  if(!validAmount(total))throw Error("Total des frais fixes invalide");
  const fixed={...(s.fixed||{})};
  if(total)fixed[month]=total;else delete fixed[month];
  return {...s,fixed,fixedDetails:{...(s.fixedDetails||{}),[month]:rows}};
 }
 function saveFixedRow(s,month,row){
  if(!validMonth(month)||!validId(row?.id)||typeof row.label!=="string"||!row.label.trim()||row.label.trim().length>160||!validAmount(row.amountCents)||row.amountCents===0)throw Error("Indique un intitulé et un montant positif.");
  const current=fixedRows(s,month),next={id:row.id,label:row.label.trim(),amountCents:row.amountCents};
  const rows=current.some(r=>r.id===row.id)?current.map(r=>r.id===row.id?next:r):[...current,next];
  return writeFixedRows(s,month,rows);
 }
 function removeFixedRow(s,month,id){
  const rows=fixedRows(s,month);
  if(!rows.some(row=>row.id===id))throw Error("Frais fixe introuvable.");
  return writeFixedRows(s,month,rows.filter(row=>row.id!==id));
 }
 const recurringIntervals=[1,3,6,12];
 const monthIndex=month=>Number(month.slice(0,4))*12+Number(month.slice(5,7));
 // Les anciennes charges mensuelles restent inchangées. Les récurrences
 // nouvelles s'appliquent aux mois complets choisis, sans rétroactivité implicite.
 function validateRecurring(rows){
  if(!Array.isArray(rows)||new Set(rows.map(r=>r?.id)).size!==rows.length||rows.some(r=>!r||!validId(r.id)||typeof r.label!=="string"||!r.label.trim()||r.label.length>160||!validAmount(r.amountCents)||!r.amountCents||!validMonth(r.from)||r.to!==null&&(!validMonth(r.to)||r.to<r.from)))throw Error("Charge récurrente invalide");
  for(const row of rows){
   if(row.intervalMonths!==undefined&&!recurringIntervals.includes(row.intervalMonths))throw Error("Périodicité invalide");
   if(row.anchor!==undefined&&(!validMonth(row.anchor)||row.anchor>row.from))throw Error("Mois de référence invalide");
  }
  const groups=new Map();
  for(const row of rows){const id=row.seriesId??row.id;if(!validId(id))throw Error("Référence de charge invalide");if(!groups.has(id))groups.set(id,[]);groups.get(id).push(row);}
  for(const group of groups.values()){group.sort((a,b)=>a.from.localeCompare(b.from));for(let i=1;i<group.length;i++)if(!group[i-1].to||group[i-1].to>=group[i].from)throw Error("Périodes de charge superposées");}
 }
 function saveRecurring(s,row){
  const next={id:row.id,label:String(row.label||"").trim(),amountCents:row.amountCents,from:row.from,to:row.to||null,...(row.seriesId?{seriesId:row.seriesId}:{})};
  if(row.intervalMonths!==undefined&&row.intervalMonths!==1)next.intervalMonths=row.intervalMonths;
  if(row.anchor!==undefined&&row.anchor!==row.from&&row.intervalMonths!==1)next.anchor=row.anchor;
  const rows=[...(s.recurringFixed||[]).filter(r=>r.id!==next.id),next];validateRecurring(rows);return {...s,recurringFixed:rows};
 }
 function importRecurring(s,rows,from){
  if(!validMonth(from)||!Array.isArray(rows)||!rows.length||rows.length>100)throw Error("Liste ou mois de départ invalide.");
  const incoming=rows.map(row=>({id:row?.id,label:typeof row?.label==="string"?row.label.trim():"",amountCents:row?.amountCents,from,to:null}));
  validateRecurring(incoming);
  const names=incoming.map(row=>nameKey(row.label));
  if(names.some(name=>!name)||new Set(names).size!==names.length)throw Error("Chaque charge doit avoir un intitulé différent.");
  const existing=s.recurringFixed||[];
  const reservedNames=new Set(existing.filter(row=>!row.to||row.to>=from).map(row=>nameKey(row.label)));
  const added=incoming.filter((row,index)=>!reservedNames.has(names[index]));
  const skipped=incoming.filter((row,index)=>reservedNames.has(names[index]));
  const recurringFixed=[...existing,...added];
  validateRecurring(recurringFixed);
  return {state:{...s,recurringFixed},added,skipped};
 }
 function previousMonth(month){
  if(!validMonth(month))throw Error("Mois invalide");
  const [y,m]=month.split("-").map(Number);if(y<1)throw Error("Mois invalide");
  return m>1?String(y).padStart(4,"0")+"-"+String(m-1).padStart(2,"0"):String(y-1).padStart(4,"0")+"-12";
 }
 function latestRecurring(s,id){
  const rows=s.recurringFixed||[],row=rows.find(r=>r.id===id);if(!row)throw Error("Charge introuvable");
  const seriesId=row.seriesId??row.id;
  if(rows.some(r=>(r.seriesId??r.id)===seriesId&&r.from>row.from))throw Error("Cette version est archivée. Modifie la dernière version.");
  return {row,seriesId,rows};
 }
 function reviseRecurring(s,id,revision){
  const {row,seriesId,rows}=latestRecurring(s,id);
  if(!validMonth(revision.from)||revision.from<row.from)throw Error("Mois d’application antérieur à la charge.");
  const intervalMonths=revision.intervalMonths??row.intervalMonths??1;
  const anchor=intervalMonths===(row.intervalMonths??1)?row.anchor??row.from:revision.from;
  const next={...revision,intervalMonths,anchor,seriesId};
  if(revision.from===row.from)return saveRecurring(s,{...next,id});
  if(!validId(revision.id)||rows.some(r=>r.id===revision.id))throw Error("Identifiant de version invalide.");
  const history=rows.map(r=>r.id===id?{...r,seriesId,to:r.to&&r.to<revision.from?r.to:previousMonth(revision.from)}:r);
  return saveRecurring({...s,recurringFixed:history},next);
 }
 function suspendRecurring(s,id,from){
  const {row,rows}=latestRecurring(s,id);
  if(!validMonth(from))throw Error("Mois de suspension invalide");
  if(row.to&&row.to<from)return s;
  const next=from<=row.from?rows.filter(r=>r.id!==id):rows.map(r=>r.id===id?{...r,to:previousMonth(from)}:r);
  validateRecurring(next);return {...s,recurringFixed:next};
 }
 function removeRecurring(s,id){return {...s,recurringFixed:(s.recurringFixed||[]).filter(r=>r.id!==id)};}
 function recurringTotal(s,month){
  return (s.recurringFixed||[]).filter(r=>r.from<=month&&(!r.to||month<=r.to)
   &&(monthIndex(month)-monthIndex(r.anchor??r.from))%(r.intervalMonths??1)===0).reduce((n,r)=>n+r.amountCents,0);
 }
 function validateExpenses(rows){
  if(!Array.isArray(rows)||new Set(rows.map(r=>r?.id)).size!==rows.length||rows.some(r=>!r||!validId(r.id)||!validDay(r.day)||!["fuel","expense"].includes(r.category)||typeof r.label!=="string"||!r.label.trim()||r.label.length>160||!validAmount(r.amountCents)||!r.amountCents||(r.monthlyOnly!==undefined&&typeof r.monthlyOnly!=="boolean")))throw Error("Dépense invalide");
 }
 function saveExpense(s,row){
  const next={id:row.id,day:row.day,category:row.category,label:String(row.label||"").trim(),amountCents:row.amountCents};
  const existing=s.expenseRows||[];
  const monthlyOnly=row.monthlyOnly??existing.find(r=>r.id===next.id)?.monthlyOnly;
  if(monthlyOnly!==undefined)next.monthlyOnly=monthlyOnly;
  const rows=[...existing.filter(r=>r.id!==next.id),next];validateExpenses(rows);return {...s,expenseRows:rows};
 }
 function removeExpense(s,id){return {...s,expenseRows:(s.expenseRows||[]).filter(r=>r.id!==id)};}
 // Les corrections sont des écritures locales traçables, pas de nouveaux paiements.
 function cashActual(c){
  const last=c?.cashCorrections?.at(-1);
  return {amountCents:last?.amountCents??c?.payment?.amountCents??0,tipCents:last?.tipCents??c?.tipCents??0};
 }
 function validateCashCorrections(c){
  if(c.cashCorrections===undefined)return;
  const p=c.payment,rows=c.cashCorrections;
  if(c.status!=="archived"||p?.method!=="cash"||!Array.isArray(rows)||!rows.length||rows.length>100)throw Error("Correction espèces incohérente");
  let before=p.amountCents,previousTime=Date.parse(p.paidAt);
  const base=p.amountCents-(c.tipCents||0);
  for(const row of rows){
   const time=Date.parse(row?.recordedAt);
   if(!row||!validAmount(row.amountCents)||row.amountCents<=0||row.amountCents>9999900||row.previousCents!==before||row.amountCents===before||row.tipCents!==Math.max(0,row.amountCents-base)||typeof row.recordedAt!=="string"||!Number.isFinite(time)||time<previousTime)throw Error("Correction espèces invalide");
   before=row.amountCents;previousTime=time;
  }
  if(c.refund&&previousTime>Date.parse(c.refund.recordedAt))throw Error("Correction postérieure au remboursement");
 }
 function correctCash(s,id,amountCents,expectedCents){
  const c=s.courses.find(x=>x.id===id),p=s.ledger.find(x=>x.courseId===id);
  if(!c||c.status!=="archived"||p?.method!=="cash"||c.refund||c.refundPending||c.cancelledAt)throw Error("Correction réservée aux encaissements espèces non remboursés.");
  if(!validAmount(amountCents)||amountCents<=0||amountCents>9999900)throw Error("Montant réellement reçu invalide.");
  const current=cashActual(c);
  if(expectedCents!==current.amountCents)throw Error("Le montant a changé. Rouvre la course.");
  if(amountCents===current.amountCents)return s;
  const base=p.amountCents-(c.tipCents||0);
  const row={previousCents:current.amountCents,amountCents,tipCents:Math.max(0,amountCents-base),recordedAt:new Date().toISOString()};
  const next={...c,cashCorrections:[...(c.cashCorrections||[]),row]};
  validateCashCorrections(next);
  return {...s,courses:s.courses.map(x=>x.id===id?next:x)};
 }
 // Contre-écriture locale, uniquement après remboursement réellement effectué.
 function recordRefund(s,id,day,amountCents,proof){
  const c=s.courses.find(x=>x.id===id),p=s.ledger.find(x=>x.courseId===id);
  if(!c||c.status!=="archived"||!p||!["cash","sumup"].includes(p.method)||c.refund)throw Error("Course non remboursable ou déjà remboursée");
  if(!validDay(day)||day<paymentDay(p.paidAt)||day>paymentDay(new Date().toISOString()))throw Error("Date de remboursement invalide");
  if(!validAmount(amountCents)||amountCents<=0||amountCents>(p.method==="cash"?cashActual(c).amountCents:p.amountCents))throw Error("Montant de remboursement invalide");
  if(c.refundPending&&(!proof||proof.eventId==null||proof.reference!==p.reference||c.refundPending.amountCents!==amountCents))throw Error("Remboursement bancaire en attente de confirmation");
  const refund={amountCents,day,recordedAt:new Date().toISOString()};
  if(proof){refund.eventId=String(proof.eventId);refund.verifiedBy="sumup";}
  return {...s,courses:s.courses.map(x=>{if(x.id!==id)return x;const next={...x,refund};delete next.refundPending;return next;})};
 }
 function prepareRefund(s,id,amountCents){
  const c=s.courses.find(x=>x.id===id),p=s.ledger.find(x=>x.courseId===id);
  if(!c||c.status!=="archived"||p?.method!=="sumup"||c.refund||!Number.isSafeInteger(amountCents)||amountCents<1||amountCents>p.amountCents)throw Error("Remboursement non disponible");
  if(c.refundPending){if(c.refundPending.amountCents!==amountCents)throw Error("Montant déjà réservé");return s;}
  return {...s,courses:s.courses.map(x=>x.id===id?{...x,refundPending:{amountCents}}:x)};
 }
 function confirmRefund(s,id,result){
  const c=s.courses.find(x=>x.id===id),p=s.ledger.find(x=>x.courseId===id);
  if(!c||!p||p.method!=="sumup"||!result||result.reference!==p.reference||result.attemptId!==p.attemptId||result.status!=="confirmed"||typeof result.eventId!=="string"||!result.eventId||!Number.isFinite(Date.parse(result.timestamp)))throw Error("Confirmation SumUp non concordante");
  if(c.refund){if(c.refund.eventId===result.eventId&&c.refund.amountCents===result.amountCents)return s;throw Error("Remboursement déjà enregistré");}
  if(!c.refundPending||c.refundPending.amountCents!==result.amountCents)throw Error("Montant du remboursement non concordant");
  return recordRefund(s,id,paymentDay(result.timestamp),result.amountCents,result);
 }
 function validateFreeCommissions(rows){
  if(!Array.isArray(rows))throw Error("Commissions libres invalides");
  const ids=new Set();
  for(const r of rows){
   if(!r||!validId(r.id)||ids.has(r.id)||!validDay(r.day)||!validAmount(r.amountCents)||r.amountCents<=0||r.amountCents%100!==0||typeof r.paidByMe!=="boolean"||typeof r.beneficiary!=="string"||r.beneficiary.length>160)throw Error("Commission libre invalide");
   ids.add(r.id);
  }
 }
 function saveFreeCommission(s,row){
  const next=[...(s.freeCommissions||[]).filter(r=>r.id!==row.id),{id:row.id,day:row.day,amountCents:row.amountCents,paidByMe:row.paidByMe,beneficiary:row.beneficiary}];
  validateFreeCommissions(next);return {...s,freeCommissions:next};
 }
 function removeFreeCommission(s,id){return {...s,freeCommissions:(s.freeCommissions||[]).filter(r=>r.id!==id)};}
 const isDoubleTreeHotel=name=>/\bdouble\s*tree\b/i.test(name||"");
 function doubleTreeShift(time){
  if(typeof time!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return null;
  return time<"07:00"?"Night":"Day";
 }
 function doubleTreeOrder(time){return doubleTreeShift(time)==="Night"?["Night","Day","Papa","Solat"]:["Day","Papa","Solat","Night"];}
 function doubleTreePot(c){
  if(!c)return null;
  if(isDoubleTreeHotel(c.hotelName)&&["Day","Night","Papa"].includes(c.doubleTreeCommissionPot))return c.doubleTreeCommissionPot;
  // Old records keep the contact-based attribution they had before this rule.
  if(c.orderer||!/double\s*tree/i.test(c.hotelName||""))return null;
  const name=String(c.contactName||"").trim().toLowerCase();
  return ["day","night","papa"].includes(name)?name[0].toUpperCase()+name.slice(1):null;
 }
 const editableDoubleTreeStatuses=["planned","loaded","in_progress","awaiting_payment"];
 function canEditDoubleTreePot(c){
  return !!c&&isDoubleTreeHotel(c.hotelName)&&editableDoubleTreeStatuses.includes(c.status)&&
   !c.payment&&!c.refundPending&&!c.unresolvedPaymentAttempts?.length&&!c.cancelledAt&&!c.unpaidExplicit&&c.closureType!=="false";
 }
 const doubleTreeBrusselsClock=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Brussels",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 function canChooseDoubleTreePapa(c){
  if(!c||!isDoubleTreeHotel(c.hotelName))return false;
  const time=doubleTreeShift(c.time);
  if(time)return time==="Day";
  // Scheduled timestamps without a zone already encode Brussels wall time.
  for(const stamp of [c.scheduledAt,c.initialScheduledAt,c.startedAt,c.loadedAt]){
   if(typeof stamp!=="string")continue;
   const local=stamp.match(/^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/);
   const shift=local?doubleTreeShift(local[1]):Number.isFinite(Date.parse(stamp))?doubleTreeShift(doubleTreeBrusselsClock.format(new Date(stamp))):null;
   if(shift)return shift==="Day";
  }
  if(typeof c.doubleTreePapaDayEligible==="boolean")return c.doubleTreePapaDayEligible;
  // A new unscheduled booking uses the Brussels shift at creation. Its
  // explicit initial Day/Papa assignment is evidence; legacy contacts are not.
  return c.doubleTreeCommissionPot==="Day"||c.doubleTreeCommissionPot==="Papa";
 }
 function changeDoubleTreePot(c,pot){
  if(!canEditDoubleTreePot(c))throw Error("La caisse DoubleTree de cette course n’est plus modifiable.");
  if(!["Day","Night","Papa"].includes(pot))throw Error("Caisse DoubleTree invalide.");
  if(doubleTreePot(c)===pot)return c;
  const day=canChooseDoubleTreePapa(c);
  if(pot==="Papa"&&!day)throw Error("Papa est disponible uniquement pour les courses de jour.");
  return {...c,doubleTreeCommissionPot:pot,doubleTreePapaDayEligible:day};
 }
 const isGareDuMidi=value=>/\bgare du midi\b|\bbruxelles midi\b|\bbrussel zuid\b/.test(locationKey(value));
 const isQuaiHembeek=value=>/^(?:k ?2 ?mb$|(?:\d+ )?quai de hembeek(?: |$))/.test(locationKey(value));
 function quaiHembeekCommission(from,to){
  return isQuaiHembeek(from)&&(isGareDuMidi(to)||bruFareName(to)||
   /\b(?:bru|crl)\b|\b(?:airport|aeroport|luchthaven) (?:de )?(?:charleroi|brussels south)\b|\b(?:charleroi|brussels south) (?:airport|aeroport|luchthaven)\b|\bbrussels south charleroi\b/.test(locationKey(to)));
 }
 function quaiHembeekContact(contacts,drivers){
  const match=p=>locationKey(p.name)==="tx van mohamed 70";
  const found=contacts.filter(match),linked=new Set(found.map(p=>p.driverId).filter(Boolean));
  const options=[...found.map(row=>({row,kind:"contact"})),...drivers.filter(p=>match(p)&&!linked.has(p.id)).map(row=>({row,kind:"driver"}))];
  return options.length===1?options[0]:null;
 }
 function defaultAirportCommission(hotel,vehicle,from,to,direction,allowWithoutHotel=false,orderDefaults=false){
  const name=locationKey(hotel),address=locationKey(direction==="pickup"?from:to);
  if(!allowWithoutHotel&&(!name||!["car","van"].includes(vehicle)))return null;
  if(quaiHembeekCommission(from,to))return 10;
  const crl=/\bcrl\b|\b(charleroi|brussels south) (airport|aeroport)\b|\b(airport|aeroport) (de )?(charleroi|brussels south)\b|\bbrussels south charleroi\b/.test(address);
  const bru=/\bbru\b|\b(brussels|bruxelles|zaventem) (airport|aeroport|luchthaven)\b|\b(airport|aeroport|luchthaven) (de )?(brussels|bruxelles|zaventem)\b/.test(address);
  const doubleTree=/\bdouble\s*tree\b/.test(name),standard=/\b(the )?standard\b/.test(name),marriottBourse=/\bmarriott\b/.test(name)&&/\b(bourse|grand place)\b/.test(name);
  if(direction!=="pickup"&&(doubleTree||standard)&&isGareDuMidi(to))return null;
  if(orderDefaults&&/\bgare du midi\b/.test(address))return 0;
  if(crl===bru)return null;
  if(orderDefaults)return vehicle==="car"||marriottBourse||doubleTree&&bru?10:vehicle==="van"?doubleTree?20:15:null;
  if(bru)return doubleTree||marriottBourse||vehicle==="car"?10:vehicle==="van"?15:null;
  if(doubleTree)return 20;
  if(standard)return 25;
  if(/\bthon rogier\b/.test(name)||/\bmarriott brussels\b|\bbrussels marriott\b/.test(name))return 20;
  return 30;
 }
 function commissionMessageKey(c){
  return "commission:"+JSON.stringify([c.orderer?null:c.contactId,c.commissionCents,...(c.commissionRevision?[c.commissionRevision]:[]),...(c.orderer?[c.orderer,c.ordererPhone]:[]),...(c.ordererDriverId?[c.ordererDriverId]:[]),...(c.orderer&&c.commissionDirectoryContactId?[c.commissionDirectoryContactId]:[])]);
 }
 function commissionSmsText(c){
  const showTime=c.kind==="reservation"||c.kind==="direct"&&
   (c.commissionTimeSource==="manual"||c.commissionTimeSource===undefined&&c.directScheduled===true);
  const time=showTime&&/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time||"")?"🕒 "+c.time:"";
  const room=String(c.room||"").trim().replace(/^#+\s*/,"");
  const amount=validAmount(c.commissionCents)&&c.commissionCents>0?
   (c.commissionCents/100).toFixed(c.commissionCents%100?2:0).replace(".",",")+" €":"";
  return [quaiHembeekCommission(c.from,c.to)?"Quai de Hembeek":c.hotelName?.trim(),room?"#"+room:"",time].filter(Boolean).join(" ")+"   "+amount;
 }
 function commissionMessage(c){
  if(!c||c.commissionPaidOnSite||c.closureType==="false"||(!c.hotelName&&!c.orderer&&!quaiHembeekCommission(c.from,c.to))||!validAmount(c.commissionCents)||!c.commissionCents||doubleTreePot(c)||!(c.orderer||c.contactName))return null;
  const channel=!c.orderer&&/\bstandard\b/i.test(c.hotelName)?"whatsapp":"sms";
  return {channel,text:channel==="whatsapp"?"":commissionSmsText(c)};
 }
 function ledgerAccountingDay(c,p){
   const executionTime=c?.finishedAt||c?.startedAt||(c?.date&&validDay(c.date)?c.date+"T"+(c.time&&/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)?c.time:"12:00")+":00":null);
   return executionTime&&Number.isFinite(Date.parse(executionTime))?paymentDay(executionTime):paymentDay(p.paidAt);
 }
 // Indexer chaque écriture une seule fois : évite de reparcourir tout
 // l'historique pour chaque jour d'un bilan annuel sur le téléphone.
 function accountingIndex(s){
  const byId=new Map(s.courses.map(c=>[c.id,c])),payments=new Map(s.ledger.map(p=>[p.courseId,p]));
  const ledgerByDay=new Map(),days=new Map(),commissionByDay=new Map(),expensesByDay=new Map(),freeByDay=new Map();
  const add=(map,key,value)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(value);};
  for(const p of s.ledger){
   const c=byId.get(p.courseId),day=ledgerAccountingDay(c,p);
   days.set(p.courseId,day);add(ledgerByDay,day,p);
   if(c?.refund?.day&&c.refund.day!==day)add(ledgerByDay,c.refund.day,p);
  }
  for(const c of s.courses){
   if((c.driverIsMe!==true&&!c.chargedByOtherAt)||!validAmount(c.commissionCents)||c.status==="planned"||(c.cancelledAt&&!c.loadedAt&&!c.startedAt))continue;
   const p=payments.get(c.id),t=c.loadedAt||c.startedAt||c.finishedAt||p?.paidAt;
   if(t&&Number.isFinite(Date.parse(t)))add(commissionByDay,paymentDay(t),c.commissionCents);
  }
  for(const r of s.expenseRows||[])add(expensesByDay,r.day,r);
  for(const r of s.freeCommissions||[])add(freeByDay,r.day,r);
  return {byId,ledgerByDay,days,commissionByDay,expensesByDay,freeByDay};
 }
 function dayTotals(s,day,index=accountingIndex(s)){
  if(!validDay(day))throw Error("Jour invalide");
  const e={...blank(),...(s.entries?.[day]||{})};
  let monthlyOnlyFuel=0;
  for(const r of index.expensesByDay.get(day)||[]){
   e[r.category]+=r.amountCents;
   if(r.category==="fuel"&&r.monthlyOnly)monthlyOnlyFuel+=r.amountCents;
  }
  let cardGross=0,fee=0,cash=e.cash,hotelCommission=0,paidCourseGross=0,tips=0;
  for(const p of index.ledgerByDay.get(day)||[]){
   const c=index.byId.get(p.courseId);
   if(c?.refund?.day===day){if(p.method==="cash")cash-=c.refund.amountCents;else cardGross-=c.refund.amountCents;}
   if(index.days.get(p.courseId)!==day)continue;
   const actual=p.method==="cash"&&c?cashActual(c):{amountCents:p.amountCents,tipCents:c?.tipCents||0};
   paidCourseGross+=actual.amountCents;tips+=actual.tipCents;
   if(p.method==="cash")cash+=actual.amountCents;
   else if(p.method==="sumup"){cardGross+=p.amountCents;fee+=Math.round(p.amountCents*169/10000);}
  }
  hotelCommission=(index.commissionByDay.get(day)||[]).reduce((n,v)=>n+v,0);
  const freeRows=index.freeByDay.get(day)||[],freeCommission=freeRows.reduce((a,r)=>a+r.amountCents,0),freeCommissionPaid=freeRows.filter(r=>r.paidByMe).reduce((a,r)=>a+r.amountCents,0);
  const commission=e.commission+hotelCommission+freeCommissionPaid,cashReal=cash-commission,cardNet=cardGross-fee;
  const invoiceTtc=e.invoiceHt+Math.round(e.invoiceHt*6/100);
  // Facturation TTC comptée seulement si non comprise dans les autres encaissements.
  const revenue=cardNet+cashReal+e.appli+invoiceTtc;
  const [y,m,d]=day.split("-").map(Number);
  const days=new Date(Date.UTC(y,m,0)).getUTCDate(),monthlyFixed=(s.fixed?.[day.slice(0,7)]||0)+recurringTotal(s,day.slice(0,7));
  const fixed=Math.floor(monthlyFixed/days)+(d<=monthlyFixed%days?1:0);
  const costs=e.fuel-monthlyOnlyFuel+fixed;
  return {paidCourseGross,tips,courseFareGross:paidCourseGross-tips,cash,commission,hotelCommission,freeCommission,freeCommissionPaid,cashReal,cardGross,fee,cardNet,appli:e.appli,invoiceHt:e.invoiceHt,invoiceTtc,revenue,fuel:e.fuel,expense:e.expense,fixed,costs,result:revenue-costs,worked:revenue>0};
 }
 // Un seul moteur comptable : les périodes réutilisent strictement les écritures journalières.
 function periodTotals(s,from,to,{countReceiptDays=false}={}){
  if(!validDay(from)||!validDay(to)||from>to)throw Error("Période invalide");
  const start=Date.parse(from+"T00:00:00Z"),end=Date.parse(to+"T00:00:00Z");
  if(end-start>3660*86400000)throw Error("Choisis une période de dix ans maximum.");
  const total={workedDays:0,paidCourses:0},index=accountingIndex(s);
  for(let t=start;t<=end;t+=86400000){
   const day=new Date(t).toISOString().slice(0,10);
   const row=dayTotals(s,day,index);
   for(const [k,v] of Object.entries(row))if(k!=="worked")total[k]=(total[k]||0)+v;
   const entry=s.entries?.[day];
   const received=row.paidCourseGross>0||entry?.cash>0||entry?.appli>0||entry?.invoiceHt>0;
   if(countReceiptDays?received:row.worked)total.workedDays++;
  }
  for(const day of index.days.values())if(day>=from&&day<=to)total.paidCourses++;
  total.costs=total.fuel+total.fixed+total.expense;
  total.result=total.revenue-total.costs;
  total.average=total.workedDays?Math.round(total.revenue/total.workedDays):0;
  total.averageCourse=total.paidCourses?Math.round(total.paidCourseGross/total.paidCourses):0;
  return total;
 }
 function monthTotals(s,month){
  if(!validMonth(month))throw Error("Mois invalide");
  const [y,m]=month.split("-").map(Number),days=new Date(Date.UTC(y,m,0)).getUTCDate();
  const {paidCourses,averageCourse,...total}=periodTotals(s,month+"-01",month+"-"+String(days).padStart(2,"0"));
  return total;
 }
 function monthToDate(s,day){
  if(!validDay(day))throw Error("Jour invalide");
  const month=day.slice(0,7);
  const totals=periodTotals(s,month+"-01",day,{countReceiptDays:true});
  const turnover=totals.revenue+totals.commission+totals.fee;
  const fixed=(s.fixed?.[month]||0)+recurringTotal(s,month);
  const costs=fixed+totals.fuel+totals.expense+totals.commission+totals.fee;
  const profit=turnover-costs;
  return {turnover,costs,profit,workedDays:totals.workedDays,
   average:totals.workedDays?Math.round(profit/totals.workedDays):null};
 }
 const cleanName=n=>typeof n==="string"?n.trim():"";
 const nameKey=n=>cleanName(n).normalize("NFKD").replace(/\p{M}/gu,"").toLocaleLowerCase("fr-BE").replace(/[\p{P}\p{Z}\s]+/gu," ").trim();
 const phoneKey=n=>{let p=String(n||"").trim().replace(/[\s().-]/g,"");if(p.startsWith("00"))p="+"+p.slice(2);if(/^0[1-9]\d{6,9}$/.test(p))p="+32"+p.slice(1);return p;};
 const validId=id=>typeof id==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(id);
 function validateDirectory(s){
  const ids=new Set(),hotelCodes=new Set(),catalogIds=new Set(),driverLinks=new Set();
  for(const k of ["hotels","contacts","drivers"])for(const item of s[k]){
   if(!item||!validId(item.id)||ids.has(item.id)||!cleanName(item.name)||item.name.length>160)throw Error("Répertoire invalide ou doublon");
   ids.add(item.id);
   if(k==="hotels"){
    if(item.hotelSearchAliases!==undefined&&(!Array.isArray(item.hotelSearchAliases)||item.hotelSearchAliases.length>30||item.hotelSearchAliases.some(x=>typeof x!=="string"||x.length>160)))throw Error("Alias hôtel invalides");
    for(const [field,limit] of [["alias",160],["address",250],["code",80],["catalogId",80]]){
     if(item[field]!==undefined&&(typeof item[field]!=="string"||item[field].length>limit))throw Error("Fiche hôtel invalide");
    }
    const code=nameKey(item.code);
    if(code&&hotelCodes.has(code))throw Error("Identifiant hôtel déjà utilisé");
    if(code)hotelCodes.add(code);
    if(item.catalogId&&catalogIds.has(item.catalogId))throw Error("Hôtel déjà lié au catalogue");
    if(item.catalogId)catalogIds.add(item.catalogId);
    if(item.defaultContactId&&!s.contacts.some(c=>c.id===item.defaultContactId&&c.hotelId===item.id))throw Error("Contact par défaut invalide");
   }else{
    if(typeof item.phone!=="string"||!/^\+?[0-9]{3,20}$/.test(item.phone))throw Error("Téléphone invalide");
    if(item.separateFrom!==undefined&&(!Array.isArray(item.separateFrom)||item.separateFrom.some(key=>typeof key!=="string")))throw Error("Décision de répertoire invalide");
    if(item.otherPhones!==undefined&&(!Array.isArray(item.otherPhones)||item.otherPhones.some(n=>typeof n!=="string"||!/^\+?[0-9]{3,20}$/.test(n))))throw Error("Téléphone secondaire invalide");
    if(k==="contacts"&&!s.hotels.some(h=>h.id===item.hotelId))throw Error("Hôtel du contact manquant");
    if(k==="contacts"&&item.driverId){
     const key=item.hotelId+":"+item.driverId;
     if(!s.drivers.some(d=>d.id===item.driverId)||driverLinks.has(key))throw Error("Lien chauffeur invalide ou déjà présent");
     driverLinks.add(key);
    }
   }
  }
 }
 function personMatches(a,b){
  const numbers=p=>[p.phone,...(p.otherPhones||[])].filter(Boolean).map(phoneKey);
  if(numbers(a).some(n=>numbers(b).includes(n)))return true;
  if(a.nativeId&&a.nativeId===b.nativeId)return true;
  const x=nameKey(a.name).replace(/ /g,""),y=nameKey(b.name).replace(/ /g,"");
  if(!x||!y)return false;
  if(x===y)return true;
  if(Math.min(x.length,y.length)<4||Math.abs(x.length-y.length)>1)return false;
  let i=0,j=0,edits=0;
  while(i<x.length&&j<y.length){
   if(x[i]===y[j]){i++;j++;continue;}
   if(++edits>1)return false;
   if(x.length>=y.length)i++;
   if(y.length>=x.length)j++;
  }
  return edits+x.length-i+y.length-j<=1;
 }
 const personIdentity=p=>JSON.stringify([p.id,nameKey(p.name),phoneKey(p.phone),p.otherPhones||[],p.nativeId||"",p.hotelId||""]);
 function directoryMatches(s,kind,item){
  if(!["drivers","contacts"].includes(kind))return [];
  return s[kind].filter(p=>p.id!==item.id&&personMatches(p,item)&&!(item.separateFrom||[]).includes(personIdentity(p))&&!(p.separateFrom||[]).includes(personIdentity(item)));
 }
 function hotelContactHotelIds(s,source){
  return [...new Set(s.contacts.filter(row=>
   row.id===source.id||
   (source.driverId&&row.driverId
    ?source.driverId===row.driverId
    :(!source.driverId&&!row.driverId&&source.nativeId&&source.nativeId===row.nativeId)||
     (nameKey(source.name)===nameKey(row.name)&&phoneKey(source.phone)===phoneKey(row.phone)))
  ).map(row=>row.hotelId))];
 }
 function linkHotelContact(s,sourceId,links){
  const source=s.contacts.find(row=>row.id===sourceId);
  if(!source||!Array.isArray(links)||!links.length)throw Error("Choisis un contact et au moins un hôtel.");
  const occupied=new Set(hotelContactHotelIds(s,source));
  let next=s;
  for(const {hotelId,id} of links){
   if(!s.hotels.some(h=>h.id===hotelId)||occupied.has(hotelId))throw Error("Cet hôtel est introuvable ou ce contact y est déjà enregistré.");
   if(next.contacts.some(c=>c.id===id))throw Error("Identifiant de contact déjà utilisé.");
   next=saveDirectory(next,"contacts",{id,hotelId,name:source.name,phone:source.phone,driverId:source.driverId},"keep");
   occupied.add(hotelId);
  }
  return next;
 }
 function saveDirectory(s,kind,item,decision){
  if(!["hotels","contacts","drivers"].includes(kind)||!item||!validId(item.id))throw Error("Élément inconnu");
  const list=s[kind],existing=list.find(p=>p.id===item.id);
  const name=cleanName(item.name);
  const next=kind==="hotels"?{id:item.id,name,defaultContactId:item.defaultContactId||null}:
   {id:item.id,name,phone:phoneKey(item.phone),nativeId:String(item.nativeId||"").slice(0,120),...(kind==="contacts"?{hotelId:item.hotelId}:{})};
  if(kind==="hotels"){
   if(existing?.hotelSearchAliases)next.hotelSearchAliases=existing.hotelSearchAliases;
   for(const field of ["alias","address","code","catalogId"]){
    const value=cleanName(item[field]??existing?.[field]);
    if(value)next[field]=value;
   }
  }
  if(kind==="contacts"){
   const driverId=item.driverId||existing?.driverId;
   if(driverId){
    const driver=s.drivers.find(row=>row.id===driverId);
    if(!driver)throw Error("Chauffeur introuvable");
    Object.assign(next,{driverId,name:driver.name,phone:driver.phone});
   }
  }
  if(kind==="drivers" && [1,2,3].includes(item.priorityClass??existing?.priorityClass))next.priorityClass=item.priorityClass??existing.priorityClass;
  if(kind==="drivers"){
   const category=item.category??existing?.category,availability=item.availability??existing?.availability;
   if(["car","van","limousine"].includes(category))next.category=category;
   if(availability&&(availability.day||availability.night))next.availability={day:!!availability.day,night:!!availability.night};
  }
  if(existing?.otherPhones)next.otherPhones=existing.otherPhones.filter(n=>n!==next.phone);
  if(existing?.separateFrom&&personIdentity(existing)===personIdentity(next))next.separateFrom=existing.separateFrom;
  const matches=directoryMatches(s,kind,next);
  if(matches.length&&!decision)throw Error("Doublon possible : vérifier les fiches.");
  if(decision==="keep")next.separateFrom=[...new Set([...(next.separateFrom||[]),...matches.map(personIdentity)])];
  let result={...s};
  let updated=list;
  if(decision&&decision!=="keep"){
   const other=matches.find(p=>p.id===decision);
   if(!other||kind==="contacts"&&other.hotelId!==next.hotelId)throw Error("Fusion incompatible avec les liens hôtel.");
   const retained=existing?next.id:other.id;
   next.otherPhones=[...new Set([...(next.otherPhones||[]),other.phone,...(other.otherPhones||[])])].filter(n=>n!==next.phone);
   next.id=retained;
   if(!next.nativeId)next.nativeId=other.nativeId||"";
   if(retained!==other.id){
    updated=list.filter(p=>p.id!==other.id);
    if(kind==="contacts")result.hotels=s.hotels.map(h=>h.defaultContactId===other.id?{...h,defaultContactId:retained}:h);
    const key=kind==="contacts"?"contactId":"driverId";
    result.courses=s.courses.map(c=>c[key]===other.id?{...c,[key]:retained}:c);
    if(kind==="drivers"){
     const linkedHotels=new Set(s.contacts.filter(c=>c.driverId===retained).map(c=>c.hotelId));
     result.contacts=s.contacts.map(c=>c.driverId!==other.id?c:
      linkedHotels.has(c.hotelId)?Object.fromEntries(Object.entries(c).filter(([field])=>field!=="driverId")):{...c,driverId:retained});
    }
   }
  }
  result[kind]=updated.some(p=>p.id===next.id)?updated.map(p=>p.id===next.id?next:p):[...updated,next];
  if(kind==="drivers")result.contacts=result.contacts.map(c=>c.driverId===next.id?
   {...c,name:next.name,phone:next.phone}:c);
  validateDirectory(result);return result;
 }
 // The tidy directory is a reversible view. Never rewrite historical hotels, courses or GPS pins.
 const doubleTreeBrusselsName="DoubleTree by Hilton Brussels City",doubleTreeBrusselsId="osm:relation/3245216";
 function officialDirectoryHotelName(h){
  const name=locationKey(h.name),address=locationKey(h.address);
  const known=/^double ?tree(?: by hilton(?: brussels city)?)?$/.test(name);
  return h.catalogId===doubleTreeBrusselsId||known&&!h.catalogId&&(!address||/^rue gineste 3(?: |$)/.test(address))?doubleTreeBrusselsName:h.name;
 }
 const doubleTreeBrusselsAddress="Rue Gineste 3, 1210 Bruxelles";
 const distinctStandard=h=>/\bstandard\b/.test(locationKey(h.name+" "+(h.alias||"")));
 function hotelIdentityKeys(h){
  return [h.name,h.alias,h.address,h.code,h.catalogId,officialDirectoryHotelName(h),...(h.hotelSearchAliases||[])].filter(Boolean);
 }
 function sameRegisteredHotel(a,b){
  if(distinctStandard(a)||distinctStandard(b)||a.catalogId&&b.catalogId&&a.catalogId!==b.catalogId)return false;
  const x=locationKey(a.address),y=locationKey(b.address);
  if(a.catalogId&&a.catalogId===b.catalogId)return true;
  const xn=locationKey(officialDirectoryHotelName(a)),yn=locationKey(officialDirectoryHotelName(b));
  if(xn===locationKey(doubleTreeBrusselsName)&&yn===xn)
   return (!x||/^rue gineste 3(?: |$)/.test(x))&&(!y||/^rue gineste 3(?: |$)/.test(y));
  if(!x||x!==y)return false;
  const left=[a.name,a.alias].map(locationKey).filter(Boolean),right=[b.name,b.alias].map(locationKey).filter(Boolean);
  return left.some(n=>right.includes(n));
 }
 function consolidateRegisteredHotels(state,catalog=[]){
  let hotels=state.hotels.slice(),contacts=state.contacts.slice(),saved=(state.savedPlaces||[]).slice();
  const redirects=new Map();
  let changed=false;
  const official=catalog.filter(row=>Array.isArray(row)&&row.length>=3&&row.every(x=>typeof x==="string"));
  if(!official.some(([id])=>id===doubleTreeBrusselsId))official.push([doubleTreeBrusselsId,doubleTreeBrusselsName,doubleTreeBrusselsAddress]);
  for(const [catalogId,name,address] of official){
   if(hotels.some(h=>sameRegisteredHotel(h,{name,address,catalogId})||h.catalogId===catalogId))continue;
   if(/\bstandard\b/.test(locationKey(name)))continue;
   const candidate=saved.some(row=>!row.hotelId&&
    locationKey(row.label)===locationKey(name)&&locationKey(row.address)===locationKey(address))||
    catalogId===doubleTreeBrusselsId&&saved.some(row=>!row.hotelId&&
     officialDirectoryHotelName({name:row.label,address:row.address})===name);
   if(!candidate)continue;
   const used=new Set([...hotels,...contacts,...state.drivers].map(x=>x.id));
   let id="hotel-catalog-"+catalogId.replace(/[^a-zA-Z0-9_-]/g,"-").slice(0,59);
   while(used.has(id))id=id.slice(0,76)+"-x";
   hotels.push({id,name,address,catalogId,defaultContactId:null});changed=true;
  }
  for(const seed of hotels.slice()){
   if(!hotels.some(h=>h.id===seed.id))continue;
   const matching=hotels.filter(h=>h.id!==seed.id&&sameRegisteredHotel(seed,h));
   const group=[seed,...matching];
   if(group.length<2||matching.some((h,i)=>matching.slice(i+1).some(other=>!sameRegisteredHotel(h,other))))continue;
   const ids=new Set(group.map(h=>h.id)),people=contacts.filter(c=>ids.has(c.hotelId));
   // Do not guess which contact to discard if both fiches explicitly link the same driver.
   const driverIds=people.map(c=>c.driverId).filter(Boolean);
   if(new Set(driverIds).size!==driverIds.length)continue;
   const count=id=>people.filter(c=>c.hotelId===id).length;
   group.sort((a,b)=>count(b.id)-count(a.id)||Number(!!b.defaultContactId)-Number(!!a.defaultContactId)||Number(!!b.catalogId)-Number(!!a.catalogId));
   const primary=group[0],verified=group.find(h=>h.catalogId),old=group.slice(1);
   const canonical=official.find(([id])=>id===(primary.catalogId||verified?.catalogId));
   const aliases=[...new Set(group.flatMap(h=>[h.name,h.alias,...(h.hotelSearchAliases||[])]).filter(Boolean))].slice(0,30);
   const master={...primary,name:canonical?.[1]||officialDirectoryHotelName(verified||primary),
    address:primary.address||verified?.address||canonical?.[2]||old.find(h=>h.address)?.address||"",
    defaultContactId:primary.defaultContactId||old.find(h=>h.defaultContactId)?.defaultContactId||null,
    hotelSearchAliases:aliases};
   if(!master.catalogId&&verified?.catalogId)master.catalogId=verified.catalogId;
   const removed=new Set(old.map(h=>h.id));
   for(const id of removed)redirects.set(id,master.id);
   hotels=hotels.filter(h=>!removed.has(h.id)).map(h=>h.id===master.id?master:h);
   contacts=contacts.map(c=>removed.has(c.hotelId)?{...c,hotelId:master.id}:c);
   changed=true;
  }
  const relink=c=>redirects.has(c.hotelId)?{...c,hotelId:redirects.get(c.hotelId)}:c;
  if(!changed)return state;
  saved=saved.map(relink);
  const next={...state,hotels,contacts,courses:state.courses.map(relink)};
  if(state.savedPlaces!==undefined)next.savedPlaces=saved;
  if(state.trash)next.trash=state.trash.map(row=>{
   const course=relink(row.course);return course===row.course?row:{...row,course};
  });
  return next;
 }
 function directoryHotelView(state){
  const contacted=new Set(state.contacts.map(c=>c.hotelId));
  const hotels=state.hotelDirectorySimplified?state.hotels.filter(h=>contacted.has(h.id)||officialDirectoryHotelName(h)===doubleTreeBrusselsName):state.hotels;
  const aliases=new Map(hotels.map(h=>[h.id,h.hotelSearchAliases||[]]));
  return {hotels,links:new Map(),aliases};
 }
 function removeDirectory(s,kind,id){
  if(!["hotels","contacts","drivers"].includes(kind)||!s[kind].some(x=>x.id===id))throw Error("Élément inconnu");
  let next={...s,[kind]:s[kind].filter(x=>x.id!==id)};
  if(kind==="hotels"){
   next.contacts=next.contacts.filter(c=>c.hotelId!==id);
   if(next.savedPlaces)next.savedPlaces=next.savedPlaces.map(row=>{
    if(row.hotelId!==id)return row;
    const {hotelId,...retained}=row;return retained;
   });
  }
  if(kind==="contacts")next={...next,hotels:next.hotels.map(h=>h.defaultContactId===id?{...h,defaultContactId:null}:h)};
  if(kind==="drivers")next.contacts=next.contacts.map(contact=>{
   if(contact.driverId!==id)return contact;
   const {driverId,...retained}=contact;
   return retained;
  });
  validateDirectory(next);return next;
 }
 function moveDirectory(s,kind,id,delta){
  if(!["hotels","contacts","drivers"].includes(kind)||![1,-1].includes(delta))throw Error("Déplacement invalide");
  const list=s[kind].slice(),i=list.findIndex(x=>x.id===id);if(i<0)throw Error("Élément inconnu");
  const j=i+delta;if(j<0||j>=list.length)return s;
  [list[i],list[j]]=[list[j],list[i]];return {...s,[kind]:list};
 }
 // Persist only opaque Google Place IDs, never Google names or coordinates.
 function validPlaceId(value){return typeof value==="string"&&/^[A-Za-z0-9_-]{1,512}$/.test(value);}
 function withPlaceRefs(course,refs){
  const next={...course};delete next.placeRefs;
  if(refs==null)return next;
  if(typeof refs!=="object"||Array.isArray(refs)||Object.keys(refs).some(k=>!["from","to","stops"].includes(k)))throw Error("Références de lieux invalides");
  const result={};
  for(const key of ["from","to"])if(refs[key]!=null){if(!validPlaceId(refs[key])||typeof course[key]!=="string"||!course[key].trim())throw Error("Référence de lieu invalide");result[key]=refs[key];}
  if(refs.stops!=null){
   if(!Array.isArray(refs.stops)||refs.stops.length!==(course.stops||[]).length||refs.stops.some(v=>v!==null&&!validPlaceId(v)))throw Error("Références des arrêts invalides");
   if(refs.stops.some(Boolean))result.stops=refs.stops.slice();
  }
  if(Object.keys(result).length)next.placeRefs=result;
  return next;
 }
 function validatePersonalPlaces(rows){
  if(!Array.isArray(rows)||rows.length>10000)throw Error("Noms personnalisés invalides");
  const ids=new Set();
  for(const r of rows){
   if(!r||!validPlaceId(r.id)||ids.has(r.id)||typeof r.label!=="string"||!r.label.trim()||r.label.length>250||/^[-+]?\d{1,3}(?:[.,]\d+)?\s*[,;\s]\s*[-+]?\d{1,3}(?:[.,]\d+)?$/.test(r.label.trim()))throw Error("Nom personnalisé invalide");
   ids.add(r.id);
   if(r.gps!==undefined&&(!r.gps||r.gps.source!=="driver-gps"||!Number.isFinite(r.gps.latitude)||!Number.isFinite(r.gps.longitude)||Math.abs(r.gps.latitude)>90||Math.abs(r.gps.longitude)>180||!Number.isFinite(r.gps.accuracy)||r.gps.accuracy<0||r.gps.accuracy>50))throw Error("Position personnelle invalide");
  }
 }
 function savePersonalPlace(s,row){
  const old=(s.personalPlaces||[]).find(r=>r.id===row.id);
  const next={id:row.id,label:row.label.trim(),...(row.gps?{gps:row.gps}:old?.gps?{gps:old.gps}:{})};
  const rows=[...(s.personalPlaces||[]).filter(r=>r.id!==row.id),next];
  validatePersonalPlaces(rows);return {...s,personalPlaces:rows};
 }
 function importPersonalPlaces(s,rows){validatePersonalPlaces(rows);return {...s,personalPlaces:rows};}
 function removePersonalPlace(s,id){return {...s,personalPlaces:(s.personalPlaces||[]).filter(r=>r.id!==id)};}
 function nearbyPersonalPlaces(s,position){
  if(!position||!Number.isFinite(position.latitude)||!Number.isFinite(position.longitude))return [];
  const rad=Math.PI/180,dist=g=>12742000*Math.asin(Math.sqrt(Math.min(1,Math.sin((g.latitude-position.latitude)*rad/2)**2+Math.cos(position.latitude*rad)*Math.cos(g.latitude*rad)*Math.sin((g.longitude-position.longitude)*rad/2)**2)));
  return (s.personalPlaces||[]).filter(r=>r.gps).map(r=>({...r,distance:dist(r.gps)})).filter(r=>r.distance<=400).sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id)).slice(0,5);
 }
 // The original catalogue had no role metadata. Only evidence from course refs
 // can establish destination-only usage; unknown/dual-use rows remain backed up.
 const locationKey=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
 const locationPoint=p=>!!p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;
 const locationFields=["point","pickup","dropoff"];
 function savedPlaceRef(row,from){
  const point=row[from?"pickup":"dropoff"]||row.point;
  if(!locationPoint(point))return row.googleId||null;
  const part=n=>String(Math.round(n*1e7)).replace("-","n");
  return "taxi43gps_"+part(point.latitude)+"_"+part(point.longitude);
 }
 function parseSavedPlaceRef(ref){
  const m=/^taxi43gps_(n?\d{1,10})_(n?\d{1,10})$/.exec(ref||"");
  if(!m)return null;
  const point={latitude:Number(m[1].replace("n","-"))/1e7,longitude:Number(m[2].replace("n","-"))/1e7};
  return locationPoint(point)?point:null;
 }
 // A Waze location link contains explicit coordinates or a spatial cell.
 // A short hash is decoded to the same cell centre displayed by Waze.
 function parseWazePoint(raw){
  const found=String(raw||"").slice(0,2000).match(/https?:\/\/[^\s<>"]+|waze:\/\/[^\s<>"]+/gi)||[];
  if(found.length!==1)return null;
  let url;
  try{url=new URL(found[0].replace(/[).,;]+$/,""));}catch(_){return null;}
  if(url.username||url.password||url.port)return null;
  const native=url.protocol==="waze:"&&url.hostname==="";
  if(!native&&(url.protocol!=="https:"||!["waze.com","www.waze.com"].includes(url.hostname)))return null;
  const args=url.searchParams;
  if(["from","to","share_drive","shareDrive","route","tripId"].some(k=>args.has(k)))return null;
  const argsLL=args.getAll("ll"),argsH=args.getAll("h"),path=url.pathname.replace(/\/$/,"");
  const short=!native?path.match(/^\/ul\/h([0123456789bcdefghjkmnpqrstuvwxyz]{9,12})$/):null;
  if((native&&path!=="")||(!native&&!short&&!["/ul","/live-map","/livemap"].includes(path)))return null;
  if(argsLL.length===1&&!short&&!argsH.length){
   const parts=argsLL[0].split(",").map(x=>x.trim());
   if(parts.length!==2||parts.some(x=>!/^[-+]?\d{1,3}(?:\.\d+)?$/.test(x)))return null;
   const point={latitude:Number(parts[0]),longitude:Number(parts[1])};
   return locationPoint(point)?point:null;
  }
  if(argsLL.length||argsH.length>1||(short&&argsH.length))return null;
  const hash=short?.[1]||((path==="/ul"||path==="/live-map"||path==="/livemap")?argsH[0]:"");
  if(!/^[0123456789bcdefghjkmnpqrstuvwxyz]{9,12}$/.test(hash||""))return null;
  const bounds=[[-180,180],[-90,90]],alphabet="0123456789bcdefghjkmnpqrstuvwxyz";
  let bit=0;
  for(const char of hash){
   const digit=alphabet.indexOf(char);
   for(const mask of [16,8,4,2,1]){
    const limits=bounds[bit++%2],middle=(limits[0]+limits[1])/2;
    limits[digit&mask?0:1]=middle;
   }
  }
  return {latitude:(bounds[1][0]+bounds[1][1])/2,longitude:(bounds[0][0]+bounds[0][1])/2};
 }
 // In older saved places the share link could be stored in the address box.
 // Keep it out of the visible label and use it only as a fallback point.
 function savedWazeLinkPoint(value){
  const text=String(value||"").trim();
  return /^(?:https:\/\/|waze:\/\/)[^\s<>"]+$/i.test(text)?parseWazePoint(text):null;
 }
 function savedRoutingRef(row,from){
  const explicit=savedPlaceRef(row,from);
  if(parseSavedPlaceRef(explicit))return explicit;
  const legacy=savedWazeLinkPoint(row.address)||savedWazeLinkPoint(row.label);
  return legacy?savedPlaceRef({point:legacy},from):explicit;
 }
 function isSavedWazeLink(value){
  try{
   const url=new URL(String(value||"").trim());
   return !url.username&&!url.password&&!url.port&&
    (url.protocol==="https:"&&["waze.com","www.waze.com"].includes(url.hostname)||url.protocol==="waze:"&&url.hostname==="");
  }catch(_){return false;}
 }
 function savedRoutingLabel(row){
  const label=String(row.label||"").trim(),address=String(row.address||"").trim();
  if(isSavedWazeLink(label)&&address&&!/^(?:https?:|waze:)/i.test(address)&&
   (savedRoutingRef(row,false)||savedRoutingRef(row,true)))return address;
  if(savedRoutingRef(row,false)||savedRoutingRef(row,true))return label;
  return address||label;
 }
 function savedWazeLabelResolver(savedPlaces){
  const labels=[new Map(),new Map()],links=new Map();
  const remember=(map,key,label)=>{
   const names=map.get(key)||new Set();names.add(label);map.set(key,names);
  };
  for(const row of savedPlaces||[]){
   const label=savedRoutingLabel(row);
   if(!label||/^(?:https?:|waze:)/i.test(label))continue;
   for(const value of [row.address,row.label])if(savedWazeLinkPoint(value))remember(links,value.trim(),label);
   for(const role of [0,1]){
    const ref=savedRoutingRef(row,role===0);
    if(!parseSavedPlaceRef(ref))continue;
    remember(labels[role],ref,label);
   }
  }
  return (value,ref,role)=>{
   const point=savedWazeLinkPoint(value);
   if((!point&&!(isSavedWazeLink(value)&&parseSavedPlaceRef(ref)))||ref&&!parseSavedPlaceRef(ref))return [value,ref];
   const exact=ref||savedPlaceRef({point},role===0);
   // A previous booking may retain the original link rather than the newer
   // role-specific point. Its own recorded coordinates still take priority.
   const byPoint=labels[role].get(exact),byLink=point?links.get(value.trim()):null;
   const matches=new Set([...(byPoint||[]),...(byLink||[])]);
   return matches.size===1?[[...matches][0],exact]:[value,ref];
  };
 }
 function repairSavedWazeCourseLabels(state){
  const update=savedWazeLabelResolver(state.savedPlaces);
  let changed=false;
  const courses=state.courses.map(course=>{
   if(!["planned","loaded","in_progress"].includes(course.status)||course.cancelledAt)return course;
   const refs={...course.placeRefs};
   const [from,fromRef]=update(course.from,refs.from,0),[to,toRef]=update(course.to,refs.to,1);
   const stops=(course.stops||[]).map((text,i)=>i<(course.stopIndex||0)?[text,refs.stops?.[i]]:update(text,refs.stops?.[i],1));
   if(from===course.from&&to===course.to&&stops.every(([text],i)=>text===course.stops[i]))return course;
   const next={...course,from,to};
   if(course.stops)next.stops=stops.map(([text])=>text);
   changed=true;
   return withPlaceRefs(next,{from:fromRef,to:toRef,stops:stops.map(([,ref])=>ref||null)});
  });
  return changed?{...state,courses}:state;
 }
 function validateSavedPlaces(rows){
  if(!Array.isArray(rows)||rows.length>10000)throw Error("Répertoire Mes lieux invalide");
  const ids=new Set(),names=new Set(),googleIds=new Set(),points=new Set();
  for(const row of rows){
   const key=locationKey(row?.label),coordinate=savedPlaceRef(row||{},true);
   if(!row||!validPlaceId(row.id)||ids.has(row.id)||!key||names.has(key)||typeof row.label!=="string"||row.label.length>160||
     typeof row.address!=="string"||row.address.length>250||(row.hotelId!=null&&!validId(row.hotelId))||
     (row.googleId!=null&&(!validPlaceId(row.googleId)||row.googleId.startsWith("taxi43gps_")||googleIds.has(row.googleId)))||
     locationFields.some(k=>row[k]!=null&&!locationPoint(row[k]))||
     (!row.address&&!row.googleId&&!row.point&&(!row.pickup||!row.dropoff))||(/^taxi43gps_/.test(coordinate||"")&&points.has(coordinate)))
    throw Error("Lieu incomplet, invalide ou déjà enregistré.");
   ids.add(row.id);names.add(key);if(row.googleId)googleIds.add(row.googleId);
   if(/^taxi43gps_/.test(coordinate||""))points.add(coordinate);
  }
  return rows;
 }
 function saveSavedPlace(s,row){
  const rows=[...(s.savedPlaces||[]).filter(r=>r.id!==row.id),row];
  validateSavedPlaces(rows);return {...s,savedPlaces:rows,placeMigration43:true};
 }
 function migrateSavedPlaces(s){
  if(s.placeMigration43===true)return s;
  const pickup=new Set(),dropoff=new Set();
  for(const c of [...s.courses,...(s.trash||[]).map(x=>x.course)]){
   if(c.placeRefs?.from)pickup.add(c.placeRefs.from);
   if(c.placeRefs?.to)dropoff.add(c.placeRefs.to);
   for(const id of c.placeRefs?.stops||[])if(id)dropoff.add(id);
  }
  const personalPlaces=(s.personalPlaces||[]).filter(r=>r.gps?.source==="driver-gps"||pickup.has(r.id)||!dropoff.has(r.id));
  return {...s,personalPlaces,savedPlaces:s.savedPlaces||[],placeMigration43:true};
 }
 function customerReceiptCode(c){
  if(c?.paymentReceiptLayout!=="transport-taxi-v3")return "";
  return (c.payment.method==="cash"?"ESP":"CB")+"-"+c.customerReceiptNumber;
 }
 function archivedMatches(c,{query="",driver="all",status="all"}={}){
  if(driver==="me"&&c.driverIsMe===false||driver==="other"&&c.driverIsMe!==false)return false;
  const actual=c.closureType==="false"?"false":c.cancelledAt?"cancelled":c.chargedByOtherAt||(c.status==="archived"&&c.payment)?"completed":"unpaid";
  if(status!=="all"&&actual!==status)return false;
  const key=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  if(/^\+?[0-9 ().-]+$/.test(query.trim())&&query.replace(/\D/g,"").length>=3&&String(c.phone||"").replace(/\D/g,"").includes(query.replace(/\D/g,"")))return true;
  const terms=key(query).split(/\s+/).filter(Boolean);
  const hay=key([c.client,c.room,c.phone,c.from,c.to,c.hotelName,c.contactName,c.driverName,c.nonCompletionReason,customerReceiptCode(c),...(c.stops||[])].join(" "));
  return terms.every(t=>hay.includes(t));
 }
 // Read-only month display: each eligible course belongs to exactly one section.
 function monthlyHotelCommissions(state,month){
  const pots={Day:0,Night:0,Papa:0},extra=new Map(),standard=new Map(),other=new Map();
  const hotels=new Map(state.hotels.map(h=>[h.id,h]));
  const contacts=new Map(state.contacts.map(c=>[c.id,c]));
  const normalize=value=>String(value||"").normalize("NFC").trim().toLocaleLowerCase("fr-BE");
  const add=(map,key,name,amountCents,venue="")=>{
   const row=map.get(key)||{name,amountCents:0,venues:new Set()};
   row.amountCents+=amountCents;
   if(venue)row.venues.add(venue);
   map.set(key,row);
  };
  for(const c of state.courses){
   if(!c.commissionCents||c.closureType==="false"||!(c.finishedAt||c.status==="archived"))continue;
   const day=c.finishedAt?paymentDay(c.finishedAt):(c.date||(c.chargedByOtherAt?paymentDay(c.chargedByOtherAt):""));
   if(!day||day.slice(0,7)!==month)continue;
   const hotel=hotels.get(c.hotelId),label=c.hotelName||hotel?.name||"";
   const double=/double\s*tree/i.test(label),std=/\bstandard\b/i.test(label);
   const pot=doubleTreePot(c);
   if(double&&Object.hasOwn(pots,pot)){pots[pot]+=c.commissionCents;continue;}
   const person=c.orderer||c.contactName||"";
   const contact=contacts.get(c.commissionDirectoryContactId||(!c.orderer?c.contactId:null));
   const driver=c.ordererDriverId||contact?.driverId;
   const id=driver?"driver:"+driver:contact?.id?"contact:"+contact.id:!c.orderer&&c.contactId?"contact:"+c.contactId:person?"name:"+normalize(person):"hotel:"+String(c.hotelId||normalize(label));
   add(double?extra:std?standard:other,id,person||((double||std)?"Sans contact":label||"Sans bénéficiaire"),c.commissionCents,label);
  }
  const free=(state.freeCommissions||[]).filter(row=>row.day.slice(0,7)===month);
  for(const row of free){
   const name=row.beneficiary||"Sans bénéficiaire";
   const matches=row.beneficiary?[...other].filter(([,entry])=>normalize(entry.name)===normalize(name)):[];
   const id=matches.length===1?matches[0][0]:"free:"+normalize(name);
   add(other,id,name,row.amountCents);
  }
  const collator=new Intl.Collator("fr-BE",{sensitivity:"base"});
  const rows=map=>[...map.values()].map(({name,amountCents,venues})=>({name,amountCents,venues:[...venues].sort(collator.compare)}))
   .sort((a,b)=>collator.compare(a.name,b.name)||collator.compare(a.venues.join(" "),b.venues.join(" ")));
  const total=map=>[...map.values()].reduce((sum,row)=>sum+row.amountCents,0);
  return {doubleTree:{pots,extra:rows(extra),totalCents:Object.values(pots).reduce((a,b)=>a+b,0)+total(extra)},
   standard:{rows:rows(standard),totalCents:total(standard)},other:{rows:rows(other),totalCents:total(other),free}};
 }
 function validateState(s){
  if(!s||typeof s!=="object"||!["hotels","contacts","drivers","courses","ledger"].every(k=>Array.isArray(s[k])))throw Error("Sauvegarde invalide");
  validateDirectory(s);
  if(s.hotelDirectorySimplified!==undefined&&typeof s.hotelDirectorySimplified!=="boolean")throw Error("Réglage du répertoire invalide");
  if(s.savedPlaces!==undefined)validateSavedPlaces(s.savedPlaces);
  if(s.placeMigration43!==undefined&&s.placeMigration43!==true)throw Error("Version de Mes lieux invalide");
  if(s.personalPlaces!==undefined)validatePersonalPlaces(s.personalPlaces);
  if(s.recurringFixed!==undefined)validateRecurring(s.recurringFixed);
  if(s.expenseRows!==undefined)validateExpenses(s.expenseRows);
  if(s.freeCommissions!==undefined)validateFreeCommissions(s.freeCommissions);
  if(s.receiptProfile!==undefined)validateReceiptProfile(s.receiptProfile);
  if(s.lastCustomerReceiptNumber!==undefined&&(!Number.isSafeInteger(s.lastCustomerReceiptNumber)||s.lastCustomerReceiptNumber<15000))throw Error("Compteur des reçus invalide");
  const receiptNumbers=new Set();
  const ids=new Set(),ledgerIds=new Set(),attempts=new Set(),references=new Set(),statuses=new Set(["planned","loaded","in_progress","awaiting_payment","payment_pending","archived"]);
  for(const c of s.courses){
   if(!c||typeof c.id!=="string"||!c.id||ids.has(c.id)||!statuses.has(c.status))throw Error("Course invalide ou doublon");
   ids.add(c.id);
   if(c.closureType!==undefined&&(c.closureType!=="false"||c.status!=="awaiting_payment"||!c.cancelledAt||!c.unpaidExplicit||c.payment||c.commissionCents!==0||c.loadedAt||c.startedAt||typeof c.nonCompletionReason!=="string"||c.nonCompletionReason.length>500))throw Error("Fausse course incohérente");
   if(c.room!==undefined&&(typeof c.room!=="string"||c.room.length>40))throw Error("Numéro de chambre invalide");
   if(c.notes!==undefined&&(typeof c.notes!=="string"||c.notes.length>500))throw Error("Remarque invalide");
   if(c.fixedPriceCents!==undefined&&!validAmount(c.fixedPriceCents))throw Error("Prix fixe invalide");
   if(c.directScheduled!==undefined&&typeof c.directScheduled!=="boolean")throw Error("Horaire direct invalide");
   if(c.placeRefs!==undefined)withPlaceRefs(c,c.placeRefs);
   if(c.stops!==undefined&&(!Array.isArray(c.stops)||c.stops.some(x=>typeof x!=="string"||!x.trim()||x.length>250)))throw Error("Arrêts intermédiaires invalides");
   if(c.stopIndex!==undefined&&(!Number.isSafeInteger(c.stopIndex)||c.stopIndex<0||c.stopIndex>(c.stops||[]).length))throw Error("Progression des arrêts invalide");
   validateCashCorrections(c);
   if(c.receiptIdentity!==undefined){if(c.status!=="archived"||c.payment?.method!=="cash")throw Error("Identité de reçu incompatible");validateReceiptProfile(c.receiptIdentity);}
   if(c.paymentReceiptLayout!==undefined&&!["transport-taxi-v1","transport-taxi-v2","transport-taxi-v3"].includes(c.paymentReceiptLayout))throw Error("Modèle de reçu invalide");
   if(c.paymentReceiptLayout==="transport-taxi-v3"){
    const n=c.customerReceiptNumber;
    if(c.status!=="archived"||!["cash","sumup"].includes(c.payment?.method)||!Number.isSafeInteger(n)||n<15000||
       s.lastCustomerReceiptNumber===undefined||n>s.lastCustomerReceiptNumber||receiptNumbers.has(n))throw Error("Numéro de reçu invalide ou doublon");
    receiptNumbers.add(n);
   }else if(c.customerReceiptNumber!==undefined)throw Error("Numéro de reçu incompatible");
   if(c.doubleTreeCommissionPot!==undefined&&(!isDoubleTreeHotel(c.hotelName)||!["Day","Night","Papa"].includes(c.doubleTreeCommissionPot)))throw Error("Caisse DoubleTree invalide");
   if(c.doubleTreePapaDayEligible!==undefined&&(typeof c.doubleTreePapaDayEligible!=="boolean"||!c.doubleTreeCommissionPot))throw Error("Horaire de caisse DoubleTree invalide");
   if(c.commissionDirectoryContactId!=null&&!validId(c.commissionDirectoryContactId))throw Error("Contact de commission invalide");
   if(c.ordererDriverId!=null&&(!validId(c.ordererDriverId)||typeof c.orderer!=="string"||!c.orderer.trim()||c.orderer.length>160||typeof c.ordererPhone!=="string"||c.ordererPhone.length>40))throw Error("Apporteur invalide");
   if(c.commissionPaidOnSite!==undefined&&typeof c.commissionPaidOnSite!=="boolean")throw Error("Règlement de commission invalide");
   if(c.commissionCents!==undefined&&!validAmount(c.commissionCents))throw Error("Commission invalide");
   if(c.tipCents!==undefined&&(!validAmount(c.tipCents)||(c.tipCents>0&&(!["awaiting_payment","payment_pending","archived"].includes(c.status)||c.tipCents>=(c.payment?.amountCents??c.paymentDraftCents??0)))))throw Error("Pourboire incohérent");
   if(c.paymentDraftCents!==undefined&&(!validAmount(c.paymentDraftCents)||(c.paymentDraftCents===0&&!(c.status==="awaiting_payment"&&c.unpaidExplicit===true))))throw Error("Montant à payer invalide");
   if(c.paymentDraftCleared!==undefined&&(c.paymentDraftCleared!==true||c.paymentDraftCents!==undefined))throw Error("Brouillon de paiement incohérent");
   if(c.status==="payment_pending"&&(!c.payment||c.payment.method!=="sumup"||!validAmount(c.payment.amountCents)||c.payment.amountCents<=0||typeof c.payment.attemptId!=="string"||!c.payment.attemptId))throw Error("Tentative en attente invalide");
  }
  for(const p of s.ledger){
   if(!p||!ids.has(p.courseId)||ledgerIds.has(p.courseId)||!["cash","sumup"].includes(p.method)||!validAmount(p.amountCents)||p.amountCents<=0||typeof p.attemptId!=="string"||!p.attemptId||attempts.has(p.attemptId)||typeof p.reference!=="string"||!p.reference||references.has(p.method+":"+p.reference)||typeof p.paidAt!=="string"||!Number.isFinite(Date.parse(p.paidAt)))throw Error("Encaissement invalide ou doublon");
   const c=s.courses.find(c=>c.id===p.courseId);
   if(c.status!=="archived"||!c.payment||!["method","amountCents","attemptId","reference","paidAt"].every(k=>c.payment[k]===p[k]))throw Error("Course et encaissement incohérents");
   ledgerIds.add(p.courseId);attempts.add(p.attemptId);references.add(p.method+":"+p.reference);
  }
  for(const c of s.courses){
   if(c.chargedByOtherAt!==undefined){
    if(c.status!=="archived"||c.driverIsMe!==false||!c.driverId||!c.driverName||c.payment||ledgerIds.has(c.id)||c.cancelledAt||typeof c.chargedByOtherAt!=="string"||!Number.isFinite(Date.parse(c.chargedByOtherAt)))throw Error("Archive chauffeur incohérente");
   }else if(c.status==="archived"&&!ledgerIds.has(c.id))throw Error("Archive sans encaissement");
   if(c.refundPending!==undefined){
    const p=s.ledger.find(x=>x.courseId===c.id);
    if(c.status!=="archived"||p?.method!=="sumup"||c.refund||!validAmount(c.refundPending?.amountCents)||c.refundPending.amountCents<1||c.refundPending.amountCents>p.amountCents)throw Error("Remboursement en attente invalide");
   }
   if(c.refund!==undefined){
    const p=s.ledger.find(x=>x.courseId===c.id),r=c.refund;
    if(!r||c.status!=="archived"||!p||!["cash","sumup"].includes(p.method)||!validAmount(r.amountCents)||r.amountCents<=0||r.amountCents>(p.method==="cash"?cashActual(c).amountCents:p.amountCents)||!validDay(r.day)||r.day<paymentDay(p.paidAt)||typeof r.recordedAt!=="string"||!Number.isFinite(Date.parse(r.recordedAt))||r.day>paymentDay(r.recordedAt))throw Error("Remboursement incohérent");
   }
  }
  for(const key of ["entries","fixed"])if(s[key]!==undefined&&(!s[key]||typeof s[key]!=="object"||Array.isArray(s[key])))throw Error("Comptabilité invalide");
  for(const [day,e] of Object.entries(s.entries||{}))if(!validDay(day)||!e||!fields.every(k=>validAmount(e[k])))throw Error("Journal invalide");
  for(const [month,cents] of Object.entries(s.fixed||{}))if(!validMonth(month)||!validAmount(cents))throw Error("Frais fixes invalides");
  if(s.appReceipts!==undefined){
   if(!Array.isArray(s.appReceipts)||s.appReceipts.some(row=>!row||!validId(row.id)||!validDay(row.day)||!appPlatforms.includes(row.platform)||!validAmount(row.amountCents)||!row.amountCents||![row.from,row.to].every(x=>typeof x==="string"&&x.length<=250))||new Set(s.appReceipts.map(r=>r.id)).size!==s.appReceipts.length)throw Error("Recettes appli invalides");
   const totals=new Map();for(const r of s.appReceipts)totals.set(r.day,(totals.get(r.day)||0)+r.amountCents);
   for(const [day,total] of totals)if(!validAmount(total)||total>(s.entries?.[day]?.appli||0))throw Error("Recettes appli incohérentes");
  }
  if(s.fixedDetails!==undefined){
   if(!s.fixedDetails||typeof s.fixedDetails!=="object"||Array.isArray(s.fixedDetails))throw Error("Détail de frais fixes invalide");
   for(const [month,rows] of Object.entries(s.fixedDetails)){
    if(!validMonth(month)||!Array.isArray(rows)||rows.some(row=>!validId(row?.id)||typeof row.label!=="string"||!row.label.trim()||row.label.length>160||!validAmount(row.amountCents)||row.amountCents===0)||new Set(rows.map(row=>row.id)).size!==rows.length||rows.reduce((sum,row)=>sum+row.amountCents,0)!==(s.fixed?.[month]||0))throw Error("Détail de frais fixes incohérent");
   }
  }
  const trash=s.trash??[];
  if(!Array.isArray(trash))throw Error("Corbeille invalide");
  const trashIds=new Set();
  for(const item of trash){
   if(!item?.course||!Array.isArray(item.ledger)||!Number.isFinite(Date.parse(item.deletedAt))||ids.has(item.course.id)||trashIds.has(item.course.id)||item.course.refundPending)throw Error("Élément de corbeille invalide");
   if(item.course.status==="payment_pending"){
    const e=item.externalPaymentEvidence,p=item.course.payment,ce=item.course.externalPaymentDeletionEvidence;
    if(item.deletionReason!=="external_payment_attested"||!e||e.kind!=="external_sumup_user_attested"||typeof e.reference!=="string"||!/^T[A-Za-z0-9]{6,32}$/.test(e.reference)||e.amountCents!==p?.amountCents||e.notApiVerified!==true||e.noRefundRequested!==true||e.attestedAt!==item.deletedAt||!ce||Object.keys(e).some(k=>ce[k]!==e[k])||item.ledger.length)throw Error("Suppression exceptionnelle non justifiée");
    validateState({...s,trash:[],courses:[item.course],ledger:[]});
   }
   trashIds.add(item.course.id);
  }
  const ordinaryTrash=trash.filter(x=>x.course.status!=="payment_pending");
  if(ordinaryTrash.length)validateState({...s,trash:[],courses:[...s.courses,...ordinaryTrash.map(x=>x.course)],ledger:[...s.ledger,...ordinaryTrash.flatMap(x=>x.ledger)]});
  const result={...s,entries:s.entries||{},fixed:s.fixed||{}};
  const retained=trash.filter(x=>Date.now()-Date.parse(x.deletedAt)<30*86400000);
  if(retained.length)result.trash=retained;else delete result.trash;
  return result;
 }
 function backup(s){
  validateState(s);if(s.courses.some(c=>c.status==="payment_pending"||c.refundPending))throw Error("Attendre la résolution du paiement avant sauvegarde.");
  return JSON.stringify({format:"mon-taxi-android-autonome",version:1,createdAt:new Date().toISOString(),state:s});
 }
 function readBackup(raw){
  const b=JSON.parse(raw);
  if(b?.format!=="mon-taxi-android-autonome"||b.version!==1)throw Error("Ce fichier ne provient pas de la nouvelle application.");
  const s=validateState(b.state);
  if(s.courses.some(c=>c.status==="payment_pending"||c.refundPending))throw Error("Sauvegarde contenant un paiement incertain : restauration interdite.");
  return s;
 }
 return {customerReceiptCode,cashActual,correctCash,saveRecurring,importRecurring,reviseRecurring,suspendRecurring,removeRecurring,recurringTotal,saveExpense,removeExpense,periodTotals,savePersonalPlace,importPersonalPlaces,removePersonalPlace,nearbyPersonalPlaces,saveSavedPlace,migrateSavedPlaces,locationKey,locationPoint,parseWazePoint,isSavedWazeLink,savedWazeLinkPoint,savedRoutingRef,savedRoutingLabel,savedWazeLabelResolver,repairSavedWazeCourseLabels,savedPlaceRef,parseSavedPlaceRef,archivedMatches,monthlyHotelCommissions,validPlaceId,withPlaceRefs,defaultAirportCommission,quaiHembeekCommission,quaiHembeekContact,commissionSmsText,commissionMessage,commissionMessageKey,isDoubleTreeHotel,doubleTreeShift,doubleTreeOrder,doubleTreePot,canEditDoubleTreePot,canChooseDoubleTreePapa,changeDoubleTreePot,saveFreeCommission,removeFreeCommission,directoryMatches,hotelContactHotelIds,linkHotelContact,empty,setReceiptProfile,addCourse,apply,savePaymentDraft,canPrepareRideAmount,saveRideAmount,isBruFareDestination,rideFareProposal,recordCash,recordRefund,prepareRefund,confirmRefund,fields,setDay,addAppReceipt,appReceiptTotals,setFixed,fixedRows,saveFixedRow,removeFixedRow,dayTotals,monthTotals,monthToDate,validateState,backup,readBackup,paymentDay,saveDirectory,removeDirectory,moveDirectory,directoryHotelView,officialDirectoryHotelName,hotelIdentityKeys,consolidateRegisteredHotels};
}
if(typeof module==='object'&&module.exports)module.exports=makeCore();
else if(typeof window!=='undefined')window.TaxiCleanCore=makeCore();

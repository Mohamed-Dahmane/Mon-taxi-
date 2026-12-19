// Une seule entrée pour les transitions et un stockage propre à la refonte Android.
(function(){
"use strict";
const $=id=>document.getElementById(id);
const screens=[...document.querySelectorAll('.screen')];
const storeKey="mon-taxi-android-refonte:v1";
const closureKey=storeKey+":receipt-closure";
function pendingReceiptClosures(){
 try{return new Set(JSON.parse(localStorage.getItem(closureKey)||"[]"));}catch(_){return new Set();}
}
function markReceiptClosure(id,hold){
 const pending=pendingReceiptClosures();
 if(hold)pending.add(id);else pending.delete(id);
 localStorage.setItem(closureKey,JSON.stringify([...pending]));
}
function syncCourseBubble(state){
 const pending=pendingReceiptClosures();
 const active=state.courses.filter(c=>!c.unpaidExplicit&&!c.cancelledAt&&(c.status!=="archived"||pending.has(c.id)&&c.payment));
 const legs=Object.fromEntries(active.filter(c=>["planned","in_progress"].includes(c.status)).map(c=>[c.id,wazeArrivalLeg(c)]));
 if(typeof window!=="undefined")try{window.TaxiContacts?.syncWazeCourses?.(JSON.stringify(active.map(c=>c.id)),JSON.stringify(legs));}catch(_){}
}
const statuses=new Set(['planned','loaded','in_progress','awaiting_payment','payment_pending','archived']);
const storage={
 load(){
  const raw=localStorage.getItem(storeKey);
  if(raw===null)return null;
  const data=JSON.parse(raw);
  if(!data||data.version!==1||!data.state||!['hotels','contacts','drivers','courses','ledger'].every(k=>Array.isArray(data.state[k])))throw Error("Données locales illisibles : aucune réinitialisation automatique.");
  const ids=new Set();
  for(const c of data.state.courses){if(!c||typeof c.id!=='string'||!c.id||ids.has(c.id)||!statuses.has(c.status))throw Error("Course locale invalide : données conservées.");ids.add(c.id);}
  return data.state;
 },
 save(state){
  localStorage.setItem(storeKey,JSON.stringify({version:1,state}));
  syncCourseBubble(state);
 }
};
let controller,selected=null,cashDraft=null,sumupDraft=null,restoreDraft=null,tipDraft=null;
let receiptCourse=null,receiptReturn='success',successCourse=null,receiptRectified=false;const receiptVerified=new Map();
let hotelEdit=null,personDraft=null,contactRequest=null,deleteDraft=null;
function message(value="",error=false){$('status').textContent=value;$('status').dataset.error=String(error);}
function safe(action){try{message();action();}catch(e){message(e.message||"Action impossible",true);}}
try{controller=window.createTaxiCourseController(storage,{transportTaxiReceipt:true});}catch(e){message(e.message,true);document.querySelectorAll('button,input,select').forEach(e=>e.disabled=true);return;}
const current=()=>controller.snapshot().courses.find(c=>c.id===selected);
const nextStop=c=>(c.stops||[])[c.stopIndex||0];
const target=c=>nextStop(c)||c.to;
const targetPlaceRef=c=>c.status==="planned"?c.placeRefs?.from:nextStop(c)?c.placeRefs?.stops?.[c.stopIndex||0]:c.placeRefs?.to;
// Le point BRU vient du lien Waze personnel vérifié (hu151tctd1).
// Un hôtel, une rue ou Charleroi ne sont jamais assimilés à l'aéroport.
function isBrusselsAirport(label){
 const normalized=String(label||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/[–—-]/g," ").replace(/\s+/g," ");
 if(["https://waze.com/ul/hu151tctd1","https://waze.com/ul/hu151tctde"].includes(normalized)||normalized==="bru"||normalized==="zaventem"||normalized==="airport bru"||normalized==="brussels airport"||normalized==="bruxelles national")return true;
 return /^(?:brussels airport|aeroport (?:de )?(?:bruxelles(?: national)?|zaventem)|(?:brussels|bruxelles|zaventem) (?:airport|aeroport|luchthaven)|luchthaven (?:brussel|zaventem))(?:\s*(?:\(bru\)|,? bru|,? zaventem|,? belgique|,? belgium|,? belgie))*$/.test(normalized);
}

// Point demandé explicitement; éviter de confondre avec la rue ou une autre place.
function isLuxembourgSquare(label){
 const value=String(label||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
 return value==="https://waze.com/ul/hu1515wbn1"||/^(?:place du luxembourg|luxemburgplein|luxembourg square)(?:,? (?:1050,? )?(?:bruxelles|brussels|ixelles|elsene))?(?:,? (?:belgique|belgium|belgie))?$/.test(value);
}
const route=c=>[c.from,...(c.stops||[]),c.to].filter(x=>typeof x==="string"&&x.trim()).join(" → ")||"Course libre";
const soundPreference=$("taxi-confirmation-sounds");
// Les rappels restent programmés même en mode muet. La préférence native
// est consultée à la livraison, y compris pour les alarmes déjà programmées.
$("reminder-permissions").onclick=()=>safe(()=>{if(typeof window.TaxiReminder?.enable==="function")window.TaxiReminder.enable();else message("Les autorisations sont disponibles sur Android.");});
if(soundPreference){
 const renderSound=()=>{
  const enabled=localStorage.getItem("taxiQuietSounds")!=="off";
  soundPreference.setAttribute("aria-pressed",String(enabled));
  soundPreference.setAttribute("aria-label",enabled?"Sons activés":"Sons désactivés");
  soundPreference.title=enabled?"Désactiver les sons":"Activer les sons";
  try{window.TaxiReminder?.setSoundEnabled?.(enabled);}catch(e){console.warn("Préférence sonore Android indisponible",e);}
 };
 renderSound();
 soundPreference.addEventListener("click",()=>{
  localStorage.setItem("taxiQuietSounds",localStorage.getItem("taxiQuietSounds")==="off"?"on":"off");
  renderSound();
 });
}
const soundChoicesKey="taxi:action-sounds:v1";
const soundActions=[
 ["loaded","Client à bord",[440,587]],
 ["started","Départ de la course",[392,523,659]],
 ["arrived","Arrivée",[659,523]],
 ["checkout","Ouverture du paiement par carte",[523]],
 ["paid","Paiement confirmé",[523,659,784]]
];
const rideToneOptions=[
 ["chime","Signal bref"],["soft","Carillon doux"],["taxi-bell","Cloche taxi"],
 ["warm-pluck","Bois feutré"],["clear-pulse","Impulsion nette"],["arrival-chord","Accord léger"]
];
// Frequencies are action-specific; each style gives the same cue a distinct texture.
const rideToneProfiles={
 "chime":{length:.085,gap:.018,voices:[["triangle",1,.09,.012]]},
 "soft":{length:.16,gap:.018,voices:[["sine",.75,.12,.012]]},
 "taxi-bell":{length:.19,gap:-.035,voices:[["sine",1,.085,.008],["sine",2.01,.018,.005,.075],["sine",2.72,.009,.006,.05]]},
 "warm-pluck":{length:.14,gap:-.01,voices:[["sine",.75,.13,.01],["sine",1.5,.035,.01,.085]]},
 "clear-pulse":{length:.09,gap:.033,voices:[["triangle",1,.078,.008],["sine",.5,.037,.008,.075]]},
 "arrival-chord":{length:.25,gap:-.155,voices:[["sine",1,.073,.02],["sine",1.5,.024,.024,.20]]}
};
let actionSounds;
try{actionSounds=JSON.parse(localStorage.getItem(soundChoicesKey))||{};}catch(_){actionSounds={};}
let soundContext,previewTones=[];
function stopSoundPreview(){
 const tones=previewTones;previewTones=[];
 if(!soundContext)return;
 for(const {tone,gain} of tones){
  try{
   const now=soundContext.currentTime;
   gain.gain.cancelScheduledValues(now);
   gain.gain.setTargetAtTime(.001,now,.008);
   tone.stop(now+.035);
  }catch(_){}
 }
}
function openSoundContext(){
 const AudioContext=window.AudioContext||window.webkitAudioContext;
 if(!AudioContext)return;
 if(!soundContext)soundContext=new AudioContext();
 if(soundContext.state==="suspended")soundContext.resume().catch(()=>{});
 return soundContext;
}
// Déverrouille le son avant les retours asynchrones de navigation ou de paiement.
document.addEventListener("click",()=>{
 if(localStorage.getItem("taxiQuietSounds")==="off")return;
 try{openSoundContext();}catch(_){}
},{capture:true});
function originalSound(action){
 const bridge=window.TaxiPaymentSound;
 if(action==="paid"&&typeof bridge?.play==="function")return ()=>bridge.play();
 if(action!=="paid"&&typeof bridge?.rideCue==="function")return ()=>bridge.rideCue(action);
}
function selectedSound(action){
 const choice=actionSounds[action],original=originalSound(action);
 if(Object.prototype.hasOwnProperty.call(rideToneProfiles,choice)||choice==="silent"||choice==="original"&&original)return choice;
 return action==="paid"&&original?"original":"chime";
}
function playRideSound(action,preview=false){
 if(!preview&&localStorage.getItem("taxiQuietSounds")==="off")return;
 if(preview)stopSoundPreview();
 const choice=selectedSound(action);
 if(choice==="silent")return;
 try{
  if(choice==="original"){originalSound(action)();return;}
  const context=openSoundContext();
  if(!context)return;
  const frequencies=soundActions.find(([name])=>name===action)[2];
  const {length,gap,voices}=rideToneProfiles[choice];
  frequencies.forEach((frequency,index)=>{
   const start=context.currentTime+.015+index*(length+gap);
   for(const [shape,ratio,peak,attack,tail=length] of voices){
    const end=start+tail,tone=context.createOscillator(),gain=context.createGain();
    tone.type=shape;
    tone.frequency.value=frequency*ratio;
    gain.gain.setValueAtTime(.001,start);
    gain.gain.exponentialRampToValueAtTime(peak,start+attack);
    gain.gain.exponentialRampToValueAtTime(.001,end);
    tone.connect(gain);gain.connect(context.destination);
    const scheduled={tone,gain};
    if(preview)previewTones.push(scheduled);
    tone.onended=()=>{
     tone.disconnect();gain.disconnect();
     if(preview)previewTones=previewTones.filter(item=>item!==scheduled);
    };
    tone.start(start);tone.stop(end);
   }
  });
 }catch(_){/* L’audio ne doit pas interrompre une action enregistrée. */}
}
function playConfirmedPayment(){playRideSound("paid");}
for(const [action,label] of soundActions){
 const row=document.createElement("div"),field=document.createElement("div");
 const caption=document.createElement("label"),select=document.createElement("select"),preview=document.createElement("button");
 row.className="sound-choice";field.className="field";
 select.id="sound-"+action;caption.htmlFor=select.id;caption.textContent=label;
 const options=[...rideToneOptions];
 if(originalSound(action))options.push(["original","Son d’origine"]);
 options.push(["silent","Silencieux"]);
 for(const [value,name] of options)select.add(new Option(name,value));
 select.value=selectedSound(action);
 preview.type="button";preview.textContent="Écouter";preview.setAttribute("aria-label","Écouter · "+label);
 preview.disabled=select.value==="silent";
 select.addEventListener("change",()=>safe(()=>{
  stopSoundPreview();
  const updated={...actionSounds,[action]:select.value};
  localStorage.setItem(soundChoicesKey,JSON.stringify(updated));actionSounds=updated;
  preview.disabled=select.value==="silent";
 }));
 preview.addEventListener("click",()=>playRideSound(action,true));
 field.append(caption,select);row.append(field,preview);$("sound-settings").append(row);
}
function showPaymentSuccess(c){
  successCourse=c.id;$('success-receipt').hidden=false;
  $('success-amount').textContent=euros(c.payment.amountCents);
  $('success-route').textContent=route(c);
  $('success-method').textContent="Paiement réussi";
  const now=new Date(),local=localDate(now)+"T"+localTime(now);
  const planned=controller.snapshot().courses.filter(x=>x.status==="planned"&&typeof x.scheduledAt==="string"&&x.scheduledAt>=local).sort((a,b)=>a.scheduledAt.localeCompare(b.scheduledAt));
  const next=planned[0],button=$('success-next');
  $('success-next-time').textContent=next?(next.date===localDate(now)?"Aujourd’hui":next.date||"")+" · "+(next.time||""):"Aucune course planifiée";
  button.hidden=!next;
  if(next)button.dataset.course=next.id;else delete button.dataset.course;
  show("success");
}
let signatureStrokes=[],activeStroke=null,signaturePng="",signatureEditing=false;
function drawSignature(canvas,strokes,png=""){
 const ctx=canvas.getContext("2d");ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle="#000000";ctx.lineWidth=2;ctx.lineCap="round";ctx.lineJoin="round";
 if(png){const img=new Image();canvas.dataset.signatureImage=png;img.onload=()=>{if(canvas.dataset.signatureImage!==png)return;const scale=Math.min(canvas.width/img.width,canvas.height/img.height);ctx.drawImage(img,(canvas.width-img.width*scale)/2,(canvas.height-img.height*scale)/2,img.width*scale,img.height*scale);};img.src="data:image/png;base64,"+png;return;}delete canvas.dataset.signatureImage;
 for(const stroke of strokes){if(stroke.length<2)continue;ctx.beginPath();stroke.forEach(([x,y],i)=>{const px=x*canvas.width/1000,py=y*canvas.height/1000;if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);});ctx.stroke();}
}
const pad=$("signature-pad");
function point(e){const r=pad.getBoundingClientRect();return [Math.max(0,Math.min(1000,Math.round((e.clientX-r.left)*1000/r.width))),Math.max(0,Math.min(1000,Math.round((e.clientY-r.top)*1000/r.height)))];}
pad.addEventListener("pointerdown",e=>{if(!signatureEditing||activeStroke||signatureStrokes.length>=40||signatureStrokes.flat().length>=2498)return;e.preventDefault();if(signaturePng){signaturePng="";signatureStrokes=[];drawSignature(pad,[]);}pad.setPointerCapture(e.pointerId);activeStroke=[point(e)];signatureStrokes.push(activeStroke);});
pad.addEventListener("pointermove",e=>{if(!signatureEditing||!activeStroke||!pad.hasPointerCapture(e.pointerId)||signatureStrokes.flat().length>=2499)return;activeStroke.push(point(e));drawSignature(pad,signatureStrokes);});
function endStroke(){if(activeStroke&&activeStroke.length<2)signatureStrokes.pop();activeStroke=null;drawSignature(pad,signatureStrokes);}
pad.addEventListener("pointerup",endStroke);pad.addEventListener("pointercancel",endStroke);pad.addEventListener("lostpointercapture",endStroke);
function displayReceiptProfile(p){
 $("receipt-driver").value=p?.driverNumber||"";$("signature-enabled").checked=!!p?.enabled;
 signatureStrokes=p?.strokes||[];signaturePng=p?.signaturePng||"";activeStroke=null;drawSignature(pad,signatureStrokes,signaturePng);
}
function setSignatureEditing(editing){
 signatureEditing=editing;activeStroke=null;pad.classList.toggle("signature-locked",!editing);
 pad.setAttribute("aria-label",editing?"Zone de signature modifiable":"Aperçu de la signature protégée");
 $("receipt-driver").disabled=!editing;$("signature-enabled").disabled=!editing;
 $("signature-edit").hidden=editing;$("signature-edit-actions").hidden=!editing;
 $("signature-status").textContent=editing?"Modification en cours — non enregistrée":(signaturePng||signatureStrokes.length?"Signature protégée · "+($("signature-enabled").checked?"active":"désactivée"):"Aucune signature enregistrée · profil protégé");
}
function loadReceiptProfile(){displayReceiptProfile(controller.snapshot().receiptProfile);setSignatureEditing(false);}
$("signature-edit").onclick=()=>safe(()=>{displayReceiptProfile(controller.snapshot().receiptProfile);setSignatureEditing(true);});
$("signature-cancel").onclick=()=>{loadReceiptProfile();message("Modifications annulées. Signature enregistrée conservée.");};
const usesTransportTaxiReceipt=c=>["transport-taxi-v1","transport-taxi-v2","transport-taxi-v3"].includes(c?.paymentReceiptLayout);
const transportTaxiReceiptFields=c=>usesTransportTaxiReceipt(c)?{layout:c.paymentReceiptLayout,from:c.from||"",to:c.to||"",...(c.paymentReceiptLayout==="transport-taxi-v3"?{customerReceiptCode:window.TaxiCleanCore.customerReceiptCode(c)}:{})}:{};
const transportDateFormat=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Brussels",weekday:"long",day:"numeric",month:"long",year:"numeric"});
function transportDate(at){
 const parts=Object.fromEntries(transportDateFormat.formatToParts(new Date(at)).map(({type,value})=>[type,value]));
 return {weekday:parts.weekday.toUpperCase(),date:[parts.day,parts.month,parts.year].join(" ")};
}
function cashReceipt(id){
 const c=controller.snapshot().courses.find(x=>x.id===id),p=c?.payment;if(c?.status!=="archived"||p?.method!=="cash")throw Error("Aucun paiement espèces confirmé.");
 const revision=receiptRectified&&c.cashCorrections?.length||0,actual=revision?window.TaxiCleanCore.cashActual(c):{amountCents:p.amountCents,tipCents:c.tipCents||0};
 const ident=c.receiptIdentity;return {remark:$("receipt-remark").value.trim(),reference:p.reference+(revision?":rectif:"+revision:""),paidAt:p.paidAt,amountCents:actual.amountCents,route:[c.from,c.to].filter(Boolean).join(" → "),vehicle:c.vehicle==="van"?"Van":"",driverNumber:usesTransportTaxiReceipt(c)?"":ident?.driverNumber||"",strokes:!usesTransportTaxiReceipt(c)&&ident?.enabled?ident.strokes:[],signaturePng:!usesTransportTaxiReceipt(c)&&ident?.enabled?ident.signaturePng||"":"",refundCents:c.cashCorrections?.length&&!revision?0:c.refund?.amountCents||0,tipIncluded:actual.tipCents>0,...(revision?{originalReference:p.reference,originalAmountCents:p.amountCents,correctionRevision:revision,correctedAt:c.cashCorrections.at(-1).recordedAt}: {}),...transportTaxiReceiptFields(c)};
}
function cardReceipt(id){
 const c=controller.snapshot().courses.find(x=>x.id===id),p=c?.payment;
 if(c?.status!=="archived"||p?.method!=="sumup"||!p.reference||!Number.isSafeInteger(p.amountCents)||p.amountCents<=0)throw Error("Aucun paiement carte confirmé.");
 const v=receiptVerified.get(p.reference),verified=v?.reference===p.reference&&v.amountCents===p.amountCents&&v.currency==="EUR"&&Number.isFinite(Date.parse(v.timestamp));
 return {remark:"",reference:p.reference,paidAt:verified?v.timestamp:p.paidAt,amountCents:p.amountCents,from:c.from||"",to:c.to||"",vehicle:c.vehicle==="van"?"Van":"",verified:!!verified,business:verified?v.business||"":"",vat:verified?v.vat||"":"",number:verified?v.number||"":"",refundCents:c.refund?.amountCents||0,tipIncluded:(c.tipCents||0)>0,...transportTaxiReceiptFields(c)};
}
function receiptDateParts(at){
 const value=new Date(at);
 if(!Number.isFinite(value.getTime()))return {weekday:"",date:"",time:""};
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Brussels",weekday:"long",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(value).map(({type,value})=>[type,value]));
 return {weekday:parts.weekday,date:[parts.day,parts.month,parts.year].join("/"),time:parts.hour+":"+parts.minute};
}
function receiptDateLine(at){const d=receiptDateParts(at);return d.weekday+" · "+d.date+" · "+d.time;}
function renderReceiptDate(at,transportTaxi=false){
 if(transportTaxi){
  const stamp=$("receipt-date"),parts=transportDate(at),day=document.createElement("span"),date=document.createElement("strong");
  day.textContent=parts.weekday;date.textContent=parts.date;stamp.dateTime=at;stamp.setAttribute("aria-label",parts.weekday+", "+parts.date);stamp.replaceChildren(day,date);return;
 }
 const d=receiptDateParts(at),stamp=$("receipt-date"),day=document.createElement("span"),date=document.createElement("strong"),time=document.createElement("span");
 day.textContent=d.weekday;date.textContent=d.date;time.textContent=d.time;
 stamp.dateTime=at;stamp.setAttribute("aria-label",receiptDateLine(at));stamp.replaceChildren(day,date,time);
}
function receiptData(id){
 const c=controller.snapshot().courses.find(x=>x.id===id),p=c?.payment;
 if(c?.status!=="archived"||!p?.reference||!Number.isSafeInteger(p.amountCents))throw Error("Aucun paiement confirmé.");
 if(usesTransportTaxiReceipt(c)){
  const cash=p.method==="cash",r=cash?cashReceipt(id):cardReceipt(id);
  const modern=r.layout!=="transport-taxi-v1",d=transportDate(r.paidAt);
  const number=r.customerReceiptCode?r.customerReceiptCode+(r.correctionRevision?"-R"+r.correctionRevision:""):r.reference;
  return ["TRANSPORT TAXI",modern?"":"BRUSSELS · BELGIUM",(r.correctionRevision?"CORRECTED PAYMENT RECEIPT":"PAYMENT RECEIPT")+" · "+number,
   ...(modern?[transportDateFormat.format(new Date(r.paidAt))]:Object.values(d)),modern?"PICK-UP":"PICK-UP ADDRESS",r.from||"—",modern?"DESTINATION":"DESTINATION ADDRESS",r.to||"—",
   "TOTAL PAID · "+euros(r.amountCents),"PAYMENT METHOD · "+(modern?(cash?"Cash":"Card"):(cash?"CASH":"CARD")+" · PAID"),
   r.originalReference?"Original receipt: "+(r.customerReceiptCode||r.originalReference):"",
   r.correctionRevision?"Original total: "+euros(r.originalAmountCents):"",
   r.refundCents?"Refund recorded: "+euros(r.refundCents):"",r.tipIncluded?"Tip included":"",
   r.remark?"Note: "+r.remark:"",r.customerReceiptCode?"":"Supplementary payment receipt. Not a taxi-meter ticket or VAT invoice.",modern?"":"Thank you for travelling with us."].filter(Boolean).join("\n");
 }
 if(p.method==="cash"){const r=cashReceipt(id);return "TAXIMO TRANSPORT\n"+(r.correctionRevision?"Rectificatif espèces / Corrected cash receipt\nMontant initial : "+euros(r.originalAmountCents)+"\n":"Reçu espèces / Cash receipt\n")+euros(r.amountCents)+" — Payé / Paid\n"+receiptDateLine(r.paidAt)+"\nTransport taxi / Taxi service"+(r.route?"\n"+r.route:"")+(r.vehicle?"\n"+r.vehicle:"")+"\nRéférence / Reference : "+r.reference+(r.driverNumber?"\nN° chauffeur / Driver ID : "+r.driverNumber:"")+(r.tipIncluded?"\nTip included":"")+(r.refundCents?"\nRemboursement / Refund : "+euros(r.refundCents):"");}
 if(p.method!=="sumup")throw Error("Paiement inconnu.");
 const v=receiptVerified.get(p.reference);
 const details=v&&v.amountCents===p.amountCents?"\nDonnées vérifiées via l’API SumUp"+(v.business?"\nCommerçant : "+v.business:"")+(v.vat?"\nTVA : "+v.vat:"")+(v.number?"\nN° de reçu : "+v.number:""):"\nJustificatif local, données officielles non consultées.";
 return "Mon Taxi Pro — Justificatif de paiement\nMontant initial payé : "+euros(p.amountCents)+"\nDate : "+receiptDateLine(v?.timestamp||p.paidAt)+"\nRéférence SumUp : "+p.reference+details+(c.tipCents>0?"\nTip included":"")+(c.refund?"\nRemboursement enregistré : "+euros(c.refund.amountCents):"")+"\nDocument Mon Taxi Pro, distinct du reçu émis par SumUp.";
}
let previewSequence=0,previewReady=false,previewConfirmed=false;
function clearReceiptPreview(){
 previewSequence++;previewReady=false;previewConfirmed=false;$("receipt-share-options").hidden=true;$("receipt-share-pdf").hidden=true;$("receipt-print-pdf").hidden=true;
 $("receipt-pdf-preview").hidden=true;$("receipt-pdf-preview").removeAttribute("src");
 $("receipt-confirm-preview").disabled=true;$("receipt-confirm-preview").hidden=false;
 $("receipt-delivery-note").hidden=true;
}
function requestReceiptPreview(){
 clearReceiptPreview();
 const c=controller.snapshot().courses.find(x=>x.id===receiptCourse),cash=c?.payment?.method==="cash";
 const r=cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse);
 renderReceiptDate(r.paidAt,usesTransportTaxiReceipt(c));
 $("receipt-summary").hidden=false;
 $("receipt-status").textContent="Préparation du PDF…";
 if(typeof window.TaxiReceipt?.previewPdf!=="function"){$("receipt-status").textContent="Aperçu PDF disponible dans l’application Android.";return;}
 window.TaxiReceipt.previewPdf(String(previewSequence),JSON.stringify(r),!cash);
}
window.addEventListener("taxi-receipt-preview",e=>safe(()=>{
 const d=e.detail;
 if($("receipt").hidden||d?.token!==String(previewSequence))return;
 if(d.error){$("receipt-status").textContent=d.error;return;}
 if(typeof d.png!=="string"||!d.png.length||d.png.length>8000000||!/^[A-Za-z0-9+/=]+$/.test(d.png))throw Error("Aperçu PDF invalide.");
 const img=$("receipt-pdf-preview"),token=previewSequence;
 img.onload=()=>{if(token!==previewSequence||$("receipt").hidden)return;previewReady=true;img.hidden=false;$("receipt-summary").hidden=true;$("receipt-confirm-preview").disabled=false;if(previewConfirmed){$("receipt-confirm-preview").hidden=true;$("receipt-status").textContent="Reçu conservé et QR disponible.";}else{$("receipt-status").textContent="Reçu prêt.";const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";if(!cash&&typeof window.TaxiReceipt?.confirmPng==="function")$("receipt-confirm-preview").click();}};
 img.onerror=()=>{if(token!==previewSequence)return;previewReady=false;$("receipt-confirm-preview").disabled=true;$("receipt-status").textContent="Impossible d’afficher le PDF. Réessaie.";};
 img.src="data:image/png;base64,"+d.png;
}));
window.addEventListener("taxi-receipt-confirmation",e=>safe(()=>{
 const d=e.detail;if($("receipt").hidden||d?.token!==String(previewSequence))return;
 if(!d.saved){$("receipt-confirm-preview").disabled=false;$("receipt-status").textContent="Conservation impossible. Réessaie.";return;}
 $("receipt-share-options").hidden=false;
 previewConfirmed=true;selectReceiptChannel("email");$("receipt-confirm-preview").hidden=true;$("receipt-delivery-note").hidden=false;
 $("receipt-share-pdf").hidden=typeof window.TaxiReceipt?.sharePdf!=="function";
 const c=controller.snapshot().courses.find(x=>x.id===receiptCourse);
 $("receipt-print-pdf").hidden=!(usesTransportTaxiReceipt(c)&&typeof window.TaxiReceipt?.sharePdf==="function"&&typeof window.TaxiReceipt?.sharePng==="function");
 $("receipt-share-pdf").textContent=typeof window.TaxiReceipt?.sharePng==="function"?"Partager le reçu PNG":"Partager le reçu PDF";
 $("receipt-status").textContent="Reçu conservé localement.";
 $("receipt-remark").disabled=true;
}));
document.addEventListener("input",event=>{
 if(event.target.id==="receipt-remark") clearReceiptPreview();
});
document.addEventListener("change",event=>{
 if(event.target.id==="receipt-remark") requestReceiptPreview();
});
function openReceipt(id,back,rectified=false){
 receiptRectified=rectified;tipDraft=null;
 $("receipt-title").textContent=back==="success"?"Paiement réussi":"Justificatif de paiement";
 $("receipt-phone").value="";$("receipt-email").value="";$("receipt-email").inputMode="none";$("receipt-remark").disabled=false;$("receipt-remark").value="";
 const body=receiptData(id);receiptCourse=id;receiptReturn=back;$("receipt-close-course").hidden=back!=="success";$("receipt-summary").textContent=body;
 const c=controller.snapshot().courses.find(x=>x.id===id),cash=c.payment.method==="cash",transport=usesTransportTaxiReceipt(c);
 $("receipt-remark").hidden=!cash;document.querySelector('label[for="receipt-remark"]').hidden=!cash;
 $("receipt-verify").hidden=cash;$("receipt-configure").hidden=cash||typeof window.TaxiReceipt?.configure!=="function";$("receipt-share-options").hidden=true;$("receipt-share-other").hidden=true;
 $("receipt-signature").hidden=true;
 $("receipt-privacy").hidden=false;
 $("receipt-privacy").textContent=transport?"Ce justificatif de paiement ne remplace ni le ticket réglementaire de course ni une facture.":"Le reçu reste accessible depuis la course archivée, sans enregistrement dans Mes fichiers. Le PDF partagé est un justificatif Mon Taxi Pro. Pour un reçu émis par SumUp, conserver l’option native SumUp lors du paiement.";
 const r=cash?cashReceipt(id):null;
 $("receipt-identity-note").hidden=transport||!cash||!!(r.driverNumber&&(r.signaturePng||r.strokes?.length));
 show("receipt");requestReceiptPreview();
}
window.addEventListener("taxi-receipt-profile",e=>safe(()=>{
 if($("accounts").hidden||!signatureEditing)return;
 if(e.detail?.error)throw Error(e.detail.error);const doc=JSON.parse(e.detail.content);if(doc.format!=="taximo-receipt-profile-v1")throw Error("Fichier de profil invalide.");
 const staged=window.TaxiCleanCore.setReceiptProfile(controller.snapshot(),doc.profile).receiptProfile;
 displayReceiptProfile(staged);message("Profil importé dans le brouillon. Confirme pour remplacer le profil enregistré.");
}));
window.addEventListener("taxi-receipt-result",e=>safe(()=>{
 const d=e.detail,c=controller.snapshot().courses.find(x=>x.id===receiptCourse),p=c?.payment;
 if(!p||p.method!=="sumup"||d?.reference!==p.reference)return;
 if(d.verified?.reference===p.reference&&d.verified.amountCents===p.amountCents&&d.verified.currency==="EUR"&&Number.isFinite(Date.parse(d.verified.timestamp)))receiptVerified.set(p.reference,d.verified);
 if(!$("receipt").hidden){$("receipt-summary").textContent=receiptData(receiptCourse);if(d.error)$("receipt-status").textContent=d.error;else requestReceiptPreview();}
}));
const euros=cents=>new Intl.NumberFormat("fr-BE",{style:"currency",currency:"EUR"}).format(cents/100);
// Dans une saisie compacte de quatre chiffres ou plus, les deux derniers sont les centimes.
function moneyField(e){return e.target instanceof HTMLInputElement&&e.target.hasAttribute("data-money");}
function normalizeMoneyField(el){
 const value=String(el.value).trim();
 if(!value)return;
 if(/^\d{1,9}(?:[,.]\d{0,2})?$/.test(value)){
  const [whole,fraction=""]=value.replace(".",",").split(",");
  el.value=String(Number(whole))+","+fraction.padEnd(2,"0");
 }
}
document.addEventListener("focusout",e=>{if(moneyField(e))normalizeMoneyField(e.target);});
document.addEventListener("paste",e=>{
 if(!moneyField(e)||!e.clipboardData)return;
 e.preventDefault();const v=e.clipboardData.getData("text").trim();
 if(!/^\d{1,9}(?:[,.]\d{1,2})?$/.test(v)){message("Montant collé invalide : utilise des euros et deux décimales au maximum.",true);return;}
 e.target.value=v.replace(".",",");normalizeMoneyField(e.target);e.target.dispatchEvent(new Event("input",{bubbles:true}));
});
let moneyTarget=null,moneyFresh=false,moneyInput=null;
const moneyPad=document.createElement("div");
moneyPad.className="money-pad";moneyPad.hidden=true;moneyPad.setAttribute("role","group");moneyPad.setAttribute("aria-label","Clavier des montants");
const moneyCurrency=document.createElement("div");moneyCurrency.className="money-pad-currency";moneyCurrency.textContent="EUR · €";moneyPad.append(moneyCurrency);
const keys=[["1","1"],["2","2"],["3","3"],["4","4"],["5","5"],["6","6"],["7","7"],["8","8"],["9","9"],["00","00"],["0","0"],["decimal",","],["back","⌫"],["clear","Effacer"],["done","Terminé"]];
for(const [key,label] of keys){
 const button=document.createElement("button");button.type="button";button.dataset.moneyKey=key;button.textContent=label;
 if(key==="back")button.setAttribute("aria-label","Effacer le dernier chiffre");
 if(key==="00")button.setAttribute("aria-label","Double zéro");
 if(key==="decimal")button.setAttribute("aria-label","Séparateur décimal");
 if(key==="clear"||key==="done"||key==="back")button.className="money-pad-action";
 moneyPad.append(button);
}
function closeMoneyPad(){
 const el=moneyTarget;moneyTarget=null;moneyInput=null;moneyPad.hidden=true;moneyPad.remove();
 if(el){normalizeMoneyField(el);if(document.activeElement===el)el.blur();}
}
function openMoneyPad(el){
 if(el.disabled||el.readOnly)return;
 if(moneyTarget===el)return;
 if(moneyTarget)closeMoneyPad();
 moneyTarget=el;
 moneyFresh=el.id==="ride-amount-value"||el.hasAttribute("data-replace-money");
 if(!moneyFresh&&/^\d+,00$/.test(el.value))el.value=el.value.slice(0,-3);
 const field=el.closest(".field")||el;
 field.after(moneyPad);moneyPad.hidden=false;
}
function moneyKeyValue(value,key){
 if(key==="clear")return "";
 let raw=String(value).trim().replace(".",",");
 if(key==="back")return raw.slice(0,-1);
 if(key==="decimal"){
  if(raw.includes(","))return raw;
  if(raw.length>9)throw Error("Montant : neuf chiffres avant la virgule au maximum.");
  return (raw||"0")+",";
 }
 if(!/^\d{1,2}$/.test(key))throw Error("Touche inconnue.");
 if(raw==="0"&&!raw.includes(","))raw="";
 const next=raw+key;
 if(!/^(?:\d{1,11}|\d{1,9},\d{0,2})$/.test(next))throw Error("Montant : neuf chiffres et deux décimales maximum.");
 return next;
}
moneyPad.addEventListener("pointerdown",e=>{if(e.target.closest("button"))e.preventDefault();});
moneyPad.addEventListener("click",e=>{
 const b=e.target.closest("button[data-money-key]");if(!b)return;
 e.stopPropagation();const el=moneyTarget;if(!el||!el.isConnected){closeMoneyPad();return;}
 const key=b.dataset.moneyKey;if(key==="done"){closeMoneyPad();return;}
 try{
  // Effacer is also available when a pasted amount was malformed.
  const replace=moneyFresh&&key!=="back";
  moneyFresh=false;
  const previous=moneyInput?.display===el.value?moneyInput.raw:el.value;
  const raw=moneyKeyValue(replace?"":previous,key);
  const display=/^\d{4,}$/.test(raw)?Number(raw.slice(0,-2))+","+raw.slice(-2):raw;
  moneyInput={raw,display};
  el.value=display;
  el.setSelectionRange(el.value.length,el.value.length);
  el.dispatchEvent(new Event("input",{bubbles:true}));
  el.dispatchEvent(new Event("change",{bubbles:true}));
 }catch(err){message(err.message,true);}
});
// Wait for the tap to finish before inserting the keypad and changing the layout.
let moneyPointerField=null;
document.addEventListener("pointerdown",e=>{moneyPointerField=moneyField(e)?e.target:null;},true);
for(const event of ["pointerup","pointercancel"])document.addEventListener(event,()=>{moneyPointerField=null;},true);
document.addEventListener("focusin",e=>{if(moneyField(e)&&moneyPointerField!==e.target)openMoneyPad(e.target);});
document.addEventListener("click",e=>{
 if(moneyField(e)){
  const el=e.target;
  openMoneyPad(el);
  requestAnimationFrame(()=>{if(moneyTarget===el&&el.isConnected)(el.closest(".field")||el).scrollIntoView({block:"start",inline:"nearest"});});
  return;
 }
 if(moneyTarget&&!moneyPad.contains(e.target)&&!(moneyTarget.id==="ride-amount-value"&&$("ride-amount").hasAttribute("data-arrival-review")))closeMoneyPad();
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&moneyTarget){e.preventDefault();closeMoneyPad();}});
// Dedicated client entry keyboard: independent of Samsung's current language.
let receiptInput=null,receiptUpper=false,receiptSymbols=false,receiptAzerty=false;
const receiptKeyboard=document.createElement("div");
receiptKeyboard.className="receipt-keyboard";receiptKeyboard.setAttribute("role","group");
function closeReceiptKeyboard(){
 const input=receiptInput;receiptInput=null;receiptKeyboard.remove();
 if(input&&document.activeElement===input)input.blur();
}
function selectReceiptChannel(channel){
 closeReceiptKeyboard();
 $("receipt-phone-panel").hidden=channel!=="phone";$("receipt-email-panel").hidden=channel!=="email";
 $("receipt-tab-phone").setAttribute("aria-pressed",String(channel==="phone"));$("receipt-tab-email").setAttribute("aria-pressed",String(channel==="email"));
}
$("receipt-tab-phone").addEventListener("click",()=>selectReceiptChannel("phone"));
$("receipt-tab-email").addEventListener("click",()=>selectReceiptChannel("email"));
function renderReceiptKeyboard(){
 if(!receiptInput)return;
 const phone=receiptInput.id==="receipt-phone";
 receiptKeyboard.dataset.mode=phone?"phone":"email";
 receiptKeyboard.setAttribute("aria-label",phone?"Pavé téléphonique":receiptAzerty?"Clavier AZERTY":"Clavier anglais QWERTY");
 receiptKeyboard.replaceChildren();
 const rows=phone?[["1","2","3"],["4","5","6"],["7","8","9"],["+","0","⌫"]]:
 receiptSymbols?[["!","#","$","%","&","'","*","+","-","/"],["=","?","^","_","`","{","|","}","~"],["@","." ,"⌫"]]:
 (receiptAzerty?["1234567890","azertyuiop","qsdfghjklm","wxcvbn"]:["1234567890","qwertyuiop","asdfghjkl","zxcvbnm"]).map(row=>[...row].map(k=>receiptUpper?k.toUpperCase():k)).concat([["@","." ,"_","-","+", "⌫"]]);
 function addRow(keys,controls=false){
  const row=document.createElement("div");row.className="receipt-keyboard-row"+(controls?" receipt-keyboard-controls":"");row.style.setProperty("--keys",keys.length);
  for(const key of keys){
   const button=document.createElement("button");button.type="button";button.textContent=key;button.dataset.receiptKey=key;
   if(key==="🌐")button.setAttribute("aria-label","Changer de clavier "+(receiptAzerty?"QWERTY":"AZERTY"));
   if(key==="⌫")button.setAttribute("aria-label","Effacer le caractère précédent");
   row.append(button);
  }
  receiptKeyboard.append(row);
 }
 for(const row of rows)addRow(row);
 addRow(phone?["Effacer","Terminé"]:["Maj",receiptSymbols?"ABC":"Symboles","🌐"],true);
 if(!phone)addRow(["Clavier Samsung","Terminé"],true);
}
function openReceiptKeyboard(input){
 if(receiptInput!==input){receiptInput=input;receiptUpper=false;receiptSymbols=false;receiptAzerty=false;renderReceiptKeyboard();input.after(receiptKeyboard);}
}
receiptKeyboard.addEventListener("pointerdown",e=>{if(e.target.closest("button"))e.preventDefault();});
receiptKeyboard.addEventListener("click",e=>{
 const key=e.target.closest("button")?.dataset.receiptKey,el=receiptInput;if(!key||!el)return;
 e.stopPropagation();
 if(key==="Terminé"){closeReceiptKeyboard();return;}
 if(key==="🌐"){receiptAzerty=!receiptAzerty;receiptSymbols=false;renderReceiptKeyboard();return;}
 if(key==="Clavier Samsung"){closeReceiptKeyboard();el.inputMode="email";el.focus();return;}
 if(key==="Maj"){receiptUpper=!receiptUpper;receiptSymbols=false;renderReceiptKeyboard();return;}
 if(key==="ABC"||key==="Symboles"){receiptSymbols=!receiptSymbols;renderReceiptKeyboard();return;}
 let start=el.selectionStart??el.value.length,end=el.selectionEnd??start;
 if(key==="Effacer"){el.value="";start=0;}
 else if(key==="⌫"){if(start===end)start=Math.max(0,start-1);el.setRangeText("",start,end,"end");}
 else if(el.value.length-(end-start)+key.length<=el.maxLength){el.setRangeText(key,start,end,"end");}
 if(key==="Effacer")el.setSelectionRange(0,0);
 el.dispatchEvent(new Event("input",{bubbles:true}));
});
const isReceiptInput=el=>["receipt-phone","receipt-email"].includes(el?.id);
document.addEventListener("focusin",e=>{if(isReceiptInput(e.target)&&e.target.inputMode==="none")openReceiptKeyboard(e.target);});
let receiptPointerInput=null;
document.addEventListener("pointerdown",e=>{receiptPointerInput=isReceiptInput(e.target)?e.target:null;});
document.addEventListener("click",e=>{
 const input=receiptPointerInput;receiptPointerInput=null;
 if(input&&input.inputMode==="none"){openReceiptKeyboard(input);if(document.activeElement!==input)input.focus({preventScroll:true});return;}
 if(isReceiptInput(e.target)&&e.target.inputMode==="none")openReceiptKeyboard(e.target);
 else if(receiptInput&&!receiptKeyboard.contains(e.target))closeReceiptKeyboard();
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&receiptInput){e.preventDefault();closeReceiptKeyboard();}});
function readCashCents(raw){
 const normalized=String(raw).trim();
 if(!/^\d{1,9}(?:[,.]\d{1,2})?$/.test(normalized))throw Error("Montant espèces invalide : deux décimales maximum.");
 const [whole,fraction=""]=normalized.replace(",",".").split(".");
 const cents=Number(whole)*100+Number(fraction.padEnd(2,"0"));
 if(!Number.isSafeInteger(cents)||cents<=0)throw Error("Renseigne le montant positif réellement reçu.");
 return cents;
}
const today=()=>window.TaxiCleanCore.paymentDay(new Date().toISOString());
function entryCents(raw){
 const value=String(raw).trim();
 if(!value)return 0;
 if(!/^\d{1,9}(?:[,.]\d{1,2})?$/.test(value))throw Error("Montant invalide : deux décimales maximum.");
 const [whole,fraction=""]=value.replace(",",".").split(".");
 return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}
function persistRideAmount(){
 const state=controller.snapshot(),c=state.courses.find(x=>x.id===selected),core=window.TaxiCleanCore;
 if(!core.canPrepareRideAmount(c)||$("ride-amount").hidden)throw Error("Course non disponible.");
 const raw=$("ride-amount-value").value.trim().replace(/[,.]$/,"");
 const cents=entryCents(raw);
 if((c.paymentDraftCents||0)!==cents||!cents&&!c.paymentDraftCleared&&core.isBruFareDestination(state,c))controller.saveRideAmount(c.id,cents);
 const hint=$("ride-amount-source");
 if(hint&&!hint.hidden)hint.textContent=cents?"Montant personnalisé":"Montant à renseigner";
 $("amount").value=cents?(cents/100).toFixed(2).replace(".",","):"";
}
$("ride-amount-value").addEventListener("input",()=>{moneyFresh=false;safe(persistRideAmount);});
function renderRideAmountMode(course){
 const reviewing=course.status==="in_progress"&&arrivalWasDisplayed(course)&&!nextStop(course);
 $("ride-amount").toggleAttribute("data-arrival-review",reviewing);
 $("ride-amount-heading").textContent=reviewing?"Arrivée à destination":"Montant de la course";
 $("ride-amount-finish").hidden=!reviewing;
 $("ride-amount-return").hidden=reviewing&&usesArrivalReview(course);
 $("ride-amount-return").classList.toggle("primary",!reviewing);
 if(reviewing)openMoneyPad($("ride-amount-value")); // No focus jump or extra tap needed on arrival.
}
function showArrivalAmountBottom(){
 const finish=$("ride-amount-finish");
 if(finish.hidden||$("ride-amount").hidden)return;
 // Anchor the editable amount above the keypad; the page stays scrollable on
 // short screens. No focus jump, confirmation or charge is triggered here.
 $("ride-amount-value").closest(".ride-amount-entry").scrollIntoView({block:"start",inline:"nearest",behavior:"instant"});
}
function returnFromRideAmount(){
 if(backTrail[backTrail.length-1]==="ride")backTrail.pop();
 const wasBack=navigatingBack;navigatingBack=true;
 try{show("ride");}finally{navigatingBack=wasBack;}
}
function closeTipPanel(){ $("tip-options").hidden=true;$("tip-toggle").setAttribute("aria-expanded","false");}
function tipBase(){
 const c=current();if(c?.status!=="awaiting_payment"||$("payment").hidden)throw Error("Course non disponible.");
 const total=readCashCents($("amount").value);
 if(tipDraft?.id!==c.id)tipDraft={id:c.id,base:total};
 return tipDraft;
}
function tipFor(total){const c=current();return tipDraft?.id===c?.id&&total>tipDraft.base?total-tipDraft.base:0;}
function setTipTotal(total){closeMoneyPad();$("amount").value=(total/100).toFixed(2).replace(".",",");closeTipPanel();}
$("tip-toggle").addEventListener("click",()=>safe(()=>{
 if(!$("tip-options").hidden){closeTipPanel();return;}
 tipBase();closeMoneyPad();$("tip-options").hidden=false;$("tip-toggle").setAttribute("aria-expanded","true");
}));
document.querySelectorAll("[data-tip]").forEach(b=>b.addEventListener("click",()=>safe(()=>{
 const draft=tipBase(),total=draft.base+Math.round(draft.base*Number(b.dataset.tip)/100);
 if(total>9999900)throw Error("Montant terminal trop élevé.");setTipTotal(total);
})));
$("tip-none").onclick=()=>safe(()=>{const draft=tipBase();setTipTotal(draft.base);tipDraft=null;});
$("tip-manual").onclick=()=>safe(()=>{tipBase();closeTipPanel();$("amount").focus();});
const homeMonthDateFormat=new Intl.DateTimeFormat("fr-BE",{month:"long",year:"numeric",timeZone:"Europe/Brussels"});
function renderCashTotals(){
 const todayDate=today(),daily=controller.daily(todayDate),month=controller.monthToDate(todayDate);
 $("home-month-date").dateTime=todayDate.slice(0,7);
 $("home-month-date").textContent=homeMonthDateFormat.format(new Date(todayDate+"T12:00:00Z"));
 for(const field of ["turnover","costs","profit","average"])$("home-month-"+field).textContent=month[field]===null?"—":euros(month[field]);
 $("home-month-days").textContent=month.workedDays+" jour"+(month.workedDays>1?"s travaillés":" travaillé");
 $('home-cash').textContent=euros(daily.cash);
 $('home-card').textContent=euros(daily.cardGross);
 $('home-receipts').textContent=euros(daily.revenue);
 const day=$('account-day').value||today();
 const row=controller.daily(day);
 for(const [id,key] of Object.entries({cash:"cash",fareGross:"courseFareGross",tips:"tips",paidCourseGross:"paidCourseGross",commission:"commission",cashReal:"cashReal",card:"cardGross",fee:"fee",cardNet:"cardNet",appli:"appli",invoiceTtc:"invoiceTtc",revenue:"revenue",fuel:"fuel",expense:"expense",fixed:"fixed",result:"result"}))$('accounts-'+id).textContent=euros(row[key]);
 renderRevenuePeriod(day);
}
function renderRevenuePeriod(day){
 const kind=$("revenue-period").value,base=new Date(day+"T12:00:00"),y=base.getFullYear(),m=base.getMonth();
 let from=day,to=day;
 const date=(year,month,d)=>localDate(new Date(year,month,d,12));
 $("revenue-custom").hidden=kind!=="custom";
 if(kind==="yesterday"){from=to=date(y,m,base.getDate()-1);}
 if(kind==="week"){const start=base.getDate()-(base.getDay()+6)%7;from=date(y,m,start);to=date(y,m,start+6);}
 if(kind==="month"){from=date(y,m,1);to=date(y,m+1,0);}
 if(kind==="previous-month"){from=date(y,m-1,1);to=date(y,m,0);}
 if(kind==="year"){from=date(y,0,1);to=date(y,11,31);}
 if(kind==="custom"){from=$("revenue-from").value;to=$("revenue-to").value;}
 $("month-label").textContent="Historique des revenus";
 try{
  const totals=controller.period(from,to);
  $("revenue-range").textContent=from+" → "+to;
  for(const id of ["revenue","costs","result","average"])$("month-"+id).textContent=euros(totals[id]);
  $("month-workedDays").textContent=String(totals.workedDays);
  $("period-paidCourses").textContent=String(totals.paidCourses);
  for(const id of ["averageCourse","cash","commission","cardNet","fee","appli","invoiceTtc"])$("period-"+id).textContent=euros(totals[id]);
 }catch(e){
  $("revenue-range").textContent=e.message;
  for(const node of $("month-label").closest(".card").querySelectorAll("strong"))node.textContent="—";
 }
}
for(const id of ["revenue-period","revenue-from","revenue-to"])$(id).addEventListener("change",()=>{
 if(id==="revenue-period"&&$("revenue-period").value==="custom"){
  if(!$("revenue-from").value)$("revenue-from").value=$("account-day").value||today();
  if(!$("revenue-to").value)$("revenue-to").value=$("account-day").value||today();
 }
 renderRevenuePeriod($("account-day").value||today());
});
function loadAccountFields(){
 const day=$('account-day').value||today();$('account-day').value=day;
 const state=controller.snapshot();
 for(const k of window.TaxiCleanCore.fields)$('entry-'+k).value="";
 resetFixedEditor();renderFixedRows();
 resetCostEditor("recurring");resetCostEditor("expense");renderCostRegisters();
 renderCashTotals();
}
$('account-day').value=today();
$('account-day').addEventListener("change",()=>safe(loadAccountFields));
$('accounts-entry').addEventListener("submit",e=>{e.preventDefault();safe(()=>{
 const commission=$('entry-commission').value.trim();
 if(commission&&!/^\d{1,9}$/.test(commission))throw Error("Commission : saisir un montant en euros entiers.");
 const entry=Object.fromEntries(window.TaxiCleanCore.fields.map(k=>[k,k==="commission"?Number(commission||0)*100:entryCents($('entry-'+k).value)]));
 if(!Object.values(entry).some(Boolean))return;
 const day=$('account-day').value,previous=controller.snapshot().entries?.[day]||{};
 const total=Object.fromEntries(window.TaxiCleanCore.fields.map(k=>[k,(previous[k]||0)+entry[k]]));
 controller.setDay(day,total);
 for(const k of window.TaxiCleanCore.fields)$('entry-'+k).value="";
 renderCashTotals();message("Encodage supplémentaire enregistré.");
});});
// Course Appli : une seule fiche, indépendante des paiements et du Planning Pro.
const appPlatformKey="mon-taxi:app-platform";
function selectAppPlatform(platform){
 const selected=platform==="bolt"?"bolt":"uber";
 $("apps-platform").value=selected;
 for(const button of document.querySelectorAll("[data-app-platform]"))button.setAttribute("aria-pressed",String(button.dataset.appPlatform===selected));
 try{localStorage.setItem(appPlatformKey,selected);}catch{}
}
try{selectAppPlatform(localStorage.getItem(appPlatformKey));}catch{selectAppPlatform("uber");}
for(const button of document.querySelectorAll("[data-app-platform]"))button.addEventListener("click",()=>selectAppPlatform(button.dataset.appPlatform));
$("apps-entry").addEventListener("submit",e=>{e.preventDefault();safe(()=>{
 const day=today(),amount=entryCents($("apps-amount").value),platform=$("apps-platform").value;
 if(!amount)throw Error("Saisis le montant de la recette.");
 if(!["uber","bolt"].includes(platform))throw Error("Choisis Uber ou Bolt.");
 controller.addAppReceipt({id:newId(),day,platform,amountCents:amount,from:$("apps-from").value.trim(),to:$("apps-to").value.trim()});
 closeMoneyPad();$("apps-entry").reset();selectAppPlatform(platform);
 setFieldPlaceRef($("apps-from"),null);setFieldPlaceRef($("apps-to"),null);
 renderCashTotals();show("home");message("Recette appli enregistrée.");
});});
$("apps-waze").onclick=()=>safe(()=>{
 const field=$("apps-to"),destination=field.value.trim(),placeId=fieldPlaceRef(field);
 if(!destination)throw Error("Indique la destination.");
 const exact=window.TaxiCleanCore.parseSavedPlaceRef(placeId)||(!isBrusselsAirport(destination)&&!isLuxembourgSquare(destination)?window.TaxiCleanCore.savedWazeLinkPoint(destination):null);
 if(exact){if(typeof window.TaxiContacts?.navigateAppWazeCoordinates!=="function")throw Error("Navigation GPS indisponible.");window.TaxiContacts.navigateAppWazeCoordinates(exact.latitude,exact.longitude);}
 else if(isBrusselsAirport(destination)){if(typeof window.TaxiContacts?.navigateAppWazeBru!=="function")throw Error("Navigation BRU indisponible sur cet appareil.");window.TaxiContacts.navigateAppWazeBru();}

 else if(isLuxembourgSquare(destination)){if(typeof window.TaxiContacts?.navigateAppWazeLuxembourg!=="function")throw Error("Navigation Luxembourg indisponible.");window.TaxiContacts.navigateAppWazeLuxembourg();}
 else{if(typeof window.TaxiContacts?.navigateAppWaze!=="function")throw Error("Navigation disponible sur Android.");window.TaxiContacts.navigateAppWaze(destination);}
});
window.addEventListener("taxi-app-waze-result",e=>{if(!$("apps").hidden)message(e.detail?.error||"Waze ouvert. Retour à l’application par la navigation Android.",!!e.detail?.error);});
let fixedEdit=null;
function fixedMonth(){return ($('account-day').value||today()).slice(0,7);}
function resetFixedEditor(){closeMoneyPad();fixedEdit=null;$("fixed-form").reset();$("fixed-form").hidden=true;$("fixed-add").hidden=false;}
function editFixedRow(row=null){
 closeMoneyPad();fixedEdit={month:fixedMonth(),id:row?.id||newId()};$("fixed-form-title").textContent=row?"Modifier le frais fixe":"Ajouter un frais fixe";
 $("fixed-name").value=row?.label||"";$("monthly-fixed").value=row?(row.amountCents/100).toFixed(2).replace(".",","):"";
 $("fixed-form").hidden=false;$("fixed-add").hidden=true;$("fixed-form").scrollIntoView({block:"nearest"});
}
function costRow(label,amountCents,detail,buttons){
 const row=document.createElement("article");row.className="cost-row";
 const info=document.createElement("div");info.className="cost-row-label";
 const line=document.createElement("div");line.className="line";
 const title=document.createElement("span");title.textContent=label;
 const amount=document.createElement("strong");amount.textContent=euros(amountCents);
 line.append(title,amount);info.append(line);
 if(detail){
  const metadata=document.createElement("small");metadata.className="muted";
  metadata.textContent=detail;info.append(metadata);
 }
 const menu=document.createElement("details");menu.className="cost-actions";
 const toggle=document.createElement("summary");toggle.textContent="⋯";toggle.setAttribute("aria-label","Actions pour "+label);
 const actions=document.createElement("div");actions.className="cost-action-buttons";actions.append(...buttons);
 actions.addEventListener("click",event=>{if(event.target.closest("button"))menu.open=false;});
 menu.append(toggle,actions);row.append(info,menu);
 return row;
}
function renderFixedRows(){
 const month=fixedMonth(),rows=controller.fixedRows(month),root=$("fixed-rows");
 $("fixed-month-label").textContent=new Date(month+"-15T12:00:00").toLocaleDateString("fr-BE",{month:"long",year:"numeric"});
 $("fixed-month-total").textContent=euros(rows.reduce((sum,row)=>sum+row.amountCents,0)+controller.recurringTotal(month));
 $("fixed-empty").hidden=rows.length>0;root.replaceChildren();
 for(const row of rows){
  const edit=document.createElement("button"),remove=document.createElement("button");edit.type=remove.type="button";edit.textContent="Modifier";remove.textContent="Supprimer";remove.className="danger-action";
  edit.onclick=()=>editFixedRow(row);remove.onclick=()=>safe(()=>{if(fixedMonth()!==month)throw Error("Le mois a changé.");if(!confirm("Supprimer « "+row.label+" » ("+euros(row.amountCents)+") des frais fixes de ce mois ?"))return;controller.removeFixedRow(month,row.id);resetFixedEditor();renderFixedRows();renderCashTotals();message("Frais fixe supprimé.");});
  root.append(costRow(row.label,row.amountCents,"",[edit,remove]));
 }
}
$("fixed-add").onclick=()=>editFixedRow();$("fixed-cancel").onclick=resetFixedEditor;
$("fixed-form").addEventListener("submit",e=>{e.preventDefault();safe(()=>{
 if(!fixedEdit||fixedEdit.month!==fixedMonth())throw Error("Le mois a changé.");
 controller.saveFixedRow(fixedEdit.month,{id:fixedEdit.id,label:$("fixed-name").value,amountCents:entryCents($("monthly-fixed").value)});
 resetFixedEditor();renderFixedRows();renderCashTotals();message("Frais fixe enregistré.");
});});
const costEdits={recurring:null,expense:null};
const expenseLabels={expense:"Dépense",fuel:"Carburant"};
const expenseCategories=[...document.querySelectorAll("[data-expense-category]")];
function selectExpenseCategory(category){
 $("expense-category").value=category;
 for(const button of expenseCategories)button.setAttribute("aria-pressed",String(button.dataset.expenseCategory===category));
}
for(const button of expenseCategories)button.onclick=()=>selectExpenseCategory(button.dataset.expenseCategory);
$("expense-quick").onclick=()=>openCostEditor("expense");
function resetCostEditor(kind){
 costEdits[kind]=null;$(kind+"-form").reset();$(kind+"-form").hidden=true;$(kind+"-add").hidden=false;
 if(kind==="expense")$("expense-label-options").open=false;
}
function openCostEditor(kind,row){
 costEdits[kind]={id:row?.id||newId(),existing:row?.id||null,day:$("account-day").value||today()};
 $(kind+"-name").value=row?.label||"";$(kind+"-amount").value=row?(row.amountCents/100).toFixed(2).replace(".",","):"";
 if(kind==="recurring"){
  const current=today().slice(0,7);
  const from=row?(row.from>current?row.from:current):fixedMonth();
  $("recurring-interval").value=String(row?.intervalMonths??1);
  $("recurring-from").value=from;
  $("recurring-from").min=row?from:"";
  $("recurring-to").value=row?.to&&row.to>=from?row.to:"";
  $("recurring-options").open=$("recurring-interval").value!=="1"||!!$("recurring-to").value;
 }
 else{
  const category=row?.category||"expense";
  selectExpenseCategory(category);
  $("expense-name").value=row?.label===expenseLabels[category]?"":row?.label||"";
  $("expense-label-options").open=!!$("expense-name").value;
 }
 $(kind+"-form").hidden=false;$(kind+"-add").hidden=true;$(kind+"-form").scrollIntoView({block:"nearest"});
 if(kind==="expense")$("expense-amount").focus({preventScroll:true});
}
function renderCostRegisters(){
 const state=controller.snapshot(),day=$("account-day").value||today();
 for(const [kind,rows] of [["recurring",state.recurringFixed||[]],["expense",(state.expenseRows||[]).filter(r=>r.day===day)]]){
  const root=$(kind+"-list");root.replaceChildren();
  for(const row of rows){
   const interval=kind==="recurring"?[...$("recurring-interval").options].find(option=>Number(option.value)===(row.intervalMonths??1)):null;
   const detail=interval?interval.text+" · "+row.from+(row.to?" → "+row.to:""):row.label===expenseLabels[row.category]?"":expenseLabels[row.category];
   const edit=document.createElement("button"),remove=document.createElement("button");edit.type=remove.type="button";edit.textContent="Modifier";remove.textContent="Supprimer";remove.className="danger-action";
   const oldVersion=kind==="recurring"&&rows.some(r=>(r.seriesId??r.id)===(row.seriesId??row.id)&&r.from>row.from);
   edit.hidden=oldVersion;edit.onclick=()=>openCostEditor(kind,row);
   remove.onclick=()=>safe(()=>{if(!confirm(kind==="recurring"?"Supprimer définitivement cette version « "+row.label+" » ? Les bilans de ses mois seront recalculés. Pour ne plus la compter à l’avenir, utilise Suspendre.":"Supprimer « "+row.label+" » ?"))return;if(kind==="recurring")controller.removeRecurring(row.id);else controller.removeExpense(row.id);resetCostEditor(kind);renderCostRegisters();renderFixedRows();renderCashTotals();});
   const buttons=oldVersion?[]:[edit];
   if(kind==="recurring"&&!oldVersion){const stop=document.createElement("button");stop.type="button";stop.textContent="Suspendre";stop.onclick=()=>safe(()=>{const month=prompt("Suspendre à partir de quel mois ? (AAAA-MM)",today().slice(0,7));if(month===null)return;if(!confirm("Suspendre à partir de "+month+" ? Les mois précédents restent inchangés."))return;controller.suspendRecurring(row.id,month.trim());resetCostEditor(kind);renderCostRegisters();renderFixedRows();renderCashTotals();});buttons.push(stop);}
   buttons.push(remove);root.append(costRow(row.label,row.amountCents,detail,buttons));
  }
  if(!root.children.length)root.textContent="Aucune fiche enregistrée.";
 }
}
for(const kind of ["recurring","expense"]){
 $(kind+"-add").onclick=()=>openCostEditor(kind);
 $(kind+"-cancel").onclick=()=>{closeMoneyPad();resetCostEditor(kind);};
 $(kind+"-form").addEventListener("submit",e=>{e.preventDefault();safe(()=>{
  const draft=costEdits[kind];if(!draft||draft.day!==($("account-day").value||today()))throw Error("La date comptable a changé.");
  const row={id:draft.id,label:$(kind+"-name").value,amountCents:entryCents($(kind+"-amount").value)};
  if(kind==="recurring"){
   const next={...row,intervalMonths:Number($("recurring-interval").value),from:$("recurring-from").value,to:$("recurring-to").value||null};
   if(draft.existing){if(!confirm("Appliquer les modifications à partir de "+next.from+" ? Les mois précédents sont conservés."))return;controller.reviseRecurring(draft.existing,{...next,id:newId()});}
   else controller.saveRecurring(next);
  }
  else{
   const category=$("expense-category").value;
   controller.saveExpense({...row,label:row.label.trim()||expenseLabels[category],day:draft.day,category});
  }
  closeMoneyPad();resetCostEditor(kind);renderCostRegisters();renderFixedRows();renderCashTotals();message("Enregistré.");
 });});
}
const homeFuelLabels={diesel:"Carburant · Carte diesel",other:"Carburant · Hors carte diesel"};
const homeExpenseStatus=$("home-expense-status");
for(const [id,category] of [["home-fuel-form","fuel"],["home-misc-form","expense"]]){
 const form=$(id);
 form.addEventListener("submit",event=>{
  event.preventDefault();
  try{
   const {amount,nature,fuelPayment}=Object.fromEntries(new FormData(form));
   const expenseLabel=category==="fuel"?homeFuelLabels[fuelPayment]:nature.trim();
   const amountCents=entryCents(amount);
   controller.saveExpense({id:newId(),day:today(),category,label:expenseLabel,amountCents,monthlyOnly:true});
   form.elements.amount.value="";
   if(category==="expense")form.elements.nature.value="";
   renderCostRegisters();renderCashTotals();
   homeExpenseStatus.textContent=expenseLabel+" · "+euros(amountCents)+" enregistré.";
  }catch(error){homeExpenseStatus.textContent=error.message||"Dépense non enregistrée.";}
  homeExpenseStatus.hidden=false;
 });
}
const recurringImport=$("recurring-import");
const recurringImportForm=$("recurring-import-form");
const recurringImportStatus=$("recurring-import-status");
const recurringImportReview=$("recurring-import-review");
let recurringImportDraft=null;
function resetRecurringImport(){
 recurringImportDraft=null;
 recurringImportStatus.hidden=true;
 recurringImportReview.hidden=true;
}
recurringImport.addEventListener("toggle",()=>{
 if(recurringImport.open&&!$("recurring-import-from").value)$("recurring-import-from").value=fixedMonth();
});
recurringImportForm.addEventListener("input",resetRecurringImport);
recurringImportForm.addEventListener("submit",event=>{
 event.preventDefault();
 resetRecurringImport();
 try{
  const from=$("recurring-import-from").value;
  const lines=$("recurring-import-text").value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(/^intitulé\s*;\s*montant(?:\s*\(€\))?$/i.test(lines[0]||""))lines.shift();
  const rows=lines.map((line,index)=>{
   const parts=line.split(";");
   if(parts.length!==2)throw Error("Vérifie la ligne "+(index+1)+" : intitulé ; montant.");
   return {id:newId(),label:parts[0],amountCents:entryCents(parts[1])};
  });
  const {added,skipped}=controller.previewRecurringImport(rows,from);
  const total=added.reduce((sum,row)=>sum+row.amountCents,0);
  const fixed=controller.fixedRows(from).reduce((sum,row)=>sum+row.amountCents,0);
  recurringImportStatus.textContent=added.length+" à ajouter dès "+from+" · "+euros(total)+" par mois."
   +(skipped.length?" "+skipped.length+" déjà présentes et conservées.":"")
   +(fixed?" Frais déjà encodés pour ce mois : "+euros(fixed)+". Vérifie les éventuels doublons.":"");
  $("recurring-import-rows").replaceChildren(...added.map(row=>{
   const item=document.createElement("li");item.textContent=row.label+" · "+euros(row.amountCents);return item;
  }));
  if(added.length)recurringImportDraft={rows,from};
  recurringImportReview.hidden=!recurringImportDraft;
 }catch(error){recurringImportStatus.textContent=error.message;}
 recurringImportStatus.hidden=false;
});
$("recurring-import-confirm").onclick=()=>safe(()=>{
 if(!recurringImportDraft)return;
 const {rows,from}=recurringImportDraft;
 const count=controller.importRecurring(rows,from);
 recurringImportForm.reset();resetRecurringImport();recurringImport.open=false;
 renderCostRegisters();renderFixedRows();renderCashTotals();
 message(count+" charges mensuelles ajoutées.");
});
function clearRestore(){restoreDraft=null;$('backup-review').hidden=true;}
window.addEventListener("taxi-backup-result",e=>safe(()=>{
 const d=e.detail;if(!d)return;
 if(d.error)throw Error(d.error);
 if(d.action==="exported"){message("Sauvegarde enregistrée dans Téléchargements.");return;}
 if(d.action==="restore-approved"){
  if(!restoreDraft||$('accounts').hidden)throw Error("Restauration non confirmée.");
  controller.restore(restoreDraft);simplifiedHotelNames=!!controller.snapshot().hotelDirectorySimplified;migrateSavedCatalogue();migrateHotelIdentities();clearRestore();selected=null;renderLists();loadAccountFields();message("Sauvegarde restaurée localement.");return;
 }
 if(d.action==="imported"){
  clearRestore();const candidate=window.TaxiCleanCore.readBackup(d.content);
  restoreDraft=d.content;$('backup-summary').textContent="Sauvegarde : "+candidate.courses.length+" courses, "+candidate.ledger.length+" encaissements. Le remplacement est irréversible sans autre sauvegarde. Sauvegarde d’abord les données actuelles.";
  $('backup-review').hidden=false;
 }
}));
function chauffeurSearch(onResults,label="Rechercher un chauffeur"){
 const input=document.createElement("input");input.type="search";input.placeholder=label;
 input.setAttribute("aria-label",label);input.autocomplete="off";input.oninput=onResults;
 return input;
}
function attachChauffeurSearch(select,emptyLabel){
 const search=chauffeurSearch(update,select.name==="ordererDriverId"?"Rechercher un apporteur":"Rechercher un chauffeur");
 search.className="chauffeur-search";search.hidden=true;
 const toggle=document.createElement("button");toggle.type="button";toggle.className="chauffeur-search-toggle";
 toggle.textContent="⌕";toggle.setAttribute("aria-label",search.getAttribute("aria-label"));
 toggle.setAttribute("aria-expanded","false");
 const results=document.createElement("div");results.className="person-suggestions";
 results.setAttribute("aria-label",search.getAttribute("aria-label"));
 toggle.onclick=()=>{search.hidden=!search.hidden;toggle.setAttribute("aria-expanded",String(!search.hidden));if(!search.hidden)search.focus();else{search.value="";update();}};
 let all=Array.from(select.options);
 function update(){
  const current=select.value,query=search.value;
  const matches=all.filter(o=>o.value&&directorySearchMatch({name:o.textContent,phone:o.dataset.phone||""},query));
  select.replaceChildren(...all.filter(o=>!o.value||o.value===current||matches.includes(o)));
  select.value=current;
  showPersonSuggestions(results,search.hidden?"":query,matches.map(o=>({name:o.textContent,phone:o.dataset.phone||"",value:o.value})),choice=>{
   select.value=choice.value;select.dispatchEvent(new Event("change",{bubbles:true}));
   search.value="";search.hidden=true;toggle.setAttribute("aria-expanded","false");
   update();closeAddressKeyboard(search);
  });
 }
 select.addEventListener("chauffeur-options",()=>{
  all=Array.from(select.options); update();
 });
 select.form?.addEventListener("reset",()=>setTimeout(()=>{search.value="";search.hidden=true;toggle.setAttribute("aria-expanded","false");update();},0));
 select.before(search,results);select.after(toggle);select.parentElement.classList.add("chauffeur-field");
}
function apporteurDriverFields(driver){
 return {ordererDriverId:driver?.id||null,orderer:driver?.name||"",ordererPhone:driver?.phone||""};
}
function bindApporteur(select,name,phone){
 select.addEventListener("change",()=>{const driver=controller.snapshot().drivers.find(row=>row.id===select.value);name.value=driver?.name||"";phone.value=driver?.phone||"";name.readOnly=phone.readOnly=!!driver;});
 select.form?.addEventListener("reset",()=>setTimeout(()=>{name.readOnly=phone.readOnly=!!select.value;},0));
}
function selectOptions(select,items,emptyLabel,preferred=select.value){
 const isDriver=select.name==="driverId"||select.id==="dispatch-driver";
 const contacts=isDriver?controller.snapshot().contacts:[];
 const options=[new Option(emptyLabel,""),...items.map(item=>{
  if(!isDriver){const option=new Option(item.name,item.id);option.dataset.phone=item.phone||"";return option;}
  const rank=driverRank(item,contacts),option=new Option(item.name+" · "+driverPriorityLabel(rank),item.id);
  option.dataset.driverRank=String(rank);option.dataset.phone=item.phone||"";return option;
 })];
 select.replaceChildren(...options);select.value=items.some(x=>x.id===preferred)?preferred:"";select.dispatchEvent(new Event("chauffeur-options"));
}
function courseHotelFromField(field,state){
 if(!field)return null;
 const ref=fieldPlaceRef(field),saved=fieldPlaceMetadata.get(field);
 const view=hotelDirectoryView(state);
 const exact=visibleHotelFor(view,saved?.hotelId);
 if(exact)return exact;
 const fallback=(state.savedPlaces||[]).filter(row=>ref&&(row.googleId===ref||placeModel.savedPlaceRef(row,field.name==="from")===ref));
 const linked=[...new Set(fallback.map(row=>visibleHotelFor(view,row.hotelId)?.id).filter(Boolean))];
 if(state.hotelDirectorySimplified&&linked.length===1)return visibleHotelFor(view,linked[0]);
 const key=placeModel.locationKey;
 const keys=new Set([field.value,saved?.label,saved?.address,fallback.length===1?fallback[0].address:null,ref].map(key).filter(Boolean));
 const matches=view.hotels.filter(h=>[h.id,h.catalogId,h.code,h.name,h.alias,h.address,hotelLabel(h),...(view.aliases.get(h.id)||[])].some(label=>label&&keys.has(key(label))));
 return matches.length===1?matches[0]:null;
}

const doubleTreeCore=window.TaxiCleanCore;
const brusselsTimeFormat=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Brussels",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const doubleTreeTime=now=>brusselsTimeFormat.format(now);
function doubleTreeParsedTime(value){
 const m=String(value||"").trim().match(/^(\d{1,2})(?:[:hH])?(\d{2})$/);
 const time=m?m[1].padStart(2,"0")+":"+m[2]:"";
 return doubleTreeCore.doubleTreeShift(time)?time:"";
}
function doubleTreeRepresentative(contacts,pot){
 const key=pot.toLowerCase(),matches=c=>placeModel.locationKey(c.name).split(" ").includes(key);
 return contacts.find(c=>placeModel.locationKey(c.name)===key)||contacts.find(matches)||null;
}
function doubleTreeEntry(form,hotel,contacts,time,now=new Date()){
 if(!doubleTreeCore.isDoubleTreeHotel(hotel?.name))return null;
 const shift=doubleTreeCore.doubleTreeShift(doubleTreeParsedTime(time)||doubleTreeTime(now));
 const pot=shift==="Day"&&form.elements.doubleTreePapa?.checked?"Papa":shift;
 return {pot,shift,representative:doubleTreeRepresentative(contacts,pot)};
}
function updateDoubleTreeForm(kind,entry){
 const container=$(kind+"-doubletree"),check=$(kind+"-doubletree-papa"),label=$(kind+"-doubletree-papa-field");
 const day=entry?.shift==="Day";
 container.hidden=!entry;label.hidden=!day;check.disabled=!day;
 if(!day)check.checked=false;
 $(kind+"-doubletree-pot").textContent=entry?.pot||"";
 $(kind+"-contact").disabled=!!entry;
}
function contactOptionsFor(state,hotel){
 const contacts=state.contacts.filter(c=>c.hotelId===hotel?.id);
 const preferred=hotel?.defaultContactId||(contacts.length===1?contacts[0].id:"");
 return {contacts,preferred};
}
function refreshCourseContacts(kind,applyDefault=false,state=controller.snapshot(),hotel){
 const select=$(kind+'-contact'),form=select.form;
 const linked=hotel||state.hotels.find(h=>h.id===form.elements.hotelId?.value);
 const {contacts,preferred}=contactOptionsFor(state,linked);
 const wasDoubleTree=select.disabled;
 const entry=doubleTreeEntry(form,linked,contacts,form.elements.time?.value);
 updateDoubleTreeForm(kind,entry);
 selectOptions(select,contactDisplayRows(contacts),"Aucun",entry?entry.representative?.id||"":(applyDefault||wasDoubleTree)?preferred:select.value);
 const wrapper=$(kind+"-contact-field");if(wrapper)wrapper.hidden=!linked;
 if(kind==="reservation"){
  syncReservationOrderer();
  $("reservation-hotel-display").textContent=linked?linked.name:"Rechercher un hôtel";
 }
}
function linkCourseHotel(form){
 const {direction,from,to,hotelId,contactId}=form.elements;
 if(!hotelId||!contactId)return;
 const state=controller.snapshot();
 // The departure hotel wins; destination only supplies the hotel for a real pickup.
 const hotel=courseHotelFromField(from,state)||(direction?.value==="pickup"?courseHotelFromField(to,state):null);
 const id=hotel?.id||"";
 if(form.id==="free-ride-form"){
  const changed=hotelId.value!==id;
  hotelId.value=id;refreshCourseContacts("free",changed,state,hotel);return;
 }
 if(hotelId.value!==id){hotelId.value=id;hotelId.dispatchEvent(new Event("change",{bubbles:true}));}
 else if(hotel&&$(form.dataset.kind+"-contact-field"))$(form.dataset.kind+"-contact-field").hidden=false;
}
function linkReservationHotel(){linkCourseHotel($("reservation-from").form);}
function refreshCourseDirectory(){
 const s=controller.snapshot();
 for(const kind of ["reservation","direct"]){
  selectOptions($(kind+'-hotel'),activeHotels(s).map(h=>({...h,name:hotelOptionLabel(h,s)})),"Autre / aucun");
  selectOptions($(kind+'-driver'),s.drivers,"Moi");selectOptions($(kind+"-orderer-driver"),s.drivers,"Contact hôtel / saisie libre");refreshCourseContacts(kind);
 }
}
function bindDoubleTreePapa(kind){
 const check=$(kind+"-doubletree-papa");
 check.closest("label").addEventListener("mousedown",e=>e.preventDefault());
 check.addEventListener("change",()=>{
  refreshCourseContacts(kind,true);
  const active=document.activeElement;
  if(active?.form===check.form&&["from","to"].includes(active.name))closeAddressKeyboard(active);
 });
}
for(const kind of ["reservation","direct"]){
 $(kind+"-hotel").addEventListener("change",()=>{const sel=$(kind+"-contact");delete sel.dataset.manual;refreshCourseContacts(kind,true);});
 $(kind+"-contact").addEventListener("change",e=>{if(e.isTrusted)e.target.dataset.manual="true";});
 for(const event of ["input","change"])$(kind+"-time").addEventListener(event,e=>{
  if(e.target.value.trim()&&!doubleTreeParsedTime(e.target.value))return;
  if(doubleTreeCore.isDoubleTreeHotel(controller.snapshot().hotels.find(h=>h.id===$(kind+"-hotel").value)?.name))refreshCourseContacts(kind,true);
 });
 bindDoubleTreePapa(kind);
 $(kind+"-contact").form.addEventListener("reset",()=>queueMicrotask(()=>refreshCourseContacts(kind)));

 attachChauffeurSearch($(kind+"-driver"),"Moi");
 const picker=$(kind+"-orderer-driver");
 attachChauffeurSearch(picker,"Contact hôtel / saisie libre");
 bindApporteur(picker,$(kind+"-orderer"),$(kind+"-orderer-phone"));
 const form=$(kind+"-driver").form;
 const indicator=$(kind+"-fixed-indicator"),price=form.elements.fixedPrice;
 const update=()=>{let cents;try{cents=entryCents(price.value);}catch{return indicator.replaceChildren();} indicator.replaceChildren(...(cents>0?[fixedPriceBadge(cents)]:[]));};
 price.addEventListener("input",update);price.addEventListener("change",update);form.addEventListener("reset",()=>setTimeout(update,0));
}
bindDoubleTreePapa("free");
$("free-ride-form").addEventListener("reset",()=>queueMicrotask(()=>refreshCourseContacts("free")));
const reservationOrderer=$("reservation-orderer-driver"),reservationOrdererForm=reservationOrderer.form;
const useHotelOrderer=$("reservation-use-hotel-orderer"),quickOrderer=$("reservation-quick-orderer");
const quickOrdererSearch=$("reservation-quick-orderer-search"),quickOrdererResults=$("reservation-quick-orderer-results");
const reservationOrdererMode=reservationOrdererForm.elements.hotelOrdererMode;
function setReservationOrderer(id,notify=true){
 selectOptions(reservationOrderer,controller.snapshot().drivers,"Contact hôtel / saisie libre",id);
 reservationOrderer.dispatchEvent(new Event("change",{bubbles:notify}));
}
function syncReservationOrderer(){
 const hotel=!!$("reservation-hotel").value;
 const doubleTree=!$("reservation-doubletree").hidden;
 useHotelOrderer.disabled=doubleTree;
 useHotelOrderer.closest("label").hidden=doubleTree;
 useHotelOrderer.checked=doubleTree||reservationOrdererMode.value!=="directory";
 quickOrderer.hidden=!hotel||useHotelOrderer.checked;
 $("reservation-orderer-options").hidden=hotel;
 quickOrdererSearch.setCustomValidity(!quickOrderer.hidden&&!reservationOrderer.value?"Choisis un chauffeur dans les résultats.":"");
 if(quickOrderer.hidden)quickOrdererResults.replaceChildren();
}
function renderQuickOrderer(){
 const query=quickOrdererSearch.value.trim();
 const count=showPersonSuggestions(quickOrdererResults,query,controller.snapshot().drivers,driver=>{
  quickOrdererSearch.value=driver.name;quickOrdererResults.replaceChildren();
  $("reservation-quick-orderer-choice").textContent=driver.phone?"Téléphone : "+driver.phone:"Aucun numéro dans le répertoire";
  setReservationOrderer(driver.id);closeAddressKeyboard(quickOrdererSearch);
 });
 if(query&&!count)$("reservation-quick-orderer-choice").textContent="Aucun chauffeur correspondant.";
}
// Commit the checkbox tap before blurring an address: dismissing its suggestions
// on mousedown would move this control between mousedown and click.
useHotelOrderer.closest("label").addEventListener("mousedown",event=>event.preventDefault());
useHotelOrderer.addEventListener("change",()=>{
 reservationOrdererMode.value=useHotelOrderer.checked?"hotel":"directory";
 quickOrdererSearch.value="";quickOrdererResults.replaceChildren();$("reservation-quick-orderer-choice").textContent="";
 setReservationOrderer("");
 if(!quickOrderer.hidden)quickOrdererSearch.focus();
});
quickOrdererSearch.addEventListener("input",()=>{
 $("reservation-quick-orderer-choice").textContent="";
 if(reservationOrderer.value)setReservationOrderer("");
 syncReservationOrderer();renderQuickOrderer();
});
$("reservation-contact").addEventListener("change",syncReservationOrderer);
reservationOrderer.addEventListener("change",syncReservationOrderer);
reservationOrderer.addEventListener("chauffeur-options",syncReservationOrderer);
reservationOrdererForm.addEventListener("reset",()=>{
 quickOrdererSearch.value="";quickOrdererResults.replaceChildren();$("reservation-quick-orderer-choice").textContent="";
 reservationOrdererMode.value="hotel";
 setReservationOrderer("",false);syncReservationOrderer();
});
const reservationOptions=$("reservation-options"),optionsButton=$("reservation-options-open");
$("reservation-hotel-search").onclick=()=>{
 const {from,to,direction}=reservationOrdererForm.elements,state=controller.snapshot();
 const destinationHotel=direction.value==="pickup"&&!courseHotelFromField(from,state)&&courseHotelFromField(to,state);
 (destinationHotel?to:from).focus();
};
reservationOrdererForm.addEventListener("invalid",event=>{
 if(reservationOptions.contains(event.target))reservationOptions.open=true;
},true);
optionsButton.onclick=()=>{reservationOptions.open=!reservationOptions.open;optionsButton.setAttribute("aria-expanded",String(reservationOptions.open));if(reservationOptions.open)optionsButton.scrollIntoView({block:"start"});};
reservationOptions.addEventListener("toggle",()=>optionsButton.setAttribute("aria-expanded",String(reservationOptions.open)));
function refreshReservationDate(){
 const field=$("reservation-date"),date=field.value,output=$("reservation-weekday");
 const match=/^\d{4}-\d{2}-\d{2}$/.test(date);
 const weekday=match?new Intl.DateTimeFormat("fr-BE",{weekday:"long",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z")):"";
 output.textContent=field.dataset.dateMode!=="manual"&&field.dataset.dateTomorrow==="true"&&weekday?"Demain · "+weekday:weekday;
}
$("reservation-date").addEventListener("change",refreshReservationDate);
$("reservation-date").form.addEventListener("reset",()=>setTimeout(refreshReservationDate,0));
function localButton(label,action,kind,id){
 const b=document.createElement("button");b.type="button";b.textContent=label;if(action==="delete")b.className="danger-action";b.dataset.dirAction=action;b.dataset.dirKind=kind;b.dataset.dirId=id;return b;
}
function driverService(driver){
 const night=/\b(nuit|night)\b/i.test(driver.name);
 return {category:driver.category||(/\blimousine\b/i.test(driver.name)?"limousine":/\bvan\b/i.test(driver.name)?"van":"car"),availability:driver.availability||{day:!night||/\b(jour|day)\b/i.test(driver.name),night}};
}
const driverVehicleLabels={car:"Voiture",van:"Van",limousine:"Limousine"};
function matchesDriverService(driver,vehicle,shift){
 const service=driverService(driver);
 return (!vehicle||service.category===vehicle)&&(!shift||service.availability[shift]);
}
function driverPriorityLabel(rank){return ["","Hôtel","Confiance","Standard"][rank];}
function driverRank(driver,contacts){
 if([1,2,3].includes(driver.priorityClass))return driver.priorityClass;
 const sameContact=contacts.some(contact=>(driver.nativeId&&contact.nativeId===driver.nativeId)||(driver.phone&&driver.phone===contact.phone)||driver.name.localeCompare(contact.name,"fr",{sensitivity:"base"})===0);
 return sameContact?1:3;
}
let directoryTab="drivers",directorySelected=null,directoryScroll=0;
let simplifiedHotelNames=!!controller.snapshot().hotelDirectorySimplified;
const hotelDirectoryView=state=>window.TaxiCleanCore.directoryHotelView(state);
const activeHotels=state=>hotelDirectoryView(state).hotels;
const visibleHotelFor=(view,id)=>view.hotels.find(h=>h.id===(view.links.get(id)||id));
const hotelBookingLabel=hotel=>hotel?window.TaxiCleanCore.officialDirectoryHotelName(hotel):"";
const hotelLabel=hotel=>hotel?(simplifiedHotelNames||hotel.hotelSearchAliases||hotelBookingLabel(hotel)==="DoubleTree by Hilton Brussels City"?hotelBookingLabel(hotel):hotel.alias||hotel.name):"";
function contactDisplayRows(contacts){
 return contacts.map(c=>contacts.some(other=>other.id!==c.id&&directoryKey(other.name)===directoryKey(c.name))?{...c,name:c.name+" · "+c.phone}:c);
}
function hotelDetails(hotel,state){
 const contacts=state.contacts.filter(c=>c.hotelId===hotel.id);
 const main=contacts.find(c=>c.id===hotel.defaultContactId)||contacts[0];
 return [hotel.code,main&&[main.name,main.phone].filter(Boolean).join(" "),hotel.address].filter(Boolean).join(" · ");
}
function hotelContactSummary(hotel,state){
 const contacts=state.contacts.filter(c=>c.hotelId===hotel.id);
 const main=contacts.find(c=>c.id===hotel.defaultContactId);
 const extra=contacts.length-(main?1:0);
 if(main)return "Par défaut : "+main.name+(contacts.filter(c=>c.name===main.name).length>1?" · "+main.phone:"")+
  (extra?" · "+extra+" autre"+(extra>1?"s":"")+" contact"+(extra>1?"s":""):"");
 if(!extra)return "Aucun contact enregistré";
 if(extra===1)return "Contact : "+contacts[0].name+" · Aucun par défaut";
 return extra+" contacts · Aucun par défaut";
}
function hotelOptionLabel(hotel,state){
 const label=hotelLabel(hotel);
 const same=activeHotels(state).filter(h=>directoryKey(hotelLabel(h))===directoryKey(label));
 const hint=hotelDetails(hotel,state);
 if(same.length<2)return label;
 const index=same.findIndex(h=>h.id===hotel.id)+1;
 const shared=hint&&same.some(h=>h.id!==hotel.id&&hotelDetails(h,state)===hint);
 return [label,hint,(!hint||shared)&&"Fiche "+index].filter(Boolean).join(" · ");
}
const directoryKey=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr");
function directorySearchMatch(item,query,hotelName=""){
 if(!query.trim())return true;
 const q=directoryKey(query).trim();
 return q.split(/\s+/).every(part=>directoryKey([item.name,item.alias,item.code,item.address,item.phone,...(item.otherPhones||[]),hotelName].join(" ")).includes(part))
  ||(/^[+\d ()-]+$/.test(q)&&[item.phone,...(item.otherPhones||[])].some(phone=>String(phone||"").replace(/\D/g,"").includes(q.replace(/\D/g,""))));
}
function showPersonSuggestions(host,query,items,onSelect){
 host.replaceChildren();
 const key=directoryKey(query).trim();
 if(!key)return 0;
 const matches=items.filter(item=>directorySearchMatch(item,query)).sort((a,b)=>
  Number(directoryKey(b.name).startsWith(key))-Number(directoryKey(a.name).startsWith(key))||a.name.localeCompare(b.name,"fr-BE"));
 for(const item of matches.slice(0,6)){
  const button=document.createElement("button");button.type="button";button.textContent=item.name;
  if(item.phone||item.detail){
   const detail=document.createElement("small");detail.textContent=[item.phone,item.detail].filter(Boolean).join(" · ");button.append(detail);
  }
  button.onmousedown=e=>e.preventDefault();
  button.onclick=e=>{e.preventDefault();onSelect(item);};
  host.append(button);
 }
 return matches.length;
}
function openDirectoryTab(kind){
 if(!["hotels","contacts","drivers"].includes(kind))return;
 directoryTab=kind;directorySelected=null;$("link-driver-contact-form").hidden=true;clearPerson();clearDelete();resetHotel();renderDirectory();
}
function returnDirectoryList(){
 const previous=directorySelected;directorySelected=null;clearPerson();clearDelete();renderDirectory();
 requestAnimationFrame(()=>{window.scrollTo(0,directoryScroll);if(previous)[...$(previous.kind+"-list").querySelectorAll(".directory-name")].find(e=>e.dataset.dirId===previous.id)?.focus({preventScroll:true});});
}
function sortDirectoryItems(items,mode,contacts){
 if(mode==="level")items.sort((a,b)=>driverRank(a,contacts)-driverRank(b,contacts));
 else if(mode==="az"||mode==="za")items.sort((a,b)=>(mode==="az"?1:-1)*a.name.localeCompare(b.name,"fr",{sensitivity:"base"}));
 return items;
}
function renderDispatchDrivers(){
 const {drivers,contacts}=controller.snapshot();
 selectOptions($("dispatch-driver"),sortDirectoryItems(drivers,$("dispatch-sort").value,contacts),"Choisir un chauffeur");
}
attachChauffeurSearch($("dispatch-driver"),"Choisir un chauffeur");
const driverPriorityDialog=$("driver-priority-dialog");
let priorityDriverId=null;
driverPriorityDialog.addEventListener("click",event=>{
 const choice=event.target.closest("button");
 if(!choice)return;
 if(choice.id==="driver-priority-cancel"){driverPriorityDialog.close();return;}
 safe(()=>{
  controller.setDriverPriority(priorityDriverId,Number(choice.value));
  driverPriorityDialog.close();
  renderDirectory();
  [...$("drivers-list").querySelectorAll(".directory-name")].find(row=>row.dataset.dirId===priorityDriverId)?.focus({preventScroll:true});
 });
});
function showDriverPriority(row){
 if(driverPriorityDialog.open)return;
 priorityDriverId=row.dataset.dirId;
 $("driver-priority-title").textContent=row.querySelector("strong").textContent;
 driverPriorityDialog.showModal();
}
function enableDriverGesture(badge,row,list,manual){
 if(manual){
  badge.style.touchAction="none";
  badge.title="Maintenir puis glisser pour déplacer le chauffeur";
 }
 row.setAttribute("aria-description","Appui long pour modifier la priorité");
 row.addEventListener("keydown",event=>{
  if(event.key!=="ContextMenu"&&!(event.shiftKey&&event.key==="F10"))return;
  event.preventDefault();showDriverPriority(row);
 });
 let timer=null,held=false,pointer=null,startX=0,startY=0,target=null,drag=false;
 function highlight(next){
  if(target)target.style.outline="";
  target=next;
  if(target)target.style.outline="2px solid currentColor";
 }
 function clear(){
  clearTimeout(timer);timer=null;highlight(null);pointer=null;held=false;
 }
 row.addEventListener("pointerdown",e=>{
  if(!e.isPrimary||e.button!==0)return;
  clear();pointer=e.pointerId;startX=e.clientX;startY=e.clientY;
  drag=manual&&badge.contains(e.target);
  if(drag)row.setPointerCapture(pointer);
  timer=setTimeout(()=>{held=true;if(drag)highlight(row);},420);
 });
 row.addEventListener("pointermove",e=>{
  if(e.pointerId!==pointer)return;
  if(!held||!drag){if(Math.hypot(e.clientX-startX,e.clientY-startY)>8)clear();return;}
  const entry=document.elementFromPoint(e.clientX,e.clientY)?.closest(".driver-list-entry");
  highlight(entry?.parentElement===list?entry.querySelector(".directory-name"):null);
 });
 row.addEventListener("pointerup",e=>{
  if(e.pointerId!==pointer)return;
  const destination=target,trigger=held;
  clear();
  if(!trigger)return;
  // The dialog may open under the released finger. Suppress the synthetic
  // click from that gesture, including when it lands on a dialog button.
  const cleanup=()=>{
   document.removeEventListener("click",suppress,true);
   document.removeEventListener("pointerdown",cleanup,true);
  };
  const suppress=event=>{cleanup();event.preventDefault();event.stopPropagation();};
  document.addEventListener("click",suppress,true);
  document.addEventListener("pointerdown",cleanup,{once:true,capture:true});
  setTimeout(cleanup,400);
  if(!drag||destination===row){showDriverPriority(row);return;}
  if(destination)safe(()=>{
   controller.reorderVisibleDrivers([...list.querySelectorAll(".directory-name")].map(el=>el.dataset.dirId),row.dataset.dirId,destination.dataset.dirId);
   renderDirectory();
  });
 });
 for(const event of ["pointercancel","lostpointercapture","pointerleave"])row.addEventListener(event,clear);
 row.addEventListener("contextmenu",e=>e.preventDefault());
}
// Import isolé : aucune écriture Samsung, aucune modification avant confirmation.
const standardNames=["Fal","Moncef","Djo","Younes","Yaguy","Adelia","Diego","Soumira","Aline","Sophia","Élisa","Estella"];
const standardKey=value=>String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const standardPhoneKey=value=>{let n=String(value||"").replace(/\D/g,"");if(n.startsWith("0032"))n="32"+n.slice(4);else if(/^0\d{9}$/.test(n))n="32"+n.slice(1);return n;};
let standardStage=[],standardImportPending=false;
function standardHotel(){return controller.snapshot().hotels.find(h=>standardKey(h.name)==="thestandard"||standardKey(h.name)==="standardhotel");}
function stageStandardBatch(rows){
 for(const row of rows||[]){
  const raw=String(row.name||"").trim();
  const name=raw.replace(/^(?:the\s+)?standard\s+hotel\b[\s:—–-]*/i,"").trim()||raw;
  const phone=String(row.phone||"").trim();
  if(name&&/^\+?[0-9][0-9 ()-]{5,23}$/.test(phone)&&!standardStage.some(c=>c.name===name&&standardPhoneKey(c.phone)===standardPhoneKey(phone)))standardStage.push({name,phone,nativeId:String(row.nativeId||"")});
 }
}
function standardStageIssues(){
 const issues=[];
 for(const a of standardStage)for(const b of standardStage){
  if(a===b)continue;
  if(a.name===b.name&&standardPhoneKey(a.phone)!==standardPhoneKey(b.phone))issues.push("Numéros différents pour "+a.name);
  if(a.name!==b.name&&standardPhoneKey(a.phone)===standardPhoneKey(b.phone))issues.push("Numéro partagé : "+a.name+" / "+b.name);
 }
 return [...new Set(issues)];
}
function renderStandardImport(){
 const host=$("directory-contacts");
 if(!host)return;
 let panel=$("standard-import-panel");
 if(!panel){panel=document.createElement("section");panel.id="standard-import-panel";panel.className="card";host.insertBefore(panel,host.children[1]||null);}
 panel.replaceChildren();
 const hotel=standardHotel();
 if(!hotel){panel.hidden=true;return;}
 panel.hidden=directoryTab!=="contacts"||($("contact-hotel").value&&$("contact-hotel").value!==hotel.id);
 if(panel.hidden)return;
 const title=document.createElement("h3");title.textContent="The Standard · Importer des contacts Samsung";panel.append(title);
 const info=document.createElement("p");info.textContent="Sélection préparatoire : "+new Set(standardStage.map(c=>c.name)).size+". Aucun changement avant confirmation.";panel.append(info);
 const choose=document.createElement("button");choose.type="button";choose.textContent="Sélectionner dans Samsung";choose.disabled=!!contactRequest;choose.onclick=()=>safe(()=>{if(contactRequest)throw Error("Sélection déjà ouverte.");if(typeof window.TaxiContacts?.pickDrivers!=="function")throw Error("Import disponible sur Android.");contactRequest={kind:"standard",requestId:newId()};window.TaxiContacts.pickDrivers(contactRequest.requestId);});panel.append(choose);
 const issues=standardStageIssues();
 const review=document.createElement("p");review.textContent=issues.length?"Conflits : "+issues.join(" ; "):standardStage.map(c=>c.name+" : "+c.phone).join(" · ");panel.append(review);
 const confirmButton=document.createElement("button");confirmButton.type="button";confirmButton.textContent="Ajouter les contacts sélectionnés";confirmButton.disabled=!!contactRequest||!!issues.length||!standardStage.length;
 confirmButton.onclick=()=>safe(()=>{
  if(standardStageIssues().length||!standardStage.length)throw Error("Sélection vide ou ambiguë.");
  if(!confirm("Ajouter les contacts sélectionnés à The Standard ? Les contacts existants et Samsung seront conservés."))return;
  const changes=standardStage.map(incoming=>({id:newId(),hotelId:hotel.id,...incoming}));
  const result=controller.importHotelContacts(hotel.id,changes);
  standardStage=[];renderDirectory();message("The Standard : "+result.added+" ajoutés, "+result.duplicates+" doublons ignorés, "+result.invalid+" invalides.");

 });panel.append(confirmButton);
 const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Vider la sélection";cancel.onclick=()=>{standardStage=[];renderStandardImport();};panel.append(cancel);
}
function contactHotelsPanel(contact,state){
 const panel=document.createElement("section"),title=document.createElement("h4"),list=document.createElement("ul");
 const options=document.createElement("details"),toggle=document.createElement("summary"),form=document.createElement("form");
 const searchLabel=document.createElement("label"),search=document.createElement("input"),results=document.createElement("div");
 const selected=document.createElement("p"),add=document.createElement("button");
 const linked=new Set(window.TaxiCleanCore.hotelContactHotelIds(state,contact));
 const label=h=>[hotelLabel(h),h.alias&&h.name,h.address||"Adresse non renseignée"].filter(Boolean).join(" · ");
 const pending=new Set(),available=state.hotels.filter(h=>!linked.has(h.id));
 panel.id="contact-linked-hotels";title.textContent="Hôtels de ce contact";title.tabIndex=-1;panel.append(title);
 for(const hotel of state.hotels.filter(h=>linked.has(h.id))){
  const li=document.createElement("li");li.textContent=label(hotel);list.append(li);
 }
 panel.append(list);
 if(!available.length)return panel;
 toggle.textContent="Ajouter des hôtels";
 options.className="directory-options";options.append(toggle,form);
 searchLabel.className="field";searchLabel.textContent="Rechercher un hôtel ou un pseudo";
 search.type="search";search.inputMode="search";search.autocomplete="off";searchLabel.append(search);
 results.className="person-suggestions";results.setAttribute("aria-label","Hôtels disponibles");
 selected.className="muted";selected.setAttribute("role","status");
 add.type="submit";add.className="primary";
 function refresh(){
  const found=available.filter(h=>addressWordsMatch(search.value,window.TaxiCleanCore.hotelIdentityKeys(h).join(" ")))
   .sort((a,b)=>hotelLabel(a).localeCompare(hotelLabel(b),"fr-BE"));
  results.replaceChildren();
  for(const hotel of found.slice(0,8)){
   const button=document.createElement("button");button.type="button";button.textContent=label(hotel);
   button.dataset.hotelId=hotel.id;
   button.setAttribute("aria-pressed",String(pending.has(hotel.id)));
   button.onmousedown=e=>e.preventDefault();
   button.onclick=()=>{
    if(pending.has(hotel.id))pending.delete(hotel.id);else pending.add(hotel.id);
    button.setAttribute("aria-pressed",String(pending.has(hotel.id)));
    closeAddressKeyboard(search);refreshSelection();
   };
   results.append(button);
  }
  if(!found.length)results.textContent="Aucun nouvel hôtel correspondant.";
 }
 function refreshSelection(){
  const names=available.filter(h=>pending.has(h.id)).map(h=>hotelLabel(h));
  selected.textContent=names.length?"Sélection : "+names.join(", "):"";
  selected.hidden=!names.length;add.disabled=!names.length;
  add.textContent=names.length>1?"Ajouter ces "+names.length+" hôtels":"Ajouter cet hôtel";
 }
 search.oninput=refresh;
 search.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();closeAddressKeyboard(search);}};
 form.onsubmit=e=>{e.preventDefault();safe(()=>{
  if(!pending.size)return;
  const count=pending.size;
  controller.linkHotelContact(contact.id,[...pending].map(hotelId=>({hotelId,id:newId()})));
  renderDirectory();
  $("contact-linked-hotels")?.querySelector("h4")?.focus({preventScroll:true});
  message(count===1?"Contact ajouté à cet hôtel.":"Contact ajouté à ces "+count+" hôtels.");
 });};
 form.append(searchLabel,results,selected,add);
 panel.append(options);refresh();refreshSelection();return panel;
}
let directoryVehicle="";
$("hotel-directory-cleanup").onclick=()=>safe(()=>{
 const state=controller.snapshot(),enabled=!state.hotelDirectorySimplified;
 if(enabled)migrateHotelIdentities();
 controller.setHotelDirectorySimplified(enabled);simplifiedHotelNames=enabled;
 directorySelected=null;resetHotel();renderDirectory();
 message(enabled?"Répertoire allégé. Contacts, courses et points Waze conservés.":"Toutes les fiches sont de nouveau visibles.");
});
function renderDirectory(){
 const s=controller.snapshot(),hotels=activeHotels(s),cleanup=$("hotel-directory-cleanup-status");
 $("hotel-directory-cleanup").textContent=s.hotelDirectorySimplified?"Réafficher toutes les fiches":"Nettoyer le répertoire";
 cleanup.hidden=!s.hotelDirectorySimplified;
 cleanup.textContent=s.hotelDirectorySimplified?(s.hotels.length-hotels.length)+" fiche(s) sans contact retirée(s) de la liste. Les données restent conservées.":"";

 renderHotelContactChoices(s);
 renderHotelSavedContacts(s);
 const contactsByHotel=new Map();
 for(const contact of s.contacts){
  if(!contactsByHotel.has(contact.hotelId))contactsByHotel.set(contact.hotelId,[]);
  contactsByHotel.get(contact.hotelId).push(contact);
 }
 const hotelsById=new Map(s.hotels.map(hotel=>[hotel.id,hotel]));
 const hotelNamesByDriver=new Map();
 for(const contact of s.contacts){
  const hotel=hotelsById.get(contact.hotelId);
  if(!contact.driverId||!hotel)continue;
  if(!hotelNamesByDriver.has(contact.driverId))hotelNamesByDriver.set(contact.driverId,[]);
  hotelNamesByDriver.get(contact.driverId).push(hotelLabel(hotel));
 }
 const driverHotels=driver=>(hotelNamesByDriver.get(driver.id)||[]).join(", ");
 const hotelWithContacts=hotel=>{
  const contacts=contactsByHotel.get(hotel.id)||[];
  const primary=contacts.find(contact=>contact.id===hotel.defaultContactId);
  const names=[...new Set([primary?.name,...contacts.map(contact=>contact.name)].filter(Boolean))];
  return hotelLabel(hotel)+(names.length?" ("+names.join(", ")+")":"");
 };
 selectOptions($('contact-hotel'),activeHotels(s).map(h=>({...h,name:hotelOptionLabel(h,s)})),"Choisir un hôtel");
 syncContactHotelPicker(s);
 renderStandardImport();
 const hotelId=$('contact-hotel').value,hotel=s.hotels.find(h=>h.id===hotelId);
 $('contact-list-title').textContent=hotel?"Contacts — "+hotel.name:"Tous les contacts des hôtels";
 $('add-contact').disabled=!hotelId||!!contactRequest;
 $('link-driver-contact').disabled=!hotelId||!!contactRequest;
 if(!$('link-driver-contact-form').hidden)renderDriverContactChoices(s,hotelId);
 $('pick-contact').disabled=!hotelId||!!contactRequest;$('pick-driver').disabled=!!contactRequest;$('pick-drivers').disabled=!!contactRequest;$('add-driver').disabled=!!contactRequest;

 document.querySelectorAll("[data-driver-vehicle]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.driverVehicle===directoryVehicle)));
 document.querySelectorAll("[data-driver-period]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.driverPeriod===$("shift-filter").value)));
 document.querySelectorAll("[data-directory-tab]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.directoryTab===directoryTab)));
 const active=directorySelected&&s[directorySelected.kind]?.find(x=>x.id===directorySelected.id);
 if(!active)directorySelected=null;
 $("directory-lists").hidden=!!active;$("directory-detail").hidden=!active;
 for(const kind of ["hotels","contacts","drivers"]){
  $("directory-"+kind).hidden=kind!==directoryTab;
  const mode=$(kind+"-sort").value,query=$(kind+"-search").value;
  const items=(kind==="drivers"?s.drivers.filter(d=>matchesDriverService(d,directoryVehicle,$("shift-filter").value)):kind==="contacts"&&hotelId?s.contacts.filter(p=>p.hotelId===hotelId):kind==="hotels"?hotels:s[kind].slice()).filter(item=>directorySearchMatch(item,query,kind==="hotels"?hotelWithContacts(item):s.hotels.find(h=>h.id===item.hotelId)?.name));
  sortDirectoryItems(items,mode,s.contacts);
  const root=$(kind+'-list');root.replaceChildren();
  $(kind+'-empty').hidden=items.length>0;
  $(kind+'-empty').textContent=query?"Aucun résultat.":kind==="contacts"&&hotel?"Aucun contact enregistré pour "+hotel.name+".":kind==="hotels"?"Aucun hôtel enregistré.":kind==="drivers"?"Aucun chauffeur correspondant.":"Aucun contact enregistré.";
  for(const item of items){
   const row=localButton("","open",kind,item.id);row.className="directory-name";
   if(kind==="drivers"){const badge=document.createElement("span");badge.className="directory-priority";badge.dataset.rank=String(driverRank(item,s.contacts));badge.textContent=badge.dataset.rank+" "+driverPriorityLabel(Number(badge.dataset.rank));badge.setAttribute("aria-label","Priorité "+badge.textContent);row.append(badge);enableDriverGesture(badge,row,root,mode==="priority");}
   const info=document.createElement("span"),name=document.createElement("strong");name.textContent=kind==="hotels"?hotelWithContacts(item):item.name;info.append(name);
   if(kind==="hotels"&&(item.alias||item.address)){const meta=document.createElement("small");meta.textContent=[item.address].filter(Boolean).join(" · ");info.append(meta);}
   if(kind!=="hotels"){
    const meta=document.createElement("small");
    if(kind==="drivers"){
     const {category,availability}=driverService(item);
     meta.dataset.driverService=category;
     meta.textContent=driverVehicleLabels[category]+" · "+(availability.day&&availability.night?"Jour et nuit":availability.day?"Jour":"Nuit");
    }else meta.textContent=s.hotels.find(h=>h.id===item.hotelId)?.name||"";
    info.append(meta);
   }
   if(kind==="drivers"&&driverHotels(item)){
    const linked=document.createElement("small");linked.textContent="("+driverHotels(item)+")";info.append(linked);
   }
   row.append(info);
   if(kind==="hotels"){
    const entry=document.createElement("div"),menu=document.createElement("details");
    const trigger=document.createElement("summary"),actions=document.createElement("div");
    entry.className="hotel-entry";menu.className="hotel-actions-menu";
    trigger.textContent="⋮";trigger.setAttribute("aria-label","Actions pour "+item.name);
    actions.className="hotel-menu-items";
    actions.append(localButton("Modifier","edit",kind,item.id),localButton("Supprimer","delete",kind,item.id),localButton("Gérer les contacts","contacts",kind,item.id));
    menu.append(trigger);entry.append(row,menu,actions);actions.hidden=true;
    menu.addEventListener("toggle",()=>{actions.hidden=!menu.open;});
    actions.addEventListener("click",()=>{menu.open=false;});
    root.append(entry);
   }else if(kind==="drivers"){
    const entry=document.createElement("div"),actions=document.createElement("div");
    entry.className="driver-list-entry";actions.className="driver-list-actions";
    for(const [action,label] of [["call","Appeler"],["sms","SMS"]]){
     const button=document.createElement("button");
     button.type="button";button.textContent=label;button.setAttribute("aria-label",label+" · "+item.name);
     button.onclick=()=>safe(()=>openDirectoryCommunication(item,kind,action,entry));
     actions.append(button);
    }
    entry.append(row,actions);root.append(entry);
   }else root.append(row);
  }
 }
 const detail=$("directory-detail");detail.replaceChildren();
 if(active){
  const {kind,id}=directorySelected,item=active;
  const back=document.createElement("button");back.type="button";back.className="directory-back";back.textContent="← Retour à la liste";back.onclick=returnDirectoryList;
  const heading=document.createElement("h3");heading.textContent=kind==="hotels"?hotelWithContacts(item):item.name;detail.append(back,heading);
  if(kind==="drivers"&&driverHotels(item)){
   const linked=document.createElement("small");linked.className="muted";linked.textContent="("+driverHotels(item)+")";detail.append(linked);
  }
  if(kind!=="hotels"){
   const phone=document.createElement("p");phone.className="directory-phone";phone.textContent=item.phone;detail.append(phone);
   if(item.otherPhones?.length){const other=document.createElement("p");other.className="muted";other.textContent=item.otherPhones.join(" · ");detail.append(other);}
   const actions=document.createElement("div");actions.className="directory-contact-actions";actions.append(localButton("SMS","sms",kind,id),localButton("Appeler","call",kind,id));detail.append(actions);
   if(kind==="contacts")detail.append(contactHotelsPanel(item,s));
   else{
    const meta=document.createElement("p");meta.className="muted";meta.textContent=driverVehicleLabels[driverService(item).category]+" · "+(driverService(item).availability.day&&driverService(item).availability.night?"Jour et nuit":driverService(item).availability.day?"Jour":"Nuit")+" · Priorité "+driverRank(item,s.contacts);detail.append(meta);
   }
  }else{
   const meta=document.createElement("p");meta.textContent=[item.alias&&item.name,item.code,item.address].filter(Boolean).join(" · ");
   if(meta.textContent)detail.append(meta);
   const actions=document.createElement("div");actions.className="actions";
   actions.append(localButton("Associer un chauffeur","link-driver",kind,id),localButton("Gérer les contacts","contacts",kind,id));
   detail.append(actions);
  }
  const options=document.createElement("details");options.className="directory-options";const summary=document.createElement("summary");summary.textContent="Options de la fiche";options.append(summary);const actions=document.createElement("div");actions.className="actions";
  if(kind==="drivers"&&item.nativeId)actions.append(localButton("Actualiser depuis Samsung","pull",kind,id),localButton("Reporter vers Samsung","push",kind,id));
  if(kind==="contacts"){const h=s.hotels.find(h=>h.id===item.hotelId);if(h?.defaultContactId===id){const p=document.createElement("p");p.textContent="Contact par défaut";detail.append(p);}else actions.append(localButton("Définir par défaut","default",kind,id));}
  if(kind!=="hotels"&&window.TaxiCleanCore.directoryMatches(s,kind,item).length)actions.append(localButton("Vérifier les doublons","edit",kind,id));
  actions.append(localButton(item.driverId?"Modifier la fiche chauffeur":"Modifier","edit",kind,id),
   localButton(kind==="contacts"?"Retirer de cet hôtel":"Supprimer","delete",kind,id));
  if($(kind+"-sort").value==="priority"&&!$(kind+"-search").value&&!(kind==="contacts"&&hotelId)&&!(kind==="drivers"&&(directoryVehicle||$("shift-filter").value))){
   const up=localButton("Monter","up",kind,id),down=localButton("Descendre","down",kind,id);up.disabled=s[kind][0]?.id===id;down.disabled=s[kind].at(-1)?.id===id;actions.append(up,down);
  }
  options.append(actions);detail.append(options);
 }
 refreshCourseDirectory();
}
for(const kind of ["hotels","contacts","drivers"])$(kind+"-search").addEventListener("input",()=>safe(renderDirectory));
document.querySelectorAll("[data-directory-tab]").forEach(b=>b.addEventListener("click",()=>safe(()=>openDirectoryTab(b.dataset.directoryTab))));
document.querySelectorAll("[data-driver-period]").forEach(b=>b.addEventListener("click",()=>safe(()=>{$("shift-filter").value=b.dataset.driverPeriod;renderDirectory();})));
$("add-driver").addEventListener("click",()=>safe(()=>{if(contactRequest)throw Error("Sélection déjà ouverte.");clearPerson();editPerson("drivers",{id:newId(),name:"",phone:"",nativeId:"",category:"car",availability:{day:true,night:true}});}));
const hotelCatalog=JSON.parse($("brussels-hotel-data")?.textContent||"[]");
let hotelCatalogChoice=null;
let returnToContactsAfterHotel=false;
const pendingHotelDrivers=new Set();
function renderHotelApporteurs(){
 const state=controller.snapshot(),root=$("hotel-apporteur-list"),query=$("hotel-apporteur-query").value;
 const linked=state.contacts.filter(c=>c.hotelId===hotelEdit&&c.driverId);
 $("hotel-linked-drivers").textContent=linked.length?"Déjà rattachés : "+linked.map(c=>c.name).join(", "):"Aucun chauffeur rattaché.";
 const drivers=state.drivers.filter(d=>!linked.some(c=>c.driverId===d.id));
 root.replaceChildren();
 for(const driver of drivers.filter(d=>pendingHotelDrivers.has(d.id)||directorySearchMatch(d,query))){
  const label=document.createElement("label"),box=document.createElement("input");
  label.className="catalogue-driver-link";box.type="checkbox";box.value=driver.id;box.checked=pendingHotelDrivers.has(driver.id);
  box.onchange=()=>{if(box.checked)pendingHotelDrivers.add(driver.id);else pendingHotelDrivers.delete(driver.id);};
  label.append(box,document.createTextNode(driver.name+" · "+driver.phone));root.append(label);
 }
}
$("hotel-apporteur-query").oninput=renderHotelApporteurs;
function resetHotelApporteurs(){
 pendingHotelDrivers.clear();$("hotel-apporteur-query").value="";$("hotel-apporteurs").open=false;renderHotelApporteurs();
}
function catalogNameKey(value){
 const normalized=words(value).filter(part=>!["hotel","brussels","bruxelles","city","centre","center","by","the"].includes(part)).join(" ");
 if(/^doubletree(?: hilton)?$/.test(normalized))return "doubletree";
 if(/^(?:thon rogier|thon)$/.test(normalized))return "thon rogier";
 if(/^nh (?:collection|atlanta|collection atlanta)$/.test(normalized))return "nh atlanta";
 return normalized;
}
const contactHotelSearch=$("contact-hotel-search"),contactHotelSuggestions=$("contact-hotel-suggestions"),contactHotelStatus=$("contact-hotel-status");
let preservingHotelQuery=false;
function setContactHotelStatus(text){
 contactHotelStatus.textContent=text;contactHotelStatus.hidden=!text;
}
function syncContactHotelPicker(state){
 const current=state.hotels.find(row=>row.id===$("contact-hotel").value);
 if(!preservingHotelQuery){
  contactHotelSearch.value=current?hotelLabel(current):"";
  contactHotelSuggestions.replaceChildren();
 }
 $("contact-hotel-clear").hidden=!current&&!contactHotelSearch.value.trim();
 $("contact-hotel-edit-address").hidden=!current||!!current.address;
 $("contact-hotel-picker-actions").hidden=$("contact-hotel-clear").hidden&&$("contact-hotel-edit-address").hidden;
 setContactHotelStatus(current?[current.address||"Adresse non renseignée",hotelContactSummary(current,state)].join(" · "):"");
}
function existingHotelForCatalog([catalogId,name,address],hotels){
 const byId=hotels.find(h=>h.catalogId===catalogId);
 if(byId)return byId;
 const key=catalogNameKey(name);
 if(!key)return null;
 const candidates=hotels.filter(h=>catalogNameKey(h.name)===key||catalogNameKey(h.alias)===key);
 if(!candidates.length)return null;
 const exact=candidates.find(h=>h.address&&directoryKey(h.address).trim()===directoryKey(address).trim());
 // If there are multiple intentionally separate directory identities, never pick one.
 if(exact&&candidates.length===1)return exact;
 if(candidates.length===1&&!candidates[0].address)return candidates[0];
 if(candidates.length===1&&candidates[0].address&&address&&
    addressWordsMatch(candidates[0].address,address)&&addressWordsMatch(address,candidates[0].address))return candidates[0];
 return null;
}
function chooseHotelCatalogItem(item,returnToContacts=false){
 const [catalogId,name,address]=item,hotels=controller.snapshot().hotels;
 if(!address)throw Error("Le catalogue ne contient pas l’adresse de cet hôtel.");
 const existing=existingHotelForCatalog(item,hotels);
 const homonyms=hotels.filter(h=>catalogNameKey(h.name)===catalogNameKey(name)||catalogNameKey(h.alias)===catalogNameKey(name));
 if(!existing&&homonyms.length>1)throw Error("Plusieurs fiches existent déjà pour cet hôtel. Choisis l’adresse du répertoire.");
 if(returnToContacts&&existing?.address){setContactHotel(existing.id);return;}
 if(returnToContacts)openDirectoryTab("hotels");
 returnToContactsAfterHotel=returnToContacts;
 hotelCatalogChoice=catalogId;
 openHotelEditor({...existing,name:existing?.name||name,address:existing?.address||address});
 $("hotel-options").open=true;
 $("hotel-alias").focus();
}
function setContactHotel(id){
 const select=$("contact-hotel");
 select.value=id;select.dispatchEvent(new Event("change",{bubbles:true}));
 closeAddressKeyboard(contactHotelSearch);
}
function renderContactHotelSuggestions(){
 const state=controller.snapshot(),query=contactHotelSearch.value.trim();
 const sort=(a,b)=>Number(directoryKey(b.name).startsWith(directoryKey(query)))-Number(directoryKey(a.name).startsWith(directoryKey(query)))||a.name.localeCompare(b.name,"fr-BE");
 const local=activeHotels(state).filter(h=>addressWordsMatch(query,window.TaxiCleanCore.hotelIdentityKeys(h).join(" ")))
  .map(h=>({id:h.id,name:hotelLabel(h),detail:[h.address||"Adresse non renseignée",hotelContactSummary(h,state)].join(" · ")})).sort(sort);
 const catalog=(!query?[]:hotelCatalog.filter(item=>{
  const [id,name,address]=item;
  if(!id||!address||!addressWordsMatch(query,name+" "+address)||existingHotelForCatalog(item,state.hotels))return false;
  const matches=state.hotels.filter(h=>catalogNameKey(h.name)===catalogNameKey(name)||catalogNameKey(h.alias)===catalogNameKey(name));
  // An ambiguous existing name must be resolved from the local directory, not by making another record.
  return matches.length<2;
 }).map(item=>({name:item[1],detail:item[2],item}))).sort(sort);
 const choices=[...local.slice(0,6),...catalog.slice(0,local.length?3:6)];
 const catalogSeen=new Set();
 contactHotelSuggestions.replaceChildren();
 for(const choice of choices){
  if(choice.item){
   const key=catalogNameKey(choice.name)+"|"+placeModel.locationKey(choice.detail);
   if(catalogSeen.has(key))continue;
   catalogSeen.add(key);
  }
  const button=document.createElement("button"),detail=document.createElement("small");
  button.type="button";button.textContent=choice.item?"Ajouter "+choice.name:choice.name;
  detail.textContent=choice.detail;button.append(detail);
  button.onmousedown=e=>e.preventDefault();
  button.onclick=e=>{
   e.preventDefault();safe(()=>{
    if(choice.id){setContactHotel(choice.id);return;}
    chooseHotelCatalogItem(choice.item,true);
   });
  };
  contactHotelSuggestions.append(button);
 }
 if(catalogSeen.size){
  const credit=document.createElement("small");
  credit.className="muted";credit.textContent="Catalogue local · © OpenStreetMap / visit.brussels";contactHotelSuggestions.append(credit);
 }
 if(!choices.length&&query)setContactHotelStatus("Aucun hôtel trouvé dans le répertoire ou le catalogue local.");
}
contactHotelSearch.oninput=()=>{
 const select=$("contact-hotel");
 if(select.value){
  preservingHotelQuery=true;try{select.value="";select.dispatchEvent(new Event("change",{bubbles:true}));}finally{preservingHotelQuery=false;}
 }
 setContactHotelStatus("");$("contact-hotel-clear").hidden=!contactHotelSearch.value.trim();
 $("contact-hotel-picker-actions").hidden=$("contact-hotel-clear").hidden;
 renderContactHotelSuggestions();
};
contactHotelSearch.onfocus=()=>{
 if($("contact-hotel").value)contactHotelSearch.select();
 else renderContactHotelSuggestions();
};
contactHotelSearch.onkeydown=e=>{if(e.key==="Escape")contactHotelSuggestions.replaceChildren();};
$("contact-hotel-picker").addEventListener("focusout",e=>{if(!$("contact-hotel-picker").contains(e.relatedTarget))contactHotelSuggestions.replaceChildren();});
$("contact-hotel-clear").onclick=()=>setContactHotel("");
$("contact-hotel-edit-address").onclick=()=>safe(()=>{
 const state=controller.snapshot(),hotel=state.hotels.find(h=>h.id===$("contact-hotel").value);
 if(!hotel)return;
 const candidates=hotelCatalog.filter(([,name,address])=>address&&catalogNameKey(hotel.name)===catalogNameKey(name));
 const address=candidates.length===1?candidates[0][2]:"";
 openDirectoryTab("hotels");openHotelEditor({...hotel,address:hotel.address||address});$("hotel-options").open=true;
 returnToContactsAfterHotel=true;
 $("hotel-address").focus();
});
function catalogHotelsMatching(query){
 return query.trim()?hotelCatalog.filter(([,name,address])=>address&&addressWordsMatch(query,name+" "+address)):[];
}
function renderHotelCatalog(){
 const query=$("hotel-catalog-search").value.trim();
 const select=$("hotel-catalog-results");
 select.replaceChildren();
 $("hotel-catalog-choose").disabled=true;
 if(!query){$("hotel-catalog-status").textContent="Tape un nom ou une adresse.";return;}
 const matches=catalogHotelsMatching(query);
 for(const [id,name,address] of matches.slice(0,40)){
  select.add(new Option([name,address].filter(Boolean).join(" · "),id));
 }
 select.selectedIndex=-1;
 $("hotel-catalog-status").textContent=!matches.length?"Aucun résultat. Tu peux ajouter l’hôtel dans Options.":
  matches.length>40?"Précise le nom pour réduire les résultats.":matches.length+" hôtel"+(matches.length===1?" trouvé.":"s trouvés.");
}
function toggleNewHotelContact(){
 const manual=$("hotel-primary-contact").value==="new";
 $("hotel-new-contact").hidden=!manual;
 for(const id of ["hotel-contact-name","hotel-contact-phone"])$(id).disabled=!manual;
}
function renderHotelContactChoices(state,preferred=$("hotel-primary-contact").value){
 const select=$("hotel-primary-contact"),query=$("hotel-contact-search").value;
 $("hotel-contact-search-label").textContent=hotelEdit?"Rechercher un contact déjà enregistré":"Rechercher un chauffeur ou un contact";
 const contacts=state.contacts.filter(contact=>contact.hotelId===hotelEdit);
 const linked=new Set(contacts.map(contact=>contact.driverId));
 const existing=document.createElement("optgroup");existing.label="Contacts de l’hôtel";
 const drivers=document.createElement("optgroup");drivers.label="Chauffeurs du répertoire";
 const availableDrivers=hotelEdit?[]:state.drivers.filter(item=>!linked.has(item.id)).sort((a,b)=>a.name.localeCompare(b.name,"fr"));
 const reusable=hotelEdit?[]:hotelPersonCandidates(state,null).filter(p=>p.kind==="contact");
 for(const contact of contactDisplayRows(contacts).filter(item=>directorySearchMatch(item,query)||preferred==="contact:"+item.id))existing.append(new Option(contact.name,"contact:"+contact.id));
 for(const driver of availableDrivers.filter(item=>directorySearchMatch(item,query)||preferred==="driver:"+item.id))drivers.append(new Option(driver.name,"driver:"+driver.id));
 const other=document.createElement("optgroup");other.label="Contacts d’autres hôtels";
 for(const item of reusable.filter(p=>directorySearchMatch(p,query,p.detail)||preferred==="reuse:"+p.id))other.append(new Option(item.name+" · "+item.detail,"reuse:"+item.id));
 select.replaceChildren(new Option("Aucun contact par défaut",""));
 if(!hotelEdit)select.append(new Option("Ajouter une autre personne","new"));
 if(existing.children.length)select.append(existing);
 if(drivers.children.length)select.append(drivers);
 if(other.children.length)select.append(other);
 if([...select.options].some(option=>option.value===preferred))select.value=preferred;
 toggleNewHotelContact();
 showPersonSuggestions($("hotel-default-person-choices"),query,[
  ...contacts.map(c=>({...c,value:"contact:"+c.id})),...availableDrivers.map(d=>({...d,value:"driver:"+d.id})),
  ...reusable.map(p=>({...p,value:"reuse:"+p.id}))
 ],person=>{
  const search=$("hotel-contact-search");search.value="";
  renderHotelContactChoices(state,person.value);closeAddressKeyboard(search);
 });
}
$("hotel-primary-contact").onchange=toggleNewHotelContact;
$("hotel-contact-search").oninput=()=>renderHotelContactChoices(controller.snapshot());
let inlineHotelDraft=null;
const hotelInlineName=$("hotel-contact-inline-name"),hotelInlinePhone=$("hotel-contact-inline-phone"),hotelInlineResults=$("hotel-contact-directory-choices"),hotelInlineStatus=$("hotel-contact-directory-status");
function setInlinePersonStatus(text){
 hotelInlineStatus.textContent=text;hotelInlineStatus.hidden=!text;
}
function hotelPersonCandidates(state,hotelId){
 const current=state.contacts.filter(c=>c.hotelId===hotelId);
 const same=(a,b)=>a.phone===b.phone&&directoryKey(a.name)===directoryKey(b.name);
 const drivers=state.drivers.filter(d=>!current.some(c=>c.driverId===d.id||same(c,d)));
 const others=state.contacts.filter(c=>c.hotelId!==hotelId&&!c.driverId&&!current.some(x=>same(x,c))&&!drivers.some(d=>same(d,c)));
 return [...drivers.map(p=>({...p,kind:"driver",detail:"Chauffeur"})),
  ...others.map(p=>({...p,kind:"contact",detail:hotelLabel(state.hotels.find(h=>h.id===p.hotelId))}))];
}
function refreshInlinePersonChoices(){
 const draft=inlineHotelDraft;
 if(!draft||draft.contactId||draft.selected){hotelInlineResults.replaceChildren();return;}
 const count=showPersonSuggestions(hotelInlineResults,hotelInlineName.value,hotelPersonCandidates(controller.snapshot(),draft.hotelId),item=>{
  draft.selected={kind:item.kind,id:item.id,name:item.name,phone:item.phone};
  hotelInlineName.value=item.name;hotelInlinePhone.value=item.phone;
  hotelInlineResults.replaceChildren();setInlinePersonStatus("Nom et numéro repris du répertoire.");
  closeAddressKeyboard(hotelInlineName);
 });
 setInlinePersonStatus(hotelInlineName.value.trim()&&!count?"Aucun nom correspondant. Tu peux saisir le numéro.":"");
}
hotelInlineName.oninput=()=>{
 if(inlineHotelDraft?.selected){inlineHotelDraft.selected=null;setInlinePersonStatus("Saisie manuelle.");}
 refreshInlinePersonChoices();
};
hotelInlinePhone.oninput=()=>{
 if(inlineHotelDraft?.selected){inlineHotelDraft.selected=null;setInlinePersonStatus("Saisie manuelle.");}
 hotelInlineResults.replaceChildren();
};
function openHotelContactDialog(hotel,contact,fromContacts=false){
 const driver=contact?.driverId&&controller.snapshot().drivers.find(d=>d.id===contact.driverId);
 inlineHotelDraft={hotelId:hotel.id,contactId:contact?.id,driverId:driver?.id,fromContacts,selected:null};
 $("hotel-contact-dialog-title").textContent=driver?"Modifier le chauffeur lié":contact?"Modifier le contact":"Ajouter un contact";
 hotelInlineName.value=contact?.name||"";
 hotelInlinePhone.value=contact?.phone||"";
 hotelInlineName.placeholder=contact?"":"Taper un nom du répertoire";
 hotelInlineResults.replaceChildren();setInlinePersonStatus("");
 $("hotel-contact-inline-note").hidden=!driver;
 $("hotel-contact-inline-note").textContent=driver?"Le nom et le numéro seront mis à jour partout où ce chauffeur est lié dans Mon Taxi Pro. Le répertoire Samsung ne sera pas modifié.":"";
 $("hotel-contact-inline-error").textContent="";
 $("hotel-contact-dialog").showModal();
}
function renderHotelSavedContacts(state){
 const hotel=state.hotels.find(h=>h.id===hotelEdit);
 $("hotel-saved-contacts").hidden=!hotel;
 const root=$("hotel-saved-contacts-list");root.replaceChildren();
 if(!hotel)return;
 $("hotel-saved-contacts-summary").textContent=hotelContactSummary(hotel,state);
 const contacts=state.contacts.filter(c=>c.hotelId===hotel.id).sort((a,b)=>
  Number(b.id===hotel.defaultContactId)-Number(a.id===hotel.defaultContactId)||a.name.localeCompare(b.name,"fr"));
 for(const contact of contacts){
  const row=document.createElement("div"),info=document.createElement("span"),name=document.createElement("strong"),details=document.createElement("small");
  row.className="hotel-contact-line";row.dataset.contactId=contact.id;
  name.textContent=contact.name;
  details.textContent=[contact.phone,contact.id===hotel.defaultContactId&&"Par défaut",contact.driverId&&"Chauffeur lié"].filter(Boolean).join(" · ");
  info.append(name,details);row.append(info);
  for(const [label,icon,action] of [
   ["Modifier","✎",()=>openHotelContactDialog(hotel,contact)],
   ["Retirer","🗑",()=>safe(()=>{
    if(!confirm("Retirer "+contact.name+" des contacts de cet hôtel ? Les courses, les commissions enregistrées et le répertoire Samsung restent inchangés."))return;
    controller.removeDirectory("contacts",contact.id);
    renderDirectory();renderHotelApporteurs();
    message("Contact retiré de cet hôtel.");
   })]
  ]){
   const button=document.createElement("button");button.type="button";button.textContent=icon;button.title=label;
   button.setAttribute("aria-label",label+" : "+contact.name);
   if(label==="Retirer")button.className="danger-action";
   button.onclick=action;row.append(button);
  }
  root.append(row);
 }
}
$("hotel-contact-add-inline").onclick=()=>{
 const hotel=controller.snapshot().hotels.find(h=>h.id===hotelEdit);
 if(hotel)openHotelContactDialog(hotel);
};
$("hotel-contact-choose-driver").onclick=()=>{
 $("hotel-apporteurs").open=true;$("hotel-apporteur-query").scrollIntoView({block:"nearest"});$("hotel-apporteur-query").focus({preventScroll:true});
};
$("hotel-contact-inline-cancel").onclick=()=>$("hotel-contact-dialog").close();
$("hotel-contact-dialog").addEventListener("close",()=>{inlineHotelDraft=null;hotelInlineResults.replaceChildren();});
$("hotel-contact-inline-form").onsubmit=e=>{
 e.preventDefault();
 try{
  const {hotelId,contactId,driverId,fromContacts,selected}=inlineHotelDraft||{},state=controller.snapshot();
  const contact=state.contacts.find(c=>c.hotelId===hotelId&&c.id===contactId);
  const driver=state.drivers.find(d=>d.id===driverId);
  const target=fromContacts?$("contact-hotel").value:hotelEdit;
  if(hotelId!==target||!state.hotels.some(h=>h.id===hotelId)||(contactId&&!contact)||(driverId&&(!driver||contact?.driverId!==driver.id)))throw Error("La fiche a changé. Rouvre le contact.");
  const kind=driver?"drivers":"contacts",source=driver||contact||{id:newId(),hotelId};
  const fromDirectory=selected&&hotelPersonCandidates(state,hotelId).find(p=>p.kind===selected.kind&&p.id===selected.id&&p.name===selected.name&&p.phone===selected.phone);
  if(selected&&!fromDirectory)throw Error("La personne du répertoire a changé ou est déjà rattachée. Sélectionne à nouveau.");
  const row={...source,name:hotelInlineName.value,phone:hotelInlinePhone.value,...(fromDirectory?.kind==="driver"?{driverId:fromDirectory.id}:{})};
  const duplicates=window.TaxiCleanCore.directoryMatches(state,kind,row);
  const decision=duplicates.length&&((fromDirectory&&!duplicates.some(p=>p.hotelId===hotelId))||confirm("Un nom ou numéro similaire existe déjà. Enregistrer cette fiche séparément, sans fusion ?"))?"keep":undefined;
  if(duplicates.length&&!decision)return;
  controller.saveDirectory(kind,row,decision);
  $("hotel-contact-dialog").close();renderDirectory();renderHotelApporteurs();
  message("Contact enregistré.");
 }catch(error){$("hotel-contact-inline-error").textContent=error.message;}
};
function openHotelEditor(item){
 directorySelected=null;hotelEdit=item.id||null;$("hotel-contact-search").value="";renderDirectory();
 $("hotel-options").open=false;$("hotel-default-options").open=!hotelEdit;resetHotelApporteurs();
 renderHotelContactChoices(controller.snapshot(),item.defaultContactId?"contact:"+item.defaultContactId:"");
 $("hotel-contact-name").value="";$("hotel-contact-phone").value="";
 $("hotel-name").value=item.name||"";
 $("hotel-name-catalog-choices").replaceChildren();
 $("hotel-alias").value=item.alias||"";
 $("hotel-code").value=item.code||"";
 $("hotel-address").value=item.address||"";
 $("hotel-form-title").textContent=hotelEdit?"Modifier l’hôtel":"Ajouter un hôtel";
 $("hotel-cancel").hidden=false;
 $("hotel-form").scrollIntoView({block:"nearest"});
 $("hotel-form-title").focus({preventScroll:true});
}
$("hotel-catalog-search").oninput=renderHotelCatalog;
$("hotel-catalog-results").onchange=()=>{$("hotel-catalog-choose").disabled=!$("hotel-catalog-results").value;};
$("hotel-catalog-choose").onclick=()=>safe(()=>{
 const item=hotelCatalog.find(([id])=>id===$("hotel-catalog-results").value);
 if(item)chooseHotelCatalogItem(item);
});
$("hotel-name").addEventListener("input",()=>{
 if(hotelEdit)return;
 const previous=hotelCatalog.find(([id])=>id===hotelCatalogChoice);
 if(previous&&$("hotel-address").value===previous[2])$("hotel-address").value="";
 hotelCatalogChoice=null;
 const query=$("hotel-name").value,host=$("hotel-name-catalog-choices");
 showPersonSuggestions(host,query,catalogHotelsMatching(query).map(item=>({name:item[1],address:item[2],detail:item[2],item})),choice=>safe(()=>{
  // Keep the user's unsaved pseudo when refining the catalogue match.
  const alias=$("hotel-alias").value;
  chooseHotelCatalogItem(choice.item,returnToContactsAfterHotel);
  if(alias&&!$("hotel-alias").value)$("hotel-alias").value=alias;
 }));
});
function renderDriverContactChoices(state,hotelId){
 const choice=$("hotel-driver-choice"),previous=choice.value;
 const assigned=new Set(state.contacts.filter(c=>c.hotelId===hotelId).map(c=>c.driverId));
 const query=$("hotel-driver-query").value;
 const drivers=state.drivers.filter(d=>!assigned.has(d.id)&&directorySearchMatch(d,query));
 drivers.sort((a,b)=>a.name.localeCompare(b.name,"fr-BE"));
 choice.replaceChildren(new Option(drivers.length?"Choisir un chauffeur…":"Aucun chauffeur correspondant",""));
 for(const driver of drivers)choice.add(new Option(driver.name,driver.id));
 choice.value=drivers.some(d=>d.id===previous)?previous:"";
 $("confirm-driver-contact").disabled=!drivers.length;
 showPersonSuggestions($("hotel-link-driver-choices"),query,drivers,person=>{
  const search=$("hotel-driver-query");search.value="";
  renderDriverContactChoices(state,hotelId);choice.value=person.id;closeAddressKeyboard(search);
 });
}
$("link-driver-contact").onclick=()=>safe(()=>{
 const hotelId=$("contact-hotel").value;
 if(!hotelId)throw Error("Choisis un hôtel.");
 clearPerson();
 $("hotel-driver-query").value="";
 $("link-driver-contact-form").hidden=false;
 renderDriverContactChoices(controller.snapshot(),hotelId);
 $("hotel-driver-query").focus();
});
$("hotel-driver-query").oninput=()=>renderDriverContactChoices(controller.snapshot(),$("contact-hotel").value);
$("cancel-driver-contact").onclick=()=>{$("link-driver-contact-form").hidden=true;};
$("link-driver-contact-form").onsubmit=event=>{
 event.preventDefault();
 safe(()=>{
  const state=controller.snapshot();
  const hotelId=$("contact-hotel").value,driverId=$("hotel-driver-choice").value;
  const driver=state.drivers.find(d=>d.id===driverId);
  if(!driver||!state.hotels.some(h=>h.id===hotelId))throw Error("Choisis un hôtel et un chauffeur.");
  const existing=state.contacts.filter(c=>c.hotelId===hotelId&&!c.driverId&&
   c.phone===driver.phone&&directoryKey(c.name)===directoryKey(driver.name));
  const contact=existing.length===1?existing[0]:null;
  controller.saveDirectory("contacts",{...contact,id:contact?.id||newId(),hotelId,driverId,name:driver.name,phone:driver.phone},"keep");
  $("hotel-driver-query").value="";renderDirectory();message("Chauffeur associé à cet hôtel.");
 });
};
function openDirectoryCommunication(item,kind,action,host=$("directory-detail")){
 const number=(item.phone||"").replace(/[ ().-]/g,"");
 if(!/^\+?[0-9]{3,20}$/.test(number))throw Error("Numéro de téléphone invalide.");
 const launch=url=>{if(typeof window.TaxiContacts?.open!=="function")throw Error("Disponible sur Android.");window.TaxiContacts.open(url);};
 if(action==="call"){launch("tel:"+number);return;}
 $("directory-sms-panel")?.remove();
 const panel=document.createElement("section");panel.id="directory-sms-panel";panel.className="card";
 const title=document.createElement("h3");title.textContent="SMS — "+item.name;
 const label=document.createElement("label");label.htmlFor="directory-sms-body";label.textContent="Message à vérifier";
 const body=document.createElement("textarea");body.id="directory-sms-body";
 const send=document.createElement("button");send.type="button";send.className="primary";send.textContent="Ouvrir l’application SMS";send.onclick=()=>safe(()=>launch("sms:"+number+"?body="+encodeURIComponent(body.value)));
 const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Annuler";cancel.onclick=()=>panel.remove();
 panel.append(title,label,body,send,cancel);host.append(panel);panel.scrollIntoView({block:"nearest"});
}
function resetHotel(){
 hotelEdit=null;hotelCatalogChoice=null;returnToContactsAfterHotel=false;
 $("hotel-name-catalog-choices").replaceChildren();
 $("hotel-form").reset();$("hotel-options").open=false;$("hotel-default-options").open=true;resetHotelApporteurs();
 renderHotelContactChoices(controller.snapshot(),"");
 $("hotel-form-title").textContent="Ajouter un hôtel";$("hotel-cancel").hidden=true;
}
function clearPerson(){personDraft=null;$('person-form').hidden=true;$('person-form').reset();}
function editPerson(kind,item){
 $("driver-service-fields").hidden=kind!=="drivers";
 if(kind==="drivers"){
  const service=driverService(item);
  $("driver-vehicle").value=service.category;
  $("driver-shift").value=service.availability.day?(service.availability.night?"both":"day"):"night";
 }
 $("driver-level-field").hidden=kind!=="drivers";$("driver-level").value=String(item.priorityClass||0);$('person-form').querySelector('[data-review]')?.remove();personDraft={kind,...item};$('person-title').textContent=kind==="drivers"?"Chauffeur dans Mon Taxi Pro":"Contact — "+(controller.snapshot().hotels.find(h=>h.id===item.hotelId)?.name||"Hôtel");$('person-name').value=item.name;$('person-phone').value=item.phone;$('person-form').hidden=false;$('person-form').scrollIntoView({block:"nearest"});}
function clearDelete(){deleteDraft=null;$('directory-delete').hidden=true;}
for(const kind of ["hotels","contacts","drivers","dispatch"]){
 const select=$(kind+"-sort");
 const key=storeKey+":sort:"+kind;
 const saved=localStorage.getItem(key);
 if(["priority","az","za"].includes(saved)||(["drivers","dispatch"].includes(kind)&&saved==="level"))select.value=saved;
 select.addEventListener("change",()=>safe(()=>{
  if(kind==="dispatch")renderDispatchDrivers();else renderDirectory();
  localStorage.setItem(key,select.value);
 }));
}
document.querySelectorAll("[data-driver-vehicle]").forEach(b=>b.addEventListener("click",()=>safe(()=>{directoryVehicle=b.dataset.driverVehicle;renderDirectory();})));
$("shift-filter").addEventListener("change",()=>safe(renderDirectory));
$('contact-hotel').addEventListener("change",()=>safe(()=>{if(personDraft?.kind==="contacts")clearPerson();$('link-driver-contact-form').hidden=true;clearDelete();renderDirectory();}));
$('add-contact').addEventListener("click",()=>safe(()=>{
 const hotelId=$('contact-hotel').value;
 const hotel=controller.snapshot().hotels.find(h=>h.id===hotelId);
 if(!hotel)throw Error("Choisir l’hôtel.");
 if(contactRequest)throw Error("Sélection déjà ouverte.");
 clearPerson();openHotelContactDialog(hotel,null,true);
}));
$('hotel-form').addEventListener("submit",e=>{e.preventDefault();safe(()=>{
 const state=controller.snapshot(),old=state.hotels.find(h=>h.id===hotelEdit);
 if(hotelCatalogChoice&&!$("hotel-address").value.trim())throw Error("Renseigne l’adresse de cet hôtel avant d’enregistrer.");
 const id=old?.id||newId(),[type,selectedId]=$("hotel-primary-contact").value.split(":");
 const contact=type==="contact"?state.contacts.find(item=>item.id===selectedId&&item.hotelId===id):null;
 if(type==="contact"&&!contact)throw Error("Contact introuvable.");
 const driver=type==="driver"?state.drivers.find(item=>item.id===selectedId):null;
 if(type==="driver"&&!driver)throw Error("Chauffeur introuvable.");
 const reuse=type==="reuse"&&!old?hotelPersonCandidates(state,null).find(item=>item.kind==="contact"&&item.id===selectedId):null;
 if(type==="reuse"&&!reuse)throw Error("Contact introuvable dans le répertoire.");
 const existing=driver&&state.contacts.find(item=>item.hotelId===id&&(item.driverId===driver.id||(!item.driverId&&item.phone===driver.phone&&directoryKey(item.name)===directoryKey(driver.name))));
 const newContact=driver?{...existing,id:existing?.id||newId(),driverId:driver.id,name:driver.name,phone:driver.phone}:
  reuse?{id:newId(),name:reuse.name,phone:reuse.phone}:
  type==="new"?{id:newId(),name:$("hotel-contact-name").value,phone:$("hotel-contact-phone").value}:null;
 controller.saveHotel({...old,id,name:$("hotel-name").value,alias:$("hotel-alias").value,
  code:$("hotel-code").value,address:$("hotel-address").value,catalogId:hotelCatalogChoice||old?.catalogId,
  defaultContactId:contact?.id||null},newContact,[...pendingHotelDrivers].map(driverId=>({driverId,id:newId()})));
 const returnToContacts=returnToContactsAfterHotel;
 const savedBefore=controller.snapshot().hotels.find(h=>h.id===id);
 safe(migrateHotelIdentities);
 const after=controller.snapshot(),contactId=newContact?.id||contact?.id;
 const savedId=after.hotels.some(h=>h.id===id)?id:after.contacts.find(c=>c.id===contactId)?.hotelId||after.hotels.find(h=>window.TaxiCleanCore.hotelIdentityKeys(h).includes(savedBefore?.name))?.id;
 resetHotel();renderDirectory();
 if(returnToContacts){openDirectoryTab("contacts");if(savedId)setContactHotel(savedId);message("Hôtel enregistré.");return;}
 const saved=[...$("hotels-list").querySelectorAll(".directory-name")].find(row=>row.dataset.dirId===savedId);
 saved?.scrollIntoView({block:"nearest"});
 message("Hôtel enregistré.");
});});
$('person-form').addEventListener("input",()=>$('person-form').querySelector('[data-review]')?.remove());
$('person-form').addEventListener("submit",e=>{e.preventDefault();safe(()=>{
 if(!personDraft)throw Error("Aucun contact sélectionné.");
 const draft={...personDraft,name:$('person-name').value,phone:$('person-phone').value};
 if(draft.kind==="drivers"){
  draft.priorityClass=Number($("driver-level").value);
  draft.category=$("driver-vehicle").value;
  const shift=$("driver-shift").value;
  draft.availability={day:shift!=="night",night:shift!=="day"};
 }
 if(draft.name!==personDraft.name||draft.phone!==personDraft.phone)delete draft.separateFrom;
 const state=controller.snapshot(),matches=window.TaxiCleanCore.directoryMatches(state,draft.kind,draft);
 if(matches.length){
  const form=$('person-form');
  form.querySelector('[data-review]')?.remove();
  const panel=document.createElement("div");panel.dataset.review="true";
  const finish=decision=>safe(()=>{
   controller.saveDirectory(draft.kind,draft,decision);
   panel.remove();clearPerson();renderDirectory();message("Répertoire enregistré.");
  });
  const option=(label,action)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=action;panel.append(b);};
  const heading=document.createElement("p");heading.textContent="Comparer avec "+draft.name+" · "+draft.phone;panel.append(heading);
  for(const other of matches){
   const line=document.createElement("p");
   line.textContent=[other.name,other.phone,...(other.otherPhones||[]),state.hotels.find(h=>h.id===other.hotelId)?.name].filter(Boolean).join(" · ");panel.append(line);
   if(draft.kind==="drivers"||draft.hotelId===other.hotelId)option("Fusionner avec "+other.name,()=>finish(other.id));
  }
  option("Garder les fiches séparées",()=>finish("keep"));
  form.append(panel);panel.scrollIntoView({block:"nearest"});return;
 }
 controller.saveDirectory(draft.kind,draft);
 clearPerson();renderDirectory();message("Contact enregistré uniquement dans Mon Taxi Pro.");
});});
let driverBatch=[];
function showDriverBatch(){
 $("driver-batch").hidden=!driverBatch.length;
 $("batch-count").textContent=driverBatch.map(row=>row.name+" · "+row.phone).join(" / ");
}
function pickDriverBatch(){
 if(contactRequest)throw Error("Sélection déjà ouverte.");
 if(typeof window.TaxiContacts?.pickDrivers!=="function")throw Error("Import groupé disponible sur Android.");
 contactRequest={kind:"batch",requestId:newId()};
 try{window.TaxiContacts.pickDrivers(contactRequest.requestId);}catch(error){contactRequest=null;throw error;}
}
$("pick-drivers").onclick=$("batch-more").onclick=()=>safe(pickDriverBatch);
$("batch-cancel").onclick=()=>{driverBatch=[];showDriverBatch();};
$("batch-save").onclick=()=>safe(()=>{
 if(contactRequest)throw Error("Termine la sélection en cours.");
 const result=controller.importDrivers(driverBatch);
 driverBatch=[];showDriverBatch();renderDirectory();
 message("Ajoutés : "+result.added+" · Doublons ignorés : "+result.duplicates+" · Fiches invalides : "+result.invalid);
});
function pickPerson(kind){
 if(contactRequest)throw Error("Sélection déjà ouverte.");
 const pick=kind==="contacts"&&typeof window.TaxiContacts?.pickDrivers==="function"?id=>window.TaxiContacts.pickDrivers(id):typeof window.TaxiContacts?.pick==="function"?id=>window.TaxiContacts.pick(id):null;
 if(!pick)throw Error("Sélecteur disponible sur Samsung.");
 const hotelId=kind==="contacts"?$('contact-hotel').value:null;
 if(kind==="contacts"&&!hotelId)throw Error("Choisir l’hôtel.");
 clearPerson();contactRequest={kind,hotelId,requestId:newId()};
 renderDirectory();try{pick(contactRequest.requestId);}catch(e){contactRequest=null;renderDirectory();throw e;}
}
window.addEventListener("taxi-contacts-result",e=>{
 const d=e.detail,request=contactRequest;
 if(!request||d?.requestId!==request.requestId)return;
 contactRequest=null;safe(()=>{
  renderDirectory();if(d.error)throw Error(d.error);
  if(request.kind==="standard"){if($("directory").hidden)return;stageStandardBatch(d.contacts||[]);renderDirectory();return;}
  if(request.kind==="batch"){
   if($("directory").hidden)return;
   for(const c of d.contacts||[])driverBatch.push({id:newId(),name:c.name||"",nativeId:c.nativeId||"",phone:c.phone||""});
   showDriverBatch();return;
  }
  if(request.kind==="contacts"){
   if($("directory").hidden||!d.contacts?.length)return;
   const items=d.contacts.map(c=>({id:newId(),name:c.name||"",nativeId:c.nativeId||"",phone:c.phone||""}));
   const result=controller.importHotelContacts(request.hotelId,items);
   if(directoryTab==="contacts")$("contact-hotel").value=request.hotelId;
   renderDirectory();
   message(result.added+" contact(s) ajouté(s) · "+result.duplicates+" doublon(s) · "+result.invalid+" fiche(s) invalide(s).");
   return;
  }
  if($('directory').hidden||d.contacts?.length!==1)throw Error("Aucun contact sélectionné.");
  if(request.kind==="pull"){
   const item=controller.snapshot().drivers.find(row=>row.id===request.id);
   const incoming=d.contacts[0];
   if(!item||!item.nativeId||item.nativeId!==incoming.nativeId)throw Error("La fiche choisie ne correspond pas au chauffeur.");
   if(confirm("Actualiser dans Mon Taxi Pro ?\n"+item.name+" · "+item.phone+" → "+incoming.name+" · "+incoming.phone)){
    editPerson("drivers",{...item,name:incoming.name,phone:incoming.phone});
   }
   return;
  }
  const c=d.contacts[0];editPerson(request.kind,{id:newId(),hotelId:request.hotelId,nativeId:c.nativeId,name:c.name||"",phone:c.phone||""});
 });
});
function directoryAction(b){
 const {dirAction:action,dirKind:kind,dirId:id}=b.dataset,s=controller.snapshot(),item=s[kind]?.find(x=>x.id===id);
 if(!item)throw Error("Élément introuvable.");
 if(action==="open"){directoryScroll=window.scrollY;directorySelected={kind,id};clearPerson();clearDelete();renderDirectory();window.scrollTo(0,0);return;}
 if(action==="call"||action==="sms"){openDirectoryCommunication(item,kind,action);return;}
 if(kind==="hotels"&&(action==="contacts"||action==="link-driver")){
  openDirectoryTab("contacts");$("contact-hotel").value=id;renderDirectory();window.scrollTo(0,0);
  if(action==="link-driver")$("link-driver-contact").click();
  return;
 }
 if(action==="pull"){
  if(contactRequest)throw Error("Sélection déjà ouverte.");
  if(typeof window.TaxiContacts?.pick!=="function")throw Error("Disponible sur Android.");
  contactRequest={kind:"pull",id:item.id,requestId:newId()};
  try{window.TaxiContacts.pick(contactRequest.requestId);}catch(error){contactRequest=null;throw error;}
  return;
 }
 if(action==="push"){
  if(typeof window.TaxiContacts?.editLinkedContact!=="function")throw Error("Disponible sur Android.");
  if(confirm("Reporter ces valeurs dans Samsung ?\n"+item.name+" · "+item.phone+"\nVérifie les champs dans Contacts avant d’enregistrer."))window.TaxiContacts.editLinkedContact(item.nativeId,item.name,item.phone);
  return;
 }
 if(action==="edit"){
  if(kind==="hotels"){hotelCatalogChoice=null;openHotelEditor(item);}
  else if(kind==="contacts"&&item.driverId){
   const driver=s.drivers.find(d=>d.id===item.driverId);
   if(driver)editPerson("drivers",driver);
  }else editPerson(kind,item);
 }else if(action==="default"){
  const h=s.hotels.find(h=>h.id===item.hotelId);controller.saveDirectory("hotels",{...h,defaultContactId:id});renderDirectory();
 }else if(action==="up"||action==="down"){controller.moveDirectory(kind,id,action==="up"?-1:1);renderDirectory();}
 else if(action==="delete"){deleteDraft={kind,id};$('directory-delete-label').textContent="Supprimer "+item.name+" uniquement de Mon Taxi Pro ?"+(kind==="hotels"?" Ses contacts associés seront retirés du répertoire local.":kind==="contacts"?" Les courses et commissions déjà enregistrées seront conservées. Ce contact ne sera plus proposé pour une nouvelle course.":"");$('directory-delete').hidden=false;$('directory-delete').scrollIntoView({block:"nearest"});}
}
function recoverSumUp(){if(typeof window.TaxiSumUp?.recover==="function")window.TaxiSumUp.recover();}
function ackSumUp(id){if(typeof window.TaxiSumUp?.ack==="function")window.TaxiSumUp.ack(id);}
const paymentDiagnostics=new Map();
let paymentSettingsMessage="",paymentSettingsDraft=null;
const diagnosticKey=c=>c?.payment?.attemptId||c?.lastPaymentAttempt?.attemptId||"";
function paymentDiagnosticText(value,c=current()){
 const key=diagnosticKey(c);
 if(key){
  paymentDiagnostics.set(key,String(value||"").slice(0,600));
  if(paymentDiagnostics.size>30)paymentDiagnostics.delete(paymentDiagnostics.keys().next().value);
 }else paymentSettingsMessage=String(value||"").slice(0,600);
 if(!$("settings").hidden)renderPaymentSettings();
}
const paymentView=()=>!$("sumup").hidden||!$("settings").hidden&&!$("sumup-settings-course").hidden;
function paymentSettingsAmount(c){
 return c?.id===paymentSettingsDraft?.id?paymentSettingsDraft.cents:(c?.paymentDraftCents||0);
}
function renderPaymentSettings(){
 const c=current(),pending=c?.status==="payment_pending",unpaid=c?.status==="awaiting_payment"&&!c.cancelledAt&&!c.unpaidExplicit;
 $("sumup-settings-course").hidden=!pending&&!unpaid;
 $("sumup-settings-route").textContent=pending||unpaid?route(c):"";
 $("associate-sumup").hidden=!unpaid||paymentSettingsAmount(c)<100||paymentSettingsAmount(c)>9999900;
 $("sumup-reference").hidden=!pending;
 $("sumup-reference").textContent=pending?"Référence de tentative : "+c.payment.attemptId:"";
 for(const id of ["sumup-recover","sumup-online","sumup-associate-external"])$(id).hidden=!pending;
 const release=$("sumup-release-precheckout");
 if(!pending||release.dataset.localAttempt!==c.payment.attemptId){
  release.hidden=true;release.dataset.nativeAttempt="";release.dataset.localAttempt="";
 }
 const note=paymentDiagnostics.get(diagnosticKey(c))||paymentSettingsMessage;
 $("sumup-diagnostic").hidden=!note;
 $("sumup-diagnostic").textContent=note||"";
}
function showCardFailure(c){
 const dialog=$("sumup-finish-unpaid-dialog");
 if(dialog.open)dialog.close();
 if(c.unpaidExplicit){selected=null;show("archives");message("Paiement refusé ou annulé. La course reste dans l’historique.");return;}
 sumupDraft={id:c.id,cents:c.paymentDraftCents};
 show("sumup");
}
window.addEventListener("taxi-sumup-technical",e=>{
 paymentSettingsMessage=String(e.detail||"").slice(0,600);
 if(!$("settings").hidden)renderPaymentSettings();
});
try{
 $("sumup-local-receipt").checked=localStorage.getItem("mon-taxi-local-card-receipt")!=="0";
 $("sumup-local-receipt").addEventListener("change",()=>localStorage.setItem("mon-taxi-local-card-receipt",$("sumup-local-receipt").checked?"1":"0"));
}catch(_){}
// A native checkout rejection means no payment was started for this new attempt.
// Roll back only that exact local attempt; never touch the older native attempt.
window.addEventListener("taxi-sumup-start-rejected",e=>{
 try{
  const d=e.detail;
  if(!d||!["native_sdk_active","duplicate_attempt_id","invalid_request","native_setup_failed"].includes(d.reason))return;
  const c=controller.snapshot().courses.find(x=>x.id===d.courseId);
  if(!c||c.status!=="payment_pending"||c.payment?.attemptId!==d.attemptId)return;
  controller.receiveSumUp(c.id,{attemptId:d.attemptId,status:"cancelled"});
  paymentDiagnosticText("Le terminal n’a pas démarré ce paiement ("+d.reason+"). Vérifie la connexion du lecteur avant de relancer.",c);
  if(selected===c.id&&paymentView()){
   if(!$("sumup").hidden)showCardFailure(current());else renderPaymentSettings();
  }else renderLists();
 }catch(error){paymentDiagnosticText(error.message||"Refus du terminal à vérifier.");}
});
// A native record for a different attempt must never settle the visible course.
window.addEventListener("mon-taxi-sumup-result",e=>{
 const d=e.detail,c=current(),button=$('sumup-release-precheckout');
 if(!d||!c||c.status!=="payment_pending"||!paymentView())return;
 if(d.attemptId===c.payment?.attemptId&&d.courseId===c.id)return;
 const stage=String(d.stage||"");
 const safeStage=["setup","login","reconnecting","reader"].includes(stage)&&d.status==="pending";
 button.hidden=!safeStage;
 button.dataset.nativeAttempt=safeStage?String(d.attemptId||""):"";
 button.dataset.localAttempt=safeStage?c.payment.attemptId:"";
 if(safeStage)paymentDiagnosticText("Journal Android d’une autre tentative interrompue avant paiement ("+stage+"). Cette libération ne clôture pas la course.",c);
});
$('sumup-release-precheckout').addEventListener("click",()=>safe(()=>{
 const b=$('sumup-release-precheckout'),attempt=b.dataset.nativeAttempt,c=current();
 if($("settings").hidden||c?.status!=="payment_pending"||b.dataset.localAttempt!==c.payment.attemptId||!attempt||typeof window.TaxiSumUp?.resolvePreCheckout!=="function")throw Error("Récupération sécurisée indisponible.");
 window.TaxiSumUp.resolvePreCheckout(attempt);
}));
window.addEventListener("taxi-sumup-precheckout-released",e=>{
 const button=$('sumup-release-precheckout');
 if(e.detail?.nativeAttemptId!==button.dataset.nativeAttempt)return;
 button.hidden=true;button.dataset.nativeAttempt="";button.dataset.localAttempt="";
 paymentDiagnosticText("Journal de connexion libéré. Le paiement reste en attente de vérification.");
});
window.addEventListener("mon-taxi-sumup-result",e=>{
 try{
  const d=e.detail;if(!d||!d.courseId||!d.attemptId)return;
  const c=controller.snapshot().courses.find(x=>x.id===d.courseId);
  if(!c)return;
  if(c.status==="archived"&&c.payment?.attemptId===d.attemptId&&c.payment?.reference===d.transactionCode){ackSumUp(d.attemptId);return;}
  if(c.lastPaymentAttempt?.attemptId===d.attemptId&&c.lastPaymentAttempt.status===d.status){ackSumUp(d.attemptId);return;}
  if(c.status!=="payment_pending"||c.payment?.attemptId!==d.attemptId)return;
  const viewingAttempt=selected===c.id&&paymentView();
  markReceiptClosure(c.id,viewingAttempt);
  const result=controller.receiveSumUp(c.id,d);
  if(result.status!=="archived")markReceiptClosure(c.id,false);
  if(result.status==="archived"){
   ackSumUp(d.attemptId);
   playConfirmedPayment();
   if(viewingAttempt){if($("sumup-finish-unpaid-dialog").open)$("sumup-finish-unpaid-dialog").close();selected=null;sumupDraft=null;$('amount').value="";showPaymentSuccess(result);openReceipt(result.id,"success");}
   else{renderLists();renderCashTotals();}
   message("Paiement SumUp confirmé : "+euros(result.payment.amountCents)+". Course archivée.");
  }else if(result.status==="awaiting_payment"){
   ackSumUp(d.attemptId);
   if(viewingAttempt){
    if(!$("sumup").hidden)showCardFailure(result);else renderPaymentSettings();
   }else renderLists();
  }else{
   if(selected===c.id&&(d.status==="uncertain"||d.stage==="checkout")){
    if(d.status==="uncertain")$("sumup-message").textContent="Paiement à vérifier";
    paymentDiagnosticText("Statut non confirmé : vérifier avant tout nouvel encaissement.",c);
   }
  }
 }catch(error){paymentDiagnosticText(error.message||"Résultat du terminal à vérifier.");if(!$("sumup").hidden)$("sumup-message").textContent="Paiement à vérifier";}
});
let sumupRefreshTimer;
function refreshPendingPayment(){
 const c=current();
 if(c?.status!=="payment_pending"||$("settings").hidden)return;
 if(typeof window.TaxiSumUp?.verifyOnline!=="function"){
  paymentDiagnosticText("Vérification SumUp indisponible sur cet appareil.",c);
  return;
 }
 const attemptId=c.payment.attemptId;
 paymentDiagnosticText("Vérification en cours auprès de SumUp…",c);
 clearTimeout(sumupRefreshTimer);
 sumupRefreshTimer=setTimeout(()=>{
  const active=current();
  if(active?.id===c.id&&active.status==="payment_pending"&&active.payment?.attemptId===attemptId){
   paymentDiagnosticText("Aucune confirmation reçue. La course reste ouverte.",active);
  }
 },80000);
 window.TaxiSumUp.verifyOnline(c.id,attemptId);
}
window.addEventListener("taxi-sumup-diagnostic",e=>{
 const d=e.detail,c=current();if(!c||c.id!==d?.courseId||c.payment?.attemptId!==d.attemptId)return;
 clearTimeout(sumupRefreshTimer);
 paymentDiagnosticText(d.message,c);
});
window.addEventListener("taxi-sumup-receipt-found",e=>safe(()=>{
 const d=e.detail,c=current();
 if(!c||c.id!==d?.courseId||!["awaiting_payment","payment_pending"].includes(c.status))return;
 const pending=c.status==="payment_pending";
 if(pending?(!paymentView()||c.payment?.amountCents!==d.amountCents):($("settings").hidden||paymentSettingsAmount(c)!==d.amountCents))return;
 if(!confirm("Associer "+euros(d.amountCents)+" du "+new Date(d.paidAt).toLocaleString("fr-BE")+" à cette course ?\n"+route(c)+"\nRéférence "+d.reference))return;
 controller.associateSumUp(c.id,d.amountCents,pending?(c.tipCents||0):tipFor(d.amountCents),d.reference,d.paidAt);
 selected=null;$("amount").value="";renderLists();renderCashTotals();show("planning");message("Paiement associé. Course clôturée.");
}));
window.addEventListener("taxi-native-resume",recoverSumUp);
const labels={planned:"Client à charger",loaded:"Client chargé",in_progress:"Course en cours",awaiting_payment:"Effectuée – Non encaissée",payment_pending:"Paiement en attente",archived:"Course archivée"};
function activateCourseBubble(c){
 if(c)window.TaxiContacts?.activateCourseBubble?.(c.id);
}
const pickupReady=new Set();
const monitoredWazeLegs=new Map();
const pickupNavigationLabel="Naviguer vers la prise en charge";
function personalPickup(c){return c.status==="planned"&&["reservation","direct"].includes(c.kind)&&!(c.driverIsMe===false&&c.driverId);}
function isPickupReady(c){return pickupReady.has(wazeArrivalLeg(c)+"|"+c.id);}
function pickupActionLabel(c){
 if(c.driverIsMe===false&&c.driverId)return "Chargé par "+c.driverName;
 return personalPickup(c)&&c.from&&!isPickupReady(c)?pickupNavigationLabel:"Charger";
}
function wazeArrivalLeg(c){
 const pickup=c.status==="planned";
 return JSON.stringify([c.status,c.routeRevision||0,c.stopIndex||0,pickup?c.from:target(c),targetPlaceRef(c)||null]);
}
function wazeRouteAddress(c){
 const address=c.status==="planned"?c.from:target(c);
 // Substitute only an exact alias of this course's hotel, never another location.
 if(!c.hotelId||!address)return address;
 const state=controller.snapshot(),view=hotelDirectoryView(state);
 const hotel=visibleHotelFor(view,c.hotelId)||state.hotels.find(h=>h.id===c.hotelId);
 const key=placeModel.locationKey(address);
 if(hotel?.address&&key&&[hotel.name,hotel.alias,hotelBookingLabel(hotel),...(view.aliases.get(hotel.id)||[])].some(label=>placeModel.locationKey(label)===key))
  return hotel.address;
 return address;
}
function launchWaze(c){
 if(!["planned","in_progress"].includes(c.status))throw Error("Navigation indisponible pour ce statut.");
 if(!window.TaxiContacts||typeof window.TaxiContacts.navigateWaze!=="function")throw Error("Waze est disponible uniquement dans l’application Android.");
 activateCourseBubble(c);
 const placeId=targetPlaceRef(c),address=wazeRouteAddress(c);
 if(typeof window.TaxiContacts.armWazeArrival==="function")window.TaxiContacts.armWazeArrival(c.id,wazeArrivalLeg(c));
 const fallback=$("waze-search-fallback");if(fallback)fallback.hidden=true;
 // Precise selected airport access must override the generic BRU airport waypoint.
 // Opaque legacy Place IDs do not identify a point offline. Use the recorded address.
 const exact=window.TaxiCleanCore.parseSavedPlaceRef(placeId)||(!isBrusselsAirport(address)&&!isLuxembourgSquare(address)?window.TaxiCleanCore.savedWazeLinkPoint(address):null);
 if(exact){
  if(typeof window.TaxiContacts.navigateWazeCoordinates!=="function")throw Error("Navigation GPS indisponible. La course reste enregistrée.");
  window.TaxiContacts.navigateWazeCoordinates(c.id,exact.latitude,exact.longitude);
 }else if(isBrusselsAirport(address)){
  if(typeof window.TaxiContacts.navigateWazeBru!=="function")throw Error("Navigation BRU indisponible sur cet appareil.");
  window.TaxiContacts.navigateWazeBru(c.id,c.status==="planned");
 }else if(isLuxembourgSquare(address)){
  if(typeof window.TaxiContacts.navigateWazeLuxembourg!=="function")throw Error("Navigation Luxembourg indisponible.");
  window.TaxiContacts.navigateWazeLuxembourg(c.id);
 }else window.TaxiContacts.navigateWaze(c.id,address);
}
function choosePickupOnSite(c){
 if(!personalPickup(c)||!c.from||c.cancelledAt||c.unpaidExplicit)throw Error("Prise en charge indisponible.");
 pickupReady.add(wazeArrivalLeg(c)+"|"+c.id);
 selected=c.id;
 $("amount").value=c.paymentDraftCents?(c.paymentDraftCents/100).toFixed(2).replace(".",","):"";
 show("ride");
 $("ride-next").focus({preventScroll:true});
}
function openPickupFromPlanning(c){
 if(c.driverIsMe===false&&c.driverId||!c.from||isPickupReady(c)){
  if(personalPickup(c)){selected=c.id;loadFromPlanning(c,()=>show("ride"));}
  else loadFromPlanning(c);
  return;
 }
 selected=c.id;show("ride");launchWaze(c);
}
function continueAfterStop(course,index,revision){
 const updated=controller.completeStop(course.id,index,revision);
 playRideSound("arrived");
 show("ride");
 const address=target(updated);
 if(address&&window.confirm("Ouvrir Waze vers "+address+" ?"))launchWaze(updated);
}
function resumeWaze(){
 syncCourseBubble(controller.snapshot());
 if(window.TaxiContacts&&typeof window.TaxiContacts.requestWazeReturn==="function")window.TaxiContacts.requestWazeReturn();
}
window.addEventListener("taxi-waze-result",e=>safe(()=>{
 const d=e.detail;
 const c=d&&controller.snapshot().courses.find(c=>c.id===d.courseId&&!c.cancelledAt&&!c.unpaidExplicit&&["planned","in_progress"].includes(c.status));
 if(!c)return;
 const fallback=$("waze-search-fallback");
 fallback.hidden=true;
 if(d.status==="error"){
  const address=wazeRouteAddress(c);
  if(address&&typeof window.TaxiContacts?.navigateWazeSearch==="function"){
   fallback.hidden=false;fallback.onclick=()=>safe(()=>{
    const live=controller.snapshot().courses.find(x=>x.id===c.id);
    if(!live||live.cancelledAt||live.unpaidExplicit||wazeArrivalLeg(live)!==wazeArrivalLeg(c)){fallback.hidden=true;return;}
    fallback.hidden=true;window.TaxiContacts.navigateWazeSearch(c.id,address);
   });
  }
  message(d.error||"Waze indisponible. La course n’a pas été modifiée.",true);
 }else if(d.status==="opened"){
  if(d.tracking==="armed")monitoredWazeLegs.set(c.id,wazeArrivalLeg(c));
  else if(d.tracking==="unavailable"){
   monitoredWazeLegs.delete(c.id);
   message("Waze ouvert. Retour GPS indisponible : vérifie la localisation précise et le point choisi. Retour manuel possible.",true);
  }else if(d.overlay===false)message("Waze ouvert. Retour manuel possible.");
 }
}));
window.addEventListener("taxi-return-active-course",e=>safe(()=>{
 const id=e.detail?.courseId,c=controller.snapshot().courses.find(x=>x.id===id);
 const ack=()=>{if(id&&typeof window.TaxiContacts?.ackWazeReturn==="function")window.TaxiContacts.ackWazeReturn(id);};
 const arrivalLeg=e.detail?.arrivalLeg;
 if(typeof arrivalLeg==="string"){
  // A background GPS fix applies only to the same course and unchanged navigation leg.
  const busy=["ride","ride-amount","payment","cash","sumup"].some(screen=>!$(screen).hidden);
  if(!c||c.cancelledAt||c.unpaidExplicit||!["planned","in_progress"].includes(c.status)||
     wazeArrivalLeg(c)!==arrivalLeg||(busy&&selected!==id)){ack();return;}
  ack();arrivalCheck=null;selected=id;
  $("amount").value=c.paymentDraftCents?(c.paymentDraftCents/100).toFixed(2).replace(".",","):"";
  if(c.status==="planned"){
   const key=wazeArrivalLeg(c)+"|"+c.id;if(pickupReady.has(key))return;
   pickupReady.add(key);playRideSound("arrived");show("ride");
   window.TaxiContacts?.logArrivalScreen?.(c.id);message("Arrivé à la prise en charge. Touche « "+(personalPickup(c)?"Charger":"Chargé")+" » quand le client est à bord.");return;
  }
  if(nextStop(c)){continueAfterStop(c,c.stopIndex||0,c.routeRevision||0);return;}
  showFinalArrival(c);return;
 }
 if(c?.status==="archived"&&c.payment&&pendingReceiptClosures().has(id)){
  if($("receipt").hidden||receiptCourse!==id){showPaymentSuccess(c);openReceipt(id,"success");}
 }else if(c&&!c.cancelledAt&&!c.unpaidExplicit&&c.status!=="archived"&&!(selected===id&&["ride","ride-amount","payment","cash","sumup"].some(screen=>!$(screen).hidden))){
  selected=id;$('amount').value=c.paymentDraftCents?(c.paymentDraftCents/100).toFixed(2).replace(".",","):"";
  show(activeCoursePage(c));
  if(c.status==="in_progress")checkArrival();
  if(c.status==="payment_pending")recoverSumUp();
 }
 ack();
}));
let arrivalCheck=null,arrivalSequence=0,displayedArrival=null;
function finalArrivalKey(course){return JSON.stringify([course.id,wazeArrivalLeg(course)]);}
function arrivalWasDisplayed(course){
 const key=finalArrivalKey(course);
 if(displayedArrival===key)return true;
 try{return window.localStorage?.getItem("taxi:arrival-shown:43")===key;}catch(_){return false;}
}
function showFinalArrival(course,manual=false){
 const alreadyShown=arrivalWasDisplayed(course);
 if(alreadyShown&&!manual)return;
 const key=finalArrivalKey(course);
 displayedArrival=key;
 try{window.localStorage?.setItem("taxi:arrival-shown:43",key);}catch(_){}

 if(!alreadyShown)playRideSound("arrived");
 if($("ride-amount").hidden)show("ride-amount");
 else renderRideAmountMode(course); // Preserve typing and the keypad if the amount was already open.
 if(!alreadyShown)window.TaxiContacts?.logArrivalScreen?.(course.id);
 message("Vérifie le montant avant de terminer la course.");
 if(!alreadyShown||manual)showArrivalAmountBottom();
}
const rideArrivalVisible=()=>!$("ride").hidden||!$("ride-amount").hidden;
function sameArrivalTarget(c,a){
 return !!c&&!!a&&c.id===a.id&&target(c)===a.to&&targetPlaceRef(c)===a.placeId&&(c.destinationHistory||[]).length===a.revision&&(c.routeRevision||0)===a.routeRevision&&(c.stopIndex||0)===a.index&&c.status==="in_progress"&&rideArrivalVisible();
}
function checkArrival(){
 const c=current();
 if(!c||c.status!=="in_progress"||!target(c)||monitoredWazeLegs.get(c.id)===wazeArrivalLeg(c)||arrivalWasDisplayed(c)||!rideArrivalVisible()||typeof window.TaxiLocation?.checkArrival!=="function"){arrivalCheck=null;return;}
 const now=Date.now();
 if(sameArrivalTarget(c,arrivalCheck)&&now-arrivalCheck.started<15000)return;
 const token=String(now)+String(++arrivalSequence%1000).padStart(3,"0");
 arrivalCheck={token,id:c.id,to:target(c),placeId:targetPlaceRef(c),revision:(c.destinationHistory||[]).length,routeRevision:c.routeRevision||0,index:c.stopIndex||0,started:now,first:null};
 // A manually selected precise access always takes precedence over the generic BRU reference.
 const exact=window.TaxiCleanCore.parseSavedPlaceRef(arrivalCheck.placeId)||(!isBrusselsAirport(arrivalCheck.to)&&!isLuxembourgSquare(arrivalCheck.to)?window.TaxiCleanCore.savedWazeLinkPoint(arrivalCheck.to):null);
 if(exact){
  if(typeof window.TaxiLocation.checkArrivalCoordinates==="function")window.TaxiLocation.checkArrivalCoordinates(token,exact.latitude,exact.longitude);
  else arrivalCheck=null;
 }else if(isBrusselsAirport(arrivalCheck.to)){
  if(typeof window.TaxiLocation.checkArrivalBru==="function")window.TaxiLocation.checkArrivalBru(token);
  else arrivalCheck=null;
 }else if(isLuxembourgSquare(arrivalCheck.to)){
  if(typeof window.TaxiLocation.checkArrivalLuxembourg==="function")window.TaxiLocation.checkArrivalLuxembourg(token);
  else arrivalCheck=null;
 }else window.TaxiLocation.checkArrival(token,target(c));
}
function arrivalSampleValid(d){
 return [d.distance,d.accuracy,d.fixTime,d.latitude,d.longitude].every(Number.isFinite)&&
 d.distance>=0&&d.accuracy>0&&d.accuracy<=30&&d.distance<=30&&d.fixTime>0&&Math.abs(d.latitude)<=90&&Math.abs(d.longitude)<=180;
}
window.addEventListener("taxi-arrival",e=>{
 const d=e.detail,c=current(),a=arrivalCheck;
 if(!a||d?.token!==a.token||!sameArrivalTarget(c,a)||!arrivalSampleValid(d))return;
 arrivalCheck=null;
 safe(()=>{if(nextStop(c)){continueAfterStop(c,a.index,a.routeRevision);return;}
 showFinalArrival(c);});
});
window.addEventListener("taxi-native-resume",()=>{arrivalCheck=null;resumeWaze();checkArrival();});
const actions={planned:"Charger",loaded:"Démarrer la course",in_progress:"Terminer la course"};
const usesArrivalReview=course=>["direct","reservation"].includes(course.kind);
function activeCoursePage(course){
 if(course.status==="awaiting_payment")return "payment";
 if(course.status==="payment_pending")return "sumup";
 return course.status==="in_progress"&&arrivalWasDisplayed(course)&&!nextStop(course)?"ride-amount":"ride";
}
setInterval(()=>{if(!document.hidden&&rideArrivalVisible()){try{checkArrival();}catch(_){/* Le bouton manuel reste disponible. */}}},15000);

const refundMessages=new Map();
window.addEventListener("taxi-refund-result",e=>safe(()=>{
 const d=e.detail,c=controller.snapshot().courses.find(x=>x.id===d?.courseId);
 if(!c?.refundPending||c.payment?.reference!==d.reference||c.payment?.attemptId!==d.attemptId)return;
 if(d.status==="confirmed"){controller.confirmRefund(c.id,d);refundMessages.set(c.id,"Remboursement confirmé par SumUp.");renderCashTotals();}
 else refundMessages.set(c.id,String(d.message||"Remboursement en attente : ne pas recommencer hors de Mon Taxi."));
 renderLists();
}));
function requestBankRefund(c,amount,mode){
 if(typeof window.TaxiRefund?.request!=="function")throw Error("Remboursement bancaire disponible uniquement sur Android.");
 const updated=controller.prepareRefund(c.id,amount);
 window.TaxiRefund.request(updated.id,updated.payment.reference,updated.payment.attemptId,updated.payment.amountCents,amount,mode);
 refundMessages.set(c.id,"Vérification SumUp en cours…");renderLists();
}
function commissionWhatsAppPhone(value){
 let phone=String(value||"").replace(/[\s().-]/g,"");
 if(phone.startsWith("00"))phone="+"+phone.slice(2);
 else if(/^0[1-9][0-9]{7,8}$/.test(phone))phone="+32"+phone.slice(1);
 if(!/^\+[1-9][0-9]{6,14}$/.test(phone))throw Error("Vérifie le numéro du donneur d’ordre.");
 return phone.slice(1);
}
function isStandardHotel(c){return /\bstandard\b/i.test(c.hotelName||"");}
const hasDirectoryCommissionOverride=course=>!!(course.ordererDriverId||course.orderer&&course.commissionDirectoryContactId);
function standardHotelContact(course,state){
 // Le téléphone de la course appartient au client : aucun repli vers ce champ.
 if(!isStandardHotel(course)||hasDirectoryCommissionOverride(course)||!course.hotelId||!course.contactId)return null;
 return state.contacts.find(item=>item.id===course.contactId&&item.hotelId===course.hotelId)||null;
}
function openStandardHotelWhatsApp(course,state){
 const contact=standardHotelContact(course,state);
 if(!contact?.phone)throw Error("Renseigne le numéro du contact de l’hôtel Standard dans le répertoire.");
 const phone=commissionWhatsAppPhone(contact.phone);
 if(typeof window.TaxiContacts?.open!=="function")throw Error("L’ouverture de WhatsApp nécessite Android.");
 window.TaxiContacts.open("https://wa.me/"+phone+"?text="+encodeURIComponent("Tt "));
}
function loadFromPlanning(c,afterLoad){
 const loaded=controller.load(c.id);
 playRideSound("loaded");
 if(loaded.chargedByOtherAt){
  if(selected===loaded.id)selected=null;
  renderLists();renderCashTotals();syncCourseBubble(controller.snapshot());show("planning");
  message("Chargé par "+loaded.driverName+" — course archivée.");
 }else{
  activateCourseBubble(loaded);
  renderLists();
  if(afterLoad)afterLoad();
 }
 prepareCommissionAfterLoad(loaded);
 if(!isStandardHotel(loaded)||hasDirectoryCommissionOverride(loaded)||loaded.commissionPaidOnSite)return;
 const state=controller.snapshot(),contact=standardHotelContact(loaded,state);
 if(!contact?.phone){message("Course chargée. Numéro du contact Standard manquant.",true);return;}
 if(window.confirm("Course chargée. Ouvrir WhatsApp avec "+contact.name+" pour la commission ?"))openStandardHotelWhatsApp(loaded,state);
}
function openDriverAssignmentSms(course,driver){
 if(course.commissionPaidOnSite)return false;
 const phone=String(driver?.phone||"").replace(/[\s().-]/g,"").replace(/^00/,"+");
 if(!/^\+?[0-9]{3,20}$/.test(phone)||typeof window.TaxiContacts?.open!=="function")return false;
 const date=course.date?.split("-").reverse().join("/");
 const when=[date,course.kind==="direct"&&!course.directScheduled?"":course.time].filter(Boolean).join(" à ");
 const lines=[when&&"Course : "+when,course.from&&"Départ : "+course.from,
  ...(course.stops||[]).map((stop,i)=>"Arrêt "+(i+1)+" : "+stop),
  course.to&&"Destination : "+course.to,course.client&&"Client : "+course.client,
  course.room&&"Chambre : "+course.room,course.phone&&"Téléphone : "+course.phone,
  (course.vehicle==="van"||course.vehicleType==="van")&&"Véhicule : Van",
  course.fixedPriceCents>0&&"Prix fixe : "+(course.fixedPriceCents/100).toFixed(2).replace(".",",")+" €",
  course.notes&&"Remarques : "+course.notes];
 window.TaxiContacts.open("sms:"+phone+"?body="+encodeURIComponent(lines.filter(Boolean).join("\n")));
 return true;
}
const usesCommissionSms=course=>course.kind==="reservation"||(course.kind==="direct"&&course.orderer!==undefined);
function fixedPriceBadge(cents){
 const badge=document.createElement("span");badge.className="course-alert course-alert--fixed-price";
 const icon=document.createElement("span"),title=document.createElement("strong"),amount=document.createElement("span");
 icon.className="fixed-price-triangle";icon.setAttribute("aria-hidden","true");icon.textContent="▲";
 title.textContent="PRIX FIXE";amount.textContent=euros(cents);
 badge.append(icon,title,amount);return badge;
}
function courseAlerts(course){
 const alerts=document.createElement("div");
 alerts.className="course-alerts";
 if(course.fixedPriceCents>0)alerts.append(fixedPriceBadge(course.fixedPriceCents));
 const entries=[
  [course.commissionPaidOnSite,"on-site","⚠","Payé directement"],
  [course.vehicle==="van"||course.vehicleType==="van","van","▰","Van"]
 ];
 for(const [visible,kind,icon,label] of entries){
  if(!visible)continue;
  const badge=document.createElement("span"),symbol=document.createElement("span"),text=document.createElement("span");
  badge.className="course-alert course-alert--"+kind;
  symbol.setAttribute("aria-hidden","true");symbol.textContent=icon;
  text.textContent=label;badge.append(symbol,text);alerts.append(badge);
 }
 alerts.hidden=!alerts.childElementCount;
 return alerts;
}
function commissionSmsRecipients(course,state){
 const core=window.TaxiCleanCore;
 const current=core.commissionMessage(course);
 if(course.ordererDriverId||course.commissionDirectoryContactId){
  const phone=course.orderer?course.ordererPhone:state.contacts.find(x=>x.id===course.contactId&&x.hotelId===course.hotelId)?.phone||"";
  return current?.channel==="sms"?[{name:course.orderer||course.contactName,phone,patch:null,message:current}]:[];
 }
 const contacts=state.contacts.filter(contact=>contact.hotelId===course.hotelId&&!isStandardHotel(course));
 const linked=contacts.map(contact=>{
  const selected=!course.orderer&&contact.id===course.contactId;
  const patch={commissionContactId:contact.id,orderer:"",ordererPhone:""};
  const candidate={...course,...patch,contactId:contact.id,contactName:contact.name};
  return {name:contact.name,phone:contact.phone||(contact.id===course.contactId?course.phone:""),patch:selected?null:patch,message:core.commissionMessage(candidate)};
 });
 if(current?.channel==="sms"&&(course.orderer||!linked.some(contact=>!contact.patch))){
  linked.unshift({name:course.orderer||course.contactName,phone:course.orderer?course.ordererPhone:(state.contacts.find(x=>x.id===course.contactId&&x.hotelId===course.hotelId)?.phone||course.phone),patch:null,message:current});
 }
 return linked.filter(recipient=>recipient.message?.channel==="sms");
}
function canChooseCommissionRecipient(course){
 return !!course&&!course.doubleTreeCommissionPot&&!course.cancelledAt&&!course.refundPending&&course.closureType!=="false"&&
  ["reservation","direct"].includes(course.kind)&&["planned","loaded","in_progress","awaiting_payment"].includes(course.status);
}
function doubleTreePotControl(course,scope,refresh){
 const core=window.TaxiCleanCore;
 if(!core.isDoubleTreeHotel(course.hotelName))return null;
 const chosen=core.doubleTreePot(course),editable=core.canEditDoubleTreePot(course);
 if(!editable&&!chosen)return null;
 const group=document.createElement("fieldset"),legend=document.createElement("legend");
 group.className="doubletree-course-pot";
 group.dataset.doubletreeCommissionCourse=course.id;
 legend.textContent="Commission DoubleTree";
 group.append(legend);
 if(!editable){
  const readOnly=document.createElement("p");readOnly.textContent=chosen;
  group.append(readOnly);return group;
 }
 const radioRow=document.createElement("div");radioRow.className="doubletree-pot-options";group.append(radioRow);
 const papa=core.canChooseDoubleTreePapa(course);
 for(const pot of ["Day","Night","Papa"]){
  const choice=document.createElement("input"),label=document.createElement("label");
  choice.type="radio";choice.name="doubletree-pot-"+scope+"-"+course.id;choice.value=pot;choice.checked=chosen===pot;
  choice.disabled=pot==="Papa"&&!papa&&chosen!=="Papa";
  if(pot==="Papa")label.classList.add("doubletree-papa-choice");
  label.append(choice,document.createTextNode(pot));radioRow.append(label);
  choice.addEventListener("change",()=>{
   if(!choice.checked)return;
   try{
    controller.setDoubleTreeCommissionPot(course.id,pot);
    refresh(pot);
    message("Commission de cette course : "+pot+".");
   }catch(error){
    for(const input of radioRow.querySelectorAll("input"))input.checked=input.value===chosen;
    message(error.message||"Caisse DoubleTree non modifiée.",true);
   }
  });
 }
 if(!papa){
  const note=document.createElement("small");note.textContent="Papa est réservé aux courses de jour (07:00–23:59).";
  group.append(note);
 }
 if(!chosen){
  const note=document.createElement("small");note.textContent="Aucune caisse n’était enregistrée pour cette course.";
  group.append(note);
 }
 group.addEventListener("click",event=>event.stopPropagation());
 return group;
}
function canPrepareRideCommissionSms(course){
 const assignedAndLoaded=course?.status==="archived"&&!!course.chargedByOtherAt&&
  !course.cancelledAt&&!course.refundPending&&course.closureType!=="false"&&["reservation","direct"].includes(course.kind);
 return (canChooseCommissionRecipient(course)||assignedAndLoaded)&&!course.commissionPaidOnSite&&
  !window.TaxiCleanCore.isDoubleTreeHotel(course.hotelName)&&(!isStandardHotel(course)||!!course.orderer)&&
  !!(course.hotelName||course.orderer||window.TaxiCleanCore.quaiHembeekCommission(course.from,course.to));
}
function commissionRecipientButton(course,refresh,forDraft=false){
 const button=document.createElement("button");button.type="button";button.dataset.commissionRecipient=course.id;
 const name=course.orderer||course.contactName;
 button.textContent=forDraft?(name?"Modifier le destinataire":"Choisir le destinataire"):
  name?"Commission : "+name+" · Modifier":"Choisir le bénéficiaire de la commission";
 button.setAttribute("aria-haspopup","dialog");
 button.onclick=()=>safe(()=>{
  const state=controller.snapshot(),current=state.courses.find(x=>x.id===course.id);
  if(!canChooseCommissionRecipient(current))throw Error("Bénéficiaire non modifiable.");
  const picker=document.createElement("dialog");picker.className="card course-driver-picker";
  const heading=forDraft?"Destinataire du SMS de commission":"Bénéficiaire de la commission";
  picker.setAttribute("aria-label",heading);
  const title=document.createElement("h3");title.textContent=heading;
  const hint=document.createElement("p");hint.className="muted";hint.textContent="Pour cette course uniquement.";
 const search=document.createElement("input");search.type="search";search.placeholder="Nom, téléphone ou hôtel";search.setAttribute("aria-label","Rechercher dans tout le répertoire");
  const list=document.createElement("div");list.className="actions commission-recipient-list";
  const close=document.createElement("button");close.type="button";close.textContent="Annuler";close.onclick=()=>picker.close();
  const hotelNames=new Map(state.hotels.map(h=>[h.id,hotelLabel(h)]));
  const ownContacts=state.contacts.filter(p=>p.hotelId===current.hotelId);
  const localDriverIds=new Set(ownContacts.map(p=>p.driverId).filter(Boolean));
  const people=[
   ...state.contacts.map(p=>({...p,kind:"contact",detail:hotelNames.get(p.hotelId)||"Contact",local:p.hotelId===current.hotelId})),
   ...state.drivers.filter(p=>!localDriverIds.has(p.id)).map(p=>({...p,kind:"driver",detail:"Chauffeur",local:false}))
  ];
  const isCurrent=p=>p.kind==="driver"?p.id===current.ordererDriverId:
   p.id===(current.commissionDirectoryContactId||(!current.orderer?current.contactId:null));
  const populate=()=>{
   list.replaceChildren();list.scrollTop=0;
   const matches=people.filter(p=>directorySearchMatch(p,search.value,p.detail))
    .sort((a,b)=>Number(isCurrent(b))-Number(isCurrent(a))||Number(b.local)-Number(a.local)||a.name.localeCompare(b.name,"fr-BE"));
   for(const p of matches){
    const row=document.createElement("button");row.type="button";row.textContent=p.name;
    const desc=document.createElement("small");desc.textContent=[p.detail,p.phone,isCurrent(p)?"Actuel":""].filter(Boolean).join(" · ");row.append(desc);
    row.onclick=()=>safe(()=>{
     if(!isCurrent(p))controller.editCourse(current.id,{commissionDirectoryPerson:{kind:p.kind,id:p.id}});
     picker.close();refresh();message("Bénéficiaire enregistré pour cette course.");
    });
    list.append(row);
   }
   if(!matches.length){const none=document.createElement("p");none.textContent="Aucun contact trouvé.";list.append(none);}
  };
  search.oninput=populate;picker.addEventListener("close",()=>picker.remove(),{once:true});
  picker.append(title,hint,search,list,close);document.body.append(picker);populate();picker.showModal();
  // La liste est utilisable tout de suite sans ouvrir le clavier.
  close.focus({preventScroll:true});
 });
 return button;
}
function commissionSmsUrl(phone,text){
 phone=String(phone||"").replace(/[\s().-]/g,"").replace(/^00/,"+");
 if(!/^\+?[0-9]{3,20}$/.test(phone))throw Error("Renseigne le téléphone du destinataire de la commission.");
 return "sms:"+phone+"?body="+encodeURIComponent(text);
}
// A draft is independent of the assignment SMS and kept during this app session.
const editedCommissionSms=new Map();
function currentCommissionRecipient(course,state){
 const driverId=course.ordererDriverId,contactId=course.commissionDirectoryContactId||(!course.orderer?course.contactId:null);
 const driver=driverId?state.drivers.find(row=>row.id===driverId):null;
 const contact=!driverId&&contactId?state.contacts.find(row=>row.id===contactId):null;
 const name=driver?.name||contact?.name||course.orderer||course.contactName||"";
 const phone=driver?.phone||contact?.phone||(!driverId&&!contactId&&course.orderer?course.ordererPhone:"")||"";
 return {name,phone,role:driver?"Chauffeur apporteur":contact&&contact.hotelId===course.hotelId?"Contact de l’hôtel":"Apporteur"};
}
function commissionSmsDraftBody(course){
 if(!canPrepareRideCommissionSms(course))return "";
 const core=window.TaxiCleanCore;
 const msg=core.commissionMessage({...course,contactName:course.contactName||"Bénéficiaire"});
 return msg?.channel==="sms"?msg.text:course.loadedAt?core.commissionSmsText(course):"";
}
function prepareCommissionAfterLoad(course){
 if(!canPrepareRideCommissionSms(course))return;
 let body;
 if(course.chargedByOtherAt){
  const panel=commissionSmsDraftPanel(course,()=>{});
  if(!panel)return;
  const dialog=document.createElement("dialog");dialog.className="card course-driver-picker";
  dialog.setAttribute("aria-label","SMS de commission");
  const close=document.createElement("button");close.type="button";close.textContent="Fermer";close.autofocus=true;
  close.onclick=()=>dialog.close();
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});
  dialog.append(panel,close);document.body.append(dialog);dialog.showModal();
  body=panel.querySelector("textarea");
 }else body=$("ride-commission-sms")?.querySelector("textarea");
 if(!body||course.commissionCents>0)return;
 body.focus();
 body.setSelectionRange(body.value.length,body.value.length);
 if(document.activeElement===body)window.TaxiCommissionKeyboard?.show?.();
}
function commissionSmsDraftPanel(course,refresh){
 if(!canPrepareRideCommissionSms(course))return null;
 const core=window.TaxiCleanCore;
 if((course.commissionMessagesSent||[]).includes(core.commissionMessageKey(course)))return null;
 const state=controller.snapshot(),recipient=currentCommissionRecipient(course,state),initial=commissionSmsDraftBody(course);
 const panel=document.createElement("fieldset"),legend=document.createElement("legend");
 panel.className="commission-sms-draft";panel.dataset.commissionSmsDraft=course.id;legend.textContent="SMS de commission";panel.append(legend);
 const to=document.createElement("p"),name=document.createElement("strong");
 name.textContent=recipient.name||"Aucun destinataire sélectionné";
 to.append(name,document.createElement("br"),document.createTextNode(recipient.name?[recipient.role,recipient.phone||"Numéro indisponible"].join(" · "):""));
 panel.append(to);
 if(canChooseCommissionRecipient(course))panel.append(commissionRecipientButton(course,refresh,true));
 if(!initial){
  const hint=document.createElement("p");hint.className="muted";hint.textContent="Renseigne le montant de la commission dans Planning → Modifier la course.";
  panel.append(hint);return panel;
 }
 const label=document.createElement("label"),body=document.createElement("textarea");
 label.className="field";label.textContent="Message";body.rows=2;body.maxLength=1000;
 const prior=editedCommissionSms.get(course.id);
 body.value=prior?.initial===initial?prior.text:initial;
 body.addEventListener("input",()=>{
  editedCommissionSms.delete(course.id);
  if(body.value!==initial)editedCommissionSms.set(course.id,{initial,text:body.value});
  if(editedCommissionSms.size>50)editedCommissionSms.delete(editedCommissionSms.keys().next().value);
  confirm.disabled=!recipient.phone||!body.value.trim();
 });
 label.append(body);
 const confirm=document.createElement("button");confirm.type="button";confirm.textContent="Confirmer et ouvrir Messages";
 confirm.disabled=!recipient.phone||!body.value.trim();
 confirm.onclick=()=>safe(()=>{
  const latest=controller.snapshot(),live=latest.courses.find(row=>row.id===course.id);
  if(!canPrepareRideCommissionSms(live)||(live.commissionMessagesSent||[]).includes(core.commissionMessageKey(live)))throw Error("Ce SMS de commission n’est plus disponible.");
  const current=currentCommissionRecipient(live,latest);
  if(current.name!==recipient.name||current.phone!==recipient.phone||core.commissionMessageKey(live)!==core.commissionMessageKey(course)||commissionSmsDraftBody(live)!==initial){
   refresh();throw Error("La commission ou son destinataire a changé. Vérifie le nouveau brouillon.");
  }
  const text=body.value;
  if(!text.trim()||text.length>1000)throw Error("Vérifie le texte du SMS.");
  if(typeof window.TaxiContacts?.open!=="function")throw Error("Le SMS est disponible sur Android.");
  window.TaxiContacts.open(commissionSmsUrl(current.phone,text));
 });
 panel.append(label,confirm);
 return panel;
}
function reservationClientNumber(course){
 if(course?.kind!=="reservation"||course.cancelledAt||course.closureType==="false"||course.status==="archived")return "";
 const number=String(course.phone||"").replace(/[\s().-]/g,"").replace(/^00/,"+");
 return /^\+?[0-9]{3,20}$/.test(number)?number:"";
}
function reservationClientCall(course){
 if(!reservationClientNumber(course))return null;
 const button=document.createElement("button");
 button.type="button";button.className="reservation-client-call";button.textContent="Appeler le client";
 button.onclick=()=>safe(()=>{
  const live=controller.snapshot().courses.find(c=>c.id===course.id),number=reservationClientNumber(live);
  if(!number)throw Error("Le numéro de téléphone du client n’est plus disponible.");
  if(typeof window.TaxiContacts?.open!=="function")throw Error("L’appel est disponible sur Android.");
  window.TaxiContacts.open("tel:"+number);
 });
 return button;
}
function pickupClientMessaging(course){
 if(course.direction!=="pickup"||course.unpaidExplicit||!reservationClientNumber(course))return null;
 const group=document.createElement("div");
 group.className="pickup-client-messaging";group.setAttribute("role","group");group.setAttribute("aria-label","Écrire au client");
 for(const [label,whatsapp] of [["WhatsApp",true],["SMS",false]]){
  const button=document.createElement("button");button.type="button";button.textContent=label;
  button.onclick=()=>safe(()=>{
   const live=controller.snapshot().courses.find(c=>c.id===course.id),number=reservationClientNumber(live);
   if(live?.direction!=="pickup"||live.unpaidExplicit||!number)throw Error("Le numéro du client n’est plus disponible.");
   if(typeof window.TaxiContacts?.open!=="function")throw Error("L’ouverture de la messagerie nécessite Android.");
   if(!whatsapp){window.TaxiContacts.open("sms:"+number);return;}
   const international=/^0[1-9][0-9]{7,8}$/.test(number)?"+32"+number.slice(1):number;
   if(!/^\+[1-9][0-9]{6,14}$/.test(international))throw Error("Indique l’indicatif du pays pour WhatsApp (ex. +32). Tu peux aussi choisir SMS.");
   window.TaxiContacts.open("https://wa.me/"+international.slice(1));
  });
  group.append(button);
 }
 return group;
}
function canShowWelcomeBoard(course){
 return !!course&&course.direction==="pickup"&&personalPickup(course)&&!course.cancelledAt&&!course.unpaidExplicit;
}
const welcomeBrandKey="mon-taxi-welcome-brands:v1";
const welcomeBrandPresets=[
 ["Baxter",/^(?:baxter(?: belgium| lessines| belgium lessines)?|boulevard rene branquart 80(?: 7860)? lessines(?: belgique)?)$/],
 ["DoubleTree by Hilton Brussels City",/^(?:double ?tree(?: by hilton)?(?: brussels city| brussels| bruxelles)?|rue gineste 3(?: 1210)? (?:bruxelles|saint josse ten noode)(?: belgique)?)$/],
 ["The Standard, Brussels",/^(?:the standard(?: brussels| bruxelles)?|(?:boulevard|bd) roi albert ii 30(?: 1000)? bruxelles(?: belgique)?)$/]
];
function welcomeBrandDestination(course){
 const core=window.TaxiCleanCore,to=String(course.to||"").trim(),ref=course.placeRefs?.to||"";
 if(!to)return null;
 const state=controller.snapshot(),name=core.locationKey(to);
 const matches=(state.savedPlaces||[]).filter(row=>{
  const labelMatches=[row.label,row.address,core.savedRoutingLabel(row)].some(value=>core.locationKey(value)===name);
  if(!ref)return labelMatches;
  const rowRef=core.savedRoutingRef(row,false);
  return labelMatches&&(!rowRef||rowRef===ref);
 });
 const row=matches.length===1?matches[0]:null;
 const identities=[row?.label,row?.address,to].map(core.locationKey);
 const preset=welcomeBrandPresets.find(([,pattern])=>identities.some(t=>pattern.test(t)));
 const key=row?"saved:"+row.id:ref?"ref:"+ref+":"+name:"name:"+name;
 return {key,to:row?.label||to,preset:preset?.[0]||""};
}
function welcomeBrands(){
 try{const rows=JSON.parse(localStorage.getItem(welcomeBrandKey)||"[]");return new Map(Array.isArray(rows)?rows:[]);}
 catch(_){return new Map();}
}
function cachedWelcomeLogo(value){return typeof value==="string"&&value.length<=280000&&/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(value)?value:"";}
async function prepareWelcomeLogo(file){
 if(!file||!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>8_000_000)throw Error("Choisis un PNG, JPEG ou WebP de moins de 8 Mo.");
 const bmp=await createImageBitmap(file);
 try{
  if(!bmp.width||!bmp.height)throw Error("Image illisible.");
  const ratio=Math.min(1,640/bmp.width,256/bmp.height),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bmp.width*ratio));canvas.height=Math.max(1,Math.round(bmp.height*ratio));
  canvas.getContext("2d").drawImage(bmp,0,0,canvas.width,canvas.height);
  const logo=cachedWelcomeLogo(canvas.toDataURL("image/webp",.9));
  if(!logo)throw Error("Cette image ne peut pas être enregistrée.");
  return logo;
 }finally{bmp.close();}
}
function openWelcomeBoard(course,trigger){
 const dialog=$("welcome-board"),form=$("welcome-board-form"),input=$("welcome-board-input"),surname=$("welcome-board-surname");
 const display=$("welcome-board-display"),area=$("welcome-board-area"),name=$("welcome-board-name");
 const back=$("welcome-board-return");
 if(dialog.open)return;
 const brand=welcomeBrandDestination(course),brandOptions=$("welcome-board-brand-options");
 const brandEnabled=$("welcome-board-brand-enabled"),brandConfig=$("welcome-board-brand-config");
 const brandLabel=$("welcome-board-brand-label"),brandFile=$("welcome-board-brand-file");
 const brandPreview=$("welcome-board-brand-preview"),brandMessage=$("welcome-board-brand-message");
 const brandSave=$("welcome-board-brand-save"),brandRemove=$("welcome-board-brand-remove");
 const brandDisplay=$("welcome-board-brand"),brandImage=$("welcome-board-brand-logo"),brandName=$("welcome-board-brand-name");
 let savedBrand=brand?welcomeBrands().get(brand.key):null;
 let logo="",pending=false,importSequence=0;
 const setImage=(element,value)=>{
  element.hidden=!value;
  if(value)element.src=value;else element.removeAttribute("src");
 };
 const resetBrandDraft=()=>{
  logo=cachedWelcomeLogo(savedBrand?.logo);
  brandLabel.value=savedBrand?.label||brand?.preset||"";
  brandFile.value="";setImage(brandPreview,logo);
  brandRemove.hidden=!savedBrand;
 };
 brandConfig.open=false;brandOptions.hidden=!brand;
 $("welcome-board-brand-destination").textContent=brand?.to||"";
 brandMessage.textContent="";resetBrandDraft();
 brandEnabled.checked=!!(brandLabel.value||logo);brandSave.disabled=false;
 brandImage.onerror=()=>{
  if(brandImage.hidden)return;
  setImage(brandImage,"");brandName.hidden=!brandName.textContent;
  brandDisplay.hidden=brandName.hidden;
 };
 brandFile.onchange=async()=>{
  if(!brandFile.files[0])return;
  const sequence=++importSequence;
  pending=true;brandSave.disabled=true;brandMessage.textContent="Préparation de l’image…";
  try{
   const result=await prepareWelcomeLogo(brandFile.files[0]);
   if(sequence!==importSequence||!dialog.open)return;
   logo=result;setImage(brandPreview,logo);brandEnabled.checked=true;
   brandMessage.textContent="Image prête. Mémorise-la pour la retrouver au prochain pick-up.";
  }catch(_){
   if(sequence===importSequence&&dialog.open)brandMessage.textContent="Image illisible. Choisis un PNG, JPEG ou WebP de moins de 8 Mo.";
  }finally{
   if(sequence===importSequence){pending=false;brandSave.disabled=false;if(dialog.open)brandFile.value="";}
  }
 };
 brandLabel.oninput=()=>{if(brandLabel.value.trim())brandEnabled.checked=true;};
 const storeBrand=value=>{
  if(!brand||!liveCourseIsEligible()||pending)return;
  try{
   const rows=welcomeBrands();
   if(value){
    if(!rows.has(brand.key)&&rows.size>=40)throw Error("Limite de 40 destinations avec logo ou nom.");
    rows.set(brand.key,value);
   }else rows.delete(brand.key);
   localStorage.setItem(welcomeBrandKey,JSON.stringify([...rows]));
   savedBrand=value;resetBrandDraft();brandEnabled.checked=!!(brandLabel.value||logo);
   brandMessage.textContent=value?"Mémorisé pour cette destination, sur ce téléphone.":"Personnalisation retirée.";
  }catch(err){brandMessage.textContent=err.message?.startsWith("Limite")?err.message:"Pas assez d’espace pour enregistrer ce logo.";}
 };
 brandSave.onclick=()=>{
  const label=brandLabel.value.trim();
  if(!label&&!logo){brandMessage.textContent="Ajoute un nom d’établissement ou un logo.";return;}
  storeBrand({label,logo});
 };
 brandRemove.onclick=()=>storeBrand(null);
 const raw=String(course.client||"").trim();
 const prefilled=raw.split(raw.includes("\n")?/\r?\n/:/\s+/u);
 input.value=(prefilled.shift()||"").trim();surname.value=prefilled.join(" ").trim();input.setCustomValidity("");
 const liveCourseIsEligible=()=>!$("ride").hidden&&selected===course.id&&canShowWelcomeBoard(current());
 const setAwake=()=>window.TaxiWelcomeBoard?.keepScreenOn?.(dialog.open&&!display.hidden&&!document.hidden);
 const fit=()=>{
  if(display.hidden||!area.clientWidth||!area.clientHeight)return;
  if(!brandDisplay.hidden&&!brandName.hidden){
   let low=9,high=Math.min(48,Math.max(18,Math.round(area.clientWidth*.055)));
   while(low<high){
    const size=Math.ceil((low+high)/2);brandName.style.fontSize=size+"px";
    if(brandName.scrollWidth<=brandName.clientWidth)low=size;
    else high=size-1;
   }
   brandName.style.fontSize=low+"px";
  }
  const longestLine=Math.max(...name.textContent.split("\n").map(line=>Array.from(line).length));
  let min=3,max=Math.min(250,Math.max(34,Math.round(area.clientWidth*(longestLine<=12?.27:.18))));
  while(min<max){
   const size=Math.ceil((min+max)/2);name.style.fontSize=size+"px";
   if(name.scrollWidth<=area.clientWidth&&name.getBoundingClientRect().height<=area.getBoundingClientRect().height-1)min=size;
   else max=size-1;
  }
  name.style.fontSize=min+"px";
 };
 const observer=new ResizeObserver(fit);observer.observe(area);
 const lifecycle=new AbortController(),options={signal:lifecycle.signal};
 document.addEventListener("visibilitychange",setAwake,options);
 window.addEventListener("taxi-native-resume",setAwake,options);
 dialog.addEventListener("close",()=>{
  lifecycle.abort();observer.disconnect();
  display.hidden=true;form.hidden=false;dialog.removeAttribute("data-display");
  name.textContent="";input.value="";surname.value="";setAwake();
  ++importSequence;brandFile.value="";setImage(brandImage,"");setImage(brandPreview,"");
  brandDisplay.hidden=true;brandName.textContent="";
  if(trigger.isConnected)trigger.focus({preventScroll:true});
 },{once:true});
 $("welcome-board-cancel").onclick=back.onclick=()=>dialog.close();
 input.oninput=surname.oninput=()=>input.setCustomValidity("");
 form.onsubmit=event=>{
  event.preventDefault();
  if(!liveCourseIsEligible()){dialog.close();return;}
  if(pending){brandMessage.textContent="Attends que l’image soit prête.";return;}
  const value=[input.value,surname.value].map(line=>line.trim().replace(/\s+/gu," ")).filter(Boolean).join("\n");
  if(!value){input.setCustomValidity("Saisis le nom à afficher.");input.reportValidity();return;}
  const displayLogo=brandEnabled.checked?logo:"";
  const displayLabel=brandEnabled.checked?brandLabel.value.trim():"";
  setImage(brandImage,displayLogo);brandImage.alt=displayLogo?(displayLabel||brand?.to||"Logo de la destination"):"";
  brandName.textContent=displayLabel;brandName.title=displayLabel;brandName.hidden=!!displayLogo||!displayLabel;
  brandDisplay.hidden=!(displayLabel||displayLogo);
  document.activeElement?.blur();name.textContent=value;form.hidden=true;display.hidden=false;
  dialog.setAttribute("data-display","");fit();setAwake();back.focus({preventScroll:true});
 };
 dialog.showModal();
}
const planningWeekday=new Intl.DateTimeFormat("fr-BE",{weekday:"long",timeZone:"UTC"});
function planningDayText(date,today){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||""))return "Date à préciser";
 const at=new Date(date+"T12:00:00Z");
 if(!Number.isFinite(at.getTime()))return "Date à préciser";
 const numeric=date.split("-").reverse().join("/");
 if(date===today)return "Aujourd’hui · "+numeric;
 const weekday=planningWeekday.format(at),day=weekday[0].toLocaleUpperCase("fr-BE")+weekday.slice(1);
 const tomorrow=new Date(today+"T12:00:00Z");tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
 return (Number.isFinite(tomorrow.getTime())&&date===tomorrow.toISOString().slice(0,10)?"Demain · ":"")+day+" · "+numeric;
}
function appendNonCompletionActions(container,c,fromRide=false){
 if(!controller.canCancelCourse(c.id))return;
 const stillOpen=()=>!fromRide||(!$("ride").hidden&&selected===c.id);
 const finish=messageText=>{
  if(selected===c.id)selected=null;
  if(fromRide)show("planning");else renderLists();
  renderCashTotals();message(messageText);
 };
 const cancelRide=document.createElement("button");cancelRide.type="button";cancelRide.className="danger-action";cancelRide.textContent="Annuler cette course";
 cancelRide.onclick=()=>safe(()=>{
  if(!stillOpen()||!confirm("Annuler et conserver la course dans l’historique ?"))return;
  controller.cancelCourse(c.id);finish("Course annulée et conservée dans l’historique.");
 });
 container.append(cancelRide);
 if(!controller.canMarkFalseCourse(c.id))return;
 const falseRide=document.createElement("button");falseRide.type="button";falseRide.textContent="Fausse course";
 const form=document.createElement("form");form.hidden=true;
 const label=document.createElement("label");label.className="field";label.textContent="Motif de la fausse course (facultatif)";
 const reason=document.createElement("textarea");reason.maxLength=500;label.append(reason);
 const confirmFalse=document.createElement("button");confirmFalse.type="submit";confirmFalse.textContent="Enregistrer comme fausse course";
 const stop=document.createElement("button");stop.type="button";stop.textContent="Retour";
 form.append(label,confirmFalse,stop);container.append(falseRide,form);
 falseRide.onclick=()=>{form.hidden=false;falseRide.hidden=true;reason.focus();};
 stop.onclick=()=>{form.hidden=true;falseRide.hidden=false;falseRide.focus();};
 form.onsubmit=e=>{e.preventDefault();safe(()=>{
  if(!stillOpen())return;
  controller.markFalseCourse(c.id,reason.value);finish("Fausse course archivée sans encaissement.");
 });};
}
function card(c,archived=false,planningDate=null){
 const box=document.createElement("article");box.className="card";box.dataset.courseCard=c.id;
 const compact=!archived&&c.kind==="reservation"&&c.status==="planned";
 if(planningDate&&c.date===planningDate)box.dataset.planningToday="";
 const schedule=planningDate?document.createElement(c.date?"time":"span"):null;
 if(schedule){
  schedule.className="course-card-schedule";
  schedule.textContent=planningDayText(c.date,planningDate);
  if(c.date)schedule.dateTime=c.date;
 }
 const assigned=planningDate&&c.status==="planned"&&!c.cancelledAt&&!c.chargedByOtherAt&&c.driverIsMe===false&&c.driverId;
 const assignment=assigned?document.createElement("p"):null;
 if(assignment){
  box.dataset.planningAssigned="";
  assignment.className="course-assignment-alert";
  const label=document.createElement("strong");label.textContent="Attribué à "+(c.driverName||"un chauffeur");
  const hint=document.createElement("small");hint.textContent="Chargement à confirmer";
  assignment.append(label,hint);
 }
 // Semantic category palette is defined in CSS for light/dark readability.
 if(["reservation","direct","free"].includes(c.kind))box.dataset.courseKind=c.kind;
 const kindLabel=document.createElement("span");
 kindLabel.className="course-card-kind";
 kindLabel.textContent=({reservation:"Réservation",direct:"Course directe",free:"Course immédiate"})[c.kind]||"Course";
 const courseName=(c.client||(c.kind==="free"?"Course immédiate":"Course sans nom"))+(c.room?" · Chambre "+c.room:"");
 const h=document.createElement("h3");h.className="course-card-time";h.textContent=c.kind==="direct"&&!c.directScheduled?"Direct":(c.time||"—");
 if(!archived&&/^([01]\d|2[0-3]):[0-5]\d$/.test(h.textContent))h.dataset.planningHour="";
 const p=document.createElement("p");p.className="course-card-route";
 const origin=document.createElement("span"),destination=document.createElement("span");
 origin.className="course-card-origin";
 origin.textContent=(c.from||c.hotelName||"Départ à préciser")+(archived&&c.room?" · Ch. "+c.room:"");
 destination.className="course-card-destination";destination.textContent=c.to||"Destination à préciser";
 p.append(origin,destination);
 const roomLabel=c.room?"Chambre "+c.room:"";
 const room=roomLabel?document.createElement("strong"):null;
 if(room){room.className="course-card-room";room.textContent=roomLabel;}
 if(!compact&&c.stops?.length){const stops=document.createElement("span");stops.className="course-card-meta";stops.textContent=c.stops.length+" arrêt"+(c.stops.length>1?"s":"");p.append(stops);}
 const person=document.createElement("p");person.className="course-card-person";person.textContent=c.client||"";
 person.hidden=!c.client;
 const phone=document.createElement("p");phone.className="course-card-phone";phone.textContent=c.phone||"";phone.hidden=!c.phone;
 const detail=document.createElement("p");detail.className="course-card-meta";
 detail.textContent=[c.kind==="reservation"?"Course à venir":c.kind==="free"?"Immédiate":"Course directe",c.direction==="pickup"?"Pick-up":c.direction==="dropoff"?"Dépose":"",archived&&c.date?c.date.split("-").reverse().join("/"):"",c.closureType==="false"?"Fausse course"+(c.nonCompletionReason?" · "+c.nonCompletionReason:""):c.cancelledAt?"Annulée":c.chargedByOtherAt?"Chargé par "+c.driverName:c.unpaidExplicit&&c.status==="payment_pending"?"Clôturée · Paiement à vérifier":c.unpaidExplicit&&c.status==="awaiting_payment"?"Clôturée sans encaissement":labels[c.status]].filter(Boolean).join(" · ");
 const menu=document.createElement("details"),more=document.createElement("summary");
 more.textContent="Action";more.setAttribute("aria-label","Actions pour "+courseName);
 const activeRide=c.status!=="payment_pending"&&!c.refundPending;
 const remove=document.createElement("button");remove.type="button";remove.className="danger-action";remove.textContent="Supprimer cette course";
 const deleteRide=()=>{
  controller.removeCourse(c.id);
  if(selected===c.id)selected=null;
  renderLists();renderCashTotals();message("Course placée dans la corbeille pour 30 jours.");
 };
 menu.append(more);
 if(archived&&controller.canReopenCourse(c.id)){
  const reopen=document.createElement("button");reopen.type="button";reopen.textContent="Remettre au planning";
  reopen.onclick=()=>safe(()=>{
   controller.reopenCourse(c.id);
   if(selected===c.id)selected=null;
   renderLists();renderCashTotals();show("planning");
   message("Course remise au planning.");
  });
  menu.append(reopen);
 }
 let assign;
 if(!archived&&!c.cancelledAt&&c.status==="planned"){
  assign=document.createElement("button");assign.type="button";assign.className="course-assign-driver";assign.textContent="Attribuer à un chauffeur";
  const chooser=document.createElement("dialog");chooser.className="card course-driver-picker";
  chooser.setAttribute("aria-label","Choisir un chauffeur");
  assign.setAttribute("aria-haspopup","dialog");
  const vehicleNeeded=c.vehicle==="van"||c.vehicleType==="van";
  const categoryLabel=document.createElement("label");categoryLabel.className="field";categoryLabel.textContent="Catégorie de chauffeur";
  const filter=document.createElement("select");filter.className="course-driver-filter";
  for(const [value,label] of [["all","Tous"],["car","Voiture normale"],["van","Van"],["day","Jour"],["night","Nuit"]]){
   filter.add(new Option(label,value));
  }
  categoryLabel.append(filter);
  const compatibility=document.createElement("p");compatibility.className="muted";
  compatibility.textContent="Cette course nécessite un chauffeur Van.";
  const search=chauffeurSearch(()=>populate());
  const choices=document.createElement("div");choices.className="actions";
  const populate=()=>{
   choices.replaceChildren();
   compatibility.hidden=!vehicleNeeded;
   const choose=(id,label,disabled=false,service)=>{
    const button=document.createElement("button");button.type="button";button.textContent=label;button.disabled=disabled;
    if(service){
     button.dataset.driverService=service.category;
     const {day,night}=service.availability;
     const shift=document.createElement("span");
     shift.className="driver-choice-shift";
     shift.dataset.driverPeriod=day&&night?"both":day?"day":"night";
     shift.textContent=day&&night?"Jour et nuit":day?"Jour":"Nuit";
     shift.setAttribute("aria-hidden","true");
     button.setAttribute("aria-description",shift.textContent);
     button.append(shift);
    }
    button.onclick=()=>safe(()=>{
     const driver=id?controller.snapshot().drivers.find(row=>row.id===id):null;
     const updated=controller.assignDriver(c.id,id);
     chooser.close();renderLists();
     if(!id||updated.commissionPaidOnSite){message(updated.commissionPaidOnSite?"Chauffeur attribué · commission payée sur place.":"Chauffeur attribué.");return;}
     const opened=openDriverAssignmentSms(updated,driver);
     message(opened?"Chauffeur attribué. SMS à envoyer manuellement.":"Chauffeur attribué. SMS indisponible sur cet appareil ou numéro manquant.");
    });choices.append(button);
   };
   choose("","Moi"+(!c.driverId?" · actuel":""));
   for(const driver of controller.snapshot().drivers){
    if(!directorySearchMatch(driver,search.value))continue;
    const service=driverService(driver);
    const matches=filter.value==="all"||(filter.value==="day"||filter.value==="night"?service.availability[filter.value]:service.category===filter.value);
    if(!matches)continue;
    const van=service.category==="van";
    choose(driver.id,driver.name+" · "+driverVehicleLabels[service.category]+(driver.id===c.driverId?" · actuel":""),vehicleNeeded&&!van,service);
   }
  };
  const close=document.createElement("button");close.type="button";close.textContent="Annuler l’attribution";
  close.onclick=()=>chooser.close();
  assign.onclick=()=>{filter.value="all";search.value="";populate();chooser.showModal();};
  filter.onchange=populate;search.oninput=populate;
  chooser.append(categoryLabel,compatibility,search,choices,close);box.append(chooser);
 }
 if(activeRide){
  // Une confirmation locale et visible, sans dépendre d’une boîte JavaScript Android.
  const review=document.createElement("div");review.className="actions";review.hidden=true;
  const label=document.createElement("p");label.textContent="Supprimer la course « "+courseName+" » "+(archived?"de l’historique"+(c.payment?" et son encaissement des comptes locaux":""):"du planning")+" ? Elle sera récupérable dans la corbeille pendant 30 jours.";
  const yes=document.createElement("button");yes.type="button";yes.className="danger-action";yes.textContent="Confirmer la suppression";
  const no=document.createElement("button");no.type="button";no.textContent="Garder la course";
  const reset=()=>{review.hidden=true;remove.hidden=false;};
  review.append(label,yes,no);menu.append(remove,review);
  remove.onclick=()=>{remove.hidden=true;review.hidden=false;yes.focus();};
  yes.onclick=()=>safe(()=>{deleteRide();});no.onclick=()=>{reset();remove.focus();};
  menu.addEventListener("toggle",()=>{if(!menu.open)reset();});
 }else if(c.status==="payment_pending"&&!c.refundPending&&!c.unpaidExplicit){
  const verify=document.createElement("button");verify.type="button";verify.textContent="Vérifier le paiement avant suppression";
  verify.onclick=()=>safe(()=>{selected=c.id;tipDraft=null;show("sumup");recoverSumUp();});menu.append(verify);
  remove.textContent="Supprimer la course encaissée hors application";
  const review=document.createElement("div");review.className="actions";review.hidden=true;
  const warning=document.createElement("p");warning.textContent="À utiliser uniquement si le paiement a déjà été encaissé dans SumUp sur un autre appareil. Cette suppression retire la course des comptes locaux, ne rembourse pas SumUp et conserve une trace dans la corbeille 30 jours.";
  const reference=document.createElement("input");reference.type="text";reference.placeholder="Code transaction SumUp (T...)";reference.setAttribute("aria-label","Référence du paiement externe SumUp");
  const check=document.createElement("label");const confirmed=document.createElement("input");confirmed.type="checkbox";check.append(confirmed,document.createTextNode(" Je confirme avoir vérifié le paiement dans SumUp et souhaite supprimer cette course."));
  const yes=document.createElement("button");yes.type="button";yes.className="danger-action";yes.textContent="Supprimer cette course sans remboursement";
  const no=document.createElement("button");no.type="button";no.textContent="Conserver la course";
  review.append(warning,reference,check,yes,no);menu.append(remove,review);
  remove.onclick=()=>{remove.hidden=true;review.hidden=false;reference.focus();};
  no.onclick=()=>{review.hidden=true;remove.hidden=false;};
  yes.onclick=()=>safe(()=>{
   if(!confirmed.checked)throw Error("Confirme d'abord le paiement externe.");
   controller.removeExternallyPaidPendingCourse(c.id,reference.value);
   if(selected===c.id)selected=null;
   renderLists();renderCashTotals();show("planning");message("Course supprimée des comptes locaux et placée en corbeille. Paiement SumUp inchangé.");
  });
  menu.addEventListener("toggle",()=>{if(!menu.open){review.hidden=true;remove.hidden=false;}});
 }else{
  remove.textContent=c.refundPending?"Remboursement à vérifier avant suppression":"Vérifier le paiement avant suppression";
  remove.className="";
  remove.hidden=true;
  remove.onclick=()=>safe(()=>{if(c.status==="payment_pending"){selected=c.id;tipDraft=null;show("sumup");recoverSumUp();}else message("Vérifie le remboursement dans cette course avant la suppression.",true);});
 }

 if(!archived)appendNonCompletionActions(menu,c);

 if(!c.refundPending&&["planned","loaded","in_progress","awaiting_payment","payment_pending","archived"].includes(c.status)){
  const edit=document.createElement("button");edit.type="button";edit.textContent="Modifier";
  const panel=document.createElement("form");panel.hidden=true;
  let commissionTimeEdited=false;
  for(const [key,label,type] of [["client","Client","text"],["room","Chambre","text"],["phone","Téléphone","tel"],["from","Départ","text"],["to","Destination","text"],["date","Date","date"],["time","Heure","time"]]){
   const wrapper=document.createElement("label");wrapper.className="field";wrapper.textContent=label;
   const input=document.createElement("input");input.name=key;input.type=type;input.defaultValue=c[key]||"";input.value=input.defaultValue;input.maxLength=250;
   if(!["free","reservation"].includes(c.kind)&&["from","to"].includes(key))input.required=true;
   wrapper.append(input);panel.append(wrapper);
   if(key==="room")input.inputMode="numeric";
   if(key==="time"&&c.kind==="direct")input.addEventListener("input",()=>{commissionTimeEdited=true;});
   if(key==="from"||key==="to"){attachAddressSuggestions(input);setFieldPlaceRef(input,c.placeRefs?.[key]);}
  }
  {const wrapper=document.createElement("label");wrapper.className="field";wrapper.textContent="Prix fixe (€) — facultatif";const input=document.createElement("input");input.type="text";input.name="fixedPrice";input.inputMode="decimal";input.value=c.fixedPriceCents?(c.fixedPriceCents/100).toFixed(2).replace(".",","):"";input.defaultValue=input.value;wrapper.append(input);panel.append(wrapper);}
  {const wrapper=document.createElement("label");wrapper.className="field";wrapper.textContent="Remarques / infos complémentaires";const input=document.createElement("textarea");input.name="notes";input.maxLength=500;input.rows=2;input.value=c.notes||"";input.defaultValue=input.value;wrapper.append(input);panel.append(wrapper);}
  {const wrapper=document.createElement("label");wrapper.className="field";wrapper.textContent="Commission (€ entiers)";const input=document.createElement("input");input.name="commissionEuros";input.type="text";input.inputMode="numeric";input.pattern="[0-9]{0,9}";input.value=c.commissionCents?String(c.commissionCents/100):"";input.defaultValue=input.value;wrapper.append(input);panel.append(wrapper);}
  if(c.status==="planned"){
   const label=document.createElement("label");label.className="field";label.textContent="Chauffeur";
   const select=document.createElement("select");select.name="driverId";
   const drivers=controller.snapshot().drivers;
   if(c.driverId&&!drivers.some(d=>d.id===c.driverId))drivers.push({id:c.driverId,name:c.driverName||"Chauffeur de la course"});
   selectOptions(select,drivers,"Moi",c.driverId||"");
   for(const option of select.options)option.defaultSelected=option.selected;
   label.append(select);panel.append(label);attachChauffeurSearch(select,"Moi");
  }
  if(["reservation","direct"].includes(c.kind)&&c.status!=="payment_pending"){
   for(const [name,title,options] of [
    ["direction","Type de course",[["À préciser",""],["Dépose","dropoff"],["Pick-up","pickup"]]],
    ["vehicle","Véhicule",[["À préciser",""],["Voiture","car"],["Van","van"]]]
   ]){
    const wrapper=document.createElement("label");wrapper.className="field";wrapper.textContent=title;
    const select=document.createElement("select");select.name=name;
    const value=c[name]||"";
    for(const [label,key] of options)select.append(new Option(label,key,key===value,key===value));
    wrapper.append(select);panel.append(wrapper);
   }
   const paymentLabel=document.createElement("label");paymentLabel.className="commission-on-site";
   const payment=document.createElement("input");payment.type="checkbox";payment.name="commissionPayment";
   payment.value="on-site";payment.defaultChecked=!!c.commissionPaidOnSite;
   paymentLabel.append(payment," Payé directement");panel.append(paymentLabel);
   if(!c.doubleTreeCommissionPot)for(const [name,title,type,maxLength] of [["orderer","Autre donneur d’ordre","text",160],["ordererPhone","Téléphone de l’autre donneur d’ordre","tel",40]]){
    const wrapper=document.createElement("label");wrapper.className="field";wrapper.textContent=title;
    const input=document.createElement("input");input.name=name;input.type=type;input.maxLength=maxLength;input.defaultValue=c[name]||"";
    wrapper.append(input);panel.append(wrapper);
   }
   if(c.closureType!=="false"&&!c.doubleTreeCommissionPot){
    const label=document.createElement("label");label.textContent="Apporteur du répertoire";label.className="field";
    const select=document.createElement("select");select.name="ordererDriverId";label.append(select);panel.append(label);
    const drivers=controller.snapshot().drivers;
    if(c.ordererDriverId&&!drivers.some(d=>d.id===c.ordererDriverId))drivers.push({id:c.ordererDriverId,name:c.orderer,phone:c.ordererPhone});
    selectOptions(select,drivers,"Contact hôtel / saisie libre",c.ordererDriverId||"");
    for(const option of select.options)option.defaultSelected=option.selected;
    bindApporteur(select,panel.elements.orderer,panel.elements.ordererPhone);
    panel.elements.orderer.readOnly=panel.elements.ordererPhone.readOnly=!!select.value;
    attachChauffeurSearch(select,"Contact hôtel / saisie libre");
   }
  }
  if(c.hotelId&&!c.doubleTreeCommissionPot){const wrapper=document.createElement("label");wrapper.className="field";wrapper.textContent=c.kind==="reservation"?"Contact de l’hôtel":"Bénéficiaire de la commission";const sel=document.createElement("select");sel.name="commissionContactId";const contacts=controller.snapshot().contacts.filter(x=>x.hotelId===c.hotelId);if(c.contactId&&!contacts.some(x=>x.id===c.contactId))contacts.push({id:c.contactId,name:(c.contactName||"Ancien contact")+" (supprimé)"});selectOptions(sel,contacts,"Sans bénéficiaire",c.contactId||"");wrapper.append(sel);panel.append(wrapper);}
  const save=document.createElement("button");save.type="submit";save.textContent="Enregistrer les modifications";
  const cancel=document.createElement("button");cancel.type="button";cancel.className="danger-action";cancel.textContent="Annuler les modifications";
  const commission=document.createElement("button");
  commission.type="button";
  commission.textContent=c.commissionCents?"Modifier la commission ("+euros(c.commissionCents)+")":"Ajouter une commission";
  commission.onclick=()=>{panel.hidden=false;edit.hidden=true;panel.elements.commissionEuros.focus();};
  const pending=c.status==="payment_pending";
  if(pending){
   for(const name of ["fixedPrice","commissionEuros","commissionContactId"])panel.elements[name]?.closest("label")?.remove();
  }
  if(c.closureType==="false"){for(const name of ["commissionEuros","commissionContactId"])panel.elements[name]?.closest("label")?.remove();}
  panel.append(save,cancel);menu.append(edit);if(!pending&&c.closureType!=="false")menu.append(commission);menu.append(panel);
  edit.addEventListener("click",()=>{panel.hidden=false;edit.hidden=true;});
  cancel.addEventListener("click",()=>{panel.reset();commissionTimeEdited=false;restoreFormPlaceRefs(panel,c.placeRefs);panel.hidden=true;edit.hidden=false;});
  panel.addEventListener("submit",e=>{e.preventDefault();safe(()=>{
   if(!panel.reportValidity())return;
   const patch=Object.fromEntries(new FormData(panel));
   if(commissionTimeEdited)patch.commissionTimeEdited=true;
   if(panel.elements.commissionPayment&&!panel.elements.commissionPayment.checked)patch.commissionPayment="";
   if(!pending)patch.fixedPriceCents=entryCents(panel.elements.fixedPrice.value);
   patch.placeRefs={from:fieldPlaceRef(panel.elements.from),to:fieldPlaceRef(panel.elements.to)};
   controller.editCourse(c.id,patch);
   renderLists();renderCashTotals();message("Course modifiée.");
  });});
 }
 if(!activeRide&&!remove.parentNode)menu.append(remove);
 const heading=document.createElement("div");heading.style.cssText="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:start";
 h.style.overflowWrap="anywhere";more.style.cssText="min-width:48px;min-height:48px;display:grid;place-items:center;cursor:pointer";
 remove.style.width="100%";
 const alerts=courseAlerts(c);
 if(archived||compact){
  heading.append(h,menu);box.append(heading,p);
 }else{
  heading.className="planning-card-heading";
  heading.removeAttribute("style");
  if(schedule)box.append(schedule);
  heading.append(kindLabel,h,p,menu);box.append(heading);
  if(assignment)box.append(assignment);
  if(room)box.append(room);
 }
 const quickActions=document.createElement("div");
 quickActions.className="planning-quick-actions";quickActions.setAttribute("role","group");quickActions.setAttribute("aria-label","Actions principales de la course");
 if(!archived)box.append(quickActions);
 box.append(person,phone);
 const callClient=!archived&&reservationClientCall(c);if(callClient)box.append(callClient);
 const clientMessaging=!archived&&pickupClientMessaging(c);if(clientMessaging)box.append(clientMessaging);
 if(!compact||c.fixedPriceCents>0)box.append(alerts);
 box.append(detail);
 const doubleTreeControl=doubleTreePotControl(c,archived?"archive":"planning",pot=>{
  renderLists();
  const currentControl=[...$("course-list").querySelectorAll("[data-doubletree-commission-course]")].find(node=>node.dataset.doubletreeCommissionCourse===c.id);
  const expanded=currentControl?.closest("details");
  if(expanded)expanded.open=true;
  currentControl?.querySelector('input[value="'+pot+'"]')?.focus({preventScroll:true});
 });
 const draftPanel=!archived?commissionSmsDraftPanel(c,()=>{
  renderLists();
  const next=[...$("course-list").querySelectorAll("[data-commission-sms-draft]")].find(node=>node.dataset.commissionSmsDraft===c.id);
  const expanded=next?.closest("details");if(expanded)expanded.open=true;
  next?.querySelector("[data-commission-recipient]")?.focus({preventScroll:true});
 }):null;
 if(doubleTreeControl){
  // The compact booking card moves box contents into its expanded view.
  if(!archived&&c.kind==="direct"&&c.status==="planned")quickActions.after(doubleTreeControl);
  else if(compact||archived)box.append(doubleTreeControl);
  else menu.append(doubleTreeControl);
 }else if(draftPanel)box.append(draftPanel);
 else if(canChooseCommissionRecipient(c))box.append(commissionRecipientButton(c,renderLists));
 if(!archived&&!c.cancelledAt&&!c.unpaidExplicit&&((c.status==="planned"&&c.from&&!personalPickup(c))||(c.status==="in_progress"&&target(c)))){
  const waze=document.createElement("button");waze.type="button";waze.className="planning-waze";
  waze.textContent=c.status==="planned"?"↗ Charger · Waze":"↗ Waze · Continuer";
  waze.dataset.planningWaze=c.id;
  waze.onclick=()=>safe(()=>{const latest=controller.snapshot().courses.find(x=>x.id===c.id);if(latest)launchWaze(latest);});
  box.append(waze);
 }
 if(archived)menu.addEventListener("toggle",()=>{heading.style.gridTemplateColumns=menu.open?"minmax(0,1fr)":"minmax(0,1fr) auto";});
 remove.style.marginTop="8px";
 if(c.startedAt||c.finishedAt){const times=document.createElement("p");times.className="muted";const format=t=>t?new Date(t).toLocaleString("fr-BE",{timeZone:"Europe/Brussels",dateStyle:"short",timeStyle:"short"}):"—";times.textContent="Début : "+format(c.startedAt)+" · Fin : "+format(c.finishedAt);box.append(times);}
 if(c.driverName&&c.driverIsMe===false){const a=document.createElement("p");a.className="course-card-meta";a.textContent="Chauffeur : "+c.driverName;box.append(a);}
 if(isStandardHotel(c)&&!hasDirectoryCommissionOverride(c)&&c.contactId&&c.closureType!=="false"){
  const contactButton=document.createElement("button");contactButton.type="button";
  contactButton.textContent="WhatsApp · Contact hôtel";
  contactButton.onclick=()=>safe(()=>openStandardHotelWhatsApp(c,controller.snapshot()));
  box.append(contactButton);
 }
 if(archived||usesCommissionSms(c)){
  const msg=window.TaxiCleanCore.commissionMessage(c),sent=c.commissionMessagesSent||[];
  const smsRecipients=usesCommissionSms(c)&&(!msg||msg.channel==="sms")?commissionSmsRecipients(c,controller.snapshot()):[];
  // Les commissions DoubleTree attribuées à une caisse gardent leur circuit interne.
  const unassigned=!msg&&!c.contactId&&!c.orderer&&!c.contactName&&smsRecipients.length>0;
  const messages=[...(c.commissionCorrections||[]),
   ...(msg?[{...msg,id:c.contactId,name:c.orderer||c.contactName,key:window.TaxiCleanCore.commissionMessageKey(c)}]:
    unassigned?[{channel:"sms",name:"Choisir un destinataire",key:null}]:[])];
  for(const item of messages){
   if(item.channel==="whatsapp"||(draftPanel&&!item.key?.startsWith("correction:")))continue;
   const delivered=sent.includes(item.key),correction=item.key?.startsWith("correction:");
   const line=document.createElement("p");
   line.textContent=(correction?"Rectificatif · ":"Commission · ")+item.name
    +(delivered?" · Envoi confirmé":usesCommissionSms(c)?" · À envoyer":" · Suivi interne");
   box.append(line);
   if(delivered||!usesCommissionSms(c))continue;
   const send=document.createElement("button");send.type="button";send.textContent="Préparer le SMS de commission";
   send.onclick=()=>safe(()=>{
    const contact=controller.snapshot().contacts.find(x=>x.id===item.id);
    if(typeof window.TaxiContacts?.open!=="function")throw Error("Envoi disponible sur Android.");
    if(correction){
     window.TaxiContacts.open(commissionSmsUrl(item.phone||contact?.phone,item.text));
    }else{
     const prepare=recipient=>{
      const url=commissionSmsUrl(recipient.phone,recipient.message.text);
      if(recipient.patch)controller.editCourse(c.id,recipient.patch);
      window.TaxiContacts.open(url);
      if(recipient.patch)renderLists();
     };
     if(smsRecipients.length===1){prepare(smsRecipients[0]);return;}
     if(!smsRecipients.length)throw Error("Renseigne le destinataire de la commission.");
     const picker=document.createElement("dialog");picker.className="card course-driver-picker";
     picker.setAttribute("aria-label","Destinataire du SMS de commission");
     const title=document.createElement("h3");title.textContent="À qui envoyer la commission ?";
     const choices=document.createElement("div");choices.className="actions";
     for(const recipient of smsRecipients){
      const choice=document.createElement("button");choice.type="button";choice.textContent=recipient.name+(recipient.phone?" · "+recipient.phone:"");
      choice.onclick=()=>safe(()=>{prepare(recipient);picker.close();});
      choices.append(choice);
     }
     const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Annuler";
     cancel.onclick=()=>picker.close();
     picker.addEventListener("close",()=>picker.remove(),{once:true});
     picker.append(title,choices,cancel);box.append(picker);picker.showModal();
    }
   });
   box.append(send);
  }
 }
 if(archived&&c.status==="archived"&&c.payment){
  if(["cash","sumup"].includes(c.payment.method)){const receipt=document.createElement("button");receipt.type="button";receipt.textContent=c.cashCorrections?.length?"Justificatif de paiement initial":"Justificatif de paiement";receipt.dataset.receiptCourse=c.id;box.append(receipt);}
  const actual=window.TaxiCleanCore.cashActual(c),editableCash=c.payment.method==="cash"&&!c.refund&&!c.refundPending&&!c.cancelledAt;
  const pay=document.createElement(editableCash?"button":"p");if(editableCash){pay.type="button";pay.setAttribute("aria-label","Corriger le montant encaissé en espèces");}
  pay.textContent=(c.payment.method==="cash"?"Espèces":"Carte")+" · "+euros(actual.amountCents);if(c.payment.paidAt)pay.textContent+=" · Encaissée le "+new Date(c.payment.paidAt).toLocaleString("fr-BE",{timeZone:"Europe/Brussels",dateStyle:"short",timeStyle:"short"});
  box.append(pay);
  if(c.cashCorrections?.length){
   const history=document.createElement("details");const title=document.createElement("summary");title.textContent="Corrections espèces · "+c.cashCorrections.length;history.append(title);
   const initial=document.createElement("p");initial.textContent="Montant enregistré initialement : "+euros(c.payment.amountCents)+" · Tarif initial : "+euros(c.payment.amountCents-(c.tipCents||0));history.append(initial);
   for(const row of c.cashCorrections){const line=document.createElement("p");line.textContent=new Date(row.recordedAt).toLocaleString("fr-BE",{timeZone:"Europe/Brussels",dateStyle:"short",timeStyle:"short"})+" · "+euros(row.previousCents)+" → "+euros(row.amountCents)+" (pourboire "+euros(row.tipCents)+")";history.append(line);}
   const rect=document.createElement("button");rect.type="button";rect.dataset.receiptCourse=c.id;rect.dataset.receiptRectified="true";rect.textContent="Justificatif rectificatif";box.append(history,rect);
  }
  if(editableCash){
   const panel=document.createElement("div");panel.className="card";panel.hidden=true;const label=document.createElement("label");label.className="field";label.textContent="Montant réellement encaissé (€)";
   const amount=document.createElement("input");amount.type="text";amount.inputMode="none";amount.setAttribute("data-money","");amount.value=(actual.amountCents/100).toFixed(2).replace(".",",");amount.setAttribute("data-replace-money","");label.append(amount);
   const note=document.createElement("p");note.textContent="Correction locale : aucun nouveau paiement ni nouveau reçu automatique. Le tarif initial reste conservé ; tout supplément est compté en pourboire.";
   const yes=document.createElement("button");yes.type="button";yes.textContent="Enregistrer la correction espèces";const no=document.createElement("button");no.type="button";no.textContent="Annuler la correction";
   panel.append(label,note,yes,no);box.append(panel);
   pay.onclick=()=>{panel.hidden=!panel.hidden;};no.onclick=()=>{closeMoneyPad();panel.hidden=true;};
   yes.onclick=()=>safe(()=>{if($("archives").hidden)throw Error("Ouvre l’historique.");const cents=entryCents(amount.value);if(cents!==actual.amountCents&&!confirm("Confirmer le montant réellement encaissé : "+euros(cents)+" ?"))return;controller.correctCash(c.id,cents,actual.amountCents);closeMoneyPad();renderLists();renderCashTotals();message("Montant espèces corrigé. Aucun nouveau paiement.");});
  }
  if(c.refund){
   const note=document.createElement("p");note.className="refund-notice";note.textContent=(c.refund.amountCents===actual.amountCents?"Remboursée":"Remboursée partiellement")+" · "+euros(c.refund.amountCents)+" · "+c.refund.day;box.append(note);
  }else if(c.payment.method==="sumup"&&typeof window.TaxiRefund?.request==="function"){
   const note=document.createElement("p");note.setAttribute("role","status");note.textContent=refundMessages.get(c.id)||(c.refundPending?"Remboursement en attente de vérification officielle.":"Remboursement bancaire SumUp · les frais initiaux restent comptabilisés.");
   box.append(note);
   if(c.refundPending){
    const verify=document.createElement("button");verify.type="button";verify.textContent="Vérifier le remboursement · "+euros(c.refundPending.amountCents);box.append(verify);
    verify.addEventListener("click",()=>safe(()=>requestBankRefund(c,c.refundPending.amountCents,"status")));
    const retry=document.createElement("button");retry.type="button";retry.textContent="Reprendre la demande après vérification";box.append(retry);
    retry.addEventListener("click",()=>safe(()=>{if(confirm("Vérifier et poursuivre uniquement si aucune demande bancaire n’a été envoyée ?"))requestBankRefund(c,c.refundPending.amountCents,"start");}));
   }else{
    const b=document.createElement("button");b.type="button";b.textContent="Remboursement";box.append(b);
    const panel=document.createElement("div");panel.className="card";panel.hidden=true;
    const label=document.createElement("label");label.className="field";label.textContent="Montant à rembourser (€)";
    const amount=document.createElement("input");amount.type="text";amount.inputMode="none";amount.setAttribute("data-money","");amount.value=(c.payment.amountCents/100).toFixed(2).replace(".",",");label.append(amount);
    const yes=document.createElement("button");yes.type="button";yes.textContent="Confirmer le remboursement bancaire";
    const no=document.createElement("button");no.type="button";no.textContent="Annuler";
    panel.append(label,yes,no);box.append(panel);b.addEventListener("click",()=>{b.hidden=true;panel.hidden=false;});
    no.addEventListener("click",()=>{panel.hidden=true;b.hidden=false;});
    yes.addEventListener("click",()=>safe(()=>{const cents=entryCents(amount.value);if(cents<1||cents>c.payment.amountCents)throw Error("Montant invalide.");if(confirm("Rembourser "+euros(cents)+" via SumUp ?"))requestBankRefund(c,cents,"start");}));
   }
  }else if(["cash","sumup"].includes(c.payment.method)){
   const b=document.createElement("button");b.type="button";b.textContent="Remboursement";box.append(b);
   const panel=document.createElement("div");panel.className="card";panel.hidden=true;
   const note=document.createElement("p");note.textContent=c.payment.method==="sumup"?"SumUp · uniquement après remboursement confirmé dans SumUp. Aucun remboursement bancaire déclenché ici. Les frais estimés et commissions restent inchangés.":"Espèces · uniquement après avoir rendu l’argent. Les commissions restent inchangées.";
   const amountLabel=document.createElement("label");amountLabel.className="field";amountLabel.textContent="Montant remboursé (€)";
   const amount=document.createElement("input");amount.type="text";amount.inputMode="none";amount.setAttribute("data-money","");amount.value=(actual.amountCents/100).toFixed(2).replace(".",",");amountLabel.append(amount);
   const label=document.createElement("label");label.className="field";label.textContent="Date effective du remboursement ";
   const date=document.createElement("input");date.type="date";date.min=window.TaxiCleanCore.paymentDay(c.payment.paidAt);date.max=today();date.value=today();label.append(date);
   const yes=document.createElement("button");yes.type="button";yes.textContent="Confirmer le remboursement effectué";
   const no=document.createElement("button");no.type="button";no.textContent="Annuler";
   panel.append(note,amountLabel,label,yes,no);box.append(panel);
   b.addEventListener("click",()=>{panel.hidden=false;b.hidden=true;});
   no.addEventListener("click",()=>{panel.hidden=true;b.hidden=false;});
   yes.addEventListener("click",()=>safe(()=>{if($('archives').hidden)throw Error("Ouvre l’historique.");controller.refund(c.id,date.value,entryCents(amount.value));renderLists();renderCashTotals();message("Remboursement enregistré localement.");}));
  }
 }
 if(archived&&c.status==="awaiting_payment"&&Number.isSafeInteger(c.paymentDraftCents)){const due=document.createElement("p");due.textContent="À encaisser : "+euros(c.paymentDraftCents);box.append(due);}
 if(!archived&&c.status==="planned"){
  const load=document.createElement("button");load.type="button";load.className="primary";load.textContent=pickupActionLabel(c);
  if(personalPickup(c)&&c.from&&!isPickupReady(c))load.dataset.planningWaze=c.id;
  load.onclick=()=>safe(()=>openPickupFromPlanning(c));
  if(personalPickup(c)&&c.from&&!isPickupReady(c)){
   const choices=document.createElement("div");choices.className="pickup-opening-actions";
   const onSite=document.createElement("button");onSite.type="button";onSite.textContent="Déjà sur place";
   onSite.onclick=()=>safe(()=>{const live=controller.snapshot().courses.find(x=>x.id===c.id);if(live)choosePickupOnSite(live);});
   choices.append(load);if(assign)choices.append(assign);choices.append(onSite);quickActions.append(choices);
  }else if(assign){
   const actions=document.createElement("div");actions.className="grid course-planning-actions";
   actions.append(load,assign);quickActions.append(actions);
  }else quickActions.append(load);
 }
 if(c.closureType!=="false"&&(!archived||["awaiting_payment","payment_pending"].includes(c.status))){
  const payment=c.status==="awaiting_payment"||c.status==="payment_pending";
  const open=document.createElement("button");
  open.type="button";open.dataset.course=c.id;
  if(payment){
   open.className="primary";open.textContent=archived&&c.status==="payment_pending"?"Vérifier le paiement":"Ouvrir le paiement";(archived?box:quickActions).append(open);
  }else if(compact){
   open.textContent="Ouvrir la course";quickActions.append(open);
  }else{
   open.textContent=h.textContent;
   open.setAttribute("aria-label","Ouvrir la course · "+courseName+" · "+route(c));
   open.style.cssText="font:inherit;color:inherit;text-align:inherit;background:transparent;border:0;padding:0;cursor:pointer";
   h.replaceChildren(open);
  }
  box.style.cursor="pointer";
  box.addEventListener("click",event=>{
   if(event.defaultPrevented||event.target.closest("button,a,details,dialog,form,input,select,textarea,label,[role='button']"))return;
   open.click();
  });
 }
 if(compact){
  box.dataset.compactReservation="";
  const hotelHint=c.hotelName&&c.hotelName!==c.from?c.hotelName:"";
  more.removeAttribute("style");
  more.setAttribute("aria-label",["Détails et actions",h.textContent,schedule?.textContent,route(c),roomLabel,assignment?.querySelector("strong")?.textContent].filter(Boolean).join(" · "));
  more.replaceChildren(kindLabel,h,p);
  if(room)more.append(room);
  more.append(alerts);
  if(schedule)more.append(schedule);
  if(assignment)more.append(assignment);
  if(hotelHint){
   const hotel=document.createElement("span");hotel.className="course-card-hotel";hotel.textContent=hotelHint;more.append(hotel);
  }
  const expanded=document.createElement("div");
  expanded.className="reservation-card-expanded";
  const actions=[...menu.children].filter(child=>child!==more);
  expanded.append(quickActions);
  for(const child of [...box.children])if(child!==heading&&child!==quickActions)expanded.append(child);
  expanded.append(...actions);
  menu.append(expanded);
  box.replaceChildren(menu);
 }
 return box;
}
for(const id of ["planning-reverse","archives-reverse"]){
 const button=$(id);
 button.addEventListener("click",()=>{
  button.setAttribute("aria-pressed",String(button.getAttribute("aria-pressed")!=="true"));
  renderLists();
 });
}
function planningCounts(active,day){
 return {
  total:active.length,
  today:active.filter(c=>c.date===day).length,
  close:active.filter(c=>c.status==="awaiting_payment"||c.status==="payment_pending"||(c.date&&c.date<day)).length
 };
}
function renderPlanningButton(counts){
 for(const button of document.querySelectorAll('button[data-page="planning"]')){
  const total=document.createElement("span");
  total.textContent=String(counts.total);
  total.style.cssText="display:inline-block;margin-inline-start:.35em;border-radius:1em;padding:0 .4em;background:#344e62;color:white";
  const detail=document.createElement("small");
  detail.style.cssText="display:block;font-weight:normal;line-height:1.25";
  detail.textContent=counts.today+" aujourd’hui";
  button.replaceChildren("Planning",total,detail);
  if(counts.close){
   const warning=document.createElement("small");
   warning.style.cssText="display:block;color:#231704;background:#ffbc68;border-radius:.5em;line-height:1.25";
   warning.textContent=counts.close+" à clôturer";
   button.append(warning);
  }
  button.setAttribute("aria-label","Planning, "+counts.total+" au total, "+detail.textContent+", "+counts.close+" à clôturer");
 }
}
const calendarDayLabel=new Intl.DateTimeFormat("fr-BE",{dateStyle:"full"});
function renderLists(){
 const all=controller.snapshot().courses;
 if(typeof window.TaxiReminder?.schedule==="function"){
  const now=Date.now(), reminders=[];
  for(const c of all){
   if(c.kind!=="reservation"||c.status!=="planned"||c.driverIsMe!==true)continue;
   const pickup=Date.parse(c.scheduledAt||(c.date+"T"+c.time));
   if(!Number.isFinite(pickup)||pickup<=now)continue;
   for(const minutes of [60,30])reminders.push({id:c.id+":"+minutes,pickup,at:pickup-minutes*60000,time:c.time||"",date:c.date||"",hotel:c.from||c.hotelName||"",destination:c.to||"",hotelName:c.hotelName||"",client:c.client||"",room:c.room||"",phone:c.phone||"",driver:c.driverName||"Moi",contact:c.contactName||"",vehicle:c.vehicleType||c.vehicle||"",note:c.note||c.notes||""});
  }
  try{window.TaxiReminder.schedule(JSON.stringify(reminders));}catch(e){console.warn("Rappels Android indisponibles",e);}
 }
 // Les horaires du planning sont enregistrés en heure locale au format ISO.
 const planningTime=c=>c.scheduledAt || (c.date ? c.date+"T"+(c.time || "99:99") : "");
 const active=all.filter(c=>c.status!=="archived"&&!c.unpaidExplicit).sort((a,b)=>{
  const first=planningTime(a),second=planningTime(b);
  if(!first || !second)return Number(!first)-Number(!second);
  return first.localeCompare(second);
 });
 const executionTime=c=>{
  for(const value of [c.finishedAt,c.startedAt,c.scheduledAt,c.date && c.date+"T"+(c.time||"00:00"),c.payment?.paidAt]){
   const timestamp=Date.parse(value);
   if(Number.isFinite(timestamp))return timestamp;
  }
  return -Infinity;
 };
 const archived=all.filter(c=>c.status==="archived"||(["awaiting_payment","payment_pending"].includes(c.status)&&c.unpaidExplicit===true)).reverse().sort((a,b)=>executionTime(b)-executionTime(a));
 const archiveMonth=$("archives-month");
 const selectedArchiveMonth=archiveMonth.value;
 const availableArchiveMonths=[...new Set(archived.map(c=>{
  const date=executionTime(c);
  if(!Number.isFinite(date))return "";
  const d=new Date(date);
  return Number.isNaN(d.getTime())?"":localDate(d).slice(0,7);
 }).filter(Boolean))].sort().reverse();
 archiveMonth.replaceChildren();
 const allMonths=document.createElement("option");allMonths.value="all";allMonths.textContent="Tous les mois";archiveMonth.append(allMonths);
 for(const month of availableArchiveMonths){
  const option=document.createElement("option");option.value=month;option.textContent=month;archiveMonth.append(option);
 }
 archiveMonth.value=availableArchiveMonths.includes(selectedArchiveMonth)?selectedArchiveMonth:"all";
 const filteredArchived=archived.filter(c=>{
  const date=executionTime(c);
  if(archiveMonth.value!=="all"&&(!Number.isFinite(date)||localDate(new Date(date)).slice(0,7)!==archiveMonth.value))return false;
  return window.TaxiCleanCore.archivedMatches(c,{query:$("archives-search").value,driver:$("archives-driver").value,status:$("archives-status").value});
 });
 if($("planning-reverse").getAttribute("aria-pressed")==="true")active.reverse();
 // Le tri stable conserve l'ordre choisi à l'intérieur de chaque groupe.
 const directPriority=c=>c.kind==="direct"&&!c.directScheduled||(!c.kind&&!c.time&&!/T\d{2}:\d{2}/.test(c.scheduledAt||""));
 active.sort((a,b)=>Number(directPriority(b))-Number(directPriority(a)));
 if($("archives-reverse").getAttribute("aria-pressed")==="true")filteredArchived.reverse();
 const day=today();
 $('course-list').replaceChildren(...active.map(c=>card(c,false,day)));
 $('archive-list').replaceChildren(...filteredArchived.map(c=>card(c,true)));
 const counts=planningCounts(active,day);
 renderPlanningButton(counts);
 const dayLabel=$("planning-date");
 dayLabel.dateTime=day;
 dayLabel.textContent=planningDayText(day,day);
 $("planning-today").textContent=String(counts.today);
 $("planning-total").textContent=String(active.length);
 $('planning-empty').hidden=active.length>0;$('archives-empty').hidden=filteredArchived.length>0;
}
for(const id of ["archives-month","archives-driver","archives-status"])$(id).addEventListener("change",renderLists);
$("archives-search").addEventListener("input",renderLists);
for(const b of document.querySelectorAll("[data-planning-create]"))b.addEventListener("click",()=>safe(()=>{show(b.dataset.planningCreate);}));
function closeMenu(){
 $("main-menu").hidden=true;
 $("menu-toggle").setAttribute("aria-expanded","false");
}
$("menu-toggle").addEventListener("click",()=>{
 const open=$("main-menu").hidden;
 $("main-menu").hidden=!open;
 $("menu-toggle").setAttribute("aria-expanded",String(open));
});
const commissionCarousel=$("commission-report");
const commissionTabs=[...document.querySelectorAll("[data-commission-tab]")];
let commissionPage=0;
function selectCommissionPage(index,scroll=false){
 const panel=commissionCarousel.children[index];
 if(!panel)return;
 commissionPage=index;
 commissionTabs.forEach((tab,i)=>tab.setAttribute("aria-pressed",String(i===index)));
 if(scroll)commissionCarousel.scrollLeft=panel.offsetLeft;
}
for(const button of commissionTabs)button.onclick=()=>selectCommissionPage(Number(button.dataset.commissionTab),true);
commissionCarousel.addEventListener("scroll",()=>{
 const panels=[...commissionCarousel.children];
 if(!panels.length||!commissionCarousel.clientWidth)return;
 const left=commissionCarousel.scrollLeft;
 const nearest=panels.reduce((best,panel,i)=>Math.abs(panel.offsetLeft-left)<Math.abs(panels[best].offsetLeft-left)?i:best,0);
 selectCommissionPage(nearest);
},{passive:true});
function commissionAmountRow(name,amountCents,detail="",total=false){
 const row=document.createElement("div");row.className="commission-row"+(total?" commission-total":"");
 const label=document.createElement("span");label.textContent=name;
 if(detail){const small=document.createElement("small");small.textContent=detail;label.append(small);}
 const amount=document.createElement("strong");amount.textContent=euros(amountCents);row.append(label,amount);
 return row;
}
function renderCommissions(){
 const summary=window.TaxiCleanCore.monthlyHotelCommissions(controller.snapshot(),$("commission-month").value);
 function panel(id,title){
  const section=document.createElement("section");section.className="card commission-panel";section.id=id;
  const heading=document.createElement("h3");heading.textContent=title;section.append(heading);return section;
 }
 const double=panel("commission-doubletree","DoubleTree"),standard=panel("commission-standard","The Standard"),other=panel("commission-other","Autres");
 for(const [name,amount] of Object.entries(summary.doubleTree.pots)){
  const section=document.createElement("section");section.className="commission-block";section.dataset.pot=name;
  const h=document.createElement("h4");h.textContent=name;section.append(h,commissionAmountRow("Total "+name,amount));double.append(section);
 }
 const namedRows=(target,entries,venue=false)=>{
  if(!entries.length){const none=document.createElement("p");none.className="muted";none.textContent="Aucune commission pour ce mois.";target.append(none);return;}
  const notes=new Map();for(const r of entries)notes.set(r.name,(notes.get(r.name)||0)+1);
  const list=document.createElement("div");list.className="commission-block";
  for(const r of entries)list.append(commissionAmountRow(r.name,r.amountCents,venue||notes.get(r.name)>1?r.venues.join(" · "):""));
  target.append(list);
 };
 if(summary.doubleTree.extra.length){
  const h=document.createElement("h3");h.textContent="Autres bénéficiaires DoubleTree";double.append(h);
  namedRows(double,summary.doubleTree.extra);
 }
 double.append(commissionAmountRow("Total DoubleTree",summary.doubleTree.totalCents,"",true));
 namedRows(standard,summary.standard.rows);standard.append(commissionAmountRow("Total The Standard",summary.standard.totalCents,"",true));
 namedRows(other,summary.other.rows,true);other.append(commissionAmountRow("Total Autres",summary.other.totalCents,"",true));
 const registration=document.createElement("details");const title=document.createElement("summary");title.textContent="Commissions libres";registration.append(title);
 const add=document.createElement("button");add.type="button";add.textContent="Ajouter une commission libre";registration.append(add);
 let activeEditor;
 function editor(row){
  activeEditor?.remove();
  const form=document.createElement("form");form.className="card";activeEditor=form;
  const field=(label,type,value)=>{const l=document.createElement("label");l.className="field";l.textContent=label;const i=document.createElement("input");i.type=type;i.value=value;l.append(i);form.append(l);return i;};
  const day=field("Date","date",row?.day||localDate(new Date()));day.required=true;
  const amount=field("Montant (€ entiers)","text",row?String(row.amountCents/100):"");amount.inputMode="numeric";amount.pattern="[0-9]{1,9}";amount.required=true;
  const beneficiary=field("Bénéficiaire (facultatif)","text",row?.beneficiary||"");beneficiary.maxLength=160;
  const paid=field("Payée par moi","checkbox","");paid.checked=row?.paidByMe??true;
  const save=document.createElement("button");save.type="submit";save.textContent="Enregistrer";
  const cancel=document.createElement("button");cancel.type="button";cancel.textContent="Annuler";cancel.onclick=()=>form.remove();form.append(save,cancel);
  form.onsubmit=e=>{e.preventDefault();safe(()=>{if(!form.reportValidity())return;controller.saveFreeCommission({id:row?.id||newId(),day:day.value,amountCents:Number(amount.value)*100,beneficiary:beneficiary.value.trim(),paidByMe:paid.checked});renderCommissions();renderCashTotals();});};
  registration.append(form);
 }
 add.onclick=()=>editor();
 for(const row of summary.other.free){
  const wrap=document.createElement("div");wrap.className="commission-free-row";
  const line=document.createElement("p");line.textContent=row.day+" · "+euros(row.amountCents)+" · "+(row.beneficiary||"Sans bénéficiaire")+" · "+(row.paidByMe?"Payée par moi":"Payée par un autre chauffeur");
  const edit=document.createElement("button");edit.type="button";edit.textContent="Modifier";edit.onclick=()=>editor(row);
  const del=document.createElement("button");del.type="button";del.className="danger-action";del.textContent="Supprimer";del.onclick=()=>safe(()=>{if(confirm("Supprimer cette commission libre ?")){controller.removeFreeCommission(row.id);renderCommissions();renderCashTotals();}});
  const actions=document.createElement("div");actions.className="grid";actions.append(edit,del);wrap.append(line,actions);registration.append(wrap);
 }
 other.append(registration);
 commissionCarousel.replaceChildren(double,standard,other);
 const page=commissionPage;
 requestAnimationFrame(()=>selectCommissionPage(page,true));
}
$("commission-month").addEventListener("change",renderCommissions);
const backTrail=[];
let navigatingBack=false,trashPurgeRequest=null;
const trashSelection=new Set();
function clearTrashPurgeRequest(){
 if(trashPurgeRequest)clearTimeout(trashPurgeRequest.timer);
 trashPurgeRequest=null;
}
function updateTrashControls(){
 const checkboxes=[...$("trash-list").querySelectorAll('input[data-trash-course]')];
 const all=$("trash-select-all"),count=trashSelection.size,locked=!!trashPurgeRequest;
 $("trash-controls").hidden=!checkboxes.length;
 all.disabled=locked;all.checked=!!count&&count===checkboxes.length;all.indeterminate=count>0&&count<checkboxes.length;
 $("trash-count").textContent=count===1?"1 course sélectionnée":count+" courses sélectionnées";
 $("trash-purge-selected").disabled=!count||locked;
 for(const checkbox of checkboxes){checkbox.checked=trashSelection.has(checkbox.dataset.trashCourse);checkbox.disabled=locked;}
 for(const restore of $("trash-list").querySelectorAll('[data-trash-restore]'))restore.disabled=locked;
}
$("trash-select-all").addEventListener("change",e=>{
 if(trashPurgeRequest)return;
 trashSelection.clear();
 if(e.target.checked)for(const box of $("trash-list").querySelectorAll('input[data-trash-course]'))trashSelection.add(box.dataset.trashCourse);
 updateTrashControls();
});
$("trash-purge-selected").onclick=()=>safe(()=>{
 if(trashPurgeRequest||$("trash").hidden||!trashSelection.size)return;
 if(typeof window.TaxiArchive?.authorizePurge!=="function")throw Error("Authentification biométrique disponible uniquement sur Android.");
 const items=controller.snapshot().trash||[];
 const picked=items.filter(item=>trashSelection.has(item.course.id)&&item.course.status!=="payment_pending");
 if(picked.length!==trashSelection.size)throw Error("La sélection a changé. Rouvre la corbeille.");
 const amount=picked.length;
 if(!confirm("Supprimer définitivement "+(amount===1?"cette course et ses écritures":amount+" courses et leurs écritures")+" de la corbeille ? Cette action est irréversible."))return;
 // A single strong biometric result authorizes only this immutable, pre-confirmed set.
 const token=newId(),id=picked[0].course.id,entries=picked.map(item=>Object.freeze({id:item.course.id,deletedAt:item.deletedAt}));
 const timer=setTimeout(()=>{if(trashPurgeRequest?.token===token){clearTrashPurgeRequest();updateTrashControls();message("Authentification expirée.",true);}},60000);
 trashPurgeRequest={id,token,entries:Object.freeze(entries),expires:Date.now()+60000,timer};
 updateTrashControls();
 try{window.TaxiArchive.authorizePurge(id,token);}
 catch(error){clearTrashPurgeRequest();updateTrashControls();throw error;}
});
window.addEventListener("taxi-trash-auth",e=>safe(()=>{
 const d=e.detail,request=trashPurgeRequest;
 if(!request||!d||d.token!==request.token||d.id!==request.id)return;
 clearTrashPurgeRequest();updateTrashControls();
 if(d.approved!==true||$("trash").hidden||Date.now()>request.expires){message("Suppression définitive non autorisée.",true);return;}
 const items=new Map((controller.snapshot().trash||[]).map(item=>[item.course.id,item]));
 if(!request.entries.every(entry=>items.get(entry.id)?.deletedAt===entry.deletedAt))throw Error("La sélection a changé. Aucune course supprimée.");
 controller.purgeTrashCourses(request.entries.map(entry=>entry.id));
 const count=request.entries.length;
 trashSelection.clear();renderTrash();
 message(count===1?"Course supprimée définitivement.":count+" courses supprimées définitivement.");
}));
function renderTrash(){
 const list=$("trash-list");list.replaceChildren();
 const items=controller.trashItems();
 const eligible=new Set(items.filter(item=>item.course.status!=="payment_pending").map(item=>item.course.id));
 for(const id of trashSelection)if(!eligible.has(id))trashSelection.delete(id);
 if(!items.length)list.textContent="Corbeille vide.";
 for(const item of items){
  const card=document.createElement("article");card.className="card";
  const title=document.createElement("strong");title.textContent=route(item.course);
  const detail=document.createElement("p");detail.textContent="Supprimée le "+new Date(item.deletedAt).toLocaleDateString("fr-BE");
  const restore=document.createElement("button");restore.type="button";restore.textContent="Restaurer";restore.dataset.trashRestore="";
  const id=item.course.id;
  restore.onclick=()=>safe(()=>{if(trashPurgeRequest)return;controller.restoreCourse(id);trashSelection.delete(id);renderLists();renderCashTotals();renderTrash();message("Course restaurée.");});
  if(eligible.has(id)){
   const label=document.createElement("label");label.className="trash-check";
   const check=document.createElement("input");check.type="checkbox";check.dataset.trashCourse=id;
   check.addEventListener("change",()=>{if(!trashPurgeRequest){if(check.checked)trashSelection.add(id);else trashSelection.delete(id);}updateTrashControls();});
   label.append(check,title);card.append(label);
  }else{
   const locked=document.createElement("p");locked.className="muted";locked.textContent="Paiement externe : preuve conservée pendant le délai de récupération.";
   card.append(title,locked);
  }
  card.append(detail,restore);list.append(card);
 }
 updateTrashControls();
}
const swipePages=[...document.querySelectorAll(".nav [data-swipe-page]")].map(button=>button.dataset.page);
for(const page of swipePages)$(page).dataset.swipePane="";
let pageSwipe=null;
document.addEventListener("touchstart",event=>{
 pageSwipe=null;
 if(event.touches.length!==1||!$("main-menu").hidden||document.querySelector("dialog[open]"))return;
 const target=event.target;
 if(target.closest("input,textarea,select,[contenteditable]"))return;
 const page=target.closest(".screen")?.id;
 if(!swipePages.includes(page))return;
 const {identifier,clientX,clientY}=event.touches[0];
 if(clientX<20||clientX>innerWidth-20)return;
 pageSwipe={page,identifier,clientX,clientY};
},{passive:true});
document.addEventListener("touchcancel",()=>{pageSwipe=null;},{passive:true});
document.addEventListener("touchend",event=>{
 const swipe=pageSwipe;pageSwipe=null;
 if(!swipe||event.touches.length||!$(swipe.page)||$(swipe.page).hidden)return;
 const touch=[...event.changedTouches].find(item=>item.identifier===swipe.identifier);
 if(!touch)return;
 const dx=touch.clientX-swipe.clientX,dy=touch.clientY-swipe.clientY;
 if(Math.abs(dx)<55||Math.abs(dx)<1.5*Math.abs(dy))return;
 const count=swipePages.length,index=swipePages.indexOf(swipe.page);
 if(count<2)return;
 event.preventDefault();
 safe(()=>show(swipePages[(index+(dx<0?1:-1)+count)%count]));
},{passive:false});
function hasCourseShortcuts(c){
 return !!c&&["direct","reservation"].includes(c.kind)&&!(c.driverIsMe===false&&c.driverId)&&!c.cancelledAt&&!c.unpaidExplicit&&
  ["planned","loaded","in_progress","awaiting_payment","payment_pending"].includes(c.status);
}
function setCourseShortcutView(id,subview){
 const bar=$("course-shortcuts"),c=current(),full=hasCourseShortcuts(c);
 const single=!full&&id==="ride"&&c?.status==="in_progress"&&!c.cancelledAt&&!c.unpaidExplicit&&!(arrivalWasDisplayed(c)&&!nextStop(c));
 const visible=full&&["planning","ride","ride-amount","payment","sumup"].includes(id)||single;
 bar.hidden=!visible;
 if(!visible)return;
 const page=$(id),anchor=id==="ride"?$("ride-main-actions"):page.firstElementChild;
 if(anchor.nextElementSibling!==bar)anchor.after(bar);
 bar.toggleAttribute("data-single",single);
 const active=single?null:id==="planning"?"planning":id!=="ride"?"payment":subview||(c.status==="planned"?"pickup":"start");
 for(const button of bar.querySelectorAll("[data-course-shortcut]")){
  const shortcut=button.dataset.courseShortcut;
  button.hidden=single&&shortcut!=="payment";
  if(active===shortcut)button.setAttribute("aria-current","page");else button.removeAttribute("aria-current");
 }
 $("ride-amount-open").textContent=single?"Modifier le montant":"Paiement";
 const selection=$("course-shortcuts-selection");
 selection.hidden=id!=="planning";
 selection.textContent=id==="planning"?"Course sélectionnée : "+(c.client||route(c)):"";
 if(id!=="ride")return;
 const note=$("ride-shortcut-note");
 let text="";
 if(active==="pickup"&&c.status!=="planned")text="La prise en charge est déjà confirmée.";
 if(active==="start"&&c.status==="planned")text="Confirme d’abord la prise en charge avec Charger.";
 if(active==="start"&&["awaiting_payment","payment_pending"].includes(c.status))text="La course est déjà terminée. Le paiement reste accessible.";
 note.hidden=!text;note.textContent=text;
 if(text){
  for(const control of ["ride-next","ride-confirm-loaded","waze-reopen","change-destination","waze-overlay","ride-stops-editor"])if($(control))$(control).hidden=true;
 }
}
$("course-shortcuts").addEventListener("click",event=>{
 const button=event.target.closest("[data-course-shortcut]");
 if(!button||button.getAttribute("aria-current")==="page")return;
 safe(()=>{
  const c=current();
  if(!c||!hasCourseShortcuts(c)&&c.status!=="in_progress")throw Error("Aucune course active.");
  const shortcut=button.dataset.courseShortcut;
  if(shortcut==="planning"){show("planning");return;}
  if(shortcut==="pickup"||shortcut==="start"){show("ride",shortcut);return;}
  if(c.status==="payment_pending"){show("sumup");return;}
  if(c.status==="awaiting_payment"){show("payment");return;}
  show("ride-amount");
 });
});
function show(id,rideSubview){
 const previous=screens.find(e=>!e.hidden)?.id;
 if(id!=="ride"&&$("welcome-board")?.open)$("welcome-board").close();
 if(id!=="trash"){clearTrashPurgeRequest();trashSelection.clear();}
 if(previous!==id){window.TaxiContacts?.cancelWazeLookup?.();$("waze-search-fallback").hidden=true;}
 closeMenu();
 if(id==="trash")renderTrash();
 if(id==="saved-places")renderPersonalPlaces();
 if(id==="directory")$("back-to-catalogue").hidden=previous!=="saved-places";
 if(id==="commissions"){
  if(!$("commission-month").value)$("commission-month").value=localDate(new Date()).slice(0,7);
  renderCommissions();
 }
 if(id==="dispatch")renderDispatchDrivers();
 if(id==="reservation"||id==="direct")proposeCourseDate($(id+"-date").form);
 for(const list of ["planning","archives"])if(list!==id)$(list+"-reverse").setAttribute("aria-pressed","false");
 if(id!=="receipt"){closeReceiptKeyboard();$("receipt-email").inputMode="none";clearReceiptPreview();}
 closeMoneyPad();
 if(!screens.some(e=>e.id===id))throw Error("Écran inconnu");
 if(id==="ride-amount"){
  const c=current();if(!window.TaxiCleanCore.canPrepareRideAmount(c))throw Error("Course non disponible.");
  $("ride-amount-route").textContent=route(c);
  const {cents,source}=window.TaxiCleanCore.rideFareProposal(controller.snapshot(),c);
  const hint=$("ride-amount-source");
  if(hint){hint.hidden=source!=="bru";hint.textContent=source==="bru"?"Tarif proposé · Airport BRU":"";}
  $("ride-amount-value").value=cents?(cents/100).toFixed(2).replace(".",","):"";
  renderRideAmountMode(c);
 }
 if(['ride','payment','cash','sumup'].includes(id)){
  const c=current();if(!c||c.status==="archived")throw Error("Aucune course active");
  if(id!=="ride"&&c.status!=="awaiting_payment"&&!(id==="sumup"&&c.status==="payment_pending"))throw Error("La course doit être terminée avant le paiement");
  if(id==="ride"){
   const loadedReady=c.status==="planned"&&isPickupReady(c);
   const pickupOverview=loadedReady&&!(c.driverIsMe===false&&c.driverId)&&rideSubview!=="start";
   $("pickup-overview").hidden=!pickupOverview;
   $("ride-route").hidden=pickupOverview;
   if(pickupOverview){
    const time=c.time||String(c.scheduledAt||"").match(/T(\d{2}:\d{2})/)?.[1]||"";
    const van=c.vehicle==="van"||c.vehicleType==="van";
    const vehicle=van?"Van":c.vehicle==="car"||c.vehicleType==="car"?"Voiture":"";
    for(const [id,value] of [["pickup-time",time],["pickup-room",c.room],["pickup-vehicle",vehicle]]){
     const fact=$(id);fact.textContent=value||"Non renseigné";fact.toggleAttribute("data-unspecified",!value);
    }
    $("pickup-vehicle").toggleAttribute("data-van",van);
    $("pickup-origin").textContent=c.from||c.hotelName||"Départ à préciser";
    $("pickup-destination").textContent=c.to||"Destination à préciser";
   }
   $("ride-step").textContent=pickupOverview?"À la prise en charge":labels[c.status];
   $("ride-route").textContent=route(c).replaceAll(" → ","\n→ ");
   let info=$("ride-course-info");
   if(!info){info=document.createElement("p");info.id="ride-course-info";}
   const infoAnchor=pickupOverview?$("ride-main-actions"):$("ride-route");
   if(infoAnchor.nextElementSibling!==info)infoAnchor.after(info);
   info.textContent=[c.client,!pickupOverview&&c.room?"Chambre "+c.room:"",c.phone,c.notes].filter(Boolean).join(" · ");info.hidden=!info.textContent;
   const alerts=courseAlerts(c),previousAlerts=$("ride-course-alerts");
   alerts.id="ride-course-alerts";
   if(pickupOverview){
    alerts.querySelector(".course-alert--van")?.remove();
    alerts.hidden=!alerts.childElementCount;
   }
   if(previousAlerts)previousAlerts.replaceWith(alerts);else $("ride-route").after(alerts);
   $("ride-call-client")?.remove();
   const callClient=reservationClientCall(c);
   if(callClient){callClient.id="ride-call-client";$("ride-tools").prepend(callClient);}
   $("ride-client-messaging")?.remove();$("ride-welcome-board")?.remove();
   let contactAnchor=callClient;
   const clientMessaging=pickupClientMessaging(c);
   if(clientMessaging){
    clientMessaging.id="ride-client-messaging";
    if(contactAnchor)contactAnchor.after(clientMessaging);else $("ride-tools").prepend(clientMessaging);
    contactAnchor=clientMessaging;
   }
   if(canShowWelcomeBoard(c)){
    const board=document.createElement("button");board.id="ride-welcome-board";board.type="button";board.textContent="Panneau d’accueil";
    board.onclick=()=>safe(()=>{if(!$("ride").hidden&&selected===c.id&&canShowWelcomeBoard(current()))openWelcomeBoard(current(),board);});
    if(contactAnchor)contactAnchor.after(board);else $("ride-tools").prepend(board);
   }
   $("ride-commission-recipient")?.remove();
   $("ride-commission-sms")?.remove();
   const doubleTreeControl=doubleTreePotControl(c,"ride",pot=>{
    renderLists();show("ride",rideSubview);
    $("ride-commission-recipient")?.querySelector('input[value="'+pot+'"]')?.focus({preventScroll:true});
   });
   const draftPanel=doubleTreeControl?null:commissionSmsDraftPanel(c,()=>show("ride",rideSubview));
   if(draftPanel){
    draftPanel.id="ride-commission-sms";$("ride-tools").after(draftPanel);
    draftPanel.querySelector("[data-commission-recipient]").id="ride-commission-recipient";
   }else if(doubleTreeControl||canChooseCommissionRecipient(c)){
    const recipient=doubleTreeControl||commissionRecipientButton(c,()=>show("ride",rideSubview));
    recipient.id="ride-commission-recipient";
    if(doubleTreeControl)$("ride-main-actions").after(recipient);
    else $("ride-tools").after(recipient);
   }
   let editor=$("ride-stops-editor");
   if(!editor){editor=document.createElement("details");editor.id="ride-stops-editor";editor.className="card";$("ride-tools").append(editor);}
   if(editor.dataset.course!==c.id){editor.open=false;editor.dataset.course=c.id;}editor.replaceChildren();editor.hidden=!["planned","loaded","in_progress"].includes(c.status)||!!c.cancelledAt;
   if(!editor.hidden){
    const heading=document.createElement("summary");heading.textContent="Arrêts intermédiaires";editor.append(heading);
    const list=document.createElement("div");list.className="stop-list";editor.append(list);
    const addRow=(value="",done=false,placeId=null)=>{
     const row=document.createElement("div"),input=document.createElement("input"),remove=document.createElement("button");
     row.className="field";input.type="text";input.maxLength=250;input.placeholder="Adresse de l’arrêt";input.setAttribute("aria-label","Adresse de l’arrêt");input.value=value;input.readOnly=done;
     remove.type="button";remove.className="danger-action";remove.textContent="Supprimer cet arrêt";remove.hidden=done;remove.onclick=()=>row.remove();row.append(input,remove);list.append(row);if(!done)attachAddressSuggestions(input);setFieldPlaceRef(input,placeId);
    };
    (c.stops||[]).forEach((value,i)=>addRow(value,i<(c.stopIndex||0),c.placeRefs?.stops?.[i]));
    const add=document.createElement("button"),save=document.createElement("button");
    add.type=save.type="button";add.textContent="+ Ajouter un arrêt";save.textContent="Enregistrer les arrêts";
    add.onclick=()=>addRow();save.onclick=()=>safe(()=>{if(current()?.id!==c.id)throw Error("Course modifiée");const fields=[...list.querySelectorAll("input")];controller.setStops(c.id,fields.map(x=>x.value),fields.map(fieldPlaceRef));show("ride");message("Arrêts enregistrés.");});
    editor.append(add,save);
   }
   $('ride-next').textContent=c.status==="in_progress"
    ?nextStop(c)?"Valider cet arrêt":arrivalWasDisplayed(c)?"Vérifier le montant":usesArrivalReview(c)?"Je suis arrivé":"Terminer la course"
    :(c.status==="planned"?pickupActionLabel(c):actions[c.status])||"Accéder au paiement";
   $('ride-next').hidden=false;$('ride-next').disabled=c.status==="payment_pending";
   $("ride-shortcut-note").hidden=true;$("ride-shortcut-note").textContent="";
   if(loadedReady&&!personalPickup(c)&&!(c.driverIsMe===false&&c.driverId))$("ride-next").textContent="Chargé";
   $("ride-confirm-loaded").hidden=!(c.status==="planned"&&c.from&&!(c.driverIsMe===false&&c.driverId)&&!loadedReady);
   $("ride-confirm-loaded").textContent=personalPickup(c)?"Déjà sur place":"Déjà sur place · confirmer le chargement";
   $('waze-reopen').hidden=!(c.status==="planned"&&c.from&&!personalPickup(c)||c.status==="in_progress"&&target(c));$('waze-reopen').textContent=c.status==="planned"?"Charger · Waze":"Ouvrir Waze";
   $("ride-secondary-actions")?.remove();
   if(!c.unpaidExplicit&&!c.cancelledAt){
    const options=document.createElement("details");options.id="ride-secondary-actions";options.className="card";
    const title=document.createElement("summary");title.textContent="Autres actions de la course";options.append(title);
    appendNonCompletionActions(options,c,true);
    const all=document.createElement("button");all.type="button";all.textContent="Voir les actions dans le Planning";
    all.onclick=()=>safe(()=>{
     if($("ride").hidden||selected!==c.id)return;
     show("planning");
     const card=[...$("course-list").querySelectorAll("[data-course-card]")].find(node=>node.dataset.courseCard===c.id);
     const menu=card?.querySelector("details");
     if(menu){menu.open=true;menu.querySelector("summary")?.focus({preventScroll:true});menu.scrollIntoView({block:"start"});}
    });
    options.append(all);$("ride-tools").append(options);
   }
   $('waze-overlay').hidden=!["planned","loaded","in_progress"].includes(c.status);$('change-destination').hidden=c.status!=="in_progress";
  }else {
   $('payment-route').textContent=route(c);
   const anchor=$(id+"-route"),badge=c.fixedPriceCents>0?fixedPriceBadge(c.fixedPriceCents):null;
   $(id+"-fixed-badge")?.remove();if(badge&&anchor){badge.id=id+"-fixed-badge";anchor.after(badge);}
   if(id==='payment'){
    const {cents}=window.TaxiCleanCore.rideFareProposal(controller.snapshot(),c);
    if(!$('amount').value&&cents>0)$('amount').value=(cents/100).toFixed(2).replace('.',',');
    if(tipDraft?.id!==c.id){tipDraft=c.tipCents>0&&c.paymentDraftCents>c.tipCents?{id:c.id,base:c.paymentDraftCents-c.tipCents}:null;}
    closeTipPanel();
   }
   if(id==="cash"){
    if(!cashDraft||cashDraft.id!==c.id)throw Error("Montant espèces à confirmer.");
    $('cash-route').textContent=route(c);$('cash-confirm-amount').textContent=euros(cashDraft.cents);
   }
   if(id==="sumup"){
    const pending=c.status==="payment_pending";
    if(!pending&&(!sumupDraft||sumupDraft.id!==c.id))throw Error("Montant carte à confirmer.");
    $('sumup-route').textContent=route(c);
    $('sumup-amount').textContent=euros(pending?c.payment.amountCents:sumupDraft.cents);
    const failed=!pending&&!!c.lastPaymentAttempt;
    $("sumup-confirm").hidden=pending;
    $("sumup-confirm").textContent=failed?"Réessayer":"Envoyer au terminal";
    $("sumup-open-settings").hidden=!pending&&!failed;
    $("sumup-finish-unpaid").hidden=!!c.unpaidExplicit;
    $("sumup-back").dataset.go=pending?(c.unpaidExplicit?"archives":"planning"):"payment";
    $("sumup-back").textContent=pending?(c.unpaidExplicit?"Revenir à l’historique":"Revenir au Planning"):"Changer de moyen de paiement";
    $("sumup-message").textContent=pending?"En attente de confirmation":failed?"Échec du paiement":"Confirme l’envoi au terminal.";
   }
  }
 }
 if(id!=="cash")cashDraft=null;
 if(id!=="sumup")sumupDraft=null;
 if(id==="planning"||id==="archives")renderLists();
 if(id==="directory")renderDirectory();
 if(id==="reservation"||id==="direct")refreshCourseDirectory();
 if(id==="reservation")refreshReservationDate();
 if(id==="reservation")linkReservationHotel();
 if(id==="free-ride")linkCourseHotel($("free-ride-form"));
 if(id==="home")renderCashTotals();
 if(id==="settings"){
  if(previous==="payment"){
   const c=current();
   try{paymentSettingsDraft=c?{id:c.id,cents:readCashCents($("amount").value)}:null;}
   catch(_){paymentSettingsDraft=c?{id:c.id,cents:0}:null;}
  }else if(previous!=="settings")paymentSettingsDraft=null;
  renderPaymentSettings();
 }
 if(id==="accounts"){loadAccountFields();loadReceiptProfile();}else{clearRestore();if(signatureEditing)loadReceiptProfile();}
 if(!navigatingBack&&previous&&previous!==id){
  if(id==='home')backTrail.length=0;
  else {backTrail.push(previous);if(backTrail.length>80)backTrail.shift();}
 }
 screens.forEach(e=>e.hidden=e.id!==id);
 setCourseShortcutView(id,rideSubview);
 if(previous!==id&&id==="apps"&&!$("apps-from").value.trim()&&typeof window.TaxiLocation?.requestPosition==="function"&&!locationTarget)$("apps-location")?.click();
 if(previous!==id&&id==="reservation"&&$("reservation").querySelector("form").elements.orderKind.value==="direct"&&!$("reservation-from").value.trim()&&typeof window.TaxiLocation?.requestPosition==="function"&&!locationTarget)$("reservation-location")?.click();
 if(previous!==id&&id==="direct"&&!$("direct-from").value.trim()&&typeof window.TaxiLocation?.requestPosition==="function"&&!locationTarget)$("direct-location")?.click();
 if(previous!==id&&id==="free-ride"&&!$("free-ride-form").elements.from.value.trim()&&typeof window.TaxiLocation?.requestPosition==="function"&&!locationTarget)$("free-location")?.click();
 document.querySelectorAll('[data-page]').forEach(e=>{if(e.dataset.page===id)e.setAttribute('aria-current','page');else e.removeAttribute('aria-current')});
 if(id==="ride-amount"&&$("ride-amount").hasAttribute("data-arrival-review"))showArrivalAmountBottom();
 else window.scrollTo(0,0);
}
window.taxiSystemNavigateBack=function(nativeKeyboardHandled=false){
 if($("welcome-board")?.open){
  if(!nativeKeyboardHandled&&document.activeElement?.matches("#welcome-board form input:not([type=file])")){document.activeElement.blur();return true;}
  $("welcome-board").close();return true;
 }
 if($("hotel-contact-dialog").open){
  if(!nativeKeyboardHandled&&document.activeElement?.matches("#hotel-contact-dialog input")){document.activeElement.blur();return true;}
  $("hotel-contact-dialog").close();return true;
 }
 if($("sumup-finish-unpaid-dialog").open){$("sumup-finish-unpaid-dialog").close();return true;}
 if($("saved-place-map").open){$("saved-place-map").close();return true;}
 if($("saved-place-waze").open){$("saved-place-waze").close();return true;}
 if($("saved-place-editor").open){$("saved-place-editor").close();return true;}
 if(courseCalendar.open){courseCalendar.close();return true;}
 if(reservationFavoriteDialog.open){reservationFavoriteDialog.close();return true;}
 if(driverPriorityDialog.open){driverPriorityDialog.close();return true;}
 const driverPicker=document.querySelector(".course-driver-picker[open]");
 if(driverPicker){driverPicker.close();return true;}
 if(!$("main-menu").hidden){closeMenu();return true;}
 if(receiptInput){closeReceiptKeyboard();return true;}
 if(!moneyPad.hidden){closeMoneyPad();return true;}
 const active=document.activeElement;
 if(active&&active.matches("input,textarea,[contenteditable=true]")){
  active.blur();
  if(!nativeKeyboardHandled)return true;
 }
 const page=screens.find(e=>!e.hidden)?.id;
 if(!page)return true;
 if(page==="home")return "launcher";
 if(page==="directory"){
  const sms=$("directory-sms-panel");
  if(sms){sms.remove();return true;}
  if(!$("directory-delete").hidden){clearDelete();return true;}
  if(!$("person-form").hidden){clearPerson();return true;}
  if(directorySelected){returnDirectoryList();return true;}
 }
 if(page==="ride-amount"){safe(returnFromRideAmount);return true;}
 // Never revisit a completed payment or trigger a course transition.
 const course=current();
 if(page==="sumup"&&course?.status==="payment_pending"){
  backTrail.length=0;navigatingBack=true;
  try{show("planning");return true;}finally{navigatingBack=false;}
 }
 let target;
 if(page==="receipt"){
  target=receiptReturn;
  if(backTrail.at(-1)===target)backTrail.pop();
 }else target=backTrail.pop();
 navigatingBack=true;
 try{
  while(target){
   if(target!==page&&(!["ride","ride-amount","payment","cash","sumup"].includes(target)||(course&&course.status!=="archived"&&target==="ride")||(course?.status==="awaiting_payment"&&target==="payment"))){
    show(target);return true;
   }
   target=backTrail.pop();
  }
  show("home");return true;
 }catch(e){message(e.message||"Retour indisponible",true);return false;}
 finally{navigatingBack=false;}
};
function updateHeaderClock(){
 const clock=$("taxi-header-clock");if(!clock)return;
 const now=new Date();clock.dateTime=now.toISOString();clock.textContent=now.toLocaleDateString("fr-BE",{day:"2-digit",month:"2-digit",year:"numeric"})+" · "+now.toLocaleTimeString("fr-BE",{hour:"2-digit",minute:"2-digit",hour12:false});
}
let planningDay=today(),previousDoubleTreeMinute="";
function refreshClockAndDay(){
 updateHeaderClock();
 const minute=doubleTreeTime(new Date());
 if(minute!==previousDoubleTreeMinute){
  previousDoubleTreeMinute=minute;
  for(const kind of ["reservation","direct","free"]){
   if(!$(kind+"-doubletree").hidden&&!$(kind+"-time")?.value)refreshCourseContacts(kind,true);
  }
 }
 const day=today();if(day!==planningDay){planningDay=day;renderLists();renderCashTotals();}
}
refreshClockAndDay();setInterval(refreshClockAndDay,1000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshClockAndDay();});
function localDate(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
function localTime(d){return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");}
function newId(){if(globalThis.crypto?.randomUUID)return crypto.randomUUID();const bytes=crypto.getRandomValues(new Uint8Array(16));return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");}
function proposeCourseDate(form,now=new Date()){
 const field=form.elements.date;
 if(!field||field.dataset.dateMode==="manual")return false;
 const day=doubleTreeCore.paymentDay(now),time=doubleTreeParsedTime(form.elements.time?.value);
 const tomorrow=!!time&&time<doubleTreeTime(now);
 const proposed=new Date(day+"T12:00:00Z");
 if(tomorrow)proposed.setUTCDate(proposed.getUTCDate()+1);
 field.value=proposed.toISOString().slice(0,10);
 field.dataset.dateTomorrow=String(tomorrow);
 if(field.id==="reservation-date")refreshReservationDate();
 renderCourseDateButton(field);
 return tomorrow;
}
function readPlannedCourse(form){
 normalizeCourseTime(form.elements.time);
 const now=new Date(),movedToTomorrow=proposeCourseDate(form,now);
 if(!form.reportValidity())return null;
 const fields=Object.fromEntries(new FormData(form)),kind=fields.orderKind||form.dataset.kind;
 const state=controller.snapshot(),hotel=state.hotels.find(h=>h.id===fields.hotelId);
 const linkedDoubleTree=doubleTreeCore.isDoubleTreeHotel(hotel?.name);
 if(linkedDoubleTree)fields.ordererDriverId=fields.orderer=fields.ordererPhone="";
 else if(form===reservationOrdererForm&&fields.hotelId){
  // The hotel stays on the course; the directory choice only overrides its commission recipient.
  if(fields.hotelOrdererMode==="directory"&&!fields.ordererDriverId)throw Error("Choisis un chauffeur du répertoire comme apporteur.");
  if(fields.hotelOrdererMode!=="directory")fields.ordererDriverId=fields.orderer=fields.ordererPhone="";
 }
 const from=String(fields.from||"").trim(),to=String(fields.to||"").trim();
 if(!fields.orderKind&&kind!=="reservation"&&(!from||!to))throw Error("Renseigne le départ et la destination.");
 const currentDay=doubleTreeCore.paymentDay(now),currentTime=doubleTreeTime(now);
 if(kind==="direct"&&fields.date&&fields.date!==currentDay&&!fields.time)throw Error("Renseigne l’heure prévue pour ce jour.");
 const date=fields.date||(kind==="direct"?currentDay:"");
 const time=fields.time||(kind==="direct"?currentTime:"");
 if(kind!=="reservation"&&(!date||!time))throw Error("Renseigne la date et l’heure.");
 return {
  fields,movedToTomorrow,
  course:{kind,...(linkedDoubleTree?{doubleTreeCommissionPot:doubleTreeEntry(form,hotel,[],time,now).pot}:{}),...(kind==="direct"?{directScheduled:!!fields.time}:{}),from,to,date,time,
   fixedPriceCents:entryCents(fields.fixedPrice||""),notes:String(fields.notes||"").trim().slice(0,500),
   commissionCents:Number(fields.commission||0)*100,
   ...(fields.commissionPayment==="on-site"?{commissionPaidOnSite:true}:{}),
   stops:readDraftStops(form),direction:fields.direction,vehicle:fields.vehicle||(kind==="reservation"?"":"car"),
   client:String(fields.client||"").trim(),room:String(fields.room||"").trim().slice(0,40),
   phone:String(fields.phone||"").trim(),
   orderer:String(fields.orderer||"").trim(),ordererPhone:String(fields.ordererPhone||"").trim(),
   ...(date&&time?{scheduledAt:date+"T"+time,initialScheduledAt:date+"T"+time}:{})}
 };
}
document.addEventListener("submit",e=>{
 const free=e.target.closest("#free-ride-form");if(free){e.preventDefault();safe(()=>{
   if(!free.reportValidity())return;
   const fields=Object.fromEntries(new FormData(free)),now=new Date();
   const from=String(fields.from||"").trim().slice(0,250),to=String(fields.to||"").trim().slice(0,250);
   const state=controller.snapshot(),hotel=state.hotels.find(x=>x.id===fields.hotelId),contacts=state.contacts.filter(x=>x.hotelId===hotel?.id);
   const entry=doubleTreeEntry(free,hotel,contacts,"",now);
   const contact=entry?entry.representative:contacts.find(x=>x.id===fields.contactId);
   const date=entry?doubleTreeCore.paymentDay(now):localDate(now),time=entry?doubleTreeTime(now):localTime(now);
   const id=newId();controller.startFree({id,from,to,hotelId:hotel?.id||null,hotelName:hotel?.name||"",contactId:contact?.id||null,contactName:contact?.name||"",stops:readDraftStops(free),...formPlaceRefs(free),client:String(fields.label||"").trim().slice(0,160),notes:String(fields.notes||"").trim().slice(0,500),fixedPriceCents:entryCents(fields.fixedPrice||""),vehicle:fields.vehicle||"car",date,time,scheduledAt:date+"T"+time,...(entry?{doubleTreeCommissionPot:entry.pot}:{})});
   playRideSound("started");
   selected=id;activateCourseBubble(current());$('amount').value="";clearCourseDraft(free);free.reset();show("ride");if(target(current()))launchWaze(current());
 });return;}
 const form=e.target.closest("form[data-kind]");if(!form)return;e.preventDefault();
 safe(()=>{
  const draft=readPlannedCourse(form);
  if(!draft)return;
  const {fields,course}=draft;
  const s=controller.snapshot(),hotel=s.hotels.find(x=>x.id===fields.hotelId),contacts=s.contacts.filter(x=>x.hotelId===hotel?.id),driver=s.drivers.find(x=>x.id===fields.driverId);
  const contact=course.doubleTreeCommissionPot?doubleTreeRepresentative(contacts,course.doubleTreeCommissionPot):contacts.find(x=>x.id===fields.contactId);
  const orderer=s.drivers.find(x=>x.id===fields.ordererDriverId);
  if(fields.ordererDriverId&&!orderer)throw Error("Apporteur introuvable.");
  if((fields.hotelId&&!hotel)||(fields.contactId&&!contact)||(fields.driverId&&!driver))throw Error("Répertoire modifié : vérifier la sélection.");
  // Resolve only the requested recipient, never the client's phone or a similar name.
  const quaiDefault=!orderer&&!course.orderer&&!course.doubleTreeCommissionPot&&
   window.TaxiCleanCore.quaiHembeekCommission(course.from,course.to);
  const quaiContact=quaiDefault?window.TaxiCleanCore.quaiHembeekContact(s.contacts,s.drivers):null;
  const recipient=orderer?apporteurDriverFields(orderer):quaiContact?.kind==="driver"?apporteurDriverFields(quaiContact.row):
   quaiContact?{commissionDirectoryContactId:quaiContact.row.id,orderer:quaiContact.row.name,ordererPhone:quaiContact.row.phone||""}:{};
  controller.plan({id:newId(),...course,...recipient,...formPlaceRefs(form),hotelId:hotel?.id||null,hotelName:hotel?.name||"",contactId:quaiDefault?null:contact?.id||null,contactName:quaiDefault?"":contact?.name||"",driverId:driver?.id||null,driverName:driver?.name||"Moi",driverPhone:driver?.phone||"",driverIsMe:!driver});
  clearCourseDraft(form);form.reset();show("home");
  message(draft.movedToTomorrow?"Course enregistrée pour demain à "+course.time+".":"Course enregistrée dans le planning.");
 });
});
document.addEventListener("click",e=>{
 const b=e.target.closest("button");if(!b||b.disabled)return;
 if(b.closest("#hotel-contact-actions"))b.closest("details").open=false;
 if(b.dataset.course){safe(()=>{tipDraft=null;selected=b.dataset.course;const c=current();if(!c)throw Error("Course inconnue");$('amount').value=c.paymentDraftCents?(c.paymentDraftCents/100).toFixed(2).replace(".",","):"";show(activeCoursePage(c));if(c.status==="payment_pending")recoverSumUp();});return;}
 if(b.id==="receipt-profile-import"){safe(()=>{if(!signatureEditing)throw Error("Profil protégé.");if(typeof window.TaxiReceipt?.importProfile!=="function")throw Error("Import disponible sur Android.");window.TaxiReceipt.importProfile();});return;}
 if(b.id==="receipt-profile-save"){safe(()=>{if(!signatureEditing)throw Error("Profil protégé.");if(!confirm("Enregistrer ce profil et cette signature pour les prochains reçus espèces ? Les anciens reçus restent inchangés."))return;controller.setReceiptProfile({driverNumber:$("receipt-driver").value.trim(),enabled:$("signature-enabled").checked,strokes:signatureStrokes.filter(s=>s.length>=2),...(signaturePng?{signaturePng}:{})});loadReceiptProfile();message("Préférences de reçu enregistrées.");});return;}
 if(b.id==="signature-clear"){if(!signatureEditing||!confirm("Effacer la signature du brouillon ? La signature enregistrée reste intacte tant que tu ne confirmes pas."))return;signaturePng="";signatureStrokes=[];activeStroke=null;$("signature-enabled").checked=false;drawSignature(pad,[]);return;}
 if(b.id==="receipt-open"){safe(()=>openReceipt(successCourse,"success"));return;}
 if(b.dataset.receiptCourse){safe(()=>openReceipt(b.dataset.receiptCourse,"archives",b.dataset.receiptRectified==="true"));return;}
 if(b.id==="receipt-back"){safe(()=>show(receiptReturn));return;}
 if(b.id==="receipt-preview-retry"){safe(()=>requestReceiptPreview());return;}
 if(b.id==="receipt-confirm-preview"){safe(()=>{if(!previewReady||previewConfirmed||$("receipt").hidden)throw Error("Aperçu non disponible.");const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";if(typeof window.TaxiReceipt?.confirmPng!=="function")throw Error("Confirmation Android indisponible.");b.disabled=true;$("receipt-status").textContent="Conservation du reçu…";window.TaxiReceipt.confirmPng(String(previewSequence),JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse)),!cash);});return;}
 if(b.dataset.receiptChannel==="qr"){safe(()=>{
  if(!previewConfirmed||!previewReady||$("receipt").hidden||typeof window.TaxiReceipt?.showQr!=="function")throw Error("QR disponible sur Android après confirmation du reçu.");
  const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";
  window.TaxiReceipt.showQr(String(previewSequence),JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse)),!cash);
 });return;}
 if(["whatsapp-link","whatsapp"].includes(b.dataset.receiptChannel)){safe(()=>{
  if(!previewConfirmed||$("receipt").hidden)throw Error("Confirme d’abord le reçu.");
  const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";
  const payload=JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse));
  let number=($("receipt-phone").value||"").replace(/[\s().-]/g,"");
  if(number.startsWith("00"))number="+"+number.slice(2);
  else if(/^0[1-9][0-9]{7,8}$/.test(number))number="+32"+number.slice(1);
  if(!/^\+[1-9][0-9]{6,14}$/.test(number))throw Error("Saisis le numéro du client (047… ou +32…).");
  if(typeof window.TaxiReceipt?.shareWhatsAppLink!=="function")throw Error("Envoi WhatsApp ciblé indisponible. Aucun partage lancé.");
  window.TaxiReceipt.shareWhatsAppLink(String(previewSequence),payload,!cash,number);
 });return;}
 if(b.dataset.receiptChannel==="whatsapp-png"){safe(()=>{
  if(!previewConfirmed||$("receipt").hidden||typeof window.TaxiReceipt?.shareWhatsApp!=="function")throw Error("Partage PNG indisponible.");
  const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";
  window.TaxiReceipt.shareWhatsApp(String(previewSequence),JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse)),!cash);
 });return;}
 if(b.dataset.receiptChannel==="sms"){safe(()=>{
  if(!previewConfirmed||$("receipt").hidden||typeof window.TaxiReceipt?.shareSms!=="function")throw Error("SMS indisponible.");
  let number=($("receipt-phone").value||"").replace(/[\s().-]/g,"");
  if(number.startsWith("00"))number="+"+number.slice(2);
  if(!/^(?:\+[1-9][0-9]{6,14}|[0-9]{6,15})$/.test(number))throw Error("Saisis un numéro de téléphone valide.");
  const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";
  window.TaxiReceipt.shareSms(String(previewSequence),JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse)),!cash,number);
 });return;}
 if(b.id==="receipt-share-pdf"){safe(()=>{if(!previewConfirmed||!previewReady||$("receipt").hidden||typeof window.TaxiReceipt?.sharePdf!=="function")throw Error("Confirme d’abord le reçu.");const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";const raw=JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse));if(typeof window.TaxiReceipt.sharePng==="function")window.TaxiReceipt.sharePng(String(previewSequence),raw,!cash);else window.TaxiReceipt.sharePdf(String(previewSequence),raw,!cash);});return;}
 if(b.id==="receipt-print-pdf"){safe(()=>{
  if(!previewConfirmed||!previewReady||$("receipt").hidden||typeof window.TaxiReceipt?.sharePdf!=="function")throw Error("Confirme d’abord le reçu.");
  const c=controller.snapshot().courses.find(x=>x.id===receiptCourse),cash=c?.payment?.method==="cash";
  if(!usesTransportTaxiReceipt(c))throw Error("Modèle de reçu indisponible.");
  window.TaxiReceipt.sharePdf(String(previewSequence),JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse)),!cash);
 });return;}
 if(b.id==="receipt-verify"){safe(()=>{receiptData(receiptCourse);const p=controller.snapshot().courses.find(x=>x.id===receiptCourse).payment;if($("receipt").hidden||typeof window.TaxiReceipt?.retrieve!=="function")throw Error("Consultation disponible sur Android.");window.TaxiReceipt.retrieve(p.reference,p.amountCents);});return;}
 if(b.id==="receipt-configure"){safe(()=>{receiptData(receiptCourse);const p=controller.snapshot().courses.find(x=>x.id===receiptCourse).payment;if($("receipt").hidden||typeof window.TaxiReceipt?.configure!=="function")throw Error("Configuration disponible sur Android.");window.TaxiReceipt.configure(p.reference,p.amountCents);});return;}
 if(b.dataset.receiptChannel==="email"){safe(()=>{
  if(!previewConfirmed||!previewReady||$("receipt").hidden||typeof window.TaxiReceipt?.emailPdf!=="function")throw Error("Envoi PDF disponible sur Android après confirmation du reçu.");
  const to=$("receipt-email").value.trim();
  if(to.length>254||!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to))throw Error("Saisis une adresse e-mail valide.");
  const cash=controller.snapshot().courses.find(x=>x.id===receiptCourse)?.payment?.method==="cash";
  window.TaxiReceipt.emailPdf(String(previewSequence),JSON.stringify(cash?cashReceipt(receiptCourse):cardReceipt(receiptCourse)),!cash,to);
 });return;}
 if(b.dataset.receiptChannel){message("Envoi sécurisé non encore disponible.",true);return;}
 if(b.id==="success-home"||b.id==="receipt-close-course"){safe(()=>{
  const id=b.id==="receipt-close-course"?receiptCourse:successCourse;
  if(id){markReceiptClosure(id,false);syncCourseBubble(controller.snapshot());}
  renderLists();show("planning");
 });return;}
 if(b.id==="ride-amount-return"){safe(returnFromRideAmount);return;}
 if(b.id==="ride-amount-finish"){safe(()=>{
  const c=current();
  if($("ride-amount").hidden||c?.status!=="in_progress"||!arrivalWasDisplayed(c)||nextStop(c))throw Error("L’arrivée doit être confirmée.");
  persistRideAmount();
  controller.finish(c.id);show("payment");
 });return;}
 if(b.id==="ride-confirm-loaded"){safe(()=>{
  const c=current();if($("ride").hidden||b.hidden||c?.status!=="planned")return;
  if(personalPickup(c))choosePickupOnSite(c);else loadFromPlanning(c,()=>show("ride"));
 });return;}
 if(b.id==="ride-next"){safe(()=>{
  const c=current();if(!c)throw Error("Course inconnue");
  if(c.status==="planned"){
   if(!c.from||c.driverIsMe===false&&c.driverId||isPickupReady(c))loadFromPlanning(c,()=>show("ride"));
   else launchWaze(c);
  }
  else if(c.status==="loaded"){controller.start(c.id);playRideSound("started");activateCourseBubble(current());show("ride");if(target(current()))launchWaze(current());else message("Course démarrée. Ajoute une destination pour ouvrir Waze.",true);}
  else if(c.status==="in_progress"){
   if(nextStop(c))continueAfterStop(c,c.stopIndex||0,c.routeRevision||0);
   else if(usesArrivalReview(c)||arrivalWasDisplayed(c)||window.TaxiCleanCore.isBruFareDestination(controller.snapshot(),c))showFinalArrival(c,true);
   else{controller.finish(c.id);playRideSound("arrived");show("payment");}
  }
  else if(c.status==="awaiting_payment")show("payment");
  else throw Error("Action incompatible avec le statut de la course.");
 });return;}
 if(b.dataset.dirAction){safe(()=>directoryAction(b));return;}
 if(b.id==="hotel-cancel"){
  const returnToContacts=returnToContactsAfterHotel;resetHotel();
  if(returnToContacts)openDirectoryTab("contacts");
  return;
 }
 if(b.id==="person-cancel"){clearPerson();return;}
 if(b.id==="pick-contact"||b.id==="pick-driver"){safe(()=>pickPerson(b.id==="pick-contact"?"contacts":"drivers"));return;}
 if(b.id==="directory-delete-cancel"){clearDelete();return;}
 if(b.id==="directory-delete-confirm"){safe(()=>{if(!deleteDraft)throw Error("Aucune suppression à confirmer.");controller.removeDirectory(deleteDraft.kind,deleteDraft.id);clearDelete();clearPerson();resetHotel();renderDirectory();message("Suppression locale effectuée.");});return;}
 if(b.id==="clear-ride-history"){safe(()=>{
  if($('accounts').hidden)return;
  const state=controller.snapshot();
  if(!confirm("Effacer "+state.courses.length+" course(s), le planning, l’historique, les encaissements et les recettes journalières de Mon Taxi Pro ? Les dépenses, le carburant, le répertoire, la signature et les réglages seront conservés."))return;
  controller.clearRideHistory();clearRestore();selected=null;renderLists();loadAccountFields();message("Courses et encaissements effacés.");
 });return;}
 if(b.id==="backup-export"){safe(()=>{
  if($('accounts').hidden||typeof window.TaxiBackup?.exportJson!=="function")throw Error("Sauvegarde disponible sur Android.");
  window.TaxiBackup.exportJson(controller.backup());
 });return;}
 if(b.id==="backup-import"){safe(()=>{
  if($('accounts').hidden||typeof window.TaxiBackup?.pickJson!=="function")throw Error("Restauration disponible sur Android.");
  if(controller.snapshot().courses.some(c=>c.status==="payment_pending"||c.refundPending))throw Error("Paiement en attente : restauration interdite.");
  clearRestore();window.TaxiBackup.pickJson();
 });return;}
 if(b.id==="backup-cancel"){clearRestore();return;}
 if(b.id==="backup-restore"){safe(()=>{
  if($('accounts').hidden||!restoreDraft)throw Error("Aucune sauvegarde à restaurer.");
  if(typeof window.TaxiBackup?.approveRestore!=="function")throw Error("Restauration disponible sur Android.");
  window.TaxiBackup.approveRestore(); 
 });return;}
 if(b.id==="associate-sumup"){safe(()=>{
  const c=current(),cents=paymentSettingsAmount(c);
  if($("settings").hidden||c?.status!=="awaiting_payment"||cents<100||cents>9999900)throw Error("Saisis d’abord le montant à retrouver.");
  if(typeof window.TaxiSumUp?.findReceipt!=="function")throw Error("Recherche SumUp indisponible sur cet appareil.");
  window.TaxiSumUp.findReceipt(c.id,cents);
 });return;}
 if(b.id==="pay-sumup"){safe(()=>{
  const c=current();if(c?.status!=="awaiting_payment"||$('payment').hidden)throw Error("La course doit être terminée avant le paiement.");
  const cents=readCashCents($('amount').value);
  if(cents<100||cents>9999900)throw Error("Montant terminal : de 1 à 99 999 euros.");
  controller.savePaymentDraft(c.id,cents,false,tipFor(cents));
  sumupDraft={id:c.id,cents};playRideSound("checkout");show("sumup");
 });return;}
 if(b.id==="sumup-confirm"){safe(()=>{
  const c=current(),draft=sumupDraft;
  if($('sumup').hidden||!draft||draft.id!==c?.id||c.status!=="awaiting_payment")throw Error("Aucun paiement carte à confirmer.");
  if(typeof window.TaxiSumUp?.checkout!=="function")throw Error("Terminal disponible uniquement sur Android.");
  const localReceipt=$("sumup-local-receipt").checked;
  if(localReceipt&&typeof window.TaxiSumUp.checkoutWithLocalReceipt!=="function")throw Error("Retour direct non disponible sur cette version.");
  const attempt=newId();
  controller.beginSumUp(c.id,draft.cents,attempt);
  show("sumup");
  try{
   if(localReceipt)window.TaxiSumUp.checkoutWithLocalReceipt(c.id,attempt,draft.cents);else window.TaxiSumUp.checkout(c.id,attempt,draft.cents);
  }catch(error){paymentDiagnosticText(error.message||"Retour du terminal indisponible.",current());$("sumup-message").textContent="Paiement à vérifier";}
 });return;}
 if(b.id==="sumup-open-settings"||b.id==="payment-open-settings"){safe(()=>{show("settings");$("payment-settings").scrollIntoView({block:"start"});});return;}
 if(b.id==="sumup-settings-return"){safe(()=>{
  const c=current();
  if(c?.status==="payment_pending")show("sumup");
  else if(c?.status==="awaiting_payment"){
   if(c.lastPaymentAttempt&&c.paymentDraftCents>0&&!paymentSettingsDraft)showCardFailure(c);
   else{const cents=paymentSettingsAmount(c);show("payment");if(cents>0)$("amount").value=(cents/100).toFixed(2).replace(".",",");}
  }else show("planning");
 });return;}
 if(b.id==="sumup-online"){safe(refreshPendingPayment);return;}
 if(b.id==="sumup-associate-external"){safe(()=>{
  const c=current();
  if(c?.status!=="payment_pending"||$("settings").hidden)throw Error("Ouvre la course en attente.");
  if(typeof window.TaxiSumUp?.findReceipt!=="function")throw Error("Recherche SumUp indisponible sur cet appareil.");
  window.TaxiSumUp.findReceipt(c.id,c.payment.amountCents);
 });return;}
 if(b.id==="sumup-recover"){safe(()=>{const c=current();if($("settings").hidden||c?.status!=="payment_pending")throw Error("Aucune tentative à vérifier.");if(typeof window.TaxiSumUp?.recoverInterrupted==="function")window.TaxiSumUp.recoverInterrupted(c.id,c.payment.attemptId);else recoverSumUp();});return;}
 if(b.id==="sumup-finish-unpaid"){safe(()=>{
  const c=current(),dialog=$("sumup-finish-unpaid-dialog");
  if($("sumup").hidden||!c||c.unpaidExplicit||!["payment_pending","awaiting_payment"].includes(c.status))throw Error("La course n’est plus disponible.");
  dialog.dataset.courseId=c.id;
  dialog.dataset.attemptId=c.payment?.attemptId||"";
  $("sumup-finish-unpaid-note").textContent=c.status==="payment_pending"
   ?"La course passe dans l’historique. Aucun nouveau débit. Le paiement déjà lancé reste à vérifier."
   :"La course passe dans l’historique. Aucun paiement ne sera lancé.";
  dialog.showModal();
 });return;}
 if(b.id==="sumup-finish-unpaid-cancel"){$("sumup-finish-unpaid-dialog").close();return;}
 if(b.id==="sumup-finish-unpaid-confirm"){safe(()=>{
  const c=current(),dialog=$("sumup-finish-unpaid-dialog"),attempt=dialog.dataset.attemptId;
  if($("sumup").hidden||!dialog.open||!c||c.id!==dialog.dataset.courseId||c.unpaidExplicit)throw Error("La course n’est plus disponible.");
  if(attempt)controller.closePendingWithoutCapture(c.id,attempt);
  else{
   if(c.status!=="awaiting_payment"||sumupDraft?.id!==c.id)throw Error("Le statut du paiement a changé.");
   controller.savePaymentDraft(c.id,sumupDraft.cents,true,c.tipCents||0);
  }
  dialog.close();
  selected=null;cashDraft=null;sumupDraft=null;tipDraft=null;$("amount").value="";
  renderLists();show("planning");message(attempt?"Course clôturée. Paiement à vérifier dans l’historique.":"Course clôturée sans encaissement.");
 });return;}
 if(b.id==="finish-unpaid"){safe(()=>{
  const c=current();if(c?.status!=="awaiting_payment"||$('payment').hidden)throw Error("La course doit être terminée.");
  const raw=$('amount').value.trim();
  const cents=raw===""||/^0+(?:[,.]0{1,2})?$/.test(raw)?0:readCashCents(raw);controller.savePaymentDraft(c.id,cents,true,tipFor(cents));
  selected=null;cashDraft=null;sumupDraft=null;$('amount').value="";
  renderLists();show("planning");message("Course effectuée — non encaissée.");
 });return;}
 if(b.id==="pay-cash"){safe(()=>{
  const c=current();if(c?.status!=="awaiting_payment"||$('payment').hidden)throw Error("La course doit être terminée avant le paiement.");
  const cents=readCashCents($('amount').value);
  b.disabled=true;
  try{
   markReceiptClosure(c.id,true);
   const result=controller.cash(c.id,cents,tipFor(cents));
   cashDraft=null;selected=null;$('amount').value="";
   playConfirmedPayment();showPaymentSuccess(result);openReceipt(result.id,"success");
  }finally{b.disabled=false;}
 });return;}
 if(b.id==="cash-confirm"){safe(()=>{
  const c=current(),draft=cashDraft;
  if($('cash').hidden||!draft||c?.id!==draft.id||c.status!=="awaiting_payment")throw Error("Aucun paiement espèces à confirmer.");
  b.disabled=true;
  try{
   markReceiptClosure(draft.id,true);
   const result=controller.cash(draft.id,draft.cents);
   cashDraft=null;selected=null;$('amount').value="";
   playConfirmedPayment();showPaymentSuccess(result);openReceipt(result.id,"success");
  }finally{b.disabled=false;}
 });return;}
 if(b.id==="change-destination"||b.id==="continue-course"){safe(()=>{const c=current();if(!c||!["in_progress","awaiting_payment"].includes(c.status)||c.unpaidExplicit)throw Error("Course non disponible");$("new-destination").value="";setFieldPlaceRef($("new-destination"),null);$("destination-change").dataset.returnPage=b.id==="continue-course"?"payment":"ride";show("destination-change");});return;}
 if(b.id==="destination-cancel"){safe(()=>show($("destination-change").dataset.returnPage));return;}
 if(b.id==="destination-launch"){safe(()=>{const c=current();if(!c)throw Error("Course inconnue");if(typeof window.TaxiContacts?.navigateWaze!=="function")throw Error("Waze est disponible uniquement dans l’application Android.");const next=controller.changeDestination(c.id,$("new-destination").value,fieldPlaceRef($("new-destination")));tipDraft=null;if(c.tipCents>0)$("amount").value=next.paymentDraftCents?(next.paymentDraftCents/100).toFixed(2).replace(".",","):"";show("ride");launchWaze(next);});return;}
 if(b.id==="waze-reopen"){safe(()=>{const c=current();if(!c)throw Error("Course inconnue");launchWaze(c);});return;}
 if(b.id==="waze-overlay"){safe(()=>{if(!["planned","loaded","in_progress"].includes(current()?.status))throw Error("Aucune course en cours.");if(typeof window.TaxiContacts?.enableWazeOverlay!=="function")throw Error("Disponible uniquement sur Android.");window.TaxiContacts.enableWazeOverlay();});return;}
 if(b.id==="dispatch-call"||b.id==="dispatch-sms"){safe(()=>{
  const driver=controller.snapshot().drivers.find(d=>d.id===$("dispatch-driver").value);
  const number=(driver?.phone||"").replace(/[ ().-]/g,"");
  if(!/^\+?[0-9]{3,20}$/.test(number))throw Error("Choisis un chauffeur avec un numéro valide.");
  if(!window.TaxiContacts?.open)throw Error("Disponible sur Android.");
  window.TaxiContacts.open(b.id==="dispatch-call"?"tel:"+number:"sms:"+number+"?body="+encodeURIComponent($("dispatch-body").value));
 });return;}
 const id=b.dataset.page||b.dataset.go;if(id)safe(()=>{
  show(id);
  if(id==="directory"&&["hotels-sort","contacts-sort","drivers-sort"].includes(b.dataset.jump)){openDirectoryTab(b.dataset.jump.split("-")[0]);window.scrollTo(0,0);}else if(b.dataset.jump){const target=$(b.dataset.jump);const panel=b.dataset.jump==="entry-expense"?(target.closest(".field")||target):(target.closest(".card")||target);panel.scrollIntoView({block:"start"});}
 });
});
// The saved label belongs to the driver/transaction; Google POI names never enter persistent data.
// Driver-authored short labels only: never persist Google's returned POI name.
const personalPlaceLabelsKey="taxi:personal-place-labels:v1";
function personalPlaceLabels(){
 return Object.fromEntries((controller.snapshot().personalPlaces||[]).map(r=>[r.id,r.label]));
}
function mirrorPersonalPlaceLabels(){
 const labels=personalPlaceLabels();
 try{localStorage.setItem(personalPlaceLabelsKey,JSON.stringify(labels));}catch(_){}
}
function migratePersonalPlaces(){
 if(controller.snapshot().personalPlaces!==undefined)return;
 try{
  const legacy=JSON.parse(localStorage.getItem(personalPlaceLabelsKey)||"{}");
  if(legacy&&typeof legacy==="object"&&!Array.isArray(legacy)){
   const rows=Object.entries(legacy).filter(([id,label])=>window.TaxiCleanCore.validPlaceId(id)&&isReadablePlaceLabel(label)&&label.length<=250).map(([id,label])=>({id,label}));
   if(rows.length)controller.importPersonalPlaces(rows);
  }
 }catch(e){message("Noms personnalisés : migration à vérifier.",true);}
}
function personalPlaceLabel(id){const label=personalPlaceLabels()[id];return typeof label==="string"&&isReadablePlaceLabel(label)?label:null;}
const placeMigrationBackupKey=storeKey+":before-places-43";
const placeModel=window.TaxiCleanCore;
function migrateHotelIdentities(){
 const key=storeKey+":before-hotel-identities-2285";
 return controller.consolidateRegisteredHotels(hotelCatalog,raw=>{
  if(!localStorage.getItem(key))localStorage.setItem(key,raw);
  if(!localStorage.getItem(key))throw Error("Sauvegarde des hôtels impossible. Aucune fusion effectuée.");
 });
}
function migrateSavedCatalogue(){
 controller.migrateSavedPlaces(raw=>{
  if(!localStorage.getItem(placeMigrationBackupKey))localStorage.setItem(placeMigrationBackupKey,raw);
  if(!localStorage.getItem(placeMigrationBackupKey))throw Error("Sauvegarde des lieux impossible. Aucun lieu modifié.");
 });
 mirrorPersonalPlaceLabels();
}
let catalogueTab="places";
function openCatalogueDirectory(kind,item=null){
 show("directory");openDirectoryTab(kind);$("back-to-catalogue").hidden=false;
 if(item)directoryAction(localButton("","edit",kind,item.id));
 else if(kind==="drivers")$("add-driver").click();
 else $("hotel-name").focus();
}
function catalogueRow(root,label,subtitle,edit,remove){
 const card=document.createElement("article"),info=document.createElement("div"),title=document.createElement("strong");
 card.className="card catalogue-row";info.className="catalogue-info";title.textContent=label;info.append(title);
 if(subtitle){const sub=document.createElement("small");sub.textContent=subtitle;info.append(sub);}
 card.append(info);
 for(const [text,icon,action] of [["Modifier","✎",edit],["Supprimer","🗑",remove]]){
  const button=document.createElement("button");button.type="button";button.className="catalogue-action";
  button.textContent=icon;button.title=text;button.setAttribute("aria-label",text);
  if(text==="Supprimer")button.classList.add("danger-action");
  button.onclick=()=>safe(action);card.append(button);
 }
 root.append(card);
}
function renderPersonalPlaces(){
 const root=$("personal-places-list");root.replaceChildren();
 const q=$("saved-place-search").value,state=controller.snapshot(),places=catalogueTab==="places";
 $("catalogue-places").setAttribute("aria-pressed",String(places));
 $("catalogue-drivers").setAttribute("aria-pressed",String(!places));
 $("saved-place-add").textContent=places?"Ajouter un lieu":"Ajouter un chauffeur";
 $("saved-places-backup").hidden=!places||!localStorage.getItem(placeMigrationBackupKey);
 function remove(kind,item){
  if(confirm("Supprimer "+item.name+" du répertoire local ? Les courses enregistrées restent intactes.")){
   controller.removeDirectory(kind,item.id);renderPersonalPlaces();
  }
 }
 if(!places){
  for(const driver of state.drivers.filter(d=>directorySearchMatch(d,q)).sort((a,b)=>a.name.localeCompare(b.name,"fr"))){
   catalogueRow(root,driver.name,driver.phone,()=>openCatalogueDirectory("drivers",driver),()=>remove("drivers",driver));
  }
 }else{
  const heading=text=>{const h=document.createElement("h3");h.textContent=text;root.append(h);};
  const hotels=activeHotels(state).filter(h=>directorySearchMatch(h,q,state.contacts.filter(c=>c.hotelId===h.id).map(c=>c.name+" "+c.phone).join(" "))).sort((a,b)=>hotelLabel(a).localeCompare(hotelLabel(b),"fr"));
  if(hotels.length){
   heading("Établissements du répertoire");
   for(const hotel of hotels)catalogueRow(root,hotelLabel(hotel),[hotelContactSummary(hotel,state),state.hotels.some(h=>h.id!==hotel.id&&directoryKey(hotelLabel(h))===directoryKey(hotelLabel(hotel)))&&hotelOptionLabel(hotel,state).slice(hotelLabel(hotel).length+3)].filter(Boolean).join(" · "),()=>openCatalogueDirectory("hotels",hotel),()=>remove("hotels",hotel));
  }
  const rows=[...(state.savedPlaces||[])],represented=new Set(rows.map(r=>r.googleId));
  for(const old of state.personalPlaces||[])if(!represented.has(old.id))rows.push({id:"old-"+old.id,legacyId:old.id,googleId:old.id,label:old.label,address:"",...(old.gps?{pickup:old.gps}:{})});
  const matching=rows.filter(r=>directorySearchMatch({name:r.label,address:r.address},q)).sort((a,b)=>a.label.localeCompare(b.label,"fr"));
  if(matching.length)heading("Mes lieux Waze");
  for(const row of matching){
   const hotel=state.hotels.find(h=>h.id===row.hotelId);
   const detail=[row.address,hotel&&hotelOptionLabel(hotel,state),row.point&&"Point commun",row.pickup&&"Prise en charge",row.dropoff&&"Dépose"].filter(Boolean).join(" · ");
   catalogueRow(root,row.label,detail,()=>openSavedPlace(row),()=>{
    if(!confirm("Supprimer ce lieu ? Les courses existantes restent intactes."))return;
    if(row.legacyId){controller.removePersonalPlace(row.legacyId);mirrorPersonalPlaceLabels();}
    else controller.removeSavedPlace(row.id);
    renderPersonalPlaces();
   });
  }
 }
 if(!root.children.length)root.textContent="Aucun résultat.";
}
for(const [id,tab] of [["catalogue-places","places"],["catalogue-drivers","drivers"]]){
 $(id).onclick=()=>{catalogueTab=tab;$("saved-place-search").value="";renderPersonalPlaces();};
}
let savedPlaceDraft=null,savedPlaceField=null,savedPlaceSeed=null;
const savedPlacePointTitles={point:"Point commun",pickup:"Prise en charge",dropoff:"Dépose"};
function openSavedPlace(row={},field=null,seed=null){
 savedPlaceField=field;savedPlaceDraft={...row};savedPlaceSeed=seed;
 $("saved-place-label").value=row.label||"";
 $("saved-place-address").value=row.address||"";
 const state=controller.snapshot();
 const view=hotelDirectoryView(state),canonical=visibleHotelFor(view,row.hotelId);
 const old=state.hotels.find(h=>h.id===row.hotelId);
 const hotels=[...view.hotels,...(!canonical&&old?[old]:[])];
 selectOptions($("saved-place-hotel"),hotels.map(h=>({...h,name:hotelOptionLabel(h,state)})),"Aucun (lieu simple)",canonical?.id||row.hotelId||"");
 $("saved-place-hotel-edit").hidden=!$("saved-place-hotel").value;
 $("saved-place-error").textContent="";
 renderSavedPlacePoints();$("saved-place-editor").showModal();
}
function renderSavedPlacePoints(){
 const root=$("saved-place-points");root.replaceChildren();
 for(const [role,title] of Object.entries(savedPlacePointTitles)){
  const line=document.createElement("div"),pick=document.createElement("button");pick.type="button";
  pick.dataset.mapRole=role;pick.textContent=title+" : "+(savedPlaceDraft[role]?"modifier dans Waze":"choisir dans Waze");
  pick.onclick=()=>openSavedWaze(role);line.append(pick);
  if(savedPlaceDraft[role]){const remove=document.createElement("button");remove.type="button";remove.textContent="Retirer ce point";remove.setAttribute("aria-label","Retirer : "+title);remove.onclick=()=>{delete savedPlaceDraft[role];renderSavedPlacePoints();};line.append(remove);}
  root.append(line);
 }
}
$("saved-place-search").oninput=renderPersonalPlaces;
$("saved-place-add").onclick=()=>catalogueTab==="places"?openSavedPlace():openCatalogueDirectory("drivers");
$("saved-place-hotel").onchange=()=>{$("saved-place-hotel-edit").hidden=!$("saved-place-hotel").value;};
let savedPlaceOpenHotel=false;
$("saved-place-hotel-edit").onclick=()=>{
 savedPlaceOpenHotel=true;
 try{$("saved-place-form").requestSubmit();}finally{savedPlaceOpenHotel=false;}
};
$("saved-place-cancel").onclick=()=>$("saved-place-editor").close();
$("saved-places-backup").onclick=()=>safe(()=>{
 const raw=localStorage.getItem(placeMigrationBackupKey);
 if(!raw||typeof window.TaxiBackup?.exportJson!=="function")throw Error("Export disponible dans Mon Taxi Pro Android.");
 window.TaxiBackup.exportJson(raw);
});
$("saved-place-form").onsubmit=e=>{
 e.preventDefault();
 try{
  const {legacyId,...rest}=savedPlaceDraft;
  const row={...rest,id:legacyId?newId():rest.id||newId(),label:$("saved-place-label").value.trim(),address:$("saved-place-address").value.trim(),hotelId:$("saved-place-hotel").value||null};
  if(legacyId){controller.saveSavedPlace(row,legacyId);mirrorPersonalPlaceLabels();}
  else controller.saveSavedPlace(row);
  if(savedPlaceField?.isConnected)acceptSavedPlace(savedPlaceField,row);
  $("saved-place-editor").close();
  if(!$("saved-places").hidden)renderPersonalPlaces();
  if(savedPlaceOpenHotel){
   const hotel=controller.snapshot().hotels.find(h=>h.id===row.hotelId);
   if(hotel){openCatalogueDirectory("hotels",hotel);$("hotel-apporteurs").open=true;}
  }
 }catch(error){$("saved-place-error").textContent=error.message;}
};
const savedWaze=$("saved-place-waze"),wazeInput=$("saved-waze-link"),savedMap=$("saved-place-map"),mapView=$("saved-map-view"),mapPhoto=$("saved-map-image"),mapPin=$("saved-map-pin");
let wazeDraft=null,mapState,mapSequence=0;
const mapStatus=text=>$("saved-map-state").textContent=text;
const wazeStatus=text=>$("saved-waze-state").textContent=text;
function wazeCoordinatesText(point){return point.latitude.toFixed(7)+", "+point.longitude.toFixed(7);}
function refreshSavedWaze(){
 const input=wazeInput.value.trim();
 wazeDraft.point=input?placeModel.parseWazePoint(input):null;
 $("saved-waze-confirm").disabled=!wazeDraft.point;
 $("saved-waze-preview").disabled=!(wazeDraft.point||(!input&&wazeDraft.old));
 wazeStatus(wazeDraft.point?"Point Waze : "+wazeCoordinatesText(wazeDraft.point):input?"Ce lien ne contient pas un point Waze précis. Partage un lieu, pas un trajet.":wazeDraft.old?"Point actuel : "+wazeCoordinatesText(wazeDraft.old):"");
}
function openSavedWaze(role){
 wazeDraft={role,old:savedPlaceDraft[role]||null,point:null};
 $("saved-waze-title").textContent=savedPlacePointTitles[role];
 wazeInput.value="";refreshSavedWaze();savedWaze.showModal();
}
wazeInput.oninput=refreshSavedWaze;
$("saved-waze-cancel").onclick=()=>savedWaze.close();
$("saved-waze-confirm").onclick=()=>{
 if(!wazeDraft?.point)return;
 savedPlaceDraft[wazeDraft.role]={...wazeDraft.point};
 renderSavedPlacePoints();savedWaze.close();
};
$("saved-waze-open").onclick=()=>{
 const api=window.TaxiContacts;
 if(typeof api?.openSavedPlaceWaze!=="function"){wazeStatus("Ouvre Waze sur ton téléphone puis colle le lien du lieu.");return;}
 const point=wazeDraft.point||wazeDraft.old||savedPlaceDraft.point||savedPlaceSeed;
 const query=($("saved-place-address").value.trim()||$("saved-place-label").value.trim()).slice(0,250);
 api.openSavedPlaceWaze(query,!!point,point?.latitude||0,point?.longitude||0);
};
$("saved-waze-paste").onclick=()=>{
 if(typeof window.TaxiContacts?.pasteWazePoint==="function")window.TaxiContacts.pasteWazePoint();
 else {wazeInput.focus();wazeStatus("Colle le lien dans le champ.");}
};
window.addEventListener("taxi-waze-point-paste",e=>{
 if(!savedWaze.open)return;
 const value=e.detail?.text;
 if(typeof value==="string"&&value.trim()){wazeInput.value=value;refreshSavedWaze();}
 else wazeStatus("Aucun lien dans le presse-papiers. Copie d’abord le lien depuis Waze.");
});
window.addEventListener("taxi-waze-point-error",()=>{if(savedWaze.open)wazeStatus("Waze n’est pas disponible sur ce téléphone. Tu peux toujours coller un lien Waze.");});
$("saved-waze-preview").onclick=()=>{
 const point=wazeDraft.point||wazeDraft.old;if(!point)return;
 const radius=6378137,lat=Math.max(-85,Math.min(85,point.latitude));
 mapState={point,center:{x:radius*point.longitude*Math.PI/180,y:radius*Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))},scale:.45,satellite:false};
 $("saved-map-title").textContent=savedPlacePointTitles[wazeDraft.role]+" · aperçu";
 $("saved-map-layer").setAttribute("aria-pressed","false");
 mapPin.style.left="50%";mapPin.style.top="50%";mapPin.hidden=false;
 savedMap.showModal();requestAnimationFrame(requestSavedMap);
};
function requestSavedMap(){
 if(!savedMap.open)return;
 const w=Math.min(800,Math.round(mapView.clientWidth)),h=Math.min(1100,Math.round(mapView.clientHeight));
 if(w<1||h<1)return;
 const {x,y}=mapState.center,scale=mapState.scale;
 const ex=scale*mapView.clientWidth/2,ey=scale*mapView.clientHeight/2,token=String(++mapSequence);
 mapPhoto.hidden=true;mapStatus("Chargement de l’aperçu…");
 if(!window.TaxiLocation?.placeMap){mapStatus("Aperçu disponible sur Android. Le point Waze reste sélectionné.");return;}
 window.TaxiLocation.placeMap(token,mapState.satellite,x-ex,y-ey,x+ex,y+ey,w,h);
}
window.addEventListener("taxi-place-map",e=>{
 if(!savedMap.open||e.detail?.token!==String(mapSequence))return;
 if(!e.detail.image){mapStatus("Aperçu indisponible. Le point choisi dans Waze reste sélectionné.");return;}
 mapPhoto.src="data:image/jpeg;base64,"+e.detail.image;mapPhoto.hidden=false;
 mapStatus(mapState.satellite?"Imagerie aérienne © IGN Belgique":"© Les contributeurs d’OpenStreetMap");
});
function zoomMap(factor){mapState.scale=Math.max(.16,Math.min(200,mapState.scale*factor));requestSavedMap();}
$("saved-map-plus").onclick=()=>zoomMap(.5);
$("saved-map-minus").onclick=()=>zoomMap(2);
$("saved-map-layer").onclick=()=>{mapState.satellite=!mapState.satellite;$("saved-map-layer").setAttribute("aria-pressed",String(mapState.satellite));requestSavedMap();};
$("saved-map-cancel").onclick=()=>savedMap.close();
new ResizeObserver(()=>{if(savedMap.open)requestSavedMap();}).observe(mapView);
function legacyPickupRef(id){
 const row=(controller.snapshot().personalPlaces||[]).find(r=>r.id===id);
 return row?.gps?placeModel.savedPlaceRef({point:row.gps},true):id;
}
function savedPlaceIsPickup(field){return field.name==="from";}
function savedPlaceMenuLabel(row){return placeModel.isSavedWazeLink(row.label)?placeModel.savedRoutingLabel(row):row.label;}
function savedPlaceAddressLabel(row,pickup){
 return placeModel.savedRoutingRef(row,pickup)?placeModel.savedRoutingLabel(row):row.address||row.label;
}
function acceptSavedPlace(field,row){
 const pickup=savedPlaceIsPickup(field),ref=placeModel.savedRoutingRef(row,pickup);
 // A manual address without map coordinates remains routable without Google.
 const state=controller.snapshot(),hotel=hotelForSavedDirectoryPlace(hotelDirectoryView(state),row,true);
 return assignAddress(field,hotel?hotelBookingLabel(hotel):savedPlaceAddressLabel(row,pickup),ref||null,true,hotel?{...row,hotelId:hotel.id}:row);
}
migratePersonalPlaces();
safe(migrateSavedCatalogue);
safe(migrateHotelIdentities);
safe(()=>controller.repairSavedWazeCourseLabels(raw=>{
 const key=storeKey+":before-waze-labels-2289";
 if(!localStorage.getItem(key))localStorage.setItem(key,raw);
 if(!localStorage.getItem(key))throw Error("Sauvegarde des réservations indisponible.");
}));
const fieldPlaceRefs=new WeakMap(),fieldPlaceMetadata=new WeakMap();
const validPlaceRef=id=>window.TaxiCleanCore.validPlaceId(id);
function setFieldPlaceRef(field,id){
 if(field&&validPlaceRef(id)&&field.value.trim())fieldPlaceRefs.set(field,{id,label:field.value});
 else if(field)fieldPlaceRefs.delete(field);
}
function fieldPlaceRef(field){
 const ref=field&&fieldPlaceRefs.get(field);
 return ref&&ref.label===field.value&&validPlaceRef(ref.id)?ref.id:null;
}
function formPlaceRefs(form){
 const stops=[...form.querySelectorAll("[data-stop-address]")].filter(field=>field.value.trim()).map(fieldPlaceRef);
 const refs={from:fieldPlaceRef(form.elements.namedItem("from")),to:fieldPlaceRef(form.elements.namedItem("to")),stops};
 return refs.from||refs.to||stops.some(Boolean)?{placeRefs:refs}:{};
}
function restoreFormPlaceRefs(form,refs){
 if(!refs)return;
 for(const key of ["from","to"])setFieldPlaceRef(form.elements.namedItem(key),refs[key]);
 [...form.querySelectorAll("[data-stop-address]")].filter(field=>field.value.trim()).forEach((field,i)=>setFieldPlaceRef(field,refs.stops?.[i]));
}
function assignAddress(field,label,id=null,notifyInput=true,meta=null){
 const value=String(label||"").trim().slice(0,250);
 if(!isReadablePlaceLabel(value))return false;
 field.value=value;
 if(notifyInput)field.dispatchEvent(new Event("input",{bubbles:true}));
 setFieldPlaceRef(field,id);
 if(meta)fieldPlaceMetadata.set(field,meta);else fieldPlaceMetadata.delete(field);
 field.dispatchEvent(new Event("change",{bubbles:true}));return true;
}
function acceptGoogleChoice(field,choice,nearby=false){
 if(!validPlaceRef(choice.placeId))return false;
 const own=registeredGooglePickupName(choice.label,choice.types,controller.snapshot().hotels);
 if(own)return assignAddress(field,own,choice.placeId,!nearby);
 // The suggested street address may be used for this course once confirmed.
 // Other Places labels are transient; keep the driver's own search text with the opaque ID.
 if(!nearby&&choice.types?.includes("street_address")){
  if(!window.confirm("Utiliser cette adresse pour cette course ?\n"+choice.label))return false;
  return assignAddress(field,choice.label,choice.placeId);
 }
 const label=nearby?window.prompt("Nom ou adresse de ce départ :",field.value):field.value.trim();
 if(label==null)return false;
 if(!isReadablePlaceLabel(label)){message("Saisis un nom ou une adresse, puis choisis le lieu proposé.",true);return false;}
 return assignAddress(field,label,choice.placeId,!nearby);

}
function words(value){
 return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
// Provider results must contain a human-readable place, never just a GPS pair.
function isReadablePlaceLabel(value){
 if(typeof value!=="string"||!value.trim())return false;
 const label=value.trim();
 return !/^[-+]?\d{1,3}(?:[.,]\d+)?\s*[,;\s]\s*[-+]?\d{1,3}(?:[.,]\d+)?$/.test(label);
}
// Registered places are ranked ahead of external suggestions, with room for a street address.
function uniqueHotelPlace(state,id){
 const places=(state.savedPlaces||[]).filter(row=>row.hotelId===id);
 return places.length===1?places[0]:null;
}
function favoriteAddressRows(state){
 const rows=[...(state.savedPlaces||[])].sort((a,b)=>a.label.localeCompare(b.label,"fr"));
 const seen=new Set(rows.map(r=>placeModel.locationKey(r.label)));
 for(const old of state.personalPlaces||[])if(!seen.has(placeModel.locationKey(old.label)))rows.push({label:old.label,address:"",googleId:old.id,...(old.gps?{pickup:old.gps}:{})});
 return rows;
}
function addressWordsMatch(query,label){
 const text=placeModel.locationKey(label);
 return placeModel.locationKey(query).split(" ").every(part=>text.includes(part));
}
function hotelForSavedDirectoryPlace(view,row,simplified){
 const byId=visibleHotelFor(view,row.hotelId);
 if(byId||row.hotelId||!simplified)return byId;
 const key=placeModel.locationKey(row.label),address=placeModel.locationKey(row.address);
 const matches=view.hotels.filter(h=>{
  const named=[h.name,h.alias,hotelLabel(h),...(view.aliases.get(h.id)||[])].some(x=>x&&placeModel.locationKey(x)===key);
  const knownAddress=placeModel.locationKey(h.address);
  const doubleTree=hotelLabel(h)==="DoubleTree by Hilton Brussels City";
  const doubleAlias=doubleTree&&placeModel.officialDirectoryHotelName({name:row.label,address:row.address})===hotelLabel(h);
  return (named||doubleAlias)&&(!!knownAddress&&knownAddress===address||doubleTree&&(!address||/^rue gineste 3(?: |$)/.test(address)));
 });
 return matches.length===1?matches[0]:null;
}
function favoriteSearchText(row,state){
 const view=hotelDirectoryView(state),hotel=hotelForSavedDirectoryPlace(view,row,true);
 return [row.label,row.address,hotel?.name,hotel?.alias,hotel?.address,hotelLabel(hotel),...(view.aliases.get(hotel?.id)||[])].filter(Boolean).join(" ");
}
const commonReservationDestinations=[
 ["Airport BRU","Aéroport Bruxelles Zaventem Brussels National"],
 ["Airport Charleroi","Aéroport Charleroi CRL Brussels South"],
 ["Gare du Midi",""],["Gare du Nord",""],["Gare Centrale",""],
 ["NATO","OTAN"],["Eurocontrol",""],["European Parliament","Parlement européen"]
];
function placeSuggestions(state,field){
 const view=hotelDirectoryView(state),rows=favoriteAddressRows(state),simplified=state.hotelDirectorySimplified;
 const linked=row=>hotelForSavedDirectoryPlace(view,row,true);
 const hotelWazeRow=hotel=>{
  const all=rows.filter(row=>linked(row)?.id===hotel.id&&(row.hotelId||row.address));
  const local=all.filter(row=>row.hotelId===hotel.id);
  const choose=list=>{
   const withRef=list.filter(row=>placeModel.savedRoutingRef(row,savedPlaceIsPickup(field)));
   const refs=new Set(withRef.map(row=>placeModel.savedRoutingRef(row,savedPlaceIsPickup(field))));
   return refs.size===1?withRef[0]:list.length===1?list[0]:null;
  };
  return choose(local)||choose(all);
 };
 const entries=[...rows.filter(row=>!linked(row)&&(!simplified||!row.hotelId)).map(row=>({label:savedPlaceMenuLabel(row),source:"saved",row,keywords:favoriteSearchText(row,state)})),
 ...view.hotels.map(hotel=>({
  label:hotelBookingLabel(hotel),source:"directory",hotelId:hotel.id,hotelName:hotel.name,
  keywords:[hotel.name,hotel.alias,hotel.address,hotel.code,hotelDetails(hotel,state),...(view.aliases.get(hotel.id)||[]),...rows.filter(row=>linked(row)?.id===hotel.id).flatMap(row=>[row.label,row.address])].filter(Boolean).join(" "),
  detail:hotelDetails(hotel,state),
  row:hotelWazeRow(hotel)
 }))];
 // Keep the former shortcuts in the same address search, below saved places.
 if(field.id==="reservation-to"&&field.value.trim().length>=3){
  const existing=new Set(entries.map(choice=>placeModel.locationKey(choice.label)));
  for(const [label,aliases] of commonReservationDestinations){
   if(!existing.has(placeModel.locationKey(label)))entries.push({label,source:"common",keywords:aliases});
  }
 }
 return entries;
}

function closeAddressKeyboard(field){
 field.blur();
 window.TaxiContacts?.dismissAddressKeyboard?.();
}
function placeKind(types){
 const set=new Set(Array.isArray(types)?types:[]);
 if(["hotel","lodging","motel","resort_hotel","guest_house","bed_and_breakfast"].some(t=>set.has(t)))return "Hôtel";
 if(["government_office","local_government_office","city_hall","embassy","courthouse","hospital","school","university","police","fire_station","library","post_office","museum","church","mosque","synagogue"].some(t=>set.has(t)))return "Institution";
 if(set.has("establishment")||set.has("point_of_interest")||["store","shopping_mall","restaurant","cafe","airport","train_station","transit_station","supermarket","gas_station"].some(t=>set.has(t)))return "Établissement / enseigne";
 if(["street_address","route","premise","subpremise","street_number","intersection"].some(t=>set.has(t)))return "Adresse";
 return "";
}
const secondaryAddressSuggestionLimit=4;
function placeChoiceFrequency(courses){
 const counts=new Map();
 for(const course of courses){
  const refs=course.placeRefs;
  if(!refs||course.cancelledAt||course.closureType==="false")continue;
  for(const id of new Set([refs.from,refs.to,...(refs.stops||[])])){
   if(id)counts.set(id,(counts.get(id)||0)+1);
  }
 }
 return counts;
}
function firstAddressSuggestion(choices){
 return choices.find(choice=>choice.types?.includes("street_address"))
  ||choices.find(choice=>placeKind(choice.types)==="Adresse"||Number.isFinite(choice.lat)&&Number.isFinite(choice.lon));
}
var addressSearchToken=Date.now();
let activeAddressResponse=null;
window.addEventListener("taxi-address",e=>activeAddressResponse?.(e));
function suggest(input,choices,accept,addressSearch=false,isEnabled=()=>true){
 const menu=document.createElement("div");
 menu.className="actions";if(addressSearch)menu.dataset.addressSuggestions="true";
 input.after(menu);
 input.autocomplete="off";
 let timer, pending=null;
 function close(){clearTimeout(timer);pending=null;if(activeAddressResponse===receiveAddress)activeAddressResponse=null;menu.replaceChildren();}
 function appendChoice(choice,provider=""){
  const button=document.createElement("button");button.type="button";button.textContent=choice.label;
  if(choice.source)button.dataset.placeSource=choice.source;
  if(choice.hotelId)button.dataset.hotelId=choice.hotelId;
  if(choice.detail){const brief=document.createElement("small");brief.textContent=choice.detail;button.append(document.createElement("br"),brief);}
  if(provider==="google-places"){
   button.dataset.placeProvider=provider;
   const kind=placeKind(choice.types);if(kind)button.dataset.placeKind=kind;
  }
  button.addEventListener("mousedown",e=>e.preventDefault());
  button.addEventListener("click",e=>{
   // The suggestion lives in the input's label on some screens (notably Immédiate).
   // Suppress label activation before removing the clicked button or the input can regain focus.
   if(addressSearch)e.preventDefault();
   if(accept(choice,provider)===false)return;
   close();
   if(addressSearch)closeAddressKeyboard(input);
  });menu.append(button);
 }
 function receiveAddress(e){
  if(!input.isConnected||!pending||e.detail?.token!==pending.token||input.value!==pending.query||document.activeElement!==input)return;
  const local=pending.local;pending=null;activeAddressResponse=null;
  const google=e.detail.provider==="google-places";
  const remote=Array.isArray(e.detail.results)?e.detail.results.filter(choice=>isReadablePlaceLabel(choice?.label)&&(!google||validPlaceRef(choice.placeId))):[];
  // Learn from saved course references. Google result labels stay transient.
  menu.replaceChildren();
  // Only the local directory supplies establishments; Google supplies outside addresses.
  const allowed=remote.filter(choice=>placeKind(choice.types)==="Adresse"||
    (!google&&Number.isFinite(choice.lat)&&Number.isFinite(choice.lon)));
  const address=firstAddressSuggestion(allowed);
  const limit=secondaryAddressSuggestionLimit+Number(!!address);
  const seen=new Set();let count=0,added=0;
  const put=(choice,provider="")=>{
   const key=choice.hotelId?"hotel:"+choice.hotelId:words(choice.label).join(" ");
   if(count>=limit||!key||seen.has(key))return false;
   seen.add(key);appendChoice(choice,provider);count++;return true;
  };
  const priority=local.filter(choice=>choice.source==="saved"||choice.source==="directory");
  for(const choice of priority.slice(0,secondaryAddressSuggestionLimit))put(choice);
  if(address&&put(address,e.detail.provider))added++;
  const matchedIds=new Set(address?.placeId?[address.placeId]:[]);
  if(google){
   const frequency=placeChoiceFrequency(controller.snapshot().courses);
   allowed.sort((a,b)=>Number(placeKind(a.types)==="Adresse")-Number(placeKind(b.types)==="Adresse")
    ||(frequency.get(b.placeId)||0)-(frequency.get(a.placeId)||0));
  }
  for(const choice of allowed){
   if(matchedIds.has(choice.placeId))continue;
   if(put(choice,e.detail.provider)){added++;if(google)matchedIds.add(choice.placeId);}
  }
  for(const choice of local)put(choice);
  if(google&&added){
   const credit=document.createElement("small");
   credit.textContent="Google Maps";credit.translate=false;credit.className="muted";credit.dataset.placeAttribution="google-places";menu.append(credit);
  }
  if(!count){
   const notice=document.createElement("small");
   notice.setAttribute("role","status");notice.className="muted";
   if(!e.detail.ok)notice.textContent=google?"Google Places indisponible — saisie manuelle possible.":"Recherche d’adresse indisponible — saisie manuelle possible.";
   else notice.textContent=google?"Aucun résultat Google Maps pour cette recherche.":"Aucun résultat dans la recherche de secours. Tu peux saisir l’adresse.";
   menu.append(notice);
  }
 }
 function display(){
  close();
  if(input.readOnly||!isEnabled())return;
  const tokens=words(input.value);
  if(!tokens.length)return;
  const local=choices().filter(item=>addressSearch
   ?addressWordsMatch(input.value,[item.label,item.keywords,item.row?.address].filter(Boolean).join(" "))
   :tokens.every(t=>words(item.label).some(w=>w.startsWith(t))));
  for(const choice of local.slice(0,addressSearch?secondaryAddressSuggestionLimit:12))appendChoice(choice);
  if(addressSearch&&input.value.trim().length>=3&&typeof window.TaxiLocation?.searchAddress==="function"){
   const query=input.value;timer=setTimeout(()=>{if(input.value!==query||document.activeElement!==input)return;const token=String(++addressSearchToken);pending={token,query,local};activeAddressResponse=receiveAddress;window.TaxiLocation.searchAddress(token,query);},300);
  }
 }
 input.addEventListener("input",display);
 input.addEventListener("keydown",e=>{if(e.key==="Escape")close();});
 input.parentElement.addEventListener("focusout",e=>{if(!input.parentElement.contains(e.relatedTarget))close();});
 input.form?.addEventListener("reset",close);
 close.refresh=display;
 return close;
}
for(const select of document.querySelectorAll("select[name=hotelId]:not([hidden])")){
 const search=document.createElement("input");
 search.type="search";search.placeholder="Rechercher : "+select.labels[0].textContent;
 search.setAttribute("aria-label",search.placeholder);
 select.before(search);
 suggest(search,()=>Array.from(select.options,o=>({label:o.text,value:o.value})),choice=>{
  select.value=choice.value;search.value="";
  select.dispatchEvent(new Event("change",{bubbles:true}));
 });
}
// Effacement volontaire du seul brouillon affiché : aucune écriture dans le contrôleur.
function installDraftClearButton(form){
 if(!form||form.querySelector('[data-clear-draft]'))return;
 const button=document.createElement("button");
 button.type="button";button.dataset.clearDraft="";button.textContent="Vider les champs";
 button.setAttribute("aria-label","Vider les champs de ce formulaire");
 button.addEventListener("click",()=>safe(()=>{
  if(!confirm("Vider uniquement les champs de ce formulaire ? Les courses et recettes enregistrées seront conservées."))return;
  closeMoneyPad();
  const appPlatform=form.id==="apps-entry"?$("apps-platform").value:null;
  form.reset();
  for(const field of form.querySelectorAll('input[name="from"],input[name="to"],[data-stop-address]'))setFieldPlaceRef(field,null);
  for(const field of form.querySelectorAll('[data-stop-address]'))field.value="";
  for(const field of form.querySelectorAll('input[name="from"],input[name="to"]'))field.dispatchEvent(new Event("input",{bubbles:true}));
  if(form.dataset.kind==="reservation"){
   const now=new Date();
   form.elements.date.value=localDate(now);
   form.elements.time.value=localTime(now);
  }
  if(form.id==="apps-entry"){
   selectAppPlatform(appPlatform);
  }else clearCourseDraft(form);
  message("Brouillon vidé. Aucune donnée enregistrée n’a été supprimée.");
 }));
 (form.querySelector(".reservation-actions")||form).append(button);
}
for(const form of document.querySelectorAll("form[data-kind],#free-ride-form"))installDraftClearButton(form);
installDraftClearButton($("apps-entry"));
for(const form of document.querySelectorAll("form[data-kind]")){
 const {hotelId,direction,from,to}=form.elements;
 if(form.dataset.kind==="direct"){
  for(const field of [from,to])field.addEventListener("change",()=>{if(courseHotelFromField(from,controller.snapshot()))linkCourseHotel(form);});
 }
 if(form.dataset.kind==="reservation"){
  for(const field of [from,to])for(const event of ["input","change"])field.addEventListener(event,linkReservationHotel);
  direction.addEventListener("change",linkReservationHotel);
  continue;
 }
 let automatic=null;
 function defaultHotel(){
  if(automatic&&automatic.field.value===automatic.value){automatic.field.value="";setFieldPlaceRef(automatic.field,null);fieldPlaceMetadata.delete(automatic.field);}
  automatic=null;
  if(!hotelId.value)return;
  const field=direction.value==="pickup"?to:from;
  if(field.value)return;
  const state=controller.snapshot(),hotel=state.hotels.find(h=>h.id===hotelId.value);
  if(!hotel)return;
  const place=uniqueHotelPlace(state,hotel.id);
  if(place){
   const ref=placeModel.savedRoutingRef(place,savedPlaceIsPickup(field));
   field.value=savedPlaceAddressLabel(place,savedPlaceIsPickup(field));setFieldPlaceRef(field,ref);
   fieldPlaceMetadata.set(field,place);
  }else{
   const duplicate=state.hotels.filter(h=>directoryKey(hotelLabel(h))===directoryKey(hotelLabel(hotel))).length>1;
   field.value=duplicate&&hotel.address?hotel.address:hotelLabel(hotel);setFieldPlaceRef(field,null);
   fieldPlaceMetadata.set(field,{hotelId:hotel.id});
  }
  automatic={field,value:field.value};
 }
 hotelId.addEventListener("change",defaultHotel);
 direction.addEventListener("change",defaultHotel);
 for(const field of [from,to])field.addEventListener("input",()=>{if(automatic?.field===field)automatic=null;});
 form.addEventListener("reset",()=>{automatic=null;});
}
for(const field of document.querySelectorAll("input[name=from],input[name=to],input[name=client],input[name=label]")){
 field.addEventListener("focus",()=>field.select());
 if(["from","to"].includes(field.name))attachAddressSuggestions(field);
 else suggest(field,()=>Array.from(new Set(controller.snapshot().courses.map(c=>c.client).filter(Boolean)),label=>({label})),choice=>{
  field.value=choice.label;field.dispatchEvent(new Event("input",{bubbles:true}));field.dispatchEvent(new Event("change",{bubbles:true}));
 });
}
const reservationFavoriteKey=storeKey+":reservation-favorites";
const reservationFavoriteModes=[["relevance","Pertinence"],["az","A → Z"],["za","Z → A"]];
const reservationFavoriteCollator=new Intl.Collator("fr-BE",{sensitivity:"base",numeric:true});
const reservationFavoriteId=place=>place.id?"saved:"+place.id:"legacy:"+place.googleId;
function loadReservationFavorites(){
 try{
  const prefs=JSON.parse(localStorage.getItem(reservationFavoriteKey)||"{}");
  if(!prefs||typeof prefs!=="object")throw Error();
  return {mode:reservationFavoriteModes.some(([key])=>key===prefs.mode)?prefs.mode:"relevance",
   order:Array.isArray(prefs.order)?prefs.order.filter(id=>typeof id==="string"):[],
   hidden:Array.isArray(prefs.hidden)?prefs.hidden.filter(id=>typeof id==="string"):[]};
 }catch(_){return {mode:"relevance",order:[],hidden:[]};}
}
function sortReservationFavorites(rows,state,prefs){
 const ranks=new Map(prefs.order.map((id,i)=>[id,i]));
 const frequency=placeChoiceFrequency(state.courses);
 const relevance=place=>Math.max(...[placeModel.savedPlaceRef(place,true),placeModel.savedPlaceRef(place,false),place.googleId].map(ref=>frequency.get(ref)||0));
 return rows.filter(place=>!prefs.hidden.includes(reservationFavoriteId(place))).sort((a,b)=>{
  const alphabetical=reservationFavoriteCollator.compare(a.label,b.label);
  if(prefs.mode!=="relevance")return prefs.mode==="za"?-alphabetical:alphabetical;
  return (ranks.get(reservationFavoriteId(a))??Infinity)-(ranks.get(reservationFavoriteId(b))??Infinity)||relevance(b)-relevance(a)||alphabetical;
 });
}
const reservationFavoriteDialog=$("reservation-favorite-actions");
let reservationFavoriteAction=null;
$("reservation-favorite-cancel").onclick=()=>reservationFavoriteDialog.close();
for(const [id,delta] of [["reservation-favorite-up",-1],["reservation-favorite-down",1],["reservation-favorite-remove",0]]){
 $(id).onclick=()=>safe(()=>{
  if(!reservationFavoriteAction)return;
  const {place,rows,render}=reservationFavoriteAction,prefs=loadReservationFavorites();
  const key=reservationFavoriteId(place);
  if(delta===0){
   prefs.hidden=[...new Set([...prefs.hidden,key])];
   prefs.order=prefs.order.filter(id=>id!==key);
  }else{
   const ids=rows.map(reservationFavoriteId),from=ids.indexOf(key),to=from+delta;
   if(from<0||to<0||to>=ids.length)return;
   [ids[from],ids[to]]=[ids[to],ids[from]];
   prefs.mode="relevance";prefs.order=ids;
  }
  localStorage.setItem(reservationFavoriteKey,JSON.stringify(prefs));
  reservationFavoriteDialog.close();
  render(delta===0?null:key);
  if(delta===0)message("Favori retiré de la réservation. Le lieu reste dans Mes lieux.");
 });
}
function openReservationFavoriteActions(place,rows,render){
 if(reservationFavoriteDialog.open)return;
 const index=rows.findIndex(row=>reservationFavoriteId(row)===reservationFavoriteId(place));
 if(index<0)return;
 reservationFavoriteAction={place,rows,render};
 $("reservation-favorite-title").textContent=place.label;
 $("reservation-favorite-up").disabled=index===0;
 $("reservation-favorite-down").disabled=index===rows.length-1;
 reservationFavoriteDialog.showModal();
}
function onFavoriteHold(button,open){
 let start=null;
 button.setAttribute("aria-description","Appui long pour déplacer ou retirer");
 button.addEventListener("pointerdown",e=>{start=e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now()}:null;});
 button.addEventListener("pointermove",e=>{if(start?.id===e.pointerId&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>10)start=null;});
 for(const type of ["pointercancel","pointerleave"])button.addEventListener(type,()=>{start=null;});
 button.addEventListener("pointerup",e=>{
  const held=start?.id===e.pointerId&&performance.now()-start.time>=500;
  start=null;
  if(!held)return;
  // Do not let the click from this same gesture select a place or a dialog action.
  const cleanup=()=>{document.removeEventListener("click",suppress,true);document.removeEventListener("pointerdown",cleanup,true);};
  const suppress=event=>{cleanup();event.preventDefault();event.stopPropagation();};
  document.addEventListener("click",suppress,true);
  document.addEventListener("pointerdown",cleanup,{once:true,capture:true});
  setTimeout(cleanup,400);
  open();
 });
 button.addEventListener("contextmenu",e=>{
  e.preventDefault();
  if(!start)open();
 });
 button.addEventListener("keydown",e=>{
  if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){e.preventDefault();open();}
 });
}
function attachAddressSuggestions(field){
 field.inputMode="text";
 const star=document.createElement("button");star.type="button";star.textContent="☆";star.dataset.favoriteToggle=field.name||"destination";
 star.setAttribute("aria-label","Favoris du "+(field.name==="from"?"départ":"champ destination"));
 star.setAttribute("aria-pressed","false");
 const row=document.createElement("div");row.className="address-choice-row";field.before(row);row.append(field,star);
 const favorites=document.createElement("div");favorites.className="address-favorites";favorites.hidden=true;row.after(favorites);
 const reservationFavoriteField=field.id==="reservation-from"||field.id==="reservation-to";
 if(reservationFavoriteField){
  const display=document.createElement("span");display.className="reservation-address-text";
  display.setAttribute("aria-hidden","true");field.after(display);
  const update=()=>{display.textContent=field.value;};
  for(const event of ["input","change","blur"])field.addEventListener(event,update);
  field.form.addEventListener("reset",()=>queueMicrotask(update));queueMicrotask(update);
 }
 const manageFavorites=()=>reservationFavoriteField&&field.form.elements.orderKind?.value==="reservation";
 if(reservationFavoriteField)field.form.elements.orderKind?.addEventListener("change",()=>setMode(false));
 let favoritesQuery="";
 const save=document.createElement("button");save.type="button";save.textContent="Ajouter ce lieu aux favoris";save.dataset.personalPlaceRename="true";
 save.addEventListener("click",()=>{
  const text=field.value.trim(),ref=fieldPlaceRef(field);
  if(!text){message("Saisis d’abord un lieu ou une adresse.",true);return;}
  const state=controller.snapshot(),existing=(state.savedPlaces||[]).find(r=>r.googleId&&r.googleId===ref||placeModel.locationKey(r.label)===placeModel.locationKey(text));
  if(manageFavorites()){
   const prefs=loadReservationFavorites();
   const known=existing||favoriteAddressRows(state).find(place=>place.googleId&&place.googleId===ref||
    placeModel.locationKey(place.label)===placeModel.locationKey(text));
   if(known&&prefs.hidden.includes(reservationFavoriteId(known))){
    prefs.hidden=prefs.hidden.filter(id=>id!==reservationFavoriteId(known));
    localStorage.setItem(reservationFavoriteKey,JSON.stringify(prefs));
    renderFavorites(favoritesQuery);message("Lieu rétabli dans les favoris.");
    return;
   }
  }
  const coords=placeModel.parseSavedPlaceRef(ref),hotel=courseHotelFromField(field,state);
  setMode(false);
  openSavedPlace(existing||{label:text.slice(0,160),address:ref?"":text,hotelId:hotel?.id||null,...(coords?{point:coords}:ref?{googleId:ref}:{})},field);
 });
 let closeSuggestions;
 function setMode(open){
  closeSuggestions?.();star.textContent=open?"★":"☆";star.setAttribute("aria-pressed",String(open));favorites.hidden=!open;
  favorites.replaceChildren();
  if(open)renderFavorites(fieldPlaceRef(field)||fieldPlaceMetadata.has(field)?"":field.value);
 }
 function renderFavorites(query,focusKey=null){
  favoritesQuery=query;
  const state=controller.snapshot(),all=favoriteAddressRows(state),managed=manageFavorites();
  const prefs=managed?loadReservationFavorites():null;
  const sorted=managed?sortReservationFavorites(all,state,prefs):all;
  const rows=sorted.filter(row=>addressWordsMatch(query,favoriteSearchText(row,state)));
  favorites.replaceChildren();
  if(managed){
   const tools=document.createElement("div"),sort=document.createElement("select"),label=document.createElement("label");
   tools.className="reservation-favorite-tools";sort.setAttribute("aria-label","Trier les favoris");
   for(const [key,name] of reservationFavoriteModes)sort.add(new Option(name,key));
   sort.value=prefs.mode;
   sort.onchange=()=>safe(()=>{
    localStorage.setItem(reservationFavoriteKey,JSON.stringify({...loadReservationFavorites(),mode:sort.value}));
    renderFavorites(favoritesQuery);favorites.querySelector("select").focus();
   });
   label.append(document.createTextNode("Tri "),sort);tools.append(label);
   const hint=document.createElement("small");hint.textContent="Appui long pour déplacer ou retirer";tools.append(hint);
   favorites.append(tools);
  }
  let target=null;
  const view=hotelDirectoryView(state);
  const favoriteHotels=new Map(rows.map(row=>[row,hotelForSavedDirectoryPlace(view,row,true)]));
  const pinKey=row=>placeModel.savedRoutingRef(row,savedPlaceIsPickup(field))||placeModel.locationKey(row.address);
  const seenPins=new Set();
  for(const place of rows){
   const hotel=favoriteHotels.get(place);
   const pin=hotel&&hotel.id+"|"+pinKey(place);
   if(pin&&seenPins.has(pin))continue;
   if(pin)seenPins.add(pin);
   const different=hotel&&rows.some(row=>favoriteHotels.get(row)?.id===hotel.id&&pinKey(row)!==pinKey(place));
   const b=document.createElement("button");b.type="button";b.dataset.placeSource="saved";
   b.textContent=hotel?hotelBookingLabel(hotel)+(different?" · "+(placeModel.isSavedWazeLink(place.address)&&pinKey(place)?placeModel.savedRoutingLabel(place):place.address||place.label):""):savedPlaceMenuLabel(place);
   // Keep the text field stable until the explicit selection, even with the IME open.
   b.onmousedown=e=>e.preventDefault();
   b.onclick=e=>{
    e.preventDefault();
    setMode(false);
    if(acceptSavedPlace(field,place)){closeSuggestions?.();closeAddressKeyboard(field);}
   };
   if(managed)onFavoriteHold(b,()=>openReservationFavoriteActions(place,sorted,key=>renderFavorites(favoritesQuery,key)));
   if(focusKey&&reservationFavoriteId(place)===focusKey)target=b;
   favorites.append(b);
  }
  if(!rows.length){
   const status=document.createElement("small");status.setAttribute("role","status");
   status.textContent=query?"Aucun favori trouvé. Touche l’étoile pour rechercher toutes les adresses.":"Aucun favori enregistré.";
   favorites.append(status);
  }
  if(field.value.trim())favorites.append(save);
  target?.focus({preventScroll:true});
 }
 star.onclick=()=>{
  const open=favorites.hidden;
  setMode(open);
  if(!open){field.focus({preventScroll:true});closeSuggestions?.refresh();}
 };
 field.addEventListener("input",()=>{
  fieldPlaceRefs.delete(field);fieldPlaceMetadata.delete(field);
  if(!favorites.hidden)renderFavorites(field.value);
 });
 field.form?.addEventListener("reset",()=>{fieldPlaceRefs.delete(field);fieldPlaceMetadata.delete(field);setMode(false);});
 closeSuggestions=suggest(field,()=>placeSuggestions(controller.snapshot(),field),(choice,provider)=>{
  if(choice.source==="saved")return acceptSavedPlace(field,choice.row);
  if(choice.hotelId){
   const hotel=controller.snapshot().hotels.find(h=>h.id===choice.hotelId);
   if(!hotel)return false;
   if(choice.row)return acceptSavedPlace(field,{...choice.row,hotelId:hotel.id});
   const ambiguous=controller.snapshot().hotels.filter(h=>directoryKey(hotelBookingLabel(h))===directoryKey(choice.label)).length>1;
   return assignAddress(field,ambiguous&&hotel.address?hotel.address:choice.label,choice.placeId||null,true,{hotelId:hotel.id});
  }
  if(provider==="google-places")return acceptGoogleChoice(field,choice);
  const localPoint={latitude:choice.lat,longitude:choice.lon};
  const ref=provider==="local"&&choice.numbered&&placeModel.locationPoint(localPoint)?placeModel.savedPlaceRef({point:localPoint},true):null;
  return assignAddress(field,choice.label,ref);
 },true,()=>favorites.hidden);

}
attachAddressSuggestions($("new-destination"));
for(const name of ["from","to"]){
 const f=$("free-ride-form").elements[name];
 for(const event of ["input","change"])f.addEventListener(event,()=>linkCourseHotel(f.form));
}
const courseCalendar=$("course-calendar");
let courseDateField=null,calendarMonth=null;
const calendarMonthLabel=new Intl.DateTimeFormat("fr-BE",{month:"long",year:"numeric"});

function chooseCourseDate(value){
 if(["reservation","direct"].includes(courseDateField.form?.dataset.kind))courseDateField.dataset.dateMode="manual";
 courseDateField.value=value;
 courseDateField.dispatchEvent(new Event("change",{bubbles:true}));
 courseCalendar.close();
}
function renderCourseCalendar(){
 const year=calendarMonth.getFullYear(),month=calendarMonth.getMonth();
 const days=$("course-calendar-days");
 $("course-calendar-month").textContent=calendarMonthLabel.format(calendarMonth);
 days.replaceChildren();
 const offset=(calendarMonth.getDay()+6)%7;
 const last=new Date(year,month+1,0).getDate(),currentDay=localDate(new Date());
 for(let day=1;day<=last;day++){
  const date=new Date(year,month,day,12),value=localDate(date),button=document.createElement("button");
  button.type="button";button.textContent=String(day);
  if(day===1)button.style.gridColumnStart=String(offset+1);
  button.setAttribute("aria-label",calendarDayLabel.format(date));
  button.setAttribute("aria-pressed",String(value===courseDateField.value));
  button.disabled=value<currentDay&&!["reservation","direct"].includes(courseDateField.form?.dataset.kind);
  if(value===currentDay)button.setAttribute("aria-current","date");
  button.onclick=()=>chooseCourseDate(value);
  days.append(button);
 }
}
for(const [id,direction] of [["prev",-1],["next",1]]){
 $("course-calendar-"+id).onclick=()=>{
  calendarMonth=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+direction,1,12);
  renderCourseCalendar();
 };
}
$("course-calendar-cancel").onclick=()=>courseCalendar.close();
$("course-calendar-clear").onclick=()=>chooseCourseDate("");
const courseDateLabel=new Intl.DateTimeFormat("fr-BE",{dateStyle:"short"});
function renderCourseDateButton(field){
 const button=$(field.id+"-open");
 if(!button)return;
 button.textContent=field.value?courseDateLabel.format(new Date(field.value+"T12:00:00")):"Choisir";
}
for(const button of document.querySelectorAll("[data-open-course-date]")){
 const field=$(button.dataset.openCourseDate);
 field.addEventListener("change",()=>renderCourseDateButton(field));
 field.form.addEventListener("reset",()=>queueMicrotask(()=>renderCourseDateButton(field)));
 button.addEventListener("click",()=>{
  courseDateField=field;
  const now=new Date();
  const selected=field.value?new Date(field.value+"T12:00:00"):now;
  calendarMonth=new Date(selected.getFullYear(),selected.getMonth(),1,12);
  $("course-calendar-clear").hidden=!field.value;
  renderCourseCalendar();
  courseCalendar.showModal();
  const days=$("course-calendar-days");
  (days.querySelector('[aria-pressed="true"]:enabled')||days.querySelector('[aria-current="date"]')||days.querySelector("button:enabled"))?.focus();
 });
}
function normalizeCourseTime(field){
 const match=field.value.trim().match(/^(\d{1,2})(?:[:hH])?(\d{2})$/);
 const valid=match&&Number(match[1])<24&&Number(match[2])<60;
 field.setCustomValidity(field.value&&!valid?"Entre une heure valide, par exemple 715 ou 0715.":"");
 if(!valid)return;
 const value=match[1].padStart(2,"0")+":"+match[2];
 if(value===field.value)return;
 field.value=value;
 field.dispatchEvent(new Event("change",{bubbles:true}));
}
for(const field of [$("reservation-time"),$("direct-time")]){
 field.addEventListener("focus",()=>field.select());
 const date=field.form.elements.date;
 for(const event of ["input","change"])date.addEventListener(event,()=>{
  // Automatic proposals only set .value, so a change event denotes an explicit choice.
  date.dataset.dateMode="manual";delete date.dataset.dateTomorrow;if(date.id==="reservation-date")refreshReservationDate();
 });
 field.addEventListener("input",()=>{field.setCustomValidity("");proposeCourseDate(field.form);});
 field.addEventListener("blur",()=>normalizeCourseTime(field));
 date.removeAttribute("min");
 field.form.addEventListener("reset",()=>{field.setCustomValidity("");delete date.dataset.dateMode;delete date.dataset.dateTomorrow;});
}

// Persistent local drafts, separate from committed courses and accounting.
const draftForms=Array.from(document.querySelectorAll("form[data-kind],#free-ride-form"));
function draftKey(form){return "mon-taxi-pro:draft:v1:"+(form.dataset.kind||"free");}
function saveCourseDraft(form){
 const values=Object.fromEntries(new FormData(form));
 if(form.elements.date)values.dateChoice=form.elements.date.dataset.dateMode==="manual"?"manual":"auto";
 values.stops=[...form.querySelectorAll("[data-stop-address]")].map(x=>x.value);
 Object.assign(values,formPlaceRefs(form));
 localStorage.setItem(draftKey(form),JSON.stringify(values));
}
function clearCourseDraft(form){localStorage.removeItem(draftKey(form));}
function readDraftStops(form){return [...form.querySelectorAll("[data-stop-address]")].map(x=>x.value.trim()).filter(Boolean);}
refreshCourseDirectory(); // Populate the directory IDs before restoring form drafts.
for(const form of draftForms){
 const list=document.createElement("div"),add=document.createElement("button");list.className="stop-list";
 add.type="button";add.textContent="+ Ajouter un arrêt";
 const addRow=(value="")=>{const row=document.createElement("div"),input=document.createElement("input"),remove=document.createElement("button");row.className="field";input.type="text";input.maxLength=250;input.dataset.stopAddress="true";input.placeholder="Adresse de l’arrêt";input.setAttribute("aria-label","Adresse de l’arrêt");input.value=value;remove.type="button";remove.className="danger-action";remove.textContent="Supprimer cet arrêt";remove.onclick=()=>{row.remove();safe(()=>saveCourseDraft(form));};row.append(input,remove);list.append(row);attachAddressSuggestions(input);};
 const destination=form.elements.namedItem("to");
 if(form.dataset.kind==="reservation")form.querySelector(".course-options").prepend(list,add);
 else (destination?.closest(".field")||destination||form.firstElementChild).after(list,add);
 add.onclick=()=>addRow();form.addEventListener("reset",()=>{
  list.replaceChildren();
  if(form.dataset.kind==="reservation")form.querySelector("details").open=false;
 });
 const raw=localStorage.getItem(draftKey(form));
 if(raw){try{
 const values=JSON.parse(raw);
 // Restore old draft labels with the same exact-link checks as planned rides.
 const resolve=placeModel.savedWazeLabelResolver(controller.snapshot().savedPlaces);
 const refs=values.placeRefs&&typeof values.placeRefs==="object"?{...values.placeRefs}:{};
 for(const [name,role] of [["from",0],["to",1]]){
  const [label,ref]=resolve(values[name],refs[name],role);
  if(label!==values[name]){values[name]=label;refs[name]=ref;}
 }
 if(Array.isArray(values.stops)){
  const stopRefs=Array.isArray(refs.stops)?refs.stops.slice():[];
  values.stops=values.stops.map((text,i)=>{
   const [label,ref]=resolve(text,stopRefs[i],1);
   if(label!==text)stopRefs[i]=ref;
   return label;
  });
  if(stopRefs.some(Boolean))refs.stops=stopRefs;
 }
 values.placeRefs=refs;
 if(form.dataset.kind&&values.commissionMode===undefined){values.commissionMode="manual";if(typeof values.commission==="string"&&/^\d+[,.]00$/.test(values.commission))values.commission=values.commission.split(/[,.]/)[0];}if(Array.isArray(values.stops)){values.stops.filter(x=>typeof x==="string").forEach(addRow);if(form.dataset.kind==="reservation"&&list.children.length)form.querySelector("details").open=true;}for(const [name,value] of Object.entries(values)){
 const field=form.elements.namedItem(name);
 if(field&&typeof value==="string"){if(name==="commissionPayment")field.checked=value==="on-site";else if(name==="doubleTreePapa")field.checked=value==="yes";else field.value=value;if(name==="hotelId")field.dispatchEvent(new Event("change",{bubbles:true}));}
 }restoreFormPlaceRefs(form,values.placeRefs);
 if(form.elements.date&&(values.dateChoice==="manual"||(!values.dateChoice&&values.date&&values.date!==doubleTreeCore.paymentDay(new Date()))))form.elements.date.dataset.dateMode="manual";
 refreshCourseContacts(form.dataset.kind||"free");
 if(form===reservationOrdererForm){
  const driver=controller.snapshot().drivers.find(row=>row.id===reservationOrderer.value);
  if(values.hotelOrdererMode===undefined&&driver)reservationOrdererMode.value="directory";
  if(driver&&reservationOrdererMode.value==="directory"){
   quickOrdererSearch.value=driver.name;$("reservation-quick-orderer-choice").textContent=driver.phone?"Téléphone : "+driver.phone:"Aucun numéro dans le répertoire";
  }
  syncReservationOrderer();
 }
 }catch(e){message("Brouillon non récupéré : "+e.message,true);}}
 if(form.dataset.kind){
  renderCourseDateButton(form.elements.date);
  const kind=form.dataset.kind,amount=form.elements.namedItem("commission"),mode=form.elements.namedItem("commissionMode"),reset=$(kind+"-commission-default");
  const propose=()=>{
   const hotel=controller.snapshot().hotels.find(h=>h.id===form.elements.namedItem("hotelId").value);
   const {vehicle,from,to,direction}=form.elements;
   const amountDefault=window.TaxiCleanCore.defaultAirportCommission(hotel?.name,vehicle.value,from.value,to.value,direction.value,true,!!form.elements.orderKind);
   if(mode.value==="auto")amount.value=amountDefault===null?"":String(amountDefault);
   reset.hidden=mode.value!=="manual";
  };
  amount.addEventListener("input",()=>{mode.value="manual";reset.hidden=false;});
  for(const name of ["hotelId","vehicle","from","to","direction"]){const field=form.elements.namedItem(name);field.addEventListener("change",propose);if(name==="from"||name==="to")field.addEventListener("input",propose);}
  reset.addEventListener("click",()=>safe(()=>{mode.value="auto";propose();saveCourseDraft(form);}));
  form.addEventListener("reset",()=>{mode.value="auto";reset.hidden=true;});
  propose();
 }
 for(const event of ["input","change"])form.addEventListener(event,()=>{
  try{saveCourseDraft(form);}catch(error){message(error.message||"Brouillon non enregistré.",true);}
 });
 const cancel=document.createElement("button");cancel.type="button";cancel.className="danger-action";cancel.textContent=form.dataset.kind==="reservation"?"Annuler":"Annuler l’encodage";
 cancel.addEventListener("click",()=>safe(()=>{if(!window.confirm("Supprimer définitivement ce brouillon ?"))return;clearCourseDraft(form);form.reset();show("home");message("Brouillon supprimé.");}));
 const actions=form.querySelector(".reservation-actions")||form;
 actions.append(cancel);
 if(form.elements.orderKind){
  const kindField=form.elements.orderKind;
  const kindButtons=[...form.querySelectorAll("[data-order-kind]")];
  const renderKind=()=>{
   for(const button of kindButtons)button.setAttribute("aria-pressed",String(button.dataset.orderKind===kindField.value));
  };
  for(const button of kindButtons)button.addEventListener("click",()=>{
   kindField.value=button.dataset.orderKind;
   kindField.dispatchEvent(new Event("change",{bubbles:true}));
  });
  kindField.addEventListener("change",()=>{
   renderKind();
   if(kindField.value==="direct"&&!$("reservation").hidden&&!form.elements.from.value.trim()&&typeof window.TaxiLocation?.requestPosition==="function"&&!locationTarget)$("reservation-location")?.click();
   else if(kindField.value!=="direct"&&locationTarget?.form===form){locationTarget=null;++locationGeneration;}
  });
  form.addEventListener("reset",()=>queueMicrotask(renderKind));
  renderKind();
  // The retired Direct draft is left untouched; no migration button clutters the form.
  const save=document.createElement("button");save.type="submit";save.className="primary";save.textContent="Enregistrer";
  actions.append(save);

 }
}
// Foreground position selection: show a real place name, never raw GPS coordinates.
let locationTarget=null,locationGeneration=0;
for(const form of [...draftForms,$("apps-entry")]){
 const field=form.elements.namedItem("from");if(!field)continue;
 const button=document.createElement("button");button.type="button";button.textContent=form.id==="apps-entry"?"GPS":"Position actuelle";button.id=form.id==="apps-entry"?"apps-location":(form.dataset.kind||"free")+"-location";
 const result=document.createElement("div");result.setAttribute("role","status");result.hidden=true;
 if(form.id==="apps-entry"){field.closest(".field").append(button);field.closest(".field").after(result);}
 else if(field.id==="reservation-from"){
  button.setAttribute("aria-label","Position actuelle");button.title="Position actuelle";
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>';
  field.closest(".address-choice-row").append(button);
  field.closest(".field").after(result);
 }
 else field.closest(".field").after(button,result);
 const invalidate=()=>{if(locationTarget?.form===form)locationTarget=null;result.hidden=true;++locationGeneration;};
 field.addEventListener("input",invalidate);
 form.addEventListener("reset",invalidate);
 button.addEventListener("click",()=>{
  if(locationTarget)return;
  const generation=++locationGeneration;
  const request={form,field,result,generation,original:field.value};locationTarget=request;
  result.hidden=false;result.textContent="Recherche de la position…";
  if(typeof window.TaxiLocation?.requestPosition==="function")window.TaxiLocation.requestPosition();
  else if(navigator.geolocation)navigator.geolocation.getCurrentPosition(p=>receiveTaxiLocation({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy},request),()=>receiveTaxiLocation({error:"Position indisponible."},request),{enableHighAccuracy:true,timeout:12000,maximumAge:0});
  else receiveTaxiLocation({error:"Localisation indisponible."},request);
  setTimeout(()=>{if(locationTarget===request)receiveTaxiLocation({error:"Position indisponible. Réessaie ou saisis la rue."},request);},15000);
 });
}
function positionDistance(lat,lon,d){
 const rad=Math.PI/180;
 const a=Math.sin((lat-d.latitude)*rad/2)**2+Math.cos(d.latitude*rad)*Math.cos(lat*rad)*Math.sin((lon-d.longitude)*rad/2)**2;
 return 12742000*Math.asin(Math.sqrt(Math.min(1,a)));
}
function roadDistance(geometry,d){
 const scale=Math.cos(d.latitude*Math.PI/180),m=111195;
 let nearest=Infinity,previous=null;
 for(const p of geometry||[]){
  if(!p||!Number.isFinite(p.lat)||!Number.isFinite(p.lon)){previous=null;continue;}
  const q={x:(p.lon-d.longitude)*m*scale,y:(p.lat-d.latitude)*m};
  nearest=Math.min(nearest,Math.hypot(q.x,q.y));
  if(previous){const dx=q.x-previous.x,dy=q.y-previous.y,len=dx*dx+dy*dy;
   const t=len?Math.max(0,Math.min(1,-(previous.x*dx+previous.y*dy)/len)):0;
   nearest=Math.min(nearest,Math.hypot(previous.x+t*dx,previous.y+t*dy));
  }
  previous=q;
 }
 return nearest;
}
// Only match names actually returned near this GPS fix. Never select a saved
// hotel merely because its name is in the directory.
function registeredPickupName(name,hotels){
 const normalize=value=>String(value||"").normalize("NFKD").replace(/\p{M}/gu,"").toLocaleLowerCase("fr").replace(/[^\p{L}\p{N}]+/gu," ").trim();
 const label=normalize(name);
 if(!label)return null;
 const matches=hotels.map(h=>({name:h.name,key:normalize(h.name)})).filter(h=>h.key&&(
  label===h.key||(h.key.length>=6&&(" "+label+" ").includes(" "+h.key+" "))
 ));
 matches.sort((a,b)=>b.key.length-a.key.length);
 if(matches.length>1&&matches[0].key.length===matches[1].key.length&&matches[0].name!==matches[1].name)return null;
 return matches[0]?.name||null;
}
function registeredGooglePickupName(name,types,hotels){
 const exact=hotels.find(h=>words(h.name).join(" ")===words(String(name||"")).join(" "));
 if(exact)return exact.name;
 return placeKind(types)==="Hôtel"?registeredPickupName(name,hotels):null;
}
function receiveTaxiLocation(d,request=locationTarget){
 if(!request||request!==locationTarget)return;
 const target=request;locationTarget=null;
 const current=()=>target.generation===locationGeneration&&!target.form.closest(".screen").hidden&&!target.result.hidden;
 if(!current())return;
 if(d?.error||!Number.isFinite(d?.latitude)||!Number.isFinite(d?.longitude)||Math.abs(d.latitude)>90||Math.abs(d.longitude)>180){target.result.textContent=d?.error||"Position indisponible. Saisis le départ manuellement.";return;}
 if(!Number.isFinite(d.accuracy)||d.accuracy>150){target.result.textContent="Position trop imprécise. Réessaie ou saisis le départ manuellement.";return;}
 if(target.form.id!=="apps-entry"){
  if(target.field.value!==target.original)return;
  const point=placeModel.savedPlaceRef({point:d},true);
  assignAddress(target.field,"Position actuelle",point,false);
  target.result.hidden=true;
  return;
 }
 const fixAt=Date.now();
 const immediate=target.form.id==="free-ride-form";
 const personal=window.TaxiCleanCore.nearbyPersonalPlaces(controller.snapshot(),d);
 if(personal.length&&!immediate){
  target.result.replaceChildren();
  const title=document.createElement("p");title.textContent="Choisis ton lieu enregistré à proximité.";
  const choices=document.createElement("div");choices.className="actions";
  for(const row of personal){
   const b=document.createElement("button");b.type="button";b.textContent=row.label;
   b.onclick=()=>{if(current()&&target.field.value===target.original&&assignAddress(target.field,row.label,row.id,false))target.result.hidden=true;};choices.append(b);
  }
  target.result.append(title,choices);
  return;
 }
 target.result.textContent="Recherche du lieu de départ…";
 const pos=d.latitude+","+d.longitude;
 const query=`[out:json][timeout:10];(nwr(around:150,${pos})["name"]["tourism"];nwr(around:150,${pos})["name"]["amenity"];nwr(around:150,${pos})["name"]["shop"];);out center;way(around:150,${pos})["highway"]["name"];out geom;`;
 const native=window.TaxiLocation;
 const lookup=async()=>{
  if(typeof native?.nearby==="function"){
   return new Promise((resolve,reject)=>{
    const token=String(++addressSearchToken);
    const finish=()=>{clearTimeout(wait);window.removeEventListener("taxi-nearby",receive);};
    const receive=e=>{if(e.detail?.token!==token)return;finish();if(e.detail.data)resolve(e.detail.data);else reject(Error("Service indisponible"));};
    const wait=setTimeout(()=>{finish();reject(Error("Délai dépassé"));},26000);
    window.addEventListener("taxi-nearby",receive);native.nearby(token,d.latitude,d.longitude);
   });
  }
  for(const endpoint of ["https://overpass-api.de/api/interpreter","https://overpass.private.coffee/api/interpreter"]){
   try{const response=await fetch(endpoint+"?"+new URLSearchParams({data:query}),{signal:AbortSignal.timeout(7000),credentials:"omit"});if(response.ok)return response.json();}catch(e){if(!current())throw e;}
  }
  throw Error("Service indisponible");
 };
 lookup().then(data=>{
  if(!current()||target.field.value!==target.original)return;
  const elements=Array.isArray(data.elements)?data.elements:[];
  const hotels=controller.snapshot().hotels;
  const google=data.provider==="google-places";
  const candidates=elements.filter(e=>!e.tags?.highway).map(e=>{
   const p=e.center||e;if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon))return null;
   return {name:e.tags?.name,registered:google?registeredGooglePickupName(e.tags?.name,e.types,hotels):registeredPickupName(e.tags?.name,hotels),types:e.types,placeId:e.placeId,distance:positionDistance(p.lat,p.lon,d)};
  }).filter(e=>e&&isReadablePlaceLabel(e.name)&&e.distance<=150&&(!google||validPlaceRef(e.placeId))).sort((a,b)=>(immediate?0:Number(!!b.registered)-Number(!!a.registered))||a.distance-b.distance);
  const road=elements.filter(e=>e.tags?.highway&&isReadablePlaceLabel(e.tags?.name)).map(e=>({name:e.tags.name,distance:roadDistance(e.geometry,d)})).filter(e=>e.distance<=150).sort((a,b)=>a.distance-b.distance)[0];
  const street=isReadablePlaceLabel(data.street)?data.street.trim():road?.name;
  const seen=new Set(),places=[];
  if(street){seen.add(street.toLocaleLowerCase());places.push({label:street,placeId:null,distance:road?.distance??Infinity});}
  for(const item of candidates){const name=((immediate?null:item.registered)||item.name).trim();if(!isReadablePlaceLabel(name))continue;const key=name.toLocaleLowerCase();if(seen.has(key))continue;seen.add(key);places.push({label:name,placeId:google?item.placeId:null,types:item.types,registered:!immediate&&!!item.registered,distance:item.distance});}
  const preferredPlaces=(controller.snapshot().savedPlaces||[]).flatMap(row=>{
   const point=row.pickup||row.point;
   if(!point)return [];
   const distance=positionDistance(point.latitude,point.longitude,d);
   return distance<=400?[{label:row.label,placeId:placeModel.savedPlaceRef(row,true),registered:true,distance,row}]:[];
  }).sort((a,b)=>a.distance-b.distance).slice(0,4);
  for(const entry of preferredPlaces.reverse()){
   const i=places.findIndex(x=>placeModel.locationKey(x.label)===placeModel.locationKey(entry.label));
   if(i>=0)places.splice(i,1);
   places.splice(street&&!immediate?1:0,0,entry);
  }
  if(immediate){
   for(const row of personal)places.push({label:row.label,placeId:row.id,registered:true,distance:row.distance});
   places.sort((a,b)=>Number(!!b.row)-Number(!!a.row)||a.distance-b.distance);
  }
  places.splice(secondaryAddressSuggestionLimit+Number(!!street));
  if(!places.length){target.result.textContent="Aucun établissement ni rue identifiable. Saisis le départ manuellement.";return;}
  function addMemoryButton(){
   const id=fieldPlaceRef(target.field);
   if(!id||d.accuracy>50)return false;
   const save=document.createElement("button");save.type="button";save.textContent="Enregistrer ce lieu depuis Waze";
   save.onclick=()=>safe(()=>{
    if(!current()||Date.now()-fixAt>60000||fieldPlaceRef(target.field)!==id)throw Error("Position ancienne ou lieu modifié : relance Position actuelle.");
    const label=personalPlaceLabel(id)||target.field.value;
    const existing=(controller.snapshot().savedPlaces||[]).find(row=>row.googleId===id||placeModel.locationKey(row.label)===placeModel.locationKey(label));
    openSavedPlace(existing||{label:label.slice(0,160),address:"",...(placeModel.parseSavedPlaceRef(id)?{}:{googleId:id})},target.field,{latitude:d.latitude,longitude:d.longitude});
    openSavedWaze("pickup");
   });target.result.append(save);return true;
  }
  function accept(place,close=false){
   const ok=place.row?acceptSavedPlace(target.field,place.row):google&&place.placeId&&!place.registered?acceptGoogleChoice(target.field,place,true):assignAddress(target.field,place.label,place.registered&&place.placeId?legacyPickupRef(place.placeId):place.placeId,false);
   if(ok&&close){target.result.replaceChildren();if(!addMemoryButton())target.result.hidden=true;}return ok;
  }
  // Only an independently sourced label may be preselected and saved automatically.
  const first=immediate?places[0]:street?places[0]:google?places.find(p=>p.registered||!p.placeId):places[0];
  if(first)accept(first);target.result.replaceChildren();
  const status=document.createElement("p");status.textContent=immediate&&candidates.length?"Lieu le plus proche proposé · modifiable.":first?.registered?"Établissement du répertoire sélectionné.":google&&candidates.length?"Choisis l’établissement proche ou conserve la rue proposée.":candidates.length?"Établissement le plus proche sélectionné.":data.streetApproximate?"Adresse à proximité détectée — modifiable.":"Rue ou adresse détectée — modifiable.";target.result.append(status);
  if(immediate&&first){const selectedPlace=document.createElement("small");selectedPlace.textContent=first.label;target.result.append(selectedPlace);}
  if(places.length>1||!first){const list=document.createElement("div");list.className="actions";for(const place of places){const choice=document.createElement("button");choice.type="button";choice.textContent=place.label;choice.addEventListener("click",()=>accept(place,true));list.append(choice);}target.result.append(list);}
  if(first&&places.length===1)addMemoryButton();
  const credit=document.createElement("small");credit.textContent=data.provider==="google-places"?(candidates.length?"Google Maps":"Adresse issue du service de localisation Android"):"© OpenStreetMap contributors (ODbL)";
  credit.translate=false;credit.className="muted";target.result.append(credit);
 }).catch(()=>{if(current())target.result.textContent="Lieu ou rue indisponible. Saisis le départ manuellement.";});
}
window.addEventListener("taxi-location",e=>receiveTaxiLocation(e.detail));
renderLists();
renderCashTotals();
resumeWaze();
recoverSumUp();
})();

// Keep the active native input visible after the Android keyboard resizes the viewport.
(()=>{
 let timer;
 function reveal(){clearTimeout(timer);timer=setTimeout(()=>{
  const el=document.activeElement;
  if(!el||!el.matches("input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,select")||el.inputMode==="none")return;
  const v=window.visualViewport, r=el.getBoundingClientRect(), top=v?v.offsetTop:0, bottom=top+(v?v.height:window.innerHeight);
  if(r.top<top+8||r.bottom>bottom-8)el.scrollIntoView({block:"center",inline:"nearest"});
 },180);}
 document.addEventListener("focusin",reveal);
 window.addEventListener("resize",reveal,{passive:true});
 window.visualViewport?.addEventListener("resize",reveal,{passive:true});
})();

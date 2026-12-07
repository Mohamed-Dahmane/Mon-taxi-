"use strict";
const assert=require("node:assert/strict"),create=require("../refonte/course-controller"),core=require("../refonte/clean-core");
const c=create(),month="2026-12",other="2027-01";
c.setFixed(month,30000);c.setFixed(other,12000);
assert.deepEqual(c.fixedRows(month),[{id:"legacy-fixed",label:"Frais fixes existants",amountCents:30000}]);
c.saveFixedRow(month,{id:"legacy-fixed",label:"Assurance",amountCents:31000});
c.saveFixedRow(month,{id:"leasing",label:"Leasing",amountCents:62000});
assert.equal(c.monthly(month).fixed,93000);assert.equal(c.daily(month+"-01").fixed,3000);assert.equal(c.monthly(other).fixed,12000);
c.saveFixedRow(month,{id:"leasing",label:"Leasing",amountCents:31000});
assert.equal(c.monthly(month).fixed,62000);
const copy=create();copy.restore(c.backup());assert.deepEqual(copy.fixedRows(month),c.fixedRows(month));
copy.removeFixedRow(month,"leasing");assert.equal(copy.monthly(month).fixed,31000);
copy.removeFixedRow(month,"legacy-fixed");assert.equal(copy.monthly(month).fixed,0);assert.deepEqual(copy.fixedRows(month),[]);
assert.equal(copy.monthly(other).fixed,12000);
assert.throws(()=>copy.saveFixedRow(month,{id:"bad",label:"",amountCents:500}));
assert.throws(()=>copy.saveFixedRow(month,{id:"bad",label:"Assurance",amountCents:-500}));
assert.throws(()=>core.validateState({...c.snapshot(),fixed:{[month]:100,[other]:12000}}));
console.log("Frais fixes : ancien montant préservé, ajout, modification, suppression, mois indépendant, comptabilité et restauration OK.");
{
 const core=require("../refonte/clean-core"),create=require("../refonte/course-controller"),assert=require("node:assert/strict"),c=create();
 c.saveRecurring({id:"assurance-v1",label:"Assurance",amountCents:10000,from:"2026-01",to:null});
 const jan=c.monthly("2026-01").fixed;
 c.reviseRecurring("assurance-v1",{id:"assurance-v2",label:"Assurance actualisée",amountCents:13000,from:"2026-04",to:null});
 assert.equal(c.monthly("2026-01").fixed,jan);assert.equal(c.monthly("2026-03").fixed,10000);assert.equal(c.monthly("2026-04").fixed,13000);
 assert.throws(()=>c.reviseRecurring("assurance-v1",{id:"assurance-v3",label:"Erreur",amountCents:40000,from:"2026-02"}));
 c.suspendRecurring("assurance-v2","2026-06");assert.equal(c.monthly("2026-05").fixed,13000);assert.equal(c.monthly("2026-06").fixed,0);
 c.reviseRecurring("assurance-v2",{id:"assurance-v3",label:"Assurance reprise",amountCents:14000,from:"2026-08",to:null});
 assert.equal(c.monthly("2026-05").fixed,13000);assert.equal(c.monthly("2026-07").fixed,0);assert.equal(c.monthly("2026-08").fixed,14000);
 const copy=create();copy.restore(c.backup());assert.deepEqual(copy.snapshot(),c.snapshot());
 assert.throws(()=>core.saveRecurring(c.snapshot(),{id:"overlap",seriesId:"assurance-v1",label:"Doublon",amountCents:1,from:"2026-03"}));
 console.log("Charges récurrentes : évolution datée, anciens mois préservés, suspension et reprise sans superposition, sauvegarde OK.");
}

{
 const c=create();
 c.saveRecurring({id:"quarter",label:"Assurance",amountCents:9000,intervalMonths:3,from:"2026-11",to:null});
 assert.equal(c.recurringTotal("2026-11"),9000);
 assert.equal(c.recurringTotal("2026-12"),0);
 c.reviseRecurring("quarter",{id:"quarter-new",label:"Assurance",amountCents:10500,from:"2027-01",to:null});
 assert.equal(c.recurringTotal("2026-11"),9000);
 assert.equal(c.recurringTotal("2027-01"),0);
 assert.equal(c.recurringTotal("2027-02"),10500);
 c.reviseRecurring("quarter-new",{id:"annual",label:"Assurance",amountCents:42000,intervalMonths:12,from:"2027-04",to:null});
 assert.equal(c.recurringTotal("2027-04"),42000);
 assert.equal(c.recurringTotal("2027-05"),0);
 assert.equal(c.recurringTotal("2028-04"),42000);
 c.saveRecurring({id:"half-year",label:"Licence",amountCents:6000,intervalMonths:6,from:"2027-02",to:"2027-11"});
 assert.equal(c.recurringTotal("2027-08"),6000);
 assert.equal(c.recurringTotal("2028-02"),0);
 assert.throws(()=>c.saveRecurring({id:"invalid",label:"Erreur",amountCents:500,intervalMonths:2,from:"2027-01"}),/Périodicité/);
 const restored=create();restored.restore(c.backup());
 assert.deepEqual(restored.snapshot(),c.snapshot());
 assert.equal(restored.monthly("2027-02").fixed,16500);
 console.log("Charges trimestrielles, semestrielles et annuelles : échéances, révision sans rétroactivité et sauvegarde OK.");
}

{
 const c=create();
 const from="2026-12";
 const list=[
  {id:"import-insurance",label:"Assurance test",amountCents:10000},
  {id:"import-financing",label:"Financement test",amountCents:35000}
 ];
 c.saveRecurring({id:"old-insurance",label:"Assurance Test",amountCents:8000,from:"2026-01",to:null});
 c.setFixed(from,5000);
 c.setDay(from+"-01",{...core.fields.reduce((entry,field)=>({...entry,[field]:0}),{}),cash:100000});
 const before=c.snapshot();
 assert.throws(()=>c.importRecurring([...list,{id:"invalid",label:"Invalide",amountCents:0}],from));
 assert.deepEqual(c.snapshot(),before);
 const preview=c.previewRecurringImport(list,from);
 assert.deepEqual(preview.added.map(row=>row.id),["import-financing"]);
 assert.deepEqual(preview.skipped.map(row=>row.id),["import-insurance"]);
 assert.deepEqual(c.snapshot(),before);
 assert.equal(c.importRecurring(list,from),1);
 assert.equal(c.importRecurring(list,from),0);
 assert.equal(c.monthly("2026-11").fixed,8000);
 assert.equal(c.monthly(from).fixed,48000);
 assert.equal(c.monthly(from).result,52000);
 assert.equal(c.monthly("2027-01").fixed,43000);
 c.reviseRecurring("import-financing",{...list[1],id:"revised-financing",amountCents:36000,from:"2027-01"});
 assert.equal(c.monthly(from).fixed,48000);
 assert.equal(c.monthly("2027-01").fixed,44000);
 c.removeRecurring("revised-financing");
 assert.equal(c.monthly("2027-01").fixed,8000);
 console.log("Import mensuel : aperçu sans écriture, import atomique, doublons écartés et bilan recalculé.");
}

{
 const c=create(),day="2026-12-07";
 c.setDay(day,{cash:100000,appli:0,commission:0,fuel:0,expense:0,invoiceHt:0});
 c.saveRecurring({id:"home-fixed",label:"Frais fixes",amountCents:315000,from:"2026-12",to:null});
 const daily=c.daily(day),monthly=c.monthly("2026-12");
 for(const [id,label,category,amountCents] of [
  ["diesel","Carburant · Carte diesel","fuel",3520],
  ["otherfuel","Carburant · Hors carte diesel","fuel",1230],
  ["parking-home","Parking","expense",500]
 ])c.saveExpense({id,day,label,category,amountCents,monthlyOnly:true});
 assert.equal(c.daily(day).cash,daily.cash);
 assert.equal(c.daily(day).revenue,daily.revenue);
 assert.equal(c.daily(day).result,daily.result);
 assert.equal(c.monthly("2026-12").costs,monthly.costs+5250);
 assert.equal(c.monthly("2026-12").result,monthly.result-5250);
 c.saveExpense({id:"otherfuel",day,label:"Carburant · Hors carte diesel",category:"fuel",amountCents:1000});
 assert.equal(c.daily(day).result,daily.result);
 assert.equal(c.monthly("2026-12").result,monthly.result-5020);
 assert.equal(c.monthly("2027-01").costs,315000);
 console.log("Dépenses Accueil : caisse intacte, bilan mensuel mis à jour, correction sans changement d’affectation.");
}

{
 const c=create(),month="2026-12";
 const empty={cash:0,appli:0,commission:0,fuel:0,expense:0,invoiceHt:0};
 c.setDay(month+"-01",{...empty,cash:70000});
 c.setDay(month+"-02",{...empty,cash:30000});
 c.setDay(month+"-30",{...empty,cash:200000});
 assert.deepEqual(c.monthToDate(month+"-07"),{turnover:100000,costs:0,profit:100000,workedDays:2,average:50000});
 assert.equal(c.monthToDate("2027-01-01").average,null);
 c.saveRecurring({id:"monthly-summary-fixed",label:"Charge test",amountCents:315000,from:month,to:null});
 c.saveExpense({id:"monthly-summary-fuel",day:month+"-03",category:"fuel",label:"Carburant",amountCents:2000,monthlyOnly:true});
 c.setDay(month+"-04",{...empty,cash:1000,commission:2000,expense:500});
 assert.deepEqual(c.monthToDate(month+"-07"),{turnover:101000,costs:319500,profit:-218500,workedDays:3,average:-72833});
 console.log("Bilan Accueil : bénéfice par jour d’encaissement, charges mensuelles complètes et écritures futures exclues.");
}

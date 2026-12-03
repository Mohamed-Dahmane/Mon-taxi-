import assert from 'node:assert/strict';
import {createSumUpTransport} from '../supabase/functions/taxi-sumup-oauth/sumup-transport.mjs';
let body={transaction_code:'ABC',foreign_transaction_id:'attempt1',merchant_code:'M1',currency:'EUR',amount:20,type:'PAYMENT',payment_type:'POS',refunded_amount:0,status:'SUCCESSFUL',timestamp:'2026-12-03T09:00:00Z'};
const original={...body};let last;
const transport=createSumUpTransport({clientId:'test-client',clientSecret:'test-secret',fetchImpl:async(url,opts)=>{last=new URL(url);assert.equal(opts.method,'GET');return Response.json(body);}});
const ref={accessToken:'test',merchant:'M1',reference:'ABC',cents:2000},attempt={accessToken:'test',merchant:'M1',attempt:'attempt1',cents:2000};
assert.equal((await transport.getPayment(ref)).status,'SUCCESSFUL');assert.equal(last.searchParams.get('transaction_code'),'ABC');
assert.equal((await transport.getPayment(attempt)).attempt,'attempt1');assert.equal(last.searchParams.get('foreign_transaction_id'),'attempt1');
for(const invalid of [{merchant_code:'OTHER'},{amount:20.001},{amount:19.99},{currency:'USD'},{type:'REFUND'},{payment_type:'CASH'},{refunded_amount:1},{refunded_amount:undefined},{status:'REFUNDED'},{status:'PENDING'},{transaction_code:'OTHER'}]){body={...original,...invalid};await assert.rejects(transport.getPayment(ref));}
for(const status of ['FAILED','CANCELLED']){body={...original,status};assert.equal((await transport.getPayment(attempt)).status,status);await assert.rejects(transport.getPayment(ref));}
body={...original,foreign_transaction_id:'OTHER'};await assert.rejects(transport.getPayment(attempt));
console.log('Lookup OAuth individuel en lecture seule : montant, statut, type, remboursement, marchand, référence vérifiés.');

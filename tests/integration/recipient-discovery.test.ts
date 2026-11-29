import test from 'node:test';import assert from 'node:assert/strict';import {sql} from 'drizzle-orm';
import {db,schema,closeDatabases} from '../../db';import {createId} from '../../lib/id';
import {discoverRecipients,saveDiscoveredRecipient} from '../../lib/recipient-discovery';
import {ensureCustomerProducts} from '../../lib/customer-products';import {energize} from '../../lib/energize';import {payBeneficiary} from '../../lib/banking';
test('contact discovery selects a masked recipient account and pays once without exposing balances',{timeout:60000},async()=>{
 const url=new URL(process.env.DATABASE_URL||'http://invalid');assert.equal(url.hostname,'127.0.0.1');assert.equal(url.port,'55437');assert.equal(url.pathname,'/citizen_core_tests');
 process.env.PRELICENSING_TESTING_ENABLED='true';process.env.AUTH_SECRET='synthetic-recipient-tests-only-123456789';
 const payer=createId(),receiver=createId(),duplicate=createId(),phone='26658009981';
 try{
  for(const [id,number] of [[payer,'26658009980'],[receiver,phone]])await db.insert(schema.users).values({id,email:id+'@test.invalid',passwordHash:'unused',firstName:'Synthetic',lastName:id,phone:number,roles:['CUSTOMER']});
  await ensureCustomerProducts(payer);await ensureCustomerProducts(receiver);
  const result=await discoverRecipients(payer,['+266 5800 9981']);assert.equal(result.recipients.length,1);assert.equal(result.recipients[0].accounts.length,3);
  assert.ok(result.recipients[0].accounts.every(a=>!('balance' in a)&&!('number' in a)&&!('id' in a)));
  const chosen=result.recipients[0].accounts.find(a=>a.type==='SAVINGS')!;assert.ok(chosen.token);
  await assert.rejects(()=>saveDiscoveredRecipient(receiver,chosen.token));
  const saved=await saveDiscoveredRecipient(payer,chosen.token);assert.match(saved.beneficiary.name,/Savings/);
  await db.insert(schema.accounts).values({type:'INTERNAL',name:'Local clearing',number:createId(),systemCode:'CLEARING_LOCAL'}).onConflictDoNothing();await energize(payer);
  const sender=(await db.execute(sql`SELECT id FROM accounts WHERE user_id=${payer} AND type='CURRENT'`)).rows[0];
  const instruction={fromAccountId:String(sender.id),beneficiaryId:saved.beneficiary.id,cents:10000,idempotencyKey:'recipient-test-'+payer};await payBeneficiary(payer,instruction);await payBeneficiary(payer,instruction);
  assert.equal((await db.execute(sql`SELECT balance FROM accounts WHERE user_id=${receiver} AND type='SAVINGS'`)).rows[0].balance,'100.00');
  const crypto=result.recipients[0].accounts.find(a=>a.type==='CRYPTO')!;
  await db.execute(sql`UPDATE accounts SET status='CLOSED' WHERE user_id=${receiver} AND type='CRYPTO'`);
  assert.equal((await discoverRecipients(payer,[phone])).recipients[0].accounts.length,2);await assert.rejects(()=>saveDiscoveredRecipient(payer,crypto.token));
  await db.execute(sql`UPDATE users SET suspended=true WHERE id=${receiver}`);assert.equal((await discoverRecipients(payer,[phone])).recipients.length,0);
  await db.execute(sql`UPDATE users SET suspended=false WHERE id=${receiver}`);
  await db.insert(schema.users).values({id:duplicate,email:duplicate+'@test.invalid',passwordHash:'unused',firstName:'Duplicate',lastName:'Synthetic',phone,roles:['CUSTOMER']});
  assert.equal((await discoverRecipients(payer,[phone])).recipients.length,0);await assert.rejects(()=>saveDiscoveredRecipient(payer,chosen.token));
 }finally{
  for(const id of [payer,receiver,duplicate]){
   await db.execute(sql`DELETE FROM banking_email_outbox WHERE user_id=${id}`);await db.execute(sql`DELETE FROM ledger_entries WHERE transaction_id IN (SELECT id FROM transactions WHERE initiated_by_id=${id})`);await db.execute(sql`DELETE FROM transactions WHERE initiated_by_id=${id}`);
   await db.execute(sql`DELETE FROM beneficiaries WHERE user_id=${id}`);await db.execute(sql`DELETE FROM notifications WHERE user_id=${id}`);await db.execute(sql`DELETE FROM kyc_events WHERE user_id=${id}`);await db.execute(sql`DELETE FROM cards WHERE user_id=${id}`);await db.execute(sql`DELETE FROM accounts WHERE user_id=${id}`);await db.execute(sql`DELETE FROM users WHERE id=${id}`);
  }await closeDatabases();
 }
});

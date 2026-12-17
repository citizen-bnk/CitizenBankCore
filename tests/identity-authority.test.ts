import {test} from 'node:test';import assert from 'node:assert/strict';import {readIdentityAuthority,effectiveBankRoles,credentialsWereRevoked,type IdentityAuthority} from '../lib/identity-authority';
const identity:IdentityAuthority={linked:true,person_id:'fixture',scope:'live',roles:['investor'],email:'fixture@example.invalid',credentials_revoked_before:null};

test('legal dormancy remains a distinct access restriction',async()=>{
 process.env.PROFILE_SERVICE_SECRET='fictional-test-shared-secret-long-enough';
 await assert.rejects(readIdentityAuthority('fixture',async()=>Response.json({detail:{code:'ACCOUNT_DORMANT'}},{status:423})),
  {code:'ACCOUNT_DORMANT',status:423});
});

test('authority quota outages retain recovery codes without trusting upstream messages',async()=>{
 process.env.PROFILE_SERVICE_SECRET='fictional-test-shared-secret-long-enough';
 await assert.rejects(readIdentityAuthority('fixture',async()=>Response.json({code:'DATA_QUOTA_EXHAUSTED',detail:'private database URL'},{status:503})),(error:unknown)=>{
  const issue=error as {code:string;status:number;message:string};
  assert.equal(issue.code,'DATA_QUOTA_EXHAUSTED');assert.equal(issue.status,503);assert.match(issue.message,/return later/);assert.doesNotMatch(issue.message,/private|quota|database/i);return true;
 });
});
test('privileged banking menus follow the verified current authority, not stale stored roles',()=>{assert.deepEqual(effectiveBankRoles(['CUSTOMER','BACK_OFFICE'],identity,'live'),['CUSTOMER']);assert.deepEqual(effectiveBankRoles(['CUSTOMER'],{...identity,roles:['customer','super_admin']},'live'),['CUSTOMER','SUPER_ADMIN']);assert.deepEqual(effectiveBankRoles(['CUSTOMER'],{...identity,roles:['staff','board_member']},'live'),['CUSTOMER','BACK_OFFICE','BOARD_MEMBER']);assert.equal(effectiveBankRoles(['CUSTOMER'],identity,'demo'),null);});
test('credential change invalidates older banking authentication only',()=>{const updated={...identity,credentials_revoked_before:'2026-10-12T12:00:00Z'};assert.equal(credentialsWereRevoked(updated,new Date('2026-10-12T11:59:59Z')),true);assert.equal(credentialsWereRevoked(updated,new Date('2026-10-12T12:00:01Z')),false);assert.equal(credentialsWereRevoked(identity,new Date('2026-10-12T11:59:59Z')),false);});
test('authority failures and subject mismatches fail closed with a recoverable service error',async()=>{process.env.PROFILE_SERVICE_SECRET='fictional-test-shared-secret-long-enough';process.env.CITIZEN_HUB_URL='https://hub.citizenbank.co.ls';for(const response of [new Response('{}',{status:503}),Response.json({...identity,person_id:'another-person'})])await assert.rejects(readIdentityAuthority('fixture',async()=>response),{code:'IDENTITY_AUTHORITY_UNAVAILABLE'});assert.equal(await readIdentityAuthority('fixture',async()=>new Response('{}',{status:404})),null);const accepted=await readIdentityAuthority('fixture',async()=>Response.json(identity));assert.equal(accepted?.person_id,'fixture');});

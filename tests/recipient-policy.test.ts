import test from 'node:test';import assert from 'node:assert/strict';
import {normalizeRecipientPhone,recipientToken,verifyRecipientToken} from '../lib/recipient-policy';
test('recipient phones normalize local Lesotho, South African and international formats',()=>{
 assert.equal(normalizeRecipientPhone('5800 1234'),'26658001234');assert.equal(normalizeRecipientPhone('+266 5800 1234'),'26658001234');assert.equal(normalizeRecipientPhone('00266 5800 1234'),'26658001234');assert.equal(normalizeRecipientPhone('082 123 4567'),'27821234567');assert.equal(normalizeRecipientPhone('123'),null);assert.equal(normalizeRecipientPhone('abc58001234'),null);
});
test('recipient selection is bound to payer, scope, expiry and cannot be tampered with',()=>{
 process.env.AUTH_SECRET='synthetic-recipient-tests-only-123456789';const now=Date.now(),token=recipientToken({payer:'payer-one',account:'account-one',phone:'26658001234',scope:'live'},now);
 assert.equal(verifyRecipientToken(token,'payer-one','live',now).account,'account-one');
 for(const [value,payer,scope,time] of [[token,'payer-two','live',now],[token,'payer-one','demo',now],[token,'payer-one','live',now+301000],[token+'x','payer-one','live',now],[token+'.extra','payer-one','live',now]] as const)assert.throws(()=>verifyRecipientToken(value,payer,scope,time));
});

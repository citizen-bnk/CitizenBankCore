import {sql} from 'drizzle-orm';
import {db} from '@/db';
import {dataScope} from './execution-context';
import {normalizeRecipientPhone,recipientToken,verifyRecipientToken} from './recipient-policy';
import {addBeneficiary} from './banking';
import {BankError} from './errors';
// Match only supplied phone numbers; never return a directory or recipient balances.
export async function discoverRecipients(payer:string,phones:string[]){
 const normalized=[...new Set(phones.map(normalizeRecipientPhone).filter((n):n is string=>Boolean(n)))];
 if(!normalized.length)return {recipients:[]};
 const result=await db.execute(sql`WITH raw_phones AS (
 SELECT id,first_name,last_name,roles,suspended,regexp_replace(phone,'[^0-9]','','g') AS digits FROM users WHERE phone IS NOT NULL
 ), candidates AS (
 SELECT id,first_name,last_name,roles,suspended,CASE
 WHEN digits LIKE '00%' THEN substring(digits FROM 3)
 WHEN length(digits)=8 THEN '266'||digits
 WHEN length(digits)=10 AND digits LIKE '0%' THEN '27'||substring(digits FROM 2)
 ELSE digits END AS canonical FROM raw_phones
 ), unique_phones AS (SELECT canonical FROM candidates GROUP BY canonical HAVING count(*)=1)
 SELECT c.id,c.first_name,c.last_name,c.canonical,a.id AS account_id,a.type,a.number,a.currency
 FROM candidates c JOIN unique_phones p USING(canonical) JOIN accounts a ON a.user_id=c.id
 WHERE c.canonical IN (SELECT jsonb_array_elements_text(${JSON.stringify(normalized)}::jsonb)) AND c.id<>${payer} AND NOT c.suspended AND 'CUSTOMER'=ANY(c.roles)
 AND a.status='ACTIVE' AND a.type IN ('CURRENT','SAVINGS','CRYPTO') ORDER BY c.first_name,a.type`);
 const grouped=new Map<string,{name:string;phone:string;accounts:{type:string;last4:string;currency:string;token:string}[]}>();
 for(const r of result.rows){const phone=String(r.canonical);if(!grouped.has(phone))grouped.set(phone,{name:[r.first_name,r.last_name].filter(Boolean).join(' '),phone:'+'+phone,accounts:[]});
 grouped.get(phone)!.accounts.push({type:String(r.type),last4:String(r.number).slice(-4),currency:String(r.currency),token:recipientToken({payer,account:String(r.account_id),phone,scope:dataScope()})});}
 return {recipients:[...grouped.values()]};
}
export async function saveDiscoveredRecipient(payer:string,token:string){
 const claim=verifyRecipientToken(token,payer,dataScope());
 const current=await discoverRecipients(payer,[claim.phone]);
 const match=current.recipients.flatMap(p=>p.accounts.map(a=>({person:p,account:a}))).find(r=>verifyRecipientToken(r.account.token,payer,dataScope()).account===claim.account);
 if(!match)throw new BankError('RECIPIENT_UNAVAILABLE','This recipient account is no longer available. Find the recipient again.',422);
 const records=await db.execute(sql`SELECT number FROM accounts WHERE id=${claim.account} AND status='ACTIVE'`);
 if(!records.rows[0])throw new BankError('RECIPIENT_UNAVAILABLE','Choose another recipient account.',422);
 const label={CURRENT:'Cheque',SAVINGS:'Savings',CRYPTO:'Crypto sandbox'}[match.account.type]||match.account.type;
 const ben=await addBeneficiary(payer,{name:(match.person.name+' · '+label+' •'+match.account.last4).slice(0,120),bankName:'Citizen Bank',accountNumber:String(records.rows[0].number)});
 return {beneficiary:{id:ben.id,name:ben.name,type:ben.type,bankName:ben.bankName,accountLast4:ben.accountNumber.slice(-4)}};
}

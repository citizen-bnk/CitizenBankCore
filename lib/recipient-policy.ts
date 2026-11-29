import {createHmac,timingSafeEqual} from 'node:crypto';
import {BankError} from './errors';
export function normalizeRecipientPhone(value:string){
 const raw=value.trim();if(!/^[+\d\s().-]+$/.test(raw))return null;
 let digits=raw.replace(/\D/g,'');if(digits.startsWith('00'))digits=digits.slice(2);
 if(digits.length===8)digits='266'+digits;
 else if(digits.length===10&&digits.startsWith('0'))digits='27'+digits.slice(1);
 return /^[1-9]\d{9,14}$/.test(digits)?digits:null;
}
type Claim={payer:string;account:string;phone:string;scope:string;exp:number};
function secret(){const key=process.env.AUTH_SECRET||'';if(key.length<32)throw new BankError('RECIPIENT_LOOKUP_UNAVAILABLE','Recipient lookup is temporarily unavailable. Try again later.',503);return key;}
export function recipientToken(claim:Omit<Claim,'exp'>,now=Date.now()){
 const payload=Buffer.from(JSON.stringify({...claim,exp:Math.floor(now/1000)+300})).toString('base64url');
 return payload+'.'+createHmac('sha256',secret()).update('recipient:'+payload).digest('base64url');
}
export function verifyRecipientToken(token:string,payer:string,scope:string,now=Date.now()):Claim{
 try{const parts=token.split('.');if(parts.length!==2||token.length>1500)throw Error();
 const expected=createHmac('sha256',secret()).update('recipient:'+parts[0]).digest(),actual=Buffer.from(parts[1],'base64url');
 if(expected.length!==actual.length||!timingSafeEqual(expected,actual))throw Error();
 const c=JSON.parse(Buffer.from(parts[0],'base64url').toString()) as Claim;
 if(c.payer!==payer||c.scope!==scope||!Number.isInteger(c.exp)||c.exp<=now/1000||c.exp>now/1000+305||typeof c.account!=='string'||typeof c.phone!=='string')throw Error();return c;
 }catch{throw new BankError('RECIPIENT_SELECTION_EXPIRED','Find this recipient again and choose their account.',422);}
}

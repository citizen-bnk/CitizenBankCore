import {z} from 'zod';
import {authed,body} from '@/lib/api';
import {rateLimit} from '@/lib/rate-limit';
import {discoverRecipients,saveDiscoveredRecipient} from '@/lib/recipient-discovery';
const input=z.union([z.object({phones:z.array(z.string().min(8).max(35)).min(1).max(20)}).strict(),z.object({token:z.string().min(30).max(1500)}).strict()]);
export const POST=authed(async(req,s)=>{
 await rateLimit(req,'recipient-discovery',10,300000,s.userId);
 const data=await body(req,input);
 return Response.json('phones' in data?await discoverRecipients(s.userId,data.phones):await saveDiscoveredRecipient(s.userId,data.token),{headers:{'Cache-Control':'no-store'}});
});

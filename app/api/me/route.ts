import { headers } from "next/headers";
import { authed, body } from "@/lib/api";
import { getOverview, updateProfile } from "@/lib/banking";
import { localeForCountry } from "@/lib/currency";
import { profileProof } from "@/lib/profile-service";
import { BankError } from "@/lib/errors";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { profileSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

/** Everything a client needs to render the home screens in one round trip. */
export const GET = authed(async (req, s) => {
  const h = await headers();
  const qCountry = new URL(req.url).searchParams.get("country");
  const country = h.get("x-vercel-ip-country") || h.get("x-cb-country") || qCountry;
  return { ...(await getOverview(s.userId,s.roles)), locale: localeForCountry(country) };
});

export const PATCH = authed(async (req, s) => {
  const input=await body(req, profileSchema);
  if(input.phone!==undefined){
    const [user]=await db.select({personId:schema.users.personId}).from(schema.users).where(eq(schema.users.id,s.userId));
    const secret=process.env.PROFILE_SERVICE_SECRET;
    if(!user?.personId||!secret)throw new BankError("PROFILE_UNAVAILABLE","Link your shared Citizen profile before updating contact details.",503);
    const headers=(method:"GET"|"PATCH",payload:string)=>({"Content-Type":"application/json","X-Citizen-Profile-Token":profileProof(user.personId!,method,payload,secret)});
    let endpoint="https://citizenbank.co.ls/api/platform/profile-service";
    let response=await fetch(endpoint,{headers:headers("GET",""),cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(response.status===404){endpoint="https://hub.citizenbank.co.ls/api/platform/profile-service";response=await fetch(endpoint,{headers:headers("GET",""),cache:"no-store",signal:AbortSignal.timeout(10000)});}
    if(!response.ok)throw new BankError("PROFILE_UNAVAILABLE","Your shared profile could not be loaded.",503);
    const shared=await response.json();
    const payload=JSON.stringify({phone:input.phone,version:shared.profile.version});
    const saved=await fetch(endpoint,{method:"PATCH",headers:headers("PATCH",payload),body:payload,signal:AbortSignal.timeout(10000)});
    if(!saved.ok)throw new BankError("PROFILE_UNAVAILABLE","Your shared profile could not be saved. Reload and retry.",saved.status===409?409:503);
  }
  await updateProfile(s.userId, {preferredLanguage:input.preferredLanguage,preferredTheme:input.preferredTheme});
  return { ok: true };
});

import { z } from "zod";
import { authed, body } from "@/lib/api";
import {connectedAIConfig,providerFetch} from "@/lib/provider-connection";
import { speechWithFailover } from "@/lib/speech-providers";
import { rateLimit } from '@/lib/rate-limit';
export const maxDuration = 30;
const schemaIn = z.object({ text: z.string().trim().min(1).max(4000),
  language_code: z.enum(["en", "st", "zu"]).default("en"),
  voice_preference: z.enum(["female", "male"]).optional() });
/** ElevenLabs first, OpenAI second. Provider requests stay on the server. */
export const POST = authed(async (req,s) => {
  await rateLimit(req,'speech',30,300_000,s.userId);
  const { text, language_code, voice_preference } = await body(req, schemaIn);
  return speechWithFailover(text, language_code, await connectedAIConfig(), providerFetch, voice_preference);
});

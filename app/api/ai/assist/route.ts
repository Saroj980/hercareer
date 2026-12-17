import { z } from "zod";
import {
  session,
  readAuxConfig,
  readWorkspaceForUser,
} from "../../../../lib/server";
import { sameOrigin } from "../../../../lib/security";
import { manual } from "../../../../lib/match";
import { callGemini } from "../../../../lib/agent";

export const maxDuration = 45;

export async function POST(req: Request) {
  const s = await session();
  if (!sameOrigin(req) || !s) {
    return Response.json({ error: true }, { status: 403 });
  }

  const parsed = z
    .object({ jobId: z.string().min(1).max(100) })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: true }, { status: 400 });
  }

  const aux = await readAuxConfig();
  const apiKey = aux.geminiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return Response.json(
      {
        error: true,
        message:
          "No Gemini API key configured. Add your free Google AI Studio key in Settings, or use the copy-ready manual prompt.",
      },
      { status: 503 },
    );
  }

  try {
    const { data } = await readWorkspaceForUser(String(s.email));
    const job = data.jobs.find((j) => j.id === parsed.data.jobId);
    if (!job || !data.profile.verified) {
      return Response.json(
        { error: true, message: "Verify your profile and select a job first." },
        { status: 400 },
      );
    }

    const prompt = manual.prepare(job, data.profile);
    const { text } = await callGemini(apiKey, prompt, { timeoutMs: 30000 });

    if (!text) {
      return Response.json(
        { error: true, message: "Empty response from Gemini API." },
        { status: 502 },
      );
    }

    return Response.json({ ok: true, text });
  } catch (e) {
    return Response.json(
      {
        error: true,
        message:
          e instanceof Error
            ? e.message
            : "Could not complete AI draft request.",
      },
      { status: 502 },
    );
  }
}

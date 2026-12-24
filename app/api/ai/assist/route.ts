import { z } from "zod";
import {
  session,
  readAuxConfig,
  readWorkspaceForUser,
} from "../../../../lib/server";
import { sameOrigin } from "../../../../lib/security";
import { tracks } from "../../../../lib/model";
import {
  manual,
  tailorPrompt,
  assembleTailoredDocuments,
} from "../../../../lib/match";
import { callGemini, extractJsonBlock } from "../../../../lib/agent";

export const maxDuration = 45;

export async function POST(req: Request) {
  const s = await session();
  if (!sameOrigin(req) || !s) {
    return Response.json({ error: true }, { status: 403 });
  }

  const parsed = z
    .object({
      jobId: z.string().min(1).max(100),
      mode: z.enum(["brief", "tailor"]).default("brief"),
      track: z.enum(tracks).default("auto"),
    })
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

    if (parsed.data.mode === "tailor") {
      const prompt = tailorPrompt(job, data.profile, parsed.data.track);
      const { text } = await callGemini(apiKey, prompt, {
        jsonMode: true,
        timeoutMs: 35000,
      });
      const obj = extractJsonBlock(text) as Record<string, unknown> | null;
      if (!obj) {
        return Response.json(
          {
            error: true,
            message:
              "Gemini returned an unstructured response. Retry or use the deterministic tailored draft.",
          },
          { status: 502 },
        );
      }
      const tailored = assembleTailoredDocuments(
        obj,
        job,
        data.profile,
        parsed.data.track,
      );
      return Response.json({ ok: true, text: tailored.cv, tailored });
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

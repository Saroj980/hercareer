import { z } from "zod";
import {
  session,
  readAuxConfig,
  readWorkspaceForUser,
} from "../../../../lib/server";
import { sameOrigin } from "../../../../lib/security";
import { manual } from "../../../../lib/match";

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
          "No Gemini API key configured. Use the copy-ready manual prompt for free ChatGPT/Gemini web chat instead.",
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
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey,
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2 },
        }),
      },
    );

    if (!resp.ok) {
      return Response.json(
        {
          error: true,
          message:
            "Gemini API request failed or hit free-tier rate limits. You can still use the built-in deterministic generator or copy-ready prompt.",
        },
        { status: 502 },
      );
    }

    const json = await resp.json();
    const text =
      json?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("\n")
        .trim() || "";

    if (!text) {
      return Response.json(
        { error: true, message: "Empty response from Gemini API." },
        { status: 502 },
      );
    }

    return Response.json({ ok: true, text });
  } catch {
    return Response.json(
      { error: true, message: "Could not complete AI draft request." },
      { status: 503 },
    );
  }
}

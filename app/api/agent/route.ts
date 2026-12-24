import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  session,
  readAuxConfig,
  readWorkspaceForUser,
  writeWorkspaceForUser,
  cookieNames,
  cookieFlags,
} from "../../../lib/server";
import { sameOrigin, resolveOrigin } from "../../../lib/security";
import {
  canonical,
  duplicate,
  link,
  norm,
  type Data,
  type Job,
} from "../../../lib/model";
import { assess } from "../../../lib/match";
import {
  callGemini,
  fetchPublicJobPage,
  searchJobsWithGemini,
  scanPublicFeedOrCareerPage,
  scanAllPublicSources,
  extractJobFromText,
} from "../../../lib/agent";

export const maxDuration = 60;

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("extract_url"),
    url: link,
  }),
  z.object({
    action: z.literal("extract_text"),
    text: z.string().min(10).max(12000),
  }),
  z.object({
    action: z.literal("scan_feed"),
    url: link,
    autoSave: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("scan_all"),
    autoSave: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("search_jobs"),
    query: z.string().max(180).optional(),
    autoSave: z.boolean().default(true),
  }),
  z.object({
    action: z.literal("test_gemini"),
  }),
]);

export async function POST(req: Request) {
  const s = await session();
  if (!sameOrigin(req) || !s) {
    return Response.json({ error: true }, { status: 403 });
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      { error: true, message: "Invalid request payload." },
      { status: 400 },
    );
  }

  const aux = await readAuxConfig();
  const apiKey = aux.geminiKey || process.env.GEMINI_API_KEY;
  const email = String(s.email);

  try {
    if (parsed.data.action === "test_gemini") {
      if (!apiKey) {
        return Response.json(
          { error: true, message: "Save your Gemini API key first." },
          { status: 400 },
        );
      }
      const res = await callGemini(apiKey, "Reply with OK.", {
        timeoutMs: 12000,
      });
      return Response.json({ ok: true, reply: res.text.slice(0, 40) });
    }

    if (parsed.data.action === "extract_url") {
      const result = await fetchPublicJobPage(parsed.data.url, apiKey);
      return Response.json({ ok: true, ...result });
    }

    if (parsed.data.action === "extract_text") {
      const result = await extractJobFromText(parsed.data.text, apiKey);
      return Response.json({ ok: true, ...result });
    }

    if (parsed.data.action === "search_jobs" && !apiKey) {
      return Response.json(
        {
          error: true,
          message:
            "Add your free Google AI Studio Gemini API key in Settings first to run AI job discovery.",
        },
        { status: 503 },
      );
    }

    const initial = await readWorkspaceForUser(email);
    let currentData: Data = initial.data;
    let updatedTokens = initial.updatedTokens;

    let found: Job[] = [];
    let groundingSources: { title: string; url: string }[] = [];
    let sourceReport: { name: string; count: number; note?: string }[] = [];
    let blockedReason: string | undefined;

    if (parsed.data.action === "scan_all") {
      const allRes = await scanAllPublicSources(currentData.profile, apiKey);
      found = allRes.jobs;
      sourceReport = allRes.sourceReport;
    } else if (parsed.data.action === "scan_feed") {
      const scanRes = await scanPublicFeedOrCareerPage(
        parsed.data.url,
        currentData.profile,
        apiKey,
      );
      found = scanRes.jobs;
      blockedReason = scanRes.blockedReason;
    } else {
      const searchRes = await searchJobsWithGemini(
        apiKey!,
        currentData.profile,
        parsed.data.query,
      );
      found = searchRes.jobs;
      groundingSources = searchRes.groundingSources;
    }

    const existing = [...currentData.jobs];
    const fresh: Job[] = [];
    let skipped = 0;

    for (const j of found) {
      if (
        existing.some((x) => duplicate(x, j)) ||
        fresh.some((x) => duplicate(x, j))
      ) {
        skipped++;
        continue;
      }
      fresh.push(j);
    }

    const rankedFresh = [...fresh]
      .sort(
        (a, b) =>
          assess(a, currentData.profile).rank -
          assess(b, currentData.profile).rank,
      )
      .slice(0, 12);

    let added = 0;
    if (
      parsed.data.autoSave &&
      currentData.connections.Sheets &&
      rankedFresh.length
    ) {
      for (const j of rankedFresh) {
        try {
          const match = assess(j, currentData.profile);
          const writeRes = await writeWorkspaceForUser(email, {
            type: "job",
            value: j,
            urlKey: canonical(j.url),
            pairKey: norm(j.company) + "|" + norm(j.title),
            match: {
              band: match.band,
              strengths: match.strengths.map((x) => x.name),
              gaps: match.gaps.map((x) => x.name),
              evidence: match.strengths
                .map((x) => x.evidence)
                .join("\n")
                .slice(0, 16000),
            },
            requestId: randomUUID(),
            revision: currentData.revision,
          });
          currentData = writeRes.data;
          if (writeRes.updatedTokens) updatedTokens = writeRes.updatedTokens;
          added++;
        } catch {
          skipped++;
        }
      }
    }

    const res = NextResponse.json({
      ok: true,
      added,
      skipped,
      discovered: rankedFresh,
      groundingSources,
      sourceReport,
      blockedReason,
      data: currentData,
    });
    if (updatedTokens) {
      const origin = resolveOrigin(req);
      res.cookies.set(cookieNames(origin).tokens, updatedTokens, {
        ...cookieFlags(origin),
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return res;
  } catch (e) {
    return Response.json(
      {
        error: true,
        message:
          e instanceof Error ? e.message : "AI agent request failed.",
      },
      { status: 502 },
    );
  }
}

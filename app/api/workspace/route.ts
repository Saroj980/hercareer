import { NextResponse } from "next/server";
import { z } from "zod";
import {
  session,
  Stale,
  readWorkspaceForUser,
  writeWorkspaceForUser,
  cookieNames,
  cookieFlags,
} from "../../../lib/server";
import { sameOrigin, resolveOrigin } from "../../../lib/security";
import {
  validate,
  actionSchema,
  caution,
  canonical,
  norm,
  validProfile,
  type CVTrack,
} from "../../../lib/model";
import { generate, assess, fingerprint } from "../../../lib/match";

export const maxDuration = 60;
const fail = (status: number, message?: string) =>
  Response.json({ error: true, message }, { status });

export async function GET(req: Request) {
  const s = await session();
  if (!s) return fail(401);
  try {
    const { data, updatedTokens } = await readWorkspaceForUser(String(s.email));
    const res = NextResponse.json(data);
    if (updatedTokens) {
      const origin = resolveOrigin(req);
      res.cookies.set(cookieNames(origin).tokens, updatedTokens, {
        ...cookieFlags(origin),
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return res;
  } catch {
    return fail(503);
  }
}

export async function POST(req: Request) {
  const s = await session();
  if (!sameOrigin(req) || !s) return fail(403);
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length")) > 3600000
  )
    return fail(400);

  const parsed = z
    .object({
      requestId: z.uuid(),
      revision: z.string().max(70),
      action: actionSchema,
    })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400);
  const { action: a, requestId, revision } = parsed.data;

  try {
    const { data: d } = await readWorkspaceForUser(String(s.email));
    if (a.type !== "setup_workspace" && d.revision !== revision) return fail(409);

    try {
      validate(a, d);
    } catch (err) {
      return fail(400, err instanceof Error ? err.message : undefined);
    }

    if (
      a.type !== "connect" &&
      a.type !== "setup_workspace" &&
      !d.connections.Sheets
    ) {
      return fail(403);
    }

    let extra: Record<string, unknown> = {};

    if (a.type === "upload") {
      const file = Buffer.from(a.bytes, "base64");
      if (
        !d.connections.Drive ||
        file.length > 2500000 ||
        !file.subarray(0, 5).equals(Buffer.from("%PDF-")) ||
        !file.subarray(-1024).includes("%%EOF")
      )
        return fail(400);
    }

    if (a.type === "document") {
      const j = d.jobs.find((x) => x.id === a.jobId);
      const isBaseTrack = a.kind === "CV" && a.jobId.startsWith("base-");
      const inferredTrack = (
        isBaseTrack ? a.jobId.slice(5) : a.track || "auto"
      ) as CVTrack;
      if (
        !d.connections.Drive ||
        (a.kind !== "Interview" &&
          (!d.profile.verified || !validProfile(d.profile))) ||
        (a.kind !== "Master" && !isBaseTrack && !j) ||
        (a.kind === "Master" && a.jobId !== "master") ||
        ((a.kind === "CV" || a.kind === "Letter") &&
          !isBaseTrack &&
          (!j || caution(j) !== "Reviewed")) ||
        (a.customContent && a.kind !== "CV" && a.kind !== "Letter")
      ) {
        return fail(403);
      }
      const content =
        a.customContent || generate(a.kind, d.profile, j, inferredTrack);
      if (!content || fingerprint(content) !== a.fingerprint) return fail(409);
      extra = { content };
    }

    if (a.type === "job") {
      const match = assess(a.value, d.profile);
      extra = {
        urlKey: canonical(a.value.url),
        pairKey: norm(a.value.company) + "|" + norm(a.value.title),
        match: {
          band: match.band,
          strengths: match.strengths.map((x) => x.name),
          gaps: match.gaps.map((x) => x.name),
          evidence: match.strengths
            .map((x) => x.evidence)
            .join("\n")
            .slice(0, 16000),
        },
      };
    }

    const result = await writeWorkspaceForUser(String(s.email), {
      ...a,
      ...extra,
      requestId,
      revision,
    });
    const res = NextResponse.json(result.data);
    if (result.updatedTokens) {
      const origin = resolveOrigin(req);
      res.cookies.set(cookieNames(origin).tokens, result.updatedTokens, {
        ...cookieFlags(origin),
        maxAge: 60 * 60 * 24 * 30,
      });
    }
    return res;
  } catch (e) {
    if (e instanceof Stale) return fail(409);
    return fail(503, e instanceof Error ? e.message : undefined);
  }
}

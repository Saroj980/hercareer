import { NextResponse } from "next/server";
import { z } from "zod";
import {
  session,
  readAuxConfig,
  sealAuxConfig,
  cookieNames,
  cookieFlags,
  sendTelegramMessage,
} from "../../../../lib/server";
import { sameOrigin, resolveOrigin } from "../../../../lib/security";

export async function POST(req: Request) {
  const s = await session();
  if (!sameOrigin(req) || !s) return Response.json({ error: true }, { status: 403 });

  const body = z
    .discriminatedUnion("action", [
      z.object({
        action: z.literal("save"),
        geminiKey: z.string().max(240).optional(),
        telegramToken: z.string().max(240).optional(),
        telegramChatId: z.string().max(80).optional(),
      }),
      z.object({ action: z.literal("clear") }),
      z.object({ action: z.literal("test_telegram") }),
    ])
    .safeParse(await req.json().catch(() => null));

  if (!body.success) return Response.json({ error: true }, { status: 400 });

  const origin = resolveOrigin(req);
  const names = cookieNames(origin);
  const cFlags = cookieFlags(origin);

  if (body.data.action === "test_telegram") {
    try {
      await sendTelegramMessage(
        "HerCareer AI test notification: optional Telegram alerts are working.",
      );
      return Response.json({ ok: true });
    } catch (e) {
      return Response.json(
        { error: true, message: e instanceof Error ? e.message : "Failed" },
        { status: 400 },
      );
    }
  }

  if (body.data.action === "clear") {
    const res = NextResponse.json({
      ok: true,
      aiReady: Boolean(process.env.GEMINI_API_KEY),
      telegramReady: Boolean(
        process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID,
      ),
    });
    res.cookies.set(names.aux, "", { ...cFlags, maxAge: 0 });
    return res;
  }

  const prev = await readAuxConfig();
  const next = {
    geminiKey:
      body.data.geminiKey !== undefined
        ? body.data.geminiKey.trim() || undefined
        : prev.geminiKey,
    telegramToken:
      body.data.telegramToken !== undefined
        ? body.data.telegramToken.trim() || undefined
        : prev.telegramToken,
    telegramChatId:
      body.data.telegramChatId !== undefined
        ? body.data.telegramChatId.trim() || undefined
        : prev.telegramChatId,
  };
  const sealed = await sealAuxConfig(next);
  const res = NextResponse.json({
    ok: true,
    aiReady: Boolean(process.env.GEMINI_API_KEY || next.geminiKey),
    telegramReady: Boolean(
      (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) ||
        (next.telegramToken && next.telegramChatId),
    ),
  });
  res.cookies.set(names.aux, sealed, {
    ...cFlags,
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}


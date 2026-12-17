import { cookies } from "next/headers";
import { unpack, seal, account, signature, nonce, resolveOrigin } from "./security";
import {
  empty,
  type Data,
  jobSchema,
  profileSchema,
  taskSchema,
} from "./model";
import {
  type GoogleTokenState,
  readGoogleWorkspace,
  executeGoogleCommand,
  revokeGoogleToken,
  hasDriveScope,
  hasGmailScope,
} from "./google";

export function scriptConfigured() {
  const e = process.env;
  return !!(
    e.CANDIDATE_EMAIL &&
    /^https:\/\/script.google.com\/macros\/s\/[\w-]+\/exec$/.test(
      e.SCRIPT_URL || "",
    ) &&
    (e.SCRIPT_SECRET || "").length >= 32 &&
    e.SESSION_SECRET !== e.SCRIPT_SECRET
  );
}

export function oauthConfigured() {
  const e = process.env;
  return !!(
    e.GOOGLE_CLIENT_ID &&
    e.GOOGLE_CLIENT_SECRET &&
    (e.SESSION_SECRET || "").length >= 32
  );
}

export function configured() {
  return process.env.DEMO_MODE !== "true" && oauthConfigured();
}

export function isHttpsOrigin(origin = resolveOrigin()) {
  return origin.startsWith("https://");
}

export function cookieNames(origin = resolveOrigin()) {
  const host = isHttpsOrigin(origin);
  return {
    session: host ? "__Host-career" : "hc_career",
    flow: host ? "__Host-hcflow" : "hc_flow",
    tokens: host ? "__Host-hctokens" : "hc_tokens",
    aux: host ? "__Host-hcaux" : "hc_aux",
  };
}

export function cookieFlags(origin = resolveOrigin()) {
  return {
    secure: isHttpsOrigin(origin),
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
  };
}

export const cookieName = "__Host-career";
export const flags = {
  secure: true,
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
};

export async function session() {
  if (!configured()) return null;
  const jar = await cookies();
  const names = cookieNames();
  const raw =
    jar.get(names.session)?.value || jar.get("__Host-career")?.value || "";
  const payload = await unpack(raw, "app");
  return payload?.sub && account(payload.email, true) ? payload : null;
}

export type AuxConfig = {
  geminiKey?: string;
  telegramToken?: string;
  telegramChatId?: string;
};

export async function readAuxConfig(): Promise<AuxConfig> {
  const jar = await cookies();
  const names = cookieNames();
  const raw = jar.get(names.aux)?.value || "";
  if (!raw) return {};
  const payload = await unpack(raw, "aux");
  if (!payload) return {};
  return {
    geminiKey: typeof payload.geminiKey === "string" ? payload.geminiKey : undefined,
    telegramToken:
      typeof payload.telegramToken === "string" ? payload.telegramToken : undefined,
    telegramChatId:
      typeof payload.telegramChatId === "string" ? payload.telegramChatId : undefined,
  };
}

export async function sealAuxConfig(aux: AuxConfig) {
  return seal(aux, "aux", 60 * 60 * 24 * 30);
}

export async function readTokenState(
  expectedEmail: string,
): Promise<GoogleTokenState | null> {
  const jar = await cookies();
  const names = cookieNames();
  const raw = jar.get(names.tokens)?.value || "";
  if (!raw) return null;
  const payload = await unpack(raw, "gtokens");
  if (
    !payload ||
    typeof payload.email !== "string" ||
    payload.email.toLowerCase() !== expectedEmail.toLowerCase() ||
    typeof payload.accessToken !== "string"
  ) {
    return null;
  }
  return {
    email: payload.email,
    accessToken: payload.accessToken,
    refreshToken:
      typeof payload.refreshToken === "string" ? payload.refreshToken : undefined,
    expiresAt: Number(payload.expiresAt || 0),
    scopes: String(payload.scopes || ""),
    sheetsOn: Boolean(payload.sheetsOn),
    driveOn: Boolean(payload.driveOn),
    gmailOn: Boolean(payload.gmailOn),
    rootId: typeof payload.rootId === "string" ? payload.rootId : undefined,
    sheetId: typeof payload.sheetId === "string" ? payload.sheetId : undefined,
    labelId: typeof payload.labelId === "string" ? payload.labelId : undefined,
  };
}

export async function sealTokenState(state: GoogleTokenState) {
  return seal(state as unknown as Record<string, unknown>, "gtokens", 60 * 60 * 24 * 30);
}

export interface StorageAdapter {
  read(): Promise<Data>;
  write(command: unknown): Promise<Data>;
}
export class Stale extends Error {}

async function sendScript(command: unknown) {
  if (!configured() || !scriptConfigured()) throw Error("offline");
  const secret = process.env.SCRIPT_SECRET!;
  for (let tries = 0; tries < 2; tries++) {
    const packet = JSON.stringify({
      at: Date.now(),
      nonce: nonce(),
      owner: process.env.CANDIDATE_EMAIL?.trim().toLowerCase(),
      command,
    });
    try {
      const r = await fetch(process.env.SCRIPT_URL!, {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(22000),
        body: JSON.stringify({ packet, mac: signature(packet, secret) }),
        headers: { "Content-Type": "application/json" },
      });
      if (!r.ok) throw Error("offline");
      const result = await r.json();
      if (result.error === "conflict") throw new Stale();
      if (!result.ok) throw Error("offline");
      return result.data;
    } catch (e) {
      if (e instanceof Stale || tries === 1) throw e;
      await new Promise((r) => setTimeout(r, 450));
    }
  }
}

export function decodeData(raw: Data): Data {
  return {
    ...empty,
    ...raw,
    profile: raw.profile ? profileSchema.parse(raw.profile) : empty.profile,
    jobs: raw.jobs.map((j) => jobSchema.parse(j)),
    tasks: raw.tasks.map((t) => taskSchema.parse(t)),
  };
}

export const sheets: StorageAdapter = {
  read: async () => decodeData(await sendScript({ type: "read" })),
  write: async (cmd) => decodeData(await sendScript(cmd)),
};

export const diagnostics = () => sendScript({ type: "status" });

export async function getAuxFlags() {
  const aux = await readAuxConfig();
  return {
    aiReady: Boolean(process.env.GEMINI_API_KEY || aux.geminiKey),
    telegramReady: Boolean(
      (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) ||
        (aux.telegramToken && aux.telegramChatId),
    ),
  };
}

export async function sendTelegramMessage(text: string) {
  const aux = await readAuxConfig();
  const bot = aux.telegramToken || process.env.TELEGRAM_BOT_TOKEN;
  const chat = aux.telegramChatId || process.env.TELEGRAM_CHAT_ID;
  if (!bot || !chat) throw new Error("Telegram is not configured");
  const r = await fetch(`https://api.telegram.org/bot${bot}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error("Telegram delivery failed");
}

export async function readWorkspaceForUser(email: string): Promise<{
  data: Data;
  updatedTokens?: string;
}> {
  const flagsVal = await getAuxFlags();
  const tokens = await readTokenState(email);
  if (tokens && hasDriveScope(tokens.scopes)) {
    const res = await readGoogleWorkspace(tokens, flagsVal);
    return {
      data: decodeData(res.data),
      updatedTokens: res.changed ? await sealTokenState(res.state) : undefined,
    };
  }
  if (scriptConfigured()) {
    const raw = await sheets.read();
    return { data: { ...raw, setupMode: "script", ...flagsVal } };
  }
  return {
    data: {
      ...empty,
      setupMode: "oauth",
      mailReady: tokens ? hasGmailScope(tokens.scopes) : false,
      ...flagsVal,
    },
  };
}

export async function writeWorkspaceForUser(
  email: string,
  command: any,
): Promise<{
  data: Data;
  updatedTokens?: string;
  revokeTokens?: boolean;
}> {
  const flagsVal = await getAuxFlags();
  const tokens = await readTokenState(email);
  if (tokens && hasDriveScope(tokens.scopes)) {
    try {
      const res = await executeGoogleCommand(tokens, command, flagsVal);
      if (command.type === "send_reminder" && flagsVal.telegramReady) {
        await sendTelegramMessage(
          `HerCareer ${command.kind} review: check your dashboard for jobs, follow-ups, and interviews.`,
        ).catch(() => null);
      }
      return {
        data: decodeData(res.data),
        updatedTokens: res.changed ? await sealTokenState(res.state) : undefined,
      };
    } catch (e) {
      if (e instanceof Error && e.message === "conflict") throw new Stale();
      throw e;
    }
  }
  if (scriptConfigured()) {
    const raw = await sheets.write(command);
    return { data: { ...raw, setupMode: "script", ...flagsVal } };
  }
  throw new Error("Connect your Google Drive & Sheets workspace in Settings first.");
}

export async function disconnectAndRevoke(email: string) {
  const tokens = await readTokenState(email);
  if (tokens) {
    await revokeGoogleToken(tokens.refreshToken || tokens.accessToken);
  }
}

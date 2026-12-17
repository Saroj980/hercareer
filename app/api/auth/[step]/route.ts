import { NextResponse, type NextRequest } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import {
  configured,
  session,
  cookieNames,
  cookieFlags,
  readTokenState,
  sealTokenState,
  disconnectAndRevoke,
} from "../../../../lib/server";
import {
  account,
  nonce,
  seal,
  unpack,
  challenge,
  sameOrigin,
  resolveOrigin,
} from "../../../../lib/security";
import {
  provisionWorkspace,
  hasGmailScope,
  type GoogleTokenState,
} from "../../../../lib/google";

const keys = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

type Ctx = { params: Promise<{ step: string }> };

const WORKSPACE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

const GMAIL_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/gmail.labels",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
].join(" ");

export async function GET(req: NextRequest, ctx: Ctx) {
  if (!configured()) return new Response(null, { status: 503 });
  const { step } = await ctx.params;
  const origin = resolveOrigin(req);
  const names = cookieNames(origin);
  const cFlags = cookieFlags(origin);
  const client_id = process.env.GOOGLE_CLIENT_ID!;
  const redirect_uri = origin + "/api/auth/callback";

  if (step === "login" || step === "connect") {
    let purpose: "login" | "connect" = "login";
    let service: "workspace" | "gmail" = "workspace";
    let expectedEmail = "";
    let scopes = "openid email";
    let prompt = "select_account";
    let extra: Record<string, string> = {};

    if (step === "connect") {
      const s = await session();
      if (!s) return NextResponse.redirect(origin + "/");
      const reqSvc = req.nextUrl.searchParams.get("service");
      service = reqSvc === "gmail" ? "gmail" : "workspace";
      purpose = "connect";
      expectedEmail = String(s.email);
      const existing = await readTokenState(expectedEmail);
      scopes = service === "gmail" ? GMAIL_SCOPES : WORKSPACE_SCOPES;
      prompt = existing?.refreshToken ? "consent" : "consent";
      extra = {
        access_type: "offline",
        include_granted_scopes: "true",
        login_hint: expectedEmail,
      };
    }

    const state = nonce();
    const verifier = nonce();
    const idNonce = nonce();
    const params = new URLSearchParams({
      client_id,
      redirect_uri,
      response_type: "code",
      scope: scopes,
      state,
      nonce: idNonce,
      prompt,
      code_challenge_method: "S256",
      code_challenge: challenge(verifier),
      ...extra,
    });
    const r = NextResponse.redirect(
      "https://accounts.google.com/o/oauth2/v2/auth?" + params,
    );
    r.cookies.set(
      names.flow,
      await seal(
        { state, verifier, idNonce, purpose, service, expectedEmail },
        "login",
        600,
      ),
      { ...cFlags, maxAge: 600 },
    );
    return r;
  }

  if (step !== "callback") return new Response(null, { status: 404 });

  const fail = NextResponse.redirect(origin + "/?error=signin");
  fail.cookies.set(names.flow, "", { ...cFlags, maxAge: 0 });

  try {
    const data = await unpack(req.cookies.get(names.flow)?.value || "", "login");
    const query = req.nextUrl.searchParams;
    const code = query.get("code");
    if (
      !data ||
      !code ||
      !data.state ||
      data.state !== query.get("state") ||
      typeof data.verifier !== "string"
    ) {
      return fail;
    }

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      cache: "no-store",
      body: new URLSearchParams({
        code,
        client_id,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri,
        grant_type: "authorization_code",
        code_verifier: data.verifier,
      }),
    });
    if (!response.ok) return fail;
    const tok = await response.json();
    const { id_token } = tok;
    const { payload: p } = await jwtVerify(id_token, keys, {
      issuer: ["accounts.google.com", "https://accounts.google.com"],
      audience: client_id,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "sub", "iat", "nonce"],
    });
    if (
      !p.sub ||
      p.nonce !== data.idNonce ||
      !account(p.email, p.email_verified) ||
      (p.azp && p.azp !== client_id)
    ) {
      return fail;
    }

    const email = String(p.email);
    if (data.purpose === "connect") {
      if (
        typeof data.expectedEmail !== "string" ||
        email.toLowerCase() !== data.expectedEmail.toLowerCase()
      ) {
        return NextResponse.redirect(origin + "/?error=account_mismatch");
      }
      const existing = await readTokenState(email);
      const grantedScopes = String(tok.scope || "");
      let tokenState: GoogleTokenState = {
        email,
        accessToken: tok.access_token,
        refreshToken: tok.refresh_token || existing?.refreshToken,
        expiresAt: Date.now() + Number(tok.expires_in || 3600) * 1000,
        scopes: grantedScopes || existing?.scopes || WORKSPACE_SCOPES,
        sheetsOn: true,
        driveOn: true,
        gmailOn:
          data.service === "gmail" ||
          (Boolean(existing?.gmailOn) && hasGmailScope(grantedScopes)),
        rootId: existing?.rootId,
        sheetId: existing?.sheetId,
        labelId: existing?.labelId,
      };
      try {
        const prov = await provisionWorkspace(tokenState);
        tokenState = prov.state;
      } catch {
        // Return cleanly so user can inspect/retry setup from Settings if Drive API failed
      }
      const res = NextResponse.redirect(
        origin + "/?connected=" + encodeURIComponent(String(data.service || "workspace")),
      );
      res.cookies.set(names.flow, "", { ...cFlags, maxAge: 0 });
      res.cookies.set(names.tokens, await sealTokenState(tokenState), {
        ...cFlags,
        maxAge: 60 * 60 * 24 * 30,
      });
      return res;
    }

    const result = NextResponse.redirect(origin + "/");
    result.cookies.set(names.flow, "", { ...cFlags, maxAge: 0 });
    result.cookies.set(
      names.session,
      await seal({ sub: p.sub, email }, "app", 3600 * 4),
      { ...cFlags, maxAge: 3600 * 4 },
    );
    return result;
  } catch {
    return fail;
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  if (!sameOrigin(req)) return new Response(null, { status: 403 });
  const { step } = await ctx.params;
  const origin = resolveOrigin(req);
  const names = cookieNames(origin);
  const cFlags = cookieFlags(origin);

  if (step === "logout") {
    const r = new NextResponse(null, { status: 204 });
    r.cookies.set(names.session, "", { ...cFlags, maxAge: 0 });
    return r;
  }

  if (step === "revoke") {
    const s = await session();
    if (!s) return new Response(null, { status: 401 });
    await disconnectAndRevoke(String(s.email));
    const r = new NextResponse(null, { status: 204 });
    r.cookies.set(names.tokens, "", { ...cFlags, maxAge: 0 });
    return r;
  }

  return new Response(null, { status: 404 });
}

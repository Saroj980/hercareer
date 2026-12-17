import { createHash, createHmac, randomBytes } from "node:crypto";
import { EncryptJWT, jwtDecrypt, type JWTPayload } from "jose";
export function account(email: unknown, verified: unknown) {
  if (typeof email !== "string" || !email || verified !== true) return false;
  const allow = process.env.CANDIDATE_EMAIL?.trim().toLowerCase();
  return allow ? email.toLowerCase() === allow : email.includes("@");
}
export const nonce = () => randomBytes(32).toString("base64url");
export const challenge = (verifier: string) =>
  createHash("sha256").update(verifier).digest("base64url");
function key() {
  const secret = process.env.SESSION_SECRET || "";
  if (secret.length < 32) throw Error("Configuration incomplete");
  return createHash("sha256").update(secret).digest();
}
export async function seal(data: JWTPayload, scope: string, seconds: number) {
  return new EncryptJWT(data)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer("hercareer")
    .setAudience(scope)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + seconds)
    .encrypt(key());
}
export async function unpack(data: string, scope: string) {
  try {
    return (
      await jwtDecrypt(data, key(), {
        issuer: "hercareer",
        audience: scope,
        keyManagementAlgorithms: ["dir"],
        contentEncryptionAlgorithms: ["A256GCM"],
      })
    ).payload;
  } catch {
    return null;
  }
}
export const signature = (packet: string, secret: string) =>
  createHmac("sha256", secret).update(packet).digest("base64");
export function resolveOrigin(request?: Request) {
  const explicit = process.env.APP_ORIGIN?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL)
    return "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.VERCEL_URL) return "https://" + process.env.VERCEL_URL;
  if (request) {
    try {
      return new URL(request.url).origin;
    } catch {
      return "";
    }
  }
  return "";
}
export function sameOrigin(request: Request) {
  const expected = resolveOrigin(request);
  return !!expected && request.headers.get("origin") === expected;
}

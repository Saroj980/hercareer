import Workspace from "../components/workspace";
import { ClipStash } from "../components/clip-stash";
import { session, configured } from "../lib/server";
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (process.env.DEMO_MODE === "true") return <Workspace demo />;
  if (configured() && (await session())) return <Workspace demo={false} />;
  const err = (await searchParams).error;
  return (
    <main className="login">
      <ClipStash />
      <article className="card">
        <div className="banner">
          <h1>HerCareer AI</h1>
          <p>Your private job search</p>
        </div>
        <div className="pad stack">
          {err && (
            <p role="alert" className="notice">
              {err === "account_mismatch"
                ? "Please connect the same Google account that you signed in with."
                : "Sign-in could not be verified. Select your authorized Google account and try again."}
            </p>
          )}
          {configured() ? (
            <>
              <p>
                Sign in with your Google account. Once inside, you can set up
                your own Google Drive folders, Google Sheets tracker, Docs
                templates, and Gmail alerts in one click from Settings.
              </p>
              <a className="primary" href="/api/auth/login">
                Continue with Google
              </a>
            </>
          ) : (
            <p>
              Google sign-in is not configured on this server yet. Add{" "}
              <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>,
              and <code>SESSION_SECRET</code> in your deployment environment (or
              set <code>DEMO_MODE=true</code> for practice).
            </p>
          )}
        </div>
      </article>
    </main>
  );
}

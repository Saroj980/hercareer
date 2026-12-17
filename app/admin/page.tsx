import { notFound } from "next/navigation";
import {
  session,
  diagnostics,
  scriptConfigured,
  readWorkspaceForUser,
} from "../../lib/server";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const s = await session();
  if (!s || !process.env.ADMIN_EMAIL || process.env.ADMIN_EMAIL !== s.email)
    notFound();

  let info: unknown = null;
  if (scriptConfigured()) {
    info = await diagnostics().catch(() => null);
  }
  if (!info) {
    const ws = await readWorkspaceForUser(String(s.email)).catch(() => null);
    if (ws) {
      info = {
        mode: ws.data.setupMode || "oauth",
        connections: ws.data.connections,
        lastSync: ws.data.last,
        mailReady: ws.data.mailReady,
        aiReady: ws.data.aiReady,
        telegramReady: ws.data.telegramReady,
        counts: {
          jobs: ws.data.jobs.length,
          tasks: ws.data.tasks.length,
          files: ws.data.files.length,
          profileVerified: ws.data.profile.verified,
        },
        lastRuns: ws.data.logs || [],
      };
    }
  }

  return (
    <main className="main">
      <h1>Private diagnostics</h1>
      <pre className="card pad">
        {JSON.stringify(info || { connection: "unavailable" }, null, 2)}
      </pre>
    </main>
  );
}

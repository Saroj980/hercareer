import { z } from "zod";
import {
  empty,
  profileSchema,
  jobSchema,
  taskSchema,
  type Data,
  type Job,
  newJob,
} from "./model";
export function prepareDraft(json: string) {
  return { ...profileSchema.parse(JSON.parse(json)), verified: false };
}
export function starter(): Data {
  const leads: Job[] = [
    {
      ...newJob(),
      id: "kumarijob-78410",
      company: "Sagar International Computech Pvt. Ltd",
      title: "Customer Support (Call Support)",
      location: "Ravibhawan, Kathmandu",
      salary: "Negotiable",
      source: "Kumari Job",
      url: "https://www.kumarijob.com/sagar-international-computech-pvt-ltd/78410-customer-support-call-support",
      description:
        "A day-shift support role handling customer calls and inquiries, resolving complaints and following up. Maintain interaction records and coordinate with other departments. English, call handling and MS Office are relevant. The overview mentions 1+ year. Confirm the actual threshold and salary with the employer. Summary only. Recheck the original.",
      closes: "2026-12-24",
      collected: "2026-12-16",
    },
    {
      ...newJob(),
      id: "kumarijob-78405",
      company: "Mobility Freight",
      title: "Frontdesk & Documentation Assistant",
      location: "Sinamangal, Kathmandu",
      source: "Kumari Job",
      url: "https://www.kumarijob.com/mobility-freight/78405-frontdesk-documentation-assistant",
      salary: "NPR 20,000–25,000 a month",
      description:
        "A licence and a two-wheeler are required. Bachelor’s degree, 1+ year of experience. Work covers client inquiries, shipment documentation, records, reporting, office coordination and administrative support. MS Office is listed. Check vehicle eligibility before applying. Summary only. Recheck the original.",
      closes: "2026-12-25",
      collected: "2026-12-16",
    },
  ];
  return { ...empty, jobs: leads };
}
const backupSchema = z.object({
  format: z.literal("hercareer-v1"),
  profile: profileSchema,
  jobs: z.array(jobSchema).max(1000),
  tasks: z.array(taskSchema).max(1000),
});
export function backup(d: Data) {
  return JSON.stringify(
    {
      format: "hercareer-v1",
      profile: d.profile,
      jobs: d.jobs,
      tasks: d.tasks,
    },
    null,
    2,
  );
}
export function restore(json: string) {
  const item = backupSchema.parse(JSON.parse(json));
  const ids = item.jobs.map((j) => j.id);
  if (
    new Set(ids).size !== ids.length ||
    new Set(item.tasks.map((t) => t.id)).size !== item.tasks.length
  )
    throw Error("Duplicate ID");
  return {
    ...empty,
    jobs: item.jobs,
    profile: { ...item.profile, verified: false },
    tasks: item.tasks,
  };
}

export const CLIP_MAX_HASH_LEN = 16000;

export function decodeClipPayload(
  hashOrRaw: string,
): { url: string; text: string } | null {
  if (!hashOrRaw || typeof hashOrRaw !== "string") return null;
  if (hashOrRaw.length > CLIP_MAX_HASH_LEN) return null;
  const raw = hashOrRaw.startsWith("#clip=")
    ? hashOrRaw.slice("#clip=".length)
    : hashOrRaw;
  if (!raw || raw.length > CLIP_MAX_HASH_LEN) return null;
  try {
    const norm = raw.replace(/-/g, "+").replace(/_/g, "/");
    if (norm.length % 4 === 1) return null;
    const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const obj = JSON.parse(json) as { url?: unknown; text?: unknown };
    if (!obj || typeof obj.url !== "string") return null;
    const parsed = new URL(obj.url.trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password)
      return null;
    return {
      url: parsed.toString(),
      text: typeof obj.text === "string" ? obj.text.slice(0, 10000) : "",
    };
  } catch {
    return null;
  }
}

export function buildBookmarkletHref(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  // Encode '#' as %23 so browsers do not truncate the javascript: URL as a fragment.
  const targetPrefix = `${cleanOrigin}/%23clip=`;
  const code = `(()=>{try{const t=(window.getSelection()?.toString()||document.body?.innerText||"").trim().slice(0,6000);const d=JSON.stringify({url:location.href,text:t});const b=new TextEncoder().encode(d);let s="";for(let i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);const e=btoa(s).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");window.open(${JSON.stringify(targetPrefix)}+e,"_blank","noopener");}catch{}})();`;
  return `javascript:${code}`;
}

export function attachBookmarkletHref(
  el: { setAttribute(name: string, value: string): void } | null,
  origin: string,
): void {
  if (!el) return;
  el.setAttribute("href", buildBookmarkletHref(origin));
}

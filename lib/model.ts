import { z } from "zod";
export const states = [
  "New",
  "Saved",
  "Preparing",
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
] as const;
export const modes = ["On-site", "Hybrid", "Remote", "Unspecified"] as const;
const short = z.string().trim().max(180),
  date = z.union([z.literal(""), z.iso.date()]),
  id = z.string().regex(/^[\w-]{1,100}$/);
export const link = z
  .string()
  .max(1600)
  .refine((value) => {
    try {
      const u = new URL(value);
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        u.hostname.includes(".") &&
        !/\s/.test(value)
      );
    } catch {
      return false;
    }
  }, "Use an HTTPS link without spaces or credentials.");
const work = z.object({
  employer: short,
  title: short,
  place: short,
  dates: short,
  facts: z.string().max(3500),
});
export const profileSchema = z.object({
  name: short,
  city: short,
  email: short,
  phone: short,
  education: short,
  school: short,
  years: short,
  training: short,
  languages: short,
  skills: z.string().max(1300),
  learningSkills: z.string().max(1300).default(""),
  history: z.array(work).max(12),
  places: short,
  modes: short,
  salary: short,
  verified: z.boolean(),
  goal: z.number().int().min(1).max(35),
});
export type Profile = z.infer<typeof profileSchema>;
export const blank: Profile = {
  name: "",
  city: "",
  email: "",
  phone: "",
  education: "",
  school: "",
  years: "",
  training: "",
  languages: "",
  skills: "",
  learningSkills: "",
  history: [],
  places: "Kathmandu, Nepal",
  modes: "On-site, Remote",
  salary: "",
  verified: false,
  goal: 5,
};
export const jobSchema = z.object({
  id,
  title: short.min(1),
  company: short.min(1),
  location: short,
  mode: z.enum(modes),
  salary: short,
  source: short,
  url: link,
  posted: date,
  closes: date,
  collected: z.iso.date(),
  description: z.string().trim().min(1).max(10000),
  checked: z.boolean(),
  stage: z.enum(states),
  applied: date,
  follow: date,
  channel: short,
  contact: short,
  notes: z.string().max(2400),
  interview: date,
  time: short,
  format: short,
  practice: z.string().max(4500),
  outcome: short,
  emailId: short,
});
export type Job = z.infer<typeof jobSchema>;
export const taskSchema = z.object({
  id,
  name: short.min(1),
  why: short,
  resource: z.union([z.literal(""), link]),
  due: date,
  progress: z.enum(["To do", "Learning", "Complete"]),
  evidence: z.string().max(500),
});
export type Task = z.infer<typeof taskSchema>;
export type FileRef = {
  id: string;
  jobId: string;
  kind: string;
  date: string;
  doc: string;
  pdf: string;
};
export type Connection = "Drive" | "Sheets" | "Gmail";
export type LogEntry = {
  id: string;
  task: string;
  at: string;
  status: string;
  count: string;
  error: string;
};
export type Data = {
  profile: Profile;
  jobs: Job[];
  tasks: Task[];
  files: FileRef[];
  revision: string;
  connections: Record<Connection, boolean>;
  last: Record<Connection, string>;
  mailReady: boolean;
  driveLinks?: { root?: string; sheet?: string };
  setupMode?: "oauth" | "script" | "demo" | "local";
  aiReady?: boolean;
  telegramReady?: boolean;
  logs?: LogEntry[];
};
export const empty: Data = {
  profile: blank,
  jobs: [],
  tasks: [],
  files: [],
  revision: "0",
  connections: { Drive: false, Sheets: false, Gmail: false },
  last: { Drive: "", Sheets: "", Gmail: "" },
  mailReady: false,
};
export const tracks = [
  "auto",
  "customer_success",
  "operations_admin",
  "junior_it",
] as const;
export type CVTrack = (typeof tracks)[number];
export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("profile"), value: profileSchema }),
  z.object({ type: z.literal("job"), value: jobSchema }),
  z.object({ type: z.literal("task"), value: taskSchema }),
  z.object({
    type: z.literal("connect"),
    service: z.enum(["Sheets", "Drive", "Gmail"]),
    on: z.boolean(),
  }),
  z.object({
    type: z.literal("upload"),
    bytes: z.string().min(16).max(3500000),
    kind: z.enum(["Original", "Certificate"]).default("Original"),
    filename: z.string().max(140).optional(),
  }),
  z.object({
    type: z.literal("document"),
    kind: z.enum(["CV", "Letter", "Master", "Interview"]),
    jobId: id,
    track: z.enum(tracks).optional(),
    approved: z.literal(true),
    fingerprint: z.string().max(100),
    customContent: z.string().trim().min(40).max(25000).optional(),
  }),
  z.object({ type: z.literal("setup_workspace") }),
  z.object({ type: z.literal("sync_gmail") }),
  z.object({ type: z.literal("backup_drive") }),
  z.object({
    type: z.literal("send_reminder"),
    kind: z.enum(["daily", "weekly"]),
  }),
]);
export type Action = z.infer<typeof actionSchema>;
export const day = (offset = 0, now = new Date()) =>
  new Date(now.valueOf() + 20700000 + 86400000 * offset)
    .toISOString()
    .slice(0, 10);
export function dateLabel(d: string, long = false) {
  return d
    ? new Date(d + "T12:00Z").toLocaleDateString("en-US", {
        timeZone: "Asia/Kathmandu",
        month: long ? "long" : "short",
        day: "numeric",
        ...(long ? { weekday: "long", year: "numeric" } : {}),
      })
    : "No date";
}
export const submitted = (j: Job) => states.indexOf(j.stage) >= 3;
export function newJob(): Job {
  return {
    id: crypto.randomUUID(),
    title: "",
    company: "",
    location: "Kathmandu",
    mode: "Unspecified",
    salary: "",
    source: "",
    url: "",
    posted: "",
    closes: "",
    collected: day(),
    description: "",
    checked: false,
    stage: "New",
    applied: "",
    follow: "",
    channel: "",
    contact: "",
    notes: "",
    interview: "",
    time: "",
    format: "Video",
    practice: "",
    outcome: "",
    emailId: "",
  };
}
export function canonical(s: string) {
  const u = new URL(s);
  u.hash = "";
  for (const k of [...u.searchParams.keys()])
    if (/^(utm_|fbclid$|gclid$|trk$|ref$)/i.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  return (
    u.hostname.toLowerCase().replace(/^www\./, "") +
    u.pathname.replace(/\/+$/, "") +
    u.search
  );
}
export const norm = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
export const duplicate = (a: Job, b: Job) =>
  a.id !== b.id &&
  (canonical(a.url) === canonical(b.url) ||
    (norm(a.company) === norm(b.company) && norm(a.title) === norm(b.title)));
export function caution(j: Job) {
  if (
    /(?:registration|processing|application|interview|recruitment|training)\s+fee|pay\s+(?:us|a\s+deposit|in advance)|send\s+(?:an?\s+)?otp|wire money|security deposit/i.test(
      j.description,
    ) ||
    /^(?:bit\.ly|tinyurl\.com|t\.co)$/i.test(new URL(j.url).hostname)
  )
    return "Suspicious";
  if (j.closes && j.closes < day()) return "Expired";
  if (j.posted > day() || (j.posted && j.closes && j.posted > j.closes))
    return "Check dates";
  if (!j.closes && (j.posted || j.collected) < day(-30)) return "Recheck date";
  return j.checked ? "Reviewed" : "Unverified";
}
export function profileIssue(p: Profile): string {
  const missing: string[] = [];
  if (!p.name.trim()) missing.push("Full name");
  if (!p.city.trim()) missing.push("City and country");
  if (!z.email().safeParse(p.email).success) missing.push("valid Email");
  if (!p.phone.trim()) missing.push("Phone");
  if (!p.education.trim()) missing.push("Exact degree");
  if (!p.school.trim()) missing.push("Institution");
  if (!p.years.trim()) missing.push("Years attended");
  if (!p.skills.trim()) missing.push("Verified skills");
  if (missing.length) {
    return "Missing or invalid: " + missing.join(", ") + ".";
  }
  if (
    /(?:bim\s*[\/?]\s*bca|bca\s*[\/?]\s*bim|unconfirmed|verify|\?)/i.test(
      p.education,
    )
  ) {
    return "Confirm your exact degree name without 'BIM/BCA' or '?'.";
  }
  if (!p.history.length) {
    return "Add at least one Work experience role.";
  }
  for (let i = 0; i < p.history.length; i++) {
    const e = p.history[i];
    const partsMissing: string[] = [];
    if (!e.employer.trim()) partsMissing.push("Employer");
    if (!e.title.trim()) partsMissing.push("Title");
    if (!e.dates.trim()) partsMissing.push("Dates");
    if (!e.facts.trim()) partsMissing.push("Responsibilities");
    if (partsMissing.length) {
      return `Work experience #${i + 1}${e.employer ? " (" + e.employer + ")" : ""} is missing: ${partsMissing.join(", ")}.`;
    }
  }
  if (
    /\b(?:learning|unverified|not yet|beginning to learn)\b/i.test(
      [p.skills, ...p.history.map((h) => h.facts)].join(" "),
    )
  ) {
    return "Move 'learning' or 'unverified' words out of Verified skills/Responsibilities into Skills currently learning.";
  }
  return "";
}
export function validProfile(p: Profile) {
  return !profileIssue(p);
}
export function claimsLearningSkill(
  content: string,
  learningSkills: string,
  ignoreLearningSection = false,
): string | null {
  if (!learningSkills.trim() || !content.trim()) return null;
  const body = ignoreLearningSection
    ? content.replace(/^SKILLS IN PROGRESS\b[\s\S]*?(?=\n[A-Z]{3,}\b|$)/gm, "")
    : content;
  const items = learningSkills
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  for (const item of items) {
    const escaped = item.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, "iu");
    if (re.test(body)) return item;
  }
  return null;
}
export function validate(a: Action, d: Data) {
  if (a.type === "profile" && a.value.verified) {
    const issue = profileIssue(a.value);
    if (issue) throw Error(issue);
  }
  if (
    a.type === "document" &&
    a.customContent &&
    (a.kind === "CV" || a.kind === "Letter")
  ) {
    const job = d.jobs.find((x) => x.id === a.jobId);
    let checkedContent = a.customContent;
    if (job) {
      const targetHeader = `Target role • ${job.title} at ${job.company}`;
      checkedContent = checkedContent.split(targetHeader).join(" ");
      if (job.title.trim().split(/\s+/).length >= 2) {
        const escapedTitle = job.title
          .trim()
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        checkedContent = checkedContent.replace(
          new RegExp(
            `(?:^|[^\\p{L}\\p{N}])${escapedTitle}(?:$|[^\\p{L}\\p{N}])`,
            "giu",
          ),
          " ",
        );
      }
    }
    const hit = claimsLearningSkill(
      checkedContent,
      d.profile.learningSkills || "",
    );
    if (hit) {
      throw Error(`Remove learning skill "${hit}" before exporting.`);
    }
  }
  if (a.type === "job") {
    const j = a.value;
    if (d.jobs.some((x) => duplicate(x, j)))
      throw Error(
        "This link or company and job title already exists. Update the existing job.",
      );
    if (j.closes && j.posted > j.closes)
      throw Error("Closing date comes before the posting date.");
    if (submitted(j) && (!j.applied || j.applied > day()))
      throw Error("Enter the date you applied, up to today.");
    if (j.stage === "Interview" && !j.interview)
      throw Error("Choose an interview date.");
  }
}
export function kathmanduWeek() {
  return day(-((new Date(day()).getUTCDay() + 6) % 7));
}
export const sources: readonly [
  string,
  string,
  "portal" | "employer" | "government",
][] = [
  ["Merojob", "https://merojob.com/", "portal"],
  ["Kumari Job", "https://www.kumarijob.com/", "portal"],
  ["JobsNepal", "https://www.jobsnepal.com/", "portal"],
  ["JobAxle", "https://jobaxle.com/", "portal"],
  ["Rolling Nexus", "https://rollingnexus.com/", "portal"],
  [
    "LinkedIn Jobs",
    "https://www.linkedin.com/jobs/search/?keywords=Customer%20Support&location=Kathmandu%2C%20Nepal",
    "portal",
  ],
  ["WorldLink", "https://worldlink.com.np/career/", "employer"],
  ["Vianet", "https://www.vianet.com.np/vacancy/", "employer"],
  ["DishHome", "https://dishhome.com.np/career", "employer"],
  ["Subisu", "https://subisu.net.np/career/", "employer"],
  ["Leapfrog", "https://www.lftechnology.com/careers", "employer"],
  ["F1Soft Group", "https://career.f1soft.com/", "employer"],
  ["Deerwalk", "https://deerwalk.com/careers", "employer"],
  ["Cotiviti", "https://www.cotiviti.com/careers", "employer"],
  ["CloudFactory", "https://www.cloudfactory.com/careers", "employer"],
  ["Verisk", "https://www.verisk.com/careers/", "employer"],
  ["LogPoint", "https://www.logpoint.com/en/company/careers/", "employer"],
  ["Daraz", "https://careers.daraz.com/", "employer"],
  ["eSewa", "https://esewa.com.np/#/career", "employer"],
  ["Khalti", "https://khalti.com/career/", "employer"],
  ["Public Service Commission", "https://psc.gov.np/", "government"],
];
// Public redirects go only to known landing pages. No job site is fetched by this application.
export const adapters = sources.map(([name, url, category]) => ({
  name,
  url,
  category,
  host: new URL(url).hostname.replace(/^www\./, ""),
  method: "manual" as const,
}));
export function sourceFor(raw: string) {
  try {
    const host = new URL(raw).hostname;
    return (
      adapters.find((a) => host === a.host || host.endsWith("." + a.host))
        ?.name || host
    );
  } catch {
    return "";
  }
}
export const roleSearches = [
  "Customer Support Executive",
  "Customer Service Representative",
  "Customer Success Associate",
  "CRM Executive",
  "CRM Coordinator",
  "Customer Operations Associate",
  "Operations Assistant",
  "Operations Coordinator",
  "Back Office Executive",
  "Administrative Assistant",
  "Office Assistant",
  "HR/Admin Assistant",
  "E-commerce Operations Executive",
  "Order Management Executive",
  "Junior IT Support",
  "Helpdesk Support",
  "Application Support Associate",
  "Service Desk Associate",
];
export function parseQuickJobImport(raw: string): Partial<Job> {
  const lines = raw.trim().split(/\r?\n/);
  const out: Partial<Job> = {};
  const body: string[] = [];
  for (const line of lines) {
    const m = /^(Title|Company|Location|URL|Salary|Work mode|Mode):\s*(.+)$/i.exec(
      line.trim(),
    );
    if (m) {
      const k = m[1].toLowerCase();
      const v = m[2].trim();
      if (k === "title" && !out.title) out.title = v.slice(0, 180);
      else if (k === "company" && !out.company) out.company = v.slice(0, 180);
      else if (k === "location" && !out.location) out.location = v.slice(0, 180);
      else if (k === "url" && !out.url && /^https:\/\//i.test(v)) {
        out.url = v.slice(0, 1600);
        out.source = sourceFor(v);
      } else if (k === "salary" && !out.salary) out.salary = v.slice(0, 180);
      else if ((k === "mode" || k === "work mode") && !out.mode) {
        const matched = modes.find((x) => x.toLowerCase() === v.toLowerCase());
        if (matched) out.mode = matched;
      }
    } else {
      body.push(line);
    }
  }
  if (!out.url) {
    const u = /https:\/\/[^\s<>")]+/i.exec(raw);
    if (u) {
      out.url = u[0].slice(0, 1600);
      out.source = sourceFor(out.url);
    }
  }
  const rest = body.join("\n").trim();
  if (rest) out.description = rest.slice(0, 10000);
  return out;
}
export const freeLearningResources = [
  {
    name: "CRM Fundamentals (Salesforce Trailhead)",
    why: "Customer service and CRM roles",
    url: "https://trailhead.salesforce.com/c/crm_basics",
  },
  {
    name: "Microsoft Learn (Excel & Office Productivity)",
    why: "Administration, reporting, operations and customer records",
    url: "https://learn.microsoft.com/",
  },
  {
    name: "IBM SkillsBuild (Customer Service & IT Support)",
    why: "Customer support, professional communication and troubleshooting",
    url: "https://skillsbuild.org/",
  },
  {
    name: "Atlassian University (Jira Service Management)",
    why: "Ticketing systems and service desk workflows",
    url: "https://www.atlassian.com/university",
  },
] as const;
export const prioritySkillsGuide = [
  {
    skill: "Excel / Google Sheets",
    priority: "Very high",
    why: "Administration, reporting, operations and customer records.",
    url: "https://learn.microsoft.com/",
  },
  {
    skill: "CRM fundamentals",
    priority: "Very high",
    why: "Customer service and CRM roles.",
    url: "https://trailhead.salesforce.com/c/crm_basics",
  },
  {
    skill: "Professional email writing",
    priority: "High",
    why: "Customer and internal communication.",
    url: "https://skillsbuild.org/",
  },
  {
    skill: "Ticketing systems (Jira Service Management / Freshdesk / Zendesk)",
    priority: "High",
    why: "Customer support, service desk and application support.",
    url: "https://www.atlassian.com/university",
  },
  {
    skill: "Basic networking (IP, DNS, DHCP, Wi-Fi)",
    priority: "Medium",
    why: "Junior technical support path.",
    url: "https://skillsbuild.org/",
  },
  {
    skill: "Power BI basics",
    priority: "Medium",
    why: "Reporting and operations development.",
    url: "https://learn.microsoft.com/",
  },
] as const;

export function trendingSearchLinks(): readonly {
  label: string;
  url: string;
  group: "portal" | "facebook";
}[] {
  return [
    {
      label: "Merojob · Customer Support / CRM",
      url: "https://merojob.com/search/?q=customer+support",
      group: "portal",
    },
    {
      label: "Merojob · Admin / Office Operations",
      url: "https://merojob.com/search/?q=admin+assistant",
      group: "portal",
    },
    {
      label: "Kumari Job · Customer Service",
      url: "https://www.kumarijob.com/search?q=customer+support",
      group: "portal",
    },
    {
      label: "JobsNepal · Support & Admin",
      url: "https://www.jobsnepal.com/search?q=customer+support",
      group: "portal",
    },
    {
      label: "JobAxle · IT / Support",
      url: "https://jobaxle.com/jobs?q=support",
      group: "portal",
    },
    {
      label: "LinkedIn · Kathmandu Customer & Ops",
      url: "https://www.linkedin.com/jobs/search/?keywords=Customer%20Support%20OR%20CRM%20OR%20Operations&location=Kathmandu%2C%20Nepal",
      group: "portal",
    },
    {
      label: "Google · Past 7 Days Nepal Portals",
      url:
        "https://www.google.com/search?q=" +
        encodeURIComponent(
          '(site:merojob.com OR site:kumarijob.com OR site:jobsnepal.com OR site:jobaxle.com) "Kathmandu" ("Customer Support" OR "CRM" OR "Admin" OR "Operations")',
        ) +
        "&tbs=qdr:w",
      group: "portal",
    },
    {
      label: "Facebook Posts · Kathmandu Customer Support / CRM",
      url:
        "https://www.google.com/search?q=" +
        encodeURIComponent(
          'site:facebook.com "Kathmandu" ("hiring" OR "vacancy") ("customer support" OR "customer service" OR "CRM" OR "operations")',
        ) +
        "&tbs=qdr:m",
      group: "facebook",
    },
    {
      label: "Facebook Posts · Kathmandu Admin / IT Support",
      url:
        "https://www.google.com/search?q=" +
        encodeURIComponent(
          'site:facebook.com "Kathmandu" ("hiring" OR "vacancy") ("admin" OR "office assistant" OR "IT support" OR "receptionist")',
        ) +
        "&tbs=qdr:m",
      group: "facebook",
    },
  ];
}

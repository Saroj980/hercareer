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

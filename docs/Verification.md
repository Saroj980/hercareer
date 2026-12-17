# Test and phase report

Prepared 16 December 2026. The starting directory had the handoff and no application repository. The original two-page CV arrived later and was inspected separately. No real candidate data is included in this developer package.

## Work by phase

| Phase | Files and behavior | Checks, limitations and remaining setup |
| --- | --- | --- |
| 1. Practice UI | components, app/globals.css, public, lib/sample.ts, preview.mjs | Browser review of desktop and 390/320 px frames, job details, duplicate handling, application save, approval reset and reset to sample data. Fixed cramped small-screen labels. A private sample build was deployed separately. Only fictional content belongs there. |
| 2. Google access | app/api, app/admin, lib/security.ts, lib/server.ts, google/Code.gs | Identity, cookie, signature and in-memory Sheet checks pass. Provision with Setup.md. Live OAuth, revocation and actual account isolation remain untested. |
| 3. Discovery | lib/model.ts, lib/local.ts, google/Automation.gs | Link handling, dates, warning heuristics, duplicates and strict self-forward parser tested. Source links reviewed. Owner must enable mail, set the filter and confirm actual Gmail formatting and trigger delivery. |
| 4. Matching | lib/match.ts | Tests cover unverified evidence, a required gap, learning status, soft salary preference and redaction. Ranking uses conservative phrase rules, not a statistical prediction. Check context and synonyms by hand. No paid model or API key needed. |
| 5. Documents | components/panels.tsx, lib/match.ts, google/Code.gs | Sample CV and letter gates checked. Separate Word drafts rendered to one page each and reviewed. Editable Docs and PDF export need the owner deployment and live file-permission test. Verify final printed page breaks on the candidate's device. |
| 6. Tracking and support | components/workspace.tsx and panels.tsx, google/Automation.gs | Practice application was added and status recorded. Mock data round trip covered an interview and a learning task. Schedules, reminders, weekly reports and Drive snapshots still need live testing. |
| 7. Handover | offline.tsx, offline.mjs, tests, docs and manifests | Final TypeScript check, 21 automated tests and optimized Next.js build succeeded. Browser-checked local form and starter leads. Local backup round trip tested in code. Google services and Vercel were not connected. |

## Reproduce

Use Node 24.24.0 and npm 11.21.3 or a compatible Node 24 toolchain. Run the commands from the README. See Test-output.txt for the captured assertions. The Apps Script tests run the actual .gs source inside a Node VM with a small in-memory imitation of sheet ranges and properties. They do not contact Google.

During development the first type check caught a symbol-to-string error in the validation message. Explicit conversion fixed it. The initial test runner needed an IPC pipe that was unavailable here. The package now invokes Node's test runner with the tsx import. The final build and full suite were rerun.

## Required live acceptance checks

Run in an isolated owner-controlled test workspace using fictional records.

- [ ] Run setup twice. Confirm a single workbook and root, 14 tabs, seven folders, four template IDs, one header row and restricted sharing. Inspect the requested scopes before approving.
- [ ] Deny access from another account, unsigned requests, malicious origins, expired sessions and altered signed packets. Check that no candidate rows are visible when Sheets is disconnected.
- [ ] Save a fictional profile. Reopen and confirm the email, international phone prefix, dates and leading zeros. Type a harmless text value beginning with an equals sign and confirm that it remains plain text.
- [ ] Load two tabs. Save from tab A then save an older edit in B. Check for conflict, refresh and reapply the change. Turn off the connection mid-save. Refresh before retrying and ensure a single record remains.
- [ ] Upload a valid small PDF. Confirm that a renamed text file, oversize file and disconnected Drive write fail. Open the stored file as owner and confirm a second account cannot access it.
- [ ] Try a tracking URL variant and a different URL with the same normalized title and company. Review expired, stale and fee-request examples. Verify that every imported vacancy starts unverified.
- [ ] Verify the qualification, titles, roles, dates, evidence, spelling, skill ordering and one-column PDF text. Switch vacancies and confirm previous approval is cleared. Test Doc and PDF links and Drive permission revocation.
- [ ] With the owner's permission, test one self-forward and one unsupported message. Confirm no duplicate after a rerun. Test missed imports, the weekly snapshot, reminder recipients, log redaction and a restoration on a separate copy.
- [ ] Verify mobile keyboard, focus order, closing dialogs, screen zoom, file selection, backup downloads, switching between CV and letter and printing on the candidate's actual devices.
- [ ] Disconnect and revoke Google permissions. Confirm operations fail safely. Test reconnection and sign out. Do not enable real data until access checks pass.

## Known boundaries

Profile verification and vacancy authenticity require human review. Job-source feeds and native portal-specific email parsing are not enabled. Application status is manually recorded. No automatic submission, recruiter mail or guarantee of employment is provided. The script is intended for a single owner with modest data volumes. It reads full ranges and is not suitable for a multi-tenant workload. A newly generated document's Drive ID may be recorded as a suggestion for a job. Keep the exact submitted version in application notes. Only owner-approved personal reminders use the email sender.

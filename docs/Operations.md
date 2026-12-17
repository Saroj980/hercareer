# Operations and maintenance

## Storage and identity

Keep a single workspace per candidate. The web app reads a verified Google identity, checks CANDIDATE_EMAIL and makes authorized requests to the owner script. No exchange token is retained. The transport carries a signed JSON packet with an owner, timestamp and random nonce. The script rejects signatures that do not match and packets outside 90 seconds. CacheService retains recent nonces for 200 seconds, subject to cache eviction. Cache storage is not a permanent replay ledger. Use HTTPS, rotate secrets after any exposure and limit administrator access. Never record request bodies, callback codes, secrets, CV contents or addresses in logs.

The bridge requires an internet-reachable deployment and broad owner permissions. Review those risks before choosing a live setup. Do not use a public or shared account. Do not expose script project editing to anyone who should not be able to access the owner's data. For stronger separation, replace the StorageAdapter with a resource-scoped service after reviewing permissions. The local version requires no Google access.

Read jobs, applications and interviews by stable ID. Writes acquire a script lock, check the revision and suppress a repeat of the most recently completed request. Vercel retries a failed bridge request once with a new nonce and the original operation ID. A revision conflict returns HTTP 409. Multiple Sheets writes are not transactional. The script marks the profile unverified before editing related records and writes the verified flag last. An interrupted write may leave partial data. Inspect the record and retry after a refresh. Do not edit live sheet cells while using the website.

## Daily and weekly care

- Check Apps Script Executions and Automation_Logs. If enabled for the same authorized owner, /admin shows recent task summaries, trigger names and table count. It never displays credentials or message text. ADMIN_EMAIL is disabled by default. This is not a second administrative account.
- Review unrecognized mail manually. Check the JOB_ALERTS label, exact subject, sender, plain-text format, quota and consent if a job does not appear. A repeat is ignored by message ID, URL or normalized title and company. A legitimate repost can require an update to the existing job.
- Last successful sync appears in Settings. The candidate can pause integrations. To remove Google privileges, revoke the script grant and disable its deployment. Disconnecting does not delete files, revoke the web session or delete local backups.
- Weekly review counts use Kathmandu dates. The web screen uses the current Monday-based week. The Sunday report covers the preceding seven calendar days including Sunday. Counts reflect current stages. They are not historical conversion events.
- Inspect backup growth and the owner's Drive space. Archive old reports only with the owner's agreement. Do not automatically purge candidate records.
- To upgrade, back up first, run npm ci, npm run check, npm test and npm run build on a clean checkout, review both Google manifests, deploy the script version, then publish Vercel. Restore the previous versions together if the schema changes.

## Recovery

1. Local mode uses unencrypted JSON backups. Select Save backup and check that a non-empty file was downloaded. Keep a private copy under device access controls. Select Open backup in a fresh page, verify the most recent job and review the profile before confirming. The profile import file alone does not restore job records.
2. Hosted weekly backups copy the database into Reports only when Sheets and Drive are both enabled. For an immediate snapshot run backup from the authorized script. It keeps one copy per day. Use a separate dated manual copy if a second point-in-time snapshot is needed.
3. A database copy contains file IDs. It does not include the document binaries, script properties or credentials. Separately copy the Drive folders to private storage and record the old and new IDs. Keep the setup parameters in an approved password manager. Retain version history for original PDFs and templates.
4. Before restoring, stopSchedules, pause the web deployment and preserve a fresh copy of the current sheet. Verify the backup's 14 headers and representative records. Make a working copy in the private root. Set the script's DB property to that copy's spreadsheet ID. Change REV to a new random value and remove DONE. Keep the previous working ID for rollback.
5. If restoring folders or files, update DIR_ and TPL_ properties and remap affected Drive IDs in the document, profile, application and interview tables. Check ownership and restricted sharing. Restore files from Drive trash or versions first when possible to keep IDs.
6. Run setup on the recovered copy, open the site as the authorized owner, verify representative dates, documents, job counts and task status, and test a disposable edit. Resume only the previously enabled schedules and application access. Rotate rather than restore secrets if compromise is suspected.

## Cost and quotas

The local version and practice workflow need no paid AI API. The optional chat prompt must be copied manually. A free web-chat account does not grant paid API usage. Google account limits and available Drive storage still apply. As checked on 16 December 2026, [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas) list these consumer-account limits.

| Resource | Published limit |
| --- | --- |
| Script execution | 6 minutes per execution |
| Total trigger runtime | 90 minutes per day |
| Email recipients | 100 per day, subject to restrictions |
| Documents created | 250 per day |
| File conversions | 2,000 per day |
| Triggers | 20 per user per script |

These limits can change and are shared with other scripts on the account. The app caps an original CV at 2.5 MB. The daily collector has a small processing window. Missed deadlines, quota exhaustion, unsupported mail formats or trigger failures can delay imports. The reminder reserves the daily send before MailApp to avoid duplicates. If a send fails, check manually. There is no automatic retry promise.

[Vercel Hobby terms](https://vercel.com/legal/terms) limit use to personal or non-commercial use. Review [plan eligibility and current limits](https://vercel.com/docs/plans/hobby) before using it for client work or a business. Hosting does not schedule the jobs. Owner-installed Apps Script triggers do. Telegram and paid model APIs are disabled. There is no guaranteed zero cost or continuous uptime.

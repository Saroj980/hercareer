# Owner setup for Google and Vercel

HerCareer AI supports **two live Google integration paths** (no Supabase or paid database in either path):

1. **Recommended Self-Service OAuth Mode (Zero Apps Script required)**:
   The candidate signs in with Google and clicks **Connect & Auto-Setup Drive & Sheets** right inside the web app. Using the least-privilege `drive.file` scope, the Next.js server automatically provisions `HerCareer_AI/` (7 subfolders), `HerCareer_AI_Database` (14 tabs), 4 Google Docs templates, and (optionally) the Gmail `JOB_ALERTS` label directly in the user's own Google account.
2. **Optional Apps Script Mode (For unattended daily 08:00 / weekly Sunday 17:00 triggers)**:
   If you want background schedules running inside Google Cloud while the browser is closed, you can also deploy `google/Code.gs` and `google/Automation.gs` and set `SCRIPT_URL` + `SCRIPT_SECRET`.

---

## 1. Configure Google Cloud OAuth (One time per deployment)

1. In the [Google Cloud console](https://console.cloud.google.com/), create or select a project.
2. Enable these APIs in **APIs & Services → Library**:
   - **Google Drive API**
   - **Google Sheets API**
   - **Google Docs API**
   - **Gmail API** (only needed if using Gmail `JOB_ALERTS` sync/reminders)
3. Configure **Google Auth Platform → Branding & Audience**:
   - If set to **External (Testing)**, add the candidate's Google email under **Test users**.
4. Create a **Web application** OAuth Client ID and add the Authorized redirect URI:
   - Production: `https://YOUR-HOST.vercel.app/api/auth/callback`
   - Local testing (optional): `http://localhost:3000/api/auth/callback`

## 2. Generate a Session Secret

Run on a trusted device and save in Vercel environment variables:

```sh
node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('base64url'))"
```

## 3. Deploy to Vercel

1. Import this repository into Vercel, select Next.js, Node 24, `npm ci`, and `npm run build`.
2. Add environment variables in Vercel:

| Variable | Required | Value |
| --- | --- | --- |
| `DEMO_MODE` | Yes | `false` |
| `GOOGLE_CLIENT_ID` | Yes | From your Web OAuth Client |
| `GOOGLE_CLIENT_SECRET` | Yes | From your Web OAuth Client |
| `SESSION_SECRET` | Yes | 48+ char random value from step 2 |
| `APP_ORIGIN` | Recommended | `https://your-app.vercel.app` (auto-detected on Vercel if omitted) |
| `CANDIDATE_EMAIL` | Optional | Set to lock sign-in to one email, or leave blank for self-service |
| `ADMIN_EMAIL` | Optional | Email allowed to view `/admin` diagnostics |
| `GEMINI_API_KEY` | Optional | Optional free-tier Gemini key (or user sets it in Settings) |

3. Deploy!

## 4. Candidate Self-Service Setup (Inside the App)

Once deployed, the user simply:
1. Opens `https://your-app.vercel.app` and clicks **Continue with Google**.
2. Clicks **Connect & Auto-Setup Google Drive + Sheets** on the Dashboard or in **Settings** and approves the `drive.file` consent screen.
   - This automatically creates `HerCareer_AI/`, all 7 subfolders (`Master_Profile`, `Original_CV`, `Generated_CVs`, `Cover_Letters`, `Certificates`, `Interview_Preparation`, `Reports`), `HerCareer_AI_Database` (14 tabs with headers, formatting, and dropdown validation), and the 4 `Template` Google Docs.
3. Optionally clicks **Authorize Gmail & JOB_ALERTS** in **Settings** to create the `JOB_ALERTS` label and enable 1-click Gmail sync & reminders.
4. Opens **My profile** to confirm her details, upload her original CV PDF and certificates, and start reviewing vacancies.

## 5. Optional: Unattended Schedules via Google Apps Script

If the owner wants unattended daily (08:00 Asia/Kathmandu) and weekly (Sunday 17:00 Asia/Kathmandu) triggers:
1. Open [Apps Script](https://script.google.com/) in the owner's Google account, paste `google/Code.gs`, `google/Automation.gs`, and `google/appsscript.json` (or `google/with-mail.json` for Gmail).
2. Add Script Properties `OWNER_EMAIL` and `SCRIPT_SECRET` (a second 48-byte random secret).
3. Run `setup` (and `setupMail` / `installSchedules` if using mail triggers).
4. Deploy as a Web App (`Execute as: Me`, `Who has access: Anyone`) and set `SCRIPT_URL` + `SCRIPT_SECRET` + `CANDIDATE_EMAIL` in Vercel if you want the web app to route through Apps Script instead of direct OAuth.

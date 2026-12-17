# Google data dictionary

The executable template is setup in Code.gs. It generates HerCareer_AI_Database in the HerCareer_AI root. The same schema is in google/schema.json. Preserve the header order and spelling. All records use text values with stable keys, created_at and updated_at. The first column is the primary key. Dates use YYYY-MM-DD in Kathmandu time. Audit timestamps use ISO UTC. Job collection stores a local date. Durations and years in CV records remain strings so the original level of precision is preserved.

## Drive folders

- Master_Profile
- Original_CV
- Generated_CVs
- Cover_Letters
- Certificates
- Interview_Preparation
- Reports

Four template Docs live in Master_Profile. Keep one paragraph containing {{CONTENT}} in each. Generated PDFs and Docs are stored by ID. Original uploads and master versions share the CV_Versions table with a distinct kind. No credentials, OAuth tokens or secrets belong in cells.

## Headers in column order

### Candidates

A · candidate_id  
B · full_name  
C · location  
D · phone_private  
E · email_private  
F · preferred_locations  
G · work_modes  
H · salary_text  
I · profile_verified  
J · languages  
K · training  
L · weekly_goal  
M · original_drive_file_id  
N · master_doc_file_id  
O · created_at  
P · updated_at

### Education

A · education_id  
B · candidate_id  
C · qualification  
D · institution  
E · years  
F · verification_status  
G · created_at  
H · updated_at

### Experience

A · experience_id  
B · candidate_id  
C · employer  
D · job_title  
E · location  
F · dates  
G · responsibilities_verified  
H · verification_status  
I · position  
J · created_at  
K · updated_at

### Skills

A · skill_id  
B · candidate_id  
C · skill_name  
D · proficiency  
E · evidence  
F · status  
G · position  
H · created_at  
I · updated_at

### Job_Listings

A · job_id  
B · source_name  
C · source_url  
D · company  
E · title  
F · location  
G · work_mode  
H · salary_text  
I · description  
J · posted_date  
K · closing_date  
L · collected_at  
M · status  
N · duplicate_key  
O · url_key  
P · authenticity_status  
Q · gmail_message_id  
R · created_at  
S · updated_at

### Job_Matches

A · match_id  
B · job_id  
C · candidate_id  
D · evidence_summary  
E · strengths  
F · gaps  
G · suitability_band  
H · reviewed_at  
I · created_at  
J · updated_at

### Applications

A · application_id  
B · job_id  
C · candidate_id  
D · cv_drive_file_id  
E · cover_letter_drive_file_id  
F · application_date  
G · status  
H · follow_up_date  
I · notes  
J · channel  
K · recruiter  
L · created_at  
M · updated_at

### CV_Versions

A · cv_version_id  
B · candidate_id  
C · job_id  
D · drive_file_id  
E · doc_file_id  
F · version_date  
G · factuality_reviewed  
H · kind  
I · created_at  
J · updated_at

### Cover_Letters

A · cover_letter_id  
B · candidate_id  
C · job_id  
D · drive_file_id  
E · doc_file_id  
F · version_date  
G · approved  
H · kind  
I · created_at  
J · updated_at

### Learning_Plan

A · learning_id  
B · candidate_id  
C · skill  
D · reason  
E · resource_url  
F · progress_status  
G · target_date  
H · evidence  
I · created_at  
J · updated_at

### Interviews

A · interview_id  
B · application_id  
C · job_id  
D · interview_date  
E · interview_time  
F · format  
G · questions  
H · preparation_notes  
I · outcome  
J · doc_file_id  
K · created_at  
L · updated_at

### Search_Settings

A · setting_id  
B · candidate_id  
C · keyword_group  
D · locations  
E · work_modes  
F · frequency  
G · enabled  
H · created_at  
I · updated_at

### Integrations

A · integration_id  
B · candidate_id  
C · provider  
D · connection_status  
E · scopes_summary  
F · connected_at  
G · last_sync_at  
H · created_at  
I · updated_at

### Automation_Logs

A · log_id  
B · task_name  
C · started_at  
D · completed_at  
E · status  
F · records_processed  
G · error_summary  
H · created_at  
I · updated_at

## Validation lists

| Field | Permitted values |
| --- | --- |
| Job_Listings.status | New, Saved, Preparing, Applied, Screening, Interview, Offer, Rejected, Withdrawn |
| Job_Listings.work_mode | On-site, Hybrid, Remote, Unspecified |
| Job_Listings.authenticity_status | reviewed, unverified |
| Applications.status | Preparing, Applied, Screening, Interview, Offer, Rejected, Withdrawn |
| Education.verification_status | verified, to_verify |
| Experience.verification_status | verified, to_verify |
| Skills.status | verified, learning, to_verify |
| Learning_Plan.progress_status | To do, Learning, Complete |
| Integrations.connection_status | connected, disconnected |
| Automation_Logs.status | ok, failed, skipped |

The owner key is owner. Job and task IDs use generated identifiers. A labelled job uses mail- plus the Gmail message ID. Application, match and interview keys derive from job_id. Profile history and skill rows retain IDs for unchanged entries. Profile and approval flags use yes or no. Unknown values stay blank. Salary stays as advertised. Multiple jobs from the same employer with the same normalized title are treated as potential duplicates. Tracking parameters and fragments are removed from the URL key.

## Optional read-only metrics

Run these formulas in a separate analysis copy of the workbook. The web dashboard already computes metrics. Keep formulas outside the 14 managed data ranges. Sheet dates are ISO text. Set the workbook timezone to Asia/Kathmandu.

| Measure | Formula |
| --- | --- |
| New jobs | `=COUNTIF(Job_Listings!M2:M,"New")` |
| Saved jobs | `=COUNTIF(Job_Listings!M2:M,"Saved")` |
| Submitted this Monday through today | `=SUMPRODUCT((Applications!F2:F2000>=TEXT(TODAY()-WEEKDAY(TODAY(),2)+1,"yyyy-mm-dd"))*(Applications!F2:F2000<=TEXT(TODAY(),"yyyy-mm-dd"))*(Applications!F2:F2000<>""))` |
| Currently interviewing | `=COUNTIF(Applications!G2:G,"Interview")` |
| Open follow-ups due | `=SUMPRODUCT((Applications!H2:H2000<>"")*(Applications!H2:H2000<=TEXT(TODAY(),"yyyy-mm-dd"))*(Applications!G2:G2000<>"Rejected")*(Applications!G2:G2000<>"Withdrawn")*(Applications!G2:G2000<>"Offer"))` |
| Share currently at screening, interview or offer | `=IF(COUNTIF(Applications!F2:F,"?*")=0,"",SUM(COUNTIF(Applications!G2:G,{"Screening","Interview","Offer"}))/COUNTIF(Applications!F2:F,"?*"))` |

The last formula gives a current-stage share. A separate event history would be needed for a historical reply rate. Treat a blank denominator as unavailable. Adapt formula separators for the sheet locale. The sample formulas have been cross-checked against column positions and still need verification in Google Sheets.
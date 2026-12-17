# Job channels and source decisions

Reviewed on 16 December 2026. Each portal has a link and host-based source adapter. The application does not crawl job sites. No approved general-purpose feed, API or permission for automated extraction was established for the six job boards. This is a limit of the review. It does not prove that no partner integrations exist. Account-dependent behavior must be checked in the candidate's own account.

| Source | Evidence and current approach |
| --- | --- |
| [Merojob](https://merojob.com/) | The [2022 help article](https://merojob.com/blog/how-to-change-the-primary-email-address-for-your-merojob-account) describes alert emails. Verify current delivery in account settings. The [terms](https://merojob.com/terms-and-conditions) restrict collection by bots and scraping. Use manual searches and permitted personal alerts. |
| [Kumari Job](https://www.kumarijob.com/) | Advertises email and SMS alerts. [Terms](https://www.kumarijob.com/terms-condition) cover standard job-seeker services. Verify optional fees before using paid add-ons or SMS. |
| [JobsNepal](https://www.jobsnepal.com/register) | Free registration with Job Alert entry. Check configuration and cadence after login. [FAQ](https://www.jobsnepal.com/frequently-asked-questions). |
| [JobAxle](https://jobaxle.com/contact-us) | Describes job preference alerts. Delivery method and price were not independently confirmed. Use for junior tech and application support searches. |
| [Rolling Nexus](https://rollingnexus.com/) | Manual listing review. No confirmed current free alert format in the material reviewed. |
| [LinkedIn Jobs](https://www.linkedin.com/help/linkedin/answer/a508396) | Use built-in job alerts, email and app notifications. The app exposes direct role searches, without account automation. |
| Employer pages | [WorldLink](https://worldlink.com.np/career/), [Vianet](https://www.vianet.com.np/vacancy/), [F1Soft](https://career.f1soft.com/) and [Leapfrog](https://www.lftechnology.com/careers) are watch targets. No automated monitoring is enabled. |

Use the [free Salesforce Trailhead path](https://trailhead.salesforce.com/c/crm_basics) for CRM practice. Record evidence of work separately. Training alone does not establish paid employment.

## Local lead snapshots

[Customer Support at Sagar](https://www.kumarijob.com/sagar-international-computech-pvt-ltd/78410-customer-support-call-support) showed a 24 December 2026 deadline and negotiable pay. [Documentation Assistant at Mobility Freight](https://www.kumarijob.com/mobility-freight/78405-frontdesk-documentation-assistant) showed 25 December 2026 and a licence and vehicle requirement. The local app records summaries, with candidate review initially off. A posted date is left empty when unknown. Confirm deadlines and original descriptions before using either. The hosted version starts empty.

An earlier search snippet for Oometo suggested a later date than the opened listing. The lead was excluded. An eSewa customer-service page showed a 15 December deadline and was also excluded.

## Adding a source

Add the canonical public destination to lib/model.ts. Test exact host and subdomain detection. Before adding a parser, document permission, expected delivery format and a redacted sample. Test duplicates, truncated HTML, changed dates and unknown layouts. Never add a login, CAPTCHA or anti-bot bypass. Unknown formats should produce a manual review, without sending mail or automatically marking a listing as verified.

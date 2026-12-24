// Optional advanced Gmail service. A labelled, self-sent, plain text alert is the supported contract.
function setupMail() {
  if (owner() !== Session.getEffectiveUser().getEmail().toLowerCase())
    throw Error("Wrong owner");
  const labels = Gmail.Users.Labels.list("me").labels || [];
  const label =
    labels.find((l) => l.name === "JOB_ALERTS") ||
    Gmail.Users.Labels.create(
      {
        name: "JOB_ALERTS",
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
      },
      "me",
    );
  set("LABEL", label.id);
  set("MAIL_ENABLED", "yes");
}
function installSchedules() {
  const names = ScriptApp.getProjectTriggers().map((t) =>
    t.getHandlerFunction(),
  );
  if (!names.includes("daily"))
    ScriptApp.newTrigger("daily")
      .timeBased()
      .everyDays(1)
      .atHour(8)
      .inTimezone("Asia/Kathmandu")
      .create();
  if (!names.includes("weekly"))
    ScriptApp.newTrigger("weekly")
      .timeBased()
      .onWeekDay(ScriptApp.WeekDay.SUNDAY)
      .atHour(17)
      .inTimezone("Asia/Kathmandu")
      .create();
}
function stopSchedules() {
  ScriptApp.getProjectTriggers()
    .filter((t) => ["daily", "weekly"].includes(t.getHandlerFunction()))
    .forEach((t) => ScriptApp.deleteTrigger(t));
}
function canonicalLink(input) {
  const m =
    /^https:\/\/([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(\/[^\s?#]*)?(\?[^#\s]*)?(?:#[^\s]*)?$/i.exec(
      input,
    );
  if (!m) return "";
  const params = (m[3] || "")
    .slice(1)
    .split("&")
    .filter((x) => x && !/^(utm_|fbclid=|gclid=|trk=|ref=)/i.test(x))
    .sort();
  return (
    m[1].toLowerCase().replace(/^www\./, "") +
    (m[2] || "").replace(/\/+$/, "") +
    (params.length ? "?" + params.join("&") : "")
  );
}
function normalized(s) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .trim();
}
function parseAlert(from, subject, text, messageId, account) {
  const address = (/<([^<>]+)>$/.exec(from) || [])[1] || from;
  if (
    address.trim().toLowerCase() !== account ||
    subject.trim() !== "[HerCareer] Job"
  )
    return null;
  const lines = text.trim().split(/\r?\n/),
    fields = {};
  for (const k of ["Title", "Company", "Location", "URL"]) {
    const line = lines.shift() || "";
    if (!line.startsWith(k + ": ")) return null;
    fields[k] = line.substring(k.length + 2).trim();
    if (!fields[k] || fields[k].length > (k === "URL" ? 1500 : 160))
      return null;
  }
  const description = lines.join("\n").trim(),
    urlKey = canonicalLink(fields.URL);
  if (!description || !urlKey || description.length > 9900) return null;
  return {
    value: {
      id: "mail-" + messageId,
      source: "Gmail",
      url: fields.URL,
      company: fields.Company,
      title: fields.Title,
      location: fields.Location,
      mode: "Unspecified",
      salary: "",
      description,
      posted: "",
      closes: "",
      stage: "New",
      checked: false,
      emailId: messageId,
    },
    urlKey,
    pairKey: normalized(fields.Company) + "|" + normalized(fields.Title),
  };
}
function mimePartText(part, targetMime) {
  if (part.mimeType === targetMime && part.body && part.body.data)
    return Utilities.newBlob(
      Utilities.base64DecodeWebSafe(part.body.data),
    ).getDataAsString("UTF-8");
  for (const child of part.parts || []) {
    const value = mimePartText(child, targetMime);
    if (value) return value;
  }
  return "";
}
function plain(part) {
  return mimePartText(part, "text/plain");
}
function htmlBody(part) {
  return mimePartText(part, "text/html");
}
function sanitizePortalUrl(rawUrl) {
  if (!rawUrl || /\s/.test(rawUrl)) return null;
  const m =
    /^https:\/\/([^@\s/?#]+)(\/[^\s?#]*)?(\?[^#\s]*)?(?:#[^\s]*)?$/i.exec(
      rawUrl,
    );
  if (!m) return null;
  const host = m[1].toLowerCase();
  const path = (m[2] || "").replace(/\/+$/, "");
  const search = m[3] || "";
  if (
    !path ||
    /\/(?:unsubscribe[^/]*|opt-?out[^/]*|preferences|manage-preferences|settings|login|sign-?in|register|sign-?up|privacy[^/]*|terms[^/]*|contact[^/]*|faq|frequently-asked[^/]*|blog|about[^/]*|help[^/]*|search|categor(?:y|ies)|employer(?:s)?|compan(?:y|ies)|my-?profile|profile|dashboard|applications?|saved-?jobs?|notifications?|job-?alerts?|alerts?|forgot-?password|reset-?password)(?:\/|$)/i.test(
      path,
    ) ||
    /[?&](?:action|type|mode|page)=(?:unsubscribe|optout|opt-out|manage_preferences|login|signin|privacy|terms)\b|[?&]unsubscribe=/i.test(
      search,
    )
  )
    return null;
  const isLinkedIn = host === "linkedin.com" || host === "www.linkedin.com";
  const isNepalPortal = [
    "merojob.com",
    "kumarijob.com",
    "jobsnepal.com",
    "jobaxle.com",
    "rollingnexus.com",
  ].some((d) => host === d || host === "www." + d);
  if (!isLinkedIn && !isNepalPortal) return null;
  if (isLinkedIn && !/^\/jobs\/view\/\d+/i.test(path)) return null;
  if (rawUrl.length <= 1600) return rawUrl;
  const canonicalUrl = "https://" + canonicalLink(rawUrl);
  return canonicalUrl.length <= 1600 ? canonicalUrl : null;
}
function isPortalListingUrl(rawUrl) {
  return sanitizePortalUrl(rawUrl) !== null;
}
function portalSourceName(hostKey) {
  const map = {
    "merojob.com": "Merojob",
    "kumarijob.com": "Kumari Job",
    "jobsnepal.com": "JobsNepal",
    "jobaxle.com": "JobAxle",
    "rollingnexus.com": "Rolling Nexus",
    "linkedin.com": "LinkedIn",
  };
  return map[hostKey] || hostKey;
}
function slugTitleFromUrl(rawUrl) {
  const m = /^https:\/\/[^/]+(\/[^?#]*)/.exec(rawUrl);
  const segs = ((m && m[1]) || "").split("/").filter(Boolean);
  const last = segs[segs.length - 1] || "";
  if (!last) return "";
  if (/^\d+$/.test(last)) return "#" + last;
  return last
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 140);
}
function decodeEntities(s) {
  return String(s || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;/gi, "-")
    .replace(/&mdash;/gi, "—")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code >= 32 && code <= 8212 ? String.fromCharCode(code) : " ";
    });
}
function stripTags(s) {
  return decodeEntities(
    String(s || "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}
function parseAlertEntries(from, subject, text, html, messageId, account) {
  const strict = parseAlert(from, subject, text, messageId, account);
  if (strict) return [strict];
  const results = [];
  const seenUrls = new Set();
  const srcHtml = html || "";
  const candidates = [];
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRe.exec(srcHtml)) !== null) {
    candidates.push({
      url: decodeEntities(m[1]).trim(),
      label: stripTags(m[2]).slice(0, 160),
    });
  }
  if (!candidates.length && text) {
    const plainRe = /https:\/\/[^\s<>")]+/gi;
    while ((m = plainRe.exec(text)) !== null) {
      candidates.push({ url: m[0].trim(), label: subject.slice(0, 120) });
    }
  }
  const summary = stripTags(srcHtml || text).slice(0, 1200);
  const cleanSubject = subject.replace(/^fwd:\s*/i, "").trim().slice(0, 140);
  const genericRe =
    /^(?:apply|view|click|here|job|jobs|details|see|read|open|learn)(?:\s+(?:now|job|more|details|here|listing|opening|position|role))*$/i;
  let idx = 0;
  for (const c of candidates) {
    const safeUrl = sanitizePortalUrl(c.url);
    if (!safeUrl) continue;
    const urlKey = canonicalLink(safeUrl);
    if (!urlKey || seenUrls.has(urlKey)) continue;
    seenUrls.add(urlKey);
    const hostKey = urlKey.split("/")[0];
    const src = portalSourceName(hostKey);
    let title = c.label;
    let company = src;
    const parts = c.label.split(/\s+[-–—|]\s+/);
    if (parts.length >= 2 && parts[0].trim().length >= 3) {
      title = parts[0].trim().slice(0, 160);
      company = parts[1].trim().slice(0, 120);
    }
    if (!title || genericRe.test(title)) {
      const slug = slugTitleFromUrl(safeUrl);
      if (slug && !slug.startsWith("#")) title = slug;
      else
        title = (
          (cleanSubject || src + " vacancy") + (slug ? " " + slug : "")
        ).slice(0, 160);
    }
    results.push({
      value: {
        id: "mail-" + messageId + "-" + idx++,
        source: src,
        url: safeUrl,
        company,
        title,
        location: "Kathmandu, Nepal",
        mode: "Unspecified",
        salary: "",
        description: (title + " (" + src + ")\n\n" + summary).slice(0, 9900),
        posted: "",
        closes: "",
        stage: "New",
        checked: false,
        emailId: messageId,
      },
      urlKey,
      pairKey: normalized(company) + "|" + normalized(title),
    });
    if (results.length >= 10) break;
  }
  return results;
}
function importMail() {
  const known = rows("Job_Listings"),
    seen = new Set(known.map((x) => x[16])),
    urls = new Set(known.map((x) => x[14])),
    pairs = new Set(known.map((x) => x[13]));
  const response = Gmail.Users.Messages.list("me", {
    labelIds: [get("LABEL")],
    q: "newer_than:14d",
    maxResults: 30,
  });
  let count = 0,
    skips = 0;
  for (const msg of response.messages || []) {
    if (seen.has(msg.id)) continue;
    const m = Gmail.Users.Messages.get("me", msg.id, { format: "full" }),
      h = (k) =>
        (m.payload.headers.find((x) => x.name.toLowerCase() === k) || {})
          .value || "";
    if (!(m.labelIds || []).includes(get("LABEL"))) continue;
    const entries = parseAlertEntries(
      h("from"),
      h("subject"),
      plain(m.payload),
      htmlBody(m.payload),
      m.id,
      owner(),
    );
    if (!entries.length) {
      skips++;
      continue;
    }
    for (const a of entries) {
      if (urls.has(a.urlKey) || pairs.has(a.pairKey)) continue;
      writeJob(a);
      set("REV", uid());
      urls.add(a.urlKey);
      pairs.add(a.pairKey);
      count++;
      if (count >= 10) break;
    }
    if (count >= 10) break;
  }
  if (skips) logRun("unsupported_format", now(), "skipped", skips);
  if (response.nextPageToken)
    logRun("manual_backlog", now(), "skipped", 0, "Review labelled mail");
  set("LAST_Gmail", now());
  syncConnection("Gmail");
  return count;
}
function notifyOnce(task, summary) {
  if (
    !mailReady() ||
    !allowed("Sheets") ||
    !allowed("Gmail") ||
    !owner() ||
    get("NOTIFIED_" + task) === today()
  )
    return;
  // Reserve before sending. Check logs on failure instead of risking duplicate email.
  set("NOTIFIED_" + task, today());
  MailApp.sendEmail(owner(), "HerCareer | " + task, summary);
}
function daily() {
  guarded(function () {
    const t = now();
    if (!allowed("Sheets") || !mailReady() || !allowed("Gmail")) return;
    try {
      const count = importMail();
      const jobs = readJobs(),
        due = jobs.filter(
          (j) =>
            j.follow &&
            j.follow <= today() &&
            !["Withdrawn", "Rejected", "Offer"].includes(j.stage),
        ).length;
      const calls = jobs.filter(
        (j) => j.stage === "Interview" && j.interview === today(),
      ).length;
      if (count + due + calls > 0)
        notifyOnce(
          "Daily review",
          [
            count + " new leads",
            due + " follow-ups due",
            calls + " interviews today",
            "Check your private dashboard.",
          ].join("\n"),
        );
      logRun("daily", t, "ok", count);
    } catch (e) {
      logRun("daily", t, "failed", 0, "Check permissions, quota and label");
    }
  });
}
function backup() {
  if (!allowed("Drive") || !allowed("Sheets")) return;
  const dir = folder("Reports"),
    name = "Database snapshot " + today();
  if (!dir.getFilesByName(name).hasNext())
    DriveApp.getFileById(get("DB")).makeCopy(name, dir);
}
function weekly() {
  guarded(function () {
    const start = now();
    if (!allowed("Sheets")) return;
    try {
      backup();
      const startDay = Utilities.formatDate(
        new Date(Date.now() - 6 * 86400000),
        "Asia/Kathmandu",
        "yyyy-MM-dd",
      );
      const jobs = readJobs().filter(
        (j) => j.applied && j.applied >= startDay && j.applied <= today(),
      );
      const summary = [
        "Last seven days ending " + today(),
        jobs.length + " applications submitted",
        ...["Screening", "Interview", "Offer", "Rejected"].map(
          (s) =>
            jobs.filter((j) => j.stage === s).length + " currently marked " + s,
        ),
      ].join("\n");
      if (allowed("Drive")) {
        const dir = folder("Reports"),
          n = "Weekly " + today() + ".txt";
        if (!dir.getFilesByName(n).hasNext()) dir.createFile(n, summary);
      }
      notifyOnce("Weekly review", summary);
      logRun("weekly", start, "ok", jobs.length);
    } catch (e) {
      logRun("weekly", start, "failed", 0, "Check Drive and mail permissions");
    }
  });
}

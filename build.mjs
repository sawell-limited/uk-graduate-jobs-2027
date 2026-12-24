// Rebuilds README.md from Sawell's public feed of early-career roles.
//
//   node build.mjs                    reads the live feed
//   FEED=./feed.json node build.mjs   reads a local copy (for trying a change)
//
// The same file runs in all three lists (US, UK, Canada); only LIST below differs.
// No dependencies. If the feed is missing, malformed or suspiciously small, this exits
// with an error and leaves README.md as it was: a stale list is better than an empty one.
//
// Commits to this public repo use the github-actions[bot] identity only, with no Co-Authored-By
// trailer, so the Contributors list shows just the bot. That covers the daily Action and any hand
// or generator commit (git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com").
import { readFile, writeFile } from "node:fs/promises";

/* ---------- this list ---------- */
const LIST = {
  "repo": "uk-graduate-jobs-2027",
  "feed": "early-career-gb.json",
  "campaign": "uk-list",
  "country": "UK",
  "withState": false,
  "companyWord": "Employer",
  "locale": "en-GB",
  "timeZone": "Europe/London",
  "title": "UK Graduate Jobs, Placements & Internships 2027",
  "tagline": "Every field · from employers' own careers pages · updated daily",
  "sections": [
    {
      "kind": "new-grad",
      "heading": "💼 Graduate schemes and graduate roles",
      "short": "graduate",
      "color": "0969da"
    },
    {
      "kind": "internship",
      "heading": "🎓 Placements, year in industry and internships",
      "short": "placements",
      "color": "2ea44f"
    }
  ]
};

/* ---------- shared ---------- */
const SITE = "https://sawell.app";
const ORG = "https://github.com/sawell-limited";
const FEED = process.env.FEED || `${SITE}/feeds/jobs/${LIST.feed}`;
const UTM = `utm_source=github&utm_medium=list&utm_campaign=${LIST.campaign}`;
const TOOL = `${SITE}/is-this-job-still-open?${UTM}`;
const REPORT = `${ORG}/${LIST.repo}/issues/new?template=closed-role.yml`;
const ROWS_PER_SECTION = 400;
const MIN_ROWS = 100;
/** The strong header line needs every shown row checked within this long of the feed. */
const CHECK_FRESH_MS = 26 * 3600_000;

const LISTS = [
  { flag: "🇺🇸", name: "US internships and new grad", repo: "2027-internships-new-grad" },
  { flag: "🇬🇧", name: "UK graduate jobs and placements", repo: "uk-graduate-jobs-2027" },
  { flag: "🇨🇦", name: "Canada new grad jobs and co-ops", repo: "canada-new-grad-jobs-2027" },
];

async function load() {
  if (!/^https?:/.test(FEED)) return JSON.parse(await readFile(FEED, "utf8"));
  const res = await fetch(FEED, { headers: { "User-Agent": "early-career-list-builder" } });
  if (!res.ok) throw new Error(`feed answered HTTP ${res.status}`);
  return res.json();
}

/** Text for an HTML cell: one line, HTML-escaped. */
const html = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => n.toLocaleString("en-US");
const anchor = (heading) => "#" + heading.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").replace(/ /g, "-");

/** City (and state or province where that helps); the country when the posting names no city.
 *  The feed's remote flag is not shown: about a fifth of UK rows carry it, too many to trust. */
function place(job) {
  return LIST.withState && job.city && job.state ? `${job.city}, ${job.state}` : job.city || LIST.country;
}

/** 0d, 3d, ... 29d, then 1mo, 2mo. */
function age(iso, now) {
  const ms = now - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  const d = Math.max(0, Math.floor(ms / 86400000));
  return d < 30 ? `${d}d` : `${Math.floor(d / 30)}mo`;
}

const APPLY = '<img src="assets/apply.svg" width="56" alt="Apply">';
const UNSURE = ` <a href="${TOOL}" title="We could not confirm this one is still open: check it">❔</a>`;

/** One row per company and role; a role open in several places folds into one row ("London +2").
 *  A company listed again right below itself shows ↳ instead of its name. */
function rows(jobs, now) {
  const groups = new Map();
  for (const job of jobs) {
    const key = `${job.company}\u0000${job.title}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(job);
  }
  let previous = null;
  return [...groups.values()].map((group) => {
    const first = group[0];
    const company = first.company === previous ? "↳" : `<strong>${html(first.company)}</strong>`;
    previous = first.company;
    const places = [...new Set(group.map(place))];
    const where = places.length === 1 ? places[0] : `${places[0]} +${places.length - 1}`;
    const link = `${SITE}/jobs/${encodeURI(first.slug)}?${UTM}`;
    const unsure = first.check === "unknown" ? UNSURE : "";
    return `<tr><td>${company}</td><td>${html(first.title)}</td><td>${html(where)}</td><td align="center"><a href="${link}">${APPLY}</a></td><td>${age(first.publishedAt, now)}${unsure}</td></tr>`;
  });
}

function table(list) {
  const head = `<tr><th align="left" width="20%">${LIST.companyWord}</th><th align="left" width="44%">Role</th><th align="left" width="20%">Location</th><th align="center" width="9%">Apply</th><th align="left" width="7%">Age</th></tr>`;
  return `<table>\n<thead>\n${head}\n</thead>\n<tbody>\n${list.slice(0, ROWS_PER_SECTION).join("\n")}\n</tbody>\n</table>`;
}

const feed = await load();
if (!feed || !Array.isArray(feed.jobs)) throw new Error("feed has no jobs array");
const jobs = feed.jobs
  .filter((j) => j && typeof j.slug === "string" && /^[a-z0-9-]+-cj_[a-f0-9]{40}$/.test(j.slug) && j.title && j.company)
  .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
if (jobs.length < MIN_ROWS) throw new Error(`feed has only ${jobs.length} usable rows; README left untouched`);

const now = new Date(feed.generatedAt).getTime() || Date.now();
const sections = LIST.sections.map((s) => {
  const ofKind = jobs.filter((j) => j.kind === s.kind);
  return { ...s, jobs: ofKind, rows: rows(ofKind, now) };
});
const updated = new Date(feed.generatedAt).toLocaleDateString(LIST.locale, { year: "numeric", month: "long", day: "numeric", timeZone: LIST.timeZone });

// The header says "every role below was checked" only when every row shown has a fresh check.
const shown = sections.flatMap((s) => s.jobs);
const allChecked = feed.checks != null && shown.every((j) => j.checkedAt && now - new Date(j.checkedAt).getTime() <= CHECK_FRESH_MS);
const anyUnsure = shown.some((j) => j.check === "unknown");

function checkedLine() {
  if (!allChecked) {
    return `✅ Last checked ${updated}; closed roles are removed daily. [Is a job still open?](${TOOL})`;
  }
  const gone = Number(feed.checks.gone) || 0;
  const removed = gone > 0 ? ` (${fmt(gone)} closed ones removed)` : "";
  return `✅ Every role checked in the last 24 hours, ${updated}${removed}. [Is a job still open?](${TOOL})`;
}

const index = sections.map((s) => `**[${s.heading}](${anchor(s.heading)})** (${fmt(s.rows.length)})`).join(" · ");

const banner = `<p align="center"><strong>😮‍💨 Tired of filling in the same application form again and again?</strong><br>
<a href="${SITE}/?${UTM}&utm_content=banner">Sawell finds roles that fit your CV and applies for you →</a></p>`;

const others = LISTS.filter((l) => l.repo !== LIST.repo).map((l) => `${l.flag} [${l.name}](${ORG}/${l.repo})`).join(" · ");
const unsureNote = anyUnsure ? ` · ❔ couldn't confirm it's still open — [check it](${TOOL})` : "";

const body = sections.map((s) => {
  const all = s.all ? ` · [see all on sawell.app](${s.all}?${UTM})` : "";
  return `## ${s.heading}

**${fmt(s.rows.length)} open** · ${s.rows.length > ROWS_PER_SECTION ? `newest ${fmt(ROWS_PER_SECTION)} below` : "all listed below"}${all} · [back to top](#top)

${table(s.rows)}`;
}).join("\n\n");

const readme = `<a id="top"></a>
<div align="center">

# ${LIST.title}

${LIST.tagline}

${index}

${checkedLine()}

</div>

${banner}

${body}

---

Age is days since the employer posted the role${unsureNote} · ⭐ Star this repo to see new roles in your feed · ${others}

Maintained by [Sawell](${SITE}/?${UTM}). Rebuilt daily from employers' own career pages by \`build.mjs\`; edits to this file are overwritten.
Found a closed or wrong role? [Report it](${REPORT}).
`;

await writeFile(new URL("./README.md", import.meta.url), readme);
console.log(`README.md: ${sections.map((s) => `${s.rows.length} ${s.short}`).join(", ")}, feed built ${feed.generatedAt}`);

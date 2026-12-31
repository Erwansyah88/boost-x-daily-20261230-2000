// Offline checker for the boost-x-daily-20261230-2000 entry.
//
// Reads POSTS.json and DRAFTS.json from the folder this file lives in
// (resolved from import.meta.dirname, never from the caller's working
// directory), verifies the shape the bounty expects, and prints one line
// per draft. Node standard library only, no network, writes nothing.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SLUG = "boost-x-daily-20261230-2000";
const LINK = "https://make.fun/bounty/" + SLUG;
const TAG = "@makefunai";
const CODE_RE = /^makefun-[a-z]+-[a-z]+-[a-z]+$/;
const PLACEHOLDER_RE = /^\{\{PLAY_CODE_[1-4]\}\}$/;
const STATUS_RE = /^https:\/\/(x\.com|twitter\.com)\/[A-Za-z0-9_]+\/status\/[0-9]+$/;
const LIMIT = 280; // X post limit; every URL counts as 23 characters there.
const URL_WEIGHT = 23;
// A real play code is longer than its placeholder, so budget extra room
// for it when measuring a draft that still carries a placeholder.
const CODE_BUDGET = 34;
const WORD_FLOOR = 29; // Unique words of the author's own, per draft.
const WORD_CEILING = 32;
const DRAFT_COUNT = 4;

const here = import.meta.dirname;

function loadJson(name: string): unknown {
  return JSON.parse(readFileSync(join(here, name), "utf8"));
}

const problems: string[] = [];
function complain(message: string): void {
  problems.push(message);
}

// POSTS.json: exactly one key, "posts", holding at most four distinct
// X status addresses (empty until the posts are actually made).
const postsDoc = loadJson("POSTS.json") as { posts?: unknown };
const postKeys =
  postsDoc && typeof postsDoc === "object" ? Object.keys(postsDoc) : [];
let postCount = 0;
if (
  postKeys.length !== 1 ||
  postKeys[0] !== "posts" ||
  !Array.isArray(postsDoc.posts)
) {
  complain('POSTS.json must be exactly {"posts": [...]}');
} else {
  postCount = postsDoc.posts.length;
  if (postCount > DRAFT_COUNT) {
    complain("POSTS.json names over four posts");
  }
  const seenPosts = new Set<string>();
  for (const address of postsDoc.posts) {
    if (typeof address !== "string" || !STATUS_RE.test(address)) {
      complain("POSTS.json holds a non-status address: " + String(address));
    }
    if (typeof address === "string" && seenPosts.has(address)) {
      complain("POSTS.json repeats " + address);
    }
    if (typeof address === "string") {
      seenPosts.add(address);
    }
  }
}

// X counts every URL as 23 characters, whatever its real length.
function weightedLength(text: string): number {
  const withUrlsWeighted = text.replace(
    /https?:\/\/\S+/g,
    "#".repeat(URL_WEIGHT),
  );
  // Swap a placeholder for a worst-case-length code before measuring.
  const budgeted = withUrlsWeighted.replace(
    /\{\{PLAY_CODE_[1-4]\}\}/g,
    "#".repeat(CODE_BUDGET),
  );
  return budgeted.length;
}

// The author's own vocabulary: strip the tag, the bounty link and the
// play code (or its placeholder) first, then count distinct words left.
function ownWordCount(text: string): number {
  const stripped = text
    .split(LINK)
    .join(" ")
    .split(TAG)
    .join(" ")
    .replace(/makefun-[a-z]+-[a-z]+-[a-z]+/g, " ")
    .replace(/\{\{PLAY_CODE_[1-4]\}\}/g, " ");
  const words = stripped
    .toLowerCase()
    .split(/[^a-z0-9'-]+/)
    .filter((word) => word !== "");
  return new Set(words).size;
}

const draftsDoc = loadJson("DRAFTS.json") as {
  bounty?: unknown;
  drafts?: unknown;
};
if (draftsDoc.bounty !== SLUG) {
  complain("DRAFTS.json is for a different bounty");
}
const drafts: unknown[] = Array.isArray(draftsDoc.drafts)
  ? draftsDoc.drafts
  : [];
if (drafts.length !== DRAFT_COUNT) {
  complain("DRAFTS.json must hold four drafts");
}

const report: string[] = [];
const usedCodes = new Set<string>();
drafts.forEach((draft, index) => {
  const label = "draft " + (index + 1);
  if (typeof draft !== "string" || draft.trim() === "") {
    complain(label + " is empty");
    return;
  }
  if (!draft.includes(TAG)) {
    complain(label + " lacks " + TAG);
  }
  if (!draft.includes(LINK)) {
    complain(label + " lacks the bounty link");
  }
  const tokens = draft.split(/\s+/);
  const codes = tokens.filter(
    (token) => CODE_RE.test(token) || PLACEHOLDER_RE.test(token),
  );
  if (codes.length !== 1) {
    complain(label + " must carry exactly one play code or placeholder");
  }
  if (codes.length === 1 && usedCodes.has(codes[0])) {
    complain(label + " reuses play code " + codes[0]);
  }
  codes.forEach((code) => usedCodes.add(code));
  const length = weightedLength(draft);
  if (length > LIMIT) {
    complain(label + " runs " + length + " X characters, over " + LIMIT);
  }
  const words = ownWordCount(draft);
  if (words < WORD_FLOOR || words > WORD_CEILING) {
    complain(
      label +
        " has " +
        words +
        " unique own words, outside " +
        WORD_FLOOR +
        "-" +
        WORD_CEILING,
    );
  }
  report.push(
    label +
      " [" +
      (codes[0] || "(none)") +
      "] " +
      length +
      "/" +
      LIMIT +
      " X characters (code budgeted at " +
      CODE_BUDGET +
      "), " +
      words +
      " unique own words",
  );
});
if (new Set(drafts).size !== drafts.length) {
  complain("two drafts are identical");
}

console.log(SLUG + " entry check");
console.log("posts named so far: " + postCount);
for (const row of report) {
  console.log(row);
}
if (problems.length > 0) {
  for (const problem of problems) {
    console.error("FAIL: " + problem);
  }
  process.exit(1);
}
console.log("all checks passed");

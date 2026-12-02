#!/usr/bin/env node
/**
 * Double-check loop for general-grill questions. One script handles two hook
 * events, chosen by the payload's `hook_event_name`:
 *
 * - `UserPromptSubmit` saves a fresh turn token and prints a short plain-text
 *   activation message: the version, the canonical checkout, the session
 *   namespace and the token. general-grill drafts questions only when that
 *   message is in the current user turn.
 * - `Stop` drives the loop. A reply that ends with
 *   `Grill draft: zlocal/artifacts/grill/<session>-<grill-uuid>/q<N>.md` gets
 *   the challenge `Are you sure this is a good idea? Double-check.` for that
 *   draft. The challenge links the double-check lessons: agent-corrections'
 *   `double-check/_index.md`, which routes each claim kind to its kind file,
 *   where the kind's check and its saved lessons live. The agent rewrites the
 *   file, appends the round's section to the ledger `q<N>.checks.md` beside
 *   it, naming every claim kind and every lesson of each kind that applies,
 *   with its evidence, and replies with
 *   `Grill round: <path> r<R>`, one `Change fact: <fact>` line when the whole
 *   recommendation changed, and a last line of `Recommendation changed: yes`
 *   or `Recommendation changed: no`. A report counts only when the ledger's
 *   last section matches the pass, the round, the draft's digest and the
 *   lesson folder's digest. Each valid report keeps the draft as
 *   `q<N>.r<R>.md`. A `no`, or round 5, ends the loop: the hook asks for the
 *   question to be posted with its generated Double-check summary under its
 *   header: a status line, then one paragraph per changed round's fact, and
 *   requires exactly that layout. Any other change to the question goes back
 *   to the draft within the same limits. Marked suggestions never go in the
 *   question block: `Add:` and FP lines belong in the initial response's gap
 *   check, and an Open findings `Offer:` belongs only in agent-sdlc's closing
 *   report. Drafts and round rewrites that contain them get repair advice.
 *
 * Manual double-checks: a UserPromptSubmit prompt that matches MANUAL_PHRASES
 * while the current grill has a posted question binds a manual ask to that
 * question, and the activation message names it. The Stop for that turn
 * needs one `Manual check: held|improved|changed|not a grill question` line.
 * Held and improved answer inline, with no question block or `Grill draft:`
 * line; improved needs a `Change fact:` line right before it. Changed puts
 * `Change fact:` and `Manual check: changed` before the re-drafted
 * question's `Grill draft:` line, runs the normal rounds and completes when
 * that question posts with the `(X) → (Y)` verdict above it, from the posted
 * letter to the settled one. A post without that verdict above the question
 * gets a posting repair, not a new round; any change to the question block
 * reopens. A fresh pass for that question after the
 * re-draft's pass ended unposted retires the ask as unfinished. Held, improved and changed replies count only once the
 * ledger has a `## Manual check: <ask id>` section for the ask, with a line
 * per check it ran in the round grammar, or no lines; the automatic rounds
 * skip those sections. An ask is a repeat only when the previous one on the
 * same posted pass held or improved. State keeps the last posted question,
 * the open ask and every completed ask with its outcome and fact.
 *
 * The hook does nothing outside a checkout whose nearest
 * `.agents/sync-policy.json` holds both REGISTRATIONS, so a user-level Codex
 * registration can't switch the loop on in another project. It reads the
 * checkout from the payload's `cwd`, never from its own location.
 *
 * Limits: at most MAX_ROUNDS challenges and MAX_BLOCKS grill-owned blocks per
 * question, counted in its own state, never from `stop_hook_active`. Repairs,
 * redirects and duplicate deliveries count too. suggestion-stop's exported
 * `decide()` runs at two boundaries, the initial reply and the posted
 * question, once each and outside that budget, because suggestion-stop
 * passes every reply with `stop_hook_active: true`.
 *
 * Slips: a draft reply holds only its control lines, and a round reply holds
 * no question block. A reply that breaks this still gets its usual decision,
 * with one fixed sentence naming the slip added. `slips.json`, beside
 * `state.json`, records it under `slips` as its question key, kind, pass,
 * round and turn, once per reply text per turn, and never stores reply text.
 * It keeps every draft and round reply's digest for its turn, clean or not,
 * so a resent copy records nothing. That guard holds only while the digest
 * saves: after a failed or capped save, a resent copy of a clean manual reply
 * can count as a slip. A slip never costs a block. When an entry would push
 * the slip file past its 1 MiB limit, the saved entries stay, its `full` flag
 * turns on and stays on, and the reply gets the capacity note; a slip that
 * can't be recorded because the slip file can't be read or saved gets the
 * same note, and neither changes the decision. A clean reply's digest that
 * doesn't fit turns the flag on without the note. The first event that finds
 * an older `state.json`'s slip records moves them to `slips.json` once.
 *
 * Withdrawals: when the user has already answered a drafted question whose
 * double-check is pending, in its round or posting phase and in any turn, a
 * Stop reply that holds only `Grill withdraw: <draft path>` and then
 * `Withdraw reason: <the user's words that answered it>` ends the pass in the
 * `withdrawn` phase. The pass saves the reason, one line of at most MAX_FACT
 * characters, with the accepting turn and the reply's digest, and the hook
 * blocks once with a fixed continue instruction charged to the question.
 * When the question's or the turn's blocks are used, the withdrawal still
 * saves and the reply passes with a note. The same turn may then draft again,
 * and the new pass starts from the larger of the turn's and the withdrawn
 * pass's block count. The first reply after it with no draft, round or
 * question gets the final suggestion check once. The hook reads no
 * transcript, doesn't check the quote, and never prints the reason or puts it
 * in `slips.json`.
 *
 * State lives in `zlocal/artifacts/grill/<session>/state.json`, and slips in
 * `slips.json` beside it, under one short exclusive lock. Every stored record
 * is validated when the state loads, and every artifact path is derived from
 * validated identities, never from stored path text: no symlinks, no
 * hard-linked drafts, no-follow opens. Malformed payloads or state print a
 * non-blocking `systemMessage`. Every path exits 0.
 *
 * A byte-identical copy lives at `.agents/hooks/grill-double-check.mjs` for the
 * Claude project hook.
 */
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = 1;
export const MAX_ROUNDS = 5;
export const MAX_BLOCKS = 8;
export const CHALLENGE = "Are you sure this is a good idea? Double-check.";
export const WORTH = "Is this whole thing even worth building?";
export const REGISTRATIONS = [
  {
    id: "grill-double-check",
    script: "hooks/grill-double-check.mjs",
    event: "Stop",
  },
  {
    id: "grill-double-check-activation",
    script: "hooks/grill-double-check.mjs",
    event: "UserPromptSubmit",
  },
];

// The two places suggestion-stop sits beside this file: the project hook copy
// in `.agents/hooks/`, and the nested source or installed skill layout.
const CHECKERS = [
  "./suggestion-stop.mjs",
  "../../../agent-skills/agent-verification/scripts/suggestion-stop.mjs",
];
// The double-check lesson folder's fixed places beside this file. The nested
// source and installed scripts, under `general/general-grill/scripts/`, read
// agent-corrections beside `general/`; Claude's flat copy reads its flat
// sibling skill. The project hook copy in `.agents/hooks/` reads the source
// skill, then the installed skill under the home folder, so a project without
// source skills, such as a new starter project, still loads it.
const LESSONS_NESTED = "../../../agent-skills/agent-corrections/double-check";
const LESSONS_FLAT = "../../agent-corrections/double-check";
const LESSONS_SOURCE =
  "../_root-agents/skills/agent-skills/agent-corrections/double-check";
const SOURCE_SKILLS = "../_root-agents/skills";
const INSTALLED_LESSONS =
  ".agents/skills/agent-skills/agent-corrections/double-check";
const LESSON_INDEX = "_index.md";
const MAX_LESSON_FILE = 64 * 1024;
const CHECKLIST_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const POLICY = ".agents/sync-policy.json";
const GRILL = ["zlocal", "artifacts", "grill"];
const MAX_DRAFT = 64 * 1024;
// How far an oversized ledger is searched for the round's heading.
const MAX_LEDGER_SCAN = 1024 * 1024;
const MAX_JSON = 1024 * 1024;
const MAX_FACT = 400;
const LOCK_WAIT_MS = 2000;
const TURN = "turn";
const SESSION = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/;
const UUID_SOURCE =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_SOURCE}$`);
const DRAFT_PATH = new RegExp(
  `^zlocal/artifacts/grill/([0-9a-f]{16})-(${UUID_SOURCE})/q([1-9][0-9]?)\\.md$`
);
// A question record's key: its grill UUID and displayed number.
const QUESTION_KEY = new RegExp(`^(${UUID_SOURCE}):([1-9][0-9]?)$`);
const DIGEST = /^[0-9a-f]{64}$/;
const LETTER = /^[^()\n]{1,40}$/;
const PHASES = ["recheck", "post", "done", "exhausted", "withdrawn"];
const INITIAL_CHECKS = [null, "deferred", "emitted", "clean"];
const HEADER = /^\*\*(?:[^*\n]{0,40}?\s)?Question (\d+) of\b/;
const RECOMMENDATION = /^\*\*My recommendation: \(([^()\n]{1,40})\)\.\*\*/;
const CONTROL =
  /^(?:Grill draft|Grill round|Grill withdraw|Withdraw reason|Change fact|Recommendation changed|Double-check):/;
// The characters that would make a withdraw reason more than one line.
const LINE_BREAK = /[\r\n\u0085\u2028\u2029]/;
// Where the held opening goes after a withdrawal. The continue block, the
// capped note and the activation text share it.
const PLACEMENT =
  "Don't post the withdrawn question. Draft the next remaining question if one remains, and put any held opening above it when it posts. If none remains and an earlier question posted, fold the answer into the assumptions and put any held opening above the task prompt and assumptions. If no question posted and none remains, use the no-question route: put any held opening before the task prompt and fold the answer into that prompt.";
const WITHDRAWN = `Withdrawn. ${PLACEMENT}`;
const WITHDRAWN_FULL = `Withdrawn. The grill block limit is already used, so this reply passes. ${PLACEMENT}`;
const STALE_WITHDRAW =
  "This withdraw reply was already accepted in this turn, so this copy changed nothing.";
// A user prompt that asks to double-check the last posted grill question.
// Case-insensitive whole words; whitespace (and a hyphen in "double-check")
// may separate the words. A neighboring `-`, `_` or `/`, a `.` with a word
// character before it, or a `.` and a word character after it marks a name
// such as `grill-double-check`, `notes.recheck` or `double-check-notes.md`,
// not an ask. A `.` after other punctuation, as in "Hmm...are you sure?", is
// still an ask.
export const MANUAL_PHRASES = [
  "double check",
  "double-check",
  "are you sure",
  "recheck",
  "sure this is a good idea",
];
const MANUAL_ASK =
  /(?<![\p{L}\p{N}_/-])(?<![\p{L}\p{N}_]\.)(?:double[\s-]+check|are\s+you\s+sure|recheck|sure\s+this\s+is\s+a\s+good\s+idea)(?![\p{L}\p{N}_/-])(?!\.[\p{L}\p{N}_])/iu;
const MANUAL_LINE =
  /^Manual check: (held|improved|changed|not a grill question)$/;
// Prompts a host or a schedule sends on its own, never the user's ask: a T3
// delegated-task completion wake and the scheduled resume and tick prompts.
// Their text can quote a worker's report, which may say "double-check".
const MACHINE_PROMPT =
  /^(?:Delegated task node:|agent-usage resume:|awaken-claude tick:|execute-in-claude-cloud tick:)/;
// A completed ask's outcome. `escaped` is the not-a-grill-question line;
// `unfinished` is an ask a later ask displaced before it completed.
const MANUAL_OUTCOMES = [
  "held",
  "improved",
  "changed",
  "escaped",
  "unfinished",
];
const ASK_ID = /^[0-9a-f]{16}$/;
// A slip is a draft reply with text besides its control lines, or a round
// reply with a question block. The hook notes and records it, and never
// blocks for it.
const DRAFT_SLIP =
  "Draft slip: this reply included text outside the draft control lines.";
const ROUND_SLIP = "Round slip: this reply included a grill question block.";
const SLIP_NOTICES = { draft: DRAFT_SLIP, round: ROUND_SLIP };
const SLIP_FIELDS = ["key", "kind", "pass", "round", "turn"];
const SLIPS = "slips.json";
const CAPACITY =
  "the slip file is full or couldn't be read or saved, so this reply's slip was not recorded and slip counts in this session may be low.";
const { O_RDONLY, O_WRONLY, O_CREAT, O_EXCL, O_NOFOLLOW, O_NONBLOCK } =
  fs.constants;

// An error whose message is a full sentence for the systemMessage.
class HookError extends Error {}

const digest = (text) => createHash("sha256").update(text).digest("hex");
const note = (message) => ({
  systemMessage: `grill-double-check: ${message}`,
});
const block = (reason) => ({ decision: "block", reason });

function withNote(result, message) {
  if (!result) return note(message);
  return {
    ...result,
    systemMessage: [result.systemMessage, `grill-double-check: ${message}`]
      .filter(Boolean)
      .join(" "),
  };
}

// The reply's lines with fenced code and blockquotes blanked, so a quoted or
// fenced example never counts.
function visibleLines(text) {
  const lines = [];
  let fence = null;
  for (const raw of text.split(/\r?\n/)) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(raw)?.[1];
    if (fence) {
      if (marker?.[0] === fence[0] && marker.length >= fence.length)
        fence = null;
      lines.push("");
    } else if (marker) {
      fence = marker;
      lines.push("");
    } else lines.push(/^\s*>/.test(raw) ? "" : raw);
  }
  return lines;
}

const lastLine = (text) =>
  visibleLines(text)
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1) ?? "";

// Whether the reply ends on a draft, round or fact line rather than a
// question. A `Double-check:` line is part of a posted question's summary.
function endsOnControl(text) {
  const end = lastLine(text);
  return CONTROL.test(end) && !end.startsWith("Double-check:");
}

// suggestion-stop's marked-suggestion grammar: an item that starts with a
// marker. The contract test pins these to that module's exported MARKERS.
export const REVIEW_MARKERS = [
  "Add:",
  "Offer:",
  "Suggested FP xhigh (architecture):",
];
const REVIEW_PROPOSED = /^FP (?:xhigh|high|medium|low) \([^)]*\), proposed:/;
const ITEM = /^(?:[-*+]|\d+[.)])\s+(.*)$/;

// An item's text with inline code replaced and emphasis dropped, as
// suggestion-stop reads it.
const plain = (text) =>
  text
    .replace(/`+[^`]*`+/g, "\u0000")
    .replace(/[*_]/g, "")
    .trim();

function isMarked(text) {
  const body = ITEM.exec(text)?.[1];
  if (body === undefined) return false;
  const bare = plain(body);
  return (
    REVIEW_MARKERS.some((marker) => bare.startsWith(marker)) ||
    REVIEW_PROPOSED.test(bare)
  );
}

// Preserve every line's indentation, internal whitespace and position. Only
// trailing whitespace (including the block's final blank lines) is ignored.
const normalized = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .join("\n")
    .trimEnd();

function questionHeaderEnd(lines, start = 0, end = lines.length) {
  for (let i = start; i < Math.min(end, start + 4); i++)
    if (lines[i].trimEnd().endsWith("**")) return i;
  return start;
}

// The block with its generated summary removed: each paragraph after a blank
// line, directly below the header, then a blank line. Null when the summary
// isn't there in exactly that layout. All other normalized bytes stay.
function comparable(block, paragraphs) {
  const lines = normalized(block).split("\n");
  const at = questionHeaderEnd(visibleLines(lines.join("\n"))) + 1;
  const layout = paragraphs.flatMap((paragraph) => ["", paragraph]);
  if (
    layout.some((line, i) => lines[at + i] !== line) ||
    lines[at + layout.length] !== ""
  )
    return null;
  lines.splice(at, layout.length);
  return lines.join("\n");
}

/**
 * Every top-level question block: a bold header naming `Question N of`, with
 * any prefix such as "Revised", up to the next header. `block` retains the
 * complete raw question, normalized only for trailing whitespace.
 * `recommendation` holds its letter for the round summary, else null.
 * `summaryCount` counts its `Double-check:` lines; postProblem checks the
 * summary's layout against the recorded rounds.
 */
export function questionBlocks(text) {
  const lines = visibleLines(text);
  const raw = text.split(/\r?\n/);
  const starts = [];
  lines.forEach((line, i) => {
    const match = HEADER.exec(line);
    if (match) starts.push({ i, number: Number(match[1]) });
  });
  return starts.map(({ i, number }, k) => {
    const end = starts[k + 1]?.i ?? lines.length;
    const headerEnd = questionHeaderEnd(lines, i, end);
    const body = lines.slice(headerEnd + 1, end);
    const recAt = body.findIndex((line) => RECOMMENDATION.test(line));
    const optionAt = body.findIndex((line) => {
      const item = ITEM.exec(line.trim())?.[1];
      return item !== undefined && /^\([A-Z]\)(?:\s|\.|$)/.test(plain(item));
    });
    const letter = recAt < 0 ? null : RECOMMENDATION.exec(body[recAt])[1];
    return {
      number,
      block: normalized(raw.slice(i, end).join("\n")),
      recommendation: recAt < 0 ? null : { letter },
      contextHasList: body
        .slice(0, optionAt < 0 ? recAt : optionAt)
        .some((line) => ITEM.test(line.trim())),
      summaryCount: body.filter((line) =>
        line.trim().startsWith("Double-check:")
      ).length,
    };
  });
}

// The checkout that registers this hook: the nearest folder at or above the
// canonical `cwd` with `.agents/sync-policy.json`, searched up to the first
// `.git`. Null when there is none or it lacks either registration.
function registeredRoot(cwd) {
  if (typeof cwd !== "string" || !path.isAbsolute(cwd)) return null;
  let dir;
  try {
    dir = fs.realpathSync(cwd);
  } catch {
    return null;
  }
  for (;;) {
    let bytes;
    try {
      bytes = readPlain(path.join(dir, POLICY), MAX_JSON);
    } catch {
      return null;
    }
    if (bytes !== undefined) {
      let policy;
      try {
        policy = JSON.parse(bytes.toString("utf8"));
      } catch {
        return null;
      }
      const hooks = Array.isArray(policy?.hooks) ? policy.hooks : [];
      const registered = REGISTRATIONS.every((want) =>
        hooks.some(
          (hook) =>
            hook?.id === want.id &&
            hook.script === want.script &&
            Object.values(hook.events ?? {}).includes(want.event)
        )
      );
      return registered ? dir : null;
    }
    if (fs.existsSync(path.join(dir, ".git"))) return null;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// A regular, singly linked file's bytes, opened without following a symlink.
// Undefined when it doesn't exist.
function readPlain(file, max) {
  let fd;
  try {
    fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw new Error("unreadable", { cause: error });
  }
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error("not a plain file");
    if (stat.size > max) throw new Error("too large");
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

// Creates `dir` when missing; it must end up a real folder, not a symlink.
function ensureDir(dir) {
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })) {
    try {
      fs.mkdirSync(dir);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  if (!fs.lstatSync(dir).isDirectory())
    throw new HookError(
      "a grill artifact folder is not a plain folder, so the double-check did not run."
    );
}

function isPlainDir(dir) {
  return fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() === true;
}

function writeAtomic(dir, name, data) {
  if (!isPlainDir(dir)) throw new Error("state folder changed");
  const target = path.join(dir, name);
  const existing = fs.lstatSync(target, { throwIfNoEntry: false });
  if (existing && !existing.isFile())
    throw new HookError(
      "the grill state file is not a plain file, so the double-check did not run."
    );
  const temp = path.join(dir, `.${name}.${process.pid}.${randomUUID()}.tmp`);
  const fd = fs.openSync(temp, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600);
  // A failed write or rename removes the temp file this call created.
  try {
    try {
      fs.writeFileSync(fd, data);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, target);
  } catch (error) {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      // The original error is the one to report.
    }
    throw error;
  }
}

// Writes an immutable round snapshot. An existing file with equal bytes is an
// interrupted earlier write and is kept; different bytes throw.
function writeOnce(dir, name, data) {
  if (!isPlainDir(dir)) throw new Error("round folder changed");
  const file = path.join(dir, name);
  try {
    const fd = fs.openSync(
      file,
      O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW,
      0o644
    );
    try {
      fs.writeFileSync(fd, data);
    } finally {
      fs.closeSync(fd);
    }
    return;
  } catch (error) {
    if (error.code !== "EEXIST")
      throw new Error("round write failed", { cause: error });
  }
  if (!readPlain(file, MAX_DRAFT)?.equals(data))
    throw new Error("round file conflict");
}

function acquire(dir) {
  const file = path.join(dir, "state.lock");
  const until = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      fs.closeSync(
        fs.openSync(file, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600)
      );
      return file;
    } catch (error) {
      if (error.code !== "EEXIST" || Date.now() >= until) return null;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}

function loadState(dir, root, session) {
  const malformed = new HookError(
    "the grill state file is malformed, so the double-check did not run."
  );
  let bytes;
  try {
    bytes = readPlain(path.join(dir, "state.json"), MAX_JSON);
  } catch {
    throw malformed;
  }
  if (bytes === undefined)
    return {
      version: VERSION,
      root,
      session,
      turn: null,
      grill: null,
      questions: {},
      last: null,
      lastPosted: null,
      manualPending: null,
      manualAsks: [],
    };
  let state;
  try {
    state = JSON.parse(bytes.toString("utf8"));
  } catch {
    throw malformed;
  }
  if (
    !isRecord(state) ||
    state.version !== VERSION ||
    state.root !== root ||
    state.session !== session ||
    !validRegistry(state)
  )
    throw malformed;
  // State written before manual checks has none of their fields.
  state.lastPosted ??= null;
  state.manualPending ??= null;
  state.manualAsks ??= [];
  return state;
}

const LEGACY_FIELDS = ["slips", "slipsDropped"];
const isLegacyCount = ([grill, count]) =>
  UUID.test(grill) && Number.isSafeInteger(count) && count >= 1;

/**
 * Takes an older hook's slip telemetry out of `state`: its `slips` list, its
 * `slipsDropped` map from a grill UUID to the slip count its size limit
 * dropped, and the turn's `seen` reply digests. Returns null when there is
 * none, else `{ raw, file }`: `raw` holds each field as it was loaded, and
 * `file` is a slip file built with the older loader's filters, so only valid
 * entries, positive counts under grill UUIDs and digests carry over.
 */
function takeLegacy(state) {
  const { turn } = state;
  const seen = turn !== null && Object.hasOwn(turn, "seen");
  const present = LEGACY_FIELDS.filter((field) => Object.hasOwn(state, field));
  if (present.length === 0 && !seen) return null;
  const raw = {};
  for (const field of present) {
    raw[field] = state[field];
    delete state[field];
  }
  if (seen) {
    raw.seen = turn.seen;
    delete turn.seen;
  }
  const digests = Array.isArray(raw.seen)
    ? raw.seen.filter((item) => typeof item === "string" && DIGEST.test(item))
    : [];
  return {
    raw,
    file: {
      full: false,
      slips: Array.isArray(raw.slips) ? raw.slips.filter(validSlip) : [],
      legacyCounts: isRecord(raw.slipsDropped)
        ? Object.fromEntries(
            Object.entries(raw.slipsDropped).filter(isLegacyCount)
          )
        : {},
      turn: digests.length ? { token: turn.token, seen: digests } : null,
    },
  };
}

// Puts an older hook's telemetry back into `state`, for an import that didn't
// save. The turn's digests go back only when the turn is the one they came
// from.
function restoreLegacy(state, raw, sameTurn) {
  for (const field of LEGACY_FIELDS)
    if (Object.hasOwn(raw, field)) state[field] = raw[field];
  if (sameTurn && Object.hasOwn(raw, "seen")) state.turn.seen = raw.seen;
}

function dropLegacy(state) {
  for (const field of LEGACY_FIELDS) delete state[field];
  if (state.turn) delete state.turn.seen;
}

// A slip file: `full`, the `slips` entries, the `legacyCounts` an older hook
// dropped, moved here once, and `turn`, null or the token and digests of the
// draft and round replies seen in that turn, clean or not.
function validSlipFile(file) {
  const { turn } = file ?? {};
  return (
    hasFields(file, ["full", "slips", "legacyCounts", "turn"]) &&
    typeof file.full === "boolean" &&
    Array.isArray(file.slips) &&
    file.slips.every(validSlip) &&
    isRecord(file.legacyCounts) &&
    Object.entries(file.legacyCounts).every(isLegacyCount) &&
    (turn === null ||
      (hasFields(turn, ["token", "seen"]) &&
        typeof turn.token === "string" &&
        UUID.test(turn.token) &&
        Array.isArray(turn.seen) &&
        turn.seen.every(
          (item) => typeof item === "string" && DIGEST.test(item)
        )))
  );
}

/**
 * Reads the session's slip file. `missing` when there is none, `valid` with
 * the file when it matches the schema exactly, else `unavailable`: a read
 * error, a link, a folder, bad JSON, any invalid field or a file past the
 * size limit. A present file is never filtered, so a partly bad one is never
 * saved back smaller.
 */
function loadSlips(dir) {
  const unavailable = { status: "unavailable", file: null };
  let bytes;
  try {
    bytes = readPlain(path.join(dir, SLIPS), MAX_JSON);
  } catch {
    return unavailable;
  }
  if (bytes === undefined) return { status: "missing", file: null };
  let file;
  try {
    file = JSON.parse(bytes.toString("utf8"));
  } catch {
    return unavailable;
  }
  return validSlipFile(file) ? { status: "valid", file } : unavailable;
}

const slipBytes = (file) => `${JSON.stringify(file)}\n`;
const fitsSlips = (file) => Buffer.byteLength(slipBytes(file)) <= MAX_JSON;

// Saves the slip file and reports whether it did. A file past the size limit
// is refused unwritten, and no failure throws.
function saveSlips(dir, file) {
  if (!fitsSlips(file)) return false;
  try {
    writeAtomic(dir, SLIPS, slipBytes(file));
    return true;
  } catch {
    return false;
  }
}

// A slip record: the question key, `draft` (round 0) or `round` (its round),
// the pass and the turn token. It never holds reply text.
function validSlip(slip) {
  return (
    hasFields(slip, SLIP_FIELDS) &&
    typeof slip.key === "string" &&
    QUESTION_KEY.test(slip.key) &&
    (slip.kind === "draft"
      ? slip.round === 0
      : slip.kind === "round" &&
        isCount(slip.round, MAX_ROUNDS) &&
        slip.round >= 1) &&
    Number.isSafeInteger(slip.pass) &&
    slip.pass >= 1 &&
    typeof slip.turn === "string" &&
    UUID.test(slip.turn)
  );
}

// The state file's bytes: pretty JSON when it fits the read limit, else
// compact, else a HookError, so the last readable file stays.
function serializeState(state) {
  const fits = (data) => Buffer.byteLength(data) <= MAX_JSON;
  const pretty = `${JSON.stringify(state, null, 2)}\n`;
  if (fits(pretty)) return pretty;
  const compact = `${JSON.stringify(state)}\n`;
  if (fits(compact)) return compact;
  throw new HookError(
    "the grill state would pass its size limit, so it was not saved and the double-check did not run."
  );
}

const isRecord = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value, max) =>
  Number.isInteger(value) && value >= 0 && value <= max;
const isPending = (pass) => pass.phase === "recheck" || pass.phase === "post";

const draftRel = (session, grill, number) =>
  `zlocal/artifacts/grill/${session}-${grill}/q${number}.md`;

const validLetter = (value) => typeof value === "string" && LETTER.test(value);

function validRound(round, i, number, index) {
  return (
    isRecord(round) &&
    round.round === i + 1 &&
    typeof round.changed === "boolean" &&
    validLetter(round.from) &&
    validLetter(round.to) &&
    (round.changed
      ? typeof round.fact === "string" &&
        round.fact !== "" &&
        round.fact.length <= MAX_FACT
      : round.fact === null) &&
    round.file === roundName(number, index, round.round)
  );
}

function validPass(pass, number, index) {
  if (
    !isRecord(pass) ||
    !PHASES.includes(pass.phase) ||
    typeof pass.turn !== "string" ||
    !UUID.test(pass.turn) ||
    !isCount(pass.blocks, MAX_BLOCKS) ||
    !Array.isArray(pass.rounds) ||
    pass.rounds.length > MAX_ROUNDS ||
    !pass.rounds.every((round, i) => validRound(round, i, number, index)) ||
    !validLetter(pass.initial) ||
    typeof pass.settledBlock !== "string" ||
    pass.settledBlock.length > MAX_DRAFT ||
    typeof pass.draftDigest !== "string" ||
    !DIGEST.test(pass.draftDigest) ||
    typeof pass.worth !== "boolean" ||
    !isRecord(pass.corrections) ||
    !INITIAL_CHECKS.includes(pass.corrections.initial) ||
    typeof pass.corrections.final !== "boolean"
  )
    return false;
  // An accepted posting's turn and block digest, kept only on an ended pass.
  if (
    Object.hasOwn(pass, "finishedPost") &&
    (isPending(pass) ||
      !hasFields(pass.finishedPost, ["turn", "digest"]) ||
      typeof pass.finishedPost.turn !== "string" ||
      !UUID.test(pass.finishedPost.turn) ||
      typeof pass.finishedPost.digest !== "string" ||
      !DIGEST.test(pass.finishedPost.digest))
  )
    return false;
  // A withdrawn pass's accepting turn, saved reason and accepted reply
  // digest, kept only on that phase, which never has a posting.
  if (Object.hasOwn(pass, "withdrawal") !== (pass.phase === "withdrawn"))
    return false;
  if (pass.phase === "withdrawn")
    return (
      hasFields(pass.withdrawal, ["turn", "reason", "digest"]) &&
      typeof pass.withdrawal.turn === "string" &&
      UUID.test(pass.withdrawal.turn) &&
      validReason(pass.withdrawal.reason) &&
      typeof pass.withdrawal.digest === "string" &&
      DIGEST.test(pass.withdrawal.digest) &&
      pass.pending === null &&
      !Object.hasOwn(pass, "finishedPost")
    );
  if (pass.phase === "recheck")
    return (
      pass.pending === pass.rounds.length + 1 && pass.pending <= MAX_ROUNDS
    );
  return (
    pass.pending === null &&
    (pass.phase === "exhausted" || pass.rounds.length > 0)
  );
}

const validFact = (fact) =>
  typeof fact === "string" && fact !== "" && fact.length <= MAX_FACT;

// What is wrong with a withdraw reason, or null for one nonblank line of at
// most MAX_FACT characters once trimmed. Parsing and state loading share it.
function reasonProblem(reason) {
  if (LINE_BREAK.test(reason))
    return "The `Withdraw reason:` value must be one line.";
  const trimmed = reason.trim();
  if (!trimmed) return "The `Withdraw reason:` line is empty.";
  if (trimmed.length > MAX_FACT)
    return `The \`Withdraw reason:\` line has ${trimmed.length} characters after its label. Shorten it to ${MAX_FACT} or fewer.`;
  return null;
}

// A saved reason was trimmed when parsed, so it must still be trimmed.
const validReason = (reason) =>
  typeof reason === "string" &&
  reason === reason.trim() &&
  reasonProblem(reason) === null;

const hasFields = (value, fields) =>
  isRecord(value) &&
  Object.keys(value).length === fields.length &&
  fields.every((field) => Object.hasOwn(value, field));

// A one-based pass number of a stored question whose pass was posted.
function isPosted(questions, key, pass) {
  const record =
    typeof key === "string" && Object.hasOwn(questions, key)
      ? questions[key]
      : null;
  return (
    record !== null &&
    Number.isInteger(pass) &&
    pass >= 1 &&
    pass <= record.passes.length &&
    record.passes[pass - 1].phase === "done"
  );
}

const ASK_FIELDS = [
  "id",
  "key",
  "basePass",
  "baseLetter",
  "kind",
  "outcome",
  "fact",
];

// A manual ask. The pending one also carries the turn that bound it, and its
// outcome is null until a changed reply starts the re-draft's pass. A
// completed changed ask names the pass and letter it posted.
function validAsk(questions, ask, pending) {
  const changed = ask?.outcome === "changed";
  const fields = [
    ...ASK_FIELDS,
    ...(pending ? ["turn"] : changed ? ["finalPass", "finalLetter"] : []),
  ];
  if (
    !hasFields(ask, fields) ||
    typeof ask.id !== "string" ||
    !ASK_ID.test(ask.id) ||
    !isPosted(questions, ask.key, ask.basePass) ||
    !validLetter(ask.baseLetter) ||
    !["first", "repeat"].includes(ask.kind)
  )
    return false;
  if (pending)
    return (
      typeof ask.turn === "string" &&
      UUID.test(ask.turn) &&
      (ask.outcome === null
        ? ask.fact === null
        : changed &&
          validFact(ask.fact) &&
          questions[ask.key].passes.length > ask.basePass)
    );
  if (!MANUAL_OUTCOMES.includes(ask.outcome)) return false;
  if (ask.outcome === "unfinished")
    return ask.fact === null || validFact(ask.fact);
  if (!(changed || ask.outcome === "improved")) return ask.fact === null;
  if (!validFact(ask.fact)) return false;
  return (
    !changed ||
    (ask.finalPass > ask.basePass &&
      isPosted(questions, ask.key, ask.finalPass) &&
      validLetter(ask.finalLetter))
  );
}

// The manual-check fields, each optional so older v1 state still loads.
function validManual(state) {
  const { questions } = state;
  const { lastPosted = null, manualPending = null, manualAsks = [] } = state;
  return (
    (lastPosted === null ||
      (hasFields(lastPosted, ["key", "pass"]) &&
        isPosted(questions, lastPosted.key, lastPosted.pass))) &&
    (manualPending === null || validAsk(questions, manualPending, true)) &&
    Array.isArray(manualAsks) &&
    manualAsks.every((ask) => validAsk(questions, ask, false))
  );
}

// Every stored question identity, path field and pass, and their relations:
// a key names its record's grill and number, the draft path is the one those
// derive, only a record's last pass may be pending and at most one question
// is pending. The turn, current grill, cached decision and manual-check
// records are checked too.
function validRegistry(state) {
  const { questions, turn, last } = state;
  if (!isRecord(questions)) return false;
  let pending = 0;
  for (const [key, record] of Object.entries(questions)) {
    const parts = QUESTION_KEY.exec(key);
    if (!parts || !isRecord(record)) return false;
    const number = Number(parts[2]);
    if (
      record.grill !== parts[1] ||
      record.number !== number ||
      record.draft !== draftRel(state.session, record.grill, number) ||
      !Array.isArray(record.passes) ||
      record.passes.length === 0 ||
      !record.passes.every((pass, index) => validPass(pass, number, index)) ||
      record.passes.slice(0, -1).some(isPending)
    )
      return false;
    if (isPending(record.passes.at(-1))) pending += 1;
  }
  const isHolder = (holder) =>
    holder === null || holder === TURN || Object.hasOwn(questions, holder);
  return (
    pending <= 1 &&
    validManual(state) &&
    (state.grill === null ||
      (typeof state.grill === "string" && UUID.test(state.grill))) &&
    (turn === null ||
      (isRecord(turn) &&
        typeof turn.token === "string" &&
        UUID.test(turn.token) &&
        isCount(turn.blocks, MAX_BLOCKS) &&
        INITIAL_CHECKS.includes(turn.initial) &&
        (turn.bound === null || Object.hasOwn(questions, turn.bound)))) &&
    (last === null ||
      (isRecord(last) &&
        typeof last.key === "string" &&
        DIGEST.test(last.key) &&
        isHolder(last.holder) &&
        typeof last.correction === "boolean" &&
        (last.slip === undefined ||
          (typeof last.slip === "string" &&
            Object.hasOwn(SLIP_NOTICES, last.slip))) &&
        (last.decision === null ||
          (isRecord(last.decision) &&
            Object.entries(last.decision).every(
              ([field, value]) =>
                ["decision", "reason", "systemMessage"].includes(field) &&
                typeof value === "string"
            )))))
  );
}

function findPending(state) {
  for (const [key, record] of Object.entries(state.questions)) {
    const pass = record.passes.at(-1);
    if (pass.phase === "recheck" || pass.phase === "post")
      return { key, record, pass, index: record.passes.length - 1 };
  }
  return null;
}

const holderFor = (state, key) =>
  key === TURN ? state.turn : state.questions[key]?.passes.at(-1);

const roundName = (number, index, round) =>
  index === 0
    ? `q${number}.r${round}.md`
    : `q${number}.p${index + 1}.r${round}.md`;

const capped = (pass) =>
  pass.rounds.length === MAX_ROUNDS && pass.rounds.at(-1).changed;

function list(numbers) {
  return numbers.length === 1
    ? `${numbers[0]}`
    : `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}

// The sentences that may end a capped summary, the preferred one first. The
// actual sequence always fits; "alternated" fits only when every round
// switched between the same two options.
function capSentences(pass) {
  const letters = [pass.initial, ...pass.rounds.map((r) => r.to)];
  const distinct = [...new Set(letters)];
  const sequence = `${MAX_ROUNDS} rounds did not settle: ${letters
    .map((letter) => `(${letter})`)
    .join(" → ")}.`;
  return distinct.length === 2 && pass.rounds.every((r) => r.from !== r.to)
    ? [
        `${MAX_ROUNDS} rounds did not settle; it alternated between (${distinct[0]}) and (${distinct[1]}).`,
        sequence,
      ]
    : [sequence];
}

// The summary the posted question carries under its header: a status line
// with the round count, each changed round's options, the held rounds and any
// cap sentence, then one paragraph per changed round's fact, in round order.
// A re-drafted block with any generated summary for `pass` removed, so a copy
// of the posted question doesn't count as a re-draft.
function withoutSummary(block, pass) {
  return comparable(block, summaryParagraphs(pass)) ?? normalized(block);
}

function summaryParagraphs(pass) {
  const n = pass.rounds.length;
  const changed = pass.rounds.filter((round) => round.changed);
  const held = pass.rounds.filter((round) => !round.changed);
  const status = [
    `Double-check: ${n} round${n === 1 ? "" : "s"}.`,
    ...changed.map(
      (round) => `Round ${round.round} changed (${round.from}) → (${round.to}).`
    ),
    ...(held.length
      ? [
          `Round${held.length === 1 ? "" : "s"} ${list(
            held.map((round) => round.round)
          )} held.`,
        ]
      : []),
    ...(capped(pass) ? [capSentences(pass)[0]] : []),
  ].join(" ");
  return [
    status,
    ...changed.map(
      (round) => `Round ${round.round}: ${round.fact.replace(/\.$/, "")}.`
    ),
  ];
}

const ledgerRel = (record) => record.draft.replace(/\.md$/, ".checks.md");

const ledgerHeading = (pass, index, round) =>
  `## Grill checks: ${pass.turn} p${index + 1} r${round}`;

// The lessons' two challenge sentences: what to check, before the rewrite,
// and how to record it, after the rewrite. When the lessons didn't load, the
// first names the repair and the second is empty.
function checklistSteps(ctx, record, pass, index, round) {
  const { checklist } = ctx;
  if (!checklist.ids)
    return [
      `The double-check lessons didn't load: ${checklist.problem} Repair them at ${checklist.display}; until they load, no round can pass.`,
      "",
    ];
  const withLessons = checklist.kinds.filter((kind) => kind.lessons.length);
  const lessons = withLessons.length
    ? `, and under each kind you mark \`applies\`, one line for each of its lessons: ${withLessons.map((kind) => `${kind.id}: ${kind.lessons.join(", ")}`).join("; ")}`
    : ". No kind has lessons yet";
  return [
    `Check each claim against the double-check lessons at ${checklist.display}: each claim kind's check is in its kind file, and a kind that applies also runs each of its lessons.`,
    `After the rewrite, append this round's section to ${ledgerRel(record)}, after any earlier sections: the heading \`${ledgerHeading(pass, index, round)}\`, then \`Draft SHA256: <SHA-256 of the rewritten draft's bytes>\` and \`Checklist SHA256: ${checklist.sha}\`, the one digest of the index and every kind file, then one \`- <id>: applies | <evidence>\` or \`- <id>: doesn't apply | <reason>\` line for each claim kind, ${checklist.kinds.map((kind) => kind.id).join(", ")}${lessons}.`,
  ];
}

function challenge(ctx, record, pass, index, round) {
  const rel = record.draft;
  const [check, ledger] = checklistSteps(ctx, record, pass, index, round);
  return [
    CHALLENGE,
    ...(round === 1 && pass.worth ? [WORTH] : []),
    [
      `Grill double-check round ${round} of up to ${MAX_ROUNDS} for ${rel}. Recheck the whole recommendation against the file's previous version: the option, its scope, any batching and whether to build anything at all.`,
      check,
      `Rewrite the complete question block in ${rel}: header, options, recommendation and closing ask, with no Double-check line. Don't post the question yet.`,
      ledger,
      `Then reply with \`Grill round: ${rel} r${round}\` on its own line; when the whole recommendation changed, exactly one \`Change fact: <the deciding fact, with its checked evidence or marked unverified>\` line; and end with exactly \`Recommendation changed: yes\` or \`Recommendation changed: no\`. The fact becomes its own paragraph under the Double-check status line, which already names the options, so don't open it with a restatement such as \`Changed (A) to (B)\`.`,
    ]
      .filter(Boolean)
      .join(" "),
  ].join("\n\n");
}

const LEDGER_ITEM = /^- ([^:\s]*): (.*?) \| ?(.*)$/;
const APPLICABILITY = ["applies", "doesn't apply"];
const MANUAL_SECTION = "## Manual check:";

const manualHeading = (ask) => `${MANUAL_SECTION} ${ask.id}`;

// The ledger's lines, or a problem sentence. The ledger is read like a draft:
// a plain, singly linked file under 64 KiB. `heading` starts the section this
// reply must add, so an oversized ledger's repair keeps the sections before it.
function readLedger(ctx, record, heading) {
  const rel = ledgerRel(record);
  const dir = path.join(ctx.grillRoot, `${ctx.session}-${record.grill}`);
  const file = path.join(dir, path.basename(rel));
  let bytes;
  try {
    bytes = isPlainDir(dir) ? readPlain(file, MAX_DRAFT) : undefined;
  } catch (error) {
    return {
      problem:
        error.message === "too large"
          ? oversizedLedger(file, rel, heading)
          : `${rel} must be a plain file under 64 KiB, not a symlink or a hard link.`,
    };
  }
  if (bytes === undefined) return { problem: `${rel} doesn't exist.` };
  return { lines: bytes.toString("utf8").split(/\r?\n/) };
}

// The repair for a ledger over its 64 KiB limit. The sections before the
// first `heading` line are earlier, accepted checks and stay as they are; only
// the new section may shrink. When the earlier sections leave no room, the
// check is blocked. When the file has no `heading` line, nothing in it shows
// which rows this round wrote, so the repair names no section. A file past the
// scan limit with no `heading` line in it counts as full. Lines end in LF or
// CRLF, as readLedger splits them.
function oversizedLedger(file, rel, heading) {
  let head = Buffer.alloc(0);
  let whole = false;
  let fd;
  try {
    fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    const buffer = Buffer.alloc(MAX_LEDGER_SCAN + 1);
    head = buffer.subarray(0, fs.readSync(fd, buffer, 0, buffer.length, 0));
    whole = head.length <= MAX_LEDGER_SCAN;
  } catch {
    // Report it as full.
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
  // Latin-1 keeps one character per byte, so offsets are byte counts.
  const found = scanHeadings(head.toString("latin1"), heading);
  if (!found && whole)
    return `${rel} is over its 64 KiB limit and has no \`${heading}\` section. Never change or delete a section an earlier round or manual check wrote. Correct the heading of the rows you wrote this round, or remove only those rows, then write this round's section under \`${heading}\`. If the earlier sections already fill the limit, report this double-check as blocked by the ledger limit.`;
  const room = found ? MAX_DRAFT - found.start - found.length : 0;
  if (room <= 0)
    return `The content of ${rel} before a \`${heading}\` section already fills its 64 KiB limit, so this check can't be recorded. Don't delete or rewrite the earlier sections; report this double-check as blocked by the ledger limit.`;
  return `${rel} is over its 64 KiB limit. Keep everything before the first \`${heading}\` line as it is, and rewrite from that line on as one shorter section of at most ${room} bytes after the heading line.`;
}

// The first `heading` line in `text` that ends in LF or CRLF, with its offset
// and its length with the line break, or null when there is none. Trailing
// spaces don't count, as the ledger readers trim them.
function scanHeadings(text, heading) {
  for (let start = 0; start < text.length;) {
    const end = text.indexOf("\n", start);
    if (end < 0) break;
    if (text.slice(start, end).trimEnd() === heading)
      return { start, length: end + 1 - start };
    start = end + 1;
  }
  return null;
}

// The nonblank lines of the section whose heading is at `start`, up to the
// next `## ` heading.
function sectionBody(lines, start) {
  const next = lines.findIndex(
    (line, i) => i > start && line.startsWith("## ")
  );
  return lines
    .slice(start + 1, next < 0 ? lines.length : next)
    .map((line) => line.trimEnd())
    .filter(Boolean);
}

// What is wrong with one check line, or null. `ids` is the loaded kind and
// lesson IDs, or null to accept any well-formed ID. `seen` maps each ID named
// so far in the section to its applicability.
function rowProblem(rel, line, ids, seen) {
  const item = LEDGER_ITEM.exec(line);
  if (!item)
    return `${rel} has a line that isn't \`- <id>: applies | <evidence>\` or \`- <id>: doesn't apply | <reason>\`: \`${line}\`.`;
  const [, id, applicability, text] = item;
  if (ids ? !ids.includes(id) : !CHECKLIST_ID.test(id))
    return `${rel} names \`${id}\`, which isn't a claim kind or lesson ID.${ids ? ` The IDs are ${ids.join(", ")}.` : ""}`;
  if (seen.has(id)) return `${rel} names \`${id}\` more than once.`;
  seen.set(id, applicability);
  if (!APPLICABILITY.includes(applicability))
    return `${rel} gives \`${id}\` the applicability \`${applicability}\`; write exactly \`applies\` or \`doesn't apply\`.`;
  if (!text.trim())
    return `${rel} gives \`${id}\` no ${applicability === "applies" ? "evidence" : "reason"} after the \`|\`.`;
  return null;
}

// What is wrong with the last automatic section of the question's ledger for
// this round, or null. Lessons that didn't load are always a problem. Only the
// last section counts; earlier ones are history, and `## Manual check:`
// sections after it are skipped. Every row must be valid before coverage
// counts: each claim kind once, and each lesson of a kind marked `applies`
// once. A kind marked `doesn't apply` may leave its lessons out.
function ledgerProblem(ctx, record, pass, index, round, draftBytes) {
  const { checklist } = ctx;
  if (!checklist.ids) return "";
  const rel = ledgerRel(record);
  const want = ledgerHeading(pass, index, round);
  const { lines, problem } = readLedger(ctx, record, want);
  if (problem) return problem;
  const start = lines.findLastIndex(
    (line) => line.startsWith("## ") && !line.startsWith(MANUAL_SECTION)
  );
  if (start < 0 || !lines[start].startsWith("## Grill checks:"))
    return `${rel} doesn't end with a \`## Grill checks:\` section.`;
  const heading = lines[start].trimEnd();
  if (heading !== want)
    return `${rel}'s last section is \`${heading}\`, not \`${want}\` for this round.`;
  const body = sectionBody(lines, start);
  const draftSha = /^Draft SHA256: (\S+)$/.exec(body[0] ?? "")?.[1];
  if (draftSha !== digest(draftBytes))
    return `${rel}'s last section doesn't start with \`Draft SHA256: ${digest(draftBytes)}\`, the digest of ${record.draft} as it is now. Write the ledger after the last edit to the draft.`;
  const checklistSha = /^Checklist SHA256: (\S+)$/.exec(body[1] ?? "")?.[1];
  if (checklistSha !== checklist.sha)
    return `${rel}'s last section doesn't have \`Checklist SHA256: ${checklist.sha}\` on its second line, the digest of ${checklist.display} and its kind files as they are now. Append a new \`${want}\` section with that digest after the earlier sections, and leave them as they are.`;
  const seen = new Map();
  for (const line of body.slice(2)) {
    const row = rowProblem(rel, line, checklist.ids, seen);
    if (row) return row;
  }
  const missingKinds = checklist.kinds
    .map((kind) => kind.id)
    .filter((id) => !seen.has(id));
  if (missingKinds.length)
    return `${rel}'s last section doesn't name ${missingKinds.join(", ")}. List every claim kind exactly once.`;
  const missingLessons = checklist.kinds
    .filter((kind) => seen.get(kind.id) === "applies")
    .flatMap((kind) =>
      kind.lessons
        .filter((id) => !seen.has(id))
        .map((id) => `${id} (a lesson of ${kind.id})`)
    );
  if (missingLessons.length)
    return `${rel}'s last section doesn't name ${missingLessons.join(", ")}. List each lesson of a kind marked \`applies\` exactly once, marked \`applies\` or \`doesn't apply\` on its own.`;
  return null;
}

// What is wrong with the manual ask's section of the question's ledger, or
// null. The last section headed with the ask's ID counts. It may have no
// lines, when nothing new needed checking; each line it has follows the round
// grammar.
function manualLedgerProblem(ctx, record, ask) {
  const rel = ledgerRel(record);
  const heading = manualHeading(ask);
  const { lines, problem } = readLedger(ctx, record, heading);
  if (problem) return problem;
  const start = lines.findLastIndex((line) => line.trimEnd() === heading);
  if (start < 0)
    return `${rel} has no \`${heading}\` section for this manual check.`;
  const seen = new Map();
  for (const line of sectionBody(lines, start)) {
    const row = rowProblem(rel, line, ctx.checklist.ids ?? null, seen);
    if (row) return row;
  }
  return null;
}

const reportAdvice = (rel, round) =>
  `Then reply with \`Grill round: ${rel} r${round}\` on its own line, exactly one \`Change fact: <fact>\` line if the whole recommendation changed, without restating the options, and end with exactly \`Recommendation changed: yes\` or \`Recommendation changed: no\`. Don't post the question yet.`;

// A `Change fact:` line's value, trimmed. Every reader uses this grammar.
const factOf = (line) => line.slice("Change fact:".length).trim();

// The pending changed manual ask that posting `key` completes, or null.
function changedAsk(state, key) {
  const ask = state.manualPending;
  return ask?.outcome === "changed" && ask.key === key ? ask : null;
}

// The verdict a changed manual ask's posting shows above the question: the
// posted letter, then the letter the re-draft's rounds settled on.
const changedVerdict = (ask, pass) =>
  `(${ask.baseLetter}) → (${pass.rounds.at(-1).to})`;

// Whether a visible line before the posting reply's first question header
// starts with `verdict`. Quoted, fenced and in-question copies don't count.
function showsVerdict(text, verdict) {
  for (const line of visibleLines(text)) {
    if (HEADER.test(line)) return false;
    if (line.trim().startsWith(verdict)) return true;
  }
  return false;
}

function postAdvice(state, key, record, pass) {
  const paragraphs = summaryParagraphs(pass);
  const facts = paragraphs.length > 1;
  const ask = changedAsk(state, key);
  return [
    `Double-check finished for ${record.draft} after ${pass.rounds.length} round${pass.rounds.length === 1 ? "" : "s"}. Post the question from that file now, unchanged, as your reply's question block. Put the reply's opening, such as the initial response and gap check, above the question.${
      ask
        ? ` This posting completes the manual double-check of Question ${record.number}: above the question, start the answer with the verdict line \`${changedVerdict(ask, pass)}\`, then give the checks you ran and the corrected fact.`
        : ""
    } ${
      facts
        ? "Put the Double-check line in its own paragraph immediately below the bold question header, then each Round paragraph in its own paragraph in this order, with a blank line before and after each:"
        : "Put this line in its own paragraph immediately below the bold question header, with a blank line before and after it:"
    }`,
    ...paragraphs,
    facts
      ? "Copy the Double-check line and the Round paragraphs exactly; the question's context follows them. Leave out the Grill round, Change fact and Recommendation changed lines."
      : "Copy the Double-check line exactly. Leave out the Grill round, Change fact and Recommendation changed lines.",
  ].join("\n\n");
}

const markerAdvice = (session) =>
  `The reply's last line names a grill draft, but not in the exact form. Write the question block to the draft file, then end the reply with exactly \`Grill draft: zlocal/artifacts/grill/${session}-<grill-uuid>/q<N>.md\`, where <grill-uuid> is a lowercase UUID and N is the question's number.`;

const draftProblem = (rel, number) =>
  `${rel} must be a plain file under 64 KiB holding exactly one grill question block for Question ${number}: its bold \`Question ${number} of\` header, options, \`**My recommendation: (X).**\` line and closing ask, with no Double-check or control lines.`;

function readDraft(ctx, record) {
  const dir = path.join(ctx.grillRoot, `${ctx.session}-${record.grill}`);
  const problem = { problem: draftProblem(record.draft, record.number) };
  if (!isPlainDir(dir)) return problem;
  let bytes;
  try {
    bytes = readPlain(path.join(dir, `q${record.number}.md`), MAX_DRAFT);
  } catch {
    return problem;
  }
  if (!bytes) return problem;
  const text = bytes.toString("utf8");
  const blocks = questionBlocks(text);
  const [first] = blocks;
  if (
    blocks.length !== 1 ||
    !first.recommendation ||
    first.number !== record.number ||
    first.summaryCount > 0 ||
    visibleLines(text).some((line) => CONTROL.test(line.trim()))
  )
    return problem;
  const needsReview = ctx.unreviewed
    ? ctx.unreviewed(first.block).length > 0
    : visibleLines(first.block).some((line) => isMarked(line.trim()));
  if (needsReview)
    return {
      problem: `${record.draft} contains a marked suggestion item. Take each one out of the question block. An \`Offer:\` item belongs only in agent-sdlc's closing report: remove it from the draft and keep it for review at closeout. Move \`Add:\`, \`Suggested FP xhigh (architecture):\` and \`FP <level> (<label>), proposed:\` items to the gap check in the initial response, which goes above the question in the reply that posts it. Keep the question block to its header, context, options, recommendation and closing ask, with no marked suggestions.`,
    };
  if (first.contextHasList)
    return {
      problem: `${record.draft} uses a list in the double-check explanation before the answer options. Rewrite that explanation as paragraphs. Bold, italics and other inline emphasis are allowed. Keep the answer options as a list.`,
    };
  return { bytes, question: first, dir };
}

// The marker on the reply's last line: null, "invalid" or its parts.
function draftMarker(text, session) {
  const line = lastLine(text);
  if (!line.includes("Grill draft:")) return null;
  const rel = /^Grill draft: (\S+)$/.exec(line)?.[1];
  const parts = rel && DRAFT_PATH.exec(rel);
  if (!parts || parts[1] !== session) return "invalid";
  return { rel, grill: parts[2], number: Number(parts[3]) };
}

/**
 * The reply's withdraw request, or null when no visible line starts with a
 * withdraw label, so fenced and quoted examples stay inert. A valid request
 * is exactly two nonblank lines, `Grill withdraw: <draft path>` and then
 * `Withdraw reason: <reason>`. The result always carries what the visible
 * labelled lines name: `rel`, `grill` and `number` when every withdraw line
 * names the same draft of this session, `reason` when the one reason line is
 * valid, and `extra` when it has nonblank lines beyond one per withdraw label
 * present, which counts as a draft slip. `problem` is the first thing wrong,
 * never quoting the reason.
 */
function parseWithdraw(text, session) {
  const raw = text.split(/\r?\n/);
  const visible = visibleLines(text).map((line) => line.trim());
  const at = (label) =>
    visible.flatMap((line, i) => (line.startsWith(label) ? [i] : []));
  const named = at("Grill withdraw:");
  const said = at("Withdraw reason:");
  if (named.length === 0 && said.length === 0) return null;
  const nonblank = raw.flatMap((line, i) => (line.trim() ? [i] : []));
  // A slip is text beyond one line per label present, so a doubled label
  // or other text slips, while a reordered reply or a missing line only
  // fails the exact-form check below.
  const labels = (named.length > 0 ? 1 : 0) + (said.length > 0 ? 1 : 0);
  const result = { problem: null, extra: nonblank.length > labels };
  const malformed =
    nonblank.length !== 2 ||
    named.length !== 1 ||
    said.length !== 1 ||
    nonblank[0] !== named[0] ||
    nonblank[1] !== said[0];
  // Lines that name no path don't block attribution; two paths do.
  const rels = new Set(
    named
      .map((i) => /^Grill withdraw: (\S+)$/.exec(visible[i])?.[1])
      .filter(Boolean)
  );
  const [rel] = rels;
  const parts = rels.size === 1 && rel && DRAFT_PATH.exec(rel);
  if (parts && parts[1] === session)
    Object.assign(result, { rel, grill: parts[2], number: Number(parts[3]) });
  let reasonFault = null;
  if (said.length === 1) {
    const line = raw[said[0]];
    const rest = line.slice(
      line.indexOf("Withdraw reason:") + "Withdraw reason:".length
    );
    reasonFault = reasonProblem(rest);
    if (!reasonFault) result.reason = rest.trim();
  }
  if (malformed)
    result.problem =
      "A withdraw reply holds exactly two lines, `Grill withdraw: <draft path>` and then `Withdraw reason: <the user's words that answered it>`, with no other text.";
  else if (!result.rel)
    result.problem = `The \`Grill withdraw:\` line doesn't name a draft in the exact form \`zlocal/artifacts/grill/${session}-<grill-uuid>/q<N>.md\`.`;
  else result.problem = reasonFault;
  return result;
}

const withdrawKey = (w) => (w?.grill ? `${w.grill}:${w.number}` : null);

function parseReport(text, rel, round) {
  const lines = visibleLines(text)
    .map((line) => line.trim())
    .filter(Boolean);
  const named = lines.filter((line) => line.startsWith("Grill round:"));
  const facts = lines.filter((line) => line.startsWith("Change fact:"));
  const reports = lines.filter((line) =>
    line.startsWith("Recommendation changed:")
  );
  const end = /^Recommendation changed: (yes|no)$/.exec(lines.at(-1) ?? "");
  if (named.length !== 1 || named[0] !== `Grill round: ${rel} r${round}`)
    return {
      problem: `This reply doesn't report double-check round ${round} for ${rel}.`,
    };
  if (reports.length !== 1 || !end)
    return {
      problem: "The reply doesn't end with exactly one self-report line.",
    };
  const changed = end[1] === "yes";
  const fact = facts[0] && factOf(facts[0]);
  if (changed ? facts.length !== 1 || !fact : facts.length !== 0)
    return {
      problem: changed
        ? "A changed recommendation needs exactly one Change fact line."
        : "A held recommendation takes no Change fact line.",
    };
  return { changed, fact: changed ? fact.slice(0, MAX_FACT) : null };
}

// suggestion-stop's decision on this reply at a boundary, as if it were the
// first Stop, so its own `stop_hook_active` pass doesn't skip it.
function suggestionBlock(ctx) {
  if (!ctx.decide) {
    ctx.unchecked = true;
    return null;
  }
  const result = ctx.decide({ ...ctx.payload, stop_hook_active: false });
  return result?.decision === "block" ? result : null;
}

function charge(ctx, key, decision) {
  const holder = holderFor(ctx.state, key);
  if (holder.blocks >= MAX_BLOCKS) return exhaust(ctx, key, holder);
  holder.blocks += 1;
  return { holder: key, decision };
}

// Ends a question's loop and lets the reply pass with `message`. The final
// suggestion check still runs once if it hasn't.
function exhaust(ctx, key, holder, reason) {
  if (key === TURN)
    return {
      holder: key,
      decision: note(
        `this turn used its ${MAX_BLOCKS} grill blocks, so the reply passes unchecked.`
      ),
    };
  holder.phase = "exhausted";
  holder.pending = null;
  const record = ctx.state.questions[key];
  const message =
    reason ??
    `the double-check for ${record.draft} used its ${MAX_BLOCKS} blocks, so the reply passes without a finished double-check.`;
  // The pass ends here either way, so a posting the final suggestion check
  // blocks is recorded too and its corrected repost can pass.
  finishPost(ctx, holder, postedBlock(ctx.text, record));
  if (!holder.corrections.final) {
    const correction = suggestionBlock(ctx);
    if (correction) {
      holder.corrections.final = true;
      return {
        holder: key,
        decision: withNote(correction, message),
        correction: true,
      };
    }
  }
  return { holder: key, decision: note(message) };
}

// The question block of a reply that posts `record`'s question, or null. A
// block runs to the reply's end, so a trailing draft, round or manual verdict
// line still sits inside it; the reply is a posting only when it ends the way
// postProblem requires and not on an exact manual verdict. A closing ask such
// as `Manual check: A, B, or something else?` is not a verdict.
function postedBlock(text, record) {
  const blocks = questionBlocks(text);
  return blocks.length === 1 &&
    blocks[0].number === record.number &&
    blocks[0].recommendation &&
    !endsOnControl(text) &&
    !MANUAL_LINE.test(lastLine(text))
    ? blocks[0].block
    : null;
}

// Records an ended pass's posted block, or nothing when `posted` is null, so a
// resent copy of it in this turn passes.
function finishPost(ctx, pass, posted) {
  if (posted !== null)
    pass.finishedPost = { turn: ctx.state.turn.token, digest: digest(posted) };
}

// Whether Question `question.number` ended its double-check in a way that
// lets this block pass: its pass bound in this turn, or this turn accepted a
// posting of exactly this block.
function finishedThisTurn(state, question) {
  return Object.values(state.questions).some((record) => {
    const pass = record.passes.at(-1);
    return (
      record.number === question.number &&
      (pass.phase === "done" || pass.phase === "exhausted") &&
      (pass.turn === state.turn.token ||
        (pass.finishedPost?.turn === state.turn.token &&
          pass.finishedPost.digest === digest(question.block)))
    );
  });
}

function bind(ctx, marker) {
  const { state } = ctx;
  const { turn } = state;
  const key = `${marker.grill}:${marker.number}`;
  const record = state.questions[key];
  const last = record?.passes.at(-1);
  // A pass withdrawn in this turn leaves its number free to draft again.
  if (last && last.phase !== "withdrawn" && last.turn === turn.token)
    return charge(
      ctx,
      key,
      block(
        `Question ${marker.number} finished its double-check in this turn. Post it from ${marker.rel} with its Double-check summary instead of ending with the draft marker.`
      )
    );
  if (turn.bound)
    return charge(
      ctx,
      TURN,
      block(
        `This turn already ran a double-check for ${state.questions[turn.bound].draft}. Post that question; start another question or grill on the next user turn.`
      )
    );
  const target = {
    draft: draftRel(ctx.session, marker.grill, marker.number),
    number: marker.number,
    grill: marker.grill,
  };
  const draft = readDraft(ctx, target);
  if (draft.problem)
    return charge(
      ctx,
      TURN,
      block(
        `${draft.problem} Then end the reply with exactly \`Grill draft: ${marker.rel}\`.`
      )
    );
  if (!turn.initial) {
    const correction = suggestionBlock(ctx);
    if (correction && ctx.payload.stop_hook_active !== true) {
      // The separately registered suggestion hook blocks this reply itself.
      turn.initial = "deferred";
      return { holder: TURN, decision: null };
    }
    turn.initial = correction ? "emitted" : "clean";
    if (correction)
      return { holder: TURN, decision: correction, correction: true };
  }
  const passes = record?.passes ?? [];
  // A changed ask whose re-draft pass ended unposted can't finish on a fresh
  // pass, so that pass doesn't owe its verdict.
  const stale = changedAsk(state, key);
  if (stale) {
    state.manualAsks.push(completed(stale, "unfinished"));
    state.manualPending = null;
  }
  // A pass drafted after a withdrawal in this turn keeps the blocks spent.
  const spent = Object.values(state.questions)
    .flatMap((question) => question.passes)
    .filter((done) => done.withdrawal?.turn === turn.token)
    .map((done) => done.blocks);
  const pass = {
    turn: turn.token,
    phase: "recheck",
    pending: 1,
    blocks: Math.max(turn.blocks, ...spent),
    rounds: [],
    initial: draft.question.recommendation.letter,
    settledBlock: draft.question.block,
    draftDigest: digest(draft.bytes),
    worth: marker.number === 1 && passes.length === 0,
    corrections: { initial: turn.initial, final: false },
  };
  state.questions[key] = { ...target, passes: [...passes, pass] };
  state.grill = marker.grill;
  turn.bound = key;
  return charge(
    ctx,
    key,
    block(challenge(ctx, state.questions[key], pass, passes.length, 1))
  );
}

// The final suggestion check that passes withdrawn in this turn still owe,
// run once on a plain handoff: a reply with no question block and no draft or
// round control line. Every owed pass is marked before the check runs, so it
// runs once and outside the block budget.
function handoffCheck(ctx, all) {
  const { state, text } = ctx;
  if (
    all.length > 0 ||
    visibleLines(text).some((line) => {
      const trimmed = line.trim();
      return CONTROL.test(trimmed) && !trimmed.startsWith("Double-check:");
    })
  )
    return null;
  const owed = Object.entries(state.questions).flatMap(([key, record]) =>
    record.passes
      .filter(
        (pass) =>
          pass.withdrawal?.turn === state.turn.token && !pass.corrections.final
      )
      .map((pass) => ({ key, pass }))
  );
  if (owed.length === 0) return null;
  for (const { pass } of owed) pass.corrections.final = true;
  // The separately registered suggestion hook checks a fresh Stop itself.
  // Without a checker, suggestionBlock records the unchecked diagnostic.
  if (ctx.payload.stop_hook_active !== true && ctx.decide) return null;
  const correction = suggestionBlock(ctx);
  return correction
    ? { holder: owed[0].key, decision: correction, correction: true }
    : null;
}

function start(ctx) {
  const { state, text } = ctx;
  const marker = draftMarker(text, ctx.session);
  if (marker === "invalid")
    return charge(ctx, TURN, block(markerAdvice(ctx.session)));
  if (marker) return bind(ctx, marker);
  const all = questionBlocks(text);
  const owed = handoffCheck(ctx, all);
  if (owed) return owed;
  const blocks = all.filter((b) => b.recommendation);
  if (blocks.length === 0 || blocks.every((b) => finishedThisTurn(state, b)))
    return { holder: null, decision: null };
  // A question posted without a draft goes back to be drafted. When the
  // suggestion hook also blocks this first reply, it owns the initial check.
  if (
    !state.turn.initial &&
    ctx.payload.stop_hook_active !== true &&
    suggestionBlock(ctx)
  )
    state.turn.initial = "deferred";
  const { number } = blocks[0];
  const grill = state.grill
    ? `this grill's id, ${state.grill}, or a new lowercase UUID for a new grill`
    : "a new lowercase UUID";
  return charge(
    ctx,
    TURN,
    block(
      `This reply posts grill Question ${number} without the double-check. Write only its question block (header, options, recommendation and closing ask) to zlocal/artifacts/grill/${ctx.session}-<grill-uuid>/q${number}.md, where <grill-uuid> is ${grill}. Reply with only \`Grill draft: <that path>\`; the opening, such as the initial response and gap check, goes above the question in the reply that posts it.`
    )
  );
}

function recheck(ctx, { key, record, pass, index }) {
  const round = pass.pending;
  const report = parseReport(ctx.text, record.draft, round);
  if (report.problem)
    return charge(
      ctx,
      key,
      block(`${report.problem} ${reportAdvice(record.draft, round)}`)
    );
  const draft = readDraft(ctx, record);
  if (draft.problem)
    return charge(
      ctx,
      key,
      block(`${draft.problem} ${reportAdvice(record.draft, round)}`)
    );
  const bytesDigest = digest(draft.bytes);
  if (report.changed && bytesDigest === pass.draftDigest)
    return charge(
      ctx,
      key,
      block(
        `You reported a changed recommendation, but ${record.draft} is unchanged since its last version. Write the revised question there, or report no change. ${reportAdvice(record.draft, round)}`
      )
    );
  const ledger = ledgerProblem(ctx, record, pass, index, round, draft.bytes);
  if (ledger !== null)
    return charge(
      ctx,
      key,
      block(
        [
          ledger,
          ...checklistSteps(ctx, record, pass, index, round),
          reportAdvice(record.draft, round),
        ]
          .filter(Boolean)
          .join(" ")
      )
    );
  const file = roundName(record.number, index, round);
  try {
    writeOnce(draft.dir, file, draft.bytes);
  } catch {
    pass.phase = "exhausted";
    pass.pending = null;
    return {
      holder: key,
      decision: note(
        `the round file for ${record.draft} conflicts with an existing one, so the double-check stopped.`
      ),
    };
  }
  pass.rounds.push({
    round,
    changed: report.changed,
    from: pass.rounds.at(-1)?.to ?? pass.initial,
    to: draft.question.recommendation.letter,
    fact: report.fact,
    file,
  });
  pass.settledBlock = draft.question.block;
  pass.draftDigest = bytesDigest;
  if (report.changed && round < MAX_ROUNDS) {
    pass.pending = round + 1;
    return charge(
      ctx,
      key,
      block(challenge(ctx, record, pass, index, round + 1))
    );
  }
  pass.phase = "post";
  pass.pending = null;
  return charge(ctx, key, block(postAdvice(ctx.state, key, record, pass)));
}

const SUMMARY_PROBLEM =
  "The Double-check summary is missing, doesn't match the recorded rounds, or isn't laid out as generated: the Double-check line in its own paragraph immediately below the bold question header, then each Round paragraph in order, with a blank line before and after each.";

// True when the posted block, its summary removed, repeats a fact paragraph
// more often than the settled block holds it.
function repeatsFact(rest, settled, facts) {
  const count = (text, fact) =>
    visibleLines(text).filter((line) => line === fact).length;
  return facts.some((fact) => count(rest, fact) > count(settled, fact));
}

// What is wrong with a posting reply: `{ changed: true }` when the posted
// question differs from the settled draft, `{ problem }`, or `{ block }`, the
// one posted question block, when nothing is.
function postProblem(text, pass) {
  if (endsOnControl(text))
    return {
      problem: "End the reply with the posted question, not a control line.",
    };
  const blocks = questionBlocks(text);
  if (blocks.length !== 1)
    return {
      problem:
        "The reply doesn't post the question as one complete question block.",
    };
  const [{ block: posted, summaryCount, contextHasList }] = blocks;
  const paragraphs = summaryParagraphs(pass);
  const facts = paragraphs.slice(1);
  // A changed question without a summary still follows the existing reopen
  // and round-cap rules. Summary formatting alone only needs a posting repair,
  // including the fact paragraphs posted without their status line.
  if (!posted.includes("Double-check:") && posted !== pass.settledBlock)
    return facts.length && comparable(posted, facts) === pass.settledBlock
      ? { problem: SUMMARY_PROBLEM }
      : { changed: true };
  const rest = summaryCount === 1 ? comparable(posted, paragraphs) : null;
  if (rest === null || repeatsFact(rest, pass.settledBlock, facts))
    return { problem: SUMMARY_PROBLEM };
  if (contextHasList || rest !== pass.settledBlock) return { changed: true };
  return { block: posted };
}

// A posted question that changes the settled block goes back to the
// draft for the next round. The pass keeps its identity, blocks, rounds and
// consumed suggestion check, so this can't buy a fresh budget. With no round
// left, the reply passes without a finished double-check.
function reopen(ctx, key, record, pass) {
  const round = pass.rounds.length + 1;
  if (round > MAX_ROUNDS)
    return exhaust(
      ctx,
      key,
      pass,
      `the posted question changes the question that ${record.draft} settled on, and its ${MAX_ROUNDS} rounds are used, so the reply passes without a finished double-check.`
    );
  pass.phase = "recheck";
  pass.pending = round;
  return charge(
    ctx,
    key,
    block(
      `The posted question changes the question block the double-check settled on in ${record.draft}, so it goes back to the draft for round ${round}. Write the complete revised question block to ${record.draft}, with no Double-check line, or keep the settled version there if you return to it. ${challenge(ctx, record, pass, record.passes.length - 1, round)}`
    )
  );
}

function post(ctx, { key, record, pass, index }) {
  const { state } = ctx;
  // A changed manual check's answer opens the reply that posts its re-draft.
  const ask = changedAsk(state, key);
  const verdict = ask && changedVerdict(ask, pass);
  // The verdict goes above the question, so check it there first: a post
  // without it gets a posting repair with the ask still pending. Only then
  // does the block comparison run, where any change, a verdict-shaped line
  // included, reopens.
  if (ask && !showsVerdict(ctx.text, verdict))
    return charge(
      ctx,
      key,
      block(
        `No line above the question starts with the manual double-check's verdict \`${verdict}\`. Put the verdict line above the question and keep the question block as settled; any change inside the block reopens the double-check. ${postAdvice(state, key, record, pass)}`
      )
    );
  const result = postProblem(ctx.text, pass);
  if (result.changed) return reopen(ctx, key, record, pass);
  if (result.problem)
    return charge(
      ctx,
      key,
      block(`${result.problem} ${postAdvice(state, key, record, pass)}`)
    );
  if (!pass.corrections.final) {
    pass.corrections.final = true;
    const correction = suggestionBlock(ctx);
    if (correction)
      return { holder: key, decision: correction, correction: true };
  }
  pass.phase = "done";
  finishPost(ctx, pass, result.block);
  state.lastPosted = { key, pass: index + 1 };
  // A changed manual check completes once, when its re-draft is posted.
  if (ask) {
    state.manualAsks.push(
      completed(ask, "changed", {
        finalPass: index + 1,
        finalLetter: pass.rounds.at(-1).to,
      })
    );
    state.manualPending = null;
  }
  return { holder: key, decision: null };
}

const withdrawAdvice = (pending) =>
  pending
    ? `To withdraw ${pending.record.draft} because the user already answered it, reply with only \`Grill withdraw: ${pending.record.draft}\` and then \`Withdraw reason: <the user's words that answered it>\`, one line of at most ${MAX_FACT} characters. Otherwise answer its pending double-check as asked.`
    : "Leave the withdraw lines out and continue the grill.";

// Charges `key` for `reason` while it has blocks left, else passes the reply
// with `reason` as a note, so a withdraw reply never exhausts a pass.
function chargeOrNote(ctx, key, reason) {
  return holderFor(ctx.state, key).blocks >= MAX_BLOCKS
    ? { holder: key, decision: note(reason) }
    : charge(ctx, key, block(reason));
}

/**
 * The Stop for a reply with a withdraw line. A copy of a withdraw reply this
 * turn already accepted changes nothing. A malformed one, one that names
 * another draft and one with nothing pending get repair advice, charged to
 * the pending question or else the turn. An accepted one ends the pending
 * pass as withdrawn, retires a changed manual ask riding it as unfinished,
 * frees the turn to draft again and blocks once with the continue
 * instruction, or passes with a note when the question's or the turn's
 * blocks are used.
 */
function withdraw(ctx, pending) {
  const { state } = ctx;
  const w = ctx.withdraw;
  const key = withdrawKey(w);
  const seen = digest(ctx.text);
  const copy =
    key &&
    state.questions[key]?.passes.some(
      (pass) =>
        pass.withdrawal?.turn === state.turn.token &&
        pass.withdrawal.digest === seen
    );
  if (copy)
    return chargeOrNote(
      ctx,
      TURN,
      `${STALE_WITHDRAW} ${
        pending
          ? `Continue the pending double-check of ${pending.record.draft}.`
          : WITHDRAWN
      }`
    );
  const problem =
    w.problem ??
    (!pending
      ? "No drafted question's double-check is pending, so there is nothing to withdraw."
      : key !== pending.key
        ? `The \`Grill withdraw:\` line names ${w.rel}, but the pending double-check is for ${pending.record.draft}.`
        : null);
  if (problem)
    return chargeOrNote(
      ctx,
      pending?.key ?? TURN,
      `${problem} ${withdrawAdvice(pending)}`
    );
  const { pass } = pending;
  const ask = changedAsk(state, key);
  if (ask) {
    state.manualAsks.push(completed(ask, "unfinished"));
    state.manualPending = null;
  }
  pass.phase = "withdrawn";
  pass.pending = null;
  pass.withdrawal = { turn: state.turn.token, reason: w.reason, digest: seen };
  state.turn.bound = null;
  if (pass.blocks >= MAX_BLOCKS || state.turn.blocks >= MAX_BLOCKS)
    return { holder: key, decision: note(WITHDRAWN_FULL) };
  return charge(ctx, key, block(WITHDRAWN));
}

// A pending ask as a completed record: without its binding turn, with its
// outcome and, for changed, the posted pass and letter.
function completed(ask, outcome, extra = {}) {
  const record = { ...ask, outcome, ...extra };
  delete record.turn;
  return record;
}

const manualAdvice = (record, ask) =>
  `Answer the manual double-check of Question ${record.number}, posted with (${ask.baseLetter}), inline as general-grill's "Answer a manual double-check" step says. Before a held, improved or changed reply, append a \`${manualHeading(ask)}\` section to ${ledgerRel(record)}, after any earlier sections, with one \`- <id>: applies | <evidence>\` or \`- <id>: doesn't apply | <reason>\` line for each check you ran, or no lines when nothing new needed checking. End the reply with \`Manual check: held\`, or with \`Change fact: <the corrected fact, with its evidence>\` and then \`Manual check: improved\`; neither reply restates the question or has a \`Grill draft:\` line. When the recommendation changes, write the revised question block to ${record.draft} and reply with only \`Change fact: <fact>\`, \`Manual check: changed\` and \`Grill draft: ${record.draft}\`, in that order; the \`(${ask.baseLetter}) → (<new letter>)\` verdict and the rest of the answer go above the question in the reply that posts it. When the prompt isn't about this grill question, put \`Manual check: not a grill question\` on the last line, or just before a final \`Grill draft:\` line.`;

// The Stop for a reply to a manual ask bound in this turn. Held and improved
// complete it inline; changed starts a pass for the re-draft and completes
// when that pass posts; the escape records it and handles the reply as any
// other. Repairs are charged to the turn.
function manualStop(ctx, ask) {
  const { state, text } = ctx;
  const record = state.questions[ask.key];
  const repair = (problem) =>
    charge(ctx, TURN, block(`${problem} ${manualAdvice(record, ask)}`));
  const lines = visibleLines(text)
    .map((line) => line.trim())
    .filter(Boolean);
  const at = lines.flatMap((line, i) =>
    line.startsWith("Manual check:") ? [i] : []
  );
  if (at.length !== 1)
    return repair(
      at.length
        ? "The reply has more than one `Manual check:` line."
        : `The user asked for a manual double-check of Question ${record.number}, and the reply has no \`Manual check:\` line.`
    );
  const [i] = at;
  const outcome = MANUAL_LINE.exec(lines[i])?.[1];
  if (!outcome)
    return repair(
      `\`${lines[i]}\` isn't \`Manual check: held\`, \`improved\`, \`changed\` or \`not a grill question\`.`
    );
  const marker = draftMarker(text, ctx.session);
  const last = i === lines.length - 1;
  const beforeMarker =
    i === lines.length - 2 && marker !== null && marker !== "invalid";
  if (outcome === "not a grill question") {
    if (!last && !beforeMarker)
      return repair(
        "Put `Manual check: not a grill question` on the reply's last line, or just before a final `Grill draft:` line."
      );
    state.manualAsks.push(completed(ask, "escaped"));
    state.manualPending = null;
    return proceed(ctx, findPending(state));
  }
  const facts = lines.filter((line) => line.startsWith("Change fact:"));
  const fact = facts[0] && factOf(facts[0]);
  const factProblem = () => {
    if (facts.length !== 1 || lines[i - 1] !== facts[0] || !fact)
      return `\`Manual check: ${outcome}\` needs exactly one nonempty \`Change fact:\` line immediately before it.`;
    if (fact.length > MAX_FACT)
      return `The \`Change fact:\` line has ${fact.length} characters after its label. Shorten it to ${MAX_FACT} or fewer, keeping the deciding fact and its evidence, and put the detail ${
        outcome === "changed"
          ? "in the answer above the question in the reply that posts it"
          : "in the answer above it"
      }.`;
    return null;
  };
  if (outcome !== "changed") {
    if (!last)
      return repair(`End the reply with \`Manual check: ${outcome}\`.`);
    if (
      questionBlocks(text).length > 0 ||
      lines.some(
        (line) => CONTROL.test(line) && !line.startsWith("Change fact:")
      )
    )
      return repair(
        `A ${outcome} manual check answers inline: leave out the question block and every \`Grill draft:\`, \`Grill round:\`, \`Recommendation changed:\` and \`Double-check:\` line. Re-draft and re-post the question only when the recommendation changed.`
      );
    const problem =
      outcome === "held"
        ? facts.length
          ? "A held manual check takes no `Change fact:` line. A corrected deciding fact or stated risk makes it `Manual check: improved`."
          : null
        : factProblem();
    if (problem) return repair(problem);
    const shown = shownAnswerProblem(lines, record, ask);
    if (shown) return repair(shown);
    const ledger = manualLedgerProblem(ctx, record, ask);
    if (ledger) return repair(ledger);
    state.manualAsks.push(
      completed({ ...ask, fact: outcome === "held" ? null : fact }, outcome)
    );
    state.manualPending = null;
    return { holder: null, decision: null };
  }
  if (
    !beforeMarker ||
    marker.grill !== record.grill ||
    marker.number !== record.number
  )
    return repair(
      `A changed manual check re-drafts Question ${record.number}: the reply ends with \`Manual check: changed\` and then \`Grill draft: ${record.draft}\`.`
    );
  const problem = factProblem();
  if (problem) return repair(problem);
  const draft = readDraft(ctx, record);
  if (draft.problem) return repair(draft.problem);
  if (
    withoutSummary(draft.question.block, record.passes[ask.basePass - 1]) ===
    record.passes[ask.basePass - 1].settledBlock
  )
    return repair(
      `${record.draft} still holds the question as posted. Write the revised question block there, or answer \`Manual check: held\` or \`improved\` inline.`
    );
  const ledger = manualLedgerProblem(ctx, record, ask);
  if (ledger) return repair(ledger);
  const before = record.passes.length;
  const result = bind(ctx, marker);
  // The ask rides the new pass's rounds and completes when it posts.
  if (state.questions[ask.key].passes.length > before) {
    ask.outcome = "changed";
    ask.fact = fact;
  }
  return result;
}

// The Stop payload's last_assistant_message is the turn's last assistant
// message, the text after its last tool call, which is also all a T3 Code
// thread shows outside its work log. A held or improved answer whose verdict
// sits before a tool call reaches the user as its closing lines alone, so the
// final message must hold the verdict and the closing ask. A changed answer's
// verdict is checked when its re-draft posts. Returns the problem, or null.
function shownAnswerProblem(lines, record, ask) {
  const letter = ask.baseLetter;
  const missing = [];
  if (!lines.some((line) => line.startsWith(`Yes, (${letter}) holds`)))
    missing.push(`the verdict line \`Yes, (${letter}) holds\``);
  if (
    !lines.some((line) =>
      line.startsWith(`Question ${record.number} stands as posted`)
    )
  )
    missing.push(
      `the closing line \`Question ${record.number} stands as posted: ...\``
    );
  if (!missing.length) return null;
  return `The reply's final message has no ${missing.join(" and no ")}. T3 Code shows only the text after the turn's last tool call and folds everything before it into the work log, so run every check and append the ledger section first, then write the whole answer, from the verdict to the \`Manual check:\` line, after your last tool call.`;
}

/**
 * Binds a manual double-check when the prompt matches MANUAL_PHRASES and the
 * current grill has a posted question. A repeated delivery of an ask that is
 * still open reuses it for the new turn. Returns the ask, or null.
 */
function bindAsk(state, prompt) {
  const posted = state.lastPosted;
  if (
    typeof prompt !== "string" ||
    MACHINE_PROMPT.test(prompt.trimStart()) ||
    !MANUAL_ASK.test(prompt) ||
    !posted ||
    state.questions[posted.key].grill !== state.grill
  )
    return null;
  const { key } = posted;
  const open = state.manualPending;
  if (
    open?.key === key &&
    (open.outcome === null || isPending(state.questions[key].passes.at(-1)))
  ) {
    open.turn = state.turn.token;
    return open;
  }
  if (findPending(state)) return null;
  if (open) state.manualAsks.push(completed(open, "unfinished"));
  // A repeat asks again about the same posted pass after it held or
  // improved; a re-post, or a change, makes the next ask a first one.
  const previous = state.manualAsks.findLast(
    (ask) =>
      ask.key === key && ["held", "improved", "changed"].includes(ask.outcome)
  );
  const repeat =
    previous?.basePass === posted.pass &&
    ["held", "improved"].includes(previous.outcome);
  const base = state.questions[key].passes[posted.pass - 1];
  state.manualPending = {
    id: digest(`${state.turn.token}\0${key}`).slice(0, 16),
    key,
    basePass: posted.pass,
    baseLetter: base.rounds.at(-1).to,
    kind: repeat ? "repeat" : "first",
    outcome: null,
    fact: null,
    turn: state.turn.token,
  };
  return state.manualPending;
}

function manualActivation(state, ask) {
  const record = state.questions[ask.key];
  const ledger = ledgerRel(record);
  return `Manual double-check: this prompt is a ${ask.kind} ask about grill Question ${record.number}, posted with (${ask.baseLetter}).${
    ask.kind === "repeat"
      ? ` Start from the checks already in ${ledger}; with nothing new, give the same answer without new checks.`
      : ""
  } Write no part of the manual answer before the turn's last tool call. ${manualAdvice(record, ask)}`;
}

// The content identities of the draft and ledger the reply concerns, read
// only from validated paths (the pending question's, else the marker's), of
// the ledger of a manual ask open in this turn, and of the lesson folder. A
// missing or unreadable file gets a fixed token.
function concernedFiles(ctx, pending) {
  const { state } = ctx;
  const marker = draftMarker(ctx.text, ctx.session);
  const target = pending
    ? pending.record
    : marker && marker !== "invalid"
      ? { grill: marker.grill, number: marker.number }
      : ctx.withdraw?.grill
        ? { grill: ctx.withdraw.grill, number: ctx.withdraw.number }
        : null;
  const ask = state.manualPending;
  const manual =
    !pending && ask?.outcome === null && ask.turn === state.turn.token
      ? state.questions[ask.key]
      : null;
  const identity = (record, name) => {
    if (!record) return "";
    const dir = path.join(ctx.grillRoot, `${ctx.session}-${record.grill}`);
    if (!isPlainDir(dir)) return "";
    try {
      const bytes = readPlain(
        path.join(dir, `q${record.number}${name}`),
        MAX_DRAFT
      );
      return bytes === undefined ? "missing" : digest(bytes);
    } catch {
      return "unreadable";
    }
  };
  return [
    identity(target, ".md"),
    identity(target, ".checks.md"),
    ctx.checklist.sha ?? `missing:${ctx.checklist.problem}`,
    identity(manual, ".checks.md"),
  ].join("\0");
}

function onStop(ctx) {
  const { state } = ctx;
  const last = state.last;
  const pending = findPending(state);
  ctx.withdraw = parseWithdraw(ctx.text, ctx.session);
  // A repeated delivery of the same reply, with the same draft, ledger and
  // lesson bytes, gets the same decision and is charged again. A reply
  // after a suggestion correction is always read anew, because an unchanged
  // reprint is a valid answer to it.
  ctx.key = digest(
    `${ctx.payload.stop_hook_active === true}\0${concernedFiles(ctx, pending)}\0${ctx.text}`
  );
  if (last?.key === ctx.key && !last.correction) {
    // A replay of the cached decision prints the cached slip's notice again
    // and records nothing. A new decision at exhaustion carries no notice.
    const holder = last.holder && holderFor(state, last.holder);
    // A replay of a withdraw reply whose holder's blocks are used passes
    // with a note and never exhausts: the capped continue note for an
    // accepted withdrawal, else the cached repair.
    const atCap =
      holder && ctx.withdraw !== null && holder.blocks >= MAX_BLOCKS;
    const outcome =
      last.decision?.decision !== "block" || !holder
        ? { holder: last.holder, decision: last.decision }
        : atCap
          ? {
              holder: last.holder,
              decision: note(
                holder.phase === "withdrawn"
                  ? WITHDRAWN_FULL
                  : last.decision.reason
              ),
            }
          : charge(ctx, last.holder, last.decision);
    if (outcome.decision === last.decision) ctx.slipKind = last.slip ?? null;
    return outcome;
  }
  // Slips are read before any handler changes the bound pass, the pending
  // round or the manual ask, and never change the handler's decision. The
  // caller adds the slip's notice to the printed result only.
  ctx.slip = observeSlip(ctx, pending);
  ctx.slipKind = ctx.slip?.entry?.kind ?? null;
  if (ctx.withdraw) return withdraw(ctx, pending);
  const ask = liveAsk(state, pending);
  return ask ? manualStop(ctx, ask) : proceed(ctx, pending);
}

// The manual ask this reply answers: open, bound in this turn, with no
// automatic pass pending.
function liveAsk(state, pending) {
  const ask = state.manualPending;
  return !pending && ask?.outcome === null && ask.turn === state.turn.token
    ? ask
    : null;
}

// A block's reason gains the notice at the end of its last paragraph; any
// other decision carries it as a system message.
const withSlip = (decision, notice) =>
  decision?.decision === "block"
    ? { ...decision, reason: `${decision.reason} ${notice}` }
    : withNote(decision, notice);

// Whether `lines`, the reply's nonblank raw lines, are exactly one of the
// draft routes' ordered control lines: the marker alone; the escape and the
// marker while a manual ask is live; or a changed answer's fact, outcome and
// marker for the asked question.
function draftClean(state, pending, lines, marker) {
  if (lines.at(-1) !== `Grill draft: ${marker.rel}`) return false;
  if (lines.length === 1) return true;
  const live = liveAsk(state, pending);
  if (lines.length === 2)
    return live !== null && lines[0] === "Manual check: not a grill question";
  const record = live && state.questions[live.key];
  return (
    lines.length === 3 &&
    live !== null &&
    record.grill === marker.grill &&
    record.number === marker.number &&
    lines[0].startsWith("Change fact:") &&
    factOf(lines[0]) !== "" &&
    lines[1] === "Manual check: changed"
  );
}

// A draft or round reply's digest, with its slip's entry, which is null for
// a clean reply; null for any other reply. A draft reply slips
// when its nonblank lines aren't one of the draft routes, and is charged to
// its pass bound or pending in this turn, else to the next pass for its key.
// A round reply for the pending recheck slips when it holds a top-level
// question block. A reply whose digest the slip file saved in this turn is a
// replay, so it gives null: a second copy of a clean manual reply would
// otherwise read as a slip once the first copy closed the ask. This reads
// state and changes nothing; the caller saves the digest and entry.
function observeSlip(ctx, pending) {
  const { state, text } = ctx;
  const { turn } = state;
  // A withdraw reply that names the pending draft is a draft reply for that
  // pass, and slips when it has text besides its withdraw lines. Any other
  // withdraw reply records nothing.
  const w = ctx.withdraw;
  const isWithdraw = w !== null && withdrawKey(w) === pending?.key;
  if (w && !isWithdraw) return null;
  const marker = draftMarker(text, ctx.session);
  const isDraft = !isWithdraw && marker !== null && marker !== "invalid";
  const isRound =
    !isWithdraw &&
    !isDraft &&
    pending?.pass.phase === "recheck" &&
    lastLine(text).startsWith("Recommendation changed:");
  if (!isWithdraw && !isDraft && !isRound) return null;
  const seen = digest(text);
  const saved = ctx.slips?.turn;
  if (saved?.token === turn.token && saved.seen.includes(seen)) return null;
  let entry = null;
  if (isWithdraw) {
    if (w.extra)
      entry = {
        key: pending.key,
        kind: "draft",
        pass: pending.index + 1,
        round: 0,
      };
  } else if (isDraft) {
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const key = `${marker.grill}:${marker.number}`;
    const record = state.questions[key];
    const last = record?.passes.at(-1);
    const current = last && (last.turn === turn.token || isPending(last));
    if (!draftClean(state, pending, lines, marker))
      entry = {
        key,
        kind: "draft",
        pass: (record?.passes.length ?? 0) + (current ? 0 : 1),
        round: 0,
      };
  } else if (questionBlocks(text).length > 0)
    entry = {
      key: pending.key,
      kind: "round",
      pass: pending.index + 1,
      round: pending.pass.pending,
    };
  return { entry: entry && { ...entry, turn: turn.token }, seen };
}

// The automatic loop's handling of a reply: start or bind a question when
// none is pending, else the pending question's round or posting.
function proceed(ctx, pending) {
  if (!pending) return start(ctx);
  return pending.pass.phase === "recheck"
    ? recheck(ctx, pending)
    : post(ctx, pending);
}

function activation(state, root, ask) {
  const pending = findPending(state);
  return [
    `grill-double-check v${VERSION} is active for this turn (checkout ${root}, session namespace ${state.session}, turn ${state.turn.token}).`,
    `general-grill drafts each grill question to zlocal/artifacts/grill/${state.session}-<grill-uuid>/q<N>.md and ends the reply with \`Grill draft: <that path>\`; this hook then runs the double-check.`,
    "Draft and round replies leave out the question and its opening, such as the initial response and gap check; the opening goes above the question in the reply that posts it.",
    `A drafted question the user already answered can be withdrawn while its double-check is pending (round or posting): reply with only \`Grill withdraw: <draft path>\` and then \`Withdraw reason: <the user's words that answered it>\`, one line of at most ${MAX_FACT} characters. ${PLACEMENT}`,
    ...(state.grill ? [`Current grill: ${state.grill}.`] : []),
    ...(pending
      ? [
          `Pending: ${pending.record.draft} awaits ${
            pending.pass.phase === "post"
              ? "posting"
              : `round ${pending.pass.pending}`
          }.`,
        ]
      : []),
    ...(ask ? [manualActivation(state, ask)] : []),
  ].join("\n");
}

// Loads suggestion-stop from a fixed location beside this file.
async function loadChecker() {
  for (const rel of CHECKERS) {
    const url = new URL(rel, import.meta.url);
    if (!fs.existsSync(fileURLToPath(url))) continue;
    try {
      const checker = await import(url.href);
      if (
        typeof checker.decide === "function" &&
        typeof checker.unreviewed === "function"
      )
        return checker;
    } catch {
      // Try the next layout.
    }
  }
  return null;
}

// A path as the agent should read it: relative inside the checkout, with `~`
// under the home folder, else absolute.
function displayPath(file, root) {
  const rel = path.relative(root, file);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) return rel;
  const home = os.homedir();
  const fromHome = path.relative(home, file);
  return fromHome && !fromHome.startsWith("..") && !path.isAbsolute(fromHome)
    ? `~/${fromHome}`
    : file;
}

// What a lesson file holds that the loader can't use. Its message is a full
// sentence that names the file.
class LessonError extends Error {}

// The `### ` blocks of `lines` from `start` to `end`: each heading's text and
// the lines up to the next `### ` heading.
function headingBlocks(lines, start, end) {
  const blocks = [];
  for (let i = start; i < end; i++) {
    if (lines[i].startsWith("### "))
      blocks.push({ id: lines[i].slice(4).trim(), body: [] });
    else blocks.at(-1)?.body.push(lines[i]);
  }
  return blocks;
}

// The `## <name>` section of `lines`: its heading's index and the index of
// the next `## ` heading, or null when it isn't there.
function section(lines, name) {
  const start = lines.findIndex((line) => line.trimEnd() === `## ${name}`);
  if (start < 0) return null;
  const next = lines.findIndex((line, i) => i > start && /^## /.test(line));
  return { start, end: next < 0 ? lines.length : next };
}

// The values of the field paragraphs in `lines` whose labels are `labels`;
// throws unless each is there once and nonempty. A field is a paragraph that
// opens with `<label>:`; its value runs to the paragraph's end, so a wrapped
// field reads whole. Headings end a paragraph. `where` names the file or
// block in the message.
function requireFields(lines, labels, where) {
  const values = new Map();
  let label = null;
  let inParagraph = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) {
      inParagraph = false;
      label = null;
      continue;
    }
    if (inParagraph) {
      if (label) values.set(label, `${values.get(label)} ${line}`.trim());
      continue;
    }
    inParagraph = true;
    label = labels.find((want) => line.startsWith(`${want}:`)) ?? null;
    if (!label) continue;
    if (values.has(label))
      throw new LessonError(`${where} has two \`${label}:\` fields.`);
    values.set(label, line.slice(label.length + 1).trim());
  }
  const empty = labels.find((want) => !values.get(want));
  if (empty)
    throw new LessonError(
      `${where} has no \`${empty}:\` field, or it is empty.`
    );
  return values;
}

// Throws unless every `### ` heading of `lines` sits inside `inside`.
function requireHeadingsIn(lines, inside, where, name) {
  const stray = lines.findIndex(
    (line, i) =>
      line.startsWith("### ") &&
      (!inside || i < inside.start || i >= inside.end)
  );
  if (stray >= 0)
    throw new LessonError(
      `${where} has the heading \`${lines[stray].trim()}\` outside its \`## ${name}\` section.`
    );
}

/**
 * Loads the double-check lessons from the first fixed folder that exists for
 * this file's layout, so a malformed folder is reported, never skipped for
 * another copy. `_index.md` lists the claim kinds, in order, as `### <id>`
 * headings under `## Kinds`, each with an `Applies when:` field and a
 * `Kind file:` link to `<id>.md` in the folder. A kind file has `Check:` and
 * `Evidence that settles it:` fields, then a `## Lessons` section whose
 * `### <id>` lessons each have `Applies when:`, `Check:`,
 * `Evidence that settles it:` and `Sources:` fields. Fenced code never counts.
 * Kinds and lessons share one ID namespace, and every Markdown file in the
 * folder must be the index or an indexed kind file, at most 64 KiB each.
 *
 * Returns `{ kinds: [{ id, lessons }], ids, sha, display }`, where `ids` lists
 * each kind followed by its lessons and `sha` is the folder digest: the
 * SHA-256 of the index and then each kind file in index order, each framed as
 * its file name, a NUL, its decimal byte length, a NUL and its bytes. Else
 * `{ problem, display }`. `display` names the index. For the project hook in a
 * `hooks` folder the expected folder is the source skill's when the project
 * has source skills, else the installed skill's.
 */
function loadChecklist(root) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const folders =
    path.basename(here) === "hooks"
      ? [
          path.resolve(here, LESSONS_SOURCE),
          path.join(os.homedir(), INSTALLED_LESSONS),
        ]
      : [
          path.resolve(
            here,
            path.basename(path.resolve(here, "../..")) === "general"
              ? LESSONS_NESTED
              : LESSONS_FLAT
          ),
        ];
  const folder = folders.find((candidate) => fs.existsSync(candidate));
  const expected =
    folder ??
    (folders.length > 1 && !fs.existsSync(path.resolve(here, SOURCE_SKILLS))
      ? folders[1]
      : folders[0]);
  const show = (name) => displayPath(path.join(expected, name), root);
  const display = show(LESSON_INDEX);
  if (!folder)
    return {
      problem: `${displayPath(expected, root)}/ doesn't exist.`,
      display,
    };
  try {
    if (!isPlainDir(folder))
      throw new LessonError(
        `${displayPath(folder, root)} isn't a plain folder.`
      );
    const read = (name) => {
      let bytes;
      try {
        bytes = readPlain(path.join(folder, name), MAX_LESSON_FILE);
      } catch {
        throw new LessonError(
          `${show(name)} isn't a plain, readable file under 64 KiB.`
        );
      }
      if (bytes === undefined)
        throw new LessonError(`${show(name)} doesn't exist.`);
      return bytes;
    };
    const ids = [];
    const claim = (id, where) => {
      if (!CHECKLIST_ID.test(id))
        throw new LessonError(
          `${where} has the malformed ID \`${id}\`; use lowercase letters, digits and single hyphens.`
        );
      if (ids.includes(id))
        throw new LessonError(
          `${where} reuses the ID \`${id}\`; kinds and lessons share one set of IDs.`
        );
      ids.push(id);
    };
    const indexBytes = read(LESSON_INDEX);
    const index = visibleLines(indexBytes.toString("utf8"));
    const kindsAt = section(index, "Kinds");
    requireHeadingsIn(index, kindsAt, display, "Kinds");
    const entries = kindsAt
      ? headingBlocks(index, kindsAt.start + 1, kindsAt.end)
      : [];
    if (entries.length === 0)
      throw new LessonError(
        `${display} has no \`### <kind-id>\` entries under \`## Kinds\`.`
      );
    const kinds = [];
    const frames = [];
    const frame = (name, bytes) =>
      frames.push(Buffer.from(`${name}\0${bytes.length}\0`), bytes);
    frame(LESSON_INDEX, indexBytes);
    for (const entry of entries) {
      claim(entry.id, display);
      const where = `${display}'s \`${entry.id}\` entry`;
      const kindFile = requireFields(
        entry.body,
        ["Applies when", "Kind file"],
        where
      ).get("Kind file");
      const links = [...kindFile.matchAll(/\[[^\]]*\]\(([^)\s]*)\)/g)];
      const name = `${entry.id}.md`;
      if (links.length !== 1 || ![name, `./${name}`].includes(links[0][1]))
        throw new LessonError(
          `${where} must link exactly one kind file, \`./${name}\`, in its \`Kind file:\` field.`
        );
      const bytes = read(name);
      frame(name, bytes);
      const lines = visibleLines(bytes.toString("utf8"));
      const lessonsAt = section(lines, "Lessons");
      if (!lessonsAt)
        throw new LessonError(`${show(name)} has no \`## Lessons\` section.`);
      requireFields(
        lines.slice(0, lessonsAt.start),
        ["Check", "Evidence that settles it"],
        show(name)
      );
      requireHeadingsIn(lines, lessonsAt, show(name), "Lessons");
      const lessons = [];
      for (const lesson of headingBlocks(
        lines,
        lessonsAt.start + 1,
        lessonsAt.end
      )) {
        claim(lesson.id, show(name));
        requireFields(
          lesson.body,
          ["Applies when", "Check", "Evidence that settles it", "Sources"],
          `${show(name)}'s lesson \`${lesson.id}\``
        );
        lessons.push(lesson.id);
      }
      kinds.push({ id: entry.id, lessons });
    }
    const indexed = new Set(entries.map((entry) => `${entry.id}.md`));
    let names;
    try {
      names = fs.readdirSync(folder);
    } catch {
      throw new LessonError(
        `${displayPath(folder, root)} can't be listed, so its kind files can't be checked.`
      );
    }
    const stray = names
      .filter((name) => name.endsWith(".md") && name !== LESSON_INDEX)
      .sort()
      .find((name) => !indexed.has(name));
    if (stray)
      throw new LessonError(
        `${show(stray)} has no entry in ${display}. Add its \`### ${stray.slice(0, -3)}\` entry under \`## Kinds\`, or remove the file.`
      );
    return { kinds, ids, sha: digest(Buffer.concat(frames)), display };
  } catch (error) {
    if (!(error instanceof LessonError)) throw error;
    return { problem: error.message, display };
  }
}

/**
 * The slip file this event works from. A valid saved file means any older
 * telemetry already moved, so that telemetry is dropped. With no saved file,
 * an older state's telemetry is imported; with neither, the file starts
 * empty. An unavailable file gives null and is never written.
 */
function activeSlips(dir, legacy) {
  const loaded = loadSlips(dir);
  if (loaded.status === "valid") return { file: loaded.file, importing: false };
  if (loaded.status === "unavailable") return { file: null, importing: false };
  if (legacy) return { file: legacy.file, importing: true };
  return {
    file: { full: false, slips: [], legacyCounts: {}, turn: null },
    importing: false,
  };
}

/**
 * Writes this event's slip file, then its core state, and returns whether the
 * reply needs the capacity note. The core bytes come first, so a core state
 * too large to save stops the event before either file changes. `slip` is
 * this reply's observation: its digest, and its entry when it slipped, are
 * added when they fit, else the file is marked full and keeps its entries.
 * Only a slip entry that goes unsaved needs the note. When older telemetry
 * can't move, because the slip file is unavailable or its save failed, the
 * older fields stay in the core state for a later event, unless that would
 * pass its size limit even without the cached slip kind. Their digests go
 * back only with `sameTurn`, the Stop in the turn they came from.
 */
function commit(
  dir,
  state,
  { legacy = null, slips = null, slip = null, sameTurn }
) {
  let data;
  try {
    data = serializeState(state);
  } catch (error) {
    // The cached slip kind is the core's one optional field: when only it
    // would pass the limit, the core is saved without it and an immediate
    // replay omits the slip notice.
    if (!(error instanceof HookError) || state.last?.slip === undefined)
      throw error;
    delete state.last.slip;
    data = serializeState(state);
  }
  const file = slips?.file ?? null;
  let next = slips?.importing ? file : null;
  let candidate = null;
  if (slip && file) {
    const current = file.turn?.token === state.turn.token ? file.turn : null;
    candidate = {
      ...file,
      slips: slip.entry ? [...file.slips, slip.entry] : file.slips,
      turn: {
        token: state.turn.token,
        seen: [...(current?.seen ?? []), slip.seen],
      },
    };
    if (fitsSlips(candidate)) next = candidate;
    else if (!file.full) next = { ...file, full: true };
  }
  const saved = next !== null && saveSlips(dir, next);
  let capacity = Boolean(slip?.entry) && !(saved && next === candidate);
  if (legacy && (slips?.importing ? !saved : file === null)) {
    capacity = true;
    restoreLegacy(state, legacy.raw, sameTurn);
    const fits = () => {
      try {
        data = serializeState(state);
        return true;
      } catch (error) {
        if (!(error instanceof HookError)) throw error;
        return false;
      }
    };
    // The older counts outrank the cached slip kind: when both don't fit,
    // the kind goes first, and the older fields go only when the core still
    // passes the limit without it. `data` then still holds the core as it
    // was before the restore, kind included.
    if (!fits()) {
      const kind = state.last?.slip;
      if (kind !== undefined) delete state.last.slip;
      if (kind === undefined || !fits()) {
        dropLegacy(state);
        if (kind !== undefined) state.last.slip = kind;
      }
    }
  }
  writeAtomic(dir, "state.json", data);
  return capacity;
}

/**
 * Handles one hook payload. Returns null for no output, `{ context }` for the
 * activation text, or an object to print as JSON. `options.decide` replaces
 * the suggestion checker; null means it is missing.
 */
export async function handle(payload, options = {}) {
  const event = payload?.hook_event_name;
  if (event !== "Stop" && event !== "UserPromptSubmit") return null;
  const root = registeredRoot(payload.cwd);
  if (!root) return null;
  if (
    typeof payload.session_id !== "string" ||
    !SESSION.test(payload.session_id)
  )
    return note(
      "the payload has no valid session_id, so the double-check did not run."
    );
  if (event === "Stop" && typeof payload.last_assistant_message !== "string")
    return note(
      "the Stop payload has no last_assistant_message, so the double-check did not run."
    );
  const session = digest(payload.session_id).slice(0, 16);
  const checker = event === "Stop" ? await loadChecker() : null;
  const decide =
    options.decide !== undefined ? options.decide : (checker?.decide ?? null);
  const grillRoot = path.join(root, ...GRILL);
  const dir = path.join(grillRoot, session);
  let lock;
  try {
    for (let i = 1; i <= GRILL.length; i++)
      ensureDir(path.join(root, ...GRILL.slice(0, i)));
    ensureDir(dir);
    lock = acquire(dir);
    if (!lock)
      return note(
        "this session's grill state is locked, so the double-check did not run."
      );
    const state = loadState(dir, root, session);
    // An older hook's slip records leave the core state before activation
    // replaces the turn their digests belong to.
    const legacy = takeLegacy(state);
    if (event === "UserPromptSubmit") {
      state.turn = {
        token: randomUUID(),
        blocks: 0,
        initial: null,
        bound: null,
      };
      state.last = null;
      const ask = bindAsk(state, payload.prompt);
      const slips = legacy ? activeSlips(dir, legacy) : null;
      const capacity = commit(dir, state, { legacy, slips, sameTurn: false });
      const context = activation(state, root, ask);
      return {
        context: capacity
          ? `${context}\ngrill-double-check: ${CAPACITY}`
          : context,
      };
    }
    const text = payload.last_assistant_message;
    if (!state.turn) {
      const response = draftMarker(text, session)
        ? note(
            "this session has no activation for the current turn, so the drafted question was not checked. Post it in chat."
          )
        : null;
      if (!legacy) return response;
      const slips = activeSlips(dir, legacy);
      const capacity = commit(dir, state, { legacy, slips, sameTurn: false });
      return capacity ? withNote(response, CAPACITY) : response;
    }
    const slips = activeSlips(dir, legacy);
    const ctx = {
      state,
      session,
      grillRoot,
      checklist: loadChecklist(root),
      payload,
      text,
      key: null,
      decide,
      unreviewed: checker?.unreviewed,
      unchecked: false,
      slips: slips.file,
      slip: null,
      slipKind: null,
      withdraw: null,
    };
    const outcome = onStop(ctx);
    state.last = {
      key: ctx.key,
      holder: outcome.holder,
      decision: outcome.decision ?? null,
      correction: outcome.correction === true,
      ...(ctx.slipKind && { slip: ctx.slipKind }),
    };
    const capacity = commit(dir, state, {
      legacy,
      slips,
      slip: ctx.slip,
      sameTurn: true,
    });
    let result = outcome.decision ?? null;
    // The slip and capacity notes go on the printed result only, never into
    // the cached decision, so they can't grow the core state or change what
    // its size check measures. The cached slip kind can be dropped at the
    // limit, so it never makes the core refuse.
    if (ctx.slipKind) result = withSlip(result, SLIP_NOTICES[ctx.slipKind]);
    if (ctx.unchecked)
      result = withNote(
        result,
        "suggestion-stop was not found, so suggestion coverage was not established."
      );
    return capacity ? withNote(result, CAPACITY) : result;
  } catch (error) {
    return note(
      error instanceof HookError
        ? error.message
        : "the grill state could not be read or written, so the double-check did not run."
    );
  } finally {
    if (lock)
      try {
        fs.unlinkSync(lock);
      } catch {
        // Nothing else to do.
      }
  }
}

async function main() {
  let payload;
  try {
    payload = JSON.parse(fs.readFileSync(0, "utf8"));
  } catch {
    payload = undefined;
  }
  const result =
    payload === undefined
      ? note(
          "the hook payload was not valid JSON, so the double-check did not run."
        )
      : await handle(payload);
  if (!result) return;
  process.stdout.write(
    result.context !== undefined
      ? `${result.context}\n`
      : `${JSON.stringify(result)}\n`
  );
}

function invokedDirectly() {
  try {
    return fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (process.argv[1] && invokedDirectly()) {
  try {
    await main();
  } catch {
    // Every path exits 0.
  }
}

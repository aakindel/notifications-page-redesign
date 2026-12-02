#!/usr/bin/env node
/**
 * Stop hook for marked suggestions. agent-verification's suggestions.md says a
 * suggestion prints only under a marker, and each marked suggestion carries a
 * `Reviewer: <verdict>, <reason>.` list item as its direct child. This hook
 * reads the reply from `last_assistant_message` and blocks it once when a
 * marked suggestion has no valid verdict child. It proves the format, not that
 * a review ran. It reads only the turn's last assistant message, so a marker
 * printed before a later tool call in the same turn goes unchecked: that case
 * fails open.
 *
 * Markers, each a list item whose text starts with a fixed prefix:
 *
 * - `Add:`, the prefix of every unasked change under `What I'd add`;
 * - `Offer:`, the prefix of the work an agent-sdlc Open findings item offers;
 * - `Suggested FP xhigh (architecture):`;
 * - `FP <level> (<label>), proposed: <the change>`.
 *
 * The hook reads each list item on its own and never infers sections from
 * headings or labels. It matches the prefixes anywhere in the reply. An item
 * under `What I'd add` without the `Add:` prefix goes unchecked: that case
 * fails open. The accepted false positive is another list item that starts
 * with a prefix, such as a quoted line, and the block reason tells the agent
 * to reprint it unchanged.
 *
 * Fenced code, blockquotes and inline code are never markers. Leading `*` and
 * `_` emphasis is ignored, and Prettier-wrapped continuation lines join their
 * item before matching.
 *
 * Input: Claude and Codex Stop payloads. `stop_hook_active: true` passes, so a
 * reply blocks at most once and Codex never loops. A missing
 * `last_assistant_message` or malformed input prints a non-blocking
 * `systemMessage`. A block prints `{"decision":"block","reason":...}`. Every
 * path exits 0.
 *
 * A byte-identical copy lives at `.agents/hooks/suggestion-stop.mjs` for the
 * Claude project hook, because sync-agents-providers runs only scripts under
 * `.agents/`. The skills sync registers the installed skill copy as a Codex
 * user-level Stop hook.
 */
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const MARKERS = {
  add: "Add:",
  offer: "Offer:",
  suggested: "Suggested FP xhigh (architecture):",
  proposed: "FP <level> (<label>), proposed: <the change>",
};

export const VERDICTS = [
  "kept",
  "kept with objection",
  "kept narrowed",
  "dropped",
  "not run",
];

const PROPOSED = /^FP (?:xhigh|high|medium|low) \([^)]*\), proposed:/;
const VERDICT = new RegExp(
  `^Reviewer: (?:${[...VERDICTS]
    .sort((a, b) => b.length - a.length)
    .join("|")}), *(.*?)\\.?\\s*$`
);

// Replaces inline code with a placeholder, so code-formatted text never
// matches a prefix, and drops emphasis characters.
function plain(text) {
  return text
    .replace(/`+[^`]*`+/g, "\u0000")
    .replace(/[*_]/g, "")
    .trim();
}

// Reads the reply into list items and other lines, each with its indent.
// Fenced code and blockquote lines become blank lines.
function parse(text) {
  const lines = [];
  let fence = null;
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = index + 1;
    const marker = /^\s*(`{3,}|~{3,})/.exec(raw)?.[1];
    if (fence) {
      if (marker?.[0] === fence[0] && marker.length >= fence.length)
        fence = null;
      lines.push({ kind: "blank", line });
      continue;
    }
    if (marker) {
      fence = marker;
      lines.push({ kind: "blank", line });
      continue;
    }
    if (/^\s*$/.test(raw) || /^\s*>/.test(raw)) {
      lines.push({ kind: "blank", line });
      continue;
    }
    const indent = /^\s*/.exec(raw)[0].replace(/\t/g, "    ").length;
    const item = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    if (item) {
      lines.push({ kind: "item", line, indent, text: item[1] });
      continue;
    }
    const previous = lines.at(-1);
    // A wrapped line joins the item above it.
    if (previous?.kind === "item" && indent > previous.indent) {
      previous.text += ` ${raw.trim()}`;
      continue;
    }
    lines.push({ kind: "text", line, indent });
  }
  return lines;
}

// The items inside item `at`. Its scope ends at the first non-blank line
// indented at or below its own marker. Indented content never ends it,
// whatever its kind, so an indented heading or bold paragraph such as
// `**Dependency facts**` and the bullets after it stay inside.
function scope(lines, at) {
  const { indent } = lines[at];
  const inside = [];
  for (const entry of lines.slice(at + 1)) {
    if (entry.kind !== "blank" && entry.indent <= indent) break;
    if (entry.kind === "item") inside.push(entry);
  }
  return inside;
}

function directChildren(lines, at) {
  const inside = scope(lines, at);
  const depth = Math.min(...inside.map((entry) => entry.indent));
  return inside.filter((entry) => entry.indent === depth);
}

function isMarked(body) {
  return (
    body.startsWith(MARKERS.add) ||
    body.startsWith(MARKERS.offer) ||
    body.startsWith(MARKERS.suggested) ||
    PROPOSED.test(body)
  );
}

/**
 * Returns one problem per marked suggestion that has no valid
 * `Reviewer: <verdict>, <reason>.` child, as `{ line, text }`.
 */
export function unreviewed(text) {
  const lines = parse(text);
  const problems = [];
  lines.forEach((entry, at) => {
    if (entry.kind !== "item") return;
    const body = plain(entry.text);
    if (!isMarked(body)) return;
    const reviewed = directChildren(lines, at).some((child) => {
      const verdict = VERDICT.exec(plain(child.text));
      return verdict !== null && verdict[1].trim() !== "";
    });
    if (!reviewed)
      problems.push({ line: entry.line, text: entry.text.slice(0, 60) });
  });
  return problems;
}

export const BLOCK_ADVICE =
  "Each marked suggestion needs a `Reviewer: <verdict>, <reason>.` bullet as its direct child, as agent-verification's suggestions.md says. The verdict is kept, kept with objection, kept narrowed, dropped or not run. Launch the suggestion reviewer if it hasn't run, add each verdict or withdraw the suggestion, and reprint the whole reply. An sdlc worker's reply, or a reply that only quotes a marker, reprints unchanged.";

export function decide(payload) {
  if (payload?.stop_hook_active === true) return null;
  if (typeof payload?.last_assistant_message !== "string")
    return {
      systemMessage:
        "suggestion-stop: the Stop payload has no last_assistant_message, so marked suggestions were not checked.",
    };
  const problems = unreviewed(payload.last_assistant_message);
  if (problems.length === 0) return null;
  const list = problems
    .map((problem) => `line ${problem.line}: "${problem.text}"`)
    .join("; ");
  return {
    decision: "block",
    reason: `Marked suggestions without a valid Reviewer verdict: ${list}. ${BLOCK_ADVICE}`,
  };
}

function main() {
  let payload;
  try {
    payload = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    payload = undefined;
  }
  const result =
    payload === undefined
      ? {
          systemMessage:
            "suggestion-stop: the Stop payload was not valid JSON, so marked suggestions were not checked.",
        }
      : decide(payload);
  if (result) process.stdout.write(`${JSON.stringify(result)}\n`);
}

function invokedDirectly() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (process.argv[1] && invokedDirectly()) main();

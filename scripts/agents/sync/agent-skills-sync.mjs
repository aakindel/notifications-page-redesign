// Skills are data. This command never imports or executes copied source helpers.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  atomicJSON,
  claudeFiles,
  digest,
  safePath,
  synchronize,
  treeFiles,
} from "../shared/agent-data.mjs";

export const skillSyncCommand =
  "[ ! -f scripts/agents/sync/sync-agent-skills.mjs ] || node scripts/agents/sync/sync-agent-skills.mjs --hook || true";

const readJSON = (file, fallback) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
const emptyManifest = () => ({ version: 1, owned: {}, pending: {} });

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value, allowed) {
  return (
    isRecord(value) && Object.keys(value).every((key) => allowed.includes(key))
  );
}

// skillsSync.personalSettings in .agents/environment.json declares the only
// machine-wide Claude setting this command owns: attribution.
function personalAttribution(root) {
  const config = readJSON(path.join(root, ".agents/environment.json"), {})
    .skillsSync?.personalSettings;
  if (config === undefined) return null;
  const attribution = config?.claude?.attribution;
  if (
    !onlyKeys(config, ["claude"]) ||
    (config.claude !== undefined &&
      !onlyKeys(config.claude, ["attribution"])) ||
    (attribution !== undefined &&
      (!onlyKeys(attribution, ["commit", "pr"]) ||
        typeof attribution.commit !== "string" ||
        typeof attribution.pr !== "string"))
  )
    throw new Error(
      "skillsSync.personalSettings accepts only claude.attribution with string commit and pr values."
    );
  return attribution === undefined
    ? null
    : { commit: attribution.commit, pr: attribution.pr };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The skills' user-level hooks name the installed copies. The sync owns its
// entries by exact structure: only an entry equal to the one it last wrote, or
// to the one it wants now, is its own, and a command is never matched by text.
const SUGGESTION_HOOK =
  "agent-skills/agent-verification/scripts/suggestion-stop.mjs";
const GRILL_HOOK = "general/general-grill/scripts/grill-double-check.mjs";
const GUARD_HOOK =
  "agent-skills/agent-verification/scripts/guard-provider-approvals.mjs";
const hookHandler = (script, provider) => ({
  type: "command",
  command: `node "$HOME/.agents/skills/${script}"${provider ? ` --provider ${provider}` : ""}`,
  timeout: 10,
});
const installedMatches = (hook) =>
  fs.existsSync(hook.installed) &&
  digest(fs.readFileSync(hook.installed)) ===
    digest(fs.readFileSync(hook.source));

// A managed event list is absent or an array of entry objects.
const validEventList = (list) =>
  list === undefined || (Array.isArray(list) && list.every(isRecord));

// One event list's state for an owned entry and a desired entry, either null.
function eventState(list, owned, entry) {
  const ownedCount = list.filter(
    (item) => owned !== null && same(item, owned)
  ).length;
  const desiredCount = list.filter(
    (item) => entry !== null && same(item, entry)
  ).length;
  // The entry the sync last wrote is gone or was edited: an independent change.
  const conflict =
    entry !== null && owned !== null && ownedCount === 0 && desiredCount === 0;
  const current = entry ? desiredCount === 1 : ownedCount === 0;
  return { conflict, synced: current && same(owned, entry) };
}

// Replaces every owned or desired entry with one desired entry at the first
// one's place, or appends it. Other entries keep their order.
function mergeEvent(list, owned, entry) {
  const next = [];
  let placed = entry === null;
  const ours = (item) =>
    (owned !== null && same(item, owned)) ||
    (entry !== null && same(item, entry));
  for (const item of list) {
    if (!ours(item)) next.push(item);
    else if (!placed) {
      next.push(entry);
      placed = true;
    }
  }
  if (!placed) next.push(entry);
  return next;
}

// ~/.claude/settings.json holds two subkeys the sync owns: attribution, and
// the provider approval guard's Bash entry in hooks.PreToolUse. Both are
// planned from one snapshot and written together once.
const CLAUDE_SETTINGS_MALFORMED = "Personal Claude settings.json is malformed.";
export const claudeGuardHookEntry = {
  matcher: "Bash",
  hooks: [hookHandler(GUARD_HOOK, "claude")],
};

// Merge only the attribution key. A value changed by hand is reported and kept.
function attributionPlan(context, settings) {
  const desired = personalAttribution(context.root);
  const ownership = safePath(context.state, "personal-attribution.json");
  const prior = readJSON(ownership, { version: 1, owned: null });
  if (settings === null)
    return desired === null && prior.owned === null
      ? { ownership, desired, conflict: null, status: "synced" }
      : {
          ownership,
          desired,
          conflict: CLAUDE_SETTINGS_MALFORMED,
          status: "pending",
        };
  const current = settings.attribution;
  const ownedCurrent =
    current !== undefined && prior.owned !== null && same(current, prior.owned);
  const conflict =
    desired !== null &&
    current !== undefined &&
    !same(current, desired) &&
    !ownedCurrent;
  const done = desired !== null ? same(current, desired) : !ownedCurrent;
  return {
    ownership,
    desired,
    remove: desired === null && ownedCurrent,
    conflict: conflict
      ? "Personal Claude attribution changed independently."
      : null,
    status: conflict
      ? "pending"
      : done && same(prior.owned, desired)
        ? "synced"
        : "stale",
  };
}

// The guard entry the sync last wrote, or null when the record is unreadable.
function claudeHookOwnership(file) {
  try {
    const record = readJSON(file, { version: 1, owned: null });
    if (
      record?.version === 1 &&
      (record.owned === null || isRecord(record.owned))
    )
      return record;
  } catch {
    /* Reported as malformed below. */
  }
  return null;
}

function claudeHookPlan(context, settings) {
  const script = {
    source: safePath(context.root, `.agents/_root-agents/skills/${GUARD_HOOK}`),
    installed: safePath(context.home, `.agents/skills/${GUARD_HOOK}`),
  };
  const entry = fs.existsSync(script.source) ? claudeGuardHookEntry : null;
  const ownership = safePath(context.state, "personal-claude-hook.json");
  const prior = claudeHookOwnership(ownership);
  const plan = { ownership, entry, script, prior };
  const pending = (conflict) => ({ ...plan, conflict, status: "pending" });
  if (!prior)
    return pending("The personal Claude hook ownership record is malformed.");
  if (entry === null && prior.owned === null)
    return { ...plan, conflict: null, status: "synced" };
  if (settings === null) return pending(CLAUDE_SETTINGS_MALFORMED);
  if (
    (settings.hooks !== undefined && !isRecord(settings.hooks)) ||
    !validEventList(settings.hooks?.PreToolUse)
  )
    return pending("Personal Claude settings hooks are malformed.");
  const state = eventState(
    settings.hooks?.PreToolUse ?? [],
    prior.owned,
    entry
  );
  return state.conflict
    ? pending("Personal Claude PreToolUse hook entry changed independently.")
    : { ...plan, conflict: null, status: state.synced ? "synced" : "stale" };
}

function personalClaudePlan(context) {
  const file = safePath(context.home, ".claude/settings.json");
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  let settings;
  try {
    settings = JSON.parse(before ?? "{}");
  } catch {
    settings = null;
  }
  if (!isRecord(settings)) settings = null;
  return {
    file,
    before,
    settings,
    attribution: attributionPlan(context, settings),
    hook: claudeHookPlan(context, settings),
  };
}

const due = (part) => !part.conflict && part.status !== "synced";

// Registers the guard entry only when its installed copy matches the source.
// Writes settings.json at most once, then the ownership records. A file
// changed since the plan's snapshot leaves the due parts pending and the file
// as it is. Returns whether the hook entry changed.
function publishPersonalClaude(plan) {
  const { attribution, hook } = plan;
  if (due(hook) && hook.entry !== null && !installedMatches(hook.script)) {
    hook.status = "pending";
    hook.conflict =
      "guard-provider-approvals.mjs did not publish, so the Claude hook was not registered.";
  }
  const writeAttribution = due(attribution);
  const writeHook = due(hook);
  if (!writeAttribution && !writeHook) return false;
  const before = fs.existsSync(plan.file)
    ? fs.readFileSync(plan.file, "utf8")
    : null;
  if (before !== plan.before) {
    for (const part of [attribution, hook].filter(due)) {
      part.status = "pending";
      part.conflict =
        "Personal Claude settings changed during synchronization.";
    }
    return false;
  }
  const next = { ...plan.settings };
  if (writeAttribution) {
    if (attribution.desired !== null) next.attribution = attribution.desired;
    else if (attribution.remove) delete next.attribution;
  }
  if (writeHook) {
    const hooks = { ...next.hooks };
    const list = mergeEvent(
      hooks.PreToolUse ?? [],
      hook.prior.owned,
      hook.entry
    );
    if (list.length) hooks.PreToolUse = list;
    else delete hooks.PreToolUse;
    if (Object.keys(hooks).length) next.hooks = hooks;
    else delete next.hooks;
  }
  if (!same(next, plan.settings)) atomicJSON(plan.file, next);
  if (writeAttribution)
    atomicJSON(attribution.ownership, {
      version: 1,
      owned: attribution.desired,
    });
  if (writeHook) atomicJSON(hook.ownership, { version: 1, owned: hook.entry });
  return writeHook && !same(next.hooks, plan.settings.hooks);
}

// ~/.codex/hooks.json holds agent-verification's suggestion Stop hook,
// general-grill's double-check on Stop and UserPromptSubmit, and the provider
// approval guard on PreToolUse. The sync owns one entry per event, with one
// handler per script in CODEX_HOOK_SCRIPTS order. Merge only those entries:
// unrelated keys, events and handlers stay, and malformed JSON or an entry
// changed by hand is reported and left alone.
const CODEX_HOOK_SCRIPTS = [
  { script: SUGGESTION_HOOK, events: ["Stop"] },
  { script: GRILL_HOOK, events: ["Stop", "UserPromptSubmit"] },
  { script: GUARD_HOOK, events: ["PreToolUse"], provider: "codex" },
];
const CODEX_HOOK_EVENTS = ["Stop", "UserPromptSubmit", "PreToolUse"];
const CODEX_MATCHERS = { PreToolUse: "^Bash$" };
export const codexSuggestionHookEntry = {
  hooks: [hookHandler(SUGGESTION_HOOK)],
};
export const codexGrillHookHandler = hookHandler(GRILL_HOOK);
export const codexGuardHookEntry = {
  matcher: CODEX_MATCHERS.PreToolUse,
  hooks: [hookHandler(GUARD_HOOK, "codex")],
};

// The owned entries by event, or null when the record is unreadable. Version 1
// recorded the single Stop entry.
function codexHookOwnership(file) {
  let record;
  try {
    record = readJSON(file, { version: 2, owned: {} });
  } catch {
    return null;
  }
  if (record?.version === 1 && "owned" in record)
    return { version: 1, owned: { Stop: record.owned } };
  if (record?.version === 2 && isRecord(record.owned)) return record;
  return null;
}

function codexHookPlan(context) {
  const scripts = CODEX_HOOK_SCRIPTS.map((hook) => ({
    ...hook,
    source: safePath(
      context.root,
      `.agents/_root-agents/skills/${hook.script}`
    ),
    installed: safePath(context.home, `.agents/skills/${hook.script}`),
  })).filter((hook) => fs.existsSync(hook.source));
  const entries = Object.fromEntries(
    CODEX_HOOK_EVENTS.map((event) => {
      const hooks = scripts
        .filter((hook) => hook.events.includes(event))
        .map((hook) => hookHandler(hook.script, hook.provider));
      const matcher = CODEX_MATCHERS[event];
      return [
        event,
        hooks.length ? { ...(matcher ? { matcher } : {}), hooks } : null,
      ];
    })
  );
  const ownership = safePath(context.state, "personal-codex-hook.json");
  const file = safePath(context.home, ".codex/hooks.json");
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  const prior = codexHookOwnership(ownership);
  const plan = { file, ownership, before, prior, entries, scripts };
  if (!prior)
    return {
      ...plan,
      conflict: "The personal Codex hook ownership record is malformed.",
      status: "pending",
    };
  let config;
  try {
    config = JSON.parse(before ?? "{}");
  } catch {
    config = null;
  }
  if (
    !isRecord(config) ||
    (config.hooks !== undefined && !isRecord(config.hooks)) ||
    CODEX_HOOK_EVENTS.some((event) => !validEventList(config.hooks?.[event]))
  )
    return {
      ...plan,
      conflict: "Personal Codex hooks.json is malformed.",
      status: "pending",
    };
  const events = CODEX_HOOK_EVENTS.map((event) => ({
    event,
    ...eventState(
      config.hooks?.[event] ?? [],
      prior.owned[event] ?? null,
      entries[event]
    ),
  }));
  const conflicts = events.filter((item) => item.conflict);
  return {
    ...plan,
    config,
    conflict: conflicts.length
      ? `Personal Codex ${conflicts.map((item) => item.event).join(" and ")} hook entry changed independently.`
      : null,
    status: conflicts.length
      ? "pending"
      : prior.version === 2 && events.every((item) => item.synced)
        ? "synced"
        : "stale",
  };
}

// Registers the entries only when every installed hook matches its source, so
// Codex never runs a missing or stale copy and never gets only one of a
// script's events. A file changed since the plan's snapshot stays as it is and
// pending. Returns whether hooks.json changed.
function publishCodexHook(plan) {
  if (plan.conflict || plan.status === "synced") return false;
  const unpublished = plan.scripts
    .filter((hook) => !installedMatches(hook))
    .map((hook) => path.posix.basename(hook.script));
  if (unpublished.length) {
    plan.status = "pending";
    plan.conflict = `${unpublished.join(" and ")} did not publish, so the Codex hooks were not registered.`;
    return false;
  }
  const before = fs.existsSync(plan.file)
    ? fs.readFileSync(plan.file, "utf8")
    : null;
  if (before !== plan.before) {
    plan.status = "pending";
    plan.conflict = "Personal Codex hooks changed during synchronization.";
    return false;
  }
  const hooks = { ...plan.config.hooks };
  for (const event of CODEX_HOOK_EVENTS) {
    const owned = plan.prior.owned[event] ?? null;
    const entry = plan.entries[event];
    if (owned === null && entry === null) continue;
    const list = mergeEvent(hooks[event] ?? [], owned, entry);
    if (list.length) hooks[event] = list;
    else delete hooks[event];
  }
  const next = { ...plan.config, hooks };
  const changed = !same(next.hooks, plan.config.hooks ?? {});
  if (changed) atomicJSON(plan.file, next);
  atomicJSON(plan.ownership, { version: 2, owned: plan.entries });
  return changed;
}

// The fixed fields a personal-settings report shows for one owned subkey.
const settingsReport = (file, part, changed) => ({
  file,
  status: part.status,
  conflict: part.conflict,
  ...(changed === undefined ? {} : { changed }),
});

export function syncContext({ root, home, env = process.env }) {
  root = fs.realpathSync(root);
  home = fs.realpathSync(home);
  const policy = readJSON(path.join(root, ".agents/environment.json"), {});
  const config = policy.skillsSync;
  if (!config || config.enabled === false)
    return { skipped: "skills-sync-not-enabled", root, home };
  if (
    config.enabled !== true ||
    typeof config.primary !== "string" ||
    (!path.isAbsolute(config.primary) && !config.primary.startsWith("~/"))
  )
    throw new Error(
      "skillsSync needs enabled: true and an absolute or ~/ primary checkout path."
    );
  if (
    env.CLAUDE_CODE_REMOTE === "true" ||
    ["1", "true"].includes(env.CODEX_CLOUD) ||
    ["1", "true"].includes(env.CI)
  )
    return { skipped: "cloud-or-ci", root, home };
  const primaryPath = config.primary.startsWith("~/")
    ? path.join(home, config.primary.slice(2))
    : config.primary;
  if (!fs.existsSync(primaryPath) || fs.realpathSync(primaryPath) !== root)
    return { skipped: "not-designated-primary", root, home };
  const git = (args) => {
    const result = spawnSync("/usr/bin/git", args, {
      cwd: root,
      encoding: "utf8",
      env: {
        PATH: "/usr/bin:/bin",
        HOME: home,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_NO_LAZY_FETCH: "1",
      },
      timeout: 10000,
    });
    if (result.status !== 0)
      throw new Error("Cannot inspect the skills source Git checkout.");
    return result.stdout.trim();
  };
  const primary = git(["worktree", "list", "--porcelain", "-z"])
    .split("\0")
    .find((item) => item.startsWith("worktree "))
    ?.slice(9);
  if (!primary || fs.realpathSync(primary) !== root)
    return { skipped: "not-primary-worktree", root, home };
  const head = git(["rev-parse", "HEAD"]);
  const state = safePath(home, ".local/state/ui-library-agent-skills");
  const registration = readJSON(path.join(state, "source.json"), null);
  if (registration && registration.root !== root)
    throw new Error(
      "Another checkout owns the personal skills synchronization state."
    );
  return { root, home, head, state };
}

// Parent skills and their descendants publish together. References between
// different roots join their groups, including resources outside skill folders.
function publicationGroups(full, flat) {
  const roots = [...full.keys()]
    .filter((rel) => path.posix.basename(rel) === "SKILL.md")
    .map((rel) => path.posix.dirname(rel))
    .sort((a, b) => a.length - b.length);
  const contains = (parent, rel) =>
    parent === "." || rel === parent || rel.startsWith(parent + "/");
  const owner = (rel) =>
    roots.find((parent) => contains(parent, rel)) ??
    `@shared/${rel.split("/")[0]}`;
  const parents = new Map();
  const find = (group) => {
    if (!parents.has(group)) parents.set(group, group);
    if (parents.get(group) !== group)
      parents.set(group, find(parents.get(group)));
    return parents.get(group);
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) {
      const first = a < b ? a : b;
      parents.set(a, first);
      parents.set(b, first);
    }
  };
  const owners = Object.fromEntries(
    [...full.keys()].map((rel) => [rel, owner(rel)])
  );
  for (const [rel, bytes] of full) {
    find(owners[rel]);
    if (!/\.(?:md|mdc|mjs|cjs|js|ts|tsx|json|sh|txt)$/.test(rel)) continue;
    const text = bytes.toString("utf8");
    for (const match of text.matchAll(
      /(?:["'`](\.{1,2}\/[^"'`\s]+)["'`]|\]\(<?(\.{1,2}\/[^\s)>]+)>?\))/g
    )) {
      const raw = (match[1] ?? match[2]).split(/[?#]/)[0];
      const target = path.posix.normalize(
        path.posix.join(path.posix.dirname(rel), raw)
      );
      const linked = [
        target,
        `${target}.mjs`,
        `${target}.ts`,
        `${target}/SKILL.md`,
      ].find((candidate) => full.has(candidate));
      if (linked) join(owners[rel], owners[linked]);
      else
        for (const candidate of full.keys()) {
          if (candidate.startsWith(target + "/"))
            join(owners[rel], owners[candidate]);
        }
    }
  }
  const fullGroups = Object.fromEntries(
    Object.entries(owners).map(([rel, group]) => [rel, find(group)])
  );
  const flatOwners = new Map(
    roots.map((rel) => [path.posix.basename(rel), find(owner(rel))])
  );
  const flatGroups = Object.fromEntries(
    [...flat.keys()].map((rel) => [rel, flatOwners.get(rel.split("/")[0])])
  );
  return [fullGroups, flatGroups];
}

function inspectFile(job, rel) {
  let dest;
  try {
    dest = safePath(job.destination, rel);
  } catch (error) {
    if (error.message.startsWith("Linked"))
      return { conflict: "linked destination" };
    throw error;
  }
  const stat = fs.lstatSync(dest, { throwIfNoEntry: false });
  if (stat && !stat.isFile())
    return { conflict: "destination is not a regular file" };
  const live = stat ? digest(fs.readFileSync(dest)) : null;
  const mode = stat ? stat.mode & 0o777 : null;
  const incoming = job.files.has(rel) ? digest(job.files.get(rel)) : null;
  const wantedMode = job.files.has(rel)
    ? (job.files.get(rel).mode ?? 0o644)
    : null;
  const owned = job.prior.owned[rel];
  const pending = job.prior.pending[rel];
  if (live === incoming && (mode === wantedMode || live === null))
    return live !== null && owned === undefined ? { adopt: true } : {};
  const recovered =
    pending &&
    live === pending.after &&
    (pending.afterMode === undefined || mode === pending.afterMode);
  if (live !== null && live !== owned && live !== pending?.before && !recovered)
    return {
      conflict:
        owned === undefined
          ? "unmanaged copy differs"
          : "installed file changed independently",
    };
  if (
    live !== null &&
    !recovered &&
    job.prior.modes?.[rel] !== undefined &&
    mode !== job.prior.modes[rel] &&
    mode !== pending?.afterMode
  )
    return { conflict: "installed permissions changed independently" };
  if (live !== null && owned === undefined && !pending)
    return { conflict: "unmanaged copy differs" };
  return {
    change: incoming === null ? "remove" : live === null ? "create" : "update",
  };
}

export function skillsPlan(context) {
  if (context.skipped) return { ...context, status: "skipped" };
  const source = safePath(context.root, ".agents/_root-agents/skills");
  if (!fs.existsSync(source))
    throw new Error(
      "The authoritative skills source is missing; preserve installed copies."
    );
  const full = treeFiles(source);
  if (![...full.keys()].some((rel) => path.posix.basename(rel) === "SKILL.md"))
    throw new Error(
      "The authoritative skills source is empty; preserve installed copies."
    );
  const flat = claudeFiles(source);
  const groups = publicationGroups(full, flat);
  const sourceHash = digest(
    [...full]
      .map(([rel, bytes]) => `${rel}:${digest(bytes)}:${bytes.mode}`)
      .join("\n")
  );
  const engineHash = digest(
    [
      "scripts/agents/sync/sync-agent-skills.mjs",
      "scripts/agents/sync/agent-skills-sync.mjs",
      "scripts/agents/shared/agent-data.mjs",
    ]
      .map(
        (rel) =>
          `${rel}:${digest(fs.readFileSync(path.join(context.root, rel)))}`
      )
      .join("\n")
  );
  const jobs = [
    {
      name: "nested",
      destination: path.join(context.home, ".agents/skills"),
      files: full,
      groups: groups[0],
    },
    {
      name: "claude",
      destination: path.join(context.home, ".claude/skills"),
      files: flat,
      groups: groups[1],
    },
  ];
  const conflicts = [],
    changes = [],
    adoptions = [];
  const personalClaude = personalClaudePlan(context);
  for (const [part, group] of [
    [personalClaude.attribution, "personal-settings/claude-attribution"],
    [personalClaude.hook, "personal-settings/claude-hooks"],
  ])
    if (part.conflict)
      conflicts.push({
        destination: "claude-settings",
        path: ".claude/settings.json",
        group,
        conflict: part.conflict,
      });
  const codexHook = codexHookPlan(context);
  if (codexHook.conflict)
    conflicts.push({
      destination: "codex-hooks",
      path: ".codex/hooks.json",
      group: "personal-settings/codex-hooks",
      conflict: codexHook.conflict,
    });
  for (const job of jobs) {
    job.manifest = safePath(context.state, `${job.name}.json`);
    job.prior = readJSON(job.manifest, emptyManifest());
    if (job.prior.version !== 1 || !job.prior.owned || !job.prior.pending)
      throw new Error(
        "Invalid skills ownership manifest; preserve installed copies."
      );
    job.paths = [
      ...new Set([
        ...Object.keys(job.prior.owned),
        ...Object.keys(job.prior.pending),
        ...job.files.keys(),
      ]),
    ];
    job.group = (rel) =>
      job.groups[rel] ??
      job.prior.groups?.[rel] ??
      `${job.name}:retired:${path.posix.dirname(rel)}`;
    const previousGroup = job.group;
    job.group = (rel) =>
      job.groups[rel] ??
      groups[0][(job.prior.groups?.[rel] ?? "") + "/SKILL.md"] ??
      previousGroup(rel);
    for (const rel of job.paths) {
      const entry = {
        destination: job.name,
        path: rel,
        group: job.group(rel),
        ...inspectFile(job, rel),
      };
      if (entry.conflict) conflicts.push(entry);
      if (entry.change) changes.push(entry);
      if (entry.adopt) adoptions.push(entry);
    }
  }
  const blocked = new Set(conflicts.map((entry) => entry.group));
  for (const job of jobs)
    job.skip = new Set(job.paths.filter((rel) => blocked.has(job.group(rel))));
  const allowed = (list) => list.filter((entry) => !blocked.has(entry.group));
  return {
    ...context,
    status: conflicts.length
      ? "pending"
      : changes.length ||
          adoptions.length ||
          personalClaude.attribution.status === "stale" ||
          personalClaude.hook.status === "stale" ||
          codexHook.status === "stale"
        ? "stale"
        : "synced",
    sourceHash,
    engineHash,
    conflicts,
    blocked: [...blocked],
    changes: allowed(changes),
    adoptions: allowed(adoptions),
    personalClaude,
    codexHook,
    jobs,
  };
}

export function skillsReport(plan) {
  const report = { ...plan };
  delete report.jobs;
  delete report.personalClaude;
  report.personalAttribution = settingsReport(
    plan.personalClaude.file,
    plan.personalClaude.attribution
  );
  report.claudeHook = settingsReport(
    plan.personalClaude.file,
    plan.personalClaude.hook
  );
  report.codexHook = settingsReport(plan.codexHook.file, plan.codexHook);
  return report;
}

const transient = new Set(["EAGAIN", "EBUSY", "EINTR", "EMFILE", "ENFILE"]);
export function publishSkills(context, expected = {}) {
  const report = publishAttempt(context, expected);
  return report.status === "pending" && transient.has(report.code)
    ? publishAttempt(context, expected)
    : report;
}

function publishAttempt(
  context,
  { expectedHead, expectedSource, expectedEngine } = {}
) {
  if (context.skipped) return skillsReport(skillsPlan(context));
  const local = safePath(context.root, "zlocal/agent-skills-sync/status.json");
  let plan;
  const failure = (error) => {
    const report = {
      status: "pending",
      root: context.root,
      head: context.head,
      reason:
        error.code === "EACCES" || error.code === "EPERM"
          ? "permission"
          : "failure",
      error: error.message,
      ...(error.code ? { code: error.code } : {}),
      ...(plan
        ? {
            sourceHash: plan.sourceHash,
            engineHash: plan.engineHash,
            retryCommand: retryCommand(plan),
          }
        : {}),
    };
    atomicJSON(local, report);
    return report;
  };
  let locked = false;
  try {
    plan = skillsPlan(context);
    if (
      (expectedHead && context.head !== expectedHead) ||
      (expectedSource && plan.sourceHash !== expectedSource) ||
      (expectedEngine && plan.engineHash !== expectedEngine)
    )
      throw new Error(
        "Reviewed skills-sync inputs changed; regenerate the preview before retrying."
      );
    safePath(context.state, "lock/owner.json");
    fs.mkdirSync(context.state, { recursive: true });
    try {
      fs.mkdirSync(path.join(context.state, "lock"));
    } catch (error) {
      if (error.code === "EEXIST")
        throw new Error(
          "Skills-sync lock exists; inspect its owner before recovery.",
          { cause: error }
        );
      throw error;
    }
    locked = true;
    atomicJSON(path.join(context.state, "lock/owner.json"), {
      pid: process.pid,
      root: context.root,
    });
    atomicJSON(path.join(context.state, "source.json"), {
      version: 1,
      root: context.root,
    });
    // Recheck under the lock so another run's writes are never mistaken for drift.
    const fresh = syncContext({ root: context.root, home: context.home });
    if (fresh.skipped || fresh.head !== context.head)
      throw new Error(
        "Skills source ownership or HEAD changed during publication preparation."
      );
    plan = skillsPlan(fresh);
    if (
      (expectedSource && plan.sourceHash !== expectedSource) ||
      (expectedEngine && plan.engineHash !== expectedEngine)
    )
      throw new Error(
        "Reviewed skills-sync inputs changed; regenerate the preview before retrying."
      );
    const backups = new Map();
    for (const entry of plan.changes) {
      const job = plan.jobs.find((job) => job.name === entry.destination);
      const file = safePath(job.destination, entry.path);
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      const bytes = stat ? fs.readFileSync(file) : null;
      if (bytes) bytes.mode = stat.mode & 0o777;
      backups.set(entry.destination + ":" + entry.path, bytes);
    }
    const reports = [];
    const late = [];
    for (const job of plan.jobs) {
      const report = synchronize({ ...job, adoptIdentical: true });
      for (const rel of report.conflicts) {
        const conflict = {
          destination: job.name,
          path: rel,
          group: job.group(rel),
          conflict: "installed file changed during publication",
        };
        late.push(conflict);
        for (const candidate of plan.jobs)
          for (const file of candidate.paths)
            if (candidate.group(file) === conflict.group)
              candidate.skip.add(file);
      }
      reports.push({ destination: job.name, ...report });
    }
    const observed = skillsPlan(
      syncContext({ root: context.root, home: context.home })
    );
    const known = new Set(
      [...plan.conflicts, ...late].map(
        (entry) => entry.destination + ":" + entry.path
      )
    );
    for (const entry of observed.conflicts) {
      if (!known.has(entry.destination + ":" + entry.path)) late.push(entry);
    }
    if (late.length) {
      const blocked = new Set([
        ...plan.blocked,
        ...late.map((entry) => entry.group),
      ]);
      for (const job of plan.jobs) {
        const changed = reports
          .find((report) => report.destination === job.name)
          .changes.filter((rel) => blocked.has(job.group(rel)));
        const rollback = new Map(),
          skip = new Set(job.paths);
        const restored = [],
          preserved = [];
        for (const rel of changed) {
          const file = safePath(job.destination, rel);
          const stat = fs.lstatSync(file, { throwIfNoEntry: false });
          const expected = job.files.get(rel);
          if (
            (stat ? digest(fs.readFileSync(file)) : null) !==
              (expected ? digest(expected) : null) ||
            (stat && expected && (stat.mode & 0o777) !== expected.mode)
          ) {
            preserved.push(rel);
            continue;
          }
          const before = backups.get(job.name + ":" + rel);
          if (before) rollback.set(rel, before);
          skip.delete(rel);
          restored.push(rel);
        }
        if (restored.length)
          synchronize({
            destination: job.destination,
            manifest: job.manifest,
            files: rollback,
            skip,
          });
        const report = reports.find(
          (report) => report.destination === job.name
        );
        report.rolledBack = restored;
        report.preservedConcurrent = preserved;
        report.changes = report.changes.filter(
          (rel) => !blocked.has(job.group(rel))
        );
      }
      plan.conflicts.push(...late);
      plan.blocked = [...blocked];
      plan.changes = plan.changes.filter((entry) => !blocked.has(entry.group));
      plan.adoptions = plan.adoptions.filter(
        (entry) => !blocked.has(entry.group)
      );
    }
    const final = late.length
      ? skillsPlan(syncContext({ root: context.root, home: context.home }))
      : observed;
    if (
      final.sourceHash !== plan.sourceHash ||
      final.engineHash !== plan.engineHash ||
      final.head !== plan.head
    )
      throw new Error(
        "Skills source changed during publication; synchronization is pending a new run."
      );
    if (final.changes.length || final.adoptions.length)
      throw new Error(
        "Installed skills changed during publication; synchronization is pending a new run."
      );
    // Both personal files were planned under the lock before the skills
    // published, so a hand edit made since then stops that file's write.
    const claudeHookChanged = publishPersonalClaude(plan.personalClaude);
    const codexHookChanged = publishCodexHook(plan.codexHook);
    const claude = personalClaudePlan(context);
    const attribution = plan.personalClaude.attribution.conflict
      ? plan.personalClaude.attribution
      : claude.attribution;
    const claudeHook = plan.personalClaude.hook.conflict
      ? plan.personalClaude.hook
      : claude.hook;
    const codexHook = plan.codexHook.conflict
      ? plan.codexHook
      : codexHookPlan(context);
    const report = {
      ...skillsReport(plan),
      status:
        plan.conflicts.length ||
        attribution.conflict ||
        claudeHook.conflict ||
        codexHook.conflict
          ? "pending"
          : "synced",
      personalAttribution: settingsReport(claude.file, attribution),
      claudeHook: settingsReport(claude.file, claudeHook, claudeHookChanged),
      codexHook: settingsReport(
        plan.codexHook.file,
        codexHook,
        codexHookChanged
      ),
      reports,
      completedAt: new Date().toISOString(),
    };
    atomicJSON(path.join(context.state, "status.json"), report);
    atomicJSON(local, report);
    return report;
  } catch (error) {
    return failure(error);
  } finally {
    if (locked)
      fs.rmSync(path.join(context.state, "lock"), { recursive: true });
  }
}

export function retryCommand(plan) {
  const quote = (value) => "'" + value.replaceAll("'", "'\"'\"'") + "'";
  return `node ${quote(path.join(plan.root, "scripts/agents/sync/sync-agent-skills.mjs"))} --project ${quote(plan.root)} --expected-head ${quote(plan.head)} --expected-source ${quote(plan.sourceHash)} --expected-engine ${quote(plan.engineHash)}`;
}

export function recoverSkillsLock(context) {
  const lock = safePath(context.state, "lock/owner.json");
  const owner = readJSON(lock, null);
  if (
    !owner ||
    owner.root !== context.root ||
    !Number.isSafeInteger(owner.pid) ||
    owner.pid <= 0
  )
    throw new Error(
      "Invalid or uncertain lock owner; preserve it for inspection."
    );
  try {
    process.kill(owner.pid, 0);
  } catch (error) {
    if (error.code !== "ESRCH") throw error;
    fs.rmSync(path.dirname(lock), { recursive: true });
    return { status: "recovered", root: context.root };
  }
  throw new Error("Skills-sync owner is still alive; preserve the lock.");
}

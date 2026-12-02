/* Rewrites provider hook, permission and settings files from
   `.agents/sync-policy.json`,
   and writes root CLAUDE.md that imports AGENTS.md. Cursor reads `.cursor/`,
   Claude Code reads CLAUDE.md, `.claude/settings.json`, and `.claude/rules/`
   (rules come from pnpm agents:rules). Codex reads `.codex/hooks.json`, from
   the main checkout even in a linked worktree, so the Codex notice names that
   file there. Codex does not read Cursor or Claude permission files. Those
   paths are projections. Edit the agent sync policy and `.agents/rules`, not
   them.

   `mcpServers` in the policy also writes `.mcp.json`, `.cursor/mcp.json` and a
   marked block in `.codex/config.toml`. Those files can hold other servers and
   settings. The JSON files replace only the policy's server names, and the
   TOML file replaces only the bytes between its markers.
   A server's `disabledTools` becomes Codex's `disabled_tools` and Claude
   `permissions.deny` entries. Cursor's `mcp.json` has no per-tool switch.
   `.agents/mcp-managed.json` records the names written to each JSON file, so a
   server that leaves the policy, or the whole `mcpServers` section, is removed
   from them while servers the generator never wrote stay.

   Run `pnpm agents:providers` to write, `pnpm agents:providers:check` to fail
   when a committed file no longer matches. */

import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(
  process.env.AGENT_PROJECT_ROOT ??
    path.resolve(import.meta.dirname, "../../..")
);
const AGENTS_DIR = path.join(ROOT, ".agents");
const POLICY_PATH = path.join(AGENTS_DIR, "sync-policy.json");

const CURSOR_HOOKS_PATH = path.join(ROOT, ".cursor", "hooks.json");
const CURSOR_PERMISSIONS_PATH = path.join(ROOT, ".cursor", "permissions.json");
const CURSOR_CLI_PATH = path.join(ROOT, ".cursor", "cli.json");
const CLAUDE_SETTINGS_PATH = path.join(ROOT, ".claude", "settings.json");
const CLAUDE_MD_PATH = path.join(ROOT, "CLAUDE.md");
const CODEX_HOOKS_PATH = path.join(ROOT, ".codex", "hooks.json");
const CLAUDE_MCP_PATH = path.join(ROOT, ".mcp.json");
const CURSOR_MCP_PATH = path.join(ROOT, ".cursor", "mcp.json");
const CODEX_CONFIG_PATH = path.join(ROOT, ".codex", "config.toml");
const MCP_MANAGED_PATH = path.join(AGENTS_DIR, "mcp-managed.json");
const MCP_JSON_PATHS = [CLAUDE_MCP_PATH, CURSOR_MCP_PATH];
const MCP_SERVER_NAME = /^[a-z][a-z0-9-]*$/;
const MCP_TOOL_NAME = /^[A-Za-z][A-Za-z0-9_-]*$/;
const CODEX_BLOCK_BEGIN = "# BEGIN agent-sync mcp_servers";
const CODEX_BLOCK_END = "# END agent-sync mcp_servers";
const TOML_ESCAPES: Record<string, string> = {
  "\\": "\\\\",
  '"': '\\"',
  "\b": "\\b",
  "\t": "\\t",
  "\n": "\\n",
  "\f": "\\f",
  "\r": "\\r",
};
const GENERATED_NOTICE =
  "Generated from .agents/sync-policy.json. Do not edit. Run pnpm agents:providers.";
const CLAUDE_MD_NOTICE =
  "<!-- Generated from AGENTS.md. Do not edit. Run pnpm agents:providers. -->";

type Provider = "cursor" | "claude" | "codex";

type PolicyHook = {
  id: string;
  script: string;
  timeout?: number;
  failClosed?: boolean;
  events: Partial<Record<Provider, string>>;
  matcher?: Partial<Record<Provider, string>>;
};

type CursorCliPermissions = {
  allow?: string[];
  deny?: string[];
};

type CursorPermissions = {
  autoRun?: {
    allow_instructions?: string[];
    block_instructions?: string[];
  };
  terminalAllowlist?: string[];
  cli?: CursorCliPermissions;
};

type ClaudePermissions = {
  allow?: string[];
  ask?: string[];
  deny?: string[];
  sandbox?: {
    enabled?: boolean;
    failIfUnavailable?: boolean;
    allowUnsandboxedCommands?: boolean;
    autoAllowBashIfSandboxed?: boolean;
    excludedCommands?: string[];
    filesystem?: { denyRead?: string[] };
    network?: { allowLocalBinding?: boolean; allowMachLookup?: string[] };
  };
};

type CodexPermissions = Record<string, unknown>;

type ClaudeAttribution = {
  commit: string;
  pr: string;
};

type ClaudeSettings = {
  attribution?: ClaudeAttribution;
};

type McpServer = {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  disabledTools?: string[];
};

type Policy = {
  version: number;
  hooks: PolicyHook[];
  mcpServers?: Record<string, McpServer>;
  permissions?: {
    cursor?: CursorPermissions;
    claude?: ClaudePermissions;
    codex?: CodexPermissions;
  };
  settings?: {
    claude?: ClaudeSettings;
  };
};

type PlannedFile = {
  filePath: string;
  contents: string | null;
  atomic?: boolean;
  /* Written before every other file, so an interrupted run still records
     each name the generator may have written. */
  writeAhead?: string;
};

type CursorHookEntry = {
  command: string;
  timeout?: number;
  failClosed?: boolean;
  matcher?: string;
};

type ClaudeHookHandler = {
  type: "command";
  command: string;
  timeout?: number;
};

type CodexHookHandler = {
  type: "command";
  command: string;
  timeout?: number;
};

function relative(filePath: string) {
  return path.relative(ROOT, filePath).split(path.sep).join("/");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, label: string) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} must be a non-empty string`);
  }

  return value;
}

function asOptionalNumber(value: unknown, label: string) {
  if (value === undefined) return undefined;

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be a number`);
  }

  return value;
}

function asOptionalBoolean(value: unknown, label: string) {
  if (value === undefined) return undefined;

  if (typeof value !== "boolean") {
    throw new Error(`${label} must be a boolean`);
  }

  return value;
}

function asStringList(value: unknown, label: string) {
  if (value === undefined) return undefined;

  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${label} must be an array of strings`);
  }

  return value;
}

function asOptionalStringMap(value: unknown, label: string) {
  if (value === undefined) return undefined;

  if (
    !isRecord(value) ||
    Object.values(value).some((item) => typeof item !== "string")
  ) {
    throw new Error(`${label} must be an object of strings`);
  }

  return value as Record<string, string>;
}

function parseProviderMap({ value, label }: { value: unknown; label: string }) {
  if (value === undefined) return undefined;

  if (!isRecord(value)) {
    throw new Error(`${label} must be an object`);
  }

  const result: Partial<Record<Provider, string>> = {};

  for (const provider of ["cursor", "claude", "codex"] as const) {
    if (value[provider] === undefined) continue;

    result[provider] = asString(value[provider], `${label}.${provider}`);
  }

  return result;
}

function parseHook({ value, index }: { value: unknown; index: number }) {
  if (!isRecord(value)) {
    throw new Error(`hooks[${index}] must be an object`);
  }

  const events = parseProviderMap({
    value: value.events,
    label: `hooks[${index}].events`,
  });

  if (!events || Object.keys(events).length === 0) {
    throw new Error(`hooks[${index}].events must name at least one provider`);
  }

  return {
    id: asString(value.id, `hooks[${index}].id`),
    script: asString(value.script, `hooks[${index}].script`),
    timeout: asOptionalNumber(value.timeout, `hooks[${index}].timeout`),
    failClosed: asOptionalBoolean(
      value.failClosed,
      `hooks[${index}].failClosed`
    ),
    events,
    matcher: parseProviderMap({
      value: value.matcher,
      label: `hooks[${index}].matcher`,
    }),
  } satisfies PolicyHook;
}

function parseCursorPermissions(value: unknown): CursorPermissions | undefined {
  if (value === undefined) return undefined;

  if (!isRecord(value)) {
    throw new Error("permissions.cursor must be an object");
  }

  let autoRun: CursorPermissions["autoRun"];

  if (value.autoRun !== undefined) {
    if (!isRecord(value.autoRun)) {
      throw new Error("permissions.cursor.autoRun must be an object");
    }

    autoRun = {
      allow_instructions: asStringList(
        value.autoRun.allow_instructions,
        "permissions.cursor.autoRun.allow_instructions"
      ),
      block_instructions: asStringList(
        value.autoRun.block_instructions,
        "permissions.cursor.autoRun.block_instructions"
      ),
    };
  }

  let cli: CursorCliPermissions | undefined;

  if (value.cli !== undefined) {
    if (!isRecord(value.cli)) {
      throw new Error("permissions.cursor.cli must be an object");
    }

    cli = {
      allow: asStringList(value.cli.allow, "permissions.cursor.cli.allow"),
      deny: asStringList(value.cli.deny, "permissions.cursor.cli.deny"),
    };
  }

  return {
    autoRun,
    terminalAllowlist: asStringList(
      value.terminalAllowlist,
      "permissions.cursor.terminalAllowlist"
    ),
    cli,
  };
}

function parseClaudePermissions(value: unknown): ClaudePermissions | undefined {
  if (value === undefined) return undefined;

  if (!isRecord(value)) {
    throw new Error("permissions.claude must be an object");
  }

  return {
    allow: asStringList(value.allow, "permissions.claude.allow"),
    ask: asStringList(value.ask, "permissions.claude.ask"),
    deny: asStringList(value.deny, "permissions.claude.deny"),
    sandbox: parseClaudeSandbox(value.sandbox),
  };
}

function parseClaudeSandbox(value: unknown): ClaudePermissions["sandbox"] {
  if (value === undefined) return undefined;
  const label = "permissions.claude.sandbox";
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  const filesystem = value.filesystem;
  if (filesystem !== undefined && !isRecord(filesystem)) {
    throw new Error(`${label}.filesystem must be an object`);
  }
  const network = value.network;
  if (network !== undefined && !isRecord(network)) {
    throw new Error(`${label}.network must be an object`);
  }
  return {
    enabled: asOptionalBoolean(value.enabled, `${label}.enabled`),
    failIfUnavailable: asOptionalBoolean(
      value.failIfUnavailable,
      `${label}.failIfUnavailable`
    ),
    allowUnsandboxedCommands: asOptionalBoolean(
      value.allowUnsandboxedCommands,
      `${label}.allowUnsandboxedCommands`
    ),
    autoAllowBashIfSandboxed: asOptionalBoolean(
      value.autoAllowBashIfSandboxed,
      `${label}.autoAllowBashIfSandboxed`
    ),
    excludedCommands: asStringList(
      value.excludedCommands,
      `${label}.excludedCommands`
    ),
    ...(filesystem === undefined
      ? {}
      : {
          filesystem: {
            denyRead: asStringList(
              filesystem.denyRead,
              `${label}.filesystem.denyRead`
            ),
          },
        }),
    ...(network === undefined
      ? {}
      : {
          network: {
            allowLocalBinding: asOptionalBoolean(
              network.allowLocalBinding,
              `${label}.network.allowLocalBinding`
            ),
            allowMachLookup: asStringList(
              network.allowMachLookup,
              `${label}.network.allowMachLookup`
            ),
          },
        }),
  };
}

function parseCodexPermissions(value: unknown): CodexPermissions | undefined {
  if (value === undefined) return undefined;

  if (!isRecord(value)) {
    throw new Error("permissions.codex must be an object");
  }

  return value;
}

function rejectUnknownKeys({
  value,
  allowed,
  label,
}: {
  value: Record<string, unknown>;
  allowed: string[];
  label: string;
}) {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));

  if (unknown.length > 0) {
    throw new Error(`${label} has unknown keys: ${unknown.join(", ")}`);
  }
}

function parseClaudeAttribution(value: unknown): ClaudeAttribution | undefined {
  if (value === undefined) return undefined;
  const label = "settings.claude.attribution";
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  rejectUnknownKeys({ value, allowed: ["commit", "pr"], label });

  for (const key of ["commit", "pr"] as const) {
    if (typeof value[key] !== "string") {
      throw new Error(`${label}.${key} must be a string`);
    }
  }

  return { commit: value.commit as string, pr: value.pr as string };
}

function parseSettings(value: unknown): Policy["settings"] {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("settings must be an object");
  rejectUnknownKeys({ value, allowed: ["claude"], label: "settings" });

  if (value.claude === undefined) return {};
  if (!isRecord(value.claude)) {
    throw new Error("settings.claude must be an object");
  }
  rejectUnknownKeys({
    value: value.claude,
    allowed: ["attribution"],
    label: "settings.claude",
  });

  return {
    claude: { attribution: parseClaudeAttribution(value.claude.attribution) },
  };
}

function parseMcpServers(value: unknown): Policy["mcpServers"] {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("mcpServers must be an object");

  const servers: Record<string, McpServer> = {};

  for (const [name, server] of Object.entries(value)) {
    const label = `mcpServers.${name}`;

    if (!MCP_SERVER_NAME.test(name)) {
      throw new Error(`${label} must be named like ${MCP_SERVER_NAME}`);
    }
    if (!isRecord(server)) throw new Error(`${label} must be an object`);
    rejectUnknownKeys({
      value: server,
      allowed: ["command", "args", "env", "disabledTools"],
      label,
    });

    const disabledTools = asStringList(
      server.disabledTools,
      `${label}.disabledTools`
    );

    if (
      disabledTools?.some((tool) => !MCP_TOOL_NAME.test(tool)) ||
      new Set(disabledTools).size !== (disabledTools?.length ?? 0)
    ) {
      throw new Error(
        `${label}.disabledTools must list distinct tool names like ${MCP_TOOL_NAME}`
      );
    }

    servers[name] = {
      command: asString(server.command, `${label}.command`),
      args: asStringList(server.args, `${label}.args`),
      env: asOptionalStringMap(server.env, `${label}.env`),
      disabledTools,
    };
  }

  return servers;
}

function parsePolicy(value: unknown): Policy {
  if (!isRecord(value)) {
    throw new Error(".agents/sync-policy.json must be an object");
  }

  if (value.version !== 1) {
    throw new Error(".agents/sync-policy.json version must be 1");
  }

  if (!Array.isArray(value.hooks)) {
    throw new Error(".agents/sync-policy.json hooks must be an array");
  }

  const hooks = value.hooks.map((hook, index) =>
    parseHook({ value: hook, index })
  );
  const ids = new Set<string>();

  for (const hook of hooks) {
    if (ids.has(hook.id)) {
      throw new Error(`duplicate hook id: ${hook.id}`);
    }

    ids.add(hook.id);
  }

  let permissions: Policy["permissions"];

  if (value.permissions !== undefined) {
    if (!isRecord(value.permissions)) {
      throw new Error("permissions must be an object");
    }

    permissions = {
      cursor: parseCursorPermissions(value.permissions.cursor),
      claude: parseClaudePermissions(value.permissions.claude),
      codex: parseCodexPermissions(value.permissions.codex),
    };
  }

  return {
    version: 1,
    hooks,
    mcpServers: parseMcpServers(value.mcpServers),
    permissions,
    settings: parseSettings(value.settings),
  };
}

function resolveAgentScript(rel: string) {
  const abs = path.resolve(AGENTS_DIR, rel);
  const prefix = AGENTS_DIR.endsWith(path.sep)
    ? AGENTS_DIR
    : `${AGENTS_DIR}${path.sep}`;

  if (abs !== AGENTS_DIR && !abs.startsWith(prefix)) {
    throw new Error(`hook script escapes .agents/: ${rel}`);
  }

  if (!fs.existsSync(abs)) {
    throw new Error(`hook script is missing: ${relative(abs)}`);
  }

  return abs;
}

function repoCommand(script: string) {
  return `node ${path.posix.join(".agents", script.split(path.sep).join("/"))}`;
}

function claudeCommand(script: string) {
  return `node "$CLAUDE_PROJECT_DIR"/${path.posix.join(".agents", script.split(path.sep).join("/"))}`;
}

function codexCommand(script: string) {
  return `node "$(git rev-parse --show-toplevel)/${path.posix.join(".agents", script.split(path.sep).join("/"))}"`;
}

function addToEventMap<T>({
  map,
  eventName,
  entry,
}: {
  map: Map<string, T[]>;
  eventName: string;
  entry: T;
}) {
  const list = map.get(eventName) ?? [];

  list.push(entry);
  map.set(eventName, list);
}

function eventMapToObject<T>(map: Map<string, T[]>) {
  return Object.fromEntries(map);
}

function renderCursorHooks(hooks: PolicyHook[]) {
  const byEvent = new Map<string, CursorHookEntry[]>();

  for (const hook of hooks) {
    const eventName = hook.events.cursor;

    if (!eventName) continue;

    resolveAgentScript(hook.script);

    const entry: CursorHookEntry = {
      command: repoCommand(hook.script),
    };

    if (hook.timeout !== undefined) entry.timeout = hook.timeout;
    if (hook.failClosed !== undefined) entry.failClosed = hook.failClosed;
    if (hook.matcher?.cursor) entry.matcher = hook.matcher.cursor;

    addToEventMap({ map: byEvent, eventName, entry });
  }

  if (byEvent.size === 0) return null;

  return {
    description: GENERATED_NOTICE,
    version: 1,
    hooks: eventMapToObject(byEvent),
  };
}

function renderClaudeSettings({
  hooks,
  claude,
  settings,
  mcpServers,
}: {
  hooks: PolicyHook[];
  claude: ClaudePermissions | undefined;
  settings: ClaudeSettings | undefined;
  mcpServers: Policy["mcpServers"];
}) {
  const byEvent = new Map<
    string,
    Array<{ matcher?: string; hooks: ClaudeHookHandler[] }>
  >();

  for (const hook of hooks) {
    const eventName = hook.events.claude;

    if (!eventName) continue;

    resolveAgentScript(hook.script);

    const handler: ClaudeHookHandler = {
      type: "command",
      command: claudeCommand(hook.script),
    };

    if (hook.timeout !== undefined) handler.timeout = hook.timeout;

    addToEventMap({
      map: byEvent,
      eventName,
      entry: {
        ...(hook.matcher?.claude ? { matcher: hook.matcher.claude } : {}),
        hooks: [handler],
      },
    });
  }

  const permissions = renderClaudePermissions({ claude, mcpServers });

  if (
    byEvent.size === 0 &&
    permissions === null &&
    claude?.sandbox === undefined &&
    settings?.attribution === undefined
  )
    return null;

  return omitUndefined({
    description: GENERATED_NOTICE,
    attribution: settings?.attribution,
    permissions: permissions ?? undefined,
    sandbox: claude?.sandbox,
    hooks: byEvent.size > 0 ? eventMapToObject(byEvent) : undefined,
  });
}

/* Appends a deny entry for each MCP server's disabled tool after the policy's
   own deny list, dropping repeats. */
function renderClaudePermissions({
  claude,
  mcpServers,
}: {
  claude: ClaudePermissions | undefined;
  mcpServers: Policy["mcpServers"];
}) {
  const allow = claude?.allow;
  const ask = claude?.ask;
  const disabled = Object.entries(mcpServers ?? {}).flatMap(([name, server]) =>
    (server.disabledTools ?? []).map((tool) => `mcp__${name}__${tool}`)
  );
  const deny = [...new Set([...(claude?.deny ?? []), ...disabled])];

  if (!hasItems(allow) && !hasItems(ask) && !hasItems(deny)) return null;

  return omitUndefined({
    allow: hasItems(allow) ? allow : undefined,
    ask: hasItems(ask) ? ask : undefined,
    deny: hasItems(deny) ? deny : undefined,
  });
}

function renderCodexHooks(hooks: PolicyHook[]) {
  const byEvent = new Map<
    string,
    Array<{ matcher?: string; hooks: CodexHookHandler[] }>
  >();

  for (const hook of hooks) {
    const eventName = hook.events.codex;

    if (!eventName) continue;

    resolveAgentScript(hook.script);

    const handler: CodexHookHandler = {
      type: "command",
      command: codexCommand(hook.script),
    };

    if (hook.timeout !== undefined) handler.timeout = hook.timeout;

    addToEventMap({
      map: byEvent,
      eventName,
      entry: {
        ...(hook.matcher?.codex ? { matcher: hook.matcher.codex } : {}),
        hooks: [handler],
      },
    });
  }

  if (byEvent.size === 0) return null;

  return {
    description: GENERATED_NOTICE,
    hooks: eventMapToObject(byEvent),
  };
}

function omitUndefined<T extends Record<string, unknown>>(value: T) {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined)
  );
}

function hasItems(value: string[] | undefined): value is string[] {
  return Array.isArray(value) && value.length > 0;
}

function renderCursorPermissions(cursor: CursorPermissions | undefined) {
  const allow = cursor?.autoRun?.allow_instructions;
  const block = cursor?.autoRun?.block_instructions;
  const hasAutoRun = hasItems(allow) || hasItems(block);
  const terminalAllowlist = cursor?.terminalAllowlist;

  if (!hasAutoRun && !hasItems(terminalAllowlist)) return null;

  return omitUndefined({
    autoRun: hasAutoRun
      ? omitUndefined({
          allow_instructions: allow,
          block_instructions: block,
        })
      : undefined,
    terminalAllowlist: hasItems(terminalAllowlist)
      ? terminalAllowlist
      : undefined,
  });
}

function renderClaudeMd() {
  return `@AGENTS.md\n\n${CLAUDE_MD_NOTICE}\n`;
}

function renderCursorCli(cli: CursorCliPermissions | undefined) {
  if (!cli) return null;
  if (!hasItems(cli.allow) && !hasItems(cli.deny)) return null;

  return {
    description: GENERATED_NOTICE,
    permissions: omitUndefined({
      allow: cli.allow,
      deny: cli.deny,
    }),
  };
}

function formatJson(value: unknown) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/* Removes the names the generator wrote before and the policy dropped, then
   replaces the policy's servers by name. Every other server and top-level key
   stays, so a user's own entries survive regeneration. */
function mergeMcpJson({
  filePath,
  servers,
  managed,
}: {
  filePath: string;
  servers: Record<string, McpServer>;
  managed: string[];
}) {
  let existing: unknown = {};

  if (fs.existsSync(filePath)) {
    try {
      existing = JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch (error) {
      throw new Error(`${relative(filePath)} is not valid JSON.`, {
        cause: error,
      });
    }
  }

  if (!isRecord(existing)) {
    throw new Error(`${relative(filePath)} must hold a JSON object.`);
  }
  if (existing.mcpServers !== undefined && !isRecord(existing.mcpServers)) {
    throw new Error(`${relative(filePath)} mcpServers must be an object.`);
  }

  const kept = Object.entries(existing.mcpServers ?? {}).filter(
    ([name]) => Object.hasOwn(servers, name) || !managed.includes(name)
  );
  const written = Object.entries(servers).map(
    ([name, { command, args, env }]) => [name, { command, args, env }]
  );

  return formatJson({
    ...existing,
    mcpServers: { ...Object.fromEntries(kept), ...Object.fromEntries(written) },
  });
}

/* Reads the names each JSON file got from earlier runs. A missing record means
   no history. */
function loadMcpManaged() {
  const label = relative(MCP_MANAGED_PATH);

  if (!fs.existsSync(MCP_MANAGED_PATH)) return null;

  let value: unknown;

  try {
    value = JSON.parse(fs.readFileSync(MCP_MANAGED_PATH, "utf8"));
  } catch (error) {
    throw new Error(`${label} is not valid JSON.`, { cause: error });
  }

  if (!isRecord(value)) throw new Error(`${label} must hold a JSON object.`);
  rejectUnknownKeys({ value, allowed: ["version", "managed"], label });
  if (value.version !== 1) throw new Error(`${label} version must be 1.`);
  if (!isRecord(value.managed)) {
    throw new Error(`${label} managed must be an object.`);
  }

  const keys = MCP_JSON_PATHS.map(relative);

  rejectUnknownKeys({
    value: value.managed,
    allowed: keys,
    label: `${label} managed`,
  });

  const managed: Record<string, string[]> = {};

  for (const key of keys) {
    const names = value.managed[key];

    if (
      !Array.isArray(names) ||
      names.some(
        (name) => typeof name !== "string" || !MCP_SERVER_NAME.test(name)
      ) ||
      new Set(names).size !== names.length
    ) {
      throw new Error(
        `${label} managed["${key}"] must list distinct server names like ${MCP_SERVER_NAME}.`
      );
    }

    managed[key] = names;
  }

  return managed;
}

function formatMcpManaged(managed: Record<string, string[]>) {
  return formatJson({ version: 1, managed });
}

/* Plans the MCP outputs and their ownership record. With no record and no
   `mcpServers`, nothing is planned. An empty desired set keeps the files and
   empties what the generator owns in them. */
function plannedMcpFiles(policy: Policy): PlannedFile[] {
  const previous = loadMcpManaged();

  if (policy.mcpServers === undefined && previous === null) return [];

  const servers = policy.mcpServers ?? {};
  const names = Object.keys(servers).sort();
  const files: PlannedFile[] = [];
  const next: Record<string, string[]> = {};
  const union: Record<string, string[]> = {};

  for (const filePath of MCP_JSON_PATHS) {
    const key = relative(filePath);
    const managed = previous?.[key] ?? [];

    next[key] = names;
    union[key] = [...new Set([...managed, ...names])].sort();
    if (names.length === 0 && !fs.existsSync(filePath)) continue;
    files.push({
      filePath,
      contents: mergeMcpJson({ filePath, servers, managed }),
      atomic: true,
    });
  }

  const codexConfig = fs.existsSync(CODEX_CONFIG_PATH)
    ? fs.readFileSync(CODEX_CONFIG_PATH, "utf8")
    : "";
  const hasCodexMarker = new RegExp(
    `^(?:${CODEX_BLOCK_BEGIN}|${CODEX_BLOCK_END})`,
    "m"
  ).test(codexConfig);

  if (names.length > 0 || hasCodexMarker) {
    files.push({
      filePath: CODEX_CONFIG_PATH,
      contents: mergeCodexConfig(servers),
    });
  }

  files.push({
    filePath: MCP_MANAGED_PATH,
    contents: formatMcpManaged(next),
    atomic: true,
    writeAhead: formatMcpManaged(union),
  });

  return files;
}

function tomlString(value: string) {
  return `"${value.replace(
    /[\\"\p{Cc}]/gu,
    (char) =>
      TOML_ESCAPES[char] ??
      `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`
  )}"`;
}

function renderCodexBlock(servers: Record<string, McpServer>) {
  const tables = Object.entries(servers).map(([name, server]) => {
    const lines = [
      `[mcp_servers.${name}]`,
      `command = ${tomlString(server.command)}`,
    ];

    if (server.args) {
      lines.push(`args = [${server.args.map(tomlString).join(", ")}]`);
    }
    if (server.env) {
      const pairs = Object.entries(server.env).map(
        ([key, item]) => `${tomlString(key)} = ${tomlString(item)}`
      );

      lines.push(`env = { ${pairs.join(", ")} }`);
    }
    if (hasItems(server.disabledTools)) {
      lines.push(
        `disabled_tools = [${server.disabledTools.map(tomlString).join(", ")}]`
      );
    }

    return lines.join("\n");
  });

  return [
    `${CODEX_BLOCK_BEGIN} (generated by pnpm agents:providers)`,
    tables.join("\n\n"),
    CODEX_BLOCK_END,
  ].join("\n");
}

/* Replaces only the marked block, or appends it, so the user's own Codex
   settings outside the markers keep their bytes. */
function mergeCodexConfig(servers: Record<string, McpServer>) {
  const label = relative(CODEX_CONFIG_PATH);
  const existing = fs.existsSync(CODEX_CONFIG_PATH)
    ? fs.readFileSync(CODEX_CONFIG_PATH, "utf8")
    : "";
  const begins = [
    ...existing.matchAll(new RegExp(`^${CODEX_BLOCK_BEGIN}.*$`, "gm")),
  ];
  const ends = [
    ...existing.matchAll(new RegExp(`^${CODEX_BLOCK_END}.*$`, "gm")),
  ];
  const block = renderCodexBlock(servers);
  let before = existing;
  let after = "\n";
  let afterLine = 1;

  if (begins.length > 0 || ends.length > 0) {
    const [begin] = begins;
    const [end] = ends;

    if (begins.length !== 1 || ends.length !== 1 || end.index < begin.index) {
      throw new Error(
        `${label} has a broken or duplicated agent-sync mcp_servers marker. Fix the markers by hand, then rerun.`
      );
    }

    before = existing.slice(0, begin.index);
    after = existing.slice(end.index + end[0].length);
    afterLine = existing.slice(0, end.index).split("\n").length;
  } else if (existing !== "") {
    before = `${existing}${existing.endsWith("\n") ? "" : "\n"}\n`;
  }

  const names = Object.keys(servers);
  /* Keys after the end marker and before the next header land in the
     block's last table. */
  const outside = [
    ...tomlStatements({ text: before, firstLine: 1, table: [] }),
    ...tomlStatements({
      text: after,
      firstLine: afterLine,
      table: names.length > 0 ? ["mcp_servers", names[names.length - 1]] : [],
    }),
  ];

  for (const statement of outside) {
    const at = `${label}:${statement.line}`;
    const [root, name] = statement.keys;

    if (statement.kind === "unknown") {
      throw new Error(
        `${at} touches mcp_servers in a way the generator can't read. Fix or remove that line, then rerun.`
      );
    }
    if (root !== "mcp_servers") continue;

    if (name === undefined && statement.kind !== "table") {
      throw new Error(
        `${at} sets mcp_servers as a value or array of tables, which the agent-sync block can't extend. Move those servers to [mcp_servers.<name>] tables, then rerun.`
      );
    }
    if (name !== undefined && names.includes(name)) {
      throw new Error(
        `${at} defines mcp_servers.${name} outside the agent-sync block. Remove it, then rerun.`
      );
    }
  }

  return `${before}${block}${after}`;
}

type TomlStatement = {
  line: number;
  kind: "table" | "array" | "key" | "unknown";
  keys: string[];
};

const TOML_KEY_ESCAPES: Record<string, string> = {
  b: "\b",
  t: "\t",
  n: "\n",
  f: "\f",
  r: "\r",
  e: "\u001b",
  '"': '"',
  "\\": "\\",
};
const TOML_BARE_KEY = /[A-Za-z0-9_-]+/y;

/* Reads just enough TOML to list every table header and every key's full
   path, so the collision check sees bare, quoted, escaped and dotted
   spellings and inline tables alike. Values are skipped, not parsed. A
   statement it can't read comes back as `unknown` when it mentions mcp or a
   unicode escape, or sits in an mcp_servers table, so the caller fails
   closed. */
function tomlStatements({
  text,
  firstLine,
  table: initialTable,
}: {
  text: string;
  firstLine: number;
  table: string[];
}) {
  const statements: TomlStatement[] = [];
  let i = 0;
  let line = firstLine;
  let table = initialTable;

  const skipBlank = () => {
    while (text[i] === " " || text[i] === "\t") i++;
  };
  const skipToLineEnd = () => {
    while (i < text.length && text[i] !== "\n") i++;
  };

  const readQuotedKey = (quote: string) => {
    let key = "";

    i++;
    while (i < text.length && text[i] !== quote) {
      if (text[i] === "\n") return undefined;
      if (quote === '"' && text[i] === "\\") {
        const escape = text[i + 1];
        const width = escape === "u" ? 4 : escape === "U" ? 8 : 0;

        if (width > 0) {
          const hex = text.slice(i + 2, i + 2 + width);
          const code = Number.parseInt(hex, 16);

          if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== width) {
            return undefined;
          }
          if (code > 0x10ffff) return undefined;
          key += String.fromCodePoint(code);
          i += 2 + width;
          continue;
        }
        if (TOML_KEY_ESCAPES[escape] === undefined) return undefined;
        key += TOML_KEY_ESCAPES[escape];
        i += 2;
        continue;
      }
      key += text[i];
      i++;
    }
    if (text[i] !== quote) return undefined;
    i++;

    return key;
  };

  const readKey = () => {
    const keys: string[] = [];

    for (;;) {
      skipBlank();

      let key: string | undefined;

      if (text[i] === '"' || text[i] === "'") {
        key = readQuotedKey(text[i]);
      } else {
        TOML_BARE_KEY.lastIndex = i;
        key = TOML_BARE_KEY.exec(text)?.[0];
        if (key !== undefined) i += key.length;
      }
      if (key === undefined) return undefined;
      keys.push(key);
      skipBlank();
      if (text[i] !== ".") return keys;
      i++;
    }
  };

  /* Moves past one value, including multi-line strings and arrays or inline
     tables that span lines. Returns false when the text ends inside one. */
  const skipValue = () => {
    let depth = 0;

    while (i < text.length) {
      const char = text[i];

      if (char === '"' || char === "'") {
        const triple = text.startsWith(char.repeat(3), i);
        const close = triple ? char.repeat(3) : char;

        i += close.length;
        for (;;) {
          if (i >= text.length) return false;
          if (char === '"' && text[i] === "\\") {
            if (text[i + 1] === "\n") line++;
            i += 2;
            continue;
          }
          if (text[i] === "\n") {
            if (!triple) return false;
            line++;
          }
          if (text.startsWith(close, i)) {
            i += close.length;
            /* A closing run of four or five quotes ends with the last three. */
            for (
              let extra = 0;
              triple && extra < 2 && text[i] === char;
              extra++
            ) {
              i++;
            }
            break;
          }
          i++;
        }
        continue;
      }
      if (char === "#") {
        skipToLineEnd();
        continue;
      }
      if (char === "[" || char === "{") depth++;
      if (char === "]" || char === "}") depth--;
      if (char === "\n") {
        if (depth <= 0) return true;
        line++;
      }
      i++;
    }

    return depth <= 0;
  };

  while (i < text.length) {
    const char = text[i];

    if (char === "\n") {
      line++;
      i++;
      continue;
    }
    if (char === " " || char === "\t" || char === "\r") {
      i++;
      continue;
    }
    if (char === "#") {
      skipToLineEnd();
      continue;
    }

    const start = i;
    const startLine = line;
    let statement: TomlStatement | undefined;

    if (char === "[") {
      const array = text[i + 1] === "[";
      const close = array ? "]]" : "]";

      i += close.length;

      const keys = readKey();

      skipBlank();
      if (keys && text.startsWith(close, i)) {
        i += close.length;
        table = keys;
        statement = { line: startLine, kind: array ? "array" : "table", keys };
      }
    } else {
      const keys = readKey();

      skipBlank();
      if (keys && text[i] === "=") {
        i++;
        if (skipValue()) {
          statement = {
            line: startLine,
            kind: "key",
            keys: [...table, ...keys],
          };
        }
      }
    }

    if (statement) {
      statements.push(statement);
      continue;
    }

    /* The rest of the line, or the rest of the text when a value ran off
       the end. */
    i = Math.max(i, start);
    skipToLineEnd();
    if (/mcp|\\[uU]/.test(text.slice(start, i)) || table[0] === "mcp_servers") {
      statements.push({ line: startLine, kind: "unknown", keys: [] });
    }
  }

  return statements;
}

function writeFile({
  filePath,
  contents,
}: {
  filePath: string;
  contents: string;
}) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

/* Renames a sibling temporary file over the target, so an interrupted run
   leaves the old bytes or the new ones. An existing target keeps its
   permission bits, so a private 0600 file stays private. */
function writeFileAtomic({
  filePath,
  contents,
}: {
  filePath: string;
  contents: string;
}) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const temp = `${filePath}.${randomUUID()}.tmp`;
  const mode = fs.existsSync(filePath)
    ? fs.statSync(filePath).mode & 0o7777
    : undefined;

  try {
    fs.writeFileSync(temp, contents, { mode: mode ?? 0o666 });
    if (mode !== undefined) fs.chmodSync(temp, mode);
    fs.renameSync(temp, filePath);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}

function writePlannedFile(file: PlannedFile) {
  if (file.contents === null) {
    removeFile(file.filePath);
  } else if (file.atomic) {
    writeFileAtomic({ filePath: file.filePath, contents: file.contents });
  } else {
    writeFile({ filePath: file.filePath, contents: file.contents });
  }
}

function removeFile(filePath: string) {
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  let dir = path.dirname(filePath);

  while (dir !== ROOT && dir.startsWith(ROOT)) {
    if (!fs.existsSync(dir)) break;

    if (fs.readdirSync(dir).length > 0) break;

    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }
}

/* Claude Code's sandbox denies writes to its own `.claude/settings.json`, so
   the first run inside it fails here. The message gives the agent the next
   step instead of a bare stack trace. */
const WRITE_DENIED_CODES = new Set(["EPERM", "EACCES", "EROFS"]);

function writeDeniedCode(error: unknown) {
  if (!(error instanceof Error) || !("code" in error)) return null;

  const { code } = error;

  return typeof code === "string" && WRITE_DENIED_CODES.has(code) ? code : null;
}

function writeDeniedMessage({
  filePath,
  code,
}: {
  filePath: string;
  code: string;
}) {
  return `Could not write ${relative(filePath)} (${code}). A sandbox can deny writes to provider files, and Claude Code's sandbox always denies .claude/settings.json. Rerun \`pnpm agents:providers\` once outside the sandbox through the host's permission prompt. Do not change sandbox or permission settings to get past it.\n`;
}

const GIT_ENV_KEYS = ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"];

function git(root: string, args: string[]) {
  const env = { ...process.env };

  for (const key of GIT_ENV_KEYS) delete env[key];

  return execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    env,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

function realOrSelf(filePath: string) {
  try {
    return fs.realpathSync(filePath);
  } catch {
    return path.resolve(filePath);
  }
}

/* Codex loads project hooks from the main checkout, so a linked worktree's
   notice names that checkout. Returns null outside Git, when git fails, or in
   the main checkout. A path of null means the main checkout can't be located:
   with a separate Git directory, `git worktree list` names the common dir. */
function mainCheckout(root: string): { path: string | null } | null {
  try {
    const [gitDir, commonDir] = git(root, [
      "rev-parse",
      "--path-format=absolute",
      "--git-dir",
      "--git-common-dir",
    ])
      .split("\n")
      .map((line) => line.trim());

    if (!gitDir || !commonDir) return null;

    const common = realOrSelf(commonDir);

    if (realOrSelf(gitDir) === common) return null;

    const first = git(root, ["worktree", "list", "--porcelain"])
      .split("\n")
      .find((line) => line.startsWith("worktree "));

    if (first === undefined) return { path: null };

    const main = realOrSelf(first.slice("worktree ".length));

    return { path: main === common ? null : main };
  } catch {
    return null;
  }
}

function fileMatches({
  filePath,
  contents,
}: {
  filePath: string;
  contents: string | null;
}) {
  const exists = fs.existsSync(filePath);

  if (contents === null) return !exists;

  return exists && fs.readFileSync(filePath, "utf8") === contents;
}

function loadPolicy() {
  if (!fs.existsSync(POLICY_PATH)) {
    throw new Error(`${relative(POLICY_PATH)} is missing.`);
  }

  try {
    return parsePolicy(JSON.parse(fs.readFileSync(POLICY_PATH, "utf8")));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`${relative(POLICY_PATH)} is not valid JSON.`, {
        cause: error,
      });
    }

    throw error;
  }
}

function plannedFiles(policy: Policy): PlannedFile[] {
  const cursor = policy.permissions?.cursor;
  const claude = policy.permissions?.claude;
  const cli = renderCursorCli(cursor?.cli);

  const jsonFiles = [
    { filePath: CURSOR_HOOKS_PATH, value: renderCursorHooks(policy.hooks) },
    {
      filePath: CURSOR_PERMISSIONS_PATH,
      value: renderCursorPermissions(cursor),
    },
    {
      filePath: CLAUDE_SETTINGS_PATH,
      value: renderClaudeSettings({
        hooks: policy.hooks,
        claude,
        settings: policy.settings?.claude,
        mcpServers: policy.mcpServers,
      }),
    },
    { filePath: CODEX_HOOKS_PATH, value: renderCodexHooks(policy.hooks) },
    {
      filePath: CURSOR_CLI_PATH,
      value: cli,
    },
  ].map((file) => ({
    filePath: file.filePath,
    contents: file.value === null ? null : formatJson(file.value),
  }));

  return [
    { filePath: CLAUDE_MD_PATH, contents: renderClaudeMd() },
    ...jsonFiles,
    ...plannedMcpFiles(policy),
  ];
}

function main() {
  const isCheck = process.argv.includes("--check");
  let policy: Policy;

  try {
    policy = loadPolicy();
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exitCode = 1;

    return;
  }

  let files: PlannedFile[];

  try {
    files = plannedFiles(policy);
  } catch (error) {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`
    );
    process.exitCode = 1;

    return;
  }

  const written = files.filter((file) => file.contents !== null);
  const skipped = files.filter((file) => file.contents === null);
  const hooksDir = path.join(AGENTS_DIR, "hooks");
  const hasHookScripts =
    fs.existsSync(hooksDir) &&
    fs.readdirSync(hooksDir).some((name) => !name.startsWith("."));
  const skippedPaths = [
    ...skipped.map((file) => relative(file.filePath)),
    ...(policy.hooks.length === 0 && !hasHookScripts ? [".agents/hooks"] : []),
  ];

  function writeSkipNotice() {
    if (skippedPaths.length === 0) return;

    process.stdout.write(
      `Not created (no content): ${skippedPaths.join(", ")}\n`
    );
  }

  function writeCodexNotice() {
    const hasCodexHooks = files.some(
      (file) => file.filePath === CODEX_HOOKS_PATH && file.contents !== null
    );
    const hasCodexPermissions = policy.permissions?.codex !== undefined;

    if (!hasCodexHooks && !hasCodexPermissions && !policy.mcpServers) return;

    const trust =
      "Do not pass --dangerously-bypass-hook-trust. Host sandbox and tool approval override repository files. permissions.codex is user-owned and is not written to a Codex file.";
    const main = mainCheckout(ROOT);

    if (main === null) {
      process.stdout.write(
        `Codex: project \`.codex/\` must be trusted, and \`/hooks\` must trust generated hooks after they change. ${trust}\n`
      );

      return;
    }

    const linked = (hooksFile: string) =>
      `Codex: this is a linked worktree, and Codex loads its hooks from the main checkout's \`${hooksFile}\`, not this worktree's. Project \`.codex/\` must be trusted, and \`/hooks\` in the main checkout must trust generated hooks after they change. ${trust}`;

    if (main.path === null) {
      process.stdout.write(
        `${linked(".codex/hooks.json")} If this worktree's hooks differ from the main checkout's, they won't load in Codex until merged, and then need \`/hooks\` trust in the main checkout.\n`
      );

      return;
    }

    const mainHooks = path.join(main.path, ".codex", "hooks.json");
    const planned = files.find((file) => file.filePath === CODEX_HOOKS_PATH);
    const differs =
      hasCodexHooks &&
      planned !== undefined &&
      !fileMatches({ filePath: mainHooks, contents: planned.contents });

    process.stdout.write(
      `${linked(mainHooks)}${differs ? " This worktree's hooks differ from the main checkout's, so they won't load in Codex until they are merged, and then they need `/hooks` trust in the main checkout." : ""}\n`
    );
  }

  if (!isCheck) {
    /* The record first takes the union of old and new names, then the
       outputs change, then the record takes the new names. */
    const writeAhead = files.flatMap((file) =>
      file.writeAhead === undefined ||
      fileMatches({ filePath: file.filePath, contents: file.writeAhead })
        ? []
        : [{ ...file, contents: file.writeAhead }]
    );

    for (const file of [...writeAhead, ...files]) {
      try {
        writePlannedFile(file);
      } catch (error) {
        const code = writeDeniedCode(error);

        if (code === null) throw error;

        process.stderr.write(
          writeDeniedMessage({ filePath: file.filePath, code })
        );
        process.exitCode = 1;

        return;
      }
    }

    process.stdout.write(
      written.length > 0
        ? `Wrote ${written.map((file) => relative(file.filePath)).join(", ")} from ${relative(POLICY_PATH)} (${policy.hooks.length} hooks)\n`
        : `No provider files to write from ${relative(POLICY_PATH)} (${policy.hooks.length} hooks)\n`
    );
    writeSkipNotice();
    writeCodexNotice();

    return;
  }

  const stale = files.filter((file) => !fileMatches(file));

  if (stale.length === 0) {
    process.stdout.write(
      `Provider files match ${relative(POLICY_PATH)} (${policy.hooks.length} hooks)\n`
    );
    writeSkipNotice();
    writeCodexNotice();

    return;
  }

  process.stderr.write(
    `Provider files are stale: ${stale.map((file) => relative(file.filePath)).join(", ")}. Run \`pnpm agents:providers\` and commit the result.\n`
  );
  process.exitCode = 1;
}

main();

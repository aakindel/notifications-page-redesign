// Explicit migration only. The default operation prepares a read-only plan.

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scriptEntries } from "./script-layout.mjs";

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

function safeFile(root, relative) {
  if (path.isAbsolute(relative) || relative.split(/[\\/]/).includes(".."))
    throw new Error(`Unsafe migration path: ${relative}`);
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep))
    throw new Error("Path escapes project.");
  for (let current = file; current !== root; current = path.dirname(current)) {
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink())
      throw new Error(`Symlink preserved: ${current}`);
  }
  return file;
}

export function planScriptMigration(root, { source, entries = scriptEntries }) {
  root = fs.realpathSync(root);
  source = fs.realpathSync(source);
  const moves = [];
  for (const [name, entry] of Object.entries(entries)) {
    const old = safeFile(root, `scripts/${name}`);
    if (!fs.existsSync(old)) continue;
    if (!fs.statSync(old).isFile())
      throw new Error(`Non-file preserved: ${old}`);
    const before = fs.readFileSync(old);
    if (!entry.legacyHashes.includes(hash(before)))
      throw new Error(
        `Customized or unknown legacy script preserved: scripts/${name}`
      );
    let sourceRel = entry.path;
    if (fs.existsSync(path.join(root, "convex"))) {
      const convex = `.agents/_root-agents/skills/agent-skills/agent-isolation/add-agent-isolation/references/convex/${entry.path}`;
      if (fs.existsSync(path.join(source, convex))) sourceRel = convex;
    }
    const incoming = safeFile(source, sourceRel);
    const after = fs.readFileSync(incoming);
    const dest = safeFile(root, entry.path);
    if (fs.existsSync(dest) && !fs.readFileSync(dest).equals(after))
      throw new Error(`Customized destination preserved: ${entry.path}`);
    moves.push({
      old: `scripts/${name}`,
      new: entry.path,
      before,
      after,
      mode: fs.statSync(old).mode & 0o777,
    });
  }
  const changes = [];
  const additions = [];
  if (moves.length) {
    const needed = new Set([
      "script-layout.mjs",
      "script-layout.json",
      "migrate-script-layout.mjs",
      "agent-runtime.mjs",
    ]);
    const collectDependencies = (name) => {
      for (const dependency of entries[name]?.dependencies ?? []) {
        if (!entries[dependency])
          throw new Error("Unknown migration dependency: " + dependency);
        if (!needed.has(dependency)) {
          needed.add(dependency);
          collectDependencies(dependency);
        }
      }
    };
    for (const move of moves) collectDependencies(path.basename(move.old));
    for (const name of needed) {
      if (!entries[name]) continue;
      if (moves.some((move) => move.new === entries[name].path)) continue;
      const relative = entries[name].path;
      const incoming = safeFile(source, relative);
      const after = fs.readFileSync(incoming);
      const destination = safeFile(root, relative);
      if (fs.existsSync(destination)) {
        if (!fs.readFileSync(destination).equals(after))
          throw new Error(`Customized layout helper preserved: ${relative}`);
      } else
        additions.push({
          new: relative,
          after,
          mode: fs.statSync(incoming).mode & 0o777,
        });
    }
    const files = [
      "package.json",
      ".prettierrc.json",
      "lint-staged.config.mjs",
      "lint-staged.config.js",
      "playwright.config.ts",
      "playwright.agent.config.ts",
      "playwright.alignment.config.ts",
      ".cursor/worktrees.json",
      ".agents/environment.json",
      "README.md",
    ];
    const walk = (rel) => {
      const directory = safeFile(root, rel);
      if (!fs.existsSync(directory)) return;
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (entry.name === "_") continue;
        const child = `${rel}/${entry.name}`;
        if (entry.isSymbolicLink())
          throw new Error(`Symlink preserved: ${child}`);
        if (entry.isDirectory()) walk(child);
        else if (entry.isFile()) files.push(child);
      }
    };
    for (const rel of [".agents/hooks", ".agents/rules", ".husky"]) walk(rel);
    for (const relative of new Set(files)) {
      const file = safeFile(root, relative);
      if (!fs.existsSync(file)) continue;
      const before = fs.readFileSync(file);
      let text = before.toString();
      for (const [name, entry] of Object.entries(entries))
        text = text.replaceAll(`scripts/${name}`, entry.path);
      const after = Buffer.from(text);
      if (!before.equals(after))
        changes.push({
          new: relative,
          before,
          after,
          mode: fs.statSync(file).mode & 0o777,
        });
    }
  }
  return { root, source, moves, changes, additions };
}

export function applyScriptMigration(
  plan,
  { rename = fs.renameSync, unlink = fs.unlinkSync } = {}
) {
  const { root, moves, changes, additions = [], deletions = [] } = plan;
  if (![...moves, ...changes, ...additions, ...deletions].length)
    return { moved: [], changed: [] };
  for (const item of [...moves, ...changes, ...deletions]) {
    if (
      !fs.readFileSync(safeFile(root, item.old ?? item.new)).equals(item.before)
    )
      throw new Error("Project changed after planning; no files changed.");
    if (
      item.old &&
      fs.existsSync(safeFile(root, item.new)) &&
      !fs.readFileSync(safeFile(root, item.new)).equals(item.after)
    )
      throw new Error("Destination changed after planning; no files changed.");
  }
  for (const item of additions) {
    if (fs.existsSync(safeFile(root, item.new)))
      throw new Error("Destination changed after planning; no files changed.");
  }
  const backup = safeFile(
    root,
    `zlocal/artifacts/script-layout-migrations/${randomUUID()}`
  );
  fs.mkdirSync(backup, { recursive: true });
  const records = [...moves, ...changes, ...additions, ...deletions].map(
    (item) => ({
      ...item,
      priorDestination:
        item.old && fs.existsSync(safeFile(root, item.new))
          ? fs.readFileSync(safeFile(root, item.new))
          : undefined,
      priorDestinationMode:
        item.old && fs.existsSync(safeFile(root, item.new))
          ? fs.statSync(safeFile(root, item.new)).mode & 0o777
          : undefined,
    })
  );
  const write = (relative, bytes, mode) => {
    const file = safeFile(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.layout-${randomUUID()}`;
    try {
      fs.writeFileSync(temporary, bytes, { flag: "wx", mode });
      fs.chmodSync(temporary, mode);
      rename(temporary, file);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  };
  fs.writeFileSync(
    path.join(backup, "originals.json"),
    JSON.stringify(
      records.map((item) => ({
        ...item,
        before: item.before?.toString("base64"),
        after: item.after?.toString("base64"),
        priorDestination: item.priorDestination?.toString("base64"),
      })),
      null,
      2
    ) + "\n"
  );
  const written = [];
  try {
    for (const item of records.filter((record) => !record.delete)) {
      write(item.new, item.after, item.mode);
      written.push(item);
    }
    for (const item of [...moves, ...deletions])
      unlink(safeFile(root, item.old ?? item.new));
  } catch (error) {
    for (const item of records.filter((record) => record.before))
      write(item.old ?? item.new, item.before, item.mode);
    for (const item of written.filter(
      (record) => record.old || !record.before
    )) {
      if (item.priorDestination)
        write(item.new, item.priorDestination, item.priorDestinationMode);
      else fs.rmSync(safeFile(root, item.new), { force: true });
    }
    throw error;
  }
  return {
    moved: moves.map(({ old, new: target }) => ({ old, new: target })),
    changed: [...changes, ...additions].map(({ new: target }) => target),
    ...(deletions.length ? { removed: deletions.map((item) => item.new) } : {}),
    backup: path.relative(root, backup),
  };
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    const args = process.argv.slice(2);
    const value = (name) => args[args.indexOf(name) + 1];
    if (!args.includes("--project") || !args.includes("--source"))
      throw new Error(
        "Usage: migrate-script-layout.mjs --project PROJECT --source UI_LIBRARY [--apply]"
      );
    const plan = planScriptMigration(value("--project"), {
      source: value("--source"),
    });
    process.stdout.write(
      JSON.stringify(
        args.includes("--apply")
          ? applyScriptMigration(plan)
          : {
              root: plan.root,
              moves: plan.moves.map(({ old, new: target }) => ({
                old,
                new: target,
              })),
              changes: [...plan.changes, ...plan.additions].map(
                ({ new: target }) => target
              ),
            },
        null,
        2
      ) + "\n"
    );
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

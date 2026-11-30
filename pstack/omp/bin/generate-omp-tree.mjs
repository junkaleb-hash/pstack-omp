#!/usr/bin/env node
// Generates harness/pstack-omp, the copy of pstack that OMP loads, the way upstream generates harness/pstack/claude-code for Claude Code.
// Runs upstream's own generator first, pointed at the OMP adapter: copying skills, agents, the adapter and the manifest,
// the "read the adapter first" line, and the check that every Cursor name has an adapter row all stay upstream's and follow upstream updates.
// Then adds what only OMP needs: renamed skills, role agents generated from the Models table, the extension, and the user's own skills.
// Usage: node pstack/omp/bin/generate-omp-tree.mjs [--check]   --check writes nothing and exits non-zero when the generated tree differs from disk.

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const OMP = dirname(dirname(fileURLToPath(import.meta.url)));
const PSTACK = dirname(OMP);
const ROOT = dirname(PSTACK);
const UPSTREAM = join(ROOT, "scripts", "generate-pstack-harness-trees.mjs");
const OUT = join(ROOT, "harness", "pstack-omp");
const ADAPTER = "docs/harness/omp.md";
const COMMAND = "node pstack/omp/bin/generate-omp-tree.mjs";

// Upstream's script only generates the Claude Code tree. Each replacement must match exactly once: when upstream rewrites one of these lines, fail here instead of generating a wrong tree.
const EDITS = [
  ['const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");', "const ROOT = process.env.PSTACK_ROOT;"],
  ['const OUT = join(ROOT, "harness", "pstack");', "const OUT = process.env.PSTACK_STAGE;"],
  ['const TREE = "claude-code";', 'const TREE = "omp";'],
  ['const ADAPTER = "docs/harness/claude-code.md";', `const ADAPTER = "${ADAPTER}";`],
  [
    "`In Claude Code, read [the Claude Code adapter](../../${ADAPTER}) once per session before you follow this skill. `",
    "`In OMP, read [the OMP adapter](../../${ADAPTER}) once per session before you follow this skill. `",
  ],
  ['"It maps the Cursor names in pstack skills to Claude Code."', '"It maps the Cursor names in pstack skills to OMP."'],
  ["Claude Code adapter has no row for", "OMP adapter has no row for"],
];

// Keep Playwright-first guidance out of the OMP tree. Fail unless each line matches exactly once so upstream rewrites cannot restore it unnoticed.
const TREE_EDITS = [
  [
    "skills/create-verification-skill/SKILL.md",
    "- **Drive:** how can an agent interact with it programmatically? Existing harnesses first — Playwright/Cypress specs, expect scripts, PTY helpers, curl-able endpoints, a debug port. Only then pick a generic recipe: browser/CDP for web and Electron, a tmux/PTY harness for CLI/TUI, plain HTTP for services.",
    "- **Drive:** how can an agent interact with it programmatically? In OMP, drive web UIs with the `browser` eval global (Electron through its debug port as `app`), desktop apps with `computer`, CLI/TUI with a PTY or Tern tab, and services with plain HTTP. Reuse the repo's expect scripts, PTY helpers, and curl-able endpoints. Existing Playwright specs, and any Cypress or other specs that drive a browser or desktop, are reference only: read them for the pages, controls, and assertions they cover, and never run them to drive the app.",
  ],
];

// OMP identifies a skill by its frontmatter name and the command is skill:<name>, so the name is always the directory name.
// These two get a prefix because the user's own skills of the same name (Matt Pocock's tdd and teach) hold the bare names; the adapter states both.
const RENAMED = { tdd: "pstack-tdd", teach: "pstack-teach" };

// Value of the Models table's "Spawned upstream as" column -> the definition a role agent copies.
const BASES = {
  "poteto-agent": "agents/poteto-agent.md",
  "comment-sicko": "agents/comment-sicko.md",
  "generalPurpose, readonly: true": "agents/poteto-readonly.md",
  generalPurpose: "agents/poteto-task.md",
};
// Summaries and README templates for the generated tree: Chinese summaries replace skill/agent frontmatter descriptions in OMP,
// and the generator renders trilingual handbooks (README.md in English, README.ja.md in Japanese, README.zh-CN.md in Chinese).
const SUMMARIES = JSON.parse(readFileSync(join(OMP, "summaries-zh.json"), "utf8"));
const SUMMARIES_EN = JSON.parse(readFileSync(join(OMP, "summaries-en.json"), "utf8"));
const SUMMARIES_JA = JSON.parse(readFileSync(join(OMP, "summaries-ja.json"), "utf8"));
const README_TEMPLATES = {
  en: { template: join(OMP, "harness-readme.en.md"), out: "README.md" },
  ja: { template: join(OMP, "harness-readme.ja.md"), out: "README.ja.md" },
  zh: { template: join(OMP, "harness-readme.zh.md"), out: "README.zh-CN.md" },
};
// Used for a spawn that has no role; kept as they are, never generated per role.
const PLAIN = new Set(["poteto-agent", "poteto-task", "poteto-readonly"]);
// The plain agents defined in pstack/omp/agents/; poteto-agent's definition stays upstream's.
const OWN_PLAIN = ["poteto-task", "poteto-readonly"];
const HEADER = "| Role line | Spawned upstream as | OMP agent |";

function fail(message) {
  console.log(`FAIL ${message}`);
  process.exit(1);
}

// `own` is for OMP's own sources (pstack/omp/extensions, pstack/omp/skills): tests and fixtures live next to the code they cover and never ship in the generated tree.
function walk(dir, own = false) {
  return readdirSync(dir).flatMap((name) => {
    if (name === ".DS_Store" || name === "node_modules") return [];
    if (own && (name === "__fixtures__" || name.endsWith(".test.ts"))) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path, own) : [path];
  });
}

function file(path) {
  return { bytes: readFileSync(path), executable: (statSync(path).mode & 0o111) !== 0 };
}

function text(content, executable = false) {
  return { bytes: Buffer.from(content), executable };
}

// The tree upstream's script renders for Claude Code, with the OMP replacements applied, written to a temp directory and read back; undefined when upstream's script fails.
function render() {
  let source = readFileSync(UPSTREAM, "utf8");
  for (const [from, to] of EDITS) {
    const count = source.split(from).length - 1;
    if (count !== 1) fail(`upstream generator changed: expected one ${JSON.stringify(from)}, found ${count}. Update EDITS in ${COMMAND}.`);
    source = source.replace(from, () => to);
  }
  const work = mkdtempSync(join(tmpdir(), "pstack-omp-"));
  try {
    const script = join(work, "generate.mjs");
    writeFileSync(script, source);
    const stage = join(work, "stage");
    const run = spawnSync(process.execPath, [script], {
      env: { ...process.env, PSTACK_ROOT: ROOT, PSTACK_STAGE: stage },
      encoding: "utf8",
    });
    if (run.status !== 0) {
      process.stdout.write(run.stdout ?? "");
      process.stderr.write(run.stderr ?? run.error?.message ?? "");
      return undefined;
    }
    const tree = join(stage, "omp");
    return { output: run.stdout.trim(), files: new Map(walk(tree).map((path) => [relative(tree, path), file(path)])) };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

function applyTreeEdits(files) {
  for (const [path, from, to] of TREE_EDITS) {
    const entry = files.get(path);
    const source = entry?.bytes.toString("utf8") ?? "";
    const line = new RegExp(`^${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "gm");
    const count = source.match(line)?.length ?? 0;
    if (count !== 1) fail(`upstream changed ${path}: expected one matching line, found ${count}. Update TREE_EDITS in ${COMMAND}.`);
    files.set(path, text(source.replace(line, () => to), entry.executable));
  }
}

// Splits frontmatter into top-level keys: [[key, source lines (continuations included)], …], plus the body.
function split(content, where) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(content);
  if (!match) fail(`no frontmatter in ${where}`);
  const blocks = [];
  for (const line of match[1].split("\n")) {
    const key = /^([A-Za-z_][\w-]*):/.exec(line);
    if (key) blocks.push([key[1], line]);
    else if (blocks.length > 0) blocks[blocks.length - 1][1] += `\n${line}`;
    else fail(`unexpected frontmatter line in ${where}: ${line}`);
  }
  return { blocks, body: content.slice(match[0].length) };
}

function assemble(blocks, body) {
  return `---\n${blocks.map(([, line]) => line).join("\n")}\n---\n${body}`;
}

function renameSkills(files) {
  for (const [path, entry] of files) {
    const skill = /^skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1];
    if (!skill) continue;
    const { blocks, body } = split(entry.bytes.toString("utf8"), path);
    const name = blocks.find(([key]) => key === "name");
    const wanted = RENAMED[skill] ?? skill;
    if (!name) fail(`${path} has no name`);
    if (name[1] === `name: ${wanted}`) continue;
    name[1] = `name: ${wanted}`;
    files.set(path, text(assemble(blocks, body)));
  }
  for (const [skill, name] of Object.entries(RENAMED)) {
    if (!files.has(`skills/${skill}/SKILL.md`)) fail(`RENAMED names ${skill}, which upstream no longer has`);
    if (!files.get(ADAPTER).bytes.toString("utf8").includes(`\`${name}\``)) fail(`pstack/${ADAPTER} does not tell the model that ${skill} is ${name}`);
  }
}

// An OMP subagent can only spawn the agents its frontmatter `spawns` lists; pstack's coding agents must be able to spawn their own helpers.
function spawning(content, where) {
  const { blocks, body } = split(content, where);
  if (!blocks.some(([key]) => key === "spawns")) blocks.push(["spawns", 'spawns: "*"']);
  return assemble(blocks, body);
}

function roles(adapter) {
  const start = adapter.indexOf("\n## Models\n");
  const table = start < 0 ? -1 : adapter.indexOf(HEADER, start);
  if (table < 0) fail(`no Models table in pstack/${ADAPTER}`);
  const rows = [];
  for (const line of adapter.slice(table).split("\n").slice(2)) {
    if (!line.startsWith("|")) break;
    const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim().replaceAll("`", ""));
    if (cells.length !== 3) fail(`expected 3 cells in the Models table: ${line}`);
    const [role, spawned, agent] = cells;
    if (!(spawned in BASES)) fail(`unknown upstream spawn '${spawned}' for ${agent}`);
    if (!/^[a-z][a-z0-9-]*$/.test(agent)) fail(`bad agent name in the Models table: ${agent}`);
    if (PLAIN.has(agent) || rows.some((row) => row.agent === agent)) fail(`${agent} is listed twice or is a plain agent`);
    rows.push({ role: role.replace(/\s*\(.*\)$/, ""), spawned, agent });
  }
  return rows;
}

function summary(agent) {
  if (!(agent in SUMMARIES.agents)) fail(`no Chinese summary for agent ${agent} in pstack/omp/summaries-zh.json`);
  return `description: ${JSON.stringify(SUMMARIES.agents[agent])}`;
}

const SKILLS_ZH = new Map(SUMMARIES.skillGroups.flatMap((group) => Object.entries(group.skills)));

// Extracts the plain text value of a YAML frontmatter `description` block before Chinese translation overwrites it.
function parseDescription(block) {
  const lines = block.split("\n");
  const first = lines[0].replace(/^description:[ \t]*/, "").trim();
  if ([">", ">-", "|", "|-"].includes(first)) {
    return lines.slice(1).map((line) => line.trim()).filter(Boolean).join(" ");
  }
  const raw = [first, ...lines.slice(1).map((line) => line.trim())].filter(Boolean).join(" ");
  if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw.slice(1, -1);
    }
  }
  if (raw.length >= 2 && raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1).replaceAll("''", "'");
  }
  return raw;
}

function captureEnglishDescriptions(files) {
  const descriptions = new Map();
  for (const [path, entry] of files) {
    const skill = /^skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1];
    if (!skill) continue;
    const { blocks } = split(entry.bytes.toString("utf8"), path);
    const block = blocks.find(([key]) => key === "description");
    if (block) descriptions.set(skill, parseDescription(block[1]));
  }
  return descriptions;
}

// A skill upstream added that has no Chinese summary yet keeps its English one, so it does not block auto-update; missing and stale summaries are printed for the update notice to carry to the user.
function translateSkills(files) {
  const missing = [];
  for (const [path, entry] of files) {
    const skill = /^skills\/([^/]+)\/SKILL\.md$/.exec(path)?.[1];
    if (!skill) continue;
    if (!SKILLS_ZH.has(skill)) {
      missing.push(skill);
      continue;
    }
    const { blocks, body } = split(entry.bytes.toString("utf8"), path);
    const line = `description: ${JSON.stringify(SKILLS_ZH.get(skill))}`;
    const index = blocks.findIndex(([key]) => key === "description");
    if (index < 0) fail(`${path} has no description`);
    blocks[index] = ["description", line];
    files.set(path, text(assemble(blocks, body)));
  }
  const stale = [...SKILLS_ZH.keys()].filter((skill) => !files.has(`skills/${skill}/SKILL.md`));
  return { missing: missing.sort(), stale };
}

function command(skill) {
  return skill === "poteto-mode" ? "/poteto-mode" : `/skill:${RENAMED[skill] ?? skill}`;
}

function cell(value) {
  return value.replaceAll("|", "\\|").replace(/\s+/g, " ").trim();
}

function renderReadme(files, missing, enDescriptions, locale) {
  const config = {
    en: {
      skillHead: "| Command | Summary |",
      agentHead: "| Agent | Summary |",
      missingTitle: "New Upstream Skills",
      groupTitle: (i) => SUMMARIES_EN.groupTitles[i],
      skillText: (skill) => SUMMARIES_EN.skillOverrides[skill] ?? enDescriptions.get(skill) ?? "",
      missingText: (skill) => enDescriptions.get(skill) ?? "Added upstream.",
      agents: SUMMARIES_EN.agents,
      label: "summaries-en.json",
    },
    ja: {
      skillHead: "| コマンド | 概要 |",
      agentHead: "| エージェント | 概要 |",
      missingTitle: "日本語概要未作成の新規スキル",
      groupTitle: (i) => SUMMARIES_JA.groupTitles[i],
      skillText: (skill) => SUMMARIES_JA.skills[skill] ?? enDescriptions.get(skill) ?? "",
      missingText: (skill) => enDescriptions.get(skill) ?? "アップストリームで新規追加されました。",
      agents: SUMMARIES_JA.agents,
      label: "summaries-ja.json",
    },
    zh: {
      skillHead: "| 命令 | 简介 |",
      agentHead: "| 代理 | 简介 |",
      missingTitle: "还没写中文简介的新技能",
      groupTitle: (i) => SUMMARIES.skillGroups[i].title,
      skillText: (skill, zh) => zh,
      missingText: () => "上游新加，还没写中文简介，先看技能自己的英文简介",
      agents: SUMMARIES.agents,
      label: "summaries-zh.json",
    },
  }[locale];

  if (locale !== "zh" && (locale === "en" ? SUMMARIES_EN : SUMMARIES_JA).groupTitles.length !== SUMMARIES.skillGroups.length) {
    fail(`pstack/omp/${config.label} groupTitles count must match summaries-zh.json skillGroups`);
  }

  const table = (head, rows) => [head, "|---|---|", ...rows].join("\n");
  const groups = SUMMARIES.skillGroups.map(({ skills }, index) => {
    const rows = Object.entries(skills)
      .filter(([skill]) => files.has(`skills/${skill}/SKILL.md`))
      .map(([skill, zh]) => `| \`${command(skill)}\` | ${cell(config.skillText(skill, zh))} |`);
    return `### ${config.groupTitle(index)}\n\n${table(config.skillHead, rows)}`;
  });
  if (missing.length) {
    const rows = missing.map((skill) => `| \`${command(skill)}\` | ${cell(config.missingText(skill))} |`);
    groups.push(`### ${config.missingTitle}\n\n${table(config.skillHead, rows)}`);
  }
  const agentRows = Object.keys(SUMMARIES.agents)
    .filter((agent) => files.has(`agents/${agent}.md`))
    .map((agent) => {
      if (!(agent in config.agents)) fail(`no summary for agent ${agent} in pstack/omp/${config.label}`);
      return `| \`${agent}\` | ${cell(config.agents[agent])} |`;
    });
  const { template: templatePath } = README_TEMPLATES[locale];
  const template = readFileSync(templatePath, "utf8");
  for (const marker of ["{{skills}}", "{{agents}}"]) {
    if (template.split(marker).length !== 2) fail(`${relative(ROOT, templatePath)} must contain ${marker} exactly once`);
  }
  return template
    .replace("{{skills}}", () => groups.join("\n\n"))
    .replace("{{agents}}", () => table(config.agentHead, agentRows));
}

function described(content, where, agent) {
  const { blocks, body } = split(content, where);
  return assemble(blocks.map((block) => (block[0] === "description" ? ["description", summary(agent)] : block)), body);
}

// A role with its own definition at pstack/omp/agents/<agent>.md uses it; every other role copies the definition of its upstream spawn form.
function roleAgent(bases, { spawned, agent }) {
  const own = join(OMP, "agents", `${agent}.md`);
  const base = existsSync(own) ? own : BASES[spawned];
  const { blocks, body } = split(base === own ? readFileSync(own, "utf8") : bases.get(base), base);
  const rest = blocks.filter(([key]) => !["name", "description", "model"].includes(key));
  return text(assemble([["name", `name: ${agent}`], ["description", summary(agent)], ...rest], body));
}

// The user's own skills, not part of pstack: pstack/omp/skills/<name>/ goes into the tree's skills/ as is. If upstream later adds a skill of the same name, fail here instead of overwriting upstream.
function addOwnSkills(files) {
  const dir = join(OMP, "skills");
  if (!existsSync(dir)) return;
  for (const path of walk(dir, true)) {
    const target = join("skills", relative(dir, path));
    if (files.has(target)) fail(`pstack/omp/${target} collides with an upstream skill file`);
    files.set(target, file(path));
  }
}

function addOmp(files) {
  const poteto = files.get("agents/poteto-agent.md").bytes.toString("utf8");
  files.set("agents/poteto-agent.md", text(described(spawning(poteto, "agents/poteto-agent.md"), "agents/poteto-agent.md", "poteto-agent")));
  for (const agent of OWN_PLAIN) {
    const path = join(OMP, "agents", `${agent}.md`);
    files.set(`agents/${agent}.md`, text(described(readFileSync(path, "utf8"), path, agent)));
  }
  const rows = roles(files.get(ADAPTER).bytes.toString("utf8"));
  // Read every base before any role is written: comment-sicko is both a base and a role, so its own definition must not reach roles generated after it.
  const bases = new Map(Object.values(BASES).map((path) => [path, files.get(path).bytes.toString("utf8")]));
  for (const row of rows) files.set(`agents/${row.agent}.md`, roleAgent(bases, row));
  const unlisted = readdirSync(join(OMP, "agents"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.slice(0, -3))
    .filter((agent) => !OWN_PLAIN.includes(agent) && !rows.some((row) => row.agent === agent));
  if (unlisted.length) fail(`pstack/omp/agents holds definitions nothing reads (not ${OWN_PLAIN.join(" or ")}, not a Models table role): ${unlisted.join(", ")}`);
  const stale = Object.keys(SUMMARIES.agents).filter((agent) => !files.has(`agents/${agent}.md`));
  if (stale.length) fail(`summaries for agents the tree does not have: ${stale.join(", ")}`);
  // Every file under pstack/omp/extensions (lib/ included) ships. package.json lists one entry point: poteto-mode.ts registers the pause-list gate (pstack-policy.ts) itself,
  // so a gate that fails to load fails /poteto-mode too, which the release check exercises. OMP would otherwise log a second entry's failure and carry on.
  const extensions = join(OMP, "extensions");
  for (const path of walk(extensions, true)) files.set(join("extensions", relative(extensions, path)), file(path));
  addOwnSkills(files);
  const version = JSON.parse(readFileSync(join(PSTACK, "plugin.json"), "utf8")).version;
  const pkg = { name: "pstack-omp", private: true, version, omp: { extensions: ["./extensions/poteto-mode.ts"] } };
  files.set("package.json", text(`${JSON.stringify(pkg, null, 2)}\n`));
  const enDescriptions = captureEnglishDescriptions(files);
  const { missing, stale: staleSkills } = translateSkills(files);
  for (const [locale, { out }] of Object.entries(README_TEMPLATES)) {
    files.set(out, text(renderReadme(files, missing, enDescriptions, locale)));
  }
  return [
    missing.length ? `中文简介缺：${missing.join(" ")}` : "",
    staleSkills.length ? `中文简介多余：${staleSkills.join(" ")}` : "",
  ].filter(Boolean);
}

const rendered = render();
if (!rendered) fail(`upstream generator failed for OMP. A missing row goes in pstack/${ADAPTER}.`);
const { output, files } = rendered;
applyTreeEdits(files);
renameSkills(files);
const notes = addOmp(files);
for (const note of notes) console.log(note);

const onDisk = new Map(existsSync(OUT) ? walk(OUT).map((path) => [relative(OUT, path), file(path)]) : []);
const drifted = [...new Set([...files.keys(), ...onDisk.keys()])].sort().filter((path) => {
  const [want, have] = [files.get(path), onDisk.get(path)];
  return !want || !have || !want.bytes.equals(have.bytes) || want.executable !== have.executable;
});

if (process.argv.includes("--check")) {
  for (const path of drifted.slice(0, 20)) console.log(`harness/pstack-omp/${path}`);
  if (drifted.length > 0) {
    console.log(`harness/pstack-omp is out of date. Run \`${COMMAND}\` and commit the result.`);
    process.exit(1);
  }
  console.log("harness/pstack-omp is up to date.");
} else if (drifted.length === 0) {
  console.log(`${output.replace(/\n/g, " ")}; harness/pstack-omp unchanged`);
} else {
  // OMP scans this directory when a session starts. Write to a temp directory beside it, then swap the whole directory in:
  // deleting and writing in place lets a session that starts mid-run scan half-written skills (one run saw only the skills before "teach" in alphabetical order).
  // The directory is briefly absent between the two renames; the branch above leaves it alone when nothing changed, so a routine regenerate never hits that gap.
  const staging = mkdtempSync(join(dirname(OUT), ".pstack-omp-new-"));
  chmodSync(staging, 0o755);
  for (const [path, { bytes, executable }] of files) {
    mkdirSync(dirname(join(staging, path)), { recursive: true });
    writeFileSync(join(staging, path), bytes);
    chmodSync(join(staging, path), executable ? 0o755 : 0o644);
  }
  const retired = `${OUT}.old-${process.pid}`;
  if (existsSync(OUT)) renameSync(OUT, retired);
  renameSync(staging, OUT);
  rmSync(retired, { recursive: true, force: true });
  const agents = [...files.keys()].filter((path) => path.startsWith("agents/")).length;
  console.log(`${output.replace(/\n/g, " ")}; ${agents} agents; wrote harness/pstack-omp`);
}

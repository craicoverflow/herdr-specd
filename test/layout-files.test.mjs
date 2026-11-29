// The one file layout: names, Jira IDs, paths, frontmatter, and what the folder scan lists.
import "./support/register.mjs";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { setup, folder, NATIVE, TICKET, TICKET_ID } from "./support/folder.mjs";
import { specName, jiraOf, layoutPaths, specNames, parseFrontmatter } from "../mods/specd/core/layout.js";

const home = setup();
after(() => fs.rmSync(home, { recursive: true, force: true }));
const F = await import("../mods/specd/io/files.js");

test("specName: the filename minus -spec.md; any other file is null", () => {
  assert.equal(specName("specs/HS2-18-clean-home-guides-spec.md"), "HS2-18-clean-home-guides");
  assert.equal(specName("specd-skills-spec.md"), "specd-skills");
  for (const f of ["spec.md", "specs/notes.md", "specs/OLD-1.md", "specs/x-plan.md", "specs/x-spec.md.bak"]) assert.equal(specName(f), null, f);
});

test("jiraOf: a leading key such as PROJ-123 or HS2-18, only before a dash or the end", () => {
  assert.equal(jiraOf("PROJ-123-export-csv"), "PROJ-123");
  assert.equal(jiraOf("HS2-18-clean-home-guides"), "HS2-18");
  assert.equal(jiraOf("PROJ-456"), "PROJ-456");
  for (const n of ["specd-skills", "PROJ-12x-thing", "proj-1-thing", "export-PROJ-1"]) assert.equal(jiraOf(n), null, n);
});

test("layoutPaths: spec, plan and tasks share the name", () => {
  assert.deepEqual(layoutPaths("HS2-18-x"), { spec: "specs/HS2-18-x-spec.md", plan: "plans/HS2-18-x-plan.md", tasks: "plans/HS2-18-x-tasks.md" });
  assert.deepEqual(specNames(["b-spec.md", "notes.md", "a-spec.md", "c-plan.md"]), ["a", "b"]);
});

test("parseFrontmatter: plain keys, quotes dropped, body after the closing line; none is empty", () => {
  const text = '---\ntype: spec\njira:\ntitle: "specd skills"\nplan: "[[specd-skills-plan]]"\nbuilds-on:\n  - "[[x]]"\n---\n\n# Spec\n';
  const f = parseFrontmatter(text);
  assert.deepEqual(f.data, { type: "spec", jira: "", title: "specd skills", plan: "[[specd-skills-plan]]", "builds-on": "" });
  assert.equal(f.body, "\n# Spec\n");
  assert.equal(text.slice(f.offset), f.body);
  assert.deepEqual(parseFrontmatter("# Spec\n"), { data: {}, body: "# Spec\n", offset: 0 });
  assert.deepEqual(parseFrontmatter(null).data, {});
});

test("loadSpecs lists every specs/*-spec.md and no other file; titles come from frontmatter or the heading", async () => {
  const dir = folder("scan", { from: "test/fixtures/folder", repos: [] });
  const { summaries, errors } = await F.loadSpecs(dir);
  assert.deepEqual(errors, []);
  assert.deepEqual(summaries.map((s) => [s.id, s.jira, s.title]), [
    ["HS2-18-clean-home-guides", "HS2-18", "HS2-18: Clean home guides"],
    ["PROJ-123-export-csv", "PROJ-123", "Spec doc"],
    ["PROJ-456", "PROJ-456", "Second spec title"],
    ["specd-skills", null, "specd skills"],
  ]);
});

test("a spec with no record gets one from its files: a plan file beside it means the plan phase", async () => {
  const dir = folder("lazy", { from: "test/fixtures/folder", repos: [] });
  fs.rmSync(`${dir}/.specd`, { recursive: true });
  const { summaries } = await F.loadSpecs(dir);
  const phase = (id) => summaries.find((s) => s.id === id).phase;
  assert.deepEqual([phase("PROJ-123-export-csv"), phase("PROJ-456")], ["plan", "spec"]);
  const spec = await F.loadSpec(dir, "PROJ-123-export-csv");
  assert.deepEqual(spec.state.paths, layoutPaths("PROJ-123-export-csv"));
  assert.match(spec.doc, /^---\ntype: plan/);
  await assert.rejects(F.loadSpec(dir, "OLD-1"), /No spec OLD-1/);
});

test("paths come from the name, whatever a record stored", async () => {
  const dir = folder("stored", { from: "test/fixtures/folder", repos: [] });
  const file = `${dir}/.specd/specs/PROJ-456/state.json`;
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  s.paths = { spec: "somewhere/else/doc.md" };
  fs.writeFileSync(file, JSON.stringify(s));
  assert.deepEqual((await F.loadSpec(dir, "PROJ-456")).state.paths, layoutPaths("PROJ-456"));
});

test("a spec file in the old layout (specs/<ID>/ folders) is not listed", async () => {
  const dir = folder("old", { files: { "specs/OLD-9/notes.md": "# Old\n", "specs/OLD-8.md": "# Old 8\n" }, repos: [] });
  assert.deepEqual((await F.loadSpecs(dir)).summaries, []);
});

test("a record with no spec file is listed only while its spec is being written", async () => {
  const dir = folder("ghost", { files: TICKET, repos: [] });
  const record = (id, phase, status) => ({ state: 1, id, brief: "b", paths: {}, models: {}, phase, status, round: 1, owners: {}, pending: [], dispatch: { review: true, created: { x: 1 } } }); // a state.json from before: the field is ignored
  fs.mkdirSync(`${dir}/.specd/specs/writing`, { recursive: true });
  fs.writeFileSync(`${dir}/.specd/specs/writing/state.json`, JSON.stringify(record("writing", "spec", "drafting")));
  fs.mkdirSync(`${dir}/.specd/specs/stale`, { recursive: true });
  fs.writeFileSync(`${dir}/.specd/specs/stale/state.json`, JSON.stringify(record("stale", "plan", "review")));
  assert.deepEqual((await F.loadSpecs(dir)).summaries.map((s) => s.id), [TICKET_ID, "writing"]);
  assert.ok((await F.usedIds(dir)).includes("stale"), "its name stays taken");
});

test("frontmatter is its own piece, so the review pane never renders it as a heading", async () => {
  const { pieces } = await import("../mods/specd/core/pieces.js");
  for (const [file, text] of Object.entries(NATIVE)) {
    const ps = pieces(text);
    assert.equal(ps[0].kind, "frontmatter", file);
    assert.equal(ps.map((p) => p.text).join(""), text, `${file}: the pieces tile the document`);
    assert.ok(ps.slice(1).every((p) => p.kind === "md" && !/^---/.test(p.text)), file);
  }
  assert.deepEqual(pieces("# a\n\n---\nb\n").map((p) => p.kind), ["md"], "a rule inside the text is not frontmatter");
});

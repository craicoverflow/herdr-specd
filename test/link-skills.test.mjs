import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, lstatSync, realpathSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const run = (home, ...args) =>
  spawnSync("bash", [join(root, "scripts/link.sh"), ...args], {
    env: { ...process.env, HOME: home, HERDR_APP_HOME: join(home, "app") },
    encoding: "utf8",
  });

function withProbe(fn) {
  const home = mkdtempSync(join(tmpdir(), "link-"));
  const probe = join(root, "skills/_probe_link_test");
  mkdirSync(probe, { recursive: true });
  writeFileSync(join(probe, "SKILL.md"), "---\nname: _probe_link_test\ndescription: probe\n---\n");
  try { fn(home); } finally { rmSync(probe, { recursive: true, force: true }); rmSync(home, { recursive: true, force: true }); }
}

test("link.sh links skills into both targets, idempotently", () => {
  withProbe((home) => {
    for (let i = 0; i < 2; i++) assert.equal(run(home).status, 0);
    for (const t of [".claude/skills", ".codex/skills"]) {
      const dest = join(home, t, "_probe_link_test");
      assert.ok(lstatSync(dest).isSymbolicLink());
      assert.equal(realpathSync(dest), realpathSync(join(root, "skills/_probe_link_test")));
    }
  });
});

test("link.sh refuses to overwrite a real folder, links the rest, exits 1", () => {
  withProbe((home) => {
    const real = join(home, ".claude/skills/_probe_link_test");
    mkdirSync(real, { recursive: true });
    const r = run(home);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not overwriting/);
    assert.ok(!lstatSync(real).isSymbolicLink());
    assert.ok(lstatSync(join(home, ".codex/skills/_probe_link_test")).isSymbolicLink());
  });
});

test("link.sh --remove drops only the skill symlinks", () => {
  withProbe((home) => {
    run(home);
    assert.equal(run(home, "--remove").status, 0);
    assert.ok(!existsSync(join(home, ".claude/skills/_probe_link_test")));
    assert.ok(!existsSync(join(home, ".codex/skills/_probe_link_test")));
  });
});

test("plugin manifest points at skills/", () => {
  const m = JSON.parse(readFileSync(join(root, ".claude-plugin/plugin.json"), "utf8"));
  assert.equal(m.name, "herdr-specd");
  assert.equal(m.skills, "./skills/");
});

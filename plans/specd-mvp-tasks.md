---
type: tasks
jira:
title: specd MVP tasks
status: draft
created: 2026-11-27
spec: "[[specd-mvp-spec]]"
plan: "[[specd-mvp-plan]]"
---

# Tasks: specd MVP

Spec: [[specd-mvp-spec]] · Plan: [[specd-mvp-plan]]

One line per task: `id · title · after: <ids>`. Status lives in Herdr; each task's section in the plan
holds its acceptance criteria. Migrated from `tasks.json`; checkpoints are `c*` ids.

- [ ] t1 · Scaffold the mod and the dev loop
- [ ] t2 · Pieces, anchors and the review message · after: t1
- [ ] t3 · Adapters and phase prompts · after: t1
- [ ] t4 · Spec state and phase transitions · after: t1
- [ ] t5 · tasks.json validation and dispatch commands · after: t3
- [ ] t6 · Rounds: changed sections and re-anchoring · after: t2
- [ ] c1 · Checkpoint: Foundation · after: t2, t3, t4, t5, t6
- [ ] t7 · Spec list and document view · after: c1
- [ ] t8 · Inline comments · after: t7
- [ ] t9 · Diagrams · after: t8
- [ ] t10 · Adopt an existing spec · after: t9
- [ ] t11 · Submit a review · after: t10
- [ ] t19 · Spec locations in adapters · after: t3
- [ ] t18 · Pick up specs written outside specd · after: t11, t19
- [ ] c2 · Checkpoint: Review loop · after: t7, t8, t9, t10, t11, t19, t18
- [ ] t12 · New spec and the spec phase · after: c2
- [ ] t13 · Approve and the plan phase · after: t12
- [ ] t14 · Changes since the last round · after: t13
- [ ] c3 · Checkpoint: Phases · after: t12, t13, t14
- [ ] t15 · Dispatch to Shepherdr · after: c3
- [ ] t16 · Build status · after: t15
- [ ] c4 · Checkpoint: Dispatch · after: t15, t16
- [ ] t17 · End-to-end run and publishing files · after: c4

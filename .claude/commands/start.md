---
description: Start a task — read the rules and the SPEC section, check git, then do the brief
argument-hint: <the brief>
---

1. Read `CLAUDE.md`, then the sections of `docs/SPEC.md` (and `DESIGN.md` for UI or 3D work) that the brief touches.
2. Run `git status`, `git branch` and `git log -5 --oneline`. Work on the branch the brief names, or `feat/<milestone>`; never on `main`.
3. Do the brief below, end to end, without stopping to ask (stop only for something irreversible or against the SPEC):
   - one commit per item of the brief (Conventional Commits; `Closes #<n>` when it finishes a GitHub issue);
   - before reporting, check each item against what it asked, run `pnpm lint && pnpm typecheck && pnpm test` and the checks the brief lists, fix what fails;
   - never merge to `main` until the user says it passed.
4. Write the report to `docs/reports/<branch>.md` (branch name as is, `/` making folders), in Thai, with these headings: `สิ่งที่ทำต่อข้อ` · `ต่างจากที่สั่ง` · `ปัญหาค้าง` · `สิ่งที่ผู้ใช้ต้องทำ` · `review pack` (paths under `docs/review/<branch>/`). Add the commit list and measured numbers. Then answer in chat in a few lines: where the report is and anything urgent.

Brief:

$ARGUMENTS

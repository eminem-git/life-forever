# Skill Lab And Export Range Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an in-app Skill 测试工作台 for WeFlow-exported or manually selected skill folders, and fix ExportPage so changing the default export date range updates the detail panel statistics range immediately.

**Architecture:** Add a dedicated renderer page (`SkillLabPage`) plus a small Electron runtime service that discovers, validates, loads, and chats with skill folders using the existing shared AI model settings. Fix the export date range bug at the state synchronization point inside `ExportPage` so detail statistics consume the current selected/default range instead of stale initial state.

**Tech Stack:** React, TypeScript, Electron IPC, Node fs/path, existing WeFlow config and OpenAI-compatible API integration.

---

## File Structure

- Create: `src/pages/SkillLabPage.tsx` — Skill 测试工作台 UI with three-column layout, multi-turn in-memory chat, and source switching.
- Create: `src/pages/SkillLabPage.scss` — page-specific styles for the new workbench.
- Create: `src/types/skillLab.ts` — shared DTOs for skill summaries, loaded skill content, and chat messages.
- Create: `electron/services/personaRuntimeService.ts` — backend service to list exported skills, validate manual folders, read `SKILL.md`/profile files, and chat with the model.
- Create: `electron/services/personaRuntimeService.test.ts` — node:test coverage for folder validation and exported skill discovery.
- Modify: `electron/main.ts` — register IPC handlers for skill lab actions.
- Modify: `electron/preload.ts` — expose skill lab APIs to renderer.
- Modify: `src/types/electron.d.ts` — type the new `skillLab` bridge.
- Modify: `src/App.tsx` — register `/skill-lab` route.
- Modify: `src/components/Sidebar.tsx` — add side navigation entry.
- Modify: `src/pages/ExportPage.tsx` — synchronize default date-range changes into live export/detail state.

## Tasks

### Task 1: Shared skill-lab contracts and backend tests
- [ ] Add `src/types/skillLab.ts` with exact shared interfaces for `SkillLabSkillSummary`, `SkillLabLoadedSkill`, `SkillLabChatMessage`, `SkillLabChatResult`.
- [ ] Write failing `electron/services/personaRuntimeService.test.ts` covering exported skill folder discovery and invalid folders without `SKILL.md`.
- [ ] Run the test bundle and verify it fails because the runtime service does not exist yet.

### Task 2: Electron runtime service and IPC
- [ ] Implement `electron/services/personaRuntimeService.ts` with helpers to resolve exported skill roots, scan folders, load `SKILL.md` and optional profile files, and perform model chat using shared AI config.
- [ ] Register IPC handlers in `electron/main.ts` and expose them via `electron/preload.ts` and `src/types/electron.d.ts`.
- [ ] Re-run backend tests and make them pass.

### Task 3: Renderer workbench
- [ ] Implement `src/pages/SkillLabPage.tsx` with source selector, exported skill list, manual folder picker, preview panes, temporary chat history, and clear/reset behavior.
- [ ] Add `src/pages/SkillLabPage.scss` for the new page layout and states.
- [ ] Wire the page into `src/App.tsx` and `src/components/Sidebar.tsx`.

### Task 4: Export range sync bug fix
- [ ] Add a focused failing test or reproducible helper around default-date-range-to-live-state synchronization if extraction is practical; otherwise document the exact repro in code comments near the fix.
- [ ] Update `src/pages/ExportPage.tsx` so `handleExportDefaultsChanged` synchronizes `timeRangeSelection` and `options.dateRange/useAllTime` when the default range changes.
- [ ] Verify the detail statistics path now consumes the refreshed range on the next fetch without reopening the page.

### Task 5: Verification
- [ ] Run the backend node:test bundle for `personaRuntimeService.test.ts`.
- [ ] Run `npm run typecheck`.
- [ ] Restart the dev app and smoke-test `/skill-lab` plus the export detail range change flow.

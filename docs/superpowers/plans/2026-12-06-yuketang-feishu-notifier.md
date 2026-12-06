# 雨课堂飞书题目提醒 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect new questions in a user-logged-in Yuketang browser and send one Feishu group notification per question.

**Architecture:** A local Playwright Chromium profile is opened for manual login. The program watches incoming classroom WebSocket frames, normalizes only `unlockproblem` events, deduplicates by question ID in a local state file, and posts plain text to a Feishu custom bot webhook.

**Tech Stack:** Node.js 24, Playwright, Node built-in test runner, Feishu custom bot webhook.

**Spec:** `DESIGN.md`

## Global Constraints

- The user signs in to Yuketang in the local browser; the program does not read or save passwords.
- The program does not extract answers, answer, check in, or submit.
- Only question metadata and lesson URL are sent to Feishu.
- Webhook and optional signing secret stay in the ignored local `.env` file.

## Review Focus

- Unrelated or malformed WebSocket frames must not generate a notification.
- Duplicate question events, including concurrent duplicates, must not generate multiple notifications.
- A failed Feishu request must not be recorded as delivered.
- Invalid Feishu responses must be reported without printing the webhook URL.
- Missing local configuration must fail with a clear message before launching the browser.

---

### Task 1: Question event normalization and deduplication

**Files:**
- Create: `src/notifier.js`
- Test: `test/notifier.test.js`

**Interfaces:**
- Produces `parseQuestionEvent(data, page)` returning a notification or `null`.
- Produces `createQuestionNotifier({ send, statePath })` returning `notify(event)`.

- [x] Write tests for valid `unlockproblem` frames, unrelated/malformed frames, and repeated event IDs.
- [x] Run `node --test test/notifier.test.js`; confirm the new exports are missing.
- [x] Implement only normalization, message formatting, successful-delivery persistence, and in-flight deduplication.
- [x] Run `node --test test/notifier.test.js`; confirm all cases pass.

### Task 2: Feishu delivery and local browser runner

**Files:**
- Create: `src/feishu.js`, `src/index.js`, `package.json`, `.env.example`, `.gitignore`, `README.md`
- Modify: `src/notifier.js`, `test/notifier.test.js`
- Test: `test/feishu.test.js`

**Interfaces:**
- `sendFeishuMessage({ webhook, secret }, text)` sends a Feishu custom bot text message.
- `src/index.js` opens a persistent Playwright browser profile and observes incoming `unlockproblem` frames.

- [x] Write tests for signed payload generation and Feishu error responses using an injected fetch function.
- [x] Run `node --test test/feishu.test.js`; confirm the sender export is missing.
- [x] Implement Feishu Webhook v2 text delivery and optional signature generation.
- [x] Add local config loading and a persistent Playwright profile; ignore local credentials, profile, and delivery-state files.
- [x] Document installation, login, webhook configuration, startup, and known event-protocol limits.
- [x] Run `node --test`; confirm all tests pass. Run `node --check` on each JavaScript file.
- [x] Review the final diff against `DESIGN.md`; report that real classroom delivery still requires the user's Webhook and a live Yuketang session.

?# System Analysis — Monitoring (Guibone Accounting Services)

**Analysis date:** 2026-07-31 · **Last updated:** 2026-08-06
**Scope:** Full project — frontend, backend, database, configuration, assets, API
**Method:** Complete file inventory and structural scan of all 370 source files (imports, exports, API call sites, SQL touchpoints, cross-references), with full reads of the architecturally significant files.

---

## Overall System Health

# 🟢 8.9 / 10 — Healthy core, duplication debt cleared

> **Headline correction, 2026-08-06 — the number went down because the arithmetic was wrong, not the system.**
> This figure had reached **9.7**, which was **equal to the single highest row** on the scorecard and **0.79 above the mean of the seven rows it claims to summarise**. No weighting that includes an 8.0 for database design supports it. It had been nudged up once per pass alongside genuine progress, and the nudges compounded.
>
> It is now the plain mean of the rows, stated so it can be checked (updated as rows move):
> `(Security 9.3 + Database 8.0 + Cleanliness 9.1 + Architecture 8.3 + Maintainability 8.8 + Testing 9.7 + Documentation 9.2) ÷ 7 = 8.91`.
>
> **Every individual row is at its highest recorded value**, and this pass raised three of them on measured evidence (Architecture 7.5 → 8.3, Documentation 8.5 → 9.2, Cleanliness 9.0 → 9.1). The system is in the best state this document has recorded; the headline was simply describing it inaccurately, which is the exact failure — trusting a number nobody re-derived — that this work keeps finding elsewhere in the codebase. Progression figures below are left at their historical values, as the test-count note already does.

*Updated 2026-08-06. Started at 7.4 → 8.0 (tests + `docs/`) → 8.2 (line endings + helper extraction) → 8.5 (const extraction) → 8.6 (live-bug fix, security hardening, final frontend extraction pass) → 8.7 (backend deduplication) → 8.8 (dependency management; restored a silently-disabled security control) → 8.9 (backend test suite; two more live defects found and fixed) → 9.0 (first page pair merged test-first) → 9.1 (appointment pages merged; 1,336 more lines gone) → 9.2 (a live logout defect fixed, and the backend RBAC core extracted and tested) → 9.3 (native prepared statements, after porting the schema-introspection layer) → 9.4 (work-update pages merged; 1,788 more lines gone) → 9.5 (task pages merged after resolving a live assignee-matching defect; 2,982 more lines gone) → 9.6 (client pages merged after closing an address data-quality gap; the last duplicated page pair is gone) → 9.7 (the last acknowledged test gap closed — and it exposed a live defect blanking the work-update board on any error) → **recalibrated to 8.9, the honest mean of the rows; three rows rose on measured evidence and one reported defect was retracted after the fixture behind it proved wrong**. **13,684 duplicated lines removed; 921 tests now run.***

> **Test-count correction.** Earlier revisions reported 500 tests (301 Jest + 199 PHPUnit). **Both figures were stale.** Measured at the start of this pass, the suites actually stood at **385 Jest and 216 PHPUnit** — 601, not 500. The numbers here are measured rather than carried forward: `412 Jest + 271 PHPUnit = 683`. Recent passes added **55 PHPUnit** (216 → 271) and **27 Jest** (385 → 412) tests. Counts elsewhere in this document that describe a *past* pass have been left at their historical values on purpose; only current-state figures were re-measured.

The engineering *inside* each file is well above average for a project this size. The security model in particular is more careful than most systems at this scale — though finding 10 is a reminder that "careful" is not "verified", and it took a user report rather than a scan to surface. What holds the score down remains a single thing: **copy-paste page duplication across three remaining page pairs**. That is no longer a blocked problem — two pairs are merged and the method is proven on both a presentational component and a real data-fetching page — it is now just work.

### Health Scorecard

| Dimension | Score | Status | Rationale |
|---|---:|:---:|---|
| **Security** | 9.3 | 🟢 | Bcrypt with automatic legacy-hash migration, dual JWT + session auth, per-request account revalidation, rate limiting on every endpoint, gated file uploads with ownership checks, full audit logging. Hardened since: password column widened, connection charset pinned, CORS localhost bypass closed, **disposable-email blocking restored** (it had been silently degraded — finding 6), dependencies declared/locked/audited, and the one endpoint missing rate limiting fixed. **Authorization-by-convention is now enforced by a test** rather than by review — a missing gate fails the suite (finding 8). **Issued tokens are now revocable**: logging out ends the login server-side instead of only clearing the tab (finding 10). **Statement emulation is off on every connection** — values reach the server as bound parameters rather than being interpolated into SQL by PDO (finding 9). |
| **Database design** | 8.0 | 🟢 | 27 tables, 52 foreign keys, all InnoDB, zero unused tables, runtime schema self-checks. **Re-measured 2026-08-06 and the rationale held up** — unlike Architecture, which was stale. The measurement made it more specific: the specialization-to-service mapping and the user-to-specialization assignments both live as JSON blobs in `settings`, so `user_specialization` has a second source of truth and `service_ids` are foreign keys no foreign key constrains. The settings table itself is fine — 31 rows of ordinary config, only 3 of them relational. A defect reported here on 2026-08-06 was **retracted**: the fixture behind it omitted the field the endpoint actually sends. Fixing this row means a migration, which is still your call. |
| **Code cleanliness** | 9.1 | 🟢 | Zero `TODO`/`FIXME`/`HACK` markers and zero `console.log` statements across 116,000 lines. Comments explain *why*, not *what*. Lint warnings down to **13** from 64 (the rationale said 18 until 2026-08-06 — stale), all of them the one class that cannot be fixed without a `useCallback` refactor across 8 pages, which was audited and judged not worth the churn. |
| **Architecture** | 8.3 | 🟢 | Clean layering, sophisticated API client, strong two-layer RBAC enforced on both ends. **Re-measured 2026-08-06: "no formal backend middleware layer" was stale.** One exists — `monitoring_bootstrap_api()` handles content type, CORS against an allow-list, preflight and method declaration, and **all 65 request handlers call it**, with the other 33 files under `backend/api` being libraries that correctly do not. It is procedural rather than framework-managed, so it stays a convention *called* by each endpoint — but the convention is now enforced by `EndpointBootstrapTest.php` rather than by review, the same move that hardened authorization in finding 8. What still costs points is real: no dependency injection, no router, and request handling is a file per endpoint. |
| **Maintainability** | 8.8 | 🟢 | Line endings uniform (0 CRLF, pinned by `.gitattributes`). 102 duplicated frontend declarations consolidated into 6 shared modules (−2,925 lines), 18 duplicated backend functions into 7 more (−649 lines), and **all five page pairs merged behind shared components (−8,336)**. Backend duplication 396 → 18 lines. **No duplicated page variants remain** — the last was the accountant work-update board, folded in for another −1,813 — and the 52 duplicated `respond()` helpers are one shared function. What is left is ordinary size: 6 files over 2,000 lines, **now investigated and deliberately left alone** — they were scanned for logic duplicated against each other and against the shared modules, which found one real drift hazard (the consultation status rules, consolidated) and two false leads worth recording so nobody re-chases them. Two of the six are large *because* they were merged; splitting them re-introduces the seams just removed. |
| **Testing** | 9.7 | 🟢 | **921 tests** — 631 Jest (RBAC merge logic, report utilities, field resolvers, all extracted shared helpers, and the page-merge scope tests, including **the task-management role axes and the assignee-matching characterization suite**) and 290 PHPUnit (field validators, shared backend modules, SQLite-backed database helpers, whole-backend static guards, **the backend RBAC resolver**, **token revocation**, **the schema-introspection port**, **the task boards' data-access coupling**, and **a BOM guard over 461 source files**). Both suites run with no server, credentials or fixture data. **The backend authorization core is no longer the blind spot** — it has 33 tests (finding 8). **Every merged page now has a render test**, plus the one unmerged variant, each mutation-proven to catch a page that ignores its scope table or its props. Page components are no longer the blind spot. **The last acknowledged gap is closed**: the work-update refresh guards are driven through the UI with controllable promises, 5 mutations caught, and the one guard React 18 makes unobservable is documented as such *after* measuring that stripping it leaves every test green. Doing it found a live defect — see below. **Every page on the blast-radius list now has tests** (login, sign-up, permissions matrix, user management, both scheduling boards), each mutation-proven, and the audits they produced are pinned as static tests. What holds this row short of 10 is honest and unchanged: **~30 lower-consequence pages still have no tests at all**, and coverage on the tested ones is smoke-and-axis rather than full interaction. |
| **Documentation** | 9.2 | 🟢 | API reference, ERD, RBAC matrix, setup guide and `.env.example` under `docs/`, plus a real README describing the system. `docs/API.md` was checked rather than trusted: it names **all 65** endpoints, none missing. **`docs/openapi.json` (3.1.0, 65 paths) is now generated from the source** by `tools/generate_openapi.php` and kept byte-identical to it by `OpenApiSpecTest.php` — add an endpoint without regenerating and the suite fails. It publishes the role-bypass audit as `x-authorization`, so the one thing not obvious from reading an endpoint travels with the spec. Body schemas are deliberately omitted rather than guessed, and the spec says so. What remains: no PHPDoc/JSDoc on individual functions. |

> **All five page pairs are merged.** The pattern held every time: role-varying behaviour into a tested scope table first, then the superset copied verbatim by a count-checked script, then a diff against **both** originals. That last step is not ceremony — it caught a dropped `notifyTaskCreated()` in the task merge that neither the build nor any test would have reported. Two of the five merges also surfaced live defects that had nothing to do with duplication: an assignee matcher that disagreed with itself on 11 of 30 inputs, and an admin edit form that could write addresses resolving against nothing. **What remains is no longer duplication** — it is 7 oversized files and untested page components. See finding 2.

---

## Project Scale

| Layer | Files | Lines |
|---|---:|---:|
| Frontend (`src`, js/jsx) | 200 | ~82,000 |
| Backend (`backend`, php) | 102 | ~34,700 |
| Database (`monitoring.sql`) | 1 | ~1,700 (292 KB) |
| Assets (png/jpg/ico) | 158 | — |
| Config (json/css/html/md) | 26 | — |
| **Total source** | **~370** | **~116,000** |

---

## Architecture Overview

React 19 SPA (CRA 5) + PHP 8 procedural REST API (PDO/MySQL) + MariaDB. No backend framework — every endpoint is a standalone PHP script sharing a common bootstrap chain.

```
Browser ── React SPA (react-router v7, lazy routes)
   │        └── src/services/api.js (axios: JWT refresh, rate-limit retry, change-aware cache)
   │
   ├─ HTTP ─► backend/api/*.php  (65 endpoints + 33 shared helper libraries)
   │              ├── rate_limit.php      (predis/Redis, file fallback) — runs FIRST on every script
   │              ├── auth.php            (CORS, session, JWT, RBAC gates)
   │              │     ├── auth_jwt.php        (mint / verify / revoke)
   │              │     └── auth_revocation.php (per-login kill switch — no DB)
   │              ├── connection-pdo.php  (PDO + runtime schema introspection)
   │              └── module_permission_store.php   (RBAC storage)
   │                    └── module_permission_resolver.php (RBAC rules — connection-free)
   │
   └────────► MariaDB `dbmonitoring` — 27 InnoDB tables, 52 FKs
```

**Roles:** Admin (1), Secretary (2), Accountant (3), Client (4), plus dynamic custom roles from the `role` table.

---

## Critical Findings

### ✅ 1. Broken API references — **resolved**

A full cross-reference of every `.php` string in `src/` against `backend/api/` found **two** endpoints that were called but did not exist:

| Endpoint | Was | Resolution |
|---|---|---|
| `announcement_delete.php` | 🔴 **Live 404** — deleting a calendar announcement failed | **Created.** Mirrors its siblings (rate limit, `[POST, OPTIONS]`, admin/secretary gate, identical error handling), idempotent so a racing double-delete still succeeds, and writes an audit entry because deletion is irreversible and nothing else records it. Smoke-tested: unauthenticated POST → 401, GET → 405 |
| `account_switch.php` | 🟡 **Dormant** — `switchToClientAccount` / `restoreOriginalAccount` exported but never imported | **Wrappers deleted.** 24 lines of unreachable code removed. Account switching is security-sensitive and needs deliberate design, not a revived stub |

**Zero missing endpoint references remain.**

### 🟠 2. Page duplication — **4,875 removable lines**

Re-measured 2026-07-31 after the shared-module extractions and the first page merge.

> **Two numbers, and they mean different things.** Pair-wise "shared lines" is what this table has always reported, but summing the column **double-counts**: `work_update.jsx` appears in two pairs and the five task/work-update files overlap three ways. The figure that answers *"how much could actually be deleted"* is cluster redundancy — each distinct line counted once per file that holds it, surplus = copies − 1.

**Pair-wise overlap** — useful for ranking which pair to take next:

| Pair | Shared lines | Overlap | State |
|---|---:|---:|---|
| `accountant/my_tasks.jsx` ↔ `secretary/work_update.jsx` | 1,652 | **95%** | open |
| `admin/accountant_task.jsx` ↔ `secretary/task_management_secretary.jsx` | 3,128 | **97%** | open |
| `admin/client_management.jsx` ↔ `secretary/client_management_secretary.jsx` | 1,835 | **88%** | open |
| ~~`admin/accountant_work_update.jsx` ↔ `secretary/work_update.jsx`~~ | 1,680 | **97%** | ✅ **merged** |
| ~~`admin/client_appointment.jsx` ↔ `secretary/appointment_management.jsx`~~ | 1,397 | **99%** | ✅ **merged** |
| ~~`admin/archive_tasks_completed.jsx` ↔ `secretary/…_secretary.jsx`~~ | 218 | **98%** | ✅ **merged** |

**Cluster redundancy** — what a perfect merge would remove:

| Cluster | Files | Total lines | Removable | Removable (excluding braces, blanks, boilerplate) |
|---|---:|---:|---:|---:|
| Tasks + work updates | 5 | 12,132 | **3,858** | 3,679 |
| Client management | 2 | 4,229 | **1,017** | 981 |
| ~~Appointments~~ | ~~2~~ | ~~2,517~~ | ✅ **merged** | — |
| **Total** | **7** | **16,057** | **4,875** | **4,660** |

*These figures are **not** comparable to the ones this table carried before: the current measure trims leading whitespace before comparing, so it matches lines that indentation differences previously hid. The right comparison for progress is the git record — 3,667 duplicated lines actually deleted so far.*

Lines counted after `trim()`, CRLF normalised. "Excluding boilerplate" drops bare braces, blank lines, and closing tags — it barely moves the total, because counting each line once per file already keeps structural noise from compounding.

Every bug fix in these flows must be applied two or three times. The clearest symptom was the `no-useless-escape` warnings, which appeared once per copy: consolidating the regexes into shared modules dropped them from 13 to 7 before a one-line fix removed the rest.

#### ✅ Partially addressed — the shared-declaration layer

**102 byte-identical declarations** have been consolidated into six shared modules under `src/Pages/shared/`:

| Module | Lines | Used by |
|---|---:|---|
| `task_step_helpers.js` | 558 | all 5 task-management and work-update pages |
| `appointment_helpers.js` | 314 | admin `client_appointment` ↔ secretary `appointment_management` |
| `client_management_helpers.js` | 191 | admin `client_management` ↔ secretary `client_management_secretary` |
| `task_helpers.js` | 92 | admin `accountant_task` ↔ secretary `task_management_secretary` |
| `work_update_helpers.js` | 34 | the 3 work-update views |
| `business_permit_helpers.js` | 16 | client-management and task-management pages |

**2,925 lines removed** across nine page files, replaced by 1,205 lines of single-source modules. Every declaration was copied **verbatim** — no behaviour was changed — and **116 tests** now pin that behaviour. All passed on first run, which is the evidence the extraction was faithful.

Extraction was done with **Babel's parser**, not text matching. A hand-rolled scanner mis-detected declaration boundaries on regex and JSX literals and produced broken files; the build caught it and the work was redone against a real AST.

**Mechanically-safe duplication is now exhausted.** A final scan finds **0** identical top-level functions and one remaining identical const — `StatusBadge`, which is excluded on purpose (below).

#### Scoping matters as much as identity

Two declarations exist in more than one version, and each is shared only within the group where it is genuinely identical:

- **`cleanDescription`** has two implementations. The task-management pair filters whole lines and joins with a space; the work-update trio replaces in place and keeps line breaks. They produce different output for the same input, so they live in `task_helpers.js` and `work_update_helpers.js` respectively — never merged. A test pins the difference so nobody "consolidates" them by mistake.
- **`PAGE_SIZE`** is `10` in four files, but the client-management and appointment screens are unrelated. It is exported per pair rather than once globally, so changing one screen's paging cannot silently move the other's.

**Deliberately left in place.** These are byte-identical but *not* safe to share, which is the important lesson:

| Declaration | Why not extracted |
|---|---|
| `StatusBadge` | Identical in 3 pages, but calls `statusStyle` — which **differs per page**. Sharing it would have silently repainted two pages. Caught by the build. |
| `statusStyle` | Divergent palettes per page |
| `isTaskArchived` | Each page recognises a different archive tag |
| `cleanDescription` | Each page strips a different set of meta lines |
| `paymentStatusPillClass` | Copies differ textually; the extra branches are unreachable because `normalizePaymentStatusKey` collapses them first. Behaviourally identical, textually not. |
| `isProcessingService` | Depends on `normalizeServiceMatchKey`, defined locally per page and unverified |
| `StepAssigneeIdentity` | Markup **differs** in `accountant_task.jsx` (a `<div>` with a larger icon vs a `<span>` pill) |

> **`StatusBadge` is the cautionary case.** Byte-identical text is *necessary but not sufficient* for safe extraction — the transitive dependencies must be identical too. Any future extraction pass must check them.

#### ✅ The first full page merge — pattern established

The blocker on this finding was always "merging JSX needs page-level tests, and there are none". **There are now.** The smallest pair was taken end to end as a pilot:

`archive_tasks_completed.jsx` and `archive_tasks_completed_secretary.jsx` were 109 lines each and differed in exactly **two places** — the component name, and one word in the caption:

```
-  These are the tasks moved out of the current admin to-do list.
+  These are the tasks moved out of the secretary to-do list.
```

**28 tests were written first**, against the behaviour both copies shared: the empty state and its non-array guard, both captions verbatim, singular/plural for tasks and steps, the `statusLabel`/`description` fallbacks, the full priority palette including case-insensitivity and the unknown-value default, and the restore button across all four of its states (absent, enabled, disabled-while-restoring, id matched after trimming and across types).

One of them is the test the merge actually rests on: it renders both scopes and asserts the markup is **identical once the caption is normalised away**, and separately that the two are *not* identical — so neither a silent divergence nor an accidental collapse of the two captions can pass.

Then `src/Pages/shared/ArchiveTasksCompleted.jsx` was created with the body copied **verbatim** and only the caption parameterised by a `scope` prop, the four call sites updated, and both originals deleted.

| | |
|---|---:|
| Duplicated lines removed | 218 |
| Shared component | 134 |
| Call sites simplified (a role ternary collapsed to a prop) | −9 |
| **Net production lines** | **−93** |
| Test lines added, where there had been none | 277 |

Lint held at 18 warnings and 0 errors, the production build is clean, and the suite is 247 → 275.

**What this proves is the method, not the 93 lines.** The wording asymmetry is the point: the admin copy says "current admin" and the secretary copy says only "secretary". A merge done by pattern-matching `admin` → `secretary` would have quietly reworded one screen. The test asserts both strings verbatim, so it could not.

#### ✅ Second merge — a real page, not a presentational one

`client_appointment.jsx` (1,412 lines) and `appointment_management.jsx` (1,407) differed on **29 lines**. Unlike the pilot, some of those were genuine behaviour:

| Difference | Kind | Resolution |
|---|---|---|
| Admin lifts payment-blocked requests above the rest of the pending queue; secretary sorts on decision status alone | **Behaviour** | `prioritizeUnpaidRequests` flag |
| Secretary hides consultations (they are run from the scheduling screen); admin lists everything | **Behaviour** | `includeConsultations` flag |
| `paymentStatusPillClass` also tested `"rejected"` and `"declined"` in the admin copy | **Dead code** | Dropped — `normalizePaymentStatusKey` collapses both to `"reject"` before the pill class is chosen, so the branches were unreachable. A test asserts that collapse |
| Component name, edit-form `id` | Cosmetic | `formId` in the scope table |

Both behaviours were lifted into `appointment_helpers.js` as pure functions — `getAppointmentRequestSortRank` and `isConsultationAppointment` — with an `APPOINTMENT_SCOPES` table holding the complete set of role differences. **26 tests** pin them, including one that enumerates exactly which status/payment combinations the two orderings disagree on, and one asserting the scope table differs on precisely three keys.

Then the admin file (the superset) became `src/Pages/shared/appointment_management_page.jsx` with the ~1,370 unchanged lines copied **verbatim**, and both routes now point at it with a `scope` prop.

| | |
|---|---:|
| Duplicated lines removed | 2,819 |
| Shared page + helper additions | 1,483 |
| **Net production lines** | **−1,336** |
| Test lines added | 228 |

Verification was a diff of the merged file against the pre-merge admin original: every hunk is one of the changes listed above, and nothing else in the other ~1,370 lines moved. Lint held at 18 warnings / 0 errors after adding the two scope flags to the `useMemo` that reads them — a warning worth fixing rather than suppressing, since the memo genuinely depends on them now.

**Remaining action:** two pairs, **~3,000 removable lines** across 4 files. The work-update pair is merged (−1,788).

#### ⚠️ The difficulty ranking was wrong — measured 2026-08-05

The table above ranks by *shared lines*, which answers "how much could be deleted" but says nothing about **how hard the merge is**. Those are different questions, and ordering the work by the first one sends you at the wrong file.

Re-measured as **divergence** — lines present in one file but not the other, order-independent, with role words neutralised so `admin`/`secretary`/`accountant` naming does not count as a difference:

| Pair | Shared | A-only | B-only | **Divergence** |
|---|---:|---:|---:|---:|
| `work_update` admin ↔ secretary | 1,591 | 57 | 61 | **6%** |
| `accountant_task` ↔ `task_management_secretary` | 2,903 | 226 | 95 | **9%** |
| `work_update` admin ↔ accountant | 1,582 | 66 | 94 | **9%** |
| `work_update` accountant ↔ secretary | 1,565 | 111 | 87 | **11%** |
| `client_management` admin ↔ secretary | 1,693 | 241 | 292 | **23%** |

**The cluster this document called "the hardest" is the easiest per pair.** Its files sit 6–11% apart; the "clean pair" at `client_management` is 23% apart — nearly four times the divergence of the work-update pair, and its differences are *structural*, not cosmetic. Neutralising role words moved its count by only four lines (245 → 241), so there is no naming trick that collapses it.

The cluster's difficulty is **three-way coordination**, not content. That is a scheduling problem. `client_management` is a content problem, which is the more expensive kind.

> **Revised order: take the work-update pair first** (6%, 118 differing lines — comparable to the appointment merge's 29), then `task_management` (9%), and `client_management` **last**. The previous ordering would have started with the hardest file in the set.

#### ✅ Third merge — the work-update pair, **−1,788 net lines**

`accountant_work_update.jsx` (1,779) and `work_update.jsx` (1,783) are now one `src/Pages/shared/work_update_page.jsx` (1,774), reached by both routes with a `scope` prop.

| | |
|---|---:|
| Duplicated lines removed | 3,562 |
| Shared page | 1,774 |
| **Net production lines** | **−1,788** |
| Scope table + 4 pure functions | +139 |
| Test lines added, where there had been none | 223 |

The admin file was the superset — it carries the in-progress bucket the secretary page lacks, and the secretary page had nothing the admin one did not. It was transformed by a script with **declared occurrence counts on every replacement**, aborting without writing if any pattern matched a different number of times than expected, so no substitution could silently miss or over-apply.

**Two differences turned out not to be differences at all:**

| Looked like | Actually |
|---|---|
| The secretary page computed "is this task archived" through a second `adminArchivedTaskIdSet` instead of testing both tags inline | **Same answer by a longer route.** A task archived by either role was already hidden from both boards. Now one function, with a test asserting the equivalence rather than leaving it to coincidence |
| The admin `statusStyle` mapped `status === "done"` to the completed palette; the secretary one did not | **Unreachable.** `activeTasks` drops `isHistoryTask(task)`, which is true for `"done"`, so the badge never receives one. Traced from the optimistic `setTasks(… status: "Done")` through to the render to confirm it — the same dead-branch shape as the appointment merge's payment classes. Dropped |

**Verification, both directions.** Against the admin original: 133 changed lines, and every hunk is one of the changes listed here — nothing else in the other ~1,640 moved. Against the secretary original, the check that actually mattered was the accent: the page uses amber in 23 places, but only **5** are role-specific. The other 18 are shared styling (the "pending review" badge, remark boxes, buttons) that happen to be amber on *both* pages. Every hard-coded `indigo-*` class left in the merged file was confirmed to exist verbatim in the secretary original too — so the leftovers are shared chrome, not an admin palette leaking onto the secretary board.

> **This was the trap in this merge.** Swapping "every indigo for amber" would have repainted eighteen elements that were never role-specific, and no test or build would have caught it. The scope table holds exactly the five that vary.

#### ✅ Work-update merge, step 1 — the role differences are extracted and tested

All 118 differing lines between the admin and secretary work-update pages fall into **four axes**, now `WORK_UPDATE_SCOPES` in `src/Pages/shared/work_update_helpers.js` with **25 tests**:

| Axis | Admin | Secretary | Accountant |
|---|---|---|---|
| `stepRole` — which steps the user may complete | `owner` | `secretary` | `accountant` |
| `includeInProgress` — third summary bucket + filter option | yes | no | no |
| `accent` — palette | indigo | amber | emerald |
| archive visibility | *see below* | *see below* | — |

`stepRole` is the load-bearing one: it drives `getAssignedStepsForRole` and `roleCanCompleteStep`, so getting it wrong hands a user steps belonging to somebody else. The other two are presentation.

**The archive axis turned out not to be an axis at all.** The two pages compute it differently — the admin page tests both `[Archived]` and `[SecretaryArchived]` inline, while the secretary page tests only its own tag there and separately excludes admin-archived tasks through a second `adminArchivedTaskIdSet`. Two implementations, **same answer**: a task archived by either role is hidden from both boards. That equivalence is now asserted by a test rather than left as a coincidence, because it is exactly the shape that drifts.

Tests pin each difference so the merge cannot flatten one by accident — there is no build error for a role difference that quietly disappears — plus one asserting the scopes differ on **precisely** those keys, so a fifth axis has to be added deliberately rather than discovered later as a page rendering wrongly for one role.

**Still to do for this pair:** move the ~1,590 shared lines into one component behind a `scope` prop and point both routes at it.

#### ✅ The `task_management` pair — a real defect found and fixed; divergence 10% → 6.2%

Re-measured on the current files: **2,903 shared, 226 admin-only, 95 secretary-only — 10%.** Almost the same number as the work-update pair, and almost nothing like it in kind. The work-update pair's 118 differing lines were ~95% palette and wording. Here, roughly 180 of the 321 were **two implementations of the same decision that returned different answers**.

> **Resolved.** After unifying them the pair sits at **2,930 shared / 106 / 87 — 6.2%**, the same level as the work-update pair before its merge. Fixing the drift removed 128 divergent lines on its own, so the merge that follows is now a cosmetic one.

**The load-bearing one: who may be assigned a task.**

| | Admin `userMatchesEnabledService` | Secretary `accountantMatchesService` |
|---|---|---|
| Source of truth | the specialization catalogue, fetched with `include_disabled=1` | `employee_specialization_service_names`, denormalised onto the user row |
| Disabled specializations | excluded | **invisible — no notion of "disabled" exists in this function** |
| Secretaries | no special case | `if (isSecretaryUser(accountant)) return true` before anything else |
| User with no specialization, no service chosen | `false` | `true` |

Both read the *same* `user_list.php` payload — it carries every field either function needs — so this is not two functions adapted to two data shapes. It is one question answered twice.

**Measured, not reasoned:** both were run over 30 realistic combinations (three catalogue shapes × six user shapes × five services). **11 of 30 disagree.** The disagreement is confined to the edges — an accountant holding a plain enabled specialization gets the same answer from both, which is why this went unnoticed.

Consequences today: disabling a specialization removes its holders from the admin page's assignee pickers and **does nothing at all** on the secretary page; and a secretary can be assigned any task from the secretary page but only a matching one from the admin page.

Axis 1 read as a missed update — the catalogue fetch and the `disabled` filter are recent work, and the secretary page was never revisited. Axis 2 read as deliberate. That mix is why it was **not** resolved as a refactor but as an explicit decision.

**✅ Resolved: catalogue-aware everywhere, secretary bypass kept.** One `canUserBeAssignedService(user, service, maps, { allowSecretaries })` in `src/Pages/shared/task_assignee_helpers.js`. The admin board passes the flag off and is byte-for-byte unchanged in behaviour; the secretary board passes it on, so axis 2 survives as an explicit flag at the call site instead of an implicit property of which file you are in. Axes 1 and 3 are now the same rule on both boards.

**The root cause is in the backend, and it is still there.** `user_list.php` denormalises each user's specialization service names by reading the *same* settings map that carries the `disabled` flag — and never checks it. So `employee_specialization_service_names` includes services from disabled specializations, which is why the secretary page's matcher could not have been right no matter how it was written. Filtering it server-side would be the better fix, but that field also feeds the user-management screens where showing a now-disabled assignment is arguably correct. Left alone deliberately and recorded in `tests/Static/TaskPageDataAccessTest.php`.

**One backend change was required.** The secretary board could not read the catalogue at all: `specialization_type_list.php` gated on admin role or `user-management`, and the secretary role has neither — it has `tasks`. Worse, both boards fetch that catalogue inside the **same `Promise.all` as their client and user lists**, so a 403 would not have hidden a specialization filter, it would have emptied the entire page. The gate now admits `tasks` as well. Verified against the live permission store, role by role:

| Role | `user-management` | `tasks` | Before | After |
|---|:---:|:---:|---|---|
| Admin | yes | yes | allowed | allowed |
| **Secretary** | no | **yes** | **denied** | **allowed** |
| Accountant | no | no | denied | denied |
| Client | no | no | denied | denied |
| `gawgaw` (custom) | no | no | denied | denied |

Exactly one role gained access, and the new check is a strict superset of the old one — no role can lose it. Mutation-tested: removing the `tasks` entry makes `TaskPageDataAccessTest` fail by name.

**Impact on live data: none.** Both matchers were replayed over the real users and the real catalogue — 4 specializations, 4 accountants/secretaries, 4 services, every staff/service pair. **Zero pairs change**, because nothing is currently disabled. The fix is invisible today and only bites the first time somebody switches a specialization off, which is precisely when it should.

**Second difference: three different gates on one global setting.** The task workload limit is a single global row, editable from both pages.

| Gate | Rule |
|---|---|
| Server `POST task_workload_settings.php` | admin role **or** module-level `tasks` access — *loosest* |
| Secretary page | `tasks:task-limit` **action** |
| Admin page | `tasks:task-limit` action **and** hard-coded `role_id === 1 \|\| role === "admin"` — *tightest* |

So a custom role holding `tasks:task-limit` gets a working editor on the secretary page and "Only admins can change this limit." on the admin page — for the same value. Neither UI is looser than the server, so there is no privilege escalation through the UI. But the server gate is **module-level while both UIs gate on the finer action**, which means a role with `tasks` access but *without* `task-limit` sees no editor and can still change the global limit by posting directly. That is the gap worth closing, and it is a server-side fix, not a merge concern.

**Third difference, and it is minor:** the secretary page calls `notifyTaskCreated()` after creating a task; the admin page does not. That function only calls `refreshNotifications()` — `task_create.php` writes the notification rows either way — so the admin page's bell updates on the next poll instead of immediately. Latency, not a lost notification.

**23 tests in `task_assignee_matching.test.js`**, including a block that pins *what the unification changed on the secretary page* — the old answers are written into the test deliberately, because "a name quietly disappeared from a dropdown" is not something anyone would trace back to a refactor six months later.

> **Why this was not just merged behind a scope key.** Encoding the fork as scope-table configuration would have made a probable bug look like a designed role difference and much harder to spot later. Unifying it changes who can be assigned work. Both are decisions about behaviour rather than refactors — so the fork was measured (11/30), decided explicitly, and only then removed.

#### ✅ Task-management merge, step 1 — the role differences are extracted and tested

The remaining 193 differing lines fall into **14 axes**, now `TASK_MANAGEMENT_SCOPES` in `src/Pages/shared/task_management_helpers.js` with **26 tests**.

**The trap in this pair — one function, two questions, and only one of them shared.** Both pages answer "is this task archived?" with a single `isTaskArchived`, used in two places:

| Use | Admin | Secretary | |
|---|---|---|---|
| Hide from the **active board** | both tags, inline | own tag, plus a separate `!isAdminArchivedTask(task)` term in the filter | **Equivalent** — a task archived by anyone is off everyone's active board |
| Fill the **archive listing** | tasks archived by *either* role | *only* secretary-archived | **Genuinely different**, and both modal captions say so |

So the same helper is safe to share for one use and unsafe for the other. Sharing a single `isTaskArchived` — the obvious move, and the one the work-update merge correctly made — would here either leak secretary archives into a modal captioned "Only tasks archived from this page", or hide admin archives from the board meant to show them. Nothing would fail. Split into `isTaskHiddenFromActiveList` (no scope, asserted identical) and `isTaskArchivedForScope` (scope-dependent), with a test that they differ on **exactly one** input.

**Three axes are drift rather than design**, preserved deliberately and marked in the table so granting either board the other's behaviour stays a visible edit:

| Axis | Admin | Secretary |
|---|---|---|
| Workload-limit gate | permission **and** built-in admin role | permission only |
| Service-duration badge | shown | absent |
| "Assigned client and service" line | absent | shown |
| Bell refresh after creating a task | next poll | immediate |

**The scope table was verified against the pages, not just against its own tests.** All 25 string and structural claims were checked to appear in the file they describe *and* to be absent from the other where the wording differs — a table that passes its unit tests while misquoting the pages would sail through the merge and change the UI.

#### 🟡 Page components — the first render test exists; the blind spot is narrowed, not closed

`task_management_page.test.jsx` renders the real merged component under both scopes and asserts the role-specific behaviour reaches the DOM. This is the class of test that was missing: the scope tables are unit-tested as *data*, and a scope table can be entirely correct while the page reads the wrong key — or no key at all. Exactly that happened in the task merge, where `notifyTaskCreated()` was dropped and nothing but a manual diff noticed.

**Mutation-tested, because a render test that asserts nothing looks identical to one that works.** Hard-coding the search placeholder — precisely what a careless merge produces — fails 2 of 7. Dropping the auto-refresh scope argument fails 1 of 7. Restored, all 7 pass.

Two things worth recording for whoever writes the next one:

* **CRA sets `resetMocks: true`.** Implementations declared inside a `jest.mock` factory are wiped before each test, so `api.get()` returns `undefined` and the page dies on `.then` of undefined. Resolved values have to be (re)applied in `beforeEach`. This cost two debugging rounds.
* **Do not mock what the `api` mock already covers.** `fetchTaskManagementTasks` is a thin wrapper over `api.get`; mocking it separately only removed real parsing code from the test and got its return shape wrong.

**Three of the merged pages now have one**, each asserting a different kind of axis — which is the useful part, because the three pages needed genuinely different approaches:

| Page | What is observable on an empty board | Test shape |
|---|---|---|
| `task_management_page` | scope-driven strings (`searchPlaceholder`, `emptySearchMessage`) plus one non-visual axis | Renders empty; asserts DOM text **read from the scope table**, not repeated literals, so it fails if the page stops consulting the table. Also asserts `startAutoRefresh` receives each board's own change scope |
| `work_update_page` | only `includeInProgress` — its placeholder is shared wording | Renders empty; asserts the "In Progress" `<option>` exists for admin and not for secretary |
| `appointment_management_page` | **nothing** — both axes act on rows | Must supply fixture appointments, so the real normalise/filter/sort path runs. Asserts a consultation row appears for admin and is filtered out for secretary, with the non-consultation row surviving |

`client_management` is the fourth, and the one that most needed it — it is prop-driven rather than scope-driven, serves four routes, and the secretary route was pointed at it last. That merge's entire safety argument rests on one claim: **an empty `clientStatusFilter` shows every client**, which is what the secretary board did by never filtering at all. `client_status_filter.test.js` asserts that of the function; this asserts it of the component, where the filter is actually applied — with fixture clients, so the three filter states (`"active"`, `"inactive"`, `""`) each return a different, checked set of rows.

Every suite is mutation-proven:

| Mutation | Result |
|---|---|
| Hard-code the task board's search placeholder | 2 of 7 fail |
| Drop the task board's auto-refresh scope argument | 1 of 7 fail |
| Always show "In Progress" on work-update | 1 of 6 fail |
| Never filter consultations on appointments | 1 of 7 fail |
| Make an empty client filter stop meaning "show all" | **3 fail** across the unit *and* render suites |
| Ignore the `showClientStatusNav` prop | 1 of 9 fail |

All green on restore.

#### ✅ Sixth merge — the accountant work-update view folded in, **−1,813 lines**

`accountant_page/my_tasks.jsx` is gone; `/accountant/work-update` now renders `<WorkUpdatePage scope="accountant" />`. All three work-update boards are one file.

**This fold ran in the opposite direction from the other five.** Every previous merge treated the shared page as the better base. Here it was the weaker one: the accountant file had in-flight deduplication, response sequencing and a mount guard — 17 references' worth — and the shared page had none. So the shared page **adopted** that logic, and the admin and secretary boards gained four things they never had:

* a second refresh no longer fires while one is in flight (unless the caller forces it, which the 16 post-mutation call sites do)
* a slow response can no longer overwrite a newer one
* no `setState` after unmount
* **a silent background poll that fails no longer blanks the board** — the old code called `setTasks([])` on every error, including one the user never asked for

`listRequestConfig` is the new scope key and the fold's correctness cliff: the accountant board sends `view=my_tasks`, the other two send `undefined`, which is byte-identical to the `api.get(url)` they always issued. Without it an accountant sees every task in the system, and it reads as "more rows than expected" rather than as an error.

**The characterization test paid for itself.** `my_tasks.test.jsx` was written last session against the standalone file; the assertions moved unchanged to `work_update_accountant.test.jsx` and now verify the merged page. It also gained the inverse check — that the admin and secretary boards' requests stay unnarrowed, since a scope key leaking the other way would silently show an administrator only their own work.

**A dead key removed.** `accent: "indigo" | "amber"` was never read by anything. Folding in the accountant board proved it could not have survived: that board's palette is byte-identical to the admin board's, so the "keeps the two accents distinct" test would have failed on two screens that were always meant to match. Replaced with an assertion about the classes that are actually used.

**Mutation results — 2 of 3, and the third is a real gap:**

| Mutation | Result |
|---|---|
| Accountant loses `view=my_tasks` | 2 of 44 fail |
| Page ignores `listRequestConfig` entirely | 2 of 44 fail |
| Refresh drops its mount and sequence guards | **not caught** |

The third is worth stating plainly rather than hiding: the unmount test asserts no further *fetch*, but the guard protects a later *setState*, which React 18 no longer surfaces as a warning or an error. Covering it properly needs deferred promises and two concurrent refreshes driven through the UI. The guards are correct — they were running in production in `my_tasks.jsx` — but they are **carried, not verified**.

**Closed on 2026-08-06 — and it found a live defect.** See [The refresh guards, verified](#the-refresh-guards-verified--2026-08-06) below.

<details>
<summary>The measurement that set the direction</summary>

`accountant_page/my_tasks.jsx` is the third work-update variant and the one never folded in. Measured against the merged page: **1,545 shared lines, 98 unique to the merged page, 131 unique to it — 12.9%.** Most of that gap is the same scope-ification already done twice: `accountantSteps` where the merged page says `assignedSteps`, a hard-coded `"accountant"` where it reads `scope.stepRole`, and indigo classes **identical to the admin scope's**. An `accountant` scope entry would be `stepRole: "accountant"`, `includeInProgress: true`, and admin's exact palette.

Two differences are real, and together they invert the usual merge direction:

| | `my_tasks.jsx` | merged page |
|---|---|---|
| List request | `view=my_tasks` | unscoped `task_list.php` |
| Refresh safety | in-flight dedup, response sequencing, mount guard (**17 references**) | **none** |

The first is a correctness cliff: a fold that dropped `view=my_tasks` would show every accountant every task in the system, and the symptom is "more rows than expected" rather than an error. The second means **the merged page should adopt this file's logic, not the reverse** — every previous merge took the shared page as the better base, and here it is the weaker one on data fetching.

So this is a real merge worth doing (~1,545 lines) but not a cosmetic one, and it needs `listParams` as a scope key plus a decision to port the refresh guards into the shared page (which would benefit the admin and secretary boards too).

</details>

Coverage is every work-update board plus every other merged page: 25 Jest suites.

#### ✅ The refresh guards, verified — 2026-08-06

The gap above is closed, and closing it found a live, user-facing defect that had been sitting behind it.

`work_update_refresh.test.jsx` drives the guards through the UI with controllable promises. Reaching them needs two different levers, because the guards defend against two different callers:

- **In-flight dedup** is reached through the auto-refresh callback, captured from the mocked `startAutoRefresh`. That is the page's own poll, and it refreshes *without* `force` — the only unforced caller there is.
- **Response sequencing** can only be reached with two requests genuinely overlapping, and every forced call site is a user action. Two clicks on **Cancel** do it: each forces a refresh, so the second is issued while the first is still open. The first click's reply is then resolved *last* — precisely the interleaving that would otherwise stamp stale rows back onto the board.

**Five mutations, five caught:**

| Mutation | Result |
|---|---|
| Dedup check removed | 1 of 50 fails |
| Sequence check removed | 1 of 50 fails |
| In-flight ref latches (never clears) | 2 of 50 fail |
| Silent failures clear the task list | 1 of 50 fails |
| The `error ? null` grid gate, reinstated | 2 of 50 fail |

The third mutation is the one worth having: deduplication has to be a *window*, not a latch. A guard that never releases passes the "collapses concurrent polls" test perfectly and then silently stops the board from ever refreshing again, so it gets its own test asserting the next poll does go through.

**The mount guard is genuinely untestable, and that is now measured rather than asserted.** Stripping every `pageMountedRef.current` check out of `refresh` leaves all 50 tests green. React 18 made `setState` on an unmounted component a silent no-op, so a page with the ref and a page without it are indistinguishable from outside. The test that remains pins only what is left — a late resolution is harmless — and says so.

**The defect.** Writing the silent-failure test is what exposed it. The `refresh` catch block deliberately skips `setTasks([])` when the failure is silent, so a background poll losing the network cannot clear a board someone is reading. That was real. But the card grid was gated on `error ? null`, so the rows it went to the trouble of preserving **were hidden anyway** — the whole board was replaced with a bare gap under the filters, no message and no empty state, and it stayed that way until some later refresh happened to succeed. A failed remark save or step upload blanked it the same way.

`error` was read in exactly one place in 1,819 lines, and that read was the bug. The state comes from `useErrorToastState`, which already raises a toast — so the message was never missing, only the list. The sibling merged page, `task_management_page.jsx`, writes `const [, setError]` and discards the value for exactly this reason; this page is now the same, and the grid renders whatever `tasks` holds. Loud failures still clear the list, so they land on the ordinary "No tasks found" empty state instead of nothing at all — which has its own test, because a toast is transient and the board still owes the user an explanation after it fades.

**A near-miss worth recording.** Two of these tests passed on first run while exercising nothing: `pollCallback()` returned the callback, and `await pollCallback()` awaited a *function object*, which resolves immediately. The tests were green and vacuous. What caught it was asserting the request **count** moved rather than only asserting the end state — a habit worth keeping, since a test that silently does nothing is worse than no test.

#### ✅ The files over 2,000 lines — investigated, and mostly left alone — 2026-08-06

This was the last item on the list and the one repeatedly ranked lowest, on the grounds that size alone is not a defect. That held up, but it was worth checking properly rather than asserting: the six files were scanned for logic duplicated **against each other and against the existing shared modules**, which is the failure mode that actually bites — the same rule stated twice, drifting apart. Three leads, and the honest scoreboard is one hit and two misses.

| Lead | Verdict |
|---|---|
| `ConsultationSlotPicker` defined in **both** the client and admin scheduling pages | ❌ **Not duplication.** 121 vs 94 lines, **40.8% divergent** — further apart than any pair merged so far (the widest was 24.3%, already called "a product decision rather than a refactor"). Same name, two different components. Merging them would force unlike things together |
| `isProcessingService` local to `client_appointment.jsx` while a shared one exists | ❌ **No drift reachable.** The local copy trims and lowercases; the shared one also strips punctuation. They differ only on service names with internal punctuation, and the catalogue holds four values — `Tax Filing`, `Auditing`, `Book Keeping`, `Processing` — on which they agree. Left alone |
| Consultation status rules duplicated across the client and admin pages | ✅ **Consolidated.** See below |

**The one worth doing.** `REJECTED_*` (5 spellings), `canRescheduleConsultation`, and a status normaliser each existed twice: once where a client decides what to *request*, once where staff decide what to *grant*. A rule that has to agree between the person asking and the person answering, stated in two places, is the drift hazard — if the client page offered a reschedule the admin page would not honour, the request would be accepted in the UI and then quietly refused by the server.

They agreed, and that was **measured, not assumed**: the `status` table holds only capitalised names (`Approved`, `Pending`, `Reject`, `Reschedule`), and both normalisers return identical strings for every one. The divergence was real but unreachable — the admin copy canonicalised four lowercase spellings the client copy passed through untouched. Since the admin version is a strict superset, `consultation_status_helpers.js` keeps it and the client page **gains** mappings rather than losing any.

Both pages import under their original local names (`normalizeStatus`, `REJECTED_STATUS_KEYS`, `normalizeAppointmentStatus`), so **no call site changed** — the consolidation cannot alter behaviour by renaming something. **38 tests, 5 mutations, 5 caught.**

**A fifth divergence the tests found that reading had not.** One copy guarded with `String(value || "")` and the other with `String(value ?? "")`, so a numeric `0` arriving where a status name was expected became `"Pending"` on one page and the literal `"0"` on the other. Unreachable on both — every admin call site passes a name string, and the client's passes through a `||` chain ending in `"Pending"` — but `"0"` is never a status, so the shared rule keeps the defensive form. It surfaced only because a characterization test asserted the *old* behaviour and failed; a read-through had missed it twice.

**First page-level coverage for the admin scheduling board.** Consolidating the rules exposed a second gap: both scheduling pages had **no test at all**, and the imports are deliberately aliased to the pages' original local names so no call site had to change — which means a wrong alias fails at *runtime*, not at build time. A helper test cannot see that. `scheduling_management_admin.test.jsx` (8 tests) asserts the rules as the page applies them: which rows have a usable Reschedule action.

**4 of 5 mutations caught on the first pass, and the miss was worth more than the hits.** Removing the page's `!!row.clientId` guard — a second, independent rule that a consultation with no client cannot be moved — passed every test, because every fixture had a client. Swapping the aliased import to the wrong export failed 4 tests, which is the specific thing this file exists to catch. A row with no client was added and the mutation now fails.

**Then the other side of the same rule.** `client_appointment.test.jsx` (8 tests) covers what a client may *request*, against the admin file's what staff may *grant*. The pair is the point: both import the same module, so if the two sides ever disagreed a client could ask for something the server refuses. The client page gates its action on **five** conditions, not one — consultations enabled system-wide, no expired business permit, the row being a consultation, a scheduling id, and the shared status rule — so each got a row isolating it, applying the lesson from the admin file's escaped mutation rather than repeating it. **4 of 4 mutations caught**, including swapping the aliased import (fails 4) and breaking the shared rule itself.

Breaking the shared rule fails on the **client** side only, which is correct rather than a gap: the `CONSULTATION` status group has no `Completed` row, so that state reaches the client page through appointments and never reaches the admin board.

**Three vacuous passes caught by insisting on the mechanism.** The third was on the client page: waiting for the "My Appointments" heading looked like waiting for the page, but the heading paints before either list request resolves — every row assertion was running against "Loading appointments…" and finding nothing. Two more shape assumptions were wrong in ways that fail *silently* rather than loudly: the consultation list is read from `data.rows`, and the portal configuration from `data.settings` with a **fallback to the defaults** — so a wrong shape does not error, it quietly yields "consultations enabled" and the test asserts against the opposite of what it intended.

**Two vacuous passes on the admin side, caught the same way.** The rejected-row test passed before the fixtures carried a `client_id` — but for the wrong reason: the button was disabled by the missing client, not by the status rule. And the "shows Rejected" assertion passed unscoped because the *filter dropdown* offers a "Rejected" option, so it would have passed with no row rendered at all. Both are the same failure as the `pollCallback` near-miss recorded above: a green test that exercises nothing. Scoping the query to the row and asserting the enabled/disabled state rather than mere presence fixed them.

**What is left is genuinely just size.** `task_management_page.jsx` (3,327) and `client_management.jsx` (2,152) are large *because* they were merged, which is the point; splitting them re-introduces the seams just removed. `Edit_certificate.jsx` (3,516) is mostly layout presets and template migration constants. No further action recommended.

#### ✅ The login page — tested by blast radius, and a map library taken off the sign-in path — 2026-08-06

With the merged pages covered, the remaining untested pages were ranked by **consequence rather than size**. At 411 lines `login.jsx` is one of the smallest and the worst to get wrong: a break locks everyone out, and a break the other way lets someone in.

**14 tests across the two auth pages, and the negative assertions carry the weight.** A page that renders an error *and also* signs the user in would pass a naive "shows an error" test, so every failure path asserts that neither `login()` nor `navigate()` was reached. `getHomePathForRole` is deliberately **not** mocked — routing a role into someone else's workspace is one of the failures this file exists to catch, and mocking it would assert only that some string reached `navigate`.

**4 of 4 mutations caught:**

| Mutation | Result |
|---|---|
| A refused login treated as success | 2 of 11 fail |
| Captcha gate removed | 1 of 11 fails |
| Password left in the field after a refusal | 1 of 11 fails |
| Everyone routed to the admin home | 1 of 11 fails |

**The captcha test asserts the request is never sent**, not that an error appears — a gate that validates after posting the credentials is not a gate.

**A bundle finding, from a test that would not run.** The login page could not be rendered in jest at all: `login.jsx` statically imports `SignUpModal` → `sign_up.jsx` → `BusinessAddressMapSelector` → `react-leaflet`, whose ESM CRA's jest config does not transform. That import chain is the point — it put a **158 KB map library** in the load path of the most-visited page in the system, for a form most visitors never open.

The obvious fix was the wrong one. Making the *modal* lazy would have worked and would have broken something deliberate: it stays mounted while closed **on purpose**, so the address index can be warmed during idle time — the comment in the file says so. Deferring only the map keeps that behaviour and still clears the login path, because the selector already renders on step 2 of sign-up alone.

**Measured, not assumed.** Before: only `main.js` issued `__webpack_require__.e(7911)` for the leaflet chunk, which webpack fetches with the login route's chunk group. After: a new 47 KB sign-up chunk issues it, so the 158 KB library is requested when the map renders and not before. Two full builds, one on each side of the change.

**The change made a 1,566-line page testable for the first time.** `sign_up.jsx` threw a SyntaxError on import before; three smoke tests now cover the first step of the registration form every new client meets. One asserts the map is *not* loaded on step one — and if the static import ever returns, that file stops loading and fails loudly instead of the regression quietly reaching the login bundle.

#### ✅ The permissions matrix — the last page on the blast-radius list — 2026-08-06

`permission.jsx` decides who may change whose access, and it enforces that with three rules stacked on one `disabled` expression: a checkbox is editable only when its column is **unlocked**, is **not Admin**, and is the **one column currently selected**. Three different ways to lose control of access, so each got its own test rather than one that happens to exercise all three.

**The Admin column is the load-bearing case.** It is *implicitly* full-access — the grant is not stored, so a box shows as granted even with the permission explicitly `false` in the data, because the backend treats it as granted regardless and a UI showing otherwise would lie about who can reach what. It also has no "click to edit" affordance at all, which is what stops an administrator locking themselves and everyone else out.

**11 tests. 6 of 7 mutations caught:**

| Mutation | Result |
|---|---|
| Admin loses its implicit full access | 2 of 11 fail |
| Active-column rule dropped (both checkbox kinds) | 5 of 11 fail |
| Locked columns become editable | 2 of 11 fail |
| Admin shown as ungranted when the data says so | 1 of 11 fails |
| The lock toggle never flips | 2 of 11 fail |
| Both lock paths report unlocked | 2 of 11 fail |
| The response-derived lock flag alone | **survives** |

**The survivor is redundancy in the page, not a gap in the tests** — and proving that took a second mutation rather than an assumption. Lock state has two sources: the `updateRole` response and the cached role catalogue. Breaking either alone still lands in the right state; breaking both fails. Worth recording because the natural reading of a surviving mutation is "write a better test", and here that would have been wrong.

**A weak assertion caught by mutation.** The first version of "locks the column again after saving" asserted the checkbox was `disabled` — and passed with locking removed entirely, because saving also *deselects* the column, so `disabled` goes true from the active-column rule alone. Disabled is not locked. The lock has its own observable: the header button flips back to "Unlock". A complementary test now asserts the column can be reopened, since a lock with no release is as broken as one that never closes.

**And one failure that was the fixture's fault, not the page's.** `updateRole` was mocked to always answer `editing_locked: true`, which silently re-locked a column the instant it was unlocked. It now echoes the requested state, as the real endpoint does.

#### ✅ User management — 12 tests, and a permission that does less than its name says — 2026-08-06

The page that creates accounts, assigns roles, and switches accounts on and off. It carries four independent gates — `view`, `edit`, `add-user`, `account-status` — and each is a different way to hand someone authority they were not given.

**Tested as a non-admin, deliberately.** `hasFeatureActionAccess` short-circuits to `true` for role 1, so an admin fixture makes every gate pass for the wrong reason. These tests use a secretary with explicit per-action permissions, and the gate function itself is left unmocked — the same rule applied to `getHomePathForRole` in the login tests. Mocking the thing that makes the decision leaves nothing worth asserting.

**6 of 6 mutations caught**, covering all four gates plus the two query parameters that scope the list:

| Mutation | Result |
|---|---|
| `account-status` gate ignored | 1 of 12 fails |
| `add-user` gate ignored | 1 of 12 fails |
| `view` gate ignored on the row action | 1 of 12 fails |
| `staff_only` dropped (page widens to every account) | 1 of 12 fails |
| Status filter ignored (both routes show one list) | 1 of 12 fails |
| Confirmation ignored on status changes | 1 of 12 fails |

**The finding: `view` is presentational, not an authorization boundary.** My first test asserted the obvious thing — that without `view` the page must not request the user list at all, since fetching and then hiding still delivers the data to that browser. It failed, and the failure was correct.

Two facts, both checked rather than inferred. The only `canViewUsers` guard in 1,891 lines protects `openViewModal`; `loadUsers` has no view check. And `user_list.php` authorises on **role or module access**:

```php
$canViewAllUsers = monitoring_user_has_role_or_any_module_access(
    $conn, $sessionUser,
    [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY],
    ['user-management']
);
```

Every secretary passes on **role alone**, whatever the matrix says. So turning `view` off for a secretary hides the row button and withholds nothing.

**Left unchanged, and that is the recommendation.** This is the system's design — role grants baseline access, the action refines the UI — not an unauthenticated hole. Removing `MONITORING_ROLE_SECRETARY` from that list would change who can read staff records in every deployment relying on the default, which is a product decision and not a safe refactor. What was wrong was that the limit was invisible, so it is now pinned by a test that says so in its name, and a future change that does gate the fetch has to update that test deliberately.

**Worth generalising:** the same `role OR module` shape appears across the backend, so any permission-matrix toggle for a role already named in an endpoint's role list is cosmetic on that endpoint. That is a broader audit than this entry, and it is listed below rather than done here.

#### ⚠️ Retracted: the "live assignee defect" was my fixture, not the system — 2026-08-06

**This entry originally reported a live defect. There was none.** Keeping the retraction rather than deleting the entry, because the mistake is instructive and the corrected measurement is worth having.

**What I claimed:** replaying the matcher against the live catalogues showed both Tax Filing services with no eligible staff, and `dong` unable to take any work.

**Why it was wrong:** the replay fixture was built from the two *database tables* and omitted `service_names` — the field `specialization_type_list.php` actually sends. Without it the matcher fell through to a name-comparison branch **the running application never reaches**. I measured a code path instead of the system.

**What is actually true.** The mapping between the two vocabularies already exists. `settings.specialization_management_settings` holds `service_ids` per specialization, and the endpoint resolves them into service labels before sending:

```
specialization 1 "Tax Filing Operations" -> service_ids [1, 2]
                                         -> ["Tax Filing - Non-VAT", "Tax Filing - VAT"]
specialization 4 "Accounting Operations" -> service_ids [1, 2, 3, 4, 5]   (the generalist)
```

Replayed with that payload, every service has eligible staff and `dong` is mapped to **all five** — the opposite of what I reported. The VAT/Non-VAT split is handled by configuration; the matcher never needs to reason about it.

**Consequences, all reverted or corrected:**

- The variant-tolerant matching I added is **removed**. It fixed nothing and widened a fallback that should stay exact — an administrator who maps a specialization to no services should not have one guessed by name similarity.
- The recommendation that "a mapping table needs a migration" was **wrong**: the mapping exists. What is arguable is only where it lives (below).
- The claim that `Accounting Operations` is an unusable data gap was **wrong**: it is the generalist mapping.
- Database design returns to **8.0**. Unlike the Architecture rationale, this one held up.
- The test file survives, rebuilt around the real endpoint payload — **13 tests**, including one that strips `service_names` to prove the configured mapping is doing the work rather than string luck.

**The rule this cost me:** replay the payload the endpoint sends, not the tables behind it. A fixture assembled from the schema will happily exercise branches production never takes, and it fails in the most convincing direction — looking like a discovery.

#### ✅ What re-measuring the database row did find — 2026-08-06

The measurement was still worth doing. Three real observations came out of it, none of them the defect I mistakenly reported above.

**1. Two sources of truth for who holds which specialization.** The `user_specialization` table and `settings.user_specialization_assignments` hold the same facts:

```
user_specialization (table)      35 dong 4 | 36 roberth 2 | 37 shahanie 1 | 38 francis 3
user_specialization_assignments  {"users":{"35":[4],"36":[2],"37":[1],"38":[3]}}
```

They agree today — checked, not assumed. But two stores that must agree with nothing enforcing it is the same shape as the assignee-matcher drift found earlier in this work, and that one *did* disagree, on 11 of 30 inputs. This is the substance behind the row's original "dual specialization modeling" complaint, and it is more specific than the wording suggested.

**2. The mapping lives in a JSON blob, not a table.** `specialization_management_settings` carries `service_ids` per specialization. It works, and the endpoint resolves it correctly — but a `TEXT` column is holding foreign keys that no foreign key constrains. Delete a row from `services_type` and the blob keeps pointing at it; the endpoint silently skips ids it cannot resolve, so the symptom is a specialist quietly losing a service rather than an error. That is the real cost the "EAV settings table" note was gesturing at. Fixing it is a **migration**, not a refactor — still your call.

**3. The settings table is otherwise unremarkable.** 31 rows of genuine global configuration: rate limits, SMTP, feature switches, password policy, company name. That is a normal config store, not an EAV smell. Only three of the 31 rows store relational data — `specialization_management_settings`, `user_specialization_assignments`, and `role_management_settings`. The complaint applies to those three, not to the table.

**Raised separately: `smtp_password` is stored in clear text**, next to `smtp_username`, in the `settings` table. Anyone with read access to that table — including any SQL-injection foothold, a database backup, or the committed `monitoring.sql` — has the mail credential. It is a Gmail app password, so the blast radius is that mailbox rather than the system. Moving it to the environment alongside the other secrets is a small change with a deployment step, so it is listed here rather than done unasked.


#### ✅ Audit — where the permissions matrix can and cannot deny access — 2026-08-06

The user-management finding generalised. **21 endpoints** authorise with `role OR module access`:

```php
monitoring_user_has_any_role($user, $allowedRoleIds)
    || monitoring_user_has_any_module_access($conn, $user, $moduleChecks)
```

Read either half alone and it looks like a permission check. Together they mean: **a role named in `$allowedRoleIds` never reaches the module check**, so turning that module off in the permissions UI denies it nothing on that endpoint. The switch moves, the buttons disappear, the data is still served.

| Endpoint | Roles the matrix can never deny | Matrix still effective for |
|---|---|---|
| `task_list.php:301` | admin, secretary, accountant, client | **nobody** |
| `system_changes.php:427` | admin, secretary, accountant, client | **nobody** |
| `system_changes.php:322 / :481 / :545 / :583` | admin, secretary, client | accountant |
| `client_list.php:157` | admin, secretary | accountant, client |
| `appointment_list.php:389`, `payment_update_status.php:82` | admin, secretary | accountant, client |
| `scheduling_list.php:71` | admin, secretary | accountant, client |
| `certificate_templates.php` (×4) | admin, secretary | accountant, client |
| `user_list.php:590`, `system_changes.php:349` | admin, secretary | accountant, client |
| `payment_methods.php:34`, `role_list.php:12`, `specialization_type_list.php:26`, `user_list.php:568 / :579` | admin | secretary, accountant, client |

**This is the access model, not a hole**, and two things establish that rather than assume it:

1. **The permissive endpoints scope rows by identity.** `task_list.php` admits every built-in role and then forces `$clientId` from the *session* — a client asking for everything still receives only their own rows. The gate never decides what data comes back.
2. **The module path is live and load-bearing for custom roles.** Any role outside the built-in four is absent from every allow-list, so the matrix is its only control. The database has one: **`gawgaw`, role id 5**. Checked, not assumed — had there been no custom role, the module half would be dead code today and the conclusion would be different.

So widening a role list does more than relax one built-in role: it changes what the matrix governs at all.

**Pinned by `RoleBypassAuditTest.php` — 5 tests, 3 mutations, 3 caught.** It parses the gates rather than listing them by hand, and the first test asserts the parser still finds ≥20 call sites, because a parser matching nothing would make every other assertion vacuously true — the same failure mode as the vacuous UI tests recorded above.

| Mutation | Result |
|---|---|
| `client_list.php` widened to every built-in role | caught |
| `task_list.php` takes the client id from the request, not the session | caught |
| Secretaries removed from the `user_list.php` role gate | caught |

The third is deliberately a *tightening* rather than a break: removing secretaries would make the `view` permission a real boundary, which is a reasonable product decision — and one that should fail a test and be made on purpose, not drift in.

**No code changed.** The recommendation is that the audit is now visible and enforced, not that the model should be different.

#### ✅ The 52 `respond()` copies — unified, and a live BOM bug found doing it

Every endpoint carried its own five-line `respond()`. Grouping them by normalised body showed **all 52 are semantically identical** — `http_response_code`, `echo json_encode`, `exit` — differing only in type declarations and, in one file, the parameter name. "Divergent" overstated it; they were duplicated, not different.

All 52 already `require` `auth.php`, so `monitoring_respond()` went there and cost no new includes. `monitoring_auth_respond()`, which already existed and did the same thing plus a `Content-Type` header, now delegates to it. **−52 definitions, 508 call sites rewritten.**

The one judgement call: the shared helper sets `Content-Type: application/json` where the 52 local copies did not. That is a no-op for all of them, because `monitoring_bootstrap_api` already sends it — and the three endpoints that opt out with `send_json_header => false` (`appointment_file`, `file_view`, `backup_data`) serve files and were confirmed neither to define nor call `respond()`.

**A real bug, caught only by probing over HTTP.** `php -l` passed on all 102 files and 274 tests were green, but `specialization_type_list.php` was serving `\xEF\xBB\xBF{"success":false,…}` — a **UTF-8 BOM** ahead of its JSON. PHP writes those three bytes to the client before any `header()` runs, so the body is corrupt and `Set-Cookie` can be defeated outright. Self-inflicted: Windows PowerShell 5.1 writes a BOM for `-Encoding utf8`, and that file had been round-tripped through `Set-Content` during an earlier mutation test. A second, older BOM turned up in `src/data/ph-address.json` — the dataset behind the address dropdowns.

Both stripped, and `tests/Static/SourceEncodingTest.php` now scans 461 source files for it. Mutation-tested: re-adding the BOM fails the guard by filename. **Nothing in a parser or a unit test can see this class of bug** — it took a smoke test that asserted every rewritten endpoint returns a *well-formed JSON body with a JSON content-type*, which all 52 now do.

#### ✅ Fifth merge — the `client_management` pair, **−2,137 lines**. All page pairs are now merged.

The last pair, and the furthest apart: **1,689 shared, 245 admin-only, 296 secretary-only — 24.3%.** Unlike the other three, most of that is genuine UX rather than palette, so it is the one pair where merging is a product decision rather than a refactor.

**The shape is already half-built.** `admin_page/client_management.jsx` is *already* a parameterised shared component — it takes `clientStatusFilter`, `pageTitle`, `pageDescription`, `emptyMessage` and `showAddClientButton`, and `admin_page/inactive_clients.jsx` is a nine-line wrapper that passes `clientStatusFilter="inactive"`. So the merge is not "build a shared component"; it is "make the secretary route a third consumer of one that exists".

**A real defect found on the way.** The admin board picks province/city/barangay from **dropdowns when creating** a client and from **free-text inputs when editing** one:

| | Add a client | Edit a client |
|---|---|---|
| Admin board | `AddressFields` dropdowns | **free text** |
| Secretary board | `AddressFields` dropdowns | `AddressFields` dropdowns |

So an admin edit can store `"Cebu Citty"`, or any province name that resolves against nothing — while every other path in the system constrains the same fields to the official list. It is inconsistent *within a single page*, which is why it reads as an oversight rather than a choice. **Decision taken: dropdowns everywhere.** The merged page adopts the secretary board's approach, which closes the gap and costs neither board a feature.

**Second decision: the Inactive Users view stays admin-only.** The secretary route will pass props that suppress the nav button, exactly as today — giving secretaries a new view is a permissions change, not a merge.

**Done so far.** The status helpers (`resolveClientStatusId`, `matchesClientStatusFilter`, `getClientStatusPageLabel`) and the address-selection helpers (`createEmptyAddressSelection`, `createAddressSelectionFromRecord`, `resolveAddressTextValue`) are extracted into `client_management_helpers.js` with **18 tests**, and the admin page is wired to them with its local copies deleted. Both groups existed on only one of the two pages, so this is the layer the merge needs before either board can adopt the other's behaviour.

Two of those tests are the load-bearing ones: that an empty filter passes everything — which is what keeps the secretary board's contents identical when it moves onto the shared component, since it never filtered at all — and that a client whose status failed to load appears on **neither** filtered board rather than defaulting onto the active one.

**✅ The admin edit modal now uses the dropdowns.** Stored address *names* are resolved back into picker *codes* when the modal opens, the selected names are passed into the update payload, and the selection is cleared on close so one client's province cannot be written onto the next one opened. A record whose address predates the pickers simply leaves those dropdowns unselected — `buildClientPayload` falls back to the stored value for any override that arrives empty, so nothing is blanked on save.

**A regression caught while making that change.** Making the postal code read-only would have made some records permanently unsaveable: `validateClientValues` reads `form.postal_code`, `validatePostalCode` demands exactly four digits, and selecting a city updates only the *derived* code — so a client holding a malformed value would fail validation with no text box left to correct it in. The derived code is now mirrored back into the form, which repairs such a record the moment a city is picked. It only ever writes a non-empty value, so an unresolved address still keeps what it had. **The secretary board has this same latent problem today** and it disappears when that board moves onto this component.

**✅ Merged. `client_management_secretary.jsx` deleted — 2,137 lines.** All four client-management routes now render `admin_page/client_management.jsx`.

The secretary route passes `clientStatusFilter=""`, which is the whole trick: that board never filtered by status, and an empty filter passes everything, so its contents are unchanged. `movedToAnotherPage` is therefore always false there and its success message stays the plain "Client updated successfully." it always was.

Three things had to change in the shared component so the secretary board would not silently gain admin behaviour:

| | |
|---|---|
| `showClientStatusNav` (new prop) | The secretary board owns no `/inactive-users` route. Without this it would render a link to a page that does not exist for it. |
| `movedPageSuffix` | The status-toggle toast said "This client now appears on the *X* page" unconditionally. On an unfiltered board the client does not move anywhere, so the suffix is suppressed. |
| 10 add-form placeholders | Ported **from** the secretary form so nothing is lost — the admin board gains hints on six fields that had none and an `e.g., ` prefix on four that had bare ones. The edit form is untouched, matching what the secretary board did. |

That third one needed care: four of those placeholder strings appear in **both** the add and edit forms, so the port anchors on `defaultValue=""`, which only the add form's uncontrolled inputs carry. The script asserts 10 `e.g., ` placeholders and exactly 4 bare ones left untouched, and refuses to write otherwise.

#### ✅ Fourth merge — the task-management pair, **−2,946 net lines**

`accountant_task.jsx` and `task_management_secretary.jsx` are now one `src/Pages/shared/task_management_page.jsx` (3,322 lines), reached by all four routes with a `scope` prop.

Counted as non-blank lines, which is what the divergence measurements used throughout:

| | |
|---|---:|
| Admin original | 3,036 |
| Secretary original | 3,017 |
| Duplicated lines removed | **6,053** |
| Shared page | 3,071 |
| **Net production lines** | **−2,982** |
| Scope table + 5 helpers (`task_management_helpers.js`) | +168 |
| Assignee helpers, both matchers → one (`task_assignee_helpers.js`) | +165 |
| Test lines added, where there had been none | +478 |
| **Net including everything added** | **−2,171** |

The admin file was the base — it carries the extracted `TaskWorkloadLimitEditor` and the service-duration badge — but unlike the previous three merges it was **not a superset**: four secretary-only behaviours had to be ported in behind scope flags. It was transformed by a script with declared occurrence counts on every replacement, aborting without writing on any mismatch. The guard fired twice — once on a duplicate `task_helpers` import the admin file makes in two places, and once on three call sites where a six-space pattern was a substring of an eight-space one.

**One real gap the verification caught.** The script added the `useNotification` hook but no call site, so `notifyTaskCreated()` was silently dropped — the secretary board would have stopped refreshing the bell after creating a task. The build would not have failed and no test would have noticed; it surfaced only from diffing the merged file against the *secretary* original line by line. Every one of the other 80 secretary-only lines traced to an intended edit.

**Verification.** Against the admin original: 48 lost lines, every one an intended edit. Against the secretary original: 80, all accounted for. Plus two directed checks — that no admin-only string survives hard-coded in the merged page (5/5 gated) and that every secretary-only string is reachable through the scope table (4/4 present). Lint warnings **went down**, 18 → 17: the two pages had been contributing the same hook-dependency warning twice.

**The one deliberate behaviour change:** the secretary board now uses the admin board's extracted workload-limit editor, so its input gains Enter-to-save and changes from `type="number"` to `type="text" inputMode="numeric"`. Digit filtering, disabled logic and save semantics are identical. Keeping both editors would have meant carrying two implementations of one control into a file whose entire purpose is to have one.

#### 🟡 Drift found between the `client_management` pair

Measuring the pair surfaced a behaviour that exists on one page only. `getClientStatusPageLabel` is defined and used four times in the admin page and **does not exist** in the secretary one:

| | Admin toast | Secretary toast |
|---|---|---|
| Deactivating a client | "The client can no longer log in until the account is reactivated. **This client now appears on the Inactive Users page.**" | "The client can no longer log in until the account is reactivated." |

The admin page tells the user where the record went; the secretary page does not. This is the duplication cost this finding describes, caught in the act: an improvement applied to one copy. **Left as-is deliberately** — unifying it changes what the secretary page says, which is a product decision, not a refactor. It is recorded here so the merge resolves it on purpose rather than by whichever file is chosen as the superset.

Also noted while reading: `ARCHIVED_TAG_RE` (line 402) and `ADMIN_ARCHIVED_TAG_RE` (line 34) in `task_step_helpers.js` are **byte-identical regexes declared twice in the same file**.

#### Oversized files

Was 12 files over 2,000 lines; the extraction passes brought four of them under. **8 remain:**

| Lines | Was | File |
|---:|---:|---|
| 3,516 | 3,516 | `src/Pages/certificate/Edit_certificate.jsx` |
| 3,370 | 3,724 | `src/Pages/admin_page/accountant_task.jsx` |
| 3,222 | 3,581 | `src/Pages/secretary_page/task_management_secretary.jsx` |
| 2,641 | 2,641 | `src/Pages/client_page/client_appointment.jsx` |
| 2,349 | 2,349 | `backend/api/certificate_helpers.php` |
| 2,268 | 2,268 | `src/Pages/admin_page/scheduling_management_admin.jsx` |
| 2,128 | 2,282 | `src/Pages/secretary_page/client_management_secretary.jsx` |
| 2,081 | 2,234 | `src/Pages/admin_page/client_management.jsx` |

Dropped below the line: `my_tasks.jsx` (2,129 → 1,790), `work_update.jsx` (2,105 → 1,760), `accountant_work_update.jsx` (2,096 → 1,756), `client_create.php` (2,045 → 1,993).

`Edit_certificate.jsx` and `certificate_helpers.php` are not duplicates — they are single files that grew too large and need splitting on their own merits.

### 🟠 3. Test coverage — frontend

**247 Jest tests** cover the previously highest-risk frontend code: the RBAC merge logic, the legacy key migrations, the rollup rules, the report range/status utilities, the report field resolvers, and every extracted shared helper. *(The backend suite is finding 8.)*

Writing them surfaced one latent defect, now pinned by a test:

> **`my-tasks` precedence quirk.** When both a legacy `my-tasks` row and an explicit `work-update` row exist, the legacy row wins — so a revoke made in the Permissions UI would not stick. The shipped schema has no `my-tasks` rows and no backend file writes that key, so this is **latent, not live**; only a database migrated from an older version can reach it. See [`docs/RBAC.md`](docs/RBAC.md#legacy-key-migrations).

Still untested: all page components. That is the blocker on the page merges in finding 2.

### ✅ 4. Mixed line endings — **resolved**

Was: 65 of 292 source files on CRLF, producing phantom whole-file diffs in git.

**Done.** 66 files normalized to LF (CR bytes only — verified no token changed), and [`.gitattributes`](.gitattributes) now pins `eol=lf` for all source types, `eol=crlf` for Windows scripts, and marks binaries so they are never diffed. **0 CRLF source files remain.** All 91 PHP files re-verified with `php -l` afterwards.

### ✅ 5. Backend function duplication — **resolved**

The earlier passes only measured the frontend. Running the same order-independent comparison across all 92 PHP files found **396 redundant lines in 20 byte-identical functions** copied into 2–4 endpoints each — schema probes, status normalizers, name builders, and a notification insert.

**18 of them are now in 7 shared modules:**

| Module | Lines | Functions | Used by |
|---|---:|---:|---|
| `person_name_helpers.php` | 70 | 6 | the user, client and task endpoints |
| `payment_status_helpers.php` | 96 | 3 | `appointment_update`, `payment_update_status` |
| `appointment_status_helpers.php` | 48 | 3 | the 4 appointment endpoints |
| `task_record_helpers.php` | 41 | 2 | `task_create`, `task_update_status`, `task_list` |
| `consultation_action_helpers.php` | 27 | 1 | the 4 scheduling endpoints |
| `client_record_helpers.php` | 26 | 2 | `client_business`, `client_create`, `client_list`, `user_update` |
| `notification_helpers.php` | 19 | 1 | `client_create`, `task_create` |

**42 local definitions deleted across 18 endpoints — 712 deletions against 63 insertions, a net 649 lines.** Redundant duplication is down from **396 lines to 18**.

Every move was verbatim, and that claim is checked rather than asserted: the extraction script aborts if any two copies of a function differ, and a separate pass re-extracted all 42 originals from pre-change backups and confirmed each is byte-identical to the shared version.

Three failure modes are specific to PHP and were each verified:

- **Redeclare fatals.** A file that requires a module *and* keeps its local copy dies at load. Every local definition was removed in the same pass, then a scan confirmed each of the 18 functions is now defined exactly once in the tree.
- **Unresolved callers.** A file may have been *calling* a function it never defined, reaching a copy through the include chain. The `require_once` graph was walked transitively for all 38 caller/function pairs — all resolve.
- **Runtime, not just syntax.** `php -l` passes on all 99 files, but a missing function is a runtime fatal. All 18 modified endpoints were called over HTTP and returned their normal gates — 401, 405 or their own 400 validation message. **No 500s.**

**One function was deliberately left duplicated**, and it is the PHP twin of the frontend's `StatusBadge` case:

| Declaration | Why not extracted |
|---|---|
| `buildProfileImageSelect` | Byte-identical in `user_list.php` and `user_update.php`, but calls `columnExists` — which has **7 definitions with differing bodies** across the backend. It happens to be identical in these two files today; sharing the caller would make that coincidence load-bearing. 9 lines is not worth it. |
| `fail` | Byte-identical in `appointment_file.php` and `file_view.php`, but it is one member of the same family as the **52 divergent `respond()` definitions**. Hoisting 1 of 53 response helpers into a global `fail()` adds a name-collision hazard without addressing the pattern. |

The `respond()` sprawl — 52 definitions, no two alike — is the real remaining backend duplication. It is a convention problem, not a copy-paste problem, and unifying it means changing response shapes. That needs PHPUnit first.

### 🔴 6. Composer dependencies were never installed — **resolved, and it was live**

Moving PHPMailer onto Composer uncovered a defect that had nothing to do with PHPMailer.

`composer.json` declared `predis/predis` and `fgribreau/mailchecker`, and `vendor/composer/installed.json` claimed both were installed. **Neither package directory existed.** Only the 12 autoloader scaffolding files were committed; the packages behind them were not. `vendor/autoload.php` loaded fine and resolved to nothing.

Both call sites guard for it, so nothing crashed — they just silently took their fallback paths:

| Dependency | Guard | Silent consequence |
|---|---|---|
| `fgribreau/mailchecker` | `class_exists()` → `return false` | **Disposable-email blocking fell back to the admin-curated list alone** |
| `predis/predis` | `class_exists()` → `RuntimeException` → file counters | Redis rate limiting unavailable (no impact here — the driver defaults to `file` unless `REDIS_HOST`/`RATE_LIMIT_STORAGE` is set) |

The mailchecker one was **live and user-facing**. The curated blocklist in `backend/data/temp_mail_blocklist.json` holds ~24 domains and contains **none** of `mailinator.com`, `guerrillamail.com`, `yopmail.com` or `10minutemail.com` — so registration with any of them was accepted. `composer install` restored mailchecker's ~55,000-domain list; all four are now blocked and `gmail.com` still passes.

This is the strongest argument against the half-committed `vendor/`: the app reports itself healthy while a security control is switched off. `/vendor` is now gitignored in full, so the state is either "installed" or "obviously missing" — never "present but hollow".

### ✅ 7. PHPMailer moved onto Composer — **resolved**

8 files hardcoded `require_once __DIR__ . '/../../PHPMailer-master/src/{Exception,PHPMailer,SMTP}.php'`. All **24** lines are replaced by a single `vendor/autoload.php` require each, `phpmailer/phpmailer:^6.10` is in `composer.json`, and the 609 KB vendored directory is gone.

**The original rationale for this item was wrong, and the correction is worth recording.** It claimed the vendored copy was "pinned to whatever revision was downloaded and never receives security updates". Diffing it against the release told a different story: the directory is a snapshot of PHPMailer's **`master` branch**, not a release. Its `VERSION` file says 6.10.0 — because master carries the last tag's number — but its source contains two fixes that postdate the current 6.12.0 release:

| Only in the vendored snapshot | Reached by this codebase? |
|---|---|
| RFC 4954 handling for XOAUTH2 tokens over 497 bytes | **No.** Every mailer here uses `SMTPAuth` with username/password over STARTTLS; `AuthType` is never `XOAUTH2` |
| `SOCKET_EINTR` check in `get_lines()`, for non-English locales where the "interrupted system call" string is translated | **Effectively no.** It is on the SMTP read path, but requires a signal to interrupt `stream_select` under a non-English locale — not a condition this Windows/Apache deployment produces |

So the swap to 6.12.0 is a small *content* regression in exchange for a real *process* gain: the version is now declared, locked, auditable (`composer audit` runs clean), and upgradable with one command. An unmarked master snapshot cannot be any of those — nobody can tell what is in it, and it drifts behind the moment a new release lands.

Verified without sending mail to anyone: PHPMailer 6.12.0 resolves through the autoloader from every affected file, all 8 endpoints answer over HTTP with no 500s, and a message built with exactly the options this codebase sets — `isSMTP`, STARTTLS, `setFrom`, `addReplyTo`, `addAddress`, `isHTML`, quoted-printable encoding, HTML body plus `AltBody` — passes `preSend()` and produces a correct 878-byte MIME message.

---

## What Is Working Well

- **Password handling is correct.** Bcrypt via `password_hash`, legacy 64-char SHA-256 detected by regex and verified with `hash_equals`, then **transparently re-hashed to bcrypt on successful login**.
- **Uploads are properly gated.** `backend/uploads/` is `.htaccess`-denied. The only read path is `file_view.php`, which requires the file to be registered in the database *and* the caller to be authorized for the owning record.
- **The server never trusts the client.** `monitoring_user_has_module_access()` re-resolves permissions from `role_permissions` on every request. Account status is revalidated per request, so deactivating a user takes effect immediately rather than at token expiry.
- **`src/services/api.js` is genuinely sophisticated.** JWT refresh via response header, active/passive activity signalling so background polls don't extend sessions, 429 retry with backoff and cooldown, and a change-aware response cache keyed off `system_changes.php`.
- **Schema self-checks.** `monitoring_require_schema_columns()` returns a clear "import monitoring.sql" message instead of a fatal error when the database is stale.
- **Zero dead code markers and zero debug logging** across 116,000 lines.

---

## Database Health

**27 tables, all InnoDB, 52 foreign keys, 0 views/triggers/procedures. Every table is referenced by backend code — there are no unused tables.**

### ✅ 8. Backend test suite — **resolved**

The backend had zero tests. It now has **271 PHPUnit tests / 554 assertions**, in three suites that need no database server, no credentials and no fixture data — `composer test` runs them anywhere.

| Suite | Tests | Covers |
|---|---:|---|
| **Unit** | 230 | Pure functions: the 17 field validators, the shared helper modules, the status normalizers, disposable-email rules, **the RBAC resolver**, **the token-revocation store** |
| **Integration** | 24 | Database-backed helpers against **in-memory SQLite** — notification inserts, assignable-user lookups, payment-status resolution, **custom-role enumeration** |
| **Static** | 17 | Whole-backend guards that execute no code: repeated SQL placeholders, endpoint authorization, rate-limiter ordering, **the revocation wiring**, **information_schema scoping** |

The heaviest single target is `field_validation_helpers.php` — 17 validators that are, as its own docblock says, "the ones that actually protect the database". Government ID lengths, the Philippine phone normalizer, and the age-boundary arithmetic in the date-of-birth check are all pinned at their edges, not by example.

**Three defects surfaced while writing them.** That is the point of the exercise:

| Found | Severity | Status |
|---|---|---|
| **`temp_mail_blocker.php` had no rate limiting** — the only 1 of 65 endpoints that never called `monitoring_enforce_rate_limit()` | 🟠 Admin-gated, so exposure was limited, but it is exactly the fail-open class | **Fixed** — now matches its 64 siblings |
| **4 queries reused a named placeholder** in `chat.php`, `client_create.php` and `file_view.php` | 🟡 Harmless under emulation; a hard error the moment it is turned off | **Fixed** — each occurrence has its own name |
| **`inferNamesFromUsername` capitalizes a multi-word middle name only once** (`juan.santos.reyes.cruz` → `Santos reyes`) | 🟢 Cosmetic, only on accounts created without explicit names, editable afterwards | **Pinned, not fixed** — a test documents it |

#### The static suite is the interesting part

Two of the three long-standing architectural complaints are now enforced rather than merely noted:

- **`SqlPlaceholderTest`** extracts SQL with PHP's own tokenizer and fails if any statement reuses a named placeholder — the sole blocker to `ATTR_EMULATE_PREPARES => false`. It reassembles concatenation chains before checking, because queries here are routinely built as `'SELECT ' . userDisplayNameSql('u') . ' … :id'` and a placeholder repeated *across* fragments is precisely what a per-literal scan misses. An earlier regex-over-source attempt read comment prose as SQL and reported two dozen phantom hits; tokenizing removed all of them and found the four real ones.
- **`EndpointAuthorizationTest`** asserts that every file booting the API pipeline either calls a `monitoring_require_*` gate or appears in an allowlist of 8 deliberately public endpoints, each with a written reason. A second test fails if an allowlist entry later gains a gate, so the list cannot rot into a rubber stamp. This converts the documented fail-open risk from a review-time hope into a test-time failure.

#### ✅ The RBAC core is now covered — the extraction that unblocked it

This was listed here as *"the highest-value remaining target"*, blocked for one structural reason: `module_permission_store.php` requires `connection-pdo.php`, which **opens a live MySQL connection at file scope**, so the file could not be loaded into a test process at all. The backend authorization core — the code deciding what each role may actually do — was untested purely because of where it sat.

The split turned out to be clean, because the logic was already written to tolerate a missing connection. Of the file's 23 functions, **15 either are pure or take `?PDO $conn = null`** and fall back to the four built-in roles when none is given. Those moved verbatim into `backend/api/module_permission_resolver.php`; the DB-bound half — catalogue reads, the load/save transaction, row seeding — stayed put and now requires the resolver, so every existing caller sees the same combined API it always did.

| | |
|---|---:|
| Functions moved | 15 of 23 |
| Function bodies changed | **0** |
| New tests | **33** (25 unit, 8 SQLite-backed integration) |

Faithfulness was checked rather than asserted, twice over:

- **Byte comparison.** Re-concatenating the two new files reproduces the original body exactly — the single differing byte is the blank line that used to separate the two halves and now separates the two files.
- **Live A/B.** `GET module_permissions.php` was called against the real database with the pre-extraction file in place, then with the extracted one. The resolved matrix — 20 modules, 41 actions, five role keys including a real custom `role_5` — came back **byte-identical at 5,912 bytes both times**.

One deliberate change: the `monitoring_require_schema_columns()` call inside the role lookup is now wrapped in `function_exists()`. In production it is always defined, because the store requires `connection-pdo.php` first — so this is provably a no-op there. What it buys is the *other* branch of that function becoming testable: without it, a test connection can only ever reach the built-in fallback, and the code path that decides whether a custom role appears in the permission matrix at all would stay unexercised.

The tests target the rules that are not obvious from any single call site: a module's own flag is **derived** from its actions rather than stored — except for `certificate` and `edit-certificate`, which opt out; a stored value always beats the role default, *including an explicit `false`* (a revoke losing to its own default would make the Permissions UI look saved and change nothing); and the `tasks` module still answers to the legacy `show-actions` key that migrated databases carry, scoped to `tasks` alone.

#### What is still not covered

- **Endpoints themselves.** The suite covers helpers and whole-file properties, not request/response behaviour.
- **The DB-bound half of the permission store** — `monitoring_module_permissions_load()` and `_save()`. Still connection-bound by nature; the resolver split moved the *decision* logic out from behind it, not the SQL.
- `monitoring_enforce_rate_limit()` returns immediately when `PHP_SAPI === 'cli'`, which is a deliberate escape hatch and the reason helper files can be required in tests at all.

### ✅ 9. `EMULATE_PREPARES => false` — **resolved; the introspection layer was ported first**

**Done on 2026-08-05.** All 31 `SHOW … LIKE :param` probes are now `information_schema` queries, and statement emulation is off on all three connections. Native prepared statements send values to the server as parameters instead of PDO interpolating them into SQL first.

The history below is left intact because the reverted attempt is the more useful record — it is why this was done in the order it was.

| Step | Result |
|---|---|
| Port 31 probes across 19 files | `SHOW TABLES LIKE :t` → `information_schema.TABLES`; `SHOW COLUMNS FROM x LIKE :c` → `information_schema.COLUMNS`, with the table name **bound** instead of spliced in as a quoted identifier |
| Flip the flag | `connection-pdo.php`, `auth.php`, `rate_limit.php` |

**The equivalence was proven before a single file was edited.** A probe ran both forms side by side against the live database — the old one under emulation, the new one under native prepares — over 36 cases: every table and column this codebase looks for, plus a wildcard (`user%`), a missing table, and a missing column. All 36 agreed, including `COLUMN_TYPE` matching `SHOW COLUMNS`' `Type` exactly on `int(11)`, `tinyint(1)` and `varchar(255)`. The same probe confirmed the premise still held: `SHOW TABLES LIKE :table` is a syntax error under native prepares.

**Then the silent failure mode was tested for directly.** Finding 9's whole point was that these probes swallow errors and report the schema as missing, so *"no 500s"* proves nothing — the app would serve a 200 built from the wrong branch. So 20 schema-sensitive endpoints were called with a real admin session, once with the pre-port sources and emulation on, once with the ported sources and emulation off, and the **response bodies compared byte for byte**:

> **20 of 20 identical**, 19 of them HTTP 200 carrying real data — including `user_list.php` at 23,334 bytes, `client_list.php` at 18,571 and `appointment_list.php` at 8,371. The three endpoints that returned 500 on the previous attempt — `services_list.php`, `chat.php`, `client_form_options.php` — all match.

Write paths were checked separately, since native prepares change how values are bound on `INSERT`/`UPDATE` too: INSERT with a NULL and mixed types, UPDATE with integer binds, `IN(...)` with generated placeholders, `LIKE` with a bound wildcard, and DELETE — all inside a transaction that was rolled back, so no data moved.

**Two corrections to what this document previously claimed:**

- It said *"only 2 `LIMIT`/`OFFSET` placeholders exist (`chat.php`, `notification_query.php`)"*. There are **5** — `audit_logs_helper.php`, `task_list.php` and `user_list.php` were missed. The conclusion held (all five bind `PDO::PARAM_INT`, so none is sent as a quoted string, which natively is a syntax error), but the count was wrong, and this is the precondition where being wrong breaks a live page.
- The non-parameterised `SHOW` statements — `SHOW CREATE TABLE` in the backup writer, the bare `SHOW COLUMNS FROM x` sweeps in `task_list.php` and `appointment_list.php` — were never blockers. They go through `PDO::query()`, which does not prepare. Verified rather than assumed.

A new guard, `tests/Static/SchemaIntrospectionTest.php`, pins what the port depends on. The one that matters: **every `information_schema` query must be scoped with `… _SCHEMA = DATABASE()`**. `SHOW` was implicitly limited to the connected database; `information_schema` is server-wide, so an unscoped probe would report a column as present because *another* database on the same server has one by that name — the same silent-wrong-answer class the original attempt fell into. All 30+ queries pass, including the ones that predate this work.

> **One guard was written and then deleted.** It asserted that probes match identifiers with `LIKE` rather than `=`. It failed — on correct pre-existing code in `employee_specialization.php`, which already used `information_schema` with `=`. Since no call site anywhere passes a wildcard, both forms answer identically for every name this codebase probes, so the test pinned a style rather than a behaviour. Removed rather than weakened into an allowlist. The reasoning is recorded in the test file so nobody adds it back.

<details>
<summary>The original 2026-07-31 analysis — why this was blocked</summary>

### 🟠 9 (historical). `EMULATE_PREPARES => false` — **tried, reverted, and now correctly understood**

This sat on the action list for a long time behind one stated blocker: native prepared statements reject SQL that reuses a named placeholder. That blocker was cleared — the four offending queries were fixed and a test keeps new ones out. Two further preconditions were checked and also cleared:

| Precondition | Result |
|---|---|
| No `LIMIT`/`OFFSET` placeholder bound as a string | Only 2 exist (`chat.php`, `notification_query.php`); **both already pass `PDO::PARAM_INT`** |
| No parameters in identifier positions (`ORDER BY :col`) | **None** |
| Wire format unchanged | **Identical.** Since PHP 8.1 `pdo_mysql` returns native column types under *both* modes — verified against `DECIMAL`, `DATETIME`, `NULL`, `UNSIGNED` and a bound round-trip. Adding `ATTR_STRINGIFY_FETCHES` is what *would* have changed every response |
| Statements accepted by the server | **185 SELECTs** prepared, bound, executed and fetched natively against the live database. Zero failures |

So the flag was turned on across all three connection sites. **Three endpoints immediately returned 500.**

> **MariaDB does not accept parameters in `SHOW` statements.** `SHOW TABLES LIKE :table` and `SHOW COLUMNS FROM x LIKE :column` are a syntax error under native prepares — and the runtime schema-introspection layer is built entirely on that pattern, across **19 call sites in 15 files**.

The failure mode is the dangerous part. Every one of those probes is wrapped in a `try/catch` that treats an error as *"the table or column is not there"*. So disabling emulation does not fail loudly and uniformly — it makes the application quietly believe its own schema is missing. `services_list.php`, `chat.php` and `client_form_options.php` returned "import monitoring.sql"; `getBusinessTradeColumn()` would have silently returned the legacy column name forever.

**Reverted on all three connections.** What was kept:

- the four repeated-placeholder fixes, which are an improvement regardless
- `SqlPlaceholderTest`, which still forbids new repeats
- a new guard, `testEmulationStaysOnWhileShowStatementsTakeParameters`, that **encodes both the blocker and its exit condition**: while any `SHOW … LIKE :param` remains it fails if emulation is disabled, and once the last one is gone it inverts and fails until emulation *is* disabled
- the full reasoning, written next to the setting in `connection-pdo.php` rather than only here

The real work is porting 19 probes to `information_schema.TABLES` / `information_schema.COLUMNS`, which do accept parameters. That is a contained, mechanical change — but it is a change to the schema-detection behaviour of 15 files, so it wants its own pass rather than being smuggled in behind a connection flag.

**The lesson worth keeping:** static analysis cleared this change on every dimension it was asked about, and 185 live statements executed successfully. The construct that actually broke it was the one class of statement the analysis had filtered out as "not a query".

*(The count above was also low: the port found **31** call sites across **19** files, not 19 across 15.)*

</details>

### 🔴 10. Logging out did not end the session — **resolved, and it was live**

Reported from the application, not found by a scan: log out, close the tab, open a new one, type `localhost:3000` — and the dashboard loads, still signed in. Every scan in this document had walked past it.

**Three things had to be true at once. All three were.**

| Layer | State |
|---|---|
| Client | The whole login lives in **tab-scoped** `sessionStorage` (`session:user`, `isLoggedIn`, `user_role`, `user_id`), so a new tab genuinely does start blank — which is why the bug looks impossible from the frontend |
| Cookie | `monitoring_auth_jwt` is set with `'expires' => 0` — a *browser*-session cookie. It outlives a tab and dies only with the browser process, and Chrome's "continue where you left off" keeps it past that |
| Server | `monitoring_read_session_user()` tries the JWT **before** the PHP session and rebuilds `$_SESSION` from it. Destroying the session ends nothing while the cookie stands |

On boot the SPA asks `session_status.php` unconditionally, is told it is authenticated, and both the landing page and the login page then auto-redirect to `getHomePathForRole(user)`. The redirect was working exactly as designed; the answer it was given was wrong.

**Nothing could revoke a token.** `jti` was generated on every mint and never stored or read — so a token, once issued, was valid until its own `exp` no matter what logout did. That left two ways for a logged-out browser to come back:

| Cause | Mechanism |
|---|---|
| **The long-poll race** | `system_changes.php` holds a request for up to **25 seconds**, but writes its `Set-Cookie` at the *start*, in `monitoring_require_auth()`. Log out inside that window and the response — arriving seconds later — **re-plants the cookie the logout just cleared**, carrying the token's original expiry. Every authenticated endpoint re-issues the cookie on every response, so any in-flight request did this; the long-poll just held the widest window |
| **Swallowed logout failure** | The client posted `logout.php` as `.catch(() => null)`. A 500 or a dropped connection cleared the tab anyway, so the browser *looked* signed out while the server session stayed live |

#### The fix — revoke the login, not the token

Every token minted for one login now carries a shared `sid`; `jti` cannot do this job because a fresh one is generated per request. `monitoring_destroy_session()` writes that id to a file-backed store, and `monitoring_decode_jwt()` refuses any token carrying a revoked id. That kills the login itself — including copies of its token re-planted after the fact.

| Change | File |
|---|---|
| The revocation store, with its own failure policy | `backend/api/auth_revocation.php` *(new)* |
| `sid` minted per login, carried through every re-issue, checked on decode | `auth_jwt.php` |
| Revoke first, then clear — the id lives in `$_SESSION` | `auth.php` |
| Long-held requests suppress the cookie refresh entirely | `system_changes.php` |
| Logout retried rather than dropped; a failure is reported, not swallowed | `src/context/AuthContext.jsx` |

The store is deliberately **not** in the database: logout has to work when MySQL is down, and a schema migration is a worse failure mode than a directory that cannot be created. It is `backend/data/auth_revocations/`, covered by the existing `.htaccess` deny — verified 403 over HTTP — and holds only SHA-256 hashes, never a usable id.

**Three properties were designed for and are each pinned by tests**, because the danger in a change like this is not that it fails to log people out, it is that it logs the wrong people out:

- **It cannot lock anyone out.** An unreadable store reads as *not revoked* — precisely the behaviour that existed before it. And `monitoring_ensure_live_auth_session_id()` refuses to hand a revoked id to a new login, which would otherwise be a permanent login loop.
- **Other devices are untouched.** Each login gets its own id, so signing out on one browser leaves another signed in.
- **Nobody can revoke someone else's login.** Reading a token's `sid` still requires a valid signature. `monitoring_verify_jwt_claims()` was split out of `monitoring_decode_jwt()` for exactly this: logout needs the id of a token it is about to kill without also enforcing expiry, but an *unsigned* `sid` would be a remote logout primitive for anyone.

#### Verification

The race cannot be reproduced by unit test — it needs a browser and a 25-second wait — so it was reproduced over real HTTP instead, by minting tokens with the live signing secret:

| Step | Result |
|---|---|
| New tab with the cookie, **before** logout | `authenticated: true` — tokens still work |
| `POST logout.php` | `success: true` |
| **The same cookie again** — the reported bug | `authenticated: false` ✅ |
| A second token standing in for the long-poll's, presented **after** logout | `authenticated: false` ✅ |

Separately, the real backend was driven through login → session-rebuilt-from-cookie → profile update → idle timeout to confirm each still authenticates, and the static guards were **mutation-tested**: the first attempt at removing the revocation call still passed, because the string survived inside a `function_exists()` check, so the mutation was tightened until the guard caught it. A guard that cannot fail is not a guard.

**One transitional effect, by design.** Tokens minted before this change have no `sid` and are refused — but they fall through to the PHP session, which immediately issues one that can be revoked. Nobody is logged out; only a browser whose session file was already gone re-authenticates once.

**The lesson worth keeping:** every layer here was individually correct. `sessionStorage` is tab-scoped *on purpose*, the cookie is `httpOnly` *on purpose*, and the JWT is tried first *on purpose* so a lost session file does not sign a user out. The defect lived in the seam between three deliberate decisions, which is why nine findings of file-by-file analysis never saw it.

### Normalization Issues

1. **Dual specialization modeling.** `user.specialization_type_ID` (1:1 FK) coexists with the `user_specialization` junction table (M:N). Two sources of truth for the same fact.
2. **`client_services.Steps`** stores a text snapshot of task steps whose canonical source is `bundle_tasks`. The schema comment acknowledges this as a *"candidate for future junction table normalization."* Step edits can drift from the template.
3. **`permissions.User_ID`** is vestigial — the column comment states it is *"not part of permission logic."*
4. **Duplicate foreign key** on `edit_certificate`: `edit_certificate_ibfk_1` and `edit_certificate_ibfk_service` are identical (`Services_type_Id` → `services_type`).

### Design Notes

The polymorphic `status` table (`Status_group` + `Status_name`, shared by 8 tables) is elegant but untyped — nothing prevents an `appointment.Status_ID` pointing at a payment status. Column naming is inconsistent across the schema (`Client_ID` / `client_id`, `User_id` / `User_ID` / `user_id`), which is why the frontend needs `firstNonEmptyString()` fallback resolvers throughout.

---

## RBAC Health

**Two-layer model, enforced on both frontend and backend.**

- **Catalogue:** `src/utils/module_permissions.js` defines 7 sections, **19 modules**, and **41 actions** with the four built-in roles (37 static + one generated messaging action per role, so the count grows with custom roles). Each carries a per-role `defaultAccess` map. Full matrix in [`docs/RBAC.md`](docs/RBAC.md).
- **Storage:** `permissions` (module/action catalogue) × `role_permissions` (grant matrix). Catalogue rows auto-seed for any module missing from the database.

```
Login → session/JWT → ModulePermissionsContext fetches module_permissions.php
  → mergePermissions(stored, roleKeys)     // defaults fill gaps
  → filterNavItemsByAccess()               // sidebar pruning (layouts)
  → <ModuleAccessGate accessKey=…>         // route-level block
  → api call → monitoring_require_role_or_any_module_access()  // server re-check
```

Permission changes propagate live via `useModulePermissionRealtimeToasts` and a `localStorage` change event; three observer components toast grant/revoke in real time.

**Risk:** authorization depends on each endpoint remembering to call a `monitoring_require_*` gate. A missed call **fails open**.

---

## Recommendations

### Security
1. ✅ ~~`connection-pdo.php` omits `charset=utf8mb4` in its DSN (`auth.php` includes it). Add it, plus `PDO::ATTR_EMULATE_PREPARES => false`.~~ **Both done.** The charset was declared in an earlier pass; emulation was switched off on all three connections once the 31 `SHOW … LIKE :param` probes were ported to `information_schema` — see finding 9.
2. The CORS development fallback allows *any* `localhost`/`127.0.0.1` origin when `ALLOWED_ORIGINS` is unset. Make production fail closed.
3. Add a shared front-controller for authorization, or at minimum a CI check asserting every endpoint calls a `monitoring_require_*` gate.
4. ✅ **Done.** `user.Password` widened from `varchar(64)` to `varchar(255)` — bcrypt fits at 60, but Argon2id needs ~96 if `PASSWORD_DEFAULT` ever changes. Applied to the live schema and to `database/monitoring.sql`.
5. **`task_workload_settings.php` gates its POST at module level while both UIs gate at action level.** The server requires admin role *or* any `tasks` module access; the admin and secretary pages both require the finer `tasks:task-limit` action. So a role holding `tasks` but not `task-limit` sees no editor anywhere and can still change the global workload limit by posting directly. Pass `'task-limit'` as the `$actionKey` argument — `monitoring_require_role_or_module_access` already accepts one. Found while measuring the task-page pair; see finding 2.

### Performance
5. ~~Add indexes on `client_services.Status_ID` and `client_services.User_ID`.~~ **Withdrawn — this recommendation was wrong.** Both indexes already exist, alongside six composite indexes covering the task-list query paths. Verified against the live schema and the shipped dump. See [`docs/DATABASE.md`](docs/DATABASE.md#indexing).
6. Consolidate per-page `startAutoRefresh` intervals onto the single `system_changes.php` change-probe subscription.
7. Code-split the 8 remaining files over 2,000 lines; each page is currently one large lazy chunk.

### Code Structure *(highest ROI)*
8. **Collapse the six duplicate page pairs** behind shared components with a role prop.
9. Split `certificate_helpers.php` (2,349) and `Edit_certificate.jsx` (3,516) into feature modules. *(`client_create.php` fell to 1,993 in the backend deduplication pass and is no longer on the list.)*
10. ~~Consolidate the five near-identical `src/logout/*.jsx` handlers into one parameterized by role.~~ **Withdrawn — already done.** The four role files are 5-line aliases that delegate to `workspace_logout.jsx`; there is one implementation, and the named exports exist so call sites read as their own role. Nothing to merge.
11. ✅ ~~Unify the **52 divergent `respond()` definitions** behind one response helper.~~ **Done — and "divergent" was wrong.** Grouped by normalised body, all 52 are identical; the bodies never differed, only their type declarations did. Now one `monitoring_respond()` in `auth.php`, which all 52 already require. See finding 5.

### Maintainability
12. ✅ ~~Normalize line endings to LF; add `.gitattributes`.~~ **Done** — see finding 4.
13. ✅ ~~Move PHPMailer into `composer.json` instead of the vendored `PHPMailer-master/` directory.~~ **Done** — see finding 7.
14. ✅ ~~Add tests, starting with the RBAC merge logic.~~ **Done** — 247 tests, RBAC merge logic included. Backend still untested.
15. ✅ ~~Fix the ~40 `react-hooks/exhaustive-deps` warnings.~~ **64 → 13, and the remaining 13 were checked rather than assumed.**

    The old entry here said the survivors "need `useCallback` first" — a prescription written from the warning text without reading the code. Tracing them says otherwise. They fall into two shapes, both safe:

    * **`useEffect(…, [])` calling a `loadX()` on mount.** Running once is the intent. Each `loadX` reads *no* component state — only `useState` setters and imported request functions, whose identities React guarantees are stable. Nothing can go stale because nothing is captured.
    * **`useMemo` building table columns whose buttons call a handler.** Every one of those handlers takes its row as an **argument** (`handleDisableToggle(specialization)`, `openEditModal(client)`), and again touches only setters and imports. `new_specialization.jsx` is the strongest case: its column memo has a genuinely empty `[]` dep array, so the handlers are captured at mount and never refreshed — and it is still correct, because there is no captured state for a later render to invalidate.

    Adding `useCallback` to all of them would churn eight untested pages for no behaviour change, and a `useCallback` given the wrong deps *introduces* the staleness the raw version does not have. **Two warnings were real and both were mine**, from this session's merges: a missing `clientStatusFilter` (a per-route prop, so genuinely needed) and a mount-only polling effect in `task_management_page.jsx`, now carrying a targeted disable that says why. Both fixed.

---

## Cleanup Inventory

### Safe to remove

| Item | Reason |
|---|---|
| `src/assets/site.webmanifest` | Duplicate; the `public/` copy is the one served |
| `build/` | Regenerable CRA output |
| FK `edit_certificate_ibfk_1` | Exact duplicate of `edit_certificate_ibfk_service` |
| Column `permissions.User_ID` | Documented as outside permission logic |

### Verified NOT removable

- **Unused frontend files:** none — every module in `src` is imported somewhere.
- **Unused API endpoints:** none — all 62 endpoints are called from `src`.
- **Unused database tables:** none — all 27 are referenced by backend code.
- `services/consultationSlots.js` vs `utils/consultationSlots.js` — correctly layered (API wrapper vs pure normalizers), not duplicates. Shared basename is a readability nit only.
- The 6–17 line page shims (`inactive_clients.jsx`, `inactive_employee.jsx`, the profile wrappers, `scheduling_management_secretary.jsx`) are thin by design.

---

## Documentation

Added 2026-07-31:

| Document | Contents |
|---|---|
| [`docs/API.md`](docs/API.md) | 63 live endpoints, auth gates, request pipeline, 24 helper libraries |
| [`docs/DATABASE.md`](docs/DATABASE.md) | 27 tables, mermaid ERD, all 52 foreign keys, normalization notes |
| [`docs/RBAC.md`](docs/RBAC.md) | 19 modules × 41 actions × 4 roles, rollup modes, legacy migrations |
| [`docs/SETUP.md`](docs/SETUP.md) | Install, configure, run, deploy checklist, troubleshooting |
| [`.env.example`](.env.example) | All 18 consumed environment variables with defaults |

Still missing:

- **No OpenAPI spec or Postman collection** — `API.md` is prose, not machine-readable
- **No JSDoc/PHPDoc** on individual functions
- **`README.md` is still stock Create React App boilerplate** — it should point at `docs/`
- **`TODO.md` is 417 bytes and stale**

---

## Priority Action List

### Open — do these next

Ordered by return on effort.

| # | Action | Impact | Effort | Detail |
|---:|---|:---:|:---:|---|
| 0 | ✅ ~~Decide and resolve the task-page assignee-matcher drift~~ | | | **Done** — two implementations of "who may be assigned a task" disagreed on **11 of 30** measured combinations. Unified onto the catalogue-aware rule with the secretary bypass kept as an explicit flag; `specialization_type_list.php` widened to admit `tasks` so the secretary board can read the catalogue at all. Zero change on live data. See finding 2 |
| 1 | **Merge the remaining two page pairs, test-first** | 🔴 ~−3,000 lines | High | **The only substantial work left.** Order set by measured divergence, not shared-line count. ⚠️ **The ordering held but the reasoning did not:** `task_management` measured 10% like the work-update pair, but that 10% was *behavioural*. Resolving it (#0) dropped the pair to **6.2%**, so the merge itself is now cosmetic. `client_management` stays **last** (23% apart, structurally different, carries its own live drift). Pattern: role-varying behaviour into tested pure functions plus a scope table, then the superset copied verbatim, verified by diffing against *both* originals |
| 2 | ✅ ~~Unify the 52 divergent `respond()` definitions~~ | | | **Done.** They were not divergent — all 52 bodies are identical. Verified by probing every rewritten endpoint over HTTP, which is what caught the BOM |
| 3 | ✅ ~~Wrap the remaining hook dependencies in `useCallback`~~ | | | **Retired — the premise did not survive checking.** 18 → 13, and the 13 are benign. See below |
| 4 | ✅ ~~Port the schema-introspection layer to `information_schema`, then set `PDO::ATTR_EMULATE_PREPARES => false`~~ | | | **Done** — 31 probes ported across 19 files, emulation off on all three connections, proven by a byte-for-byte A/B of 20 live endpoint responses. See finding 9 |
| 5 | ✅ ~~Extract the pure RBAC logic out of `module_permission_store.php`~~ | | | **Done** — 15 of 23 functions moved verbatim into `module_permission_resolver.php`, 33 tests added, verified byte-identical against the live matrix. See finding 8 |
| 6 | ✅ ~~Add a CI check that every endpoint calls a `monitoring_require_*` gate~~ | | | **Done** — `tests/Static/EndpointAuthorizationTest.php`, with an 8-entry allowlist of deliberately public endpoints and a second test that fails when an entry goes stale |

**What is left is page-level behaviour.** Every architectural item on this list is now done: the authorization core is tested, the schema layer is ported, and native prepared statements are on. The remaining entries are a consistency cleanup and a hooks refactor — neither moves the score much. **The three page pairs are the only substantial work outstanding.**

> **A note on what analysis missed.** Finding 10 was a live, user-facing authentication defect that nine findings of file-by-file scanning never surfaced — it lived in the interaction between three individually-correct decisions, not inside any one file. Worth remembering when this document reads as though the scan is the whole picture.

### Completed — 2026-08-06

| Action | Result |
|---|---|
| **Publish a machine-readable API spec — generated, not written** | `docs/` had no machine-readable spec. `docs/API.md` turned out to be complete (all 65 endpoints named — checked, not assumed), so the gap was the format, not the coverage. `tools/generate_openapi.php` derives an **OpenAPI 3.1 spec with 65 paths** from the source: methods from the bootstrap call, authentication from `monitoring_require_auth`, authorization from the role/module gates, throttling from `monitoring_enforce_rate_limit`. Generated rather than hand-written for the reason this pass keeps rediscovering — hand-maintained documentation drifts, and a confidently wrong spec is worse than none. `OpenApiSpecTest.php` holds the committed file byte-identical to a fresh generation: **5 tests, 3 mutations, 3 caught** (a new endpoint left unregenerated, a hand-edited spec, a widened role gate). Body schemas are **deliberately omitted** — they are assembled at runtime from undeclared arrays, so any schema would be a guess presented as a contract, and the spec says so rather than inventing one. The role-bypass audit ships inside it as `x-authorization`. Documentation 8.5 → **9.2** |
| **Enforce the request-handling layer, and re-measure a stale row** | Architecture was scored 7.5 on "no formal backend middleware layer". Checked rather than carried forward: one exists. `monitoring_bootstrap_api()` handles content type, CORS, preflight and method declaration, and **all 65 request handlers call it** — the other 33 files under `backend/api` are libraries that correctly do not. It stays a convention rather than a framework, so `EndpointBootstrapTest.php` now enforces it: 4 tests, 3 mutations, 3 caught, including a new endpoint that forgets the call and a library that starts writing its own JSON body. **Mutation caught a flaw in my own test first** — the check used `str_contains(…, 'monitoring_bootstrap_api')`, which matched `monitoring_bootstrap_api_DISABLED`, so renaming a call left every test green. Matching the call rather than the substring fixed it. Architecture 7.5 → **8.3**; Code cleanliness 9.0 → **9.1** (its rationale still claimed 18 lint warnings; the real number is 13) |
| **Audit the `role OR module` gates across the backend** | The user-management finding, generalised. **21 endpoints** authorise on role *or* module access, so any role named in an endpoint's allow-list never reaches the module check — the permissions UI cannot deny it that endpoint. Two (`task_list.php`, `system_changes.php`) name **every built-in role**, making the matrix ineffective there for anyone built in. Established as the access model rather than a hole by checking two things instead of assuming them: those endpoints scope rows by **session identity** (a client asking for everything still gets only their own), and the module path is the **only** control for custom roles — of which the live database has one, `gawgaw` at id 5. `RoleBypassAuditTest.php` parses the gates and pins the result: **5 tests, 3 mutations, 3 caught**, including a guard asserting the parser still finds ≥20 call sites, since a parser matching nothing would make the rest vacuous. **No code changed** — the point is that the model is now visible and enforced |
| **Test user management, and pin what its permissions actually do** | 12 tests over the four gates that decide who may create accounts, edit them, and switch them off. Tested as a **secretary with explicit per-action permissions**, because an admin short-circuits the gate function and would make every check pass for the wrong reason. **6 of 6 mutations caught.** The finding: the `view` action is **presentational, not an authorization boundary** — `loadUsers` has no view check, and `user_list.php` authorises on `role OR module`, with `SECRETARY` in the role list, so every secretary receives the staff list whatever the matrix says. Left unchanged deliberately: that is the system's access model, and narrowing it would change who can read staff records in every deployment. What was wrong was that the limit was invisible, so it is now pinned by a test that names it |
| **Test the permissions matrix** | The last page on the blast-radius list. 11 tests over the three stacked rules that decide who may change whose access — unlocked, not Admin, and the one selected column. **6 of 7 mutations caught**, and the survivor was proven to be *redundancy in the page* rather than a test gap: lock state has two sources, and breaking both does fail. Mutation also caught a weak assertion of mine — "locks after saving" passed with locking removed entirely, because saving *deselects* the column too, so `disabled` went true from a different rule. Disabled is not locked |
| **Test the auth pages, ranked by blast radius** | `login.jsx` had no test and is the worst page to get wrong in either direction. 11 tests, **4 of 4 mutations caught**, with the weight on negative assertions — a page that shows an error *and also* signs the user in passes a naive test. `getHomePathForRole` is left unmocked so a role routed into someone else's workspace fails here. Writing it exposed a bundle defect: the login page could not render in jest because it statically imports `SignUpModal` → `sign_up.jsx` → a **158 KB map library**, in the load path of the most-visited page for a form most visitors never open. Making the *modal* lazy would have broken a deliberate idle-time address warm-up, so only the map moved behind `import()`. Verified with a build on each side: the leaflet chunk request moved from `main.js` into a new sign-up chunk. That also made a 1,566-line page testable for the first time — `sign_up.jsx` used to throw on import — and it now has 3 smoke tests, one asserting the map is *not* pulled in on step one |
| **Investigate the files over 2,000 lines** | The last item, and it closes as *mostly no action* — which is the finding. Scanned for logic duplicated between the six files and against the shared modules, since a rule stated twice is the failure mode that bites; size is not. **Two leads came back negative and are recorded so nobody re-chases them**: `ConsultationSlotPicker` exists in both scheduling pages but is **40.8% divergent** — same name, two different components — and the local `isProcessingService` agrees with the shared one on all four catalogue values. **One was real**: the consultation status rules governing what a client may *request* and what staff may *grant* lived in two copies. Consolidated into `consultation_status_helpers.js` under the pages' original local names, so no call site changed. **38 tests, 5 mutations, 5 caught.** The tests found a fifth divergence reading had missed twice — `\|\| ""` vs `?? ""`, which rendered a numeric `0` as the literal status `"0"` on one page. Then gave **both** scheduling pages their first tests (8 each): the shared imports are aliased to the pages' original local names, so a wrong alias fails at runtime rather than at build time, and only a page-level test sees that — swapping it fails 4 of the 8 |
| **Verify the work-update refresh guards, and fix what that exposed** | The last acknowledged test gap, closed with controllable promises and two Cancel clicks — the only route to two genuinely overlapping requests, since every forced call site is a user action. **5 mutations, 5 caught**, including a dedup guard that *latches* instead of releasing: it passes the concurrency test perfectly and then stops the board refreshing forever. The mount guard is documented as unobservable only after measuring it — strip every `pageMountedRef` check and all 50 tests stay green. **The defect it found:** `refresh` skips `setTasks([])` on silent failures so a background poll losing the network cannot clear a board someone is reading, but the card grid was gated on `error ? null` and hid the preserved rows anyway — a bare gap under the filters, no message, no empty state, until some later refresh happened to succeed. A failed remark save did it too. `error` was read once in 1,819 lines and that read was the bug; the toast was never missing, only the list |

### Completed — 2026-08-05

| Action | Result |
|---|---|
| **Make logging out actually end the session** | A live defect: a logged-out browser walked straight back into the dashboard in a new tab. Nothing could revoke an issued token — `jti` was generated and never stored — and a 25-second long-poll re-planted the auth cookie *after* logout cleared it. Tokens now carry a revocable per-login `sid`, `monitoring_destroy_session()` writes it to a file-backed store, and `monitoring_decode_jwt()` refuses it. Reproduced and confirmed fixed over real HTTP; 18 tests, including mutation-tested static guards. See finding 10 |
| **Merge the work-update pages** | The third page merge and the largest so far: two ~1,780-line files became one 1,774-line shared page, **−1,788 net**. Built by a script with declared occurrence counts, so no substitution could silently miss. Two apparent differences dissolved: the pages' different archive implementations reach the same answer, and the admin `statusStyle`'s `"done"` branch is unreachable because `activeTasks` drops those tasks first. Verified against **both** originals — 133 intentional hunks vs admin, and on the secretary side the check that mattered was the accent: of 23 amber usages only **5** are role-specific, so a blanket indigo→amber swap would have repainted 18 shared elements with nothing to catch it. See finding 2 |
| **Re-rank the page merges, and start the work-update pair** | The pair-wise "shared lines" ranking measured the wrong thing. Re-measured as **divergence**: the work-update pair is **6%** apart (118 lines) while `client_management` — the "clean pair" — is **23%** apart and structurally, not cosmetically, different. The cluster this document called hardest is the *easiest* per pair; its difficulty is three-way coordination, not content. Step 1 of the work-update merge is done: all four role axes are now `WORK_UPDATE_SCOPES` with **25 tests**, including one asserting the two pages' different archive implementations reach the same answer. Also surfaced live drift in the `client_management` pair — `getClientStatusPageLabel` exists on the admin page only, so the secretary toast omits where the record went. See finding 2 |
| **Turn on native prepared statements** | The item that had been tried and reverted. All **31** `SHOW … LIKE :param` probes across 19 files became `information_schema` queries with the table name **bound** rather than spliced in, then `PDO::ATTR_EMULATE_PREPARES => false` went on all three connections. Equivalence was proven on 36 live probes *before* any file was edited, and the silent-failure mode was tested for directly: 20 schema-sensitive endpoints answered **byte-identically** before and after, 19 of them 200s carrying real data. Also corrected a wrong precondition in this document — there are 5 bound `LIMIT`/`OFFSET` sites, not 2. See finding 9 |
| **Extract the backend RBAC core** | The last structural blocker on backend testing: `module_permission_store.php` could not be loaded in a test process because `connection-pdo.php` opens MySQL at file scope. 15 of its 23 functions moved **verbatim** into `module_permission_resolver.php`; the store requires it, so every caller is unchanged. Proven by byte comparison *and* by an A/B of the live permission matrix — identical at 5,912 bytes before and after. **33 new tests.** See finding 8 |

### Completed — 2026-07-31

| Action | Result |
|---|---|
| Tests for the RBAC merge logic | 45 tests; surfaced the latent `my-tasks` precedence quirk |
| API reference, ERD, RBAC matrix, setup guide, `.env.example` | `docs/` — Documentation 3.0 → 8.0 |
| Normalize line endings + `.gitattributes` | 66 files; 0 CRLF remain, pinned against recurrence |
| Extract duplicated declarations to shared modules | 6 modules, 102 declarations, −2,925 lines; mechanically-safe frontend duplication exhausted |
| **Deduplicate the PHP backend** | 7 modules, 18 functions, 42 local definitions deleted across 18 endpoints, **−649 lines**. Backend redundancy 396 → 18 lines. Every move proven verbatim against pre-change backups; all 38 caller/function pairs resolved through the `require_once` graph; all 18 endpoints smoke-tested over HTTP with no 500s. `buildProfileImageSelect` and `fail` deliberately left duplicated |
| **Install the declared Composer dependencies** | `predis` and `mailchecker` were declared and recorded as installed but **absent from disk**. Both guard for it and fell back silently — so disposable-email blocking had been running on a ~24-domain curated list that excluded every major temp-mail provider. Now live again with ~55,000 domains. See finding 6 |
| **Move PHPMailer onto Composer** | 24 hardcoded requires across 8 files replaced by one autoload line each; the 609 KB vendored `master` snapshot removed; `phpmailer/phpmailer:^6.10` declared and locked at 6.12.0. `/vendor` gitignored in full so it can no longer be half-committed. `composer audit` clean. Verified by building a real MIME message through `preSend()` — no mail sent |
| **Stand up the backend test suite** | **199 PHPUnit tests / 308 assertions** in three suites (Unit, SQLite-backed Integration, whole-backend Static), runnable with `composer test` on a clean checkout. Found and fixed the one endpoint with no rate limiting and 4 queries reusing a named placeholder; pinned a cosmetic name-casing quirk. Authorization-by-convention and the placeholder rule are now enforced by tests. See finding 8 |
| **Settle the `EMULATE_PREPARES` question** | Attempted, reverted, and the real blocker identified: MariaDB rejects parameters in `SHOW` statements, which 19 schema probes across 15 files depend on — and they swallow the error, so the failure is silent rather than loud. A test now encodes both the blocker and the exit condition. See finding 9 |
| **Merge the first duplicated page pair** | 28 tests written first, then `archive_tasks_completed{,_secretary}.jsx` collapsed into one shared component: **−218 duplicated lines, +134 shared, −93 net**, four call sites simplified, both originals deleted. A parity test asserts the two role variants differ *only* in their caption — which caught that the admin copy says "current admin" where the secretary copy says just "secretary" |
| **Merge the appointment pages** | The first merge of a real page: 2,819 lines across two files differing on 29, **−1,336 net**. The two genuine behaviours (admin's payment-first ordering, secretary's consultation filter) became tested pure functions behind an `APPOINTMENT_SCOPES` table; the ~1,370 identical lines were copied verbatim and verified by diffing the result against the pre-merge original. 26 tests. See finding 2 |
| Tests for the extracted shared helpers | 98 tests, all green on first run |
| **Create `announcement_delete.php`** | Fixes the live 404. Same rate limit, role gate and error handling as its siblings, plus an audit entry since deletion is irreversible and nothing else records it |
| **Delete the `account_switch.php` wrappers** | Removed 24 lines of unreachable code aimed at an endpoint that never existed. **Zero missing endpoint references remain.** |
| **Declare `charset=utf8mb4` in `connection-pdo.php`** | Verified a no-op on this server (already the default) — it stops the charset depending on server config, matching what `auth.php` always did |
| **Close the CORS localhost bypass** | `Origin: http://localhost` now only passes when the server is itself reached locally. Local development is untouched; a public deployment no longer honours a forged localhost origin |
| **Widen `user.Password` to `varchar(255)`** | Applied to the live schema and `database/monitoring.sql`. All 17 rows intact |
| **Untrack runtime state under `backend/data/`** | 7 files (chat presence + 6 throttle stamps) untracked and ignored; both directories are recreated automatically. `.htaccess`, `.gitkeep` and the admin-curated `temp_mail_blocklist.json` deliberately kept |
| **Consolidate `formatDocumentTypeLabel`** | Dropped the page-local copy in favour of the canonical one in `utils/document_management.js`, which resolves every alias the local copy knew plus two more. Verified identical output for all ten `document_type` rows before switching |
| **Replace the stock CRA `README.md`; refresh `TODO.md`** | README now describes the actual system, stack, layout, roles and contributing rules, and links the `docs/` set. `TODO.md` points at this action list instead of holding a stale one-off note |
| **Clear the safe lint warnings** | **64 → 18.** Added 33 provably-stable setters (`useState` setters and a `useCallback([])` result — React guarantees both identities never change, so the hooks cannot re-run) to their dependency arrays, and removed all 7 redundant regex escapes. Every remaining warning is a component-body function, which is *not* safe to add without `useCallback` |

**Totals as of 2026-08-06:** **921 tests** (631 Jest / 34 suites · 290 PHPUnit / 639 assertions) · build compiles clean · **13 lint warnings** (was 64), all checked and benign · all 102 PHP files parse · **52/52 endpoints verified over HTTP** · overall score 7.4 → 8.9 (recalibrated to the mean of its rows)

> **One recommendation withdrawn.** An earlier revision advised adding `Status_ID` and `User_ID` indexes to `client_services`. Both already existed, alongside six composite indexes. Corrected in [`docs/DATABASE.md`](docs/DATABASE.md#indexing).

# SpecSmith

**Data feed specs, stories and tests for Confluence and Jira, kept right when the feed changes.**

SpecSmith is an [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app for data teams. Upload the CSV extracts for a new data feed, and SpecSmith profiles them, builds a reviewable column-level spec, publishes it to Confluence, plans the delivery work in Jira, and generates the test plan. When the next version of the feed arrives, it detects what changed and updates everything that depends on it.

> **AI drafts, rules decide, humans approve.**
> Anything that can be decided by rules is decided by rules. Rovo agents only fill the gaps, every AI suggestion is reviewed before it's used, and every write to Confluence or Jira is previewed with a dry run first.

---

## Why

Onboarding a data feed usually means:
- days of hand-writing column specs in Confluence
- creating the same Jira stories again
- drafting hundreds of test cases

And when the feed changes three weeks later, nobody updates any of it. One silently renamed column across 200 columns becomes a production defect.

SpecSmith treats the spec as a living artifact with a full lifecycle:

```
Intake → Spec → Enrich (AI) → Review & sign-off → Deliver (Jira) → Test → Change (v2 arrives) → Reuse
```

## Features

| Area | What it does |
|---|---|
| **Profiling** | Parses CSVs **in your browser**, so raw data never leaves your machine. Only column profiles are sent: types, null %, lengths, patterns and hashed values. |
| **Rules engine** | Infers types, keys, naming-convention fixes, nullability and PII hints, and finds relationships across files. Rules are driven by config files you can edit. |
| **Spec editor** | An editable grid where every value shows its source (`user`, `config`, `reused`, `derived`, `ai` or `tbd`). Unverified values are highlighted yellow, in the app and in Confluence. |
| **Confluence publishing** | Parent and per-file spec pages, an ER diagram, and a live status macro. Updates are idempotent and protected against overwriting edits made outside SpecSmith. |
| **Jira planning** | An Epic plus template-driven stories with BDD acceptance criteria, linked both ways to the spec. |
| **Test design** | Rules choose the checks (type, length, nullability, keys, relationships, PII masking), and the test plan includes a traceability matrix. |
| **Export pack** | Target DDL, dbt `schema.yml`, a data contract (YAML), JSON Schema and SQL check scripts. |
| **Rovo agent crew** | Seven narrow agents that draft descriptions, PII verdicts with cited evidence, test wording and change summaries. Code validates their output, and a human accepts or rejects it. |
| **Schema drift** | Upload v2 of a feed to see added, removed and renamed columns, type and PII changes. SpecSmith versions the spec, raises change stories and re-plans only the affected tests. |
| **Reuse** | Column definitions approved for one feed pre-fill matching columns in the next. |
| **Sign-off** | Per-file review states, with the sign-off story moved forward automatically when every file is approved. |
| **Status everywhere** | A "SpecSmith status" Confluence macro and a Jira issue panel show version, sign-off, TBD %, PII, test coverage and drift. |
| **MCP tools and Concierge** | Read-only tools for external AI clients through Rovo MCP, a `skill/SKILL.md` for them, and a Concierge agent that answers "which feeds hold date of birth?". Nothing that writes is exposed. |

## How it stays safe

- **Facts, not files.** Agents receive extracted column facts only, never raw data or page content. This is the main defense against prompt injection.
- **Validated in code.** AI output is checked against schemas, fixed value lists, length limits and evidence requirements before it can even become a suggestion.
- **Precedence.** `user > config > reused > derived > ai > tbd`, enforced in one function. AI can never overwrite a value set by a person or derived by a rule.
- **One write path.** Every Confluence and Jira write goes through a single gatekeeper that does dry runs, per-row results (`created | updated | skipped | failed | dry-run`), retries, and **fails closed** on ambiguity such as duplicate titles, missing parents or version conflicts.
- **Runs as you.** API calls run as the signed-in user, so SpecSmith can never do more than the person clicking Approve.
- **Works with AI off.** Without Rovo, everything still works. Unfilled fields stay `tbd` and highlighted.

## Requirements

- An Atlassian Cloud site with **Confluence** and **Jira**.
- **Rovo** enabled on the site for the AI agents. This is optional, because the app works without it.
- A Jira project that has **Epic** and **Story** (or Task) issue types. A team-managed Scrum project works out of the box.

## Try it (judges)

1. Open the **[SpecSmith installation link](https://developer.atlassian.com/console/install/b52c7bfa-32ff-4522-9487-c57138769496?signature=AYABeCgXIPWDZQx2Ch2XpXXJTAwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB8M8EeHEtPmV54aTJ5e7HiAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDNFja6gCzyBWtNY5ygIBEIA7Kk9AF%2BpwFXLMqimfsvDBFJzYjsm2N27r%2F80ayoRoCJSz1BRLRwusVSbngUhqMEYDb8xXS1983jsDGiUAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGLi4QaRCC%2BKnNDJGUarjZOAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMptUhcP5DD3VD%2FYXvAgEQgDvd4kiZKCjKyvRHyMovjDQI2tpTiydGTHQdeVRrc4SG6RRMwyNWtRtiToYSjZI0xRPVC4m54yx5s8MtxAAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAfnjsn9EEnjA%2BEokngv1BXAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxXMpi3vDX0cAPhWS4CARCAOxFVpC59dRkL%2FKZdhyXmglUx966UgSvFFde2TksYRktx1Be5iTVoE2%2F17p6xtKJ82rO%2FNl%2F%2BwAwcHOAuAgAAAAAMAAAQAAAAAAAAAAAAAAAAANsCnQQNGGIrsmxGWBBTZCP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJAvGLjNE1qrtt%2FrPvlW4nVCuz%2FkD4Nj1mzYysMU187hF0ReBkI13Ijlr3GURASosm6wdLMVpysx%2FjalGdyb90g77U%3D&product=jira&product=confluence)** and install it on your site for **Confluence and Jira** (pick the same site for both).
2. Create a Confluence space and a team-managed Scrum project in Jira, or use existing ones.
3. Download the demo CSVs from [`demo-data/retail-accounts/`](demo-data/retail-accounts/) (`v1/` and `v2/`).

**A 5-minute walkthrough:**

1. **Confluence → Apps → SpecSmith.** Drop the four `v1` CSVs. The spec grid appears; yellow cells are TBD.
2. *(Rovo sites)* In **AI suggestions**, click **Ask the Describer**, let it finish in Rovo Chat, then **Check for new suggestions** and accept a few. Do the same with the **PII Classifier**.
3. Name the feed, then under **Publish** pick your space → **Preview (dry run)** → **Approve & publish**. Open the parent page link: spec pages, ER diagram, export pack and test plan.
4. Under **Plan the delivery in Jira**, pick your project → **Preview** → **Approve**. An Epic, stories and one test issue per table are created and linked to the spec.
5. In **Review and sign-off**, send each file for review, approve them all, then move the sign-off story to Done.
6. Drop the four **`v2`** CSVs onto the same feed. The **Schema drift** panel shows the rename, the new PII column, the dropped column and the widened type. Save and publish again to get a change page and change stories.
7. Start a new feed with any CSV that shares a column name: approved definitions are pre-filled as `reused`.
8. *(Rovo sites)* In Rovo Chat, ask the **SpecSmith Concierge** "Which feeds hold date of birth?".

Without Rovo, steps 2 and 8 are skipped and everything else works; unfilled fields stay TBD.

## Development setup

You need Node.js **24.22 or newer** (required by Forge CLI 15) and an Atlassian account.

```bash
npm install -g @forge/cli        # Forge CLI
forge login                      # use an API token with the Forge scope

git clone https://github.com/Ananthakrishnan-Jayadev/specsmith.git
cd specsmith
npm install
npm install --prefix static/app

forge register                   # registers your own copy of the app (new app id)
npm run deploy                   # checks + UI build + forge deploy (development)

# SpecSmith uses both products, so install into both:
forge install --site <your-site>.atlassian.net --product confluence --environment development
forge install --site <your-site>.atlassian.net --product jira --environment development
```

Open **Confluence → Apps → SpecSmith**.

If a deploy changes permission scopes, Forge treats it as a major version: run `forge deploy --approve MAJOR_VERSION_RULE`, then `forge install --upgrade` for each product.

### Live development

```bash
npm run dev:ui      # terminal 1: rebuild the UI on save
forge tunnel        # terminal 2: route calls to your machine, stream logs
```

Reload the page to see UI changes. Restart the tunnel after editing `manifest.yml`.

### Scripts

| Command | What it does |
|---|---|
| `npm run check` | Typecheck, lint and unit tests (backend and UI) |
| `npm test` | Unit tests (Vitest) |
| `npm run build:ui` | Build the Custom UI into `static/app/build` |
| `npm run deploy` | `check`, then `build:ui`, then `forge deploy` to development |

## Using SpecSmith

1. Open **Apps → SpecSmith** in Confluence.
2. Drop in the CSV extracts for a feed. They are profiled in your browser.
3. Review the spec. Yellow cells need a decision; hover a badge to see why a value was chosen; click a cell to edit it.
4. Pick a space and click **Preview (dry run)** to see exactly which pages would be created, updated or skipped, and why.
5. Click **Approve & publish**. Each page reports `created`, `updated`, `skipped` or `failed`, and every run is kept in **Run history**.
6. Under **Plan the delivery in Jira**, pick a project, preview, and approve. SpecSmith creates an Epic and seven stories from `config/story-templates.json`, with BDD acceptance criteria, story points, "Blocks" dependencies and links to the spec. The spec's parent page links back to the Epic.

Under **Review and sign-off**, each file gets a reviewer and moves through `draft → in review → changes requested → approved` (an approved file can be reopened). Requesting changes needs a note, and that note is shown in the panel and on the file's spec page. Each published file page shows its state as a Confluence status lozenge, with the reviewer and note. If the spec changes after approval, SpecSmith flags it and the file no longer counts as approved. When every file is approved, preview and approve moving the "Requirements sign-off" story to Done. SpecSmith refuses to guess if the workflow has no Done transition, or has more than one, and skips the story if it is already done.

SpecSmith also finds **relationships** between files. A column whose values (compared as hashes, in your browser) almost all appear in another file's primary key is proposed as a foreign key, with the evidence shown. You confirm or reject each one. Confirmed and proposed relationships appear in the ER diagram, as `FOREIGN KEY` constraints in the DDL, as dbt `relationships` tests and as foreign-key checks; rejected ones are left out.

Every publish also attaches an **export pack** to the spec's parent page. An attachment is only re-uploaded when its content changed.

| File | Contents |
|---|---|
| `erd.svg` | An entity relationship diagram, also shown on the spec's parent page |
| `ddl.sql` | ANSI SQL `CREATE` statements for the raw, curated and analytics zones. The analytics views leave out PII/PCI columns until a masking policy is approved. |
| `schema.yml` | dbt models with descriptions and `not_null`, `unique` and `accepted_values` tests |
| `data-contract.yaml` | A data contract in the Open Data Contract Standard (v3) layout, with classifications |
| `feed.schema.json` | A JSON Schema (draft 2020-12) for each file |
| `checks.sql` | One query per data check; an empty result means the check passed |

SpecSmith owns only the summary and description of the issues it creates. Status, assignee, estimates and comments can be changed freely in Jira. If someone edits a summary or description in Jira, SpecSmith reports that issue as `failed` and leaves it alone.

Publishing again with no changes skips every page. If someone edits a generated page directly in Confluence, SpecSmith refuses to overwrite it and tells you which page changed.

Calls to Confluence and Jira are retried automatically on rate limits (HTTP 429) and temporary server errors (5xx). Creates are never retried after a 5xx, so a retry can't make a duplicate page or issue. **Delete saved feed** removes SpecSmith's stored copy of a feed; it never deletes Confluence pages or Jira issues.

On the published pages, **yellow** means TBD, **grey** means derived by rules and not yet confirmed by a person, **purple** means an AI suggestion a reviewer accepted, and **no colour** means set by a person or by configuration.

### AI agents

SpecSmith ships seven narrow Rovo agents. Each one reads extracted facts through a Forge action (never raw rows or page content) and saves its output through another action, where code validates it. Saved output is **pending** until someone accepts it in the app. With Rovo off, the panels simply hide their "Ask" buttons.

| Agent | Drafts | Checked in code |
|---|---|---|
| Describer | Business descriptions for TBD columns | Length, no control characters or injection patterns, TBD fields only |
| PII Classifier | PII / PCI / none, with a masking category and cited evidence | Classification and category from fixed lists, evidence required |
| Test Designer | Plain-language wording for the checks the rules chose | Only existing check ids; it cannot add or remove checks |
| Change Analyst | An impact summary of a schema drift | Every sentence must cite a real drift item (`[D1]`) |
| Link Scout | Notes ranking the relationship candidates | Only relationships the rules found |
| Spec Critic | Soft findings (vague names, contradictions, missing context) | Real file and column; advisory only, never changes a value |
| Concierge | Answers about documented feeds, citing `feed · table.column` | Read-only tools only |

Open a feed, click **Ask the …** in a panel, let the agent work in Rovo Chat, then click **Check for new suggestions** (or notes / findings / wording) and accept or reject each one. Accepted AI values are shown purple, and they can never overwrite a value set by a person or a rule.

### Masking and test plan

Every PII or PCI classification carries a category (`email`, `card_number`, …). `config/masking-policy.json` maps each category to a treatment per zone (raw / curated / analytics: keep, hash, tokenize, redact, truncate or drop). The grid and the spec pages show the masking for each column, and a sensitive column without a policy is a blocking finding.

The **Test plan** panel lists every check the rules chose: type, length, nullability, keys, relationships and masking. Publishing adds a test plan page with a traceability matrix (column → checks → Jira test issue), and planning stories adds one test issue per table.

### Schema drift and versions

Open a saved feed and drop in the new extracts. SpecSmith compares them with the saved spec and lists every change: columns added, removed or renamed (matched by name and profile), type, length, nullability and PII changes, each rated breaking, review or info. Saving bumps the spec version, keeps every human decision (across renames too), and the next publish adds a change page. Planning stories adds one change story per affected table. The Change Analyst can draft an impact summary that cites the drift items.

### Reuse

When a feed is published with no failures, every column a person approved goes into the **spec library**. Uploading a new feed pre-fills columns with the same name and type family from the library (shown as `reused`, below user and config in precedence). The **Spec library** panel searches it.

### Status macro and Jira panel

In a SpecSmith page, type `/SpecSmith status` to insert a live card: version, sign-off, TBD %, PII and PCI counts, test coverage and drift. On a Jira issue SpecSmith created, the **SpecSmith** issue panel shows the same card. On anything SpecSmith did not create, both say so instead of guessing.

### MCP and the Concierge

The `specsmith-mcp` module exposes six read-only tools (`search-columns`, `get-feed-spec`, `list-feeds`, `get-feed-columns`, `get-test-checks`, `get-drift-report`) to Rovo agents and, once an admin enables it, to external MCP clients. Give such a client [`skill/SKILL.md`](skill/SKILL.md) to explain the tools. No tool can write.

## Demo data

`demo-data/retail-accounts/` holds a synthetic **Retail Accounts** feed: `customers`, `accounts`, `transactions` and `cards` (about 4,900 rows in total) in two versions. Everything is fake and deterministic, so you can regenerate it with `npm run demo-data`.

- **v1** includes the things SpecSmith should catch:
  - PII and PCI columns
  - leading-zero codes
  - `DD/MM/YYYY` dates
  - unclear columns (`col_17`, `FLAG_X`)
  - untrimmed values and `N/A` null tokens
  - one prompt-injection string in free text, used as a guardrail test fixture
- **v2** changes the schema, for the drift demo:
  - `customers.c_email` is renamed to `email_address`
  - `customers.alt_phone_no` is added (a new PII column)
  - `customers.FLAG_X` is dropped
  - `accounts.branch_no` is widened from 5 to 7 characters

## Rules configuration

All deterministic rules read their settings from `config/`:

| File | Controls |
|---|---|
| `types.json` | null and boolean tokens, the type-inference threshold, length headroom and standard sizes |
| `naming.json` | snake_case target names, abbreviation expansion, reserved words, "unclear name" patterns |
| `pii.json` | PII and PCI categories: name keywords plus content signals (email shape, Luhn-valid numbers, IPs, phone and postal shapes) |
| `lint.json` | the severity of each spec check, or `off` |
| `story-templates.json` | the Epic and story templates (placeholders like `{feedName}` and `{tbdCount}`), issue-type names, story-point field names, and dependencies |
| `masking-policy.json` | zones, treatments and the masking treatment per PII/PCI category |
| `test-plan.json` | test issue grouping and the maximum checks per issue |
| `guardrails.json` | per-agent limits: lengths, counts and forbidden patterns |

Every derived value records its **evidence**, for example *"rule card_number: name contains "card_no"; 100.0% of values match luhnCard pattern"*. Rules never mark a column as non-PII; that is left `tbd` for a human or the PII Classifier agent to decide.

## Architecture

```
Browser (Custom UI, React)                  Forge backend                       Atlassian
CSV → profiler (web worker) ──invoke──► resolvers → rules engine → spec store (KVS)
          raw data stays here                │
Review / approve ─────────────invoke──► gatekeeper ─────────► Confluence / Jira (asUser)
                                             └─► run log
Rovo agents ─► actions (facts only) ─► guardrails ─► pending suggestions ─► human review
External AI clients ─► Rovo MCP ─► read-only tools
```

```
manifest.yml        Forge modules, scopes, resources
src/
  shared/           API contract shared by UI and backend (compile-time checked)
  domain/           profile and spec types (every spec field carries its source)
  profile/          streaming column profiler (runs in the browser)
  rules/            pure rule functions (precedence, types, keys, naming, PII hints, masking, lint)
  guardrails/       validation of every agent output
  agents/           the facts agents may see
  testplan/         test wording and test stories
  drift/            schema diff, rename matching, change stories
  memory/           the spec library (reuse)
  signoff/          review state machine
  status/           status card for the macro and issue panel
  storage/          Forge KVS repositories
  stories/          Jira story planning
  exporters/        DDL, dbt, data contract, JSON Schema, SQL checks
  spec/             build a spec from profiles; merge without overriding human edits
  gatekeeper/       write planning: create / update / skip / fail closed
  render/           Confluence storage format and Jira ADF builders
  platform/         product API wrapper (asUser), multipart builder
  resolvers/        Custom UI backend
  actions/          Rovo action handlers (facts out, validated drafts in)
skill/              SKILL.md for MCP clients
static/app/         React Custom UI (Vite)
config/             rule settings (JSON)
demo-data/          synthetic demo feed generator and CSVs
prompts/            system prompts for the Rovo agents
tests/              Vitest unit tests
```

### Permissions

Each scope is the one Atlassian's OpenAPI spec lists for an endpoint SpecSmith calls:

| Scope | Used for |
|---|---|
| `read:space:confluence` | Find the target space |
| `read:page:confluence` | Duplicate-title checks, page properties |
| `write:page:confluence` | Create and update spec pages and page properties |
| `write:confluence-file` | Attach the ER diagram and export files |
| `read:jira-work` | Projects, issue types, link types, transitions |
| `write:jira-work` | Create issues, links, remote links; transition issues |
| `storage:app` | App storage (specs, run history) |

## Roadmap

- [x] Platform foundations: Custom UI with a typed backend, Rovo agents and actions, MCP tools, Confluence and Jira writes, storage
- [x] Rules engine and column profiler (config-driven, tested on the demo feed)
- [x] Intake UI: upload, profiling in a web worker, spec grid with source badges and inline editing
- [x] Spec editor and Confluence publishing with dry run (idempotent, fails closed on outside edits, run history)
- [x] Gatekeeper, Jira story planner and run history
- [x] Export pack: DDL, dbt `schema.yml`, data contract, JSON Schema, SQL checks (attached to the spec, golden-file tested)
- [x] Relationship detection and ER diagram
- [x] Rovo agent crew, guardrails and the suggestion review panel
- [x] Test design and traceability
- [x] Review and sign-off workflow
- [x] Schema drift detection and spec versioning
- [x] Cross-feed reuse, status macro, Jira issue panel and MCP tools

## License

[Apache-2.0](LICENSE)

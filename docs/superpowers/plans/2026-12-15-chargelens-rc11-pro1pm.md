# ChargeLens rc.11: Shelly Pro 1PM Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a third build `pro1pm` so the installer accepts the Shelly Pro 1PM (`SPSW-201PE15UL`) and ChargeLens runs on it as on the Plus Plug S, without LED code and with the Pro's five input modes.

**Architecture:** three new build feature flags (`led`, `btnui`, `btnsw`) in the existing `//@if` marker system resolved by `tools/shelly.py apply_features`; `tools/builds.json` gets the `pro1pm` build; the model-agnostic installer page branches at runtime on a new `MODELS` field `btn`.

**Tech Stack:** Shelly mJS scripts, plain HTML/JS pages, Python 3 stdlib build tools, Node pure-test runner (`tools/puretest.js`), headless Edge page tests.

**Spec:** `docs/superpowers/specs/2026-12-15-rc11-pro1pm-design.md` (read it first).

## Global Constraints

- Work on branch **`pro1pm`** created from `dev` (`git switch -c pro1pm dev` in `public/`); push it; **never push to `dev` or `main`** (rc.10 is published from `dev` first). All commands run inside `public/`.
- `plugs` and `plugpmg3` builds: byte-identical to rc.10 except the `MODELS` table line (it gains the Pro entry and the `btn` field) and nothing else; check with `git diff --stat dist/` after `python tools/build.py`.
- New model entry, identical in `src/setup.html` and `src/install.html`: `"SPSW-201PE15UL":{gen:2,maxA:15,maxW:3450,build:"pro1pm",relay:1,btn:"sw"}`; existing entries get `btn:"ui"` (Plus Plug S Gen2/Gen3) and `btn:0` (Plug PM Gen3).
- Builds: `plugs` = `["relay","led","btnui"]`; `plugpmg3` = `["led"]`; `pro1pm` = dir `dist/pro1pm`, `["relay","btnsw"]`, models `["SPSW-201PE15UL"]`.
- Pro button labels (en-US, exact): `detached` "does nothing", `follow` "relay follows the switch", `flip` "each switch change toggles the relay", `momentary` "each press toggles the relay (push button)", `activate` "only turns the relay on".
- ChargeLens never calls `PLUGS_UI.*` or `plugpm_ui.*` on the Pro and never writes `reverse`, input config, Wi-Fi or protection limits there.
- Project rules (`CLAUDE.md`): ASCII-only script code, never type `\uXXXX` escapes, TDD on the PURE/LIB blocks, `python tools/check_private.py` runs in the pre-commit hook (never `--no-verify`), commits as `pjrml`, messages in en-US ending with the Co-Authored-By trailer the controller gives.
- After each task: `python tools/build.py` (rebuild `dist/`, committed) and `python tools/build.py --check` exit 0.

## Review Focus

1. Import of an export from another model (Pro `follow` into a Plus Plug S, a plug's `momentary` into a Pro): the import must not write an `in_mode` the target build does not offer, and must say so -> Task 3 test `import_inmode_other_model`.
2. Setup Save with no change on the Pro: no RPC at all (in particular no `Switch.SetConfig`) -> Task 3 test `pro_save_nochange`.
3. Pro device whose current `in_mode` is one the plugs do not know (`follow`, `flip`, `activate`): setup opens with it selected, no "Pick one" error -> Task 3 test `pro_inmode_read`.
4. Installer on a Pro: no `PLUGS_UI.GetConfig` request and no "button does nothing" item, even when `in_mode` is not `detached` -> Task 4 test `pro_no_button_hardening`.
5. Led on the Pro still emits `cc_band` on band changes (sessions depend on it) while writing nothing -> Task 2 build test on `dist/pro1pm/Led.js`.

---

### Task 1: Flags, builds and the model table

**Files:**
- Modify: `tools/shelly.py` (`FEATURES_KNOWN`, line ~398), `tools/builds.json`, `tools/build.py` (`check_models`), `src/setup.html` + `src/install.html` (`MODELS` line), `.github/workflows/ci.yml` (build loop `for b in plugs plugpmg3`), `docs/superpowers/specs/2026-12-15-rc11-pro1pm-design.md` (anti-goal: "grows beyond the `MODELS` line")
- Test: `tools/test_build.py`, `tools/test_features.py`, `tests/setup_test.js` (`models_literal`)

**Interfaces:**
- Produces: flags `led`, `btnui`, `btnsw` accepted by `apply_features`; build `pro1pm` with output in `dist/pro1pm/`; `MODELS[model].btn` in both pages.

- [ ] **Step 1: Failing tests.** In `tools/test_build.py`: `sorted(b) == ["plugpmg3", "plugs", "pro1pm"]`; `b["pro1pm"]["models"] == ["SPSW-201PE15UL"]`; every non-shared `pro1pm` file path starts with `dist/pro1pm/`; the `plugs` path check also excludes `dist/pro1pm/`; `check_models` raises `AssertionError` when a model's `btn` is `"sw"` but its build lacks `btnsw` (call it on a patched copy of the builds dict). In `tools/test_features.py`: `apply_features("//@if led\nA\n//@end\n", ["led"])` keeps `A`, same for `btnui` / `btnsw`; an unknown flag still raises. In `tests/setup_test.js` `models_literal`: Gen2/Gen3 entries gain `btn: "ui"`, PM `btn: 0`, and `MODELS["SPSW-201PE15UL"]` equals `{gen: 2, maxA: 15, maxW: 3450, build: "pro1pm", relay: 1, btn: "sw"}`.
- [ ] **Step 2:** `python tools/test_build.py`, `python tools/test_features.py` -> FAIL (no `pro1pm`, unknown flag).
- [ ] **Step 3: Implement** the constants above; `check_models` asserts `btn == "ui"` iff `"btnui"` in features, `"sw"` iff `"btnsw"`, `0` iff neither. Existing `//@if relay` blocks are not touched in this task, so `pro1pm` resolves them as `plugs` does (Tasks 2-3 fix the LED/button ones). Add `pro1pm` to the CI loop.
- [ ] **Step 4:** `python tools/build.py`; `python tools/test_build.py`; `python tools/test_features.py`; `node tools/puretest.js --build pro1pm src/setup.html tests/setup_test.js` and the same for `plugs` -> PASS. `git diff --stat dist/` shows only `dist/pro1pm/*` new, `dist/release.json`, the `MODELS`-driven `SetupHtml.html` / `install.html` / `library/` changes.
- [ ] **Step 5: Commit** "Build: pro1pm build, led/btnui/btnsw flags, Pro 1PM in MODELS".

### Task 2: Led without the ring (`led` flag)

**Files:**
- Modify: `src/led.js` (blocks at lines ~55-90 `ledOff`/colours/`MC`/`UI_SET`, `apply()` and its `UI_SET` call with the failure/retry path, `ledWrite`/`wrote`)
- Test: `tests/led_test.js` (marker-guarded cases), `tools/test_build.py`

**Interfaces:**
- Consumes: `led` flag (Task 1).
- Produces: `dist/pro1pm/Led.js` that reads `switch:0`, computes the band with the relay branch `band(sw.current || 0, sw.output === true, cur, c)`, emits `cc_band` on each band change and on `cc_ask`, and contains no `UI.SetConfig` / `plugpm_ui` / `PLUGS_UI`.

- [ ] **Step 1: Failing test** in `tools/test_build.py`: read `dist/pro1pm/Led.js` from the temp build: `"cc_band" in code`, `"cc_ask" in code`, `"SetConfig" not in code`, `"PLUGS_UI" not in code`, `"plugpm_ui" not in code`; and `dist/Led.js` (plugs) still contains `"PLUGS_UI.SetConfig"`.
- [ ] **Step 2:** `python tools/test_build.py` -> FAIL (`SetConfig` present).
- [ ] **Step 3: Implement.** Relabel: ring colour code, `ledOff`, `UI_SET`, the `Shelly.call(UI_SET, ...)` with its callback and the write bookkeeping -> `//@if led`; the metering component and the relay-aware band stay `//@if relay`. No nesting is allowed: where `relay` and `led` both matter (`MC` + `UI_SET` today in one block), split into consecutive blocks. In `apply()` the non-`led` path sets `cur` and emits `cc_band` when the band changed (same condition as after a successful write on the plugs). Mark LIB-only helpers used solely by the ring with `led` so the Pro build carries no dead code. `led_test.js` cases about colours/brightness/`ledOff` go inside `//@if led`; `bands`, `hysteresis`, `bandEvent`, `bands_custom`, `hyst_custom` run on every build.
- [ ] **Step 4:** `python tools/build.py`; `python tools/test_build.py`; `node tools/puretest.js --build B src/led.js tests/led_test.js` for `plugs`, `plugpmg3`, `pro1pm` -> PASS; `git diff --stat dist/Led.js dist/plugpmg3/Led.js` empty.
- [ ] **Step 5: Commit** "Led: ring code behind the led flag; Pro build keeps only the band events".

### Task 3: Setup page (LED card, button modes, hardening, import)

**Files:**
- Modify: `src/setup.html` (validation ~line 66-67, plan ~85, hardening plan ~152 and card ~256, button card ~190, LED ring card ~194, load ~220/232, installer text ~261, import of `native.in_mode`)
- Test: `tests/setup_test.js` (cases inside `//@if btnsw` / `//@if btnui` / `//@if led`)

**Interfaces:**
- Consumes: `MODELS[...].btn`, flags (Task 1).
- Produces: under `btnsw` a constant `INMODES=[['detached','does nothing'],['follow','relay follows the switch'],['flip','each switch change toggles the relay'],['momentary','each press toggles the relay (push button)'],['activate','only turns the relay on']]` used by the card and the validation; the native plan step `{rpc:'Switch.SetConfig',params:{id:0,config:{in_mode:<v>}},label:'Button'}`.

- [ ] **Step 1: Failing tests** (`setup_test.js`, run with `--build pro1pm`; use `MODELS["SPSW-201PE15UL"]` as the model): `pro_inmode_read` — each of the five values passes `validateForm` with no `in_mode` error, `"x"` gives `in_mode: "Pick one"`; `pro_plan_inmode` — native diff `follow` -> `flip` yields exactly one step equal to `{rpc: "Switch.SetConfig", params: {id: 0, config: {in_mode: "flip"}}, label: "Button"}`; `pro_save_nochange` — identical old/new gives no steps; `pro_no_hardening` — `hardenPlan({cloud:true,ble:"on",mqtt:true,in_mode:"follow",dbg:false},{cloud:true,ble:true,mqtt:true,button:true,dbg:false})` contains no step whose label is "Button does nothing" and no `PLUGS_UI` rpc; `import_inmode_other_model` — importing a doc with `native.in_mode` not in the build's choices (Pro build: `"x"`; plugs build: `"follow"`) produces no `in_mode` change and a skip/notice entry, following the existing import result shape for invalid native values. Existing `btnui` tests stay as they are inside `//@if btnui`.
- [ ] **Step 2:** `node tools/puretest.js --build pro1pm src/setup.html tests/setup_test.js` -> FAIL.
- [ ] **Step 3: Implement.** `led`: LED ring card and its fields/validation (`lo`, `lb`, night mode); the "Pauses this page and the LED" sentence via `led` / `@else` (Pro: "Pauses this page while the installer runs"). `btnui`: today's two-choice card, `PLUGS_UI.SetConfig` step, hardening button item. `btnsw`: five-choice card from `INMODES`, value read from the already fetched `Switch.GetConfig` (`sw.in_mode`), `Switch.SetConfig` step. Load: `PLUGS_UI.GetConfig` only under `led` or `btnui` (two consecutive blocks if needed; the Pro build must not contain the string `PLUGS_UI`). Import: validate `native.in_mode` against the build's choices.
- [ ] **Step 4:** `python tools/build.py`; setup tests on all three builds PASS; `python tools/shelly.py testpage src/setup.html tests/setup_test.js` (headless Edge, default build) PASS; `"PLUGS_UI" not in dist/pro1pm/SetupHtml.html` (add the assert to `tools/test_build.py`); `git diff --stat dist/` shows no change for `plugs`/`plugpmg3` setup beyond Task 1.
- [ ] **Step 5: Commit** "Setup: Pro 1PM button modes via Switch.SetConfig, LED card behind led".

### Task 4: Installer page

**Files:**
- Modify: `src/install.html` (`curState` ~135, hardening item ~182 and plan ~89, tested-model text ~143)
- Test: `tests/install_test.js`

**Interfaces:**
- Consumes: `MODELS[...].btn` (Task 1).
- Produces: pure helper `wantsUi(model)` = `!!model&&model.btn==='ui'` used by `curState` (read `PLUGS_UI.GetConfig` only then) and by the hardening checklist.

- [ ] **Step 1: Failing tests:** `wants_ui` — true for `SNPL-00112EU`, `EF3PL-00112EU`; false for `S3PL-30116EU`, `SPSW-201PE15UL`, `null`; `pro_no_button_hardening` — the hardening plan built from `cur={...,in_mode:"follow"}` with `button:true` for the Pro model has no "Button does nothing" step (pass the model to the plan builder; signature change is the builder's call, keep existing callers); `pro_model_accepted` — `modelOf({model:"SPSW-201PE15UL"}).build === "pro1pm"`.
- [ ] **Step 2:** `node tools/puretest.js --build plugs src/install.html tests/install_test.js` -> FAIL.
- [ ] **Step 3: Implement**; the "not one of the models" text lists "Shelly Plus Plug S, Plug S Gen3, Plug PM Gen3 and Pro 1PM".
- [ ] **Step 4:** install tests PASS on all three builds; `python tools/shelly.py testpage src/install.html tests/install_test.js` PASS; `python tools/build.py --check` exit 0.
- [ ] **Step 5: Commit** "Installer: Pro 1PM accepted; button hardening and PLUGS_UI read only for btn ui".

### Task 5: Page audit and docs

**Files:**
- Modify (only if the audit finds LED-only assumptions): `src/page.html`, `src/page.js`
- Modify: `README.md` (supported table row: `Pro 1PM (SPSW-201PE15UL)` | 15 A | yes | no LED ring | DIN rail, installed by an electrician; button modes on the setup page), `docs/shelly-setup.md` (short Pro section, wiring out of scope), `docs/install.md` (tested models; no button item on the Pro), `docs/install-manual.md` (`dist/pro1pm/`), `docs/configuration.md` (Pro button modes with the five labels; no LED ring card), `docs/usage.md` (Pro: no ring, colours only on the page), `docs/troubleshooting.md` (models list), `CHANGELOG.md` (rc.11 entry: Pro 1PM support)

- [ ] **Step 1:** grep `src/page.html` / `src/page.js` for LED-only wording or logic; "clock unknown" and *Set the clock from this phone* already exist on the page (no change expected). Record the result in the commit message.
- [ ] **Step 2:** docs edits as listed; every user action is its own numbered step (docs rule); no screenshots; say the Pro was tested on Wi-Fi.
- [ ] **Step 3:** `python tools/check_private.py` -> no hits; `python tools/build.py --check` exit 0.
- [ ] **Step 4: Commit** "Docs: Shelly Pro 1PM (rc.11)".

### Task 6: Device tests on the owner's Pro 1PM (controller runs this, not a subagent)

Device: the Pro 1PM whose IP is in Claude's memory; check `Shelly.GetDeviceInfo.id == shellypro1pm-f8b3b7f92f9c` first. Free to use; keep its `reverse`, input mode (`follow`), input config, Wi-Fi, range extender, protection limits.

- [ ] **Step 1:** Backup outside the repo: `Shelly.GetConfig`, `Switch.GetConfig`, `Input.GetConfig` id 0/1, `Wifi.GetConfig` -> `~/.config/chargelens/backups/pro1pm-<date>.json`.
- [ ] **Step 2:** `python tools/shelly.py --ip <ip> install` (picks `pro1pm` by model). `Script.List`: Meter, Led, Page running; `Script.GetStatus` heap per script; free script heap >= 10.7 KB; `Sys.GetStatus.fs_free` recorded.
- [ ] **Step 3:** compare the four configs with the backup: identical (`cfg_rev` may differ only by the script writes).
- [ ] **Step 4:** setup page in headless Edge (`tools/shelly.py testpage` or a drive script): opens with "relay follows the switch"; Save with no change -> `Switch.GetConfig` unchanged; set `flip` -> `in_mode` `flip`; set `follow` back -> `follow`.
- [ ] **Step 5:** daily page `data`: `on`, `w`, `er` sane with the charger's no-load ~2 W baseline; relay toggle from the page off/on works (owner allowed); Led emits `cc_band` (no session expected below the residual threshold).
- [ ] **Step 6:** record results (heap, fs, behaviour) in `docs/how-it-works.md` and the private `TODO.md`; commit and push the branch.

### Task 7 (owner-gated, not run now): release rc.11

After rc.10 is published from `637a711`: merge `pro1pm` into `dev`, bump `src/version.txt` to `1.0.0-rc.11`, build, CI green, update test on a dev plug and the Pro, owner power-cut test (breaker off ~1 min: clock, page, totals), then the publishing checklist in `docs/development.md`.

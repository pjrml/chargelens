# ChargeLens rc.11: Shelly Pro 1PM support (design)

Date: 2026-12-15. Status: draft, waiting for the owner's approval. Release: `1.0.0-rc.11`, after `rc.10` ships
unchanged; `v1.0.0` follows.

## Intent

Add the Shelly **Pro 1PM** (DIN rail switch with metering) as a fourth supported model in v1.0 (it was planned
for v1.1). It logs a car charger like the plugs do. Owners of a Pro usually have it in a distribution board with
a wall switch wired to its input and a configuration they made by hand; ChargeLens must fit into that
configuration, not replace it.

## Goals

- The installer accepts the Pro 1PM, installs a `pro1pm` build and everything works as on the Plus Plug S:
  logging, sessions, daily page, mail/CSV report, export/import, relay toggle, relay protection shown read-only,
  updates.
- The setup page controls the Pro's input mode with all five firmware modes, so the owner can keep (or restore)
  the wall-switch behaviour configured by hand.
- The Plus Plug S (`plugs`) and Plug PM Gen3 (`plugpmg3`) builds stay **byte-identical** to rc.10 apart from the
  version strings.

## Non-goals

- No LED support on the Pro (it has none).
- No change to the metering direction (`switch:0.reverse`), the input type, input 2, Wi-Fi, the range extender,
  the access point or the relay protection values: ChargeLens never writes them on the Pro (relay protection is
  read-only since rc.8 on every model).
- No other Pro 1PM model codes (EU `SPSW-201PE16EU`, older `SPSW-001PE16EU`) until one is tested (same rule as the
  tested-models allow-list).
- No move of the band computation from Led into Meter (it would save a script slot on the Pro but changes the
  tested core before v1.0; parked for after v1.0).
- No screenshots in rc.11.

## Anti-goals (a failure even if it works)

- Any ChargeLens action (install, setup Save with no change, update, hardening) changes the Pro's input mode,
  input type, `reverse`, Wi-Fi or protection values without the owner choosing it on the setup page.
- The Plus Plug S Gen2 build grows beyond the `MODELS` line (its flash has ~4 KB free).

## Device facts (owner's unit, firmware 2.2.0, read 2026-12-15)

- `Shelly.GetDeviceInfo`: model `SPSW-201PE15UL`, app `Pro1PM`, `gen` 2, id prefix `shellypro1pm-`.
- Metering on `switch:0`, **same shape as the Plus Plug S** (`output`, `apower`, `voltage`, `current`, `pf`,
  `freq`, `aenergy.total` / `by_minute`, `ret_aenergy`, `temperature`, `errors`, `counts`). `Switch.*` methods
  as on the plugs.
- Firmware ranges (`Switch.SetConfig` rejects above, -103): `current_limit` 0..16 A, `power_limit` 0..4480 W,
  `voltage_limit` >0..280 V; extra fields `undervoltage_limit`, `autorecover_voltage_errors`.
- **No LED ring and no `PLUGS_UI`** (`Shelly.ListMethods`).
- Input mode: `switch:0.in_mode` in `Switch.GetConfig` / `Switch.SetConfig`, values `momentary`, `follow`,
  `flip`, `detached`, `activate`. Two wired inputs `input:0`, `input:1` (type `switch` on this unit);
  `switch:0.input_id` 0; `initial_state` `match_input`.
- Script heap 25130 B free with one tiny script: the same pool as the plugs, so the Gen2 script limits still bind.
  System RAM ~128 KB free, fs 896 KB (~384 KB free).
- No RTC field over RPC: whether the clock survives a power cut is unknown (test below).

## Constraints

- Device limits and the ASCII/TDD rules of `CLAUDE.md` and design section 3 apply unchanged.
- **Rating: maxA 15, maxW 3450** (15 A x 230 V) for `SPSW-201PE15UL` (owner, 2026-12-15: assume the UL code's
  15 A for now, it is the more universal value; the owner will read the unit's label, which they believe says
  16 A; if it does, the table entry becomes 16 A / 3680 W in a later change).
- Work goes to the public `dev` branch after `637a711` (rc.10). `rc.10` is published from `637a711`, so rc.11
  commits on `dev` do not change rc.10.

## Approaches (owner picked A)

- **A. Two new feature groups in the existing build markers (picked).** New flags `led`, `btnui`, `btnsw`;
  builds: `plugs` = `relay, led, btnui`; `plugpmg3` = `led`; `pro1pm` = `relay, btnsw`. Each device gets only its
  code; Gen2 output unchanged. Cost: one more build in the CI matrix.
- B. Runtime branches on new `MODELS` fields. Rejected: the Pro code would ship to the Gen2 (setup page 34 KB,
  ~4 KB flash free) and it goes against the per-model build decision of rc.9.
- C. A separate setup page for the Pro. Rejected: ~34 KB of duplicated code to keep in step.

## Design

### Builds and flags

- `tools/shelly.py`: `FEATURES_KNOWN = ("relay", "led", "btnui", "btnsw")`.
- `tools/builds.json`:
  - `plugs`: features `relay, led, btnui`, models unchanged.
  - `plugpmg3`: features `led`, unchanged models.
  - `pro1pm`: dir `dist/pro1pm`, features `relay, btnsw`, models `SPSW-201PE15UL`.
- Every build still gets all `FILES` (Meter, Led, Page, PageHtml, SetupHtml, MailTpl): **Led stays on the Pro**
  because it computes the band (`cc_band`) that Meter's sessions use (`src/meter.js` `onBand`). On the Pro it only
  computes and emits the band; it writes nothing to the device.
- The installer files (`installer.js`, `install.html`) stay model-agnostic, built once; the installer picks the
  build by model as today (`release.json` `builds`).

### Marker changes (existing `//@if relay` blocks re-labelled where they mean "LED" or "button")

Rule: a block about the relay stays `relay`; a block about the LED ring becomes `led`; a block about the plug
button via `PLUGS_UI` becomes `btnui`. With the build features above, `plugs` and `plugpmg3` resolve exactly as
before (that is what keeps them byte-identical). The builder audits every existing `@if relay` block and assigns
it.

- `src/led.js`:
  - the colour/`ledOff` code and the `UI_SET` call are `led`; on the Pro the script keeps the band computation,
    the `cc_band` / `cc_ask` / `cc_cfg` event handling and reads `switch:0` (relay-aware band, as on the plugs:
    the `relay` branch of `band(...)`).
  - `MC` stays a `relay` choice (`switch:0` vs `pm1:0`); `UI_SET` (`PLUGS_UI` vs `plugpm_ui`) is only needed
    with `led`. Since no flag combination with `led` and without `relay` other than `plugpmg3` exists, the
    builder may express this with a `relay`/`led` pair of blocks (no nesting is allowed).
- Led on the Pro (Claude's call after the builder check): `apply()` keeps the band state (`cur`, the candidate band,
  the emit decision) and **emits `cc_band` on every band change and on `cc_ask`, exactly as on the plugs**; the
  `UI_SET` call, its failure/retry path and `ledWrite`/`wrote` are `led`-only and absent on the Pro. `led_test`
  asserts: no `Shelly.call` to any UI method without `led`, `cc_band` still emitted on each change.
- `src/setup.html`:
  - "LED ring" card (use the ring, brightness, night mode) and its validation: `led`.
  - `PLUGS_UI.GetConfig` read at load: only with `led` or `btnui` (the Pro must not call it; it does not exist).
  - Button card: `btnui` keeps today's two choices (`detached` "does nothing", `momentary` "toggles the relay")
    written with `PLUGS_UI.SetConfig controls.switch:0.in_mode`. `btnsw` shows the five Pro modes, read from the
    `Switch.GetConfig` already fetched (`in_mode`), written with
    `Switch.SetConfig {id:0, config:{in_mode}}`. Labels (en-US):
    - `detached`: "does nothing"
    - `follow`: "relay follows the switch"
    - `flip`: "each switch change toggles the relay"
    - `momentary`: "each press toggles the relay (push button)"
    - `activate`: "only turns the relay on"
    Validation under `btnsw` accepts exactly these five. A Save with no change writes nothing (existing diff logic).
  - Hardening card "The button does nothing": `btnui` only. Not shown on the Pro (owner, 2026-12-15: the input is a
    wired switch in a board).
  - Text that names the LED (e.g. "Pauses this page and the LED while the installer runs"): plain wording that
    holds without an LED, or a `led` block; builder's call, as long as `plugs`/`plugpmg3` stay byte-identical
    (so a `led` block with an `@else` text for the Pro).
- `src/install.html` (model-agnostic, runtime branch on `MODELS`):
  - New `MODELS` field `btn`: `"ui"` (plugs), `0` (Plug PM Gen3), `"sw"` (Pro). `curState` reads
    `PLUGS_UI.GetConfig` only when `btn==="ui"` (today: when `relay`); the "Make the button do nothing" item
    appears only then. The installer never writes `in_mode` on the Pro.
  - New `MODELS` entry: `"SPSW-201PE15UL":{gen:2,maxA:15,maxW:3450,build:"pro1pm",relay:1,btn:"sw"}`, identical in
    `setup.html` and `install.html` (the existing `check_models` already compares the two copies).
  - Text listing the tested models gets "Pro 1PM".
  - The 10 A charger confirmation, the relay idle check and `cutText` work unchanged (same `Switch.*`).
- `tools/build.py` `check_models`: also assert `btn` matches the build features (`"ui"` iff `btnui`, `"sw"` iff
  `btnsw`, `0` iff neither).
- `src/page.html` / `src/page.js`: no planned change (relay toggle and "Cut by protection" already under `relay`).
  The builder checks that nothing on the page relies on the LED (e.g. "clock unknown" must be visible on the page
  itself, since the Pro has no purple ring).
- `src/meter.js`: no change (it launches Led and Page by name; Led exists on the Pro).

### Export / import across models

`native.in_mode` is in the export. Import into a build whose button choices do not include the value (e.g. a Pro
`follow` into a plug, or a plug value into a Plug PM Gen3) must not write it: the existing import diff skips or
flags it (builder: follow how `import` already treats unknown or invalid native values, and add a test).

### Docs (en-US, public; no screenshots in rc.11)

- README supported-hardware table: Pro 1PM (`SPSW-201PE15UL`), 15 A, relay yes, LED no, notes "DIN rail; install by
  an electrician; button modes on the setup page".
- `docs/shelly-setup.md`: short Pro section (connected and on Wi-Fi via the Shelly app or its web UI; the wiring is
  out of scope).
- `docs/install.md`, `docs/install-manual.md` (`dist/pro1pm/`), `docs/configuration.md` (button modes; no LED ring
  card), `docs/usage.md` (no ring: colours only on the page), `docs/troubleshooting.md` (models list),
  `docs/how-it-works.md` (heap figures on the Pro), `CHANGELOG.md`.
- Wording: the docs and the pages say "plug" in many places; where a sentence is wrong for a DIN-rail device, use
  "device" (builder's call, without changing the `plugs` build bytes; page text inside shared code can stay).

### Tests

- Pure tests (Node, CI): add `pro1pm` to every build loop of `.github/workflows/ci.yml`; new cases in
  `setup_test` (five modes, `Switch.SetConfig` payload, no `PLUGS_UI` call on `btnsw`, no hardening item),
  `install_test` (`btn` field drives the hardening item and the `PLUGS_UI` read), `features_test` (new flags),
  `led_test` (Led without `led` writes nothing, still emits `cc_band`), `tools/test_build.py` (three builds,
  `check_models` with `btn`).
- Byte-identical check: build rc.11 with the version string of rc.10 and compare `dist/` and `dist/plugpmg3/`
  with the rc.10 output (only `dist/pro1pm/` and the shared manifests/installer may differ).
- Device tests on the owner's Pro (free to use; the owner is on site): install through the real installer from
  the `dev` tag/branch; after install check `Switch.GetConfig` (`in_mode`, `reverse`, limits), `Wifi.GetConfig`
  and `Input.GetConfig` are unchanged; setup Save with no change leaves `cfg_rev` unchanged; set `flip`, check,
  set `follow` back; relay toggle from the page; heap and fs figures per script; `Script.List` shows Meter, Led,
  Page running. Baseline: the charger draws ~2 W with the relay on and no car (below the residual threshold, so no
  session; sessions are the same code as on the plugs).
- Heap acceptance on the Pro (Claude's call): Meter, Led and Page running, free script heap at least the v1
  acceptance target (10.7 KB, met by rc.5 on the Gen2 with ~14.5 KB); the Pro build has less code than `plugs`, so
  it should be higher. Record the figures in `docs/how-it-works.md`.
- Network (Claude's call): the Pro is tested on Wi-Fi only. ChargeLens talks to the device over HTTP on whatever
  interface it uses and does not read `Wifi.GetStatus` in the installer, so Ethernet should work; the docs say
  "tested on Wi-Fi" and nothing is blocked for Ethernet.
- Owner test on site: **power cut** (breaker off ~1 min, on): does the clock survive (RTC)? What do the page and
  the next day/month totals show? Result goes into the docs. **Docs only, not a release gate** (Claude's call): the
  Plus Plug S has no RTC either, and the daily page already shows "clock unknown" with *Set the clock from this
  phone* (`src/page.html`), so without the purple ring nothing is lost; ChargeLens already keeps undated energy
  and assigns it when the clock is set.
- Update test: `rc.11` dev install, then an update to a later dev build through *Check for updates*.

## Left to the builder

- Exact assignment of each existing `@if relay` block to `relay` / `led` / `btnui`, within the byte-identical
  rule.
- Wording of LED-free texts and docs.
- How the import skips an `in_mode` not valid for the build (following the existing import rules).

## Owner decisions (2026-12-15)

Pro 1PM in v1.0 as rc.11 after rc.10 unchanged; 3680 W asked first, then 15 A / 3450 W assumed until the label is
read; keep the unit's manual configuration; button control on the setup page with the five modes, no "button does
nothing" hardening item on the Pro; approach A (feature flags); Led kept on the Pro without LED writes.

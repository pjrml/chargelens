// ChargeLens "Led" - status colour of the plug's RGB ring from the charging current.
// Design: docs/superpowers/specs/2026-11-19-chargelens-design.md.
//   dark   : relay off (Plug PM Gen3 build: no relay and no dark/off colour, the ring always shows a band colour)
//   blue   : relay on, I <= 0.1 A (idle / residual)
//   green  : 5 A <= I <= 11 A (charging; charger minimum 6 A, cap 10 A)
//   yellow : I > 11 A (above the cap; the plug itself cuts at 12 A = switch current_limit)
//   red    : anything else (residual < I < 5 A, typically a charging error)
//   v2.2: clock unknown -> blue/green/off purple, red/yellow orange (time needs attention)
// PLUGS_UI.SetConfig (Plug PM Gen3: plugpm_ui.SetConfig) writes flash: it is called only when the state changes
// (after a 10 s hold).

// ==== LIB ====
// c = the cc_cfg object from Meter {r,g,y,h,hr,hs,lo,lb}; LED_DEF = defaults (until the first cc_cfg arrives)
let LED_DEF = {r: 0.1, g: 5, y: 11, h: 0.3, hr: 0.05, hs: 10, lo: 1, lb: 50};

function rawBand(a, on, c) {
  if (!on || a <= c.r) return 0;
  if (a > c.y) return 3;
  if (a >= c.g) return 2;
  return 1;
}

// band with hysteresis: between adjacent bands, keep prev while I is within the margin of their boundary
function band(a, on, prev, c) {
  let raw = rawBand(a, on, c);
  if (!on || prev < 0 || raw === prev) return raw;
  let lo = raw < prev ? raw : prev;
  if ((raw - prev === 1) || (prev - raw === 1)) {
    let edge = lo === 0 ? c.r : (lo === 1 ? c.g : c.y);
    if (Math.abs(a - edge) < (lo === 0 ? c.hr : c.h)) return prev;
  }
  return raw;
}

//@if led
// what Led writes after a band change or a real config change: "off" (lo 0, once), "none", or "band"
function ledWrite(prev, lo) {
  if (lo === 0) return prev === "off" ? "none" : "off";
  return "band";
}

// v2.2: while the clock is unknown, blue/green/off show purple [60, 0, 100] and red/yellow orange [100, 30, 0].
// Colours are literals inside the functions: global arrays would cost script heap all the time.
let CLOCK_MIN = 1700000000;  // unixtime above this = clock set (same rule as Meter)

function clockOk(sys) { return typeof sys.unixtime === "number" && sys.unixtime > CLOCK_MIN; }

function ledColour(b, noClock, c) {
  if (noClock) return {rgb: (b === 1 || b === 3) ? [100, 30, 0] : [60, 0, 100], brightness: c.lb};
  if (b === 1) return {rgb: [100, 0, 0], brightness: c.lb};
  if (b === 2) return {rgb: [0, 100, 0], brightness: c.lb};
  if (b === 3) return {rgb: [100, 70, 0], brightness: c.lb};
  return {rgb: [0, 0, 100], brightness: c.lb};  // residual
}
//@end

// Ring code is the `led` flag. Where it also depends on the relay, the two variants are separate blocks keyed by
// `btnui` (the relay + ring build, plugs) and `!relay` (the ring-only Plug PM Gen3 build): the marker syntax has no
// nesting or AND, and the Pro build (relay, no led) must carry neither.
//@if btnui
// relay off (PLUGS_UI 'off' colour): dark, or purple while the clock is unknown
function ledOff(noClock, c) {
  if (noClock) return {rgb: [60, 0, 100], brightness: c.lb};
  return {rgb: [0, 0, 0], brightness: 0};
}

// SetConfig params for a ledWrite result w ("band" or the off mode).
function ledParams(w, b, noClock, c) {
  if (w !== "band") return {config: {leds: {mode: "off"}}};
  let ch = {};
  ch.on = ledColour(b, noClock, c);
  ch.off = ledOff(noClock, c);
  let colors = {};
  colors["switch:0"] = ch;
  return {config: {leds: {mode: "switch", colors: colors}}};
}
//@end
//@if !relay
// SetConfig params for a ledWrite result w ("band" or the off mode). The Plug PM Gen3 ring has no off colour.
function ledParams(w, b, noClock, c) {
  if (w !== "band") return {config: {leds: {mode: "off"}}};
  let ch = {};
  ch.on = ledColour(b, noClock, c);
  let colors = {};
  colors["pm1:0"] = ch;
  return {config: {leds: {mode: "switch", colors: colors}}};
}
//@end

// v2: data of the cc_band event Meter uses for sessions (0 off/residual, 1 red, 2 green, 3 yellow)
function bandEventData(b) { return {b: b}; }
// ==== END LIB ====

// ==== DEVICE ====
//@if relay
let MC = "switch:0";  // metering component
//@end
//@if btnui
let UI_SET = "PLUGS_UI.SetConfig";
//@end
//@if !relay
let MC = "pm1:0";
let UI_SET = "plugpm_ui.SetConfig";
//@end
let POLL_MS = 2000;

//@if led
let cur = -1, cand = -1, candSince = 0, lastErr = "none";
let curNoClock = false;
let c = LED_DEF, wrote = "", asked = false;
//@else
let cur = -1, cand = -1, candSince = 0;
let c = LED_DEF, asked = false;
//@end

// writes the ring colours; emits cc_band only when the band changed (Meter saves KVS on band events)
// Pro 1PM (no led flag): no ring write at all, only the band bookkeeping and the cc_band event
//@if led
function apply(b, noClock) {
//@else
function apply(b) {
//@end
  let emit = b !== cur;
//@if led
  cur = b; cand = -1; curNoClock = noClock;
//@else
  cur = b; cand = -1;
//@end
//@if led
  let w = ledWrite(wrote, c.lo);
  if (w !== "none") {
    wrote = w;
    Shelly.call(UI_SET, ledParams(w, b, noClock, c), function (r, err, msg) {
      lastErr = err ? String(err) + " " + String(msg) : "";
      if (err) { print("led: SetConfig failed: " + String(msg)); cur = -1; wrote = ""; }  // retry on next poll
    });
  }
//@end
  if (emit) Shelly.emitEvent("cc_band", bandEventData(b));
}

// v2: Meter asks for the current band when it (re)starts
// cc_cfg: new thresholds apply at once; the ring is rewritten (one flash write) only if lo or lb changed
Shelly.addEventHandler(function (e) {
  if (!e || !e.info) return;
  if (e.info.event === "cc_ask" && cur >= 0) Shelly.emitEvent("cc_band", bandEventData(cur));
  else if (e.info.event === "cc_cfg" && e.info.data) {
    //@if led
    let o = c;
    //@end
    c = e.info.data;
    //@if led
    if (cur >= 0 && (c.lo !== o.lo || (c.lo === 1 && c.lb !== o.lb))) apply(cur, curNoClock);
    //@end
  }
});

function poll() {
  let sw = Shelly.getComponentStatus(MC);
  let sys = Shelly.getComponentStatus("sys");
  if (!sw || !sys) return;
  if (!asked) { asked = true; Shelly.emitEvent("cc_cfgq", {}); return; }  // config first, then the first write
  //@if led
  let nc = !clockOk(sys);
  //@end
  //@if relay
  let b = band(sw.current || 0, sw.output === true, cur, c);
  //@else
  let b = band(sw.current || 0, true, cur, c);
  //@end
  //@if led
  if (cur < 0) { apply(b, nc); return; }
  if (nc !== curNoClock) { apply(cur, nc); return; }  // clock set or lost: recolour now, same band
  //@else
  if (cur < 0) { apply(b); return; }
  //@end
  if (b === cur) { cand = -1; return; }
  if (b !== cand) { cand = b; candSince = sys.uptime; return; }
  //@if led
  if (sys.uptime - candSince >= c.hs) apply(b, nc);
  //@else
  if (sys.uptime - candSince >= c.hs) apply(b);
  //@end
}

// first poll deferred: a SetConfig issued while the script is still loading is rejected ('bad config')
Timer.set(POLL_MS, true, poll);

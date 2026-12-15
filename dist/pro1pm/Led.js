// ChargeLens Led v1.0.0-rc.11
let x = {r: 0.1, g: 5, y: 11, h: 0.3, hr: 0.05, hs: 10, lo: 1, lb: 50};
function z(l, n, d) {
if (!n || l <= d.r) return 0;
if (l > d.y) return 3;
if (l >= d.g) return 2;
return 1;
}
function A(l, n, i, d) {
let j = z(l, n, d);
if (!n || i < 0 || j === i) return j;
let p = j < i ? j : i;
if ((j - i === 1) || (i - j === 1)) {
let B = p === 0 ? d.r : (p === 1 ? d.g : d.y);
if (Math.abs(l - B) < (p === 0 ? d.hr : d.h)) return i;
}
return j;
}
function t(f) { return {b: f}; }
let C = "switch:0";
let D = 2000;
let k = -1, o = -1, u = 0;
let d = x, v = false;
function w(f) {
let E = f !== k;
k = f; o = -1;
if (E) Shelly.emitEvent("cc_band", t(f));
}
Shelly.addEventHandler(function (m) {
if (!m || !m.info) return;
if (m.info.event === "cc_ask" && k >= 0) Shelly.emitEvent("cc_band", t(k));
else if (m.info.event === "cc_cfg" && m.info.data) {
d = m.info.data;
}
});
function F() {
let q = Shelly.getComponentStatus(C);
let s = Shelly.getComponentStatus("sys");
if (!q || !s) return;
if (!v) { v = true; Shelly.emitEvent("cc_cfgq", {}); return; }
let f = A(q.current || 0, q.output === true, k, d);
if (k < 0) { w(f); return; }
if (f === k) { o = -1; return; }
if (f !== o) { o = f; u = s.uptime; return; }
if (s.uptime - u >= d.hs) w(f);
}
Timer.set(D, true, F);

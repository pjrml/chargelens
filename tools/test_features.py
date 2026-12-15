"""Tests for shelly.apply_features / load_builds. Run: python tools/test_features.py  (ASCII only, plain asserts)."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import shelly  # noqa: E402

A = shelly.apply_features


def fails(code, text, features=("relay",)):
    try:
        A(code, list(features), "f")
    except ValueError as e:
        assert text in str(e), str(e)
        return
    raise AssertionError("no error for %r" % code)


assert shelly.FEATURES_KNOWN == ("relay", "led", "btnui", "btnsw")
for fl in ("led", "btnui", "btnsw"):
    assert A("//@if %s\nA\n//@end\n" % fl, [fl]) == "A\n"
    assert A("//@if %s\nA\n//@end\n" % fl, []) == ""
fails("//@if nope\nA\n//@end", "nope")
src = "a\n//@if relay\nb\n//@else\nc\n//@end\nd"
assert A(src, ["relay"]) == "a\nb\nd"
assert A(src, []) == "a\nc\nd"
neg = "a\n//@if !relay\nb\n//@end\nd"
assert A(neg, []) == "a\nb\nd"
assert A(neg, ["relay"]) == "a\nd"
assert A("a\n  //@if relay\n  b\n  //@end\nd", ["relay"]) == "a\n  b\nd"
html = "a\n<!--@if relay-->\nb\n<!--@else-->\nc\n<!--@end-->\nd"
assert A(html, ["relay"]) == "a\nb\nd" and A(html, []) == "a\nc\nd"
assert A("a\n<!-- @if relay -->\nb\n<!--@end-->", []) == "a"
odd = "a\n//@if relay x\nb"
assert A(odd, []) == odd
# AND form: relay&led, each term may be negated, no OR
for rl in (False, True):
    for ld in (False, True):
        ft = (["relay"] if rl else []) + (["led"] if ld else [])
        for expr, want in (("relay&led", rl and ld), ("relay&!led", rl and not ld),
                           ("!relay&led", ld and not rl), ("!relay&!led", not rl and not ld)):
            assert A("//@if %s\nx\n//@end" % expr, ft) == ("x" if want else ""), (expr, ft)
            assert A("<!--@if %s-->\nx\n<!--@end-->" % expr, ft) == ("x" if want else ""), (expr, ft)
assert A("//@if relay&led&!btnui\nx\n//@else\ny\n//@end", ["relay", "led"]) == "x"
fails("//@if relay&nope\nx\n//@end", "nope")
fails("//@if nope&relay\nx\n//@end", "nope")
fails("//@if !nope&relay\nx\n//@end", "nope")
odd2 = "a\n//@if relay|led\nb"
assert A(odd2, []) == odd2
fails("//@if rely\nx\n//@end", "line 1")
fails("a\n//@if relay\n//@if relay\n//@end", "line 3")
fails("//@if relay\n//@else\n//@else\n//@end", "line 3")
fails("a\n//@end", "line 2")
fails("a\n//@else", "line 2")
fails("a\n//@if relay\nb", "line 2")
for txt in ("", "x", "x\n", "a\nb\n\n"):
    assert A(txt, ["relay"]) == txt
assert A("//@if relay\nb\n//@end\n", ["relay"]) == "b\n"
assert shelly.build_features("plugs") == ["relay", "led", "btnui"]
assert shelly.build_features("plugpmg3") == ["led"]
assert shelly.build_features("pro1pm") == ["relay", "btnsw"]
try:
    shelly.build_features("nope")
    raise AssertionError("no SystemExit")
except SystemExit:
    pass

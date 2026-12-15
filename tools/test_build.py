"""Tests for tools/build.py (per-model builds, release.json). Run: python tools/test_build.py  (ASCII only)."""
import json
import os
import shutil
import sys
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build  # noqa: E402
import shelly  # noqa: E402

tmp = tempfile.mkdtemp()
try:
    build.build(tmp)
    rel = json.load(open(os.path.join(tmp, "dist", "release.json"), encoding="ascii"))
    b = rel["builds"]
    assert sorted(b) == ["plugpmg3", "plugs", "pro1pm"], sorted(b)
    assert rel["files"] == b["plugs"]["files"]
    assert b["plugs"]["models"] == ["SNPL-00112EU", "EF3PL-00112EU"]
    assert b["plugpmg3"]["models"] == ["S3PL-30116EU"]
    assert b["pro1pm"]["models"] == ["SPSW-201PE15UL"]
    shared = ("Installer", "InstallHtml")
    for f in b["plugpmg3"]["files"]:
        if f["name"] not in shared:
            assert f["path"].startswith("dist/plugpmg3/"), f
    for f in b["pro1pm"]["files"]:
        if f["name"] not in shared:
            assert f["path"].startswith("dist/pro1pm/"), f
    for f in b["plugs"]["files"]:
        if f["name"] not in shared:
            assert f["path"].startswith("dist/") and not f["path"].startswith(("dist/plugpmg3/", "dist/pro1pm/")), f
    for name in b:
        tail = b[name]["files"][-2:]
        assert [f["name"] for f in tail] == list(shared), name
        assert [f["path"] for f in tail] == ["dist/installer.js", "dist/install.html"], name
        assert len(b[name]["files"]) == 8, name
    assert b["plugs"]["files"][-2:] == b["plugpmg3"]["files"][-2:]
    for name in b:
        for f in b[name]["files"]:
            data = open(os.path.join(tmp, f["path"]), "rb").read()
            assert len(data) == f["size"] and (zlib.crc32(data) & 0xFFFFFFFF) == f["crc32"], f
    for dp, _, fs in os.walk(os.path.join(tmp, "dist")):
        for fn in fs:
            text = open(os.path.join(dp, fn), "rb").read().decode("ascii")
            for bad in ("@if ", "@else", "@end"):
                assert bad not in text, "%s contains %r" % (fn, bad)
    # Led: the Pro build keeps the band events but never writes the ring
    pro = open(os.path.join(tmp, "dist", "pro1pm", "Led.js"), "rb").read().decode("ascii")
    assert "cc_band" in pro and "cc_ask" in pro
    for bad in ("SetConfig", "PLUGS_UI", "plugpm_ui"):
        assert bad not in pro, "pro1pm Led.js contains %r" % bad
    assert "PLUGS_UI.SetConfig" in open(os.path.join(tmp, "dist", "Led.js"), "rb").read().decode("ascii")
    # Setup page: the Pro never calls PLUGS_UI, sets the button with Switch.SetConfig
    sp = open(os.path.join(tmp, "dist", "pro1pm", "SetupHtml.html"), "rb").read().decode("ascii")
    assert "PLUGS_UI" not in sp and "plugpm_ui" not in sp, "pro1pm SetupHtml contains a UI rpc"
    assert "Switch.SetConfig" in sp and "LED ring" not in sp
    assert "PLUGS_UI.SetConfig" in open(os.path.join(tmp, "dist", "SetupHtml.html"), "rb").read().decode("ascii")
    # check_models: btn must match the build's button flags
    bd = shelly.load_builds()
    build.check_models(bd)
    bad = json.loads(json.dumps(bd))
    bad["pro1pm"]["features"] = ["relay"]
    try:
        build.check_models(bad)
        raise AssertionError("check_models accepted btn sw without btnsw")
    except AssertionError as e:
        assert "btn" in str(e), str(e)
    # pick_files: the build follows the device model
    bl = shelly.load_builds()
    assert shelly.pick_files(rel, bl, "S3PL-30116EU", None)[0] == "plugpmg3"
    assert shelly.pick_files(rel, bl, "EF3PL-00112EU", None)[0] == "plugs"
    assert shelly.pick_files(rel, bl, "SNPL-00112EU", None) == ("plugs", rel["builds"]["plugs"]["files"])
    assert shelly.pick_files(rel, bl, "S3PL-30116EU", "plugs")[0] == "plugs"
    assert shelly.pick_files(rel, bl, "S3PL-30116EU", None)[1] == rel["builds"]["plugpmg3"]["files"]

    def exits(*args):
        try:
            shelly.pick_files(*args)
        except SystemExit:
            return True
        return False
    assert exits(rel, bl, "SNSW-001X16EU", None)
    assert exits(rel, bl, "S3PL-30116EU", "nope")
    old = {k: v for k, v in rel.items() if k != "builds"}
    assert shelly.pick_files(old, bl, "SNPL-00112EU", None) == ("plugs", old["files"])
    assert exits(old, bl, "S3PL-30116EU", None)
finally:
    shutil.rmtree(tmp, ignore_errors=True)

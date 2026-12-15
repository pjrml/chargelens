t("build", function () {
  //@if relay
  eq("fx", FX, "relay");
  //@else
  eq("fx", FX, "norelay");
  //@end
});
t("and_markers", function () {
  eq("relay&led", FXAND, FX === "relay" && FXLED ? "yes" : "no");
  eq("relay&!led", FXNOT, FX === "relay" && !FXLED ? "yes" : "no");
});

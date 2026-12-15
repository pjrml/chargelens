// Fixture for the feature marker tests (tests/features_test.js).
// ==== LIB ====
//@if relay
let FX = "relay";
//@else
let FX = "norelay";
//@end
//@if led
let FXLED = true;
//@else
let FXLED = false;
//@end
//@if relay&led
let FXAND = "yes";
//@else
let FXAND = "no";
//@end
//@if relay&!led
let FXNOT = "yes";
//@else
let FXNOT = "no";
//@end
// ==== END LIB ====

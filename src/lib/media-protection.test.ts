import assert from "node:assert/strict";
import { isProtectedMediaTarget, shouldProtectMedia } from "./media-protection";

assert.equal(shouldProtectMedia("/app"), true);
assert.equal(shouldProtectMedia("/app/workout"), true);
assert.equal(shouldProtectMedia("/"), true);
assert.equal(shouldProtectMedia("/admin"), false);
assert.equal(shouldProtectMedia("/admin/content"), false);
assert.equal(shouldProtectMedia("/administration"), true);

function fakeEl(matches: Record<string, boolean>) {
  return { closest: (sel: string) => (matches[sel] ? {} : null) } as unknown as EventTarget;
}
const SEL = "img, video, picture, svg image, [data-protect-media]";
assert.equal(isProtectedMediaTarget(null), false);
assert.equal(isProtectedMediaTarget(fakeEl({ [SEL]: true })), true);
assert.equal(isProtectedMediaTarget(fakeEl({ [SEL]: false })), false);
assert.equal(
  isProtectedMediaTarget(fakeEl({ [SEL]: true, "[data-allow-media-save]": true })),
  false,
);
console.log("media-protection tests passed");

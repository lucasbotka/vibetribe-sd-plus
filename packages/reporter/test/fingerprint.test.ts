import { createHash } from "node:crypto";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { reporterBuild } from "../build.mjs";

/**
 * Fingerprint of the reporter the plugin carries (`__REPORTER_SOURCE__`). Setup compares the
 * installed `~/.vibetribe/reporter.mjs` byte for byte with it, so any change to the bundle shows
 * "Update" to every user after the plugin update. Change this value only on purpose, and
 * say so in the release notes.
 */
const REPORTER_SHA256 = "59f609d4dbbcdf7a1fa6805bc1166a0d4f4918956bc6995a8e066959e89e38cc";

describe("reporter bundle", () => {
  it("changes only on purpose: every change asks all users to update their hooks", async () => {
    const out = await build({ ...reporterBuild, write: false });
    const text = out.outputFiles?.[0]?.text ?? "";
    expect(createHash("sha256").update(text).digest("hex")).toBe(REPORTER_SHA256);
  }, 30_000);
});

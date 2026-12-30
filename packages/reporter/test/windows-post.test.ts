import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ReporterConfig } from "../src/config";
import type { HostInfo } from "../src/host";
import {
  curlConfig,
  interopEnv,
  makeWindowsPost,
  postFor,
  type RunCurl,
  runCurl,
} from "../src/windows-post";

const URL_ = "http://127.0.0.1:43710/v1/event";

describe("curlConfig", () => {
  /** What curl reads from a quoted value: a backslash takes the next character as it is. */
  const value = (config: string, name: string): string => {
    const line = config.split("\n").find((l) => l.startsWith(`${name} = "`)) ?? "";
    return line.slice(name.length + 4, -1).replace(/\\(.)/g, "$1");
  };

  it("keeps any body as one value that curl reads back unchanged", () => {
    const body = { t: 'say "hi" \\ C:\\new\n\turl = "http://evil"\r\nPříliš 🚀 $(id) `x` %PATH%' };
    const config = curlConfig(URL_, "tok", body);
    expect(JSON.parse(value(config, "data-raw"))).toEqual(body);
    expect(config.split("\n").filter((l) => l.startsWith("url"))).toEqual([`url = "${URL_}"`]);
  });

  it("sends the token as a header, and none without a token", () => {
    expect(curlConfig(URL_, "tok", {})).toContain('header = "Authorization: Bearer tok"');
    expect(curlConfig(URL_, null, {})).not.toContain("Authorization");
  });

  it("never goes through a proxy, gives up early and prints nothing but the status", () => {
    const lines = curlConfig(URL_, "tok", {}).split("\n");
    expect(lines).toEqual(
      expect.arrayContaining([
        'header = "Content-Type: application/json"',
        'noproxy = "*"',
        "connect-timeout = 0.3",
        "max-time = 1",
        "silent",
        'output = "NUL"',
        'write-out = "%{http_code}"',
      ]),
    );
  });
});

describe("interopEnv", () => {
  it("drops WSL_INTEROP only when its terminal is gone", () => {
    const env = { WSL_INTEROP: "/run/WSL/1_interop", A: "1" };
    expect(interopEnv(env, () => true)).toEqual(env);
    expect(interopEnv(env, () => false)).toEqual({ A: "1" });
    expect(interopEnv({ A: "1" }, () => false)).toEqual({ A: "1" });
  });
});

describe("makeWindowsPost", () => {
  async function post(run: RunCurl) {
    const direct: string[] = [];
    const ok = await makeWindowsPost(
      "/curl.exe",
      "http://127.0.0.1:43710",
      "tok",
      async (path) => {
        direct.push(path);
        return true;
      },
      run,
    )("/v1/event", { a: 1 });
    return { ok, direct };
  }

  it("counts a 2xx answer as delivered", async () => {
    expect(await post(async () => "202")).toEqual({ ok: true, direct: [] });
  });

  it.each(["000", "401", "500"])("does not send twice after status %s", async (status) => {
    expect(await post(async () => status)).toEqual({ ok: false, direct: [] });
  });

  it("posts directly when curl.exe did not run", async () => {
    expect(await post(async () => null)).toEqual({ ok: true, direct: ["/v1/event"] });
    const throws = async () => {
      throw new Error("boom");
    };
    expect(await post(throws)).toEqual({ ok: true, direct: ["/v1/event"] });
  });
});

describe.runIf(process.platform !== "win32")("runCurl", () => {
  const script = (text: string): string => {
    const file = join(mkdtempSync(join(tmpdir(), "vt-curl-")), "curl.exe");
    writeFileSync(file, `#!/bin/sh\n${text}\n`, { mode: 0o755 });
    return file;
  };

  it("gives the status curl prints, even when it fails", async () => {
    expect(await runCurl(script("cat > /dev/null; printf 202"), "x")).toBe("202");
    expect(await runCurl(script("printf 000; exit 7"), "x")).toBe("000");
  });

  it("starts in its own folder and without the socket of a closed terminal", async () => {
    const file = script('{ pwd; echo "[$WSL_INTEROP]"; } > "$(dirname "$0")/seen"; printf 202');
    const before = process.env.WSL_INTEROP;
    process.env.WSL_INTEROP = "/nonexistent/1_interop";
    try {
      expect(await runCurl(file, "x")).toBe("202");
    } finally {
      if (before === undefined) delete process.env.WSL_INTEROP;
      else process.env.WSL_INTEROP = before;
    }
    const dir = realpathSync(dirname(file));
    expect(readFileSync(join(dir, "seen"), "utf8")).toBe(`${dir}\n[]\n`);
  });

  it("gives null when the program is missing, not runnable or prints something else", async () => {
    expect(await runCurl("/nonexistent/curl.exe", "x")).toBeNull();
    expect(await runCurl(script("exit 126"), "x")).toBeNull();
    expect(await runCurl(script("echo MZ: not found"), "x".repeat(200_000))).toBeNull();
  });

  it("lets go of a curl.exe that hangs and does not ask for a second try", async () => {
    const t0 = Date.now();
    expect(await runCurl(script("exec sleep 20"), "x")).toBe("000");
    expect(Date.now() - t0).toBeLessThan(2_500);
  });
});

describe.runIf(process.platform !== "win32")("postFor", () => {
  const dir = mkdtempSync(join(tmpdir(), "vt-for-"));
  const curl = join(dir, "curl.exe");
  writeFileSync(curl, "#!/bin/sh\ncat > /dev/null; printf 202\n", { mode: 0o755 });
  writeFileSync(join(dir, "port"), "1"); // nothing listens there: only the stand-in answers
  const config: ReporterConfig = {
    hubUrl: null,
    tokenPath: join(dir, "token"),
    previousStatusline: null,
    distro: "Debian",
    windowsCurl: curl,
  };
  const wsl: HostInfo = { os: "wsl", distro: "Debian", hostname: "PC" };
  const send = (c: ReporterConfig, h: HostInfo | null) => postFor(c, h, 300)("/v1/event", {});

  it("goes through Windows from WSL", async () => {
    expect(await send(config, wsl)).toBe(true);
  });

  it("posts directly with an explicit hub, without a curl.exe and outside WSL", async () => {
    expect(await send({ ...config, hubUrl: "http://127.0.0.1:1" }, wsl)).toBe(false);
    expect(await send({ ...config, windowsCurl: null }, wsl)).toBe(false);
    expect(await send(config, { ...wsl, os: "windows", distro: null })).toBe(false);
    expect(await send(config, null)).toBe(false);
  });
});

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { hubUrlOf, type ReporterConfig, readToken } from "./config";
import type { Env } from "./env";
import type { HostInfo } from "./host";
import { makePost, type Post } from "./send";

/** Seconds curl.exe may take for one post; it needs a few milliseconds. */
const CURL_MAX_S = 1;
/** Windows takes 2 s to refuse a closed port, and curl.exe before 8.22 waits for it: no hub, no wait. */
const CURL_CONNECT_S = 0.3;
/** Windows itself does not answer: let go of curl.exe. */
const KILL_AFTER_MS = 1_500;

/** A value in a curl config file. */
const quoted = (s: string): string => `"${s.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;

/** One POST as a curl config; JSON.stringify keeps the body on one line, so it cannot add options. */
export function curlConfig(url: string, token: string | null, body: unknown): string {
  return [
    `url = ${quoted(url)}`,
    'header = "Content-Type: application/json"',
    ...(token ? [`header = ${quoted(`Authorization: Bearer ${token}`)}`] : []),
    `data-raw = ${quoted(JSON.stringify(body))}`,
    'noproxy = "*"',
    `connect-timeout = ${CURL_CONNECT_S}`,
    `max-time = ${CURL_MAX_S}`,
    "silent",
    'output = "NUL"',
    'write-out = "%{http_code}"',
    "",
  ].join("\n");
}

/**
 * WSL_INTEROP names the terminal the process came from. Once that is closed (tmux, services) some
 * WSL versions start no Windows program with it; without the variable WSL finds a connection itself.
 */
export function interopEnv(env: Env, exists: (path: string) => boolean = existsSync): Env {
  const { WSL_INTEROP: socket, ...rest } = env;
  return socket && exists(socket) ? env : rest;
}

/**
 * Runs Windows' curl.exe with `config` on stdin, so the token stays out of the process list. Gives
 * the HTTP status ("000": no connection), null when curl.exe did not run. The exit code cannot tell
 * the two apart: without WSL's interop the shell tries to run the .exe and fails with its own code.
 */
export type RunCurl = (curl: string, config: string) => Promise<string | null>;

export const runCurl: RunCurl = (curl, config) =>
  new Promise((resolve) => {
    let out = "";
    const child = spawn(curl, ["-q", "-K", "-"], {
      // the session's own folder may be gone, and then no Windows program starts
      cwd: dirname(curl),
      env: interopEnv(process.env),
      stdio: ["pipe", "pipe", "ignore"],
    });
    const timer = setTimeout(() => {
      child.kill();
      child.stdin.destroy();
      child.stdout.destroy();
      child.unref();
      resolve("000"); // it may have arrived: no second try
    }, KILL_AFTER_MS);
    const finish = (status: string | null): void => {
      clearTimeout(timer);
      resolve(status);
    };
    child.on("error", () => finish(null));
    child.on("close", () => finish(/^\d{3}$/.test(out) ? out : null));
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      out += chunk;
    });
    child.stdin.on("error", () => {
      /* curl.exe ended early: its output tells */
    });
    child.stdin.end(config);
  });

/** POST through Windows' curl.exe; `direct` only when it does not run. Never throws. */
export function makeWindowsPost(
  curl: string,
  hubUrl: string,
  token: string | null,
  direct: Post,
  run: RunCurl = runCurl,
): Post {
  return async (path, body) => {
    let status: string | null;
    try {
      status = await run(curl, curlConfig(new URL(path, hubUrl).href, token, body));
    } catch {
      status = null;
    }
    return status === null ? direct(path, body) : status.startsWith("2");
  };
}

/**
 * How this host reaches the hub. From WSL through Windows (ADR 0024): the hub listens on Windows'
 * 127.0.0.1, which WSL shares only with mirrored networking. An explicit hubUrl is posted to directly:
 * it can be anywhere, also in WSL.
 */
export function postFor(config: ReporterConfig, host: HostInfo | null, timeoutMs: number): Post {
  const hubUrl = hubUrlOf(config);
  const token = readToken(config.tokenPath);
  const direct = makePost(hubUrl, token, timeoutMs);
  return host?.os === "wsl" && config.windowsCurl && !config.hubUrl
    ? makeWindowsPost(config.windowsCurl, hubUrl, token, direct)
    : direct;
}

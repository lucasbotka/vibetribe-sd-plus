import { homedir, hostname } from "node:os";
import { loadConfig } from "../config";
import { detectHost } from "../host";
import type { Post } from "../send";
import { postFor } from "../windows-post";
import { createSetup } from "./attach";

const POST_TIMEOUT_MS = 1_000;
type Setup = ReturnType<typeof createSetup>;

/** The hub's port and token can change while opencode runs: read for every post, like a hook. */
const post: Post = (path, body) => {
  const config = loadConfig(homedir());
  const host = detectHost(process.platform, process.env, hostname(), config.distro);
  return postFor(config, host, POST_TIMEOUT_MS)(path, body);
};

// opencode may evaluate this file once per project; the process keeps one reporter
const KEY = Symbol.for("vibetribe.opencode");
const shared = globalThis as { [KEY]?: Setup };

function setup(ctx: Parameters<Setup>[0]): ReturnType<Setup> {
  shared[KEY] ??= createSetup({
    host: detectHost(process.platform, process.env, hostname(), loadConfig(homedir()).distro),
    instance: `${process.pid}-${Math.random().toString(36).slice(2, 10)}`,
    post,
  });
  return shared[KEY](ctx);
}

/** opencode 2 takes `setup`; opencode 1 takes `server` and gets a plugin that does nothing. */
export default { id: "vibetribe", setup, server: async () => ({}) };

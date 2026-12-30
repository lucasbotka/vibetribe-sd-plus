import { describe, expect, it } from "vitest";
import { JUMP_LOG_SIZE, JumpLog, LAST_JUMP_CAP } from "../src/jump/log";
import { session } from "./helpers";

describe("JumpLog", () => {
  it("keeps the latest jumps for the mirror, oldest first, as a copy", () => {
    const log = new JumpLog();
    for (let i = 0; i < JUMP_LOG_SIZE + 2; i++) {
      log.record(
        1_000 + i,
        session(`s${i}`, { title: `t${i}` }),
        i === 2 ? null : `u${i}`,
        "opened",
      );
    }
    const records = log.records();
    expect(records).toHaveLength(JUMP_LOG_SIZE);
    expect(records[0]).toEqual({
      at: 1_002,
      session: "win/s2",
      title: "t2",
      url: null,
      result: "opened",
    });
    expect(records.at(-1)?.session).toBe(`win/s${JUMP_LOG_SIZE + 1}`);
    records.length = 0;
    expect(log.records()).toHaveLength(JUMP_LOG_SIZE);
  });

  it("remembers the last outcome per session and forgets the one set longest ago beyond the cap", () => {
    const log = new JumpLog();
    expect(log.last("a")).toBeUndefined();
    log.setLast("a", "pending");
    log.setLast("a", "opened");
    expect(log.last("a")).toBe("opened");
    log.setLast("b", "no_target");
    for (let i = 0; i < LAST_JUMP_CAP - 2; i++) log.setLast(`s${i}`, "failed");
    log.setLast("a", "logged");
    log.setLast("one-more", "failed");
    expect(log.last("a")).toBe("logged");
    expect(log.last("b")).toBeUndefined();
    expect(log.last("s0")).toBe("failed");
  });
});

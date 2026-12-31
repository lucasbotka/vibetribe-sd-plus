import { describe, expect, it } from "vitest";
import { STRIP_SAMPLES } from "../scripts/strip-samples";
import { textWidth } from "../src/metrics";
import type { ForecastStrip } from "../src/sessions/model";
import { renderStrip } from "../src/sessions/strip";
import { speedCorner } from "../src/sessions/strip-forecast";
import { C } from "../src/theme";
import { sample, tagOf, textOf } from "./strip-helpers";

describe("the forecast strip", () => {
  it("a limit that runs out shows the time, the dashed line and the band in amber", () => {
    const svg = renderStrip(sample("forecast-5h-out"));
    expect(textOf(svg, "vt-label")).toBe("5h");
    expect(textOf(svg, "vt-statement")).toBe("Out 15:45");
    expect(tagOf(svg, "vt-statement")).toBe(
      `<text id="vt-statement" x="188" y="25" font-family="DejaVu Sans, Segoe UI, Arial, sans-serif" font-size="18" font-weight="700" fill="${C.permission}" text-anchor="end">`,
    );
    expect(tagOf(svg, "vt-graph")).toContain('x="12" y="38" width="176" height="46"');
    expect(tagOf(svg, "vt-curve")).toMatch(
      new RegExp(`points="12,84 .* 77.12,57.32"[^>]*stroke="${C.neutral}" stroke-width="2.5"`),
    );
    expect(tagOf(svg, "vt-area")).toMatch(/points="12,84 .* 77.12,57.32 77.12,84 12,84"/);
    expect(tagOf(svg, "vt-dot")).toContain(`cx="77.12" cy="57.32" r="3.5" fill="${C.ink}"`);
    expect(tagOf(svg, "vt-ahead-line")).toContain(
      `x1="77.12" y1="57.32" x2="138.72" y2="38" stroke="${C.permission}" stroke-width="2" stroke-dasharray="4 3"`,
    );
    expect(tagOf(svg, "vt-out")).toContain(
      `x="138.72" y="38" width="49.28" height="46" fill="${C.permission}"`,
    );
    expect(textOf(svg, "vt-speed")).toBe("24 %/h");
    expect(tagOf(svg, "vt-speed")).toMatch(
      new RegExp(`x="18" y="53"[^>]*font-size="12" font-weight="400" fill="${C.muted}"`),
    );
    expect(svg).not.toContain("vt-note");
  });

  it("a limit that lasts reads in ink, its line ends at the reset, no band", () => {
    const svg = renderStrip(sample("forecast-5h-lasts"));
    expect(textOf(svg, "vt-statement")).toBe("Lasts");
    expect(tagOf(svg, "vt-statement")).toContain(`fill="${C.ink}"`);
    expect(tagOf(svg, "vt-ahead-line")).toContain(`x2="188" y2="58.24" stroke="${C.muted}"`);
    expect(svg).not.toContain("vt-out");
  });

  it("a used up limit has the band from the last reading and no line ahead", () => {
    const svg = renderStrip(sample("forecast-5h-used-up"));
    expect(textOf(svg, "vt-statement")).toBe("Used up");
    expect(tagOf(svg, "vt-statement")).toContain(`fill="${C.permission}"`);
    expect(tagOf(svg, "vt-curve")).toContain(`stroke="${C.error}"`);
    expect(tagOf(svg, "vt-dot")).toContain('cx="117.6" cy="38"');
    expect(tagOf(svg, "vt-out")).toContain('x="117.6" y="38" width="70.4"');
    expect(svg).not.toContain("vt-ahead-line");
    const atReset = renderStrip({ ...(sample("forecast-5h-out") as ForecastStrip), outFrom: 1 });
    expect(atReset).not.toContain("vt-out");
  });

  it("without a speed yet only the curve is drawn", () => {
    const svg = renderStrip(sample("forecast-5h-young"));
    expect(svg).toContain('id="vt-curve"');
    expect(svg).toContain('id="vt-dot"');
    expect(svg).not.toMatch(/vt-statement|vt-note|vt-speed|vt-ahead-line|vt-out/);
  });

  it("the week states weekday and clock, in amber like the 5-hour time", () => {
    expect(textOf(renderStrip(sample("forecast-week-out")), "vt-statement")).toBe("Mon 08:56");
    const widest = renderStrip(sample("forecast-week-out-widest"));
    expect(textOf(widest, "vt-statement")).toBe("Wed 23:59");
    expect(tagOf(widest, "vt-statement")).toContain(`font-size="18" font-weight="700"`);
    expect(tagOf(widest, "vt-statement")).toContain(`fill="${C.permission}"`);
    expect(textOf(renderStrip(sample("forecast-week-lasts")), "vt-statement")).toBe("Lasts");
  });

  it("every statement fits next to its label at 18 px", () => {
    const room = (label: string) => 176 - textWidth(label, 18, 700) - 8;
    const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const clocks = ["00:00", "23:59", "08:48", "14:44"];
    for (const clock of clocks) {
      expect(textWidth(`Out ${clock}`, 18, 700)).toBeLessThanOrEqual(room("5h"));
      for (const day of days)
        expect(textWidth(`${day} ${clock}`, 18, 700)).toBeLessThanOrEqual(room("Week"));
    }
    for (const word of ["Lasts", "Used up"])
      expect(textWidth(word, 18, 700)).toBeLessThanOrEqual(room("Week"));
    const wide = renderStrip({
      ...(sample("forecast-week-out") as ForecastStrip),
      statement: "Wed 23:59",
    });
    expect(tagOf(wide, "vt-statement")).toContain('x="188" y="25"');
    expect(tagOf(wide, "vt-statement")).toContain('font-size="18"');
  });

  it("the dot stays inside the safe area at the start and the end of a window", () => {
    const start = renderStrip(sample("forecast-5h-start"));
    expect(tagOf(start, "vt-dot")).toContain('cx="13.5" cy="84" r="3.5"');
    const end = renderStrip(sample("forecast-5h-end"));
    expect(tagOf(end, "vt-dot")).toContain('cx="186.5" cy="42.6" r="3.5"');
    expect(tagOf(end, "vt-curve")).toMatch(/ 188,42\.6"/);
    for (const [name, strip] of STRIP_SAMPLES) {
      const dot = /<circle id="vt-dot" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/.exec(
        renderStrip(strip),
      );
      if (!dot) continue;
      const [cx, cy, r] = dot.slice(1).map(Number) as [number, number, number];
      expect([name, cx - r >= 10, cx + r <= 190, cy - r >= 10, cy + r <= 90]).toEqual([
        name,
        true,
        true,
        true,
        true,
      ]);
    }
  });

  it("a rise found after a pause is a slope, a percentage read again a flat line", () => {
    const svg = renderStrip(sample("forecast-5h-after-pause"));
    expect(tagOf(svg, "vt-curve")).toContain(
      'points="12,84 29.6,81.24 47.2,79.4 54.24,79.4 152.8,61"',
    );
    expect(textOf(svg, "vt-statement")).toBe("Lasts");
    expect(textOf(svg, "vt-speed")).toBe("14 %/h");
  });

  it("the speed moves to the bottom right when the curve takes the top left", () => {
    for (const name of ["forecast-5h-early-burst", "forecast-5h-early-burst-flat"])
      expect(tagOf(renderStrip(sample(name)), "vt-speed")).toMatch(
        /x="182" y="78"[^>]*text-anchor="end"/,
      );
    expect(textOf(renderStrip(sample("forecast-week-fast")), "vt-speed")).toBe("99 %/day");
    expect(textOf(renderStrip(sample("forecast-week-slow")), "vt-speed")).toBe("&lt;1 %/day");
  });

  it("a note takes the statement's place, styled as on the limits strip", () => {
    const signIn = renderStrip(sample("forecast-sign-in"));
    expect(textOf(signIn, "vt-note")).toBe("Sign in");
    expect(tagOf(signIn, "vt-note")).toMatch(
      new RegExp(`x="188" y="25"[^>]*font-size="16" font-weight="700" fill="${C.ink}"`),
    );
    const asOf = renderStrip(sample("forecast-as-of"));
    expect(textOf(asOf, "vt-note")).toBe("As of 13:30");
    expect(tagOf(asOf, "vt-note")).toContain('font-size="12" font-weight="400"');
    expect(textOf(renderStrip(sample("forecast-new-window")), "vt-note")).toBe("New window");
    for (const svg of [signIn, asOf]) expect(svg).not.toContain("vt-statement");
  });

  it("the login warning takes the speed's place and hides nothing", () => {
    const login = renderStrip(sample("forecast-login"));
    expect(textOf(login, "vt-note")).toBe("Login 59m");
    expect(tagOf(login, "vt-note")).toMatch(
      new RegExp(`font-size="12" font-weight="700" fill="${C.permission}"`),
    );
    expect(textOf(login, "vt-statement")).toBe("Mon 08:56");
    expect(tagOf(login, "vt-statement")).toContain(`fill="${C.permission}"`);
    expect(tagOf(login, "vt-curve")).toContain(`stroke="${C.permission}"`);
    expect(login).toContain('id="vt-ahead-line"');
    expect(login).toContain('id="vt-out"');
    expect(login).not.toContain("vt-speed");
    const plain = renderStrip({ ...(sample("forecast-login") as ForecastStrip), note: null });
    expect(textOf(plain, "vt-speed")).toBe("19 %/day");
    expect(login.replace(/<text id="vt-note".*?<\/text>/, "")).toBe(
      plain.replace(/<text id="vt-speed".*?<\/text>/, ""),
    );
  });

  it("the login warning follows the speed's corner rule and shows without a curve", () => {
    const low = renderStrip({
      ...(sample("forecast-5h-lasts") as ForecastStrip),
      note: "Login 2d",
    });
    expect(tagOf(low, "vt-note")).toMatch(/x="18" y="53"/);
    expect(tagOf(low, "vt-note")).not.toContain("text-anchor");
    const burst = renderStrip({
      ...(sample("forecast-5h-early-burst") as ForecastStrip),
      note: "Login 2d",
    });
    expect(tagOf(burst, "vt-note")).toMatch(/x="182" y="78"[^>]*text-anchor="end"/);
    const noData = renderStrip(sample("forecast-login-no-data"));
    expect(textOf(noData, "vt-note")).toBe("Login 59m");
    expect(tagOf(noData, "vt-note")).toMatch(/x="18" y="53"[^>]*font-size="12" font-weight="700"/);
    expect(noData).not.toMatch(/vt-curve|vt-dot|vt-statement|vt-speed/);
    const stale = renderStrip({
      ...(sample("forecast-login") as ForecastStrip),
      stale: true,
      statement: null,
      end: null,
      outFrom: null,
    });
    expect(textOf(stale, "vt-note")).toBe("Login 59m");
    expect(tagOf(stale, "vt-curve")).toContain(`stroke="${C.faint}"`);
    expect(stale).not.toMatch(/vt-speed|vt-ahead-line|vt-out|vt-statement/);
  });

  it("stale data and 'Sign in' dim the curve and show nothing ahead", () => {
    for (const name of ["forecast-sign-in", "forecast-as-of"]) {
      const svg = renderStrip(sample(name));
      expect(tagOf(svg, "vt-curve")).toContain(`stroke="${C.faint}"`);
      expect(tagOf(svg, "vt-area")).toContain(`fill="${C.faint}"`);
      expect(tagOf(svg, "vt-dot")).toContain(`fill="${C.muted}"`);
      expect(svg).not.toMatch(/vt-speed|vt-ahead-line|vt-out/);
    }
    const dimmedOut: ForecastStrip = {
      ...(sample("forecast-5h-out") as ForecastStrip),
      stale: true,
    };
    expect(renderStrip(dimmedOut)).not.toMatch(/vt-speed|vt-ahead-line|vt-out/);
  });

  it("without window data there is the label, the note and an empty graph", () => {
    for (const [name, note] of [
      ["forecast-no-data", "No data"],
      ["forecast-no-window", "No window"],
      ["forecast-sign-in-no-data", "Sign in"],
      ["forecast-new-window", "New window"],
    ] as const) {
      const svg = renderStrip(sample(name));
      expect(textOf(svg, "vt-note")).toBe(note);
      expect(svg).toContain('id="vt-graph"');
      expect(svg).not.toMatch(/vt-curve|vt-area|vt-dot|vt-speed|vt-ahead-line|vt-out/);
    }
  });
});

describe("speedCorner", () => {
  const origin = { t: 0, pct: 0 };

  it("is the top left while the curve stays below it", () => {
    expect(speedCorner([], 42)).toBe("top-left");
    expect(speedCorner([origin, { t: 0.37, pct: 58 }], 42)).toBe("top-left");
    expect(speedCorner([origin, { t: 0.2, pct: 40 }, { t: 1, pct: 45 }], 42)).toBe("top-left");
  });

  it("is the bottom right when the curve or the line ahead crosses the top left", () => {
    const through = [origin, { t: 0.05, pct: 70 }, { t: 0.5, pct: 72 }];
    expect(speedCorner(through, 42)).toBe("bottom-right");
    const ahead = [origin, { t: 0.1, pct: 30 }, { t: 0.3, pct: 100 }];
    expect(speedCorner(ahead, 42)).toBe("bottom-right");
    const straightUp = [origin, { t: 0.1, pct: 0 }, { t: 0.1, pct: 100 }];
    expect(speedCorner(straightUp, 42)).toBe("bottom-right");
  });

  it("a wider text reaches a curve a narrow one misses", () => {
    const late = [origin, { t: 0.3, pct: 10 }, { t: 0.36, pct: 80 }];
    expect(speedCorner(late, 42)).toBe("top-left");
    expect(speedCorner(late, 64)).toBe("bottom-right");
  });
});

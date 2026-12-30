import { describe, expect, it } from "vitest";
import { STRIP_SAMPLES } from "../scripts/strip-samples";
import type { ForecastStrip, StripTile } from "../src/sessions/model";
import { renderStrip, STRIP_MIN_FONT } from "../src/sessions/strip";
import { speedCorner } from "../src/sessions/strip-forecast";
import { C } from "../src/theme";

const sizes = (svg: string): number[] =>
  [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
const textOf = (svg: string, id: string): string | undefined =>
  new RegExp(`<text id="${id}"[^>]*>([^<]*)</text>`).exec(svg)?.[1];
const tagOf = (svg: string, id: string): string | undefined =>
  new RegExp(`<[a-z]+ id="${id}"[^>]*>`).exec(svg)?.[0];
const sample = (name: string): StripTile => {
  const found = STRIP_SAMPLES.find(([n]) => n === name);
  if (!found) throw new Error(`no sample ${name}`);
  return found[1];
};

describe("touch strip images", () => {
  it("has a sample for every strip kind", () => {
    const kinds = new Set(STRIP_SAMPLES.map(([, s]) => s.kind));
    expect(kinds).toEqual(new Set(["limits", "forecast", "extra", "status"]));
  });

  for (const [name, strip] of STRIP_SAMPLES) {
    it(name, async () => {
      await expect(renderStrip(strip)).toMatchFileSnapshot(`__snapshots__/strip/${name}.svg`);
    });
  }

  it.each(STRIP_SAMPLES)(
    "%s: 200 x 100, no font below 12 px, no filter or external resource",
    (_, s) => {
      const svg = renderStrip(s);
      expect(svg).toMatch(
        /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="200" height="100" viewBox="0 0 200 100">/,
      );
      expect(Math.min(...sizes(svg))).toBeGreaterThanOrEqual(STRIP_MIN_FONT);
      expect(svg).not.toMatch(/filter|@font-face|<image|href=|url\(/);
    },
  );

  it("the minimum font is 12 px", () => {
    expect(STRIP_MIN_FONT).toBe(12);
  });

  it("limits: both windows with label, percentage, reset time and pace marker", () => {
    const svg = renderStrip(sample("limits"));
    expect(textOf(svg, "vt-label-5h")).toBe("5h");
    expect(textOf(svg, "vt-label-week")).toBe("Week");
    expect(textOf(svg, "vt-pct-5h")).toBe("42");
    expect(textOf(svg, "vt-pct-week")).toBe("18");
    expect(textOf(svg, "vt-reset-5h")).toBe("2h 15m");
    expect(textOf(svg, "vt-reset-week")).toBe("3d 4h");
    expect(svg).toContain('id="vt-pace-5h"');
    expect(svg).toContain('id="vt-pace-week"');
    expect(svg).not.toContain("vt-ahead");
  });

  it("limits: ahead of plan shows the arrow in the level colour", () => {
    const svg = renderStrip(sample("limits-amber-ahead"));
    expect(svg).toMatch(
      /<g id="vt-ahead-glyph-5h" data-glyph="arrowUp"[^>]*><polygon[^>]*fill="#FFB524"/,
    );
  });

  it("limits: notes replace the reset time; 'As of' is a 12 px side text, 'Sign in' a 16 px state word", () => {
    const asOf = renderStrip(sample("limits-as-of"));
    expect(textOf(asOf, "vt-note-5h")).toBe("As of 13:30");
    expect(asOf).toMatch(/<text id="vt-note-5h"[^>]*font-size="12"/);
    // stale data shows no pace marker and no arrow
    expect(asOf).not.toContain("vt-pace");
    const signIn = renderStrip(sample("limits-sign-in"));
    expect(textOf(signIn, "vt-note-week")).toBe("Sign in");
    expect(signIn).toMatch(/<text id="vt-note-week"[^>]*font-size="16" font-weight="700"/);
    expect(textOf(renderStrip(sample("limits-no-window")), "vt-note-5h")).toBe("No window");
    const noData = renderStrip(sample("limits-no-data"));
    expect(textOf(noData, "vt-note-5h")).toBe("No data");
    expect(textOf(noData, "vt-pct-5h")).toBe("–");
  });

  it("extra: amount, limit and bar; notes and inactive states as on the key", () => {
    const svg = renderStrip(sample("extra"));
    expect(textOf(svg, "vt-label")).toBe("Extra");
    expect(textOf(svg, "vt-amount")).toBe("12.40");
    expect(textOf(svg, "vt-limit")).toBe("/ €50.00");
    expect(textOf(svg, "vt-pct")).toBe("25 %");
    expect(svg).toContain('id="vt-bar"');
    const asOf = renderStrip(sample("extra-as-of"));
    expect(textOf(asOf, "vt-note")).toBe("As of 13:00");
    expect(asOf).toMatch(/<text id="vt-note"[^>]*font-size="12"/);
    const off = renderStrip(sample("extra-disabled"));
    expect(textOf(off, "vt-amount")).toBe("off");
    expect(textOf(off, "vt-note")).toBe("Disabled");
    expect(off).not.toContain("vt-bar");
    expect(textOf(renderStrip(sample("extra-sign-in")), "vt-note")).toBe("Sign in");
    expect(textOf(renderStrip(sample("extra-no-limit")), "vt-limit")).toBe("No limit");
  });

  it("status: all ok is one summary; faulty sources are listed with symbol, label and word", () => {
    const ok = renderStrip(sample("status-ok"));
    expect(textOf(ok, "vt-status-summary")).toBe("Sources ok");
    expect(textOf(ok, "vt-status-count")).toBe("4 active");
    const bad = renderStrip(sample("status-bad"));
    expect(textOf(bad, "vt-status-label-WSL")).toBe("WSL");
    expect(textOf(bad, "vt-status-word-WSL")).toBe("down");
    expect(textOf(bad, "vt-status-word-LIM")).toBe("stale");
    expect(bad).not.toContain("vt-status-label-WIN");
    expect(textOf(bad, "vt-status-rest")).toBe("Others ok");
  });

  it("status: expanded lists every source; an alert adds a thick error frame 2 px inside", () => {
    const svg = renderStrip(sample("status-expanded-alert"));
    for (const src of ["WIN", "WSL", "REM", "LIM"])
      expect(textOf(svg, `vt-status-label-${src}`)).toBe(src);
    expect(textOf(svg, "vt-status-word-REM")).toBe("off");
    expect(textOf(svg, "vt-alert")).toBe("Port in use");
    const frame =
      /<rect id="vt-frame" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*stroke-width="([\d.]+)"/.exec(
        svg,
      );
    const [x, y, w, h, sw] = (frame?.slice(1) ?? []).map(Number) as number[];
    const half = (sw ?? 0) / 2;
    expect([(x ?? 0) - half, (y ?? 0) - half]).toEqual([2, 2]);
    expect([(x ?? 0) + (w ?? 0) + half, (y ?? 0) + (h ?? 0) + half]).toEqual([198, 98]);
    expect(renderStrip(sample("status-expanded"))).not.toContain("vt-frame");
  });

  it("forecast: a limit that runs out shows the time, the dashed line and the band in amber", () => {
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

  it("forecast: a limit that lasts reads in ink, its line ends at the reset, no band", () => {
    const svg = renderStrip(sample("forecast-5h-lasts"));
    expect(textOf(svg, "vt-statement")).toBe("Lasts");
    expect(tagOf(svg, "vt-statement")).toContain(`fill="${C.ink}"`);
    expect(tagOf(svg, "vt-ahead-line")).toContain(`x2="188" y2="58.15" stroke="${C.muted}"`);
    expect(svg).not.toContain("vt-out");
  });

  it("forecast: a used up limit has the band from the last reading and no line ahead", () => {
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

  it("forecast: without a speed yet only the curve is drawn", () => {
    const svg = renderStrip(sample("forecast-5h-young"));
    expect(svg).toContain('id="vt-curve"');
    expect(svg).toContain('id="vt-dot"');
    expect(svg).not.toMatch(/vt-statement|vt-note|vt-speed|vt-ahead-line|vt-out/);
  });

  it("forecast: the week drops 'Out' where the statement is too wide, never the time", () => {
    expect(textOf(renderStrip(sample("forecast-week-out")), "vt-statement")).toBe("Mon 08:56");
    const widest = renderStrip(sample("forecast-week-out-widest"));
    expect(textOf(widest, "vt-statement")).toBe("Wed 23:59");
    expect(tagOf(widest, "vt-statement")).toContain(`font-size="18" font-weight="700"`);
    expect(tagOf(widest, "vt-statement")).toContain(`fill="${C.permission}"`);
    expect(textOf(renderStrip(sample("forecast-week-lasts")), "vt-statement")).toBe("Lasts");
  });

  it("forecast: the speed moves to the bottom right when the curve takes the top left", () => {
    for (const name of ["forecast-5h-early-burst", "forecast-5h-early-burst-flat"])
      expect(tagOf(renderStrip(sample(name)), "vt-speed")).toMatch(
        /x="182" y="78"[^>]*text-anchor="end"/,
      );
    expect(textOf(renderStrip(sample("forecast-week-fast")), "vt-speed")).toBe("100 %/day");
    expect(textOf(renderStrip(sample("forecast-week-slow")), "vt-speed")).toBe("&lt;1 %/day");
  });

  it("forecast: a note takes the statement's place, styled as on the limits strip", () => {
    const signIn = renderStrip(sample("forecast-sign-in"));
    expect(textOf(signIn, "vt-note")).toBe("Sign in");
    expect(tagOf(signIn, "vt-note")).toMatch(
      new RegExp(`x="188" y="25"[^>]*font-size="16" font-weight="700" fill="${C.ink}"`),
    );
    const login = renderStrip(sample("forecast-login"));
    expect(textOf(login, "vt-note")).toBe("Login 59m");
    expect(tagOf(login, "vt-note")).toMatch(
      new RegExp(`font-size="16" font-weight="700" fill="${C.permission}"`),
    );
    const asOf = renderStrip(sample("forecast-as-of"));
    expect(textOf(asOf, "vt-note")).toBe("As of 13:30");
    expect(tagOf(asOf, "vt-note")).toContain('font-size="12" font-weight="400"');
    expect(textOf(renderStrip(sample("forecast-new-window")), "vt-note")).toBe("New window");
    for (const svg of [signIn, login, asOf]) expect(svg).not.toContain("vt-statement");
  });

  it("forecast: stale data and 'Sign in' dim the curve and show nothing ahead", () => {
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
    // a login that runs out soon dims nothing
    const login = renderStrip(sample("forecast-login"));
    expect(tagOf(login, "vt-curve")).toContain(`stroke="${C.permission}"`);
    expect(textOf(login, "vt-speed")).toBe("19 %/day");
  });

  it("forecast: without window data there is the label, the note and an empty graph", () => {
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

  it("escapes every text", () => {
    const forecast = renderStrip({
      ...(sample("forecast-5h-out") as ForecastStrip),
      statement: "a<b",
      speed: "<1 %/h",
    });
    expect(forecast).toContain(">a&lt;b</text>");
    expect(forecast).toContain(">&lt;1 %/h</text>");
    expect(renderStrip({ ...(sample("forecast-login") as ForecastStrip), note: "<&>" })).toContain(
      ">&lt;&amp;&gt;</text>",
    );
    const svg = renderStrip({
      kind: "status",
      rows: [{ source: "<&>", health: "missing" }],
      alert: "a<b",
    });
    expect(svg).not.toContain("<&>");
    expect(svg).toContain("&lt;&amp;&gt;");
    expect(svg).toContain("a&lt;b");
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

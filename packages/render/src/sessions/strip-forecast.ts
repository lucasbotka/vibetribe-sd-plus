import { textWidth } from "../metrics";
import { n } from "../svg";
import { C } from "../theme";
import { isLoginNote } from "./labels";
import type { ForecastStrip, GraphPoint } from "./model";
import { LEVEL_COLOR } from "./parts";
import { SS, STRIP, STRIP_SAFE, sized, stripDoc, text } from "./strip-kit";
import { footStyle } from "./strip-usage";

/**
 * One window's forecast in a touch strip segment: label and statement (or the limits strip's
 * note) on top, below a graph of the window from its start to its reset, 0 % at the bottom. The
 * login warning is the one note that sits in the graph, where the speed would be.
 */

const HEAD_Y = 25;
/** least space between the label and the text right of it */
const HEAD_GAP = 8;
const GRAPH = { x: STRIP.m, y: 38, w: STRIP.max - STRIP.m, h: 46 } as const;
const RIGHT = GRAPH.x + GRAPH.w;
const BOTTOM = GRAPH.y + GRAPH.h;
/** The side text (speed or login warning): its inset from the graph's edges and its baselines in the two corners. */
const SPEED = { inset: 6, top: GRAPH.y + 15, bottom: BOTTOM - 6 } as const;
const DOT_R = 3.5;
/** Around the side text the curve stays out: the dot's radius and a little air. */
const CLEAR = 4;

const X = (p: GraphPoint): number => GRAPH.x + GRAPH.w * p.t;
const Y = (p: GraphPoint): number => BOTTOM - (GRAPH.h * p.pct) / 100;
const xy = (p: GraphPoint): string => `${n(X(p))},${n(Y(p))}`;

/**
 * Where the side text of width `textW` goes: the top left of the graph, or the bottom right when
 * `path` (the curve and the line ahead of it) crosses the top left. A path that climbs through
 * the top left is far above the bottom right afterwards.
 */
export function speedCorner(
  path: readonly GraphPoint[],
  textW: number,
): "top-left" | "bottom-right" {
  const left = GRAPH.x + SPEED.inset - CLEAR;
  const right = GRAPH.x + SPEED.inset + textW + CLEAR;
  const top = SPEED.top - SS.side - CLEAR;
  const bottom = SPEED.top + SS.side / 4 + CLEAR;
  const crosses = (a: GraphPoint, b: GraphPoint): boolean => {
    const from = Math.max(left, Math.min(X(a), X(b)));
    const to = Math.min(right, Math.max(X(a), X(b)));
    if (from > to) return false;
    const slope = X(a) === X(b) ? null : (Y(b) - Y(a)) / (X(b) - X(a));
    const ys = slope === null ? [Y(a), Y(b)] : [from, to].map((x) => Y(a) + slope * (x - X(a)));
    return Math.min(...ys) <= bottom && Math.max(...ys) >= top;
  };
  return path.some((p, i) => i > 0 && crosses(path[i - 1] ?? p, p)) ? "bottom-right" : "top-left";
}

function head(m: ForecastStrip): string {
  let out = text("vt-label", STRIP.m, HEAD_Y, m.label, SS.title, 700, C.muted);
  if (m.note && !isLoginNote(m.note)) {
    const room = STRIP.max - STRIP.m - textWidth(m.label, SS.title, 700) - HEAD_GAP;
    const f = footStyle(m.note);
    const t = sized(m.note, room, f.sizes, f.weight);
    out += text("vt-note", STRIP.max, HEAD_Y, t.s, t.size, f.weight, f.fill, "end");
  } else if (m.statement) {
    const fill = m.outFrom === null ? C.ink : C.permission;
    out += text("vt-statement", STRIP.max, HEAD_Y, m.statement, SS.title, 700, fill, "end");
  }
  return out;
}

/** The login warning, or the speed while the graph is not dimmed, in the corner `path` leaves free. */
function side(m: ForecastStrip, dim: boolean, path: readonly GraphPoint[]): string {
  const login = isLoginNote(m.note) ? m.note : null;
  const s = login ?? (dim ? null : m.speed);
  if (!s) return "";
  const weight = login ? 700 : 400;
  const top = speedCorner(path, textWidth(s, SS.side, weight)) === "top-left";
  const x = top ? GRAPH.x + SPEED.inset : RIGHT - SPEED.inset;
  const y = top ? SPEED.top : SPEED.bottom;
  const id = login ? "vt-note" : "vt-speed";
  return text(id, x, y, s, SS.side, weight, login ? C.permission : C.muted, top ? "start" : "end");
}

export function stripForecast(m: ForecastStrip): string {
  const dim = m.stale || m.note === "Sign in";
  const lc = dim ? C.faint : LEVEL_COLOR[m.level];
  const last = m.curve.at(-1);
  let out =
    head(m) +
    `<rect id="vt-graph" x="${GRAPH.x}" y="${GRAPH.y}" width="${GRAPH.w}" height="${GRAPH.h}" rx="3" fill="${C.track}" opacity="0.55"/>`;
  if (!last) return stripDoc(out + side(m, dim, []));

  const outX = dim || m.outFrom === null ? null : n(GRAPH.x + GRAPH.w * m.outFrom);
  if (outX !== null && outX < RIGHT)
    out += `<rect id="vt-out" x="${outX}" y="${GRAPH.y}" width="${n(RIGHT - outX)}" height="${GRAPH.h}" fill="${C.permission}" opacity="0.22"/>`;
  const points = m.curve.map(xy).join(" ");
  out +=
    `<polygon id="vt-area" points="${points} ${n(X(last))},${BOTTOM} ${GRAPH.x},${BOTTOM}" fill="${lc}" opacity="0.22"/>` +
    `<polyline id="vt-curve" points="${points}" fill="none" stroke="${lc}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  const end = dim ? null : m.end;
  if (end)
    out += `<line id="vt-ahead-line" x1="${n(X(last))}" y1="${n(Y(last))}" x2="${n(X(end))}" y2="${n(Y(end))}" stroke="${m.outFrom === null ? C.muted : C.permission}" stroke-width="2" stroke-dasharray="4 3"/>`;
  const dotX = Math.min(STRIP_SAFE.maxX - DOT_R, Math.max(STRIP_SAFE.minX + DOT_R, X(last)));
  out += `<circle id="vt-dot" cx="${n(dotX)}" cy="${n(Y(last))}" r="${DOT_R}" fill="${dim ? C.muted : C.ink}"/>`;
  return stripDoc(out + side(m, dim, end ? [...m.curve, end] : m.curve));
}

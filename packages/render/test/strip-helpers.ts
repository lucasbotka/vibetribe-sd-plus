import { STRIP_SAMPLES } from "../scripts/strip-samples";
import type { StripTile } from "../src/sessions/model";

/** The text content of the `<text>` with this id. */
export const textOf = (svg: string, id: string): string | undefined =>
  new RegExp(`<text id="${id}"[^>]*>([^<]*)</text>`).exec(svg)?.[1];

/** The opening tag of the element with this id. */
export const tagOf = (svg: string, id: string): string | undefined =>
  new RegExp(`<[a-z]+ id="${id}"[^>]*>`).exec(svg)?.[0];

export const sample = (name: string): StripTile => {
  const found = STRIP_SAMPLES.find(([n]) => n === name);
  if (!found) throw new Error(`no sample ${name}`);
  return found[1];
};

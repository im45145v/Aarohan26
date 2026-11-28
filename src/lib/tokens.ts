import { readFileSync } from "node:fs";
import path from "node:path";

/** Reads a colour token from globals.css so the manifest and viewport never duplicate it. */
export function readColorToken(name: string): string {
  const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{3,8})\\s*;`));
  if (!match) throw new Error(`Token --${name} not found in globals.css`);
  return match[1];
}

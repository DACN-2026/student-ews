import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const read = (file: string) => fs.readFileSync(file, "utf8");
const themeColor = (name: string) => read("app/globals.css").match(new RegExp(`--${name}: (#[0-9a-fA-F]{6});`))![1];

/** WCAG relative luminance. */
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(channel => channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

test("the main green is readable as text and under white text", () => {
  const primary = themeColor("color-primary");
  for (const background of ["#FFFFFF", themeColor("color-primary-light"), themeColor("color-bg")]) {
    assert.ok(contrast(primary, background) >= 4.5, `${primary} on ${background}: ${contrast(primary, background).toFixed(2)}`);
  }
});

test("no screen puts dark text on the green or mixes in the old light shades", () => {
  const files = ["app", "components"].flatMap(folder => (fs.readdirSync(folder, { recursive: true }) as string[])
    .filter(name => name.endsWith(".tsx")).map(name => path.join(folder, name)));
  for (const file of files) {
    const source = read(file);
    assert.doesNotMatch(source, /#90C63B|#81b234/i, file);
    assert.doesNotMatch(source, /bg-\[var\(--color-primary\)\][^"`]*text-slate-950/, file);
    assert.doesNotMatch(source, /from-\[var\(--color-primary\)\] to-lime-[45]00/, file);
  }
});

// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8");

/** TDD "Colour tokens" table, verbatim. */
const TDD_COLOURS = {
  rail: ["#F1EEE6", "#0A0908"],
  bg: ["#F8F6F1", "#0F0E0C"],
  surface: ["#FFFFFF", "#1B1916"],
  band: ["#F4F1EA", "#24211D"],
  ink: ["#1B1A17", "#F4F0E7"],
  "ink-muted": ["#645F55", "#ABA497"],
  line: ["#E5E0D5", "#322E28"],
  "line-strong": ["#CBC4B5", "#4D483F"],
  accent: ["#0D5C63", "#83CBC6"],
  pass: ["#17704A", "#6FCF9A"],
  warn: ["#855000", "#E9B25C"],
  critical: ["#B03A20", "#FF8A70"],
} as const;

type Vars = Record<string, string>;

function parse(body: string): Vars {
  const vars: Vars = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    if (name && value) vars[name] = value.trim();
  }
  return vars;
}

/** Variables declared in the first block whose selector ends with `selector`. */
function block(selector: string): Vars {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no block for ${selector}`);
  return parse(css.slice(start, css.indexOf("}", start)));
}

const light = block(`[data-theme="light"]`);
const dark = block(`[data-theme="dark"]`);
const systemDark = block(`:root:not([data-theme="light"])`);
/** The unthemed :root block (space, shape, motion) is the last one. */
const root = parse(css.slice(css.lastIndexOf(":root {"), css.indexOf("}", css.lastIndexOf(":root {"))));

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `amount` of `a` over `b`. */
function mix(a: string, b: string, amount: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(a, i) * amount + at(b, i) * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
}

describe("colour tokens", () => {
  it.each(Object.entries(TDD_COLOURS))("%s matches the TDD in both themes", (token, [l, d]) => {
    expect(light[token]?.toUpperCase()).toBe(l);
    expect(dark[token]?.toUpperCase()).toBe(d);
  });

  it("system-dark block is identical to [data-theme=dark]", () => {
    expect(systemDark).toEqual(dark);
  });

  it("light and dark define the same set of variables", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  // WCAG 2.2 AA: 4.5:1 for body text. Every foreground token is used as text somewhere.
  for (const [name, theme] of [["light", light], ["dark", dark]] as const) {
    for (const fg of ["ink", "ink-muted", "accent", "pass", "warn", "critical"]) {
      for (const bgToken of ["rail", "bg", "surface", "band"]) {
        it(`${name}: ${fg} on ${bgToken} meets 4.5:1`, () => {
          expect(contrast(theme[fg] ?? "", theme[bgToken] ?? "")).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
    // Badges: a state's word on a tint of its own colour.
    it.each(["accent", "pass", "warn", "critical"])(`${name}: %s on its own tint meets 4.5:1`, (tone) => {
      expect(contrast(theme[tone] ?? "", mix(theme[tone] ?? "", theme.surface ?? "", 0.12))).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: the primary button's label meets 4.5:1`, () => {
      expect(contrast(theme.bg ?? "", theme.ink ?? "")).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: on-accent on accent meets 4.5:1`, () => {
      expect(contrast(theme["on-accent"] ?? "", theme.accent ?? "")).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("touchstone", () => {
  it.each(["on-stone", "on-stone-muted", "metal"])("%s on stone meets 4.5:1", (token) => {
    expect(contrast(root[token] ?? "", root.stone ?? "")).toBeGreaterThanOrEqual(4.5);
  });
});

/** The proof pane is dark in both themes, so it uses the dark theme's text colours. */
describe("proof pane", () => {
  it.each(["ink", "ink-muted", "accent", "pass", "warn", "critical"])("dark %s on stone meets 4.5:1", (token) => {
    expect(contrast(dark[token] ?? "", root.stone ?? "")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("silver plate", () => {
  it.each(["plate", "plate-low"])("text on %s meets 4.5:1", (token) => {
    expect(contrast(root["on-plate"] ?? "", root[token] ?? "")).toBeGreaterThanOrEqual(4.5);
  });
});

describe("scale tokens", () => {
  it("spacing sits on a 4px grid", () => {
    const spaces = Object.entries(root).filter(([k]) => k.startsWith("space-"));
    expect(spaces.length).toBeGreaterThan(5);
    for (const [, value] of spaces) expect(parseInt(value, 10) % 4).toBe(0);
  });

  it("radii are 8 / 12 / 999", () => {
    expect([root["shape-control"], root["shape-card"], root["shape-pill"]]).toEqual(["8px", "12px", "999px"]);
  });

  it("motion tokens match the TDD", () => {
    expect(root["motion-instant-duration"]).toBe("80ms");
    expect(root["motion-instant-easing"]).toBe("ease-out");
    expect(root["motion-quick-duration"]).toBe("160ms");
    expect(root["motion-quick-easing"]).toBe("cubic-bezier(0.2, 0, 0, 1)");
    expect(root["motion-settle-duration"]).toBe("320ms");
    expect(root["motion-settle-easing"]).toMatch(/^linear\(0, .*, 1\)$/);
    expect(root["motion-reduced-duration"]).toBe("120ms");
  });
});

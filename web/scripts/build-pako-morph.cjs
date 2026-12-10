/* eslint-disable @typescript-eslint/no-require-imports */
/*
 * Regenerates src/components/pakoMorph.ts, the matched outlines for the
 * intro's Pako-to-P morph. Run it again if Pako's drawing, the logo's beak or
 * tail, or the font changes. It needs a few tools that the app does not, so
 * install them somewhere outside the project first:
 *
 *   npm install fontkit flubber svg-path-properties
 *   node scripts/build-pako-morph.cjs <Bricolage latin .woff2> <rings.json> src/components/pakoMorph.ts
 *
 * The .woff2 is the Bricolage Grotesque latin file next/font puts in .next/static/media.
 */
// Units: 1000 = 1em, origin at the top-left of the P's 1em line box.
const fontkit = require('fontkit');
const flubber = require('flubber');
const { svgPathProperties } = require('svg-path-properties');
const fs = require('fs');

const BASELINE = 830; // px from top of a line-height:1 box, in u (asc .93, desc .27)

function sample(d, tf, step = 3) {
  const props = new svgPathProperties(d);
  const len = props.getTotalLength();
  const n = Math.max(12, Math.ceil(len / step));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const p = props.getPointAtLength((i / n) * len);
    pts.push(tf(p.x, p.y));
  }
  return pts;
}
const circle = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const area = (pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length]; a += x1*y2-x2*y1; } return a/2; };

// Pako: 40-unit box placed at left -0.2em, top 0.05em, 1em wide.
const bird = (x, y) => [-200 + x * 25, 50 + y * 25];
// Bird samples in its own units (step 0.25 units ~ 6u)
const B = (d) => sample(d, bird, 0.2);
const pako = {
  tail: B('M12.5 25.5 6.2 33.6l2.3.3 2-2.6-.6 3.9 2.4-.7 2.5-6.6Z'),
  body: B('M22.6 14.6c3.6 2.4 3.3 8.8-1.2 12.1-3 2.2-7 2.6-9.6 1.3 1.4-4.6 5.2-11.6 10.8-13.4Z'),
  wing: B('M21.4 17.2c-3.6 3.4-8.4 9-12.2 13.6 4.6-2.4 9.4-6.4 13-11.2Z'),
  head: B(circle(24.6, 12.6, 4.3)),
  beak: B('M28.2 11.3 39.4 9.6v.7l-11 3.1Z'),
  eye: B(circle(25.9, 11.6, 0.8)),
};

// The P glyph at weight 700.
const font = fontkit.openSync(process.argv[2]).getVariation({ wght: 700 });
const glyph = font.glyphForCodePoint(80);
const pd = glyph.path.toSVG();
const rings = flubber.splitPathString(pd).map((d) => sample(d, (x, y) => [x, BASELINE - y], 4));
rings.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
const [pOuter, pCounter] = rings;
console.error('P rings', rings.length, 'advance', glyph.advanceWidth, 'bbox', JSON.stringify(glyph.bbox));

// Logo beak and tail, as placed in Logo.tsx.
const logoBeak = sample('M0 0 40 16.5 39.4 17.6 0 12Z', (x, y) => [480 + x * 8, 305 + y * 8], 0.4);
const k = 6.81;
const logoTail = sample(
  'M9 0H30V6C29 18 20 26 8 31-1 34.5-7 36.5-14 39-8 34-4 30-2 26.5-7 27.5-11 27-14 25.5-4 21 6 13 9 0Z',
  (x, y) => [-83.6 + (x + 14) * k, 789 + y * k], 0.5);

const opts = { string: false, maxSegmentLength: 9 };
const pairs = [];
const add = (kind, interp) => pairs.push({ kind, from: interp(0), to: interp(1) });

add('beak', flubber.interpolate(pako.beak, logoBeak, opts));
add('ink', flubber.interpolate(pako.tail, logoTail, opts));
for (const i of flubber.combine([pako.wing, pako.body, pako.head], pOuter, { ...opts, single: false })) add('ink', i);
add('gap', flubber.interpolate(pako.eye, pCounter, opts));

const r1 = (pts) => pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
const out = pairs.map((p) => ({ kind: p.kind, from: r1(p.from), to: r1(p.to) }));
console.error(out.map((p) => `${p.kind}:${p.from.length}/${p.to.length}`).join(' '));
fs.writeFileSync(process.argv[3], JSON.stringify(out));
// Also write the TS module: flat [x0, y0, x1, y1, ...] arrays.
const flat = (pts) => pts.flat();
const ts = `/*
 * Generated: matched outlines for the intro's Pako-to-P morph.
 * Units: 1000 = 1em, origin at the top-left of the P's line-height:1 box.
 * Each part pairs a piece of Pako (from) with a piece of the logo (to), with
 * the same number of points in the same order, so a morph is a straight
 * point-by-point blend. Pako's body, head and wing become the P; his eye
 * grows into the P's hole ("gap", drawn in the background colour); his beak
 * and tail become the logo's beak and tail. The P outline is Bricolage
 * Grotesque at weight 700.
 */
export type MorphPart = { kind: "ink" | "beak" | "gap"; from: number[]; to: number[] };

export const PAKO_TO_P: MorphPart[] = [
${out.map((p) => `  { kind: "${p.kind}", from: [${flat(p.from).join(",")}], to: [${flat(p.to).join(",")}] },`).join("\n")}
];
`;
fs.writeFileSync(process.argv[4], ts);

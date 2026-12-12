/*
 * The share story as a real image, 1080 × 1920, drawn from the preview on
 * screen: whatever the preview shows (its paper, words, link and logo, where
 * they sit and how they wrap) is measured and painted onto a canvas, larger.
 * No app or server needed: it downloads straight from the page.
 */

export const STORY_W = 1080;
export const STORY_H = 1920;
const RATIO = 9 / 16;

/** A photo behind the story, and the part of it that shows. */
export type StoryPhoto = {
  url: string;
  w: number;
  h: number;
  /** Where the crop sits across the spare width / height, 0 to 1. */
  fx: number;
  fy: number;
  /** 1 = as large a 9:16 piece as the photo allows; more = closer in. */
  zoom: number;
};

/** Close enough to 9:16 to need no cropping. */
export const fitsStory = (w: number, h: number) => Math.abs(w / h - RATIO) < 0.01;

/** The part of the photo that fills the story. */
export function cropOf({ w, h, fx, fy, zoom }: StoryPhoto) {
  let cw = w / h > RATIO ? h * RATIO : w;
  let ch = cw / RATIO;
  cw /= zoom;
  ch /= zoom;
  return { x: (w - cw) * fx, y: (h - ch) * fy, w: cw, h: ch };
}

/** The photo as CSS for a box of this size, matching cropOf exactly. */
export function photoStyle(p: StoryPhoto, boxW: number, boxH: number) {
  const s = Math.max(boxW / p.w, boxH / p.h) * p.zoom;
  return {
    backgroundImage: `url(${p.url})`,
    backgroundSize: `${p.w * s}px ${p.h * s}px`,
    backgroundPosition: `${p.fx * 100}% ${p.fy * 100}%`,
  };
}

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

type Turn = { angle: number; cx: number; cy: number } | null;
type Op = { z: number; turn: Turn; alpha: number } & (
  | { kind: "box"; x: number; y: number; w: number; h: number; r: number; fill: string; shadow: boolean }
  | { kind: "gradient"; x: number; y: number; w: number; h: number; angle: number; stops: [string, string] }
  | { kind: "pin"; cx: number; cy: number; r: number }
  | { kind: "text"; x: number; y: number; text: string; font: string; color: string; spacing: number }
  | { kind: "svg"; x: number; y: number; w: number; h: number; src: string }
);

const visible = (c: string) => c !== "transparent" && !/rgba?\([^)]*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c);

/** Paint the story preview, `story`, as a 1080 × 1920 PNG. */
export async function storyImage(story: HTMLElement, photo: StoryPhoto | null): Promise<Blob> {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = STORY_W;
  canvas.height = STORY_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");

  // Measure with every tilt taken off, then put the tilts back when painting.
  const tilted = [...story.querySelectorAll<HTMLElement>("*")]
    .map((el) => ({ el, rotate: getComputedStyle(el).rotate }))
    .filter((t) => t.rotate && t.rotate !== "none" && parseFloat(t.rotate) !== 0);
  tilted.forEach((t) => (t.el.style.rotate = "0deg"));
  const box = story.getBoundingClientRect();
  const k = STORY_W / box.width;
  const ops: Op[] = [];
  try {
    collect(story, box, k, ops, tilted);
  } finally {
    tilted.forEach((t) => (t.el.style.rotate = ""));
  }

  // The background: the photo, cropped; or the wall's dots.
  const base = getComputedStyle(story);
  ctx.fillStyle = base.backgroundColor;
  ctx.fillRect(0, 0, STORY_W, STORY_H);
  if (photo) {
    const img = await load(photo.url);
    const c = cropOf(photo);
    ctx.drawImage(img, c.x, c.y, c.w, c.h, 0, 0, STORY_W, STORY_H);
  } else if (!story.classList.contains("is-photo")) {
    const step = parseFloat(base.backgroundSize) * k || 16 * k;
    ctx.fillStyle = "rgba(22, 19, 15, 0.28)";
    for (let y = step / 2; y < STORY_H; y += step)
      for (let x = step / 2; x < STORY_W; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.4 * k, 0, Math.PI * 2);
        ctx.fill();
      }
  }

  const images = new Map<string, HTMLImageElement>();
  for (const op of ops) if (op.kind === "svg") images.set(op.src, await load(op.src));

  // Things in front (the P of the logo over its beak) last.
  ops.sort((a, b) => a.z - b.z);
  for (const op of ops) {
    ctx.save();
    ctx.globalAlpha = op.alpha;
    if (op.turn) {
      ctx.translate(op.turn.cx, op.turn.cy);
      ctx.rotate((op.turn.angle * Math.PI) / 180);
      ctx.translate(-op.turn.cx, -op.turn.cy);
    }
    if (op.kind === "box") {
      if (op.shadow) {
        ctx.shadowColor = "rgba(22, 19, 15, 0.35)";
        ctx.shadowBlur = 14 * k;
        ctx.shadowOffsetY = 5 * k;
      }
      ctx.fillStyle = op.fill;
      ctx.beginPath();
      ctx.roundRect(op.x, op.y, op.w, op.h, op.r);
      ctx.fill();
    } else if (op.kind === "gradient") {
      const a = (op.angle * Math.PI) / 180;
      const dx = Math.sin(a);
      const dy = -Math.cos(a);
      const half = (Math.abs(op.w * dx) + Math.abs(op.h * dy)) / 2;
      const cx = op.x + op.w / 2;
      const cy = op.y + op.h / 2;
      const g = ctx.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
      g.addColorStop(0, op.stops[0]);
      g.addColorStop(1, op.stops[1]);
      ctx.fillStyle = g;
      ctx.fillRect(op.x, op.y, op.w, op.h);
    } else if (op.kind === "pin") {
      const g = ctx.createRadialGradient(op.cx - op.r * 0.3, op.cy - op.r * 0.4, 0, op.cx, op.cy, op.r);
      g.addColorStop(0, "#e98a5c");
      g.addColorStop(0.55, "#b8562a");
      g.addColorStop(1, "#6e2a0e");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, op.r, 0, Math.PI * 2);
      ctx.fill();
    } else if (op.kind === "text") {
      ctx.font = op.font;
      ctx.fillStyle = op.color;
      ctx.textBaseline = "middle";
      ctx.letterSpacing = `${op.spacing}px`;
      ctx.fillText(op.text, op.x, op.y);
    } else {
      const img = images.get(op.src);
      if (img) ctx.drawImage(img, op.x, op.y, op.w, op.h);
    }
    ctx.restore();
  }

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/png"));
}

/** Walk the preview, noting what to paint, in story px × k. */
function collect(story: HTMLElement, box: DOMRect, k: number, ops: Op[], tilted: { el: HTMLElement; rotate: string }[]) {
  const at = (r: DOMRect) => ({ x: (r.left - box.left) * k, y: (r.top - box.top) * k, w: r.width * k, h: r.height * k });
  const turnOf = (el: Element): Turn => {
    const t = tilted.find((t) => t.el === el || t.el.contains(el));
    if (!t) return null;
    const r = at(t.el.getBoundingClientRect());
    return { angle: parseFloat(t.rotate), cx: r.x + r.w / 2, cy: r.y + r.h / 2 };
  };
  const alphaOf = (el: Element) => {
    let a = 1;
    for (let e: Element | null = el; e && e !== story.parentElement; e = e.parentElement) a *= parseFloat(getComputedStyle(e).opacity) || 0;
    return a;
  };
  const zOf = (el: Element) => {
    for (let e: Element | null = el; e && e !== story; e = e.parentElement) {
      const z = parseInt(getComputedStyle(e).zIndex);
      if (!Number.isNaN(z)) return z;
    }
    return 0;
  };

  const walk = (el: Element) => {
    if (el.closest("[data-export=skip]")) return;
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return;
    const base = { z: zOf(el), turn: turnOf(el), alpha: alphaOf(el) };

    if (el instanceof SVGSVGElement) {
      ops.push({ kind: "svg", ...base, ...at(el.getBoundingClientRect()), src: svgSource(el) });
      return;
    }
    if (el !== story) {
      const r = at(el.getBoundingClientRect());
      if (visible(s.backgroundColor))
        ops.push({ kind: "box", ...base, ...r, r: (parseFloat(s.borderTopLeftRadius) || 0) * k, fill: s.backgroundColor, shadow: el.classList.contains("story-note") });
      // A two-colour linear gradient (no angle given is 180deg, top to bottom).
      const grad = s.backgroundImage.match(/linear-gradient\((?:(\d+)deg,\s*)?(rgba?\([^)]*\)|#\w+)[^,]*,\s*(rgba?\([^)]*\)|#\w+)/);
      if (grad) ops.push({ kind: "gradient", ...base, ...r, angle: grad[1] ? +grad[1] : 180, stops: [grad[2], grad[3]] });
      // A note's pin (its ::before).
      if (el.classList.contains("story-note")) {
        const p = getComputedStyle(el, "::before");
        const size = parseFloat(p.width) * k;
        ops.push({ kind: "pin", ...base, cx: r.x + r.w / 2, cy: r.y + parseFloat(p.top) * k + size / 2, r: size / 2 });
      }
    }
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) lines(child as Text, s, base);
      else if (child instanceof Element) walk(child);
    }
  };

  /** A run of text, one paint per line, as the browser wrapped it. */
  const lines = (node: Text, s: CSSStyleDeclaration, base: { z: number; turn: Turn; alpha: number }) => {
    const text = node.data;
    const range = document.createRange();
    const rows: { top: number; bottom: number; left: number; start: number; end: number }[] = [];
    for (const m of text.matchAll(/\S+/g)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      if (!r.width) continue;
      const row = rows.find((w) => Math.abs(w.top - r.top) < r.height / 2);
      if (row) {
        row.end = m.index + m[0].length;
        row.left = Math.min(row.left, r.left);
      } else rows.push({ top: r.top, bottom: r.bottom, left: r.left, start: m.index, end: m.index + m[0].length });
    }
    const size = parseFloat(s.fontSize) * k;
    const spacing = s.letterSpacing === "normal" ? 0 : parseFloat(s.letterSpacing) * k;
    const font = `${s.fontStyle} ${s.fontWeight} ${size}px ${s.fontFamily}`;
    for (const row of rows) {
      let t = text.slice(row.start, row.end).replace(/\s+/g, " ");
      if (s.textTransform === "uppercase") t = t.toUpperCase();
      ops.push({ kind: "text", ...base, x: (row.left - box.left) * k, y: ((row.top + row.bottom) / 2 - box.top) * k, text: t, font, color: s.color, spacing });
    }
  };

  walk(story);
}

/** An inline SVG as an image, its colours (currentColor, CSS variables) resolved. */
function svgSource(svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll("*")];
  const to = [copy, ...copy.querySelectorAll("*")];
  from.forEach((el, i) => {
    const s = getComputedStyle(el);
    const t = to[i] as SVGElement;
    if (s.fill && s.fill !== "none") t.setAttribute("fill", s.fill);
    if (s.stroke && s.stroke !== "none") t.setAttribute("stroke", s.stroke);
  });
  const r = svg.getBoundingClientRect();
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", String(r.width * 4));
  copy.setAttribute("height", String(r.height * 4));
  copy.removeAttribute("class");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
}

/** Hand the image to the browser as a download. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

import { download } from "./storyImage";

/*
 * A snapshot of a whole wall, to share how it's going: 1080 × 1350, laid out
 * like a page of the site. The Pinnly wordmark (Pako's P, beak and tail) and a
 * date stamp on top; whose wall it is on a taped strip; the wall itself on a
 * sheet of paper taped to the board, every note where it's pinned; three
 * sticky notes with the counts; and the link, as an ember pill.
 * The wall is drawn from what's on screen: each note measured where it sits,
 * at its own size, colours and words.
 */

const W = 1080;
const H = 1350;
const WALL = 1200;

/** The sheet the wall is drawn on. */
const SHEET = { x: 64, y: 290, w: W - 128, h: 740 };

type Info = {
  /** The wall's canvas, its origin the middle of the photo. */
  canvas: HTMLElement;
  zoom: number;
  squares: { gx: number; gy: number }[];
  name: string;
  username: string;
  plus: boolean;
  noteCount: number;
  /** A topic being looked at, if any; noteCount is then its notes. */
  topic?: string | null;
};

const load = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Words wrapped to a width, as lines. */
function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/* Pako's P, as Logo.tsx draws it: the beak (with a gap of background round
   it, over the i) and the tail, both in em, from the P's top-left corner.
   Made when first drawn: there is no Path2D on the server. */
const BEAK = "M0 0 40 16.5 39.4 17.6 0 12Z";
const TAIL = "M9 0H30V6C29 18 20 26 8 31-1 34.5-7 36.5-14 39-8 34-4 30-2 26.5-7 27.5-11 27-14 25.5-4 21 6 13 9 0Z";

/** The Pinnly wordmark, its baseline at y; returns its width. */
function logo(g: CanvasRenderingContext2D, x: number, y: number, size: number, font: string, color: string, gap: string, align: "left" | "center" = "left") {
  g.save();
  g.font = `700 ${size}px ${font}`;
  g.letterSpacing = `${-0.025 * size}px`;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const pw = g.measureText("P").width;
  const width = pw + g.measureText("innly").width;
  const left = align === "center" ? x - width / 2 : x;
  // The P's box is 1em tall (leading-none); its baseline sits where the font puts it in that box.
  const m = g.measureText("P");
  const asc = m.fontBoundingBoxAscent;
  const desc = m.fontBoundingBoxDescent;
  const top = y - ((size - (asc + desc)) / 2 + asc);
  g.fillStyle = color;
  g.fillText("innly", left + pw, y);
  // Beak: 0.32em × 0.144em at (0.48em, 0.305em); its gap is a 7-unit stroke under the fill.
  g.save();
  g.translate(left + 0.48 * size, top + 0.305 * size);
  g.scale((0.32 * size) / 40, (0.144 * size) / 18);
  g.lineJoin = "round";
  g.lineWidth = 7;
  g.strokeStyle = gap;
  const beak = new Path2D(BEAK);
  g.stroke(beak);
  g.fill(beak);
  g.restore();
  // Tail: 0.2996em × 0.2724em at (-0.0836em, 0.789em), its view box starting at x = -14.
  g.save();
  g.translate(left - 0.0836 * size, top + 0.789 * size);
  g.scale((0.2996 * size) / 44, (0.2724 * size) / 40);
  g.translate(14, 0);
  g.fill(new Path2D(TAIL));
  g.restore();
  g.fillText("P", left, y);
  g.restore();
  return width;
}

export async function snapshotWall({ canvas, zoom, squares, name, username, plus, noteCount, topic }: Info) {
  await document.fonts.ready;
  const origin = canvas.getBoundingClientRect();
  /** Where an element's middle is, in wall px. */
  const mid = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { x: ((r.left + r.right) / 2 - origin.left) / zoom, y: ((r.top + r.bottom) / 2 - origin.top) / zoom };
  };
  const css = (el: Element) => getComputedStyle(el);
  const root = css(document.documentElement);
  const v = (name: string, or: string) => root.getPropertyValue(name).trim() || or;
  const cream = v("--color-cream", "#f2ebdc");
  const creamDeep = v("--color-cream-deep", "#e9e0cc");
  const ink = v("--color-ink", "#16130f");
  const soft = v("--color-ink-soft", "#5c564c");
  const ember = v("--color-ember", "#a9441a");
  const onEmber = v("--color-on-ember", "#f7f1e6");
  const display = css(document.querySelector(".mywall-handle") ?? document.body).fontFamily;
  const mono = css(document.querySelector(".mywall-edge-tag") ?? document.body).fontFamily;
  const sans = css(document.body).fontFamily;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return;

  const shadow = (blur = 18, y = 8, a = 0.32) => {
    g.shadowColor = `rgb(22 19 15 / ${a})`;
    g.shadowBlur = blur;
    g.shadowOffsetY = y;
  };
  const flat = () => {
    g.shadowColor = "transparent";
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
  };
  /** A piece of masking tape, centred at x, y. */
  const tape = (x: number, y: number, w: number, h: number, deg: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(rad(deg));
    g.fillStyle = "rgb(233 196 120 / 0.72)";
    g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();
  };
  /** A push pin, its head at x, y. */
  const pin = (x: number, y: number, r: number) => {
    const grad = g.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
    grad.addColorStop(0, "#e98a5c");
    grad.addColorStop(0.55, ember);
    grad.addColorStop(1, "#6e2a0e");
    shadow(4, 2, 0.4);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = grad;
    g.fill();
    flat();
  };

  // The board: cream, dotted all over, a little darker at the edges.
  g.fillStyle = creamDeep;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "rgb(22 19 15 / 0.12)";
  for (let y = 14; y < H; y += 28) for (let x = 14; x < W; x += 28) g.fillRect(x - 1.5, y - 1.5, 3, 3);
  const edge = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8);
  edge.addColorStop(0, "rgb(22 19 15 / 0)");
  edge.addColorStop(1, "rgb(22 19 15 / 0.16)");
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);

  // Top: the wordmark, and a date stamp.
  logo(g, 64, 112, 64, display, ink, creamDeep);
  const date = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }).toUpperCase();
  g.save();
  g.translate(W - 170, 86);
  g.rotate(rad(-7));
  g.strokeStyle = ember;
  g.fillStyle = ember;
  g.globalAlpha = 0.85;
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(-112, -34, 224, 68, 10);
  g.stroke();
  g.font = `600 13px ${mono}`;
  g.textAlign = "center";
  g.letterSpacing = "3px";
  g.fillText("PINNED AS OF", 0, -8);
  g.font = `700 20px ${mono}`;
  g.letterSpacing = "1px";
  g.fillText(date, 0, 20);
  g.restore();

  // Whose wall, on a taped strip, like the landing page's headline.
  const first = name.split(" ")[0] || `@${username}`;
  g.save();
  g.translate(W / 2, 205);
  g.rotate(rad(-1.5));
  g.font = `700 50px ${display}`;
  g.letterSpacing = "-1px";
  const title = `${first}'s wall`;
  const tw = g.measureText(title).width + 64;
  shadow(16, 7, 0.3);
  g.fillStyle = "#fbf8f1";
  g.fillRect(-tw / 2, -40, tw, 82);
  flat();
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(title, 0, 2);
  g.restore();
  tape(W / 2 - tw / 2 - 4, 168, 70, 26, -28);
  tape(W / 2 + tw / 2 + 2, 160, 70, 26, 25);
  g.font = `500 17px ${mono}`;
  g.letterSpacing = "2px";
  g.fillStyle = soft;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.fillText(`@${username.toUpperCase()}${plus ? " · WALL+" : " · FREE WALL"}${topic ? ` · ${topic.toUpperCase()}` : ""}`, W / 2, 272);
  g.letterSpacing = "0px";

  // The sheet, taped to the board, with the wall on it.
  g.save();
  g.translate(SHEET.x + SHEET.w / 2, SHEET.y + SHEET.h / 2);
  g.rotate(rad(0.6));
  g.translate(-SHEET.w / 2, -SHEET.h / 2);
  shadow(30, 14, 0.35);
  g.fillStyle = cream;
  g.fillRect(0, 0, SHEET.w, SHEET.h);
  flat();
  g.beginPath();
  g.rect(0, 0, SHEET.w, SHEET.h);
  g.clip();

  const xs = squares.map((q) => q.gx * WALL);
  const ys = squares.map((q) => q.gy * WALL);
  const box = { left: Math.min(...xs) - WALL / 2, right: Math.max(...xs) + WALL / 2, top: Math.min(...ys) - WALL / 2, bottom: Math.max(...ys) + WALL / 2 };
  const pad = 30;
  const s = Math.min((SHEET.w - pad * 2) / (box.right - box.left), (SHEET.h - pad * 2) / (box.bottom - box.top));
  const ox = SHEET.w / 2 - ((box.left + box.right) / 2) * s;
  const oy = SHEET.h / 2 - ((box.top + box.bottom) / 2) * s;
  const at = (x: number, y: number) => ({ x: ox + x * s, y: oy + y * s });

  // Dots on the sheet; past the wall, shaded.
  g.fillStyle = "rgb(22 19 15 / 0.14)";
  const step = 26 * s * 1.6;
  for (let y = step / 2; y < SHEET.h; y += step) for (let x = step / 2; x < SHEET.w; x += step) g.fillRect(x - 1, y - 1, 2, 2);
  g.beginPath();
  g.rect(0, 0, SHEET.w, SHEET.h);
  for (const q of squares) {
    const p = at(q.gx * WALL - WALL / 2, q.gy * WALL - WALL / 2);
    g.rect(p.x, p.y, WALL * s, WALL * s);
  }
  g.fillStyle = "rgb(22 19 15 / 0.1)";
  g.fill("evenodd");
  // Only the outer edges: no line where two squares meet.
  const has = (gx: number, gy: number) => squares.some((q) => q.gx === gx && q.gy === gy);
  const side = WALL * s;
  g.setLineDash([9, 7]);
  g.lineWidth = 2.2;
  g.strokeStyle = "rgb(169 68 26 / 0.55)";
  for (const q of squares) {
    const p = at(q.gx * WALL - WALL / 2, q.gy * WALL - WALL / 2);
    const edges: [number, number, number, number, boolean][] = [
      [p.x, p.y, p.x + side, p.y, !has(q.gx, q.gy - 1)],
      [p.x, p.y + side, p.x + side, p.y + side, !has(q.gx, q.gy + 1)],
      [p.x, p.y, p.x, p.y + side, !has(q.gx - 1, q.gy)],
      [p.x + side, p.y, p.x + side, p.y + side, !has(q.gx + 1, q.gy)],
    ];
    for (const [x1, y1, x2, y2, outer] of edges) {
      if (!outer) continue;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
  }
  g.setLineDash([]);

  // The photo in the middle, as a polaroid.
  const photo = canvas.querySelector<HTMLElement>(".mywall-photo");
  if (photo) {
    const m = mid(photo);
    const w = photo.offsetWidth;
    const h = photo.offsetHeight;
    const p = at(m.x, m.y);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(rad(-1.5));
    g.scale(s, s);
    shadow(14 / s, 6 / s, 0.35);
    g.fillStyle = "#fbf8f1";
    g.fillRect(-w / 2, -h / 2, w, h);
    flat();
    const frame = photo.querySelector<HTMLElement>(".mywall-photo-img");
    if (frame) {
      const fw = frame.offsetWidth;
      const fh = frame.offsetHeight;
      const fx = -fw / 2;
      const fy = -h / 2 + frame.offsetTop;
      const img = frame.querySelector("img");
      if (img?.src) {
        const pic = await load(img.src).catch(() => null);
        if (pic) {
          const k = Math.max(fw / pic.naturalWidth, fh / pic.naturalHeight);
          const sw = fw / k;
          const sh = fh / k;
          g.drawImage(pic, (pic.naturalWidth - sw) / 2, (pic.naturalHeight - sh) / 2, sw, sh, fx, fy, fw, fh);
        }
      } else {
        g.fillStyle = css(frame).backgroundColor;
        g.fillRect(fx, fy, fw, fh);
        g.fillStyle = css(frame).color;
        g.font = `700 ${Math.round(fh * 0.42)}px ${display}`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(frame.textContent?.trim().charAt(0) ?? "", 0, fy + fh / 2);
      }
    }
    g.fillStyle = ink;
    g.font = `700 18px ${display}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(`@${username}`, 0, h / 2 - 20);
    g.restore();
    pin(p.x, p.y - (h / 2 - 11) * s, Math.max(4, 7 * s));
  }

  // Every note showing, where it is.
  let anon = 0;
  let shown = 0;
  for (const note of canvas.querySelectorAll<HTMLElement>(".pnote:not(.is-ghost):not(.is-away)")) {
    shown++;
    const m = mid(note);
    const w = note.offsetWidth;
    const h = note.offsetHeight;
    const look = css(note);
    const tilt = parseFloat(note.style.getPropertyValue("--tilt")) || 0;
    const p = at(m.x, m.y);
    g.save();
    g.translate(p.x, p.y);
    g.rotate(rad(tilt));
    g.scale(s, s);
    shadow(12 / s, 5 / s, 0.3);
    g.fillStyle = look.backgroundColor;
    g.fillRect(-w / 2, -h / 2, w, h);
    flat();
    const quote = note.querySelector("blockquote");
    const words = css(quote ?? note);
    g.fillStyle = look.color;
    g.font = `${words.fontWeight} ${words.fontSize} ${words.fontFamily}`;
    g.textAlign = "left";
    g.textBaseline = "top";
    const lh = parseFloat(words.lineHeight) || 20;
    let y = -h / 2 + 28;
    for (const line of wrap(g, quote?.textContent ?? "", w - 32)) {
      g.fillText(line, -w / 2 + 16, y);
      y += lh;
    }
    const by = note.querySelector("figcaption > span")?.textContent ?? "";
    if (/anonymous/i.test(by)) anon++;
    g.globalAlpha = 0.6;
    g.font = `500 9.5px ${mono}`;
    g.textBaseline = "bottom";
    g.fillText(by.toUpperCase(), -w / 2 + 16, h / 2 - 12);
    g.globalAlpha = 1;
    g.restore();
    const r = h / 2 - 11;
    pin(p.x + Math.sin(rad(tilt)) * r * s, p.y - Math.cos(rad(tilt)) * r * s, Math.max(3.5, 6.5 * s));
  }
  g.restore();
  // The sheet's tape, over its top corners.
  tape(SHEET.x + 26, SHEET.y + 6, 110, 34, -34);
  tape(SHEET.x + SHEET.w - 26, SHEET.y + 10, 110, 34, 32);

  // The counts, on sticky notes.
  const stickers: { big: string; small: string; paper: string; tilt: number }[] = [
    { big: String(noteCount), small: noteCount === 1 ? "note pinned" : "notes pinned", paper: "#f5e2a0", tilt: -3 },
    { big: String(anon), small: "anonymous", paper: "#fbf8f1", tilt: 2.2 },
    topic ? { big: topic, small: "topic", paper: "#dcc29c", tilt: -1.6 } : { big: String(Math.max(0, shown - anon)), small: "with a name", paper: "#dcc29c", tilt: -1.6 },
  ];
  const sw = 232;
  const sh = 138;
  const gapX = 34;
  const sx = 64;
  stickers.forEach((st, i) => {
    const cx = sx + sw / 2 + i * (sw + gapX);
    const cy = 1132;
    g.save();
    g.translate(cx, cy);
    g.rotate(rad(st.tilt));
    shadow(16, 7, 0.3);
    g.fillStyle = st.paper;
    g.fillRect(-sw / 2, -sh / 2, sw, sh);
    flat();
    g.fillStyle = ink;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    const big = st.big.length > 6 ? 34 : 56;
    g.font = `800 ${big}px ${display}`;
    g.letterSpacing = "-1px";
    g.fillText(st.big, 0, 22);
    g.letterSpacing = "2px";
    g.font = `500 14px ${mono}`;
    g.fillStyle = soft;
    g.fillText(st.small.toUpperCase(), 0, 50);
    g.restore();
    pin(cx + Math.sin(rad(st.tilt)) * (sh / 2 - 14), cy - Math.cos(rad(st.tilt)) * (sh / 2 - 14), 9);
  });
  g.letterSpacing = "0px";

  // Beside them: a little wordmark, like the site's footer.
  const rx = sx + 3 * (sw + gapX) + 12;
  g.save();
  g.translate(rx + (W - 64 - rx) / 2, 1120);
  g.rotate(rad(4));
  g.fillStyle = soft;
  g.font = `600 15px ${sans}`;
  g.textAlign = "center";
  g.fillText("made on", 0, -14);
  logo(g, 0, 26, 36, display, ink, creamDeep, "center");
  g.restore();

  // The link, as an ember pill.
  const link = `pinnly.app/w/${username}`;
  const cta = "Pin a note  →  ";
  const ctaFont = `700 26px ${display}`;
  const linkFont = `600 24px ${mono}`;
  g.font = ctaFont;
  const ctaW = g.measureText(cta).width;
  g.font = linkFont;
  const linkW = g.measureText(link).width;
  const pw = ctaW + linkW + 72;
  const py = 1262;
  shadow(18, 8, 0.35);
  g.fillStyle = ember;
  g.beginPath();
  g.roundRect(W / 2 - pw / 2, py - 32, pw, 64, 32);
  g.fill();
  flat();
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillStyle = onEmber;
  const lx = W / 2 - pw / 2 + 36;
  g.font = ctaFont;
  g.fillText(cta, lx, py + 1);
  g.font = linkFont;
  g.fillText(link, lx + ctaW, py + 1);

  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
  if (blob) download(blob, `pinnly-${username}-wall.png`);
}

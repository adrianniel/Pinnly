import { download } from "./storyImage";

/*
 * A snapshot of a whole wall, to share how it's going: 1080 × 1350, with
 * Pinnly and whose wall it is on top, the wall in the middle (its squares,
 * the photo, every note where it's pinned), and the count and link below.
 * Drawn from what's on screen: each note is measured where it sits, at its
 * own size, colours and words.
 */

const W = 1080;
const H = 1350;
const HEAD = 150;
const FOOT = 150;
const WALL = 1200;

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
  const cream = root.getPropertyValue("--color-cream").trim() || "#f2ebdc";
  const ink = root.getPropertyValue("--color-ink").trim() || "#16130f";
  const soft = root.getPropertyValue("--color-ink-soft").trim() || "#5c564c";
  const ember = root.getPropertyValue("--color-ember").trim() || "#a9441a";
  const display = css(document.querySelector(".mywall-center h1") ?? document.body).fontFamily;
  const mono = css(document.querySelector(".mywall-edge-tag") ?? document.body).fontFamily;

  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return;

  // The board.
  g.fillStyle = cream;
  g.fillRect(0, 0, W, H);

  // The wall, fitted into the middle.
  const xs = squares.map((s) => s.gx * WALL);
  const ys = squares.map((s) => s.gy * WALL);
  const box = { left: Math.min(...xs) - WALL / 2, right: Math.max(...xs) + WALL / 2, top: Math.min(...ys) - WALL / 2, bottom: Math.max(...ys) + WALL / 2 };
  const room = { w: W - 90, h: H - HEAD - FOOT - 30 };
  const s = Math.min(room.w / (box.right - box.left), room.h / (box.bottom - box.top));
  const ox = W / 2 - ((box.left + box.right) / 2) * s;
  const oy = HEAD + 15 + room.h / 2 - ((box.top + box.bottom) / 2) * s;
  const at = (x: number, y: number) => ({ x: ox + x * s, y: oy + y * s });

  // Dots across the board; past the wall, darker.
  g.fillStyle = "rgb(22 19 15 / 0.13)";
  for (let y = HEAD; y < H - FOOT; y += 22) for (let x = 11; x < W; x += 22) g.fillRect(x, y, 2, 2);
  g.save();
  g.beginPath();
  g.rect(0, HEAD, W, H - HEAD - FOOT);
  for (const sq of squares) {
    const p = at(sq.gx * WALL - WALL / 2, sq.gy * WALL - WALL / 2);
    g.rect(p.x, p.y, WALL * s, WALL * s);
  }
  g.fillStyle = "rgb(22 19 15 / 0.16)";
  g.fill("evenodd");
  g.restore();
  g.setLineDash([10, 7]);
  g.lineWidth = 2.5;
  g.strokeStyle = "rgb(169 68 26 / 0.55)";
  // Only the outer edges: no line where two squares meet.
  const has = (gx: number, gy: number) => squares.some((q) => q.gx === gx && q.gy === gy);
  const side = WALL * s;
  for (const sq of squares) {
    const p = at(sq.gx * WALL - WALL / 2, sq.gy * WALL - WALL / 2);
    const edges: [number, number, number, number, boolean][] = [
      [p.x, p.y, p.x + side, p.y, !has(sq.gx, sq.gy - 1)],
      [p.x, p.y + side, p.x + side, p.y + side, !has(sq.gx, sq.gy + 1)],
      [p.x, p.y, p.x, p.y + side, !has(sq.gx - 1, sq.gy)],
      [p.x + side, p.y, p.x + side, p.y + side, !has(sq.gx + 1, sq.gy)],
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

  const shadow = (on: boolean) => {
    g.shadowColor = on ? "rgb(22 19 15 / 0.35)" : "transparent";
    g.shadowBlur = on ? 14 : 0;
    g.shadowOffsetY = on ? 6 : 0;
  };
  const pin = (x: number, y: number) => {
    g.beginPath();
    g.arc(x, y, 5.5 * s * 1.4, 0, Math.PI * 2);
    g.fillStyle = ember;
    g.fill();
  };

  // The photo in the middle.
  const photo = canvas.querySelector<HTMLElement>(".mywall-photo");
  if (photo) {
    const m = mid(photo);
    const w = photo.offsetWidth;
    const h = photo.offsetHeight;
    const p = at(m.x, m.y);
    g.save();
    g.translate(p.x, p.y);
    g.rotate((-1.5 * Math.PI) / 180);
    g.scale(s, s);
    shadow(true);
    g.fillStyle = "#fbf8f1";
    g.fillRect(-w / 2, -h / 2, w, h);
    shadow(false);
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
        g.fillStyle = ink;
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
    pin(p.x, p.y - (h / 2 - 11) * s);
  }

  // Every note showing, where it is.
  for (const note of canvas.querySelectorAll<HTMLElement>(".pnote:not(.is-ghost):not(.is-away)")) {
    const m = mid(note);
    const w = note.offsetWidth;
    const h = note.offsetHeight;
    const look = css(note);
    const tilt = parseFloat(note.style.getPropertyValue("--tilt")) || 0;
    const p = at(m.x, m.y);
    g.save();
    g.translate(p.x, p.y);
    g.rotate((tilt * Math.PI) / 180);
    g.scale(s, s);
    shadow(true);
    g.fillStyle = look.backgroundColor;
    g.fillRect(-w / 2, -h / 2, w, h);
    shadow(false);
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
    g.globalAlpha = 0.6;
    g.font = `500 9.5px ${mono}`;
    g.textBaseline = "bottom";
    g.fillText(by.toUpperCase(), -w / 2 + 16, h / 2 - 12);
    g.globalAlpha = 1;
    g.restore();
    const top = { x: p.x + Math.sin((tilt * Math.PI) / 180) * (h / 2 - 11) * s, y: p.y - Math.cos((tilt * Math.PI) / 180) * (h / 2 - 11) * s };
    pin(top.x, top.y);
  }

  // Top: Pinnly, and whose wall.
  g.fillStyle = cream;
  g.fillRect(0, 0, W, HEAD);
  g.fillRect(0, H - FOOT, W, FOOT);
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.fillStyle = ink;
  g.font = `800 54px ${display}`;
  g.fillText("Pinnly", 54, 96);
  g.textAlign = "right";
  g.font = `700 34px ${display}`;
  g.fillText(name, W - 54, 82);
  g.fillStyle = soft;
  g.font = `500 22px ${mono}`;
  g.fillText(`@${username}'s wall${plus ? " · Wall+" : ""}`, W - 54, 116);

  // Bottom: how it's going, and where to find it.
  const date = new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  g.textAlign = "left";
  g.fillStyle = ink;
  g.font = `700 36px ${display}`;
  g.fillText(`${noteCount} note${noteCount === 1 ? "" : "s"} pinned${topic ? ` · ${topic}` : ""}`, 54, H - 82);
  g.fillStyle = soft;
  g.font = `500 21px ${mono}`;
  g.fillText(date.toUpperCase(), 54, H - 46);
  g.textAlign = "right";
  g.fillStyle = ember;
  g.font = `700 26px ${display}`;
  g.fillText(`pinnly.app/w/${username}`, W - 54, H - 64);

  const blob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
  if (blob) download(blob, `pinnly-${username}-wall.png`);
}

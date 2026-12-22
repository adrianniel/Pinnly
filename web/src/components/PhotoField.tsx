"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { PhotoSource } from "./newWall";

/*
 * The profile photo: pick one, then frame it. Used when you set up your wall
 * and again when you change your photo from the menu's Profile page.
 */

/** The crop box, in px; the wall shows the same square, cut from it. */
const CROP = 160;
const ZOOM_MAX = 3;
/** The wall's photo is cut at most this many px a side: phones' canvases can't hold a 48 MP square. */
const MAX_SIDE = 2048;
/** Photos bigger than this aren't opened. */
const MAX_BYTES = 20 * 1024 * 1024;
/** The API takes photos up to 16 MB: a cut bigger than this is sent as a JPEG. */
const MAX_CUT = 15 * 1024 * 1024;

type Crop = { x: number; y: number; zoom: number };

/** A photo, as uploaded, and how it's framed in the box. */
export type Frame = { img: HTMLImageElement; file: Blob; crop: Crop; type: string };

/** What to keep to frame it again later. */
export const sourceOf = ({ file, crop, type }: Frame): PhotoSource => ({ file, crop, type });

/**
 * What's in the box, cut from the photo itself at its own resolution, up to
 * MAX_SIDE px a side. PNG and WebP stay as they are, unless too big to send;
 * anything else is a JPEG at near-full quality.
 */
export async function cut({ img, crop, type }: Frame): Promise<Blob | null> {
  const k = (CROP / Math.min(img.naturalWidth, img.naturalHeight)) * crop.zoom;
  const from = Math.round(CROP / k);
  const side = Math.min(from, MAX_SIDE);
  const c = document.createElement("canvas");
  c.width = c.height = side;
  const g = c.getContext("2d");
  if (!g) return null;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, Math.round(-crop.x / k), Math.round(-crop.y / k), from, from, 0, 0, side, side);
  const keep = type === "image/png" || type === "image/webp";
  const as = (t: string) => new Promise<Blob | null>((resolve) => c.toBlob(resolve, t, 0.95));
  const blob = await as(keep ? type : "image/jpeg");
  return blob && blob.size > MAX_CUT ? as("image/jpeg") : blob;
}

/*
 * The photo sits in a square box, the same square the wall shows: drag it to
 * choose which part shows, and zoom with the slider (or the scroll wheel).
 * What's in the box is what goes on the wall.
 */
export function PhotoField({
  label,
  current,
  source,
  onFrame,
  onPicked,
  onAdjust,
}: {
  label: string;
  /** The photo you have now, shown until you pick another. */
  current?: string | null;
  /** What the photo you have now was cut from: Edit opens it framed as you left it. */
  source?: PhotoSource | null;
  onFrame: (f: Frame | null) => void;
  /** A photo was just picked (the field got taller). */
  onPicked?: () => void;
  /** You picked, moved or zoomed the photo. */
  onAdjust?: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [file, setFile] = useState<Blob | null>(null);
  const [type, setType] = useState("");
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, zoom: 1 });
  /** Why the last photo picked couldn't be used. */
  const [error, setError] = useState("");
  const drag = useRef<{ id: number; x: number; y: number; from: Crop } | null>(null);

  // The photo covers the box at zoom 1; it can never be moved off it.
  const fit = (c: Crop, image = img): Crop => {
    if (!image) return c;
    const k = (CROP / Math.min(image.naturalWidth, image.naturalHeight)) * c.zoom;
    const w = image.naturalWidth * k;
    const h = image.naturalHeight * k;
    return { zoom: c.zoom, x: clamp(c.x, CROP - w, 0), y: clamp(c.y, CROP - h, 0) };
  };

  // The box shows the photo from its object URL: let it go once it's replaced.
  useEffect(() => {
    if (!img) return;
    return () => URL.revokeObjectURL(img.src);
  }, [img]);

  // The form cuts it out when it's sent.
  useEffect(() => {
    onFrame(img && file ? { img, file, crop, type } : null);
  }, [img, file, crop, type, onFrame]);

  /** Show a photo in the box: framed as given, or centred. */
  const show = (f: Blob, fileType: string, framed?: Crop) => {
    const image = new Image();
    image.onerror = () => {
      URL.revokeObjectURL(image.src);
      setError("That photo couldn't be opened. Try a JPEG or PNG.");
    };
    image.onload = () => {
      setError("");
      const k = CROP / Math.min(image.naturalWidth, image.naturalHeight);
      setImg(image);
      setFile(f);
      setType(fileType);
      setCrop(framed ?? { zoom: 1, x: (CROP - image.naturalWidth * k) / 2, y: (CROP - image.naturalHeight * k) / 2 });
      if (!framed && onPicked) requestAnimationFrame(onPicked);
    };
    image.src = URL.createObjectURL(f);
  };

  /**
   * Frame the photo you have now again, without picking another: from what it
   * was cut from, as you left it; or, if that wasn't kept, from the photo itself.
   */
  const editCurrent = async () => {
    onAdjust?.();
    if (source) return show(source.file, source.type, source.crop);
    if (!current) return;
    const blob = await fetch(current).then((r) => r.blob());
    show(blob, blob.type);
  };

  /** Leave the photo as it was. */
  const cancel = () => {
    setImg(null);
    setFile(null);
  };

  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("That file isn't a photo. Try a JPEG or PNG.");
    if (f.size > MAX_BYTES) return setError("That photo is too big. Pick one under 20 MB.");
    show(f, f.type);
    onAdjust?.();
  };

  /** Zoom about the middle of the box, so what's centred stays centred. */
  const zoomTo = (zoom: number) => {
    onAdjust?.();
    setCrop((c) => {
      const z = clamp(zoom, 1, ZOOM_MAX);
      const r = z / c.zoom;
      const mid = CROP / 2;
      return fit({ zoom: z, x: mid - (mid - c.x) * r, y: mid - (mid - c.y) * r });
    });
  };

  const k = img ? (CROP / Math.min(img.naturalWidth, img.naturalHeight)) * crop.zoom : 1;
  // The box may be drawn on a zoomed wall: moves are scaled back.
  const scaleOf = (el: HTMLElement) => el.getBoundingClientRect().width / el.offsetWidth || 1;

  return (
    <div className="join-field">
      <span className="join-label">{label}</span>
      {img ? (
        <div key="crop" className="join-crop-wrap">
          <div
            className="join-crop"
            role="img"
            aria-label="Your photo, as your wall will show it. Drag to move it."
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: crop };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              const s = scaleOf(e.currentTarget);
              onAdjust?.();
              setCrop(fit({ zoom: d.from.zoom, x: d.from.x + (e.clientX - d.x) / s, y: d.from.y + (e.clientY - d.y) / s }));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onWheel={(e) => zoomTo(crop.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={img.src}
              alt=""
              draggable={false}
              style={{ width: img.naturalWidth * k, height: img.naturalHeight * k, translate: `${crop.x}px ${crop.y}px` }}
            />
          </div>
          <div className="join-crop-tools">
            <p className="join-hint">Drag to move it, zoom to fit.</p>
            <label className="join-zoom">
              <span aria-hidden>−</span>
              <input
                type="range"
                min={1}
                max={ZOOM_MAX}
                step={0.01}
                value={crop.zoom}
                aria-label="Zoom"
                onChange={(e) => zoomTo(Number(e.target.value))}
              />
              <span aria-hidden>+</span>
            </label>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <label className="join-link cursor-pointer">
                Change photo
                <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} />
              </label>
              {current && (
                <button type="button" className="join-link is-quiet" onClick={cancel}>
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div key="pick" className="join-photo">
          <span className="join-photo-frame">
            {current ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={current} alt="" draggable={false} />
            ) : (
              <span aria-hidden>?</span>
            )}
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {current && (
              <button type="button" className="join-link" onClick={editCurrent}>
                Edit
              </button>
            )}
            <label className="join-link cursor-pointer">
              {current ? "Change photo" : "Add a photo"}
              <input type="file" accept="image/*" className="sr-only" onChange={pickPhoto} />
            </label>
          </div>
        </div>
      )}
      {error && (
        <p className="join-note is-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

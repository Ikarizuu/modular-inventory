"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { HoldButton } from "@/components/hold-button";
import { ORIGINAL_BYTES, PHOTO_BYTES, PHOTO_EDGE } from "@/lib/inventory/photo-limits";

export type PhotoChange = File | "remove" | null;

export function ItemPhoto({ src, className }: { src?: string; className: string }) {
  const [failed, setFailed] = useState("");
  return src && failed !== src ? (
    <Image src={src} alt="" width={PHOTO_EDGE} height={PHOTO_EDGE} unoptimized
      loading="lazy" className={className + " rounded-md bg-mist object-contain"}
      onError={() => setFailed(src)} />
  ) : null;
}

async function compressPhoto(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || !file.size)
    throw new Error("Choose a JPEG, PNG or WebP photo.");
  if (file.size > ORIGINAL_BYTES) throw new Error("Choose a photo smaller than 8 MB.");

  const image = await createImageBitmap(file).catch(() => null);
  if (!image) throw new Error("Could not open that image. Try another photo.");
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image compression is unavailable in this browser.");
    for (const edge of [PHOTO_EDGE, 360, 240]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.78));
      if (blob?.type !== "image/webp") throw new Error("This browser cannot save WebP. Try a different browser.");
      if (blob.size <= PHOTO_BYTES) return new File([blob], "item.webp", { type: blob.type });
    }
    throw new Error("Could not fit the photo into 96 KB. Choose a smaller image.");
  } finally {
    image.close();
  }
}

export function PhotoEditor({ src, change, onChange, onBusy, busy }: {
  src?: string;
  change: PhotoChange;
  onChange: (value: PhotoChange) => void;
  onBusy: (busy: boolean) => void;
  busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function select(file?: File) {
    if (!file || busy) return;
    setError("");
    onBusy(true);
    try {
      const compressed = await compressPhoto(file);
      setPreview(URL.createObjectURL(compressed));
      onChange(compressed);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Cannot save this image.");
    } finally {
      onBusy(false);
    }
  }

  const photo = change === "remove" ? undefined : preview || src;
  return <div className="photo-drop" data-dragging={dragging}
    onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
    onDrop={event => {
      event.preventDefault();
      setDragging(false);
      void select(event.dataTransfer.files[0]);
    }}>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden
      aria-label="Item photo" disabled={busy}
      onChange={event => { void select(event.target.files?.[0]); event.target.value = ""; }} />
    <button type="button" disabled={busy} onClick={() => input.current?.click()}
      className="flex min-w-0 flex-1 items-center gap-3 text-left">
      <span className="photo-preview grid size-16 shrink-0 place-items-center rounded-md bg-mist text-accent">
        {photo ? <ItemPhoto src={photo} className="size-16" /> : <ImagePlus size={24} aria-hidden />}
      </span>
      <span>
        <span className="block font-semibold text-accent">{photo ? "Change photo" : "Add photo"}</span>
        <span className="block text-xs text-ink-muted" aria-live="polite">
          {busy ? "Preparing…" : change === "remove" ? "Photo will be removed on save."
            : change ? "WebP · " + Math.ceil(change.size / 1024) + " KB · Ready to save"
            : "Choose or drop a JPEG, PNG or WebP up to 8 MB. Optimized to 96 KB or less."}
        </span>
      </span>
    </button>
    {change ? <button className="min-h-11 px-2 font-medium" type="button" disabled={busy}
      onClick={() => { setPreview(""); onChange(null); setError(""); }}>Undo</button>
      : src && <HoldButton disabled={busy} action="Remove photo" onConfirm={() => { onChange("remove"); setError(""); }} />}
    {error && <p role="alert" className="w-full text-sm text-danger">{error}</p>}
  </div>;
}

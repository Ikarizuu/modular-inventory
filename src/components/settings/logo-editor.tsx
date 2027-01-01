"use client";

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from "react";
import { Check, Upload, RotateCcw } from "lucide-react";
import { BusinessMark } from "@/components/layout/business-mark";
import { saveBusinessLogo } from "@/app/(app)/settings/branding/actions";
import { LOGO_BYTES, LOGO_EDGE, LOGO_PRESETS, isLogoPreset, type BusinessLogo, type LogoPreset } from "@/lib/business-logo";

const labels: Record<LogoPreset, string> = {
  initials: "Initials", store: "Store", box: "Box", coffee: "Coffee", leaf: "Leaf", spark: "Spark",
};
const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] bg-accent px-4 font-semibold text-accent-ink hover:bg-accent-strong disabled:opacity-60";
const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-[6px] border border-border-strong bg-surface px-3 font-medium text-ink hover:bg-mist disabled:opacity-60";
type Source = { image: HTMLImageElement; url: string };
type Crop = { x: number; y: number; zoom: number };
const centered: Crop = { x: 0, y: 0, zoom: 1 };

function dimensions(source: Source, zoom: number) {
  const { naturalWidth: w, naturalHeight: h } = source.image;
  const scale = zoom / Math.max(w, h);
  return { w: w * scale, h: h * scale };
}

function constrain(source: Source, crop: Crop): Crop {
  const { w, h } = dimensions(source, crop.zoom);
  const maxX = Math.abs(w - 1) / 2;
  const maxY = Math.abs(h - 1) / 2;
  return { ...crop, x: Math.max(-maxX, Math.min(maxX, crop.x)), y: Math.max(-maxY, Math.min(maxY, crop.y)) };
}

function draw(canvas: HTMLCanvasElement, source: Source, crop: Crop) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image editing is unavailable in this browser.");
  const { w, h } = dimensions(source, crop.zoom);
  const edge = canvas.width;
  ctx.clearRect(0, 0, edge, edge);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source.image, (0.5 + crop.x - w / 2) * edge, (0.5 + crop.y - h / 2) * edge, w * edge, h * edge);
}

async function encode(source: Source, crop: Crop): Promise<File> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = LOGO_EDGE;
  draw(canvas, source, crop);
  for (const quality of [0.9, 0.75, 0.6, 0.45, 0.3, 0.15]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    if (blob?.type === "image/webp" && blob.size <= LOGO_BYTES) return new File([blob], "business-logo.webp", { type: "image/webp" });
  }
  throw new Error("Could not compress the logo to 48 KB. Try a simpler image.");
}

export function LogoEditor({ initial, businessName }: { initial: BusinessLogo; businessName: string }) {
  const [savedLogo, setSavedLogo] = useState(initial);
  const [preset, setPreset] = useState<LogoPreset | null>(isLogoPreset(initial) ? initial : null);
  const [source, setSource] = useState<Source | null>(null);
  const [crop, setCrop] = useState<Crop>(centered);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; crop: Crop; width: number } | null>(null);
  const loadId = useRef(0);

  useEffect(() => () => { loadId.current += 1; }, []);
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url); }, [source]);
  useEffect(() => {
    if (source && canvasRef.current) draw(canvasRef.current, source, crop);
  }, [source, crop]);

  function clearNotice() {
    setError("");
    setSuccess(false);
  }

  function selectPreset(value: LogoPreset) {
    setPreset(value);
    setSource(null);
    setCrop(centered);
    setChanged(value !== savedLogo);
    clearNotice();
    if (inputRef.current) inputRef.current.value = "";
  }

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    clearNotice();
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
      setError("Choose a PNG, JPEG or WebP image up to 8 MB.");
      return;
    }
    await openImage(URL.createObjectURL(file));
  }

  async function openImage(url: string) {
    clearNotice();
    const id = ++loadId.current;
    const image = new Image();
    setLoading(true);
    try {
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error("Invalid image");
      if (id !== loadId.current) { URL.revokeObjectURL(url); return; }
      setSource({ image, url });
      setPreset(null);
      setCrop(centered);
      setChanged(true);
    } catch {
      URL.revokeObjectURL(url);
      if (id === loadId.current) setError("This image could not be opened. Choose another image.");
    } finally {
      if (id === loadId.current) setLoading(false);
    }
  }

  function reset() {
    ++loadId.current;
    setLoading(false);
    setSource(null);
    setPreset(isLogoPreset(savedLogo) ? savedLogo : null);
    setCrop(centered);
    setChanged(false);
    clearNotice();
    if (inputRef.current) inputRef.current.value = "";
  }

  function adjust(next: Crop) {
    if (source) setCrop(constrain(source, next));
    clearNotice();
  }

  function pointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (busy || !source || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, crop, width: event.currentTarget.getBoundingClientRect().width };
  }

  function pointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const start = drag.current;
    if (!start || busy || !event.isPrimary) return;
    adjust({ ...start.crop, x: start.crop.x + (event.clientX - start.x) / start.width, y: start.crop.y + (event.clientY - start.y) / start.width });
  }

  function cropKey(event: KeyboardEvent<HTMLCanvasElement>) {
    if (busy) return;
    const step = event.shiftKey ? 0.05 : 0.01;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = delta[event.key];
    if (!move) return;
    event.preventDefault();
    adjust({ ...crop, x: crop.x + move[0], y: crop.y + move[1] });
  }

  async function save() {
    if (!changed || busy || loading) return;
    setBusy(true);
    clearNotice();
    try {
      const input = source ? await encode(source, crop) : preset;
      if (!input) throw new Error("Choose a logo first.");
      const result = await saveBusinessLogo(input);
      if ("error" in result) { setError(result.error); return; }
      setSavedLogo(result.logo);
      setPreset(isLogoPreset(result.logo) ? result.logo : null);
      setSource(null);
      setChanged(false);
      setSuccess(true);
    } catch (cause) {
      setError(cause instanceof Error && cause.message.startsWith("Could not compress")
        ? cause.message : "Could not save the logo. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-[12px] border border-border bg-surface p-4 sm:p-6" aria-labelledby="preset-heading">
        <div>
          <h2 id="preset-heading" className="text-base font-semibold">Choose a preset</h2>
          <p className="mt-1 text-sm text-ink-muted">Choose a symbol or use your business initials.</p>
        </div>
        <fieldset disabled={busy || loading} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          <legend className="sr-only">Logo presets</legend>
          {LOGO_PRESETS.map((value) => (
            <label key={value} className={`relative flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-[8px] border p-3 text-sm font-medium focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${preset === value && !source ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-mist"}`}>
              <input type="radio" name="logo-preset" className="sr-only" checked={preset === value && !source} onChange={() => selectPreset(value)} />
              {preset === value && <Check size={15} aria-hidden className="absolute right-1.5 top-1.5 text-accent" />}
              <BusinessMark logo={value} businessName={businessName} size={40} />
              <span>{labels[value]}</span>
            </label>
          ))}
        </fieldset>
      </section>
      <section className="space-y-4 rounded-[12px] border border-border bg-surface p-4 sm:p-6" aria-labelledby="upload-heading">
        <div>
          <h2 id="upload-heading" className="text-base font-semibold">Upload a logo</h2>
          <p id="upload-help" className="mt-1 text-sm text-ink-muted">PNG, JPEG or WebP up to 8 MB. Transparent backgrounds are supported.</p>
        </div>
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={loadFile} disabled={busy || loading} aria-label="Choose a logo image" aria-describedby="upload-help" className="block w-full max-w-md rounded-[6px] border border-border-strong bg-surface text-sm text-ink file:mr-3 file:min-h-11 file:cursor-pointer file:border-0 file:border-r file:border-border file:bg-mist file:px-3 file:font-medium file:text-ink" />
        {!source && !preset && !isLogoPreset(savedLogo) && (
          <button type="button" className={secondary} disabled={busy || loading} onClick={() => openImage(savedLogo)}>Adjust saved logo</button>
        )}
        {loading && <p role="status" className="text-sm text-ink-muted">Opening image…</p>}
        {source && (
          <div className="space-y-3">
            <p id="crop-help" className="text-sm text-ink-muted">Drag the image or use arrow keys to position it. Adjust zoom to crop, or reset to fit the whole image.</p>
            <div className="mx-auto w-fit max-w-full rounded-[12px] border border-border p-1">
              <canvas ref={canvasRef} width={LOGO_EDGE} height={LOGO_EDGE} tabIndex={0} role="img" aria-label="Logo crop preview. Use arrow keys to position." aria-describedby="crop-help"
                onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }} onKeyDown={cropKey}
                className="block aspect-square h-auto w-56 max-w-full touch-none cursor-move rounded-[8px] bg-mist focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-sm font-medium">Zoom
                <input type="range" min={1} max={5} step={0.05} value={crop.zoom} disabled={busy} onChange={(event) => adjust({ ...crop, zoom: Number(event.target.value) })} className="h-11 min-w-0 flex-1 accent-accent" />
                <span className="tabular-nums">{crop.zoom.toFixed(2)}×</span>
              </label>
              <button type="button" className={secondary} disabled={busy} onClick={() => adjust(centered)}><RotateCcw size={16} aria-hidden /> Fit image</button>
            </div>
          </div>
        )}
      </section>
      <section className="space-y-4 rounded-[12px] border border-border bg-surface p-4 sm:p-6" aria-labelledby="preview-heading">
        <h2 id="preview-heading" className="text-base font-semibold">Preview</h2>
        <div className="flex min-h-16 items-center gap-3 rounded-[6px] border border-border bg-mist p-3">
          {source ? <CropPreview source={source} crop={crop} /> : <BusinessMark logo={preset ?? savedLogo} businessName={businessName} size={40} />}
          <span className="min-w-0 break-words font-semibold">{businessName}</span>
        </div>
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        {success && <p role="status" className="flex items-center gap-2 text-sm font-medium text-ink"><Check size={16} aria-hidden /> Logo saved.</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" className={primary} disabled={!changed || busy || loading} onClick={save}><Upload size={16} aria-hidden /> {busy ? "Saving…" : "Save logo"}</button>
          <button type="button" className={secondary} disabled={busy || (!changed && !loading)} onClick={reset}>Cancel changes</button>
        </div>
      </section>
    </div>
  );
}

function CropPreview({ source, crop }: { source: Source; crop: Crop }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (ref.current) draw(ref.current, source, crop); }, [source, crop]);
  return <canvas ref={ref} width={LOGO_EDGE} height={LOGO_EDGE} aria-label="Business logo preview" role="img" className="size-10 shrink-0 rounded-[22%]" />;
}


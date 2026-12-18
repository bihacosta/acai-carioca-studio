import { supabase } from "@/lib/supabase";

/** Upload an image (or video) to the shared "creative-assets" bucket and return its public URL. */
export async function uploadImage(file: File, userId: string): Promise<string> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const fallback = file.type.startsWith("video/") ? "mp4" : "jpg";
  const ext = (file.name.includes(".") ? file.name.split(".").pop()! : fallback).toLowerCase().replace(/[^a-z0-9]/g, "") || fallback;
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("creative-assets").upload(path, file, { upsert: false, contentType: file.type || undefined });
  if (error) {
    if (/maximum allowed size|too large|413/i.test(error.message || ""))
      throw new Error(`“${file.name}” is too big to upload (${Math.round(file.size / 1048576)} MB). Export a smaller version, or paste a video link instead.`);
    throw error;
  }
  return supabase.storage.from("creative-assets").getPublicUrl(path).data.publicUrl;
}

/** Upload a video file (same bucket as images). */
export const uploadVideo = uploadImage;

/** True when the link points straight at a video file the browser can play (an uploaded video, or a .mp4/.mov/.webm link). */
export function isPlayableVideo(url?: string | null): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  try {
    const u = new URL(url);
    return /\.(mp4|m4v|mov|webm)$/i.test(u.pathname);
  } catch { return false; }
}

/** The picture to show for a post in grids and lists: the cover for a Reel, or for a carousel that starts with a video. */
export function postThumb(p: { format: string; image_url: string; cover_url?: string | null }): string {
  if (p.cover_url && (p.format === "Reel" || isPlayableVideo(p.image_url))) return p.cover_url;
  return p.image_url;
}

/** Grab a still from a video (a file, or a link to an uploaded video), about 1 second in. Returns null if the browser can't read it. */
export function videoFrame(source: File | string): Promise<File | null> {
  return new Promise(resolve => {
    const isFile = typeof source !== "string";
    const url = isFile ? URL.createObjectURL(source) : source;
    const v = document.createElement("video");
    let done = false;
    const finish = (f: File | null) => { if (done) return; done = true; if (isFile) URL.revokeObjectURL(url); resolve(f); };
    if (!isFile) v.crossOrigin = "anonymous";
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = v.videoWidth; canvas.height = v.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx || !canvas.width) return finish(null);
        ctx.drawImage(v, 0, 0);
        canvas.toBlob(b => finish(b ? new File([b], "reel-cover.jpg", { type: "image/jpeg" }) : null), "image/jpeg", 0.88);
      } catch { finish(null); }
    };
    v.onerror = () => finish(null);
    setTimeout(() => finish(null), 8000);
  });
}

const colorCache = new Map<string, string>();

/** Average color of an image (small, fast sample). Returns a CSS rgb() string, or null if unreadable. */
export function dominantColor(url: string): Promise<string | null> {
  if (!url) return Promise.resolve(null);
  if (colorCache.has(url)) return Promise.resolve(colorCache.get(url)!);
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        // Weight saturated, mid-tone pixels more so the color reads like the photo's "mood".
        let r = 0, g = 0, b = 0, w = 0;
        for (let i = 0; i < data.length; i += 4) {
          const R = data[i], G = data[i + 1], B = data[i + 2];
          const max = Math.max(R, G, B), min = Math.min(R, G, B);
          const sat = max === 0 ? 0 : (max - min) / max;
          const light = (max + min) / 510;
          const weight = 0.25 + sat * (1 - Math.abs(light - 0.5) * 1.4);
          r += R * weight; g += G * weight; b += B * weight; w += weight;
        }
        const color = `rgb(${Math.round(r / w)}, ${Math.round(g / w)}, ${Math.round(b / w)})`;
        colorCache.set(url, color);
        resolve(color);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

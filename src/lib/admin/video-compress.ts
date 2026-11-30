/**
 * Compress an exercise video in the browser before it is uploaded from the admin (owner request
 * 2026-12-01: uploads must not bloat storage or slow the app).
 *
 * Target = the bundled exercise videos: H.264 MP4, longest side ≤ 1280 px (720×1280 portrait), ~2 Mb/s,
 * no audio (demos are silent). Uses the device's own encoder through MediaRecorder on a canvas, so it works
 * on iPhone Safari and recent Chrome without a heavy library. It runs in real time (a 20 s clip ≈ 20 s).
 *
 * Safe by design: if the browser cannot record MP4, if the file is already small, or if the result is not
 * smaller, the original file is returned untouched with the reason.
 */

export type VideoCompressResult = {
  file: File;
  compressed: boolean;
  beforeBytes: number;
  afterBytes: number;
  /** Why the original was kept (Arabic, for the admin). */
  keptReason?: string;
};

const MAX_SIDE = 1280;
const TARGET_BITRATE = 2_000_000;
const SKIP_BELOW_BYTES = 3 * 1024 * 1024;
const MP4_TYPES = ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4"];

export function pickMp4RecorderType(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function")
    return null;
  return MP4_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** Output size: keep aspect ratio, longest side ≤ 1280, even dimensions (encoders need them). */
export function targetSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { width: even(width), height: even(height) };
}

function loadVideo(file: File): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = URL.createObjectURL(file);
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => reject(new Error("video_unreadable"));
  });
}

export async function compressExerciseVideo(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<VideoCompressResult> {
  const keep = (keptReason: string): VideoCompressResult => ({
    file,
    compressed: false,
    beforeBytes: file.size,
    afterBytes: file.size,
    keptReason,
  });

  const mimeType = pickMp4RecorderType();
  if (!mimeType) return keep("هذا المتصفح لا يدعم ضغط الفيديو بصيغة MP4، فرُفع الملف كما هو.");

  let video: HTMLVideoElement;
  try {
    video = await loadVideo(file);
  } catch {
    return keep("تعذر قراءة الفيديو للضغط، فرُفع الملف كما هو.");
  }
  const src = video.src;
  try {
    const { videoWidth: w, videoHeight: h, duration } = video;
    if (!w || !h || !Number.isFinite(duration) || duration <= 0) {
      return keep("تعذر قراءة أبعاد الفيديو، فرُفع الملف كما هو.");
    }
    if (file.size <= SKIP_BELOW_BYTES && Math.max(w, h) <= MAX_SIDE) {
      return keep("الفيديو صغير أصلاً، فرُفع كما هو.");
    }

    const size = targetSize(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") {
      return keep("هذا المتصفح لا يدعم ضغط الفيديو، فرُفع الملف كما هو.");
    }

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: TARGET_BITRATE });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    const draw = () => ctx.drawImage(video, 0, 0, size.width, size.height);
    const withFrameCallback = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };
    let done = false;
    const loop = () => {
      if (done) return;
      draw();
      onProgress?.(Math.min(0.99, video.currentTime / duration));
      if (withFrameCallback.requestVideoFrameCallback)
        withFrameCallback.requestVideoFrameCallback(loop);
      else requestAnimationFrame(loop);
    };

    video.currentTime = 0;
    draw();
    recorder.start(1000);
    await video.play();
    loop();
    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
    });
    done = true;
    draw();
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((t) => t.stop());

    const blob = new Blob(chunks, { type: "video/mp4" });
    onProgress?.(1);
    if (blob.size === 0) return keep("تعذر ضغط الفيديو، فرُفع الملف كما هو.");
    if (blob.size >= file.size) return keep("الضغط لم يصغّر الملف، فرُفع كما هو.");
    const name = file.name.replace(/\.[^.]+$/, "") + ".mp4";
    return {
      file: new File([blob], name, { type: "video/mp4", lastModified: Date.now() }),
      compressed: true,
      beforeBytes: file.size,
      afterBytes: blob.size,
    };
  } catch {
    return keep("تعذر ضغط الفيديو، فرُفع الملف كما هو.");
  } finally {
    video.pause();
    URL.revokeObjectURL(src);
  }
}

export function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميغا`;
}

/** Files already prepared (compressed or deliberately kept) by the upload UI. */
const prepared = new WeakSet<File>();

/** For the upload UI: compress with progress, and remember the file so upload helpers don't redo it. */
export async function prepareVideoForUpload(
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<VideoCompressResult> {
  const res = await compressExerciseVideo(file, onProgress);
  prepared.add(res.file);
  return res;
}

/** Safety net used by every admin video upload helper: compresses unless the UI already did. */
export async function ensureCompressedVideo(file: File): Promise<File> {
  if (prepared.has(file) || !file.type.startsWith("video/")) return file;
  return (await compressExerciseVideo(file)).file;
}

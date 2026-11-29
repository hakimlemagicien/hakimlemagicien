import { CheckCircle2, LoaderCircle, Upload, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { uploadExerciseVideo, type VideoVariantUpload } from "@/lib/admin/admin-templates-review";

/**
 * Upload / replace a real exercise video (standard or female) from the admin, in one tap.
 * Only the video changes — the exercise name and id stay exactly as approved (server-guarded).
 */
export function ExerciseVideoUploader({
  exerciseId,
  externalId,
  hasStandard,
  hasFemale,
  onUploaded,
}: {
  exerciseId: string;
  externalId: string;
  hasStandard: boolean;
  hasFemale: boolean;
  onUploaded?: (variant: VideoVariantUpload) => void;
}) {
  return (
    <div className="cc-video-upload">
      <UploadRow
        exerciseId={exerciseId}
        externalId={externalId}
        variant="female"
        label="فيديو نسائي"
        present={hasFemale}
        onUploaded={onUploaded}
      />
      <UploadRow
        exerciseId={exerciseId}
        externalId={externalId}
        variant="standard"
        label="فيديو رجالي"
        present={hasStandard}
        onUploaded={onUploaded}
      />
      <p className="cc-video-upload__hint">
        ملف MP4 · يفضَّل مربع 1080×1080 وأقل من 10 ميغا. يتغيّر الفيديو فقط، ويبقى اسم التمرين ورمزه{" "}
        <bdi>{externalId}</bdi> كما هو.
      </p>
    </div>
  );
}

function UploadRow({
  exerciseId,
  externalId,
  variant,
  label,
  present,
  onUploaded,
}: {
  exerciseId: string;
  externalId: string;
  variant: VideoVariantUpload;
  label: string;
  present: boolean;
  onUploaded?: (variant: VideoVariantUpload) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "uploading" | "done" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<{ file: File; url: string } | null>(null);
  const ready = present || state === "done";

  useEffect(
    () => () => {
      if (pending) URL.revokeObjectURL(pending.url);
    },
    [pending],
  );

  const confirmUpload = async () => {
    if (!pending) return;
    setState("uploading");
    setMessage(null);
    try {
      await uploadExerciseVideo({ exerciseId, externalId, variant, file: pending.file });
      setState("done");
      setPending(null);
      onUploaded?.(variant);
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : "تعذر الرفع");
    }
  };

  return (
    <div className="cc-video-upload__item">
      <div className="cc-video-upload__row" data-ready={ready}>
        <span className="cc-video-upload__icon">
          {ready ? <CheckCircle2 aria-hidden /> : <Video aria-hidden />}
        </span>
        <span className="cc-video-upload__text">
          <b>{label}</b>
          <small>
            {state === "uploading"
              ? "جارٍ الرفع…"
              : state === "done"
                ? "تم الرفع ✓ يظهر للعملاء الآن"
                : state === "error"
                  ? message
                  : ready
                    ? "موجود"
                    : "غير موجود"}
          </small>
        </span>
        <input
          ref={inputRef}
          id={`video-upload-${externalId}-${variant}`}
          type="file"
          accept="video/mp4"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setState("idle");
            setMessage(null);
            setPending({ file, url: URL.createObjectURL(file) });
          }}
        />
        <button
          type="button"
          disabled={state === "uploading" || Boolean(pending)}
          onClick={() => inputRef.current?.click()}
          className="cc-video-upload__btn"
        >
          {state === "uploading" ? (
            <LoaderCircle className="animate-spin" aria-hidden />
          ) : (
            <Upload aria-hidden />
          )}
          {ready ? "استبدال" : "رفع"}
        </button>
      </div>
      {pending ? (
        <div className="cc-video-upload__preview">
          <video
            src={pending.url}
            controls
            autoPlay
            muted
            loop
            playsInline
            aria-label={`معاينة ${label}`}
          />
          <p>
            تأكد أن الفيديو يخص التمرين <bdi>{externalId}</bdi> ({label}) قبل نشره للعملاء ·{" "}
            {(pending.file.size / (1024 * 1024)).toFixed(1)} ميغا
          </p>
          <div className="cc-video-upload__confirm">
            <button
              type="button"
              className="is-primary"
              disabled={state === "uploading"}
              onClick={() => void confirmUpload()}
            >
              {state === "uploading" ? (
                <LoaderCircle className="animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 aria-hidden />
              )}
              تأكيد ونشر
            </button>
            <button type="button" disabled={state === "uploading"} onClick={() => setPending(null)}>
              إلغاء
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Coach Hakim's bubble on the set report (Training V2, 2026-12-07).
 * First report of the session: why logging real data matters. After that the bubble
 * only speaks when there is a reason — the client skipped logging the previous set
 * (reminder), did better than the previous set (congrats) or worse (encourage) —
 * so the same text is not repeated after every set.
 */

export type ReportTrend = "up" | "down" | "same";
export type ReportCoachKind = "intro" | "reminder" | "congrats" | "encourage" | "none";

type Gender = "male" | "female" | null | undefined;

const INTRO = {
  male: "{name}، تسجيل أدائك الحقيقي بعد كل جولة يساعدني على متابعة تطورك وتطوير برنامجك التدريبي بدقة.",
  female:
    "{name}، تسجيل أدائكِ الحقيقي بعد كل جولة يساعدني على متابعة تطوركِ وتطوير برنامجكِ التدريبي بدقة.",
};

const REMINDERS = {
  male: [
    "{name}، لم تسجّل الجولة السابقة. أرقامك الحقيقية هي ما أبني عليه حصتك القادمة.",
    "سجّل ما نفّذته فعلاً يا {name}، حتى لو كان أقل من المطلوب. هكذا أعدّل برنامجك بدقة.",
    "بدون تسجيل لا أرى تطورك يا {name}. ثوانٍ قليلة الآن توفر عليك أسابيع.",
  ],
  female: [
    "{name}، لم تسجّلي الجولة السابقة. أرقامكِ الحقيقية هي ما أبني عليه حصتكِ القادمة.",
    "سجّلي ما نفّذتِه فعلاً يا {name}، حتى لو كان أقل من المطلوب. هكذا أعدّل برنامجكِ بدقة.",
    "بدون تسجيل لا أرى تطوركِ يا {name}. ثوانٍ قليلة الآن توفر عليكِ أسابيع.",
  ],
};

const CONGRATS = {
  male: [
    "أحسنت يا {name}! أداء أفضل من الجولة السابقة.",
    "تقدّم واضح يا {name}، استمر بنفس التركيز.",
    "هذا ما أريد رؤيته يا {name}! أنت أقوى من الجولة الماضية.",
  ],
  female: [
    "أحسنتِ يا {name}! أداء أفضل من الجولة السابقة.",
    "تقدّم واضح يا {name}، استمري بنفس التركيز.",
    "هذا ما أريد رؤيته يا {name}! أنتِ أقوى من الجولة الماضية.",
  ],
};

const ENCOURAGE = {
  male: [
    "التعب طبيعي في آخر الجولات يا {name}. خذ راحتك كاملة وركّز على الأداء الصحيح.",
    "لا بأس يا {name}، المهم أن تحافظ على الحركة الصحيحة. الجولة القادمة لك.",
    "انخفاض بسيط لا يقلقني يا {name}. تنفّس جيداً وعد أقوى.",
  ],
  female: [
    "التعب طبيعي في آخر الجولات يا {name}. خذي راحتكِ كاملة وركّزي على الأداء الصحيح.",
    "لا بأس يا {name}، المهم أن تحافظي على الحركة الصحيحة. الجولة القادمة لكِ.",
    "انخفاض بسيط لا يقلقني يا {name}. تنفّسي جيداً وعودي أقوى.",
  ],
};

function fill(text: string, name: string | null | undefined) {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  if (first) return text.replaceAll("{name}", first);
  return text
    .replaceAll(" يا {name}", "")
    .replaceAll("{name}، ", "")
    .replaceAll("{name}", "")
    .trim();
}

export function reportCoachMessage(input: {
  name: string | null | undefined;
  gender: Gender;
  /** 0 = first report of the session. */
  reportIndex: number;
  previousSkipped: boolean;
  trend: ReportTrend;
}): { kind: ReportCoachKind; text: string } {
  const g = input.gender === "female" ? "female" : "male";
  const pick = (list: string[]) => list[input.reportIndex % list.length];
  if (input.reportIndex === 0) return { kind: "intro", text: fill(INTRO[g], input.name) };
  if (input.previousSkipped)
    return { kind: "reminder", text: fill(pick(REMINDERS[g]), input.name) };
  if (input.trend === "up") return { kind: "congrats", text: fill(pick(CONGRATS[g]), input.name) };
  if (input.trend === "down")
    return { kind: "encourage", text: fill(pick(ENCOURAGE[g]), input.name) };
  return { kind: "none", text: "" };
}

/** Compare the last two logged sets of the same exercise (reps, or duration, then load). */
export function setTrend(
  previous: {
    reps?: number | null;
    durationSeconds?: number | null;
    weightKg?: number | null;
  } | null,
  latest: {
    reps?: number | null;
    durationSeconds?: number | null;
    weightKg?: number | null;
  } | null,
): ReportTrend {
  if (!previous || !latest) return "same";
  const score = (row: typeof previous) =>
    (row?.reps ?? 0) * Math.max(1, row?.weightKg ?? 1) + (row?.durationSeconds ?? 0);
  const a = score(previous);
  const b = score(latest);
  if (a <= 0 || b <= 0) return "same";
  if (b > a * 1.04) return "up";
  if (b < a * 0.85) return "down";
  return "same";
}

/** Rest starts when the client taps «أنهيت الجولة», not when the report is saved. */
export function restRemainingAfterReport(
  restSeconds: number,
  restStartedAtMs: number,
  nowMs: number,
) {
  const elapsed = Math.max(0, Math.round((nowMs - restStartedAtMs) / 1000));
  return Math.max(0, restSeconds - elapsed);
}

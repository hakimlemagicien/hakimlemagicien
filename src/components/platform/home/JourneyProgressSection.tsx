import { OptimizedImage } from "@/components/ui/optimized-image";
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Dumbbell, Ruler, Scale } from "lucide-react";
import coachAvatar from "@/assets/coach-avatar-320.webp";
import { useJourneyProgress } from "@/hooks/useJourneyProgress";
import { PROFILE_DETAILS_KEY, PROFILE_TRAINING_KEY } from "@/hooks/useProfileExperience";
import { fetchMyProfileDetails, fetchMyTrainingProfile } from "@/lib/platform/profile-api";
import { resolveClientGoalLabelForGender } from "@/lib/platform/client-presentation-identity";
import { logWeight } from "@/lib/platform/platform-activity";
import { saveBodyMeasurement } from "@/lib/platform/progress-storage";
import {
  dayMomentKey,
  pickCoachMoment,
  readMomentHistory,
  rememberMoment,
} from "@/lib/platform/coach-moments";
import { JOURNEY_COACH_LIBRARY, JOURNEY_COACH_TITLES } from "@/lib/platform/journey/journey-coach";
import {
  CIRCUMFERENCES,
  chartGeometry,
  comparison,
  formatJourneyDate,
  formatJourneyValue,
  journeyState,
  type CircumferenceKey,
  type JourneyKind,
  type JourneySeries,
} from "@/lib/platform/journey/journey-model";
import "./journey-progress.css";

type Props = {
  userId: string;
  name: string;
  goalLabel: string;
  goalId: string | null;
  gender: "male" | "female" | null;
  baselineWeight: number | null;
  baselineDate: string | null;
  expanded?: boolean;
  loadingProfile?: boolean;
};
const TABS = [
  { id: "weight", label: "الوزن", Icon: Scale },
  { id: "strength", label: "القوة", Icon: Dumbbell },
  { id: "measurements", label: "القياسات", Icon: Ruler },
] as const;

function JourneyChart({ series, expanded }: { series: JourneySeries; expanded: boolean }) {
  const gradient = `journey-${useId().replace(/:/g, "")}`;
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => setSelected(null), [series.id, series.points.length]);
  const geometry = useMemo(() => {
    const chart = chartGeometry(series.points);
    return expanded
      ? chart
      : {
          ...chart,
          points: chart.points.map((point) => ({ ...point, y: 24 + (point.y - 24) * 0.7 })),
        };
  }, [series.points, expanded]);
  const plotBottom = expanded ? 138 : 103.8;
  const gridStep = expanded ? 38 : 26.6;
  const index =
    selected != null && selected < series.points.length ? selected : series.points.length - 1;
  const point = series.points[index];
  if (!point)
    return (
      <div className="journey-chart-empty">
        <span>بانتظار أول تسجيل</span>
        <small>
          {series.id === "strength-empty"
            ? "سجّل أداءك أثناء الحصة لتبدأ متابعة تطور القوة."
            : "ستظهر هنا كل قيمة تسجّلها مع تاريخها الحقيقي."}
        </small>
      </div>
    );
  const path = geometry.points.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
  const last = geometry.points.at(-1)!;
  const ticks = [
    ...new Set([0, Math.floor((series.points.length - 1) / 2), series.points.length - 1]),
  ];
  const selectedLabel = `${formatJourneyValue(point.value)} ${series.unit} · ${formatJourneyDate(point.date)}`;
  return (
    <div className="journey-chart">
      <p className="journey-chart-caption" aria-live="polite">
        <span>{formatJourneyDate(point.date)}</span>
        <b dir="auto">
          {formatJourneyValue(point.value)} {series.unit}
        </b>
      </p>
      <svg
        viewBox={expanded ? "0 0 330 178" : "0 0 330 144"}
        role="group"
        aria-label={`${series.title}. التسلسل الزمني من اليمين إلى اليسار. ${series.points.length} تسجيلات.`}
      >
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#EE7620" stopOpacity=".19" />
            <stop offset="100%" stopColor="#EE7620" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {geometry.ticks.map((value, i) => (
          <g key={i}>
            <line
              x1="12"
              x2="282"
              y1={24 + i * gridStep}
              y2={24 + i * gridStep}
              stroke="#e5e3df"
              strokeDasharray="3 5"
            />
            <text
              x="324"
              y={29 + i * gridStep}
              textAnchor="end"
              direction="ltr"
              className="journey-axis"
            >
              {formatJourneyValue(value)}
            </text>
          </g>
        ))}
        {series.points.length > 1 ? (
          <>
            <path
              d={`${path} L${last.x},${plotBottom} L${geometry.points[0]!.x},${plotBottom} Z`}
              fill={`url(#${gradient})`}
            />
            <path
              d={path}
              fill="none"
              stroke="#EE7620"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}
        {geometry.points.map((p, i) => (
          <g
            key={series.points[i]!.id}
            role="button"
            tabIndex={0}
            aria-label={`${formatJourneyDate(series.points[i]!.date)}، ${formatJourneyValue(series.points[i]!.value)} ${series.unit}`}
            aria-pressed={i === index}
            onClick={() => setSelected(i)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setSelected(i);
              }
            }}
          >
            <circle cx={p.x} cy={p.y} r="17" fill="transparent" />
            {i === index ? (
              <circle cx={p.x} cy={p.y} r="9" fill="#EE7620" fillOpacity=".12" />
            ) : null}
            <circle
              cx={p.x}
              cy={p.y}
              r={i === series.points.length - 1 ? 5 : 3.3}
              fill={i === index ? "#EE7620" : "#fff"}
              stroke="#EE7620"
              strokeWidth="2"
            />
          </g>
        ))}
        {ticks.map((i) => (
          <text
            key={i}
            x={Math.max(35, Math.min(255, geometry.points[i]!.x))}
            y={expanded ? 169 : 135}
            textAnchor="middle"
            className="journey-axis"
          >
            {series.points[i]!.date ? formatJourneyDate(series.points[i]!.date, true) : "البداية"}
          </text>
        ))}
      </svg>
      {expanded ? <span className="journey-sr-only">{selectedLabel}</span> : null}
    </div>
  );
}

function JourneyCoach({
  series,
  kind,
  goalId,
  name,
  gender,
}: {
  series: JourneySeries;
  kind: JourneyKind;
  goalId: string | null;
  name: string;
  gender: Props["gender"];
}) {
  const state = journeyState(series, kind, goalId);
  const condition = `journey_${state}`;
  const choiceKey = dayMomentKey("progress", `${condition}:${kind}:${series.id}`);
  const message = useMemo(
    () =>
      pickCoachMoment(JOURNEY_COACH_LIBRARY, {
        context: "progress",
        condition,
        gender,
        name,
        recentIds: readMomentHistory(),
        dayKey: choiceKey,
      }),
    [choiceKey, condition, gender, name],
  );
  useEffect(() => {
    if (message) rememberMoment(message.id, choiceKey);
  }, [choiceKey, message]);
  const { first, current } = comparison(series);
  const factual =
    first != null && current != null && series.points.length > 1
      ? `البداية ${formatJourneyValue(first)} ${series.unit}، وآخر تسجيل ${formatJourneyValue(current)} ${series.unit}.`
      : null;
  return (
    <div className="journey-coach" role="note">
      <OptimizedImage
        className="journey-coach-avatar"
        src={coachAvatar}
        width={34}
        height={34}
        alt="الكوتش حكيم"
      />
      <div>
        <strong>{JOURNEY_COACH_TITLES[state]}</strong>
        {factual ? <p>{factual}</p> : null}
        <p>{message?.text}</p>
        {kind === "weight" && state === "improving" ? (
          <small>الوزن وحده لا يوضح تغيّر العضلات أو الدهون.</small>
        ) : null}
      </div>
    </div>
  );
}

function JourneyPeriodComparison({ series }: { series: JourneySeries }) {
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);
  const controlId = useId();
  useEffect(() => {
    setFromId(null);
    setToId(null);
  }, [series.id]);
  if (series.points.length < 2)
    return (
      <p className="journey-period-pending">
        تتاح مقارنة الفترات بعد تسجيل قيمة ثانية لهذا المؤشر.
      </p>
    );
  const fromIndex = Math.max(
    0,
    series.points.findIndex((point) => point.id === fromId),
  );
  const selectedEnd = series.points.findIndex((point) => point.id === toId);
  const toIndex = Math.max(fromIndex, selectedEnd < 0 ? series.points.length - 1 : selectedEnd);
  const from = series.points[fromIndex]!;
  const to = series.points[toIndex]!;
  const optionLabel = (point: JourneySeries["points"][number], index: number) =>
    `${formatJourneyDate(point.date)} · ${formatJourneyValue(point.value)} ${series.unit} · تسجيل ${index + 1}`;
  return (
    <div className="journey-period">
      <h3>مقارنة بين فترتين</h3>
      <label htmlFor={`${controlId}-from`}>من تسجيل</label>
      <select
        id={`${controlId}-from`}
        value={from.id}
        onChange={(event) => setFromId(event.target.value)}
      >
        {series.points.map((point, index) =>
          index <= toIndex ? (
            <option key={point.id} value={point.id}>
              {optionLabel(point, index)}
            </option>
          ) : null,
        )}
      </select>
      <label htmlFor={`${controlId}-to`}>إلى تسجيل</label>
      <select
        id={`${controlId}-to`}
        value={to.id}
        onChange={(event) => setToId(event.target.value)}
      >
        {series.points.map((point, index) =>
          index >= fromIndex ? (
            <option key={point.id} value={point.id}>
              {optionLabel(point, index)}
            </option>
          ) : null,
        )}
      </select>
      <p aria-live="polite">
        التغير خلال الفترة{" "}
        <strong dir="auto">
          {formatJourneyValue(to.value - from.value, true)} {series.unit}
        </strong>
      </p>
    </div>
  );
}

function JourneyRecorder({
  userId,
  kind,
  measurement,
}: {
  userId: string;
  kind: JourneyKind;
  measurement: CircumferenceKey;
}) {
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    setInput("");
    setFeedback("");
  }, [kind, measurement]);
  if (kind === "strength")
    return (
      <Link to="/app/program/workout/history" className="journey-detail-link">
        افتح سجل حصصك وأداء كل تمرين
        <ChevronLeft aria-hidden />
      </Link>
    );
  const label =
    kind === "weight" ? "الوزن" : CIRCUMFERENCES.find((m) => m.key === measurement)!.label;
  const unit = kind === "weight" ? "كغ" : "سم";
  return (
    <form
      className="journey-recorder"
      onSubmit={(event) => {
        event.preventDefault();
        const value = Number(input.replace(",", "."));
        if (!Number.isFinite(value) || value <= 0 || value > (kind === "weight" ? 500 : 300)) {
          setFeedback("أدخل قيمة صحيحة ضمن النطاق الموضّح.");
          return;
        }
        try {
          if (kind === "weight") logWeight(userId, value);
          else saveBodyMeasurement(userId, measurement, value, unit);
          setInput("");
          setFeedback("تم حفظ التسجيل الجديد في سجلك.");
        } catch {
          setFeedback("تعذّر حفظ التسجيل على هذا الجهاز. حاول مجددًا.");
        }
      }}
    >
      <label htmlFor={`journey-record-${kind}`}>
        تسجيل {label} جديد ({unit})
      </label>
      <div>
        <input
          id={`journey-record-${kind}`}
          type="number"
          inputMode="decimal"
          step="0.1"
          min="0.1"
          max={kind === "weight" ? 500 : 300}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          required
          placeholder={`القيمة بـ${unit}`}
        />
        <button type="submit">حفظ التسجيل</button>
      </div>
      {feedback ? <p role="status">{feedback}</p> : null}
    </form>
  );
}

export function JourneyProgressSection(props: Props) {
  const { expanded = false } = props;
  const data = useJourneyProgress(props);
  const { series, kind } = data;
  const stats = comparison(series);
  const [historyLimit, setHistoryLimit] = useState(20);
  const tabId = useId();
  useEffect(() => setHistoryLimit(20), [series.id]);
  const loading = Boolean(props.loadingProfile || props.userId === "guest" || data.loading);
  return (
    <section
      className={expanded ? "home-journey" : "home-journey home-journey--summary"}
      aria-label={expanded ? "سجل رحلتك نحو هدفك" : "رحلتك نحو هدفك"}
      id={expanded ? "journey-details" : undefined}
    >
      <div className="journey-heading">
        <h2>{expanded ? "سجل رحلتك نحو هدفك" : "رحلتك نحو هدفك"}</h2>
        <span>{props.goalLabel}</span>
      </div>
      <div className="journey-card">
        <div className="journey-value-row">
          <div className="journey-value">
            <span>{kind === "strength" ? "قوتك" : series.title}</span>
            <div aria-live="polite">
              <strong className={loading ? "journey-loading-value" : undefined}>
                {loading ? "—" : formatJourneyValue(stats.current)}
              </strong>
              <small>{series.unit}</small>
            </div>
          </div>
          <div className="journey-change">
            <span>التغير منذ البداية</span>
            <strong dir="auto">
              {loading ? "—" : formatJourneyValue(stats.change, true)}
              <small>{series.unit}</small>
            </strong>
          </div>
        </div>
        <div className="journey-tabs" role="tablist" aria-label="مؤشر متابعة التطور">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              id={`${tabId}-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={kind === tab.id}
              aria-controls={`${tabId}-panel`}
              onClick={() => data.choose({ kind: tab.id })}
            >
              <tab.Icon aria-hidden />
              {tab.label}
            </button>
          ))}
        </div>
        <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${kind}`}>
          {kind === "measurements" ? (
            <label className="journey-picker">
              <span>القياس</span>
              <select
                value={data.measurement}
                onChange={(e) => data.choose({ measurement: e.target.value as CircumferenceKey })}
              >
                {CIRCUMFERENCES.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === "strength" && data.strengthOptions.length > 0 ? (
            <label className="journey-picker">
              <span>مقارنة الأداء</span>
              <select
                value={series.id}
                onChange={(e) => data.choose({ strengthId: e.target.value })}
              >
                {data.strengthOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.title} — {option.detail}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === "strength" && series.points.length > 0 ? (
            <p className="journey-comparable">نقارن التمرين نفسه: {series.detail}.</p>
          ) : null}
          {loading ? (
            <div className="journey-chart-empty" role="status">
              جارٍ تحميل سجلك…
            </div>
          ) : data.error ? (
            <div className="journey-chart-empty" role="alert">
              <span>تعذّر تحميل سجل الأداء</span>
              <button type="button" onClick={data.retry}>
                إعادة المحاولة
              </button>
            </div>
          ) : (
            <JourneyChart series={series} expanded={expanded} />
          )}
          <div className="journey-stats">
            {[
              { label: "البداية", value: stats.first },
              { label: "الحالي", value: stats.current },
              { label: "التغير", value: stats.change, change: true },
            ].map((stat) => (
              <div key={stat.label} className={stat.change ? "is-change" : undefined}>
                <span>{stat.label}</span>
                <strong dir="ltr">
                  {loading ? "—" : formatJourneyValue(stat.value, stat.change)}
                </strong>
                <small>{series.unit}</small>
              </div>
            ))}
          </div>
          {!loading && !data.error ? (
            <JourneyCoach
              series={series}
              kind={kind}
              goalId={props.goalId}
              name={props.name}
              gender={props.gender}
            />
          ) : null}
          {expanded ? (
            <>
              {!loading && !data.error ? <JourneyPeriodComparison series={series} /> : null}
              {!loading && !data.error ? (
                <JourneyRecorder userId={props.userId} kind={kind} measurement={data.measurement} />
              ) : null}
              <div className="journey-history">
                <h3>السجل حسب التاريخ</h3>
                {series.points.length ? (
                  <>
                    <table>
                      <thead>
                        <tr>
                          <th>التاريخ</th>
                          <th>{kind === "strength" ? "الأداء" : "القيمة"}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...series.points]
                          .reverse()
                          .slice(0, historyLimit)
                          .map((point) => (
                            <tr key={point.id}>
                              <td>
                                {formatJourneyDate(point.date)}
                                {point.source === "assessment" ? (
                                  <small>التقييم الأولي</small>
                                ) : null}
                              </td>
                              <td>
                                {formatJourneyValue(point.value)} {series.unit}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    {series.points.length > historyLimit ? (
                      <button
                        type="button"
                        className="journey-more"
                        onClick={() => setHistoryLimit((n) => n + 20)}
                      >
                        عرض تسجيلات أقدم
                      </button>
                    ) : null}
                  </>
                ) : (
                  <p>لم تسجّل بيانات لهذا المؤشر بعد.</p>
                )}
              </div>
              <p className="journey-storage-note">
                الأوزان والقياسات المسجّلة هنا محفوظة على هذا الجهاز؛ أداء الحصص يُقرأ من حسابك.
              </p>
            </>
          ) : (
            <Link to="/app/progress" hash="journey-details" className="journey-detail-link">
              عرض تطورك بالكامل
              <ChevronLeft aria-hidden />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}

/** The detailed page shares the same data, selectors and chart as the home summary. */
export function JourneyProgressDetails({ userId, name }: { userId: string; name: string }) {
  const profile = useQuery({
    queryKey: PROFILE_DETAILS_KEY,
    queryFn: fetchMyProfileDetails,
    staleTime: 30_000,
  });
  const training = useQuery({
    queryKey: PROFILE_TRAINING_KEY,
    queryFn: fetchMyTrainingProfile,
    staleTime: 30_000,
  });
  const owned = profile.data?.id === userId;
  const answers = owned ? training.data?.answers : undefined;
  const gender = answers?.gender === "male" || answers?.gender === "female" ? answers.gender : null;
  return (
    <JourneyProgressSection
      expanded
      userId={userId}
      name={name}
      goalId={answers?.goalId ?? null}
      gender={gender}
      goalLabel={resolveClientGoalLabelForGender(
        gender,
        answers?.goalId,
        owned ? training.data?.goal : null,
        owned ? profile.data?.goal : null,
      )}
      baselineWeight={answers?.weightKg ?? null}
      baselineDate={
        owned
          ? (training.data?.completedAt ??
            profile.data?.programStartDate ??
            profile.data?.createdAt ??
            null)
          : null
      }
      loadingProfile={profile.isPending || training.isPending}
    />
  );
}

import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronLeft,
  ClipboardCheck,
  CreditCard,
  Crown,
  Dumbbell,
  LifeBuoy,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Salad,
  Sparkles,
  UserPlus,
  UserRound,
  ShieldCheck,
  Lock,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  TIER_LABEL,
  type ActionItem,
  type ActionKind,
  type InboxBand,
} from "@/lib/admin/admin-action-inbox";
import { cn } from "@/lib/utils";

/**
 * Admin home — «Focus» design (owner pick, 2026-11-29): one big card for the single most important
 * thing, swipe/tap «تم» or «لاحقاً» to move on, the rest of the queue below, then all management
 * shortcuts. Warm brand palette.
 */

const C = {
  bg: "#FBF6EF",
  ink: "#1F1A14",
  mute: "#8C8173",
  acc: "#F26B1D",
  deep: "#2A1E14",
  sand: "#F4ECE2",
  line: "#EDE3D6",
};

const BAND_META: Record<InboxBand, { label: string; dot: string }> = {
  urgent: { label: "عاجل", dot: "#EF4444" },
  today: { label: "اليوم", dot: "#F59E0B" },
  week: { label: "هذا الأسبوع", dot: "#A8A29E" },
};

const KIND_META: Record<
  ActionKind,
  { label: string; icon: (cls: string) => ReactNode; guide: string; cta?: string }
> = {
  activation: {
    label: "طلب تفعيل",
    icon: (c) => <Sparkles className={c} />,
    guide: "تأكد من وصول الدفع على واتساب، ثم فعّل الباقة بضغطة.",
  },
  message: {
    label: "رسالة",
    icon: (c) => <MessageSquare className={c} />,
    guide: "العميل ينتظر ردك في المحادثة.",
  },
  payment: {
    label: "مشكلة دفع",
    icon: (c) => <CreditCard className={c} />,
    guide: "دفعة تحتاج مراجعة قبل أن تؤثر على اشتراك العميل.",
  },
  no_program: {
    label: "بلا برنامج",
    icon: (c) => <Dumbbell className={c} />,
    guide: "مشترك مدفوع لا يملك برنامج تدريب نشط — عيّن له قالباً من صفحة التدريب.",
  },
  support: {
    label: "دعم",
    icon: (c) => <LifeBuoy className={c} />,
    guide: "تذكرة دعم مفتوحة تنتظر المعالجة.",
  },
  new_member: {
    label: "عضو جديد",
    icon: (c) => <UserPlus className={c} />,
    guide: "رسالة ترحيب شخصية في أول 72 ساعة ترفع فرصة الاشتراك.",
    cta: "رحّب عبر واتساب",
  },
  renewal: {
    label: "تجديد",
    icon: (c) => <CalendarClock className={c} />,
    guide: "الاشتراك ينتهي خلال أيام — ذكّره بلطف بالمرحلة التالية.",
    cta: "ذكّره عبر واتساب",
  },
  safety: {
    label: "تعديل أمان",
    icon: (c) => <ShieldCheck className={c} />,
    guide:
      "النظام استبدل تمارين غير آمنة لإصابة العميل أو مكان تدريبه. راجعها في تبويب التدريب، ثم اضغط «تم».",
  },
  awaiting_template: {
    label: "ينتظر قالباً",
    icon: (c) => <Lock className={c} />,
    guide: "العميل لن يحصل على برنامج حتى تحدد قالباً لهدفه في «البرامج التدريبية».",
  },
  reviews: {
    label: "مراجعة برامج",
    icon: (c) => <ClipboardCheck className={c} />,
    guide: "الاختيار التلقائي لم يجد تطابقاً كاملاً — راجع وأكّد.",
  },
};

const TIER_STYLE: Record<string, { bg: string; fg: string }> = {
  vip: { bg: "#F5C451", fg: "#2A1E14" },
  premium: { bg: "rgba(255,255,255,.14)", fg: "#FFD7BD" },
  essential: { bg: "rgba(255,255,255,.14)", fg: "#BBF7D0" },
  free: { bg: "rgba(255,255,255,.1)", fg: "#D6C9B8" },
};

function age(at: string | null): string {
  if (!at) return "";
  const diff = Date.now() - Date.parse(at);
  if (!Number.isFinite(diff)) return "";
  const future = diff < 0;
  const m = Math.round(Math.abs(diff) / 60000);
  const text =
    m < 60 ? `${m} د` : m < 1440 ? `${Math.round(m / 60)} س` : `${Math.round(m / 1440)} يوم`;
  return future ? `بعد ${text}` : `منذ ${text}`;
}

function initials(name: string) {
  const parts = name
    .replace(/@.*/, "")
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "؟";
}

function clientTab(kind: ActionKind): "training" | "membership" | "overview" {
  if (kind === "no_program" || kind === "safety") return "training";
  if (kind === "activation" || kind === "renewal") return "membership";
  return "overview";
}

/* session-local state: «تم» for items with no server dismissal, and today's handled count */
const LOCAL_DONE_KEY = "cc-focus-done";
const HANDLED_KEY = () => `cc-focus-handled:${new Date().toISOString().slice(0, 10)}`;
/** Today's «تم» log (snapshot of each item) so a mistaken «تم» can be restored. */
const DONE_LOG_KEY = () => `cc-focus-done-log:${new Date().toISOString().slice(0, 10)}`;
type DoneEntry = { item: ActionItem; at: string };

function readJson<T>(storage: () => Storage, key: string, fallback: T): T {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(storage: () => Storage, key: string, value: unknown) {
  try {
    storage().setItem(key, JSON.stringify(value));
  } catch {
    /* private mode — ignore */
  }
}

type Filter = "all" | InboxBand;

export function ActionInbox({
  items,
  loading,
  error,
  greeting,
  onRefresh,
  onActivate,
  onDismiss,
  onRestore,
}: {
  items: ActionItem[];
  loading: boolean;
  error: string | null;
  greeting: string;
  onRefresh: () => void;
  onActivate: (item: ActionItem) => void;
  onDismiss: (item: ActionItem) => Promise<void>;
  /** Undo a server-side «تم» (deletes the dismissal). */
  onRestore?: (item: ActionItem) => Promise<void>;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [later, setLater] = useState<string[]>([]);
  const [localDone, setLocalDone] = useState<string[]>(() =>
    readJson(() => sessionStorage, LOCAL_DONE_KEY, [] as string[]),
  );
  const [handled, setHandled] = useState<number>(() =>
    readJson(() => localStorage, HANDLED_KEY(), 0),
  );
  const [exitDir, setExitDir] = useState<1 | -1>(1);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => writeJson(() => sessionStorage, LOCAL_DONE_KEY, localDone), [localDone]);
  useEffect(() => writeJson(() => localStorage, HANDLED_KEY(), handled), [handled]);
  const [doneLog, setDoneLog] = useState<DoneEntry[]>(() =>
    readJson(() => localStorage, DONE_LOG_KEY(), [] as DoneEntry[]),
  );
  useEffect(() => writeJson(() => localStorage, DONE_LOG_KEY(), doneLog), [doneLog]);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);

  const restore = async (entry: DoneEntry) => {
    setRestoring(entry.item.id);
    try {
      if (entry.item.dismissKey && onRestore) await onRestore(entry.item);
      setLocalDone((d) => d.filter((id) => id !== entry.item.id));
      setDoneLog((log) => log.filter((e) => e.item.id !== entry.item.id));
      setHandled((h) => Math.max(0, h - 1));
    } finally {
      setRestoring(null);
    }
  };

  const open = useMemo(() => items.filter((i) => !localDone.includes(i.id)), [items, localDone]);
  const counts = useMemo(
    () => ({
      all: open.length,
      urgent: open.filter((i) => i.band === "urgent").length,
      today: open.filter((i) => i.band === "today").length,
      week: open.filter((i) => i.band === "week").length,
    }),
    [open],
  );

  const queue = useMemo(() => {
    const base = open.filter((i) => filter === "all" || i.band === filter);
    const rank = (i: ActionItem) =>
      i.id === focusId ? -1 : later.includes(i.id) ? 1000 + later.indexOf(i.id) : 0;
    return [...base].sort((a, b) => rank(a) - rank(b));
  }, [open, filter, focusId, later]);

  const current = queue[0] ?? null;
  const rest = queue.slice(1);
  const visibleRest = showAll ? rest : rest.slice(0, 4);
  const total = handled + counts.all;
  const pct = total ? Math.round((handled / total) * 100) : 100;

  const next = (dir: 1 | -1) => {
    setExitDir(dir);
    setFocusId(null);
  };

  const markDone = async (item: ActionItem) => {
    if (busy) return;
    setBusy(true);
    try {
      next(1);
      if (item.dismissKey) await onDismiss(item);
      else setLocalDone((d) => [...d, item.id]);
      setHandled((h) => h + 1);
      setDoneLog((log) =>
        [{ item, at: new Date().toISOString() }, ...log.filter((e) => e.item.id !== item.id)].slice(
          0,
          60,
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const snooze = (item: ActionItem) => {
    next(-1);
    setLater((l) => [...l.filter((x) => x !== item.id), item.id]);
  };

  return (
    <div
      dir="rtl"
      className="mx-auto w-full min-w-0 max-w-xl pb-28"
      style={{ gridColumn: "1 / -1", color: C.ink }}
    >
      {/* header */}
      <header className="flex items-start gap-3 px-1 pt-1">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold" style={{ color: C.mute }}>
            {greeting} 👋
          </p>
          <h1 className="text-[24px] font-black leading-tight">
            {loading && !items.length
              ? "نجهّز يومك…"
              : counts.all
                ? `باقي ${counts.all} ${counts.all === 1 ? "مهمة" : counts.all <= 10 ? "مهام" : "مهمة"}`
                : "أنهيت كل شيء 🎉"}
          </h1>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          aria-label="تحديث"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white shadow-sm"
        >
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </button>
      </header>

      {/* progress */}
      <div className="mt-3 px-1">
        <div className="h-2 overflow-hidden rounded-full" style={{ background: C.line }}>
          <motion.div
            className="h-full rounded-full"
            style={{ background: C.acc }}
            initial={false}
            animate={{ width: `${pct}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
          />
        </div>
        <p className="mt-1 text-[11px] font-bold" style={{ color: C.mute }}>
          أنجزت اليوم {handled} · {pct}%
        </p>
      </div>

      {/* band filter */}
      <div className="mt-3 grid grid-cols-4 gap-1.5 px-1">
        {(
          [
            ["all", "الكل", counts.all, C.ink],
            ["urgent", "عاجل", counts.urgent, BAND_META.urgent.dot],
            ["today", "اليوم", counts.today, BAND_META.today.dot],
            ["week", "الأسبوع", counts.week, BAND_META.week.dot],
          ] as const
        ).map(([id, label, n, dot]) => {
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(id);
                setFocusId(null);
                setShowAll(false);
              }}
              className="flex min-w-0 items-center justify-center gap-1 rounded-full px-1 py-2 text-[12px] font-black transition"
              style={{
                background: active ? C.deep : "#fff",
                color: active ? "#fff" : C.ink,
                boxShadow: active ? "none" : "0 1px 2px rgba(42,30,20,.06)",
              }}
            >
              {id !== "all" ? (
                <span className="h-2 w-2 rounded-full" style={{ background: dot }} />
              ) : null}
              {label}
              <span style={{ opacity: 0.6 }}>{n}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <p
          role="alert"
          className="mx-1 mt-3 rounded-2xl bg-red-50 p-3 text-[13px] font-bold text-red-700"
        >
          {error}
        </p>
      ) : null}

      {/* focus card */}
      <div className="relative mt-4" style={{ minHeight: current || loading ? 300 : 0 }}>
        <AnimatePresence mode="popLayout" custom={exitDir} initial={false}>
          {current ? (
            <FocusCard
              key={current.id}
              item={current}
              exitDir={exitDir}
              busy={busy}
              onActivate={() => onActivate(current)}
              onDone={() => void markDone(current)}
              onLater={() => snooze(current)}
              onWhatsappSent={() => {
                if (current.dismissKey) void markDone(current);
              }}
            />
          ) : loading ? (
            <div
              key="skeleton"
              className="h-[300px] animate-pulse rounded-[28px]"
              style={{ background: C.line }}
            />
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="rounded-[28px] bg-white p-8 text-center shadow-sm"
            >
              <p className="text-[44px]">🎉</p>
              <p className="mt-2 text-[18px] font-black">
                {filter === "all" ? "كل شيء تحت السيطرة" : "لا شيء في هذا القسم"}
              </p>
              <p className="mt-1 text-[13px] font-semibold" style={{ color: C.mute }}>
                سيظهر هنا أي طلب تفعيل أو رسالة أو عميل يحتاجك.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* queue */}
      {rest.length ? (
        <section className="mt-5 px-1">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-black" style={{ color: C.mute }}>
              التالي
            </p>
            <p className="text-[11px] font-bold" style={{ color: C.mute }}>
              اضغط أي مهمة لفتحها
            </p>
          </div>
          <motion.ul layout className="space-y-1.5">
            <AnimatePresence initial={false}>
              {visibleRest.map((item) => (
                <motion.li
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setExitDir(-1);
                      setFocusId(item.id);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="flex w-full items-center gap-2.5 rounded-2xl bg-white px-3 py-2.5 text-right shadow-sm active:scale-[0.99]"
                  >
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[12px] font-black"
                      style={{ background: C.sand, color: C.acc }}
                    >
                      {KIND_META[item.kind].icon("h-4 w-4")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-black">
                          <bdi>{item.title}</bdi>
                        </span>
                        {item.tier && item.tier !== "free" ? (
                          <span
                            className="shrink-0 rounded-full px-1.5 text-[9px] font-black"
                            style={{
                              background: item.tier === "vip" ? "#F5C451" : C.sand,
                              color: item.tier === "vip" ? C.deep : C.mute,
                            }}
                          >
                            {TIER_LABEL[item.tier]}
                          </span>
                        ) : null}
                      </span>
                      <span
                        className="block truncate text-[11px] font-semibold"
                        style={{ color: C.mute }}
                      >
                        {item.reason}
                      </span>
                    </span>
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: BAND_META[item.band].dot }}
                    />
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </motion.ul>
          {rest.length > 4 ? (
            <button
              type="button"
              onClick={() => setShowAll((s) => !s)}
              className="mt-2 w-full rounded-2xl py-2.5 text-[12px] font-black"
              style={{ background: C.sand, color: C.acc }}
            >
              {showAll ? "عرض أقل" : `عرض الكل (${rest.length})`}
            </button>
          ) : null}
        </section>
      ) : null}

      {/* done today — restore a mistaken «تم» */}
      {doneLog.length ? (
        <section className="mt-5 px-1">
          <button
            type="button"
            onClick={() => setDoneOpen((o) => !o)}
            className="flex w-full items-center justify-between rounded-2xl bg-white px-4 py-3 text-[13px] font-black shadow-sm"
            style={{ color: C.ink }}
            aria-expanded={doneOpen}
          >
            <span className="flex items-center gap-2">
              <Check className="h-4 w-4" style={{ color: "#16A34A" }} />
              أنجزت اليوم ({doneLog.length})
            </span>
            <span className="text-[11px] font-bold" style={{ color: C.mute }}>
              {doneOpen ? "إخفاء" : "عرض وإرجاع"}
            </span>
          </button>
          <AnimatePresence initial={false}>
            {doneOpen ? (
              <motion.ul
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-1.5 space-y-1.5 overflow-hidden"
              >
                {doneLog.map((entry) => (
                  <li
                    key={entry.item.id}
                    className="flex items-center gap-2.5 rounded-2xl bg-white px-3 py-2.5 shadow-sm"
                  >
                    <span
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                      style={{ background: "#ECFDF3", color: "#16A34A" }}
                    >
                      {KIND_META[entry.item.kind].icon("h-4 w-4")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-black">
                        <bdi>{entry.item.title}</bdi>
                      </span>
                      <span
                        className="block truncate text-[11px] font-semibold"
                        style={{ color: C.mute }}
                      >
                        {KIND_META[entry.item.kind].label} · {age(entry.at)}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={restoring === entry.item.id}
                      onClick={() => void restore(entry)}
                      className="shrink-0 rounded-xl px-3 py-2 text-[12px] font-black disabled:opacity-50"
                      style={{ background: C.sand, color: C.acc }}
                    >
                      {restoring === entry.item.id ? "…" : "إرجاع"}
                    </button>
                  </li>
                ))}
              </motion.ul>
            ) : null}
          </AnimatePresence>
        </section>
      ) : null}

      {/* management shortcuts */}
      <section className="mt-6 px-1">
        <p className="mb-2 text-[13px] font-black" style={{ color: C.mute }}>
          الإدارة
        </p>
        <div className="grid grid-cols-4 gap-2">
          <Shortcut to="/admin/clients" label="العملاء" icon={<Users className="h-5 w-5" />} />
          <Shortcut
            to="/admin/messages"
            label="الرسائل"
            icon={<MessageSquare className="h-5 w-5" />}
          />
          <Shortcut
            to="/admin/templates"
            label="البرامج التدريبية"
            icon={<Dumbbell className="h-5 w-5" />}
          />
          <Shortcut
            to="/admin/nutrition/templates"
            label="قوالب التغذية"
            icon={<Salad className="h-5 w-5" />}
          />
          <Shortcut to="/admin/memberships" label="العضويات" icon={<Crown className="h-5 w-5" />} />
          <Shortcut
            to="/admin/payments"
            label="المدفوعات"
            icon={<CreditCard className="h-5 w-5" />}
          />
          <Shortcut to="/admin/support" label="الدعم" icon={<LifeBuoy className="h-5 w-5" />} />
          <Shortcut
            to="/admin/training/reviews"
            label="المراجعات"
            icon={<ClipboardCheck className="h-5 w-5" />}
          />
        </div>
      </section>
    </div>
  );
}

function Shortcut({ to, label, icon }: { to: string; label: string; icon: ReactNode }) {
  return (
    <Link
      to={to}
      className="grid justify-items-center gap-1.5 rounded-2xl bg-white px-1 py-3 text-center text-[10.5px] font-black shadow-sm active:scale-95"
      style={{ color: C.ink }}
    >
      <span
        className="grid h-10 w-10 place-items-center rounded-xl"
        style={{ background: C.sand, color: C.acc }}
      >
        {icon}
      </span>
      <span className="leading-tight">{label}</span>
    </Link>
  );
}

function FocusCard({
  item,
  exitDir,
  busy,
  onActivate,
  onDone,
  onLater,
  onWhatsappSent,
}: {
  item: ActionItem;
  exitDir: 1 | -1;
  busy: boolean;
  onActivate: () => void;
  onDone: () => void;
  onLater: () => void;
  onWhatsappSent: () => void;
}) {
  const meta = KIND_META[item.kind];
  const band = BAND_META[item.band];
  const tier = item.tier ? TIER_STYLE[item.tier] : null;
  const [drag, setDrag] = useState(0);
  // Activation and «waiting for a template» close only by doing the action itself.
  const canDone = item.kind !== "activation" && item.kind !== "awaiting_template";

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > 110 && canDone) onDone();
    else if (info.offset.x < -110) onLater();
    setDrag(0);
  };

  const primaryClass =
    "flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-black text-white active:scale-[0.98]";
  const primaryStyle = { background: C.acc, boxShadow: "0 10px 24px rgba(242,107,29,.35)" };

  let primary: ReactNode;
  if (item.kind === "activation") {
    primary = (
      <button type="button" onClick={onActivate} className={primaryClass} style={primaryStyle}>
        <Sparkles className="h-5 w-5" /> {item.primaryLabel}
      </button>
    );
  } else if ((item.kind === "new_member" || item.kind === "renewal") && item.whatsapp) {
    primary = (
      <a
        href={item.whatsapp}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => window.setTimeout(onWhatsappSent, 400)}
        className={primaryClass}
        style={{
          ...primaryStyle,
          background: "#22C35E",
          boxShadow: "0 10px 24px rgba(34,195,94,.3)",
        }}
      >
        <MessageCircle className="h-5 w-5" /> {meta.cta}
      </a>
    );
  } else if (
    item.clientId &&
    (item.kind === "no_program" ||
      item.kind === "renewal" ||
      item.kind === "new_member" ||
      item.kind === "safety")
  ) {
    primary = (
      <Link
        to="/admin/clients/$clientId"
        params={{ clientId: item.clientId }}
        search={{ tab: clientTab(item.kind) }}
        className={primaryClass}
        style={primaryStyle}
      >
        {meta.icon("h-5 w-5")} {item.primaryLabel}
      </Link>
    );
  } else if (item.href) {
    primary = (
      <Link to={item.href} className={primaryClass} style={primaryStyle}>
        {meta.icon("h-5 w-5")} {item.primaryLabel}
      </Link>
    );
  }

  return (
    <motion.article
      layout
      custom={exitDir}
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.6}
      onDrag={(_, info) => setDrag(info.offset.x)}
      onDragEnd={onDragEnd}
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1, rotate: drag / 40 }}
      exit={{ opacity: 0, x: exitDir * 320, rotate: exitDir * 8, transition: { duration: 0.25 } }}
      transition={{ type: "spring", stiffness: 260, damping: 26 }}
      className="relative touch-pan-y select-none overflow-hidden rounded-[28px] p-5 text-white"
      style={{ background: C.deep, boxShadow: "0 20px 40px rgba(42,30,20,.25)" }}
    >
      {/* swipe hints */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 flex w-24 items-center justify-center text-[12px] font-black"
        style={{
          opacity: Math.min(1, Math.max(0, -drag / 110)),
          background: "linear-gradient(90deg, rgba(255,255,255,.18), transparent)",
        }}
      >
        لاحقاً
      </div>
      {canDone ? (
        <div
          className="pointer-events-none absolute inset-y-0 right-0 flex w-24 items-center justify-center text-[12px] font-black"
          style={{
            opacity: Math.min(1, Math.max(0, drag / 110)),
            background: "linear-gradient(270deg, rgba(34,197,94,.35), transparent)",
          }}
        >
          ✓ تم
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black"
            style={{ background: item.band === "urgent" ? C.acc : "rgba(255,255,255,.12)" }}
          >
            {item.band === "urgent" ? (
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
              </span>
            ) : null}
            {band.label}
          </span>
          <span
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold"
            style={{ background: "rgba(255,255,255,.08)", color: "#D6C9B8" }}
          >
            {meta.icon("h-3.5 w-3.5")}
            {meta.label}
          </span>
        </div>
        {tier && item.tier ? (
          <span
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black"
            style={{ background: tier.bg, color: tier.fg }}
          >
            {item.tier === "vip" ? <Crown className="h-3 w-3" /> : null}
            {TIER_LABEL[item.tier] ?? item.tier}
          </span>
        ) : null}
      </div>

      <div className="mt-5 flex items-center gap-3">
        <span
          className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px] text-[18px] font-black"
          style={{ background: "rgba(255,255,255,.1)" }}
        >
          {item.kind === "reviews" ? meta.icon("h-6 w-6") : initials(item.title)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[20px] font-black">
            <bdi>{item.title}</bdi>
          </p>
          <p className="text-[13px] font-semibold" style={{ color: "#D6C9B8" }}>
            {item.reason}
            {item.at ? <span style={{ opacity: 0.7 }}> · {age(item.at)}</span> : null}
          </p>
        </div>
      </div>

      <p
        className="mt-4 rounded-2xl px-3 py-2.5 text-[12px] font-semibold leading-relaxed"
        style={{ background: "rgba(255,255,255,.06)", color: "#E9DFD2" }}
      >
        💡 {meta.guide}
      </p>

      <div className="mt-4">{primary}</div>

      <div className="mt-2 flex gap-2">
        {canDone ? (
          <button
            type="button"
            disabled={busy}
            onClick={onDone}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl text-[13px] font-black disabled:opacity-50"
            style={{ background: "rgba(255,255,255,.1)" }}
          >
            <Check className="h-4 w-4" /> تم
          </button>
        ) : null}
        <button
          type="button"
          onClick={onLater}
          className="flex h-11 flex-1 items-center justify-center gap-1 rounded-2xl text-[13px] font-black"
          style={{ background: "rgba(255,255,255,.1)" }}
        >
          لاحقاً <ChevronLeft className="h-4 w-4" />
        </button>
        {item.whatsapp && item.kind !== "new_member" && item.kind !== "renewal" ? (
          <a
            href={item.whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="واتساب"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
            style={{ background: "rgba(34,195,94,.18)", color: "#4ADE80" }}
          >
            <MessageCircle className="h-5 w-5" />
          </a>
        ) : null}
        {item.clientId ? (
          <Link
            to="/admin/clients/$clientId"
            params={{ clientId: item.clientId }}
            search={{ tab: clientTab(item.kind) }}
            aria-label="ملف العميل"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
            style={{ background: "rgba(255,255,255,.1)" }}
          >
            <UserRound className="h-5 w-5" />
          </Link>
        ) : null}
      </div>
      <p className="mt-3 text-center text-[10.5px] font-bold" style={{ color: "#8C8173" }}>
        {canDone ? "اسحب يميناً = تم · يساراً = لاحقاً" : "اسحب يساراً = لاحقاً"}
      </p>
    </motion.article>
  );
}

export function ActivationSheet({
  item,
  onClose,
  onConfirm,
  onReject,
}: {
  item: ActionItem | null;
  onClose: () => void;
  onConfirm: (tier: "essential" | "premium" | "vip", months: 1 | 3 | 6) => Promise<void>;
  onReject: () => Promise<void>;
}) {
  const req = item?.activation;
  const [tier, setTier] = useState<"essential" | "premium" | "vip">(req?.tier ?? "essential");
  const [months, setMonths] = useState<1 | 3 | 6>(req?.months ?? 3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = req?.id;
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setTier(req?.tier ?? "essential");
    setMonths(req?.months ?? 3);
    setError(null);
  }
  const monthsOptions: Array<1 | 3 | 6> = tier === "essential" ? [1, 3, 6] : [3, 6];
  return (
    <AnimatePresence>
      {item && req ? (
        <>
          <motion.div
            className="fixed inset-0 bg-black/40"
            style={{ zIndex: 80 }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            dir="rtl"
            className="fixed inset-x-0 bottom-0 mx-auto max-w-lg rounded-t-3xl bg-white p-5"
            style={{ zIndex: 81, paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 20px)" }}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[18px] font-black text-slate-900">تفعيل اشتراك</p>
                <p className="text-[13px] font-bold text-slate-500">{item.title}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="grid h-9 w-9 place-items-center rounded-full bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 rounded-2xl bg-orange-50 p-3 text-[12px] font-bold text-orange-800">
              طلب العميل: {item.reason}. فعّل فقط بعد التأكد من وصول الدفع.
            </div>
            <p className="mt-4 text-[12px] font-black text-slate-700">الباقة</p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(["essential", "premium", "vip"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTier(t);
                    if (t !== "essential" && months === 1) setMonths(3);
                  }}
                  className={cn(
                    "rounded-2xl py-2.5 text-[13px] font-black ring-1",
                    tier === t
                      ? "bg-slate-900 text-white ring-slate-900"
                      : "bg-white text-slate-700 ring-slate-200",
                  )}
                >
                  {TIER_LABEL[t]}
                </button>
              ))}
            </div>
            <p className="mt-3 text-[12px] font-black text-slate-700">المدة</p>
            <div
              className="mt-1.5 grid gap-2"
              style={{ gridTemplateColumns: `repeat(${monthsOptions.length}, minmax(0,1fr))` }}
            >
              {monthsOptions.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMonths(m)}
                  className={cn(
                    "rounded-2xl py-2.5 text-[13px] font-black ring-1",
                    months === m
                      ? "bg-slate-900 text-white ring-slate-900"
                      : "bg-white text-slate-700 ring-slate-200",
                  )}
                >
                  {m === 1 ? "شهر تجربة" : `${m} أشهر`}
                </button>
              ))}
            </div>
            {error ? <p className="mt-3 text-[12px] font-bold text-red-600">{error}</p> : null}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await onConfirm(tier, months);
                } catch (e) {
                  setError(e instanceof Error ? e.message : "تعذر التفعيل");
                } finally {
                  setBusy(false);
                }
              }}
              className="mt-5 min-h-12 w-full rounded-2xl bg-orange-500 text-[15px] font-black text-white disabled:opacity-60"
            >
              {busy ? "جاري التفعيل…" : `تأكيد الدفع وتفعيل ${TIER_LABEL[tier]}`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onReject();
                } finally {
                  setBusy(false);
                }
              }}
              className="mt-2 flex w-full items-center justify-center gap-1 py-2 text-[12px] font-bold text-slate-500"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              لم يدفع — أغلق الطلب
            </button>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}

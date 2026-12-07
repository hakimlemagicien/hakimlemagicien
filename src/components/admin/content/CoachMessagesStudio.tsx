import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, Plus, Search, Trash2 } from "lucide-react";
import { AdminErrorState } from "@/components/admin/AdminPage";
import {
  createCoachMessage,
  deleteCoachMessage,
  fetchCoachMessages,
  filterCoachMessages,
  updateCoachMessage,
  type CoachMessage,
  type CoachMessageAudience,
  type CoachMessageInput,
} from "@/lib/admin/coach-messages";
import {
  APP_MESSAGE_CONTEXTS,
  deleteAppMessage,
  fetchAppMessages,
  saveAppMessage,
  type AppAdminMessage,
  type AppMessageContext,
} from "@/lib/admin/coach-messages";
import {
  createPerformanceMessage,
  deletePerformanceMessage,
  fetchPerformanceMessages,
  updatePerformanceMessage,
  type PerformanceAdminInput,
  type PerformanceAdminMessage,
} from "@/lib/admin/coach-messages";
import {
  PERFORMANCE_CATEGORIES,
  type PerformanceCategory,
} from "@/lib/platform/workout-runtime/performance-feedback";
import {
  MOTIVATION_GOAL_FAMILIES,
  MOTIVATION_SITUATIONS,
  type MotivationGoalFamily,
  type MotivationSituation,
} from "@/lib/platform/coach-motivation";
import { cn } from "@/lib/utils";

const AUDIENCES: { id: CoachMessageAudience; label: string }[] = [
  { id: "all", label: "الجميع" },
  { id: "male", label: "رجال" },
  { id: "female", label: "نساء" },
];

const EMPTY: CoachMessageInput = {
  text: "",
  audience: "male",
  goalFamily: null,
  situation: "general",
  isActive: true,
};

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-bold transition-colors",
        active
          ? "border-[#EE7620] bg-[#EE7620] text-white"
          : "border-border bg-card text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function MessageEditor({
  value,
  onChange,
  onSave,
  onCancel,
  saving,
  saveLabel,
}: {
  value: CoachMessageInput;
  onChange: (next: CoachMessageInput) => void;
  onSave: () => void;
  onCancel?: () => void;
  saving: boolean;
  saveLabel: string;
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-3">
      <textarea
        value={value.text}
        onChange={(event) => onChange({ ...value, text: event.target.value })}
        rows={3}
        dir="rtl"
        placeholder="اكتب الرسالة… استعمل {name} لاسم العميل"
        className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-[14px] leading-relaxed outline-none focus:ring-2 focus:ring-[#EE7620]/40"
      />
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {AUDIENCES.map((item) => (
          <Chip
            key={item.id}
            active={value.audience === item.id}
            onClick={() => onChange({ ...value, audience: item.id })}
          >
            {item.label}
          </Chip>
        ))}
      </div>
      <select
        value={value.situation}
        onChange={(event) =>
          onChange({ ...value, situation: event.target.value as MotivationSituation })
        }
        className="h-10 w-full rounded-xl border border-border bg-background px-2 text-[13px] font-bold"
      >
        {MOTIVATION_SITUATIONS.map((item) => (
          <option key={item.id} value={item.id}>
            متى تظهر: {item.label}
          </option>
        ))}
      </select>
      <select
        value={value.goalFamily ?? ""}
        onChange={(event) =>
          onChange({
            ...value,
            goalFamily: (event.target.value || null) as MotivationGoalFamily | null,
          })
        }
        className="h-10 w-full rounded-xl border border-border bg-background px-2 text-[13px] font-bold"
      >
        <option value="">الهدف: كل الأهداف</option>
        {MOTIVATION_GOAL_FAMILIES.map((item) => (
          <option key={item.id} value={item.id}>
            الهدف: {item.label}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || !value.text.trim()}
          onClick={onSave}
          className="h-11 flex-1 rounded-xl bg-[#EE7620] text-[14px] font-black text-white disabled:opacity-50"
        >
          {saving ? "جاري الحفظ…" : saveLabel}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="h-11 rounded-xl border border-border px-4 text-[13px] font-bold"
          >
            إلغاء
          </button>
        ) : null}
      </div>
    </div>
  );
}

type StudioTab = "intro" | "performance" | "pages";

/** Admin › المحتوى › رسائل الكوتش: intro motivation (100) + set feedback (100) libraries. */
export function CoachMessagesStudio() {
  const [tab, setTab] = useState<StudioTab>("intro");
  return (
    <div dir="rtl">
      <div className="mx-auto flex max-w-xl gap-1.5 px-3 pt-3">
        <Chip active={tab === "intro"} onClick={() => setTab("intro")}>
          رسائل بداية الحصة
        </Chip>
        <Chip active={tab === "performance"} onClick={() => setTab("performance")}>
          تقييم أداء الجولة
        </Chip>
        <Chip active={tab === "pages"} onClick={() => setTab("pages")}>
          رسائل الصفحات
        </Chip>
      </div>
      {tab === "intro" ? (
        <IntroMessagesPanel />
      ) : tab === "performance" ? (
        <PerformanceMessagesPanel />
      ) : (
        <PageMessagesPanel />
      )}
    </div>
  );
}

function IntroMessagesPanel() {
  const [messages, setMessages] = useState<CoachMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [situation, setSituation] = useState<MotivationSituation | "all">("all");
  const [audience, setAudience] = useState<CoachMessageAudience | "any">("any");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<CoachMessageInput>(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<CoachMessageInput>(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchCoachMessages()
      .then(setMessages)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "تعذر التحميل"));
  }, []);

  const visible = useMemo(
    () => filterCoachMessages(messages ?? [], { situation, audience, query }),
    [audience, messages, query, situation],
  );

  const run = async (fn: () => Promise<void>) => {
    setSaving(true);
    try {
      await fn();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  if (error && !messages) return <AdminErrorState message={error} />;
  if (!messages) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <LoaderCircle className="h-7 w-7 animate-spin text-[#EE7620]" />
      </div>
    );
  }

  const activeCount = messages.filter((item) => item.isActive).length;

  return (
    <div className="mx-auto max-w-xl space-y-3 px-3 pb-24 pt-3" dir="rtl">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[18px] font-black">رسائل الكوتش</h1>
          <p className="text-[12px] text-muted-foreground">
            تظهر رسالة واحدة في بداية كل حصة · {activeCount} مفعّلة من {messages.length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreating((value) => !value);
            setDraft(EMPTY);
          }}
          className="inline-flex h-10 items-center gap-1 rounded-xl bg-[#18181A] px-3 text-[13px] font-black text-white"
        >
          <Plus className="h-4 w-4" />
          رسالة
        </button>
      </header>

      {creating ? (
        <MessageEditor
          value={draft}
          onChange={setDraft}
          saving={saving}
          saveLabel="إضافة"
          onCancel={() => setCreating(false)}
          onSave={() =>
            run(async () => {
              const created = await createCoachMessage(draft, messages.length + 1);
              setMessages((prev) => [...(prev ?? []), created]);
              setCreating(false);
              setDraft(EMPTY);
            })
          }
        />
      ) : null}

      <label className="flex h-11 items-center gap-2 rounded-xl border border-border bg-card px-3">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="ابحث في الرسائل"
          className="min-w-0 flex-1 bg-transparent text-[14px] outline-none"
        />
      </label>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Chip active={audience === "any"} onClick={() => setAudience("any")}>
          الكل
        </Chip>
        {AUDIENCES.map((item) => (
          <Chip key={item.id} active={audience === item.id} onClick={() => setAudience(item.id)}>
            {item.label}
          </Chip>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Chip active={situation === "all"} onClick={() => setSituation("all")}>
          كل المواقف
        </Chip>
        {MOTIVATION_SITUATIONS.map((item) => (
          <Chip key={item.id} active={situation === item.id} onClick={() => setSituation(item.id)}>
            {item.label}
          </Chip>
        ))}
      </div>

      {error ? <p className="text-[12px] font-bold text-destructive">{error}</p> : null}

      <ul className="space-y-2">
        {visible.map((message) =>
          editingId === message.id ? (
            <li key={message.id}>
              <MessageEditor
                value={editDraft}
                onChange={setEditDraft}
                saving={saving}
                saveLabel="حفظ"
                onCancel={() => setEditingId(null)}
                onSave={() =>
                  run(async () => {
                    await updateCoachMessage(message.id, editDraft);
                    setMessages((prev) =>
                      (prev ?? []).map((item) =>
                        item.id === message.id
                          ? { ...item, ...editDraft, text: editDraft.text.trim() }
                          : item,
                      ),
                    );
                    setEditingId(null);
                  })
                }
              />
            </li>
          ) : (
            <li
              key={message.id}
              className={cn(
                "rounded-2xl border border-border bg-card p-3",
                !message.isActive && "opacity-55",
              )}
            >
              <button
                type="button"
                className="w-full text-right text-[14px] font-bold leading-relaxed"
                onClick={() => {
                  setEditingId(message.id);
                  setEditDraft({
                    text: message.text,
                    audience: message.audience,
                    goalFamily: message.goalFamily,
                    situation: message.situation,
                    isActive: message.isActive,
                  });
                }}
              >
                {message.text}
              </button>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {AUDIENCES.find((item) => item.id === message.audience)?.label}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {MOTIVATION_SITUATIONS.find((item) => item.id === message.situation)?.label}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {MOTIVATION_GOAL_FAMILIES.find((item) => item.id === message.goalFamily)?.label ??
                    "كل الأهداف"}
                </span>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() =>
                    run(async () => {
                      const next = { ...message, isActive: !message.isActive };
                      await updateCoachMessage(message.id, next);
                      setMessages((prev) =>
                        (prev ?? []).map((item) => (item.id === message.id ? next : item)),
                      );
                    })
                  }
                  className={cn(
                    "rounded-full px-2.5 py-1",
                    message.isActive
                      ? "bg-[#EE7620]/15 text-[#EE7620]"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {message.isActive ? "مفعّلة" : "مخفية"}
                </button>
                <button
                  type="button"
                  aria-label="حذف"
                  onClick={() => {
                    if (!window.confirm("حذف هذه الرسالة نهائياً؟")) return;
                    void run(async () => {
                      await deleteCoachMessage(message.id);
                      setMessages((prev) => (prev ?? []).filter((item) => item.id !== message.id));
                    });
                  }}
                  className="grid h-7 w-7 place-items-center rounded-full text-muted-foreground"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {visible.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-muted-foreground">
          لا توجد رسائل بهذا الفلتر
        </p>
      ) : null}
    </div>
  );
}

const PERF_EMPTY: PerformanceAdminInput = {
  text: "",
  audience: "male",
  category: "good",
  requiresLoad: false,
  isActive: true,
};

function PerformanceEditor({
  value,
  onChange,
  onSave,
  onCancel,
  saving,
  saveLabel,
}: {
  value: PerformanceAdminInput;
  onChange: (next: PerformanceAdminInput) => void;
  onSave: () => void;
  onCancel?: () => void;
  saving: boolean;
  saveLabel: string;
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-border bg-card p-3">
      <textarea
        value={value.text}
        onChange={(event) => onChange({ ...value, text: event.target.value })}
        rows={3}
        dir="rtl"
        placeholder="مثال: رائع يا {name}! {reps} تكراراً {weight_phrase}."
        className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-[14px] leading-relaxed outline-none focus:ring-2 focus:ring-[#EE7620]/40"
      />
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        متغيرات: {"{name}"} الاسم · {"{reps}"} التكرارات · {"{weight}"} الوزن · {"{weight_phrase}"}{" "}
        «بوزن 40 كغ» أو «بوزن جسمك» · {"{duration}"} المدة · {"{delta}"} الفرق عن الجولة السابقة
      </p>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {AUDIENCES.map((item) => (
          <Chip
            key={item.id}
            active={value.audience === item.id}
            onClick={() => onChange({ ...value, audience: item.id })}
          >
            {item.label}
          </Chip>
        ))}
      </div>
      <select
        value={value.category}
        onChange={(event) =>
          onChange({ ...value, category: event.target.value as PerformanceCategory })
        }
        className="h-10 w-full rounded-xl border border-border bg-background px-2 text-[13px] font-bold"
      >
        {PERFORMANCE_CATEGORIES.map((item) => (
          <option key={item.id} value={item.id}>
            متى تظهر: {item.label}
          </option>
        ))}
      </select>
      <label className="flex items-center gap-2 text-[13px] font-bold">
        <input
          type="checkbox"
          checked={value.requiresLoad}
          onChange={(event) => onChange({ ...value, requiresLoad: event.target.checked })}
          className="h-4 w-4 accent-[#EE7620]"
        />
        تذكر الحمل/الوزن (تظهر فقط في تمارين الأوزان)
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || !value.text.trim()}
          onClick={onSave}
          className="h-11 flex-1 rounded-xl bg-[#EE7620] text-[14px] font-black text-white disabled:opacity-50"
        >
          {saving ? "جاري الحفظ…" : saveLabel}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="h-11 rounded-xl border border-border px-4 text-[13px] font-bold"
          >
            إلغاء
          </button>
        ) : null}
      </div>
    </div>
  );
}

function PerformanceMessagesPanel() {
  const [messages, setMessages] = useState<PerformanceAdminMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<PerformanceCategory | "all">("all");
  const [audience, setAudience] = useState<CoachMessageAudience | "any">("any");
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<PerformanceAdminInput>(PERF_EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<PerformanceAdminInput>(PERF_EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchPerformanceMessages()
      .then(setMessages)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "تعذر التحميل"));
  }, []);

  const visible = useMemo(
    () =>
      (messages ?? []).filter(
        (message) =>
          (category === "all" || message.category === category) &&
          (audience === "any" || message.audience === audience),
      ),
    [audience, category, messages],
  );

  const run = async (fn: () => Promise<void>) => {
    setSaving(true);
    try {
      await fn();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  if (error && !messages) return <AdminErrorState message={error} />;
  if (!messages) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <LoaderCircle className="h-7 w-7 animate-spin text-[#EE7620]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-3 px-3 pb-24 pt-3" dir="rtl">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[18px] font-black">تقييم أداء الجولة</h1>
          <p className="text-[12px] text-muted-foreground">
            تظهر فوق بطاقة الراحة حسب ما سجّله العميل فعلاً ·{" "}
            {messages.filter((item) => item.isActive).length} مفعّلة من {messages.length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreating((value) => !value);
            setDraft(PERF_EMPTY);
          }}
          className="inline-flex h-10 items-center gap-1 rounded-xl bg-[#18181A] px-3 text-[13px] font-black text-white"
        >
          <Plus className="h-4 w-4" />
          رسالة
        </button>
      </header>

      {creating ? (
        <PerformanceEditor
          value={draft}
          onChange={setDraft}
          saving={saving}
          saveLabel="إضافة"
          onCancel={() => setCreating(false)}
          onSave={() =>
            run(async () => {
              const created = await createPerformanceMessage(draft, messages.length + 1);
              setMessages((prev) => [...(prev ?? []), created]);
              setCreating(false);
              setDraft(PERF_EMPTY);
            })
          }
        />
      ) : null}

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Chip active={audience === "any"} onClick={() => setAudience("any")}>
          الكل
        </Chip>
        {AUDIENCES.map((item) => (
          <Chip key={item.id} active={audience === item.id} onClick={() => setAudience(item.id)}>
            {item.label}
          </Chip>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        <Chip active={category === "all"} onClick={() => setCategory("all")}>
          كل الحالات
        </Chip>
        {PERFORMANCE_CATEGORIES.map((item) => (
          <Chip key={item.id} active={category === item.id} onClick={() => setCategory(item.id)}>
            {item.label}
          </Chip>
        ))}
      </div>

      {error ? <p className="text-[12px] font-bold text-destructive">{error}</p> : null}

      <ul className="space-y-2">
        {visible.map((message) =>
          editingId === message.id ? (
            <li key={message.id}>
              <PerformanceEditor
                value={editDraft}
                onChange={setEditDraft}
                saving={saving}
                saveLabel="حفظ"
                onCancel={() => setEditingId(null)}
                onSave={() =>
                  run(async () => {
                    await updatePerformanceMessage(message.id, editDraft);
                    setMessages((prev) =>
                      (prev ?? []).map((item) =>
                        item.id === message.id
                          ? { ...item, ...editDraft, text: editDraft.text.trim() }
                          : item,
                      ),
                    );
                    setEditingId(null);
                  })
                }
              />
            </li>
          ) : (
            <li
              key={message.id}
              className={cn(
                "rounded-2xl border border-border bg-card p-3",
                !message.isActive && "opacity-55",
              )}
            >
              <button
                type="button"
                className="w-full text-right text-[14px] font-bold leading-relaxed"
                onClick={() => {
                  setEditingId(message.id);
                  setEditDraft({
                    text: message.text,
                    audience: message.audience,
                    category: message.category,
                    requiresLoad: message.requiresLoad,
                    isActive: message.isActive,
                  });
                }}
              >
                {message.text}
              </button>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {AUDIENCES.find((item) => item.id === message.audience)?.label}
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {PERFORMANCE_CATEGORIES.find((item) => item.id === message.category)?.label}
                </span>
                {message.requiresLoad ? (
                  <span className="rounded-full bg-muted px-2 py-0.5">أوزان فقط</span>
                ) : null}
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() =>
                    run(async () => {
                      const next = { ...message, isActive: !message.isActive };
                      await updatePerformanceMessage(message.id, next);
                      setMessages((prev) =>
                        (prev ?? []).map((item) => (item.id === message.id ? next : item)),
                      );
                    })
                  }
                  className={cn(
                    "rounded-full px-2.5 py-1",
                    message.isActive
                      ? "bg-[#EE7620]/15 text-[#EE7620]"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {message.isActive ? "مفعّلة" : "مخفية"}
                </button>
                <button
                  type="button"
                  aria-label="حذف"
                  onClick={() => {
                    if (!window.confirm("حذف هذه الرسالة نهائياً؟")) return;
                    void run(async () => {
                      await deletePerformanceMessage(message.id);
                      setMessages((prev) => (prev ?? []).filter((item) => item.id !== message.id));
                    });
                  }}
                  className="grid h-7 w-7 place-items-center rounded-full text-muted-foreground"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {visible.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-muted-foreground">
          لا توجد رسائل بهذا الفلتر
        </p>
      ) : null}
    </div>
  );
}

/** Page messages (exercise library, nutrition, water, progress) — phase 07. */
function PageMessagesPanel() {
  const [messages, setMessages] = useState<AppAdminMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<AppMessageContext>("nutrition");
  const [editing, setEditing] = useState<(Omit<AppAdminMessage, "id"> & { id?: string }) | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchAppMessages()
      .then(setMessages)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "تعذر التحميل"));
  }, []);

  const contextDef = APP_MESSAGE_CONTEXTS.find((item) => item.id === context)!;
  const visible = (messages ?? []).filter((message) => message.context === context);

  const save = async () => {
    if (!editing || !editing.text.trim()) return;
    setSaving(true);
    try {
      const id = await saveAppMessage(editing, (messages?.length ?? 0) + 1);
      const saved: AppAdminMessage = { ...editing, id, text: editing.text.trim() };
      setMessages((prev) => {
        const list = prev ?? [];
        return list.some((item) => item.id === id)
          ? list.map((item) => (item.id === id ? saved : item))
          : [...list, saved];
      });
      setEditing(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  if (error && !messages) return <AdminErrorState message={error} />;
  if (!messages) {
    return (
      <div className="grid min-h-[40vh] place-items-center">
        <LoaderCircle className="h-7 w-7 animate-spin text-[#EE7620]" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-3 px-3 pb-24 pt-3" dir="rtl">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[18px] font-black">رسائل الصفحات</h1>
          <p className="text-[12px] text-muted-foreground">
            رسالة واحدة في اليوم لكل صفحة حسب حالة العميل الفعلية
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              text: "",
              audience: "all",
              context,
              condition: contextDef.conditions[0].id,
              isActive: true,
            })
          }
          className="inline-flex h-10 items-center gap-1 rounded-xl bg-[#18181A] px-3 text-[13px] font-black text-white"
        >
          <Plus className="h-4 w-4" />
          رسالة
        </button>
      </header>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {APP_MESSAGE_CONTEXTS.map((item) => (
          <Chip key={item.id} active={context === item.id} onClick={() => setContext(item.id)}>
            {item.label}
          </Chip>
        ))}
      </div>

      {editing ? (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-3">
          <textarea
            value={editing.text}
            onChange={(event) => setEditing({ ...editing, text: event.target.value })}
            rows={3}
            dir="rtl"
            placeholder="اكتب الرسالة… استعمل {name} لاسم العميل"
            className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-[14px] leading-relaxed outline-none focus:ring-2 focus:ring-[#EE7620]/40"
          />
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {AUDIENCES.map((item) => (
              <Chip
                key={item.id}
                active={editing.audience === item.id}
                onClick={() => setEditing({ ...editing, audience: item.id })}
              >
                {item.label}
              </Chip>
            ))}
          </div>
          <select
            value={editing.condition}
            onChange={(event) => setEditing({ ...editing, condition: event.target.value })}
            className="h-10 w-full rounded-xl border border-border bg-background px-2 text-[13px] font-bold"
          >
            {(APP_MESSAGE_CONTEXTS.find((item) => item.id === editing.context)?.conditions ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                متى تظهر: {item.label}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving || !editing.text.trim()}
              onClick={() => void save()}
              className="h-11 flex-1 rounded-xl bg-[#EE7620] text-[14px] font-black text-white disabled:opacity-50"
            >
              {saving ? "جاري الحفظ…" : "حفظ"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="h-11 rounded-xl border border-border px-4 text-[13px] font-bold"
            >
              إلغاء
            </button>
          </div>
        </div>
      ) : null}

      {error ? <p className="text-[12px] font-bold text-destructive">{error}</p> : null}

      <ul className="space-y-2">
        {visible.map((message) => (
          <li
            key={message.id}
            className={cn("rounded-2xl border border-border bg-card p-3", !message.isActive && "opacity-55")}
          >
            <button
              type="button"
              className="w-full text-right text-[14px] font-bold leading-relaxed"
              onClick={() => setEditing({ ...message })}
            >
              {message.text}
            </button>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span className="rounded-full bg-muted px-2 py-0.5">
                {AUDIENCES.find((item) => item.id === message.audience)?.label}
              </span>
              <span className="rounded-full bg-muted px-2 py-0.5">
                {contextDef.conditions.find((item) => item.id === message.condition)?.label ?? message.condition}
              </span>
              <span className="flex-1" />
              <button
                type="button"
                onClick={() =>
                  void saveAppMessage({ ...message, isActive: !message.isActive }).then(() =>
                    setMessages((prev) =>
                      (prev ?? []).map((item) =>
                        item.id === message.id ? { ...item, isActive: !item.isActive } : item,
                      ),
                    ),
                  )
                }
                className={cn(
                  "rounded-full px-2.5 py-1",
                  message.isActive ? "bg-[#EE7620]/15 text-[#EE7620]" : "bg-muted text-muted-foreground",
                )}
              >
                {message.isActive ? "مفعّلة" : "مخفية"}
              </button>
              <button
                type="button"
                aria-label="حذف"
                onClick={() => {
                  if (!window.confirm("حذف هذه الرسالة نهائياً؟")) return;
                  void deleteAppMessage(message.id).then(() =>
                    setMessages((prev) => (prev ?? []).filter((item) => item.id !== message.id)),
                  );
                }}
                className="grid h-7 w-7 place-items-center rounded-full text-muted-foreground"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  Bell,
  Check,
  ChevronLeft,
  ClipboardList,
  CreditCard,
  Crown,
  Dumbbell,
  Home,
  Inbox,
  LayoutGrid,
  MessageCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  EMPTY_ACTION_INBOX,
  TIER_LABEL,
  buildActionItems,
  fetchActionInbox,
  type ActionInboxPayload,
  type ActionItem,
  type ActionKind,
} from "@/lib/admin/admin-action-inbox";
import { dayGreeting } from "@/lib/admin/admin-status";
import { fetchCoachingInbox } from "@/lib/platform/coaching-messaging-api";
import type { CoachingInboxRow } from "@/lib/platform/coaching-messaging";

export const Route = createFileRoute("/dev/admin-design-lab")({
  // Local design comparison only — never served on a production build.
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw notFound();
  },
  ssr: false,
  component: AdminDesignLab,
});

/* ───────── shared data ───────── */

const KIND_ICON: Record<ActionKind, typeof Inbox> = {
  activation: Zap,
  message: MessageSquare,
  no_program: Dumbbell,
  new_member: UserPlus,
  support: Inbox,
  payment: CreditCard,
  renewal: RefreshCw,
  reviews: ClipboardList,
};

function useInboxItems() {
  const [inbox, setInbox] = useState<ActionInboxPayload>(EMPTY_ACTION_INBOX);
  const [messages, setMessages] = useState<CoachingInboxRow[]>([]);
  useEffect(() => {
    void Promise.allSettled([fetchActionInbox(), fetchCoachingInbox()]).then(([a, m]) => {
      if (a.status === "fulfilled") setInbox(a.value);
      if (m.status === "fulfilled") setMessages(m.value);
    });
  }, []);
  const items = useMemo(
    () => buildActionItems({ inbox, messages, support: [], paymentExceptions: [] }),
    [inbox, messages],
  );
  const counts = {
    urgent: items.filter((i) => i.band === "urgent").length,
    today: items.filter((i) => i.band === "today").length,
    week: items.filter((i) => i.band === "week").length,
  };
  return { items, counts, paid: inbox.paid_without_program.length + inbox.expiring_soon.length };
}

function ago(iso: string | null) {
  if (!iso) return "";
  const h = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 3_600_000));
  if (h < 1) return "الآن";
  if (h < 24) return `${h} س`;
  return `${Math.round(h / 24)} ي`;
}

function initials(name: string) {
  const parts = name
    .replace(/@.*/, "")
    .trim()
    .split(/[\s._-]+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "؟";
}

function short(item: ActionItem) {
  return item.title.replace(/@.*/, "");
}

const VARIANTS = [
  { id: 1, name: "Glass Dark", hint: "مستوحى من Linear" },
  { id: 2, name: "Feed", hint: "مستوحى من Shopify / Stripe" },
  { id: 3, name: "Focus", hint: "بطاقة واحدة في كل مرة" },
  { id: 4, name: "Coach Chat", hint: "مستوحى من WhatsApp / Trainerize" },
] as const;

function AdminDesignLab() {
  const [v, setV] = useState<number>(() => {
    const q = Number(new URLSearchParams(window.location.search).get("v"));
    return q >= 1 && q <= 4 ? q : 1;
  });
  const data = useInboxItems();
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("v", String(v));
    window.history.replaceState(null, "", url);
  }, [v]);

  return (
    <div dir="rtl" style={{ position: "fixed", inset: 0, zIndex: 90, overflow: "hidden" }}>
      {v === 1 ? <GlassDark {...data} /> : null}
      {v === 2 ? <Feed {...data} /> : null}
      {v === 3 ? <Focus {...data} /> : null}
      {v === 4 ? <CoachChat {...data} /> : null}
      {/* design switcher (preview only) */}
      <div
        style={{
          position: "fixed",
          top: 8,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 99,
          display: "flex",
          gap: 4,
          padding: 4,
          borderRadius: 999,
          background: "rgba(255,0,128,0.92)",
          boxShadow: "0 6px 20px rgba(0,0,0,.25)",
        }}
      >
        {VARIANTS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setV(x.id)}
            title={x.hint}
            style={{
              width: 30,
              height: 26,
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 900,
              color: v === x.id ? "#ff0080" : "#fff",
              background: v === x.id ? "#fff" : "transparent",
            }}
          >
            {x.id}
          </button>
        ))}
      </div>
    </div>
  );
}

type Data = ReturnType<typeof useInboxItems>;

function Scroll({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      style={{ position: "absolute", inset: 0, overflowY: "auto", paddingBottom: 120, ...style }}
    >
      {children}
    </div>
  );
}

/* ═════════ 1 · GLASS DARK (Linear) ═════════
   Dark, calm, dense list. Priority / Other tabs. Floating frosted icon-only pill tab bar. */

function GlassDark({ items, counts }: Data) {
  const [tab, setTab] = useState<"priority" | "other">("priority");
  const [nav, setNav] = useState(0);
  const list = items.filter((i) =>
    tab === "priority" ? i.band === "urgent" || i.band === "today" : i.band === "week",
  );
  const C = {
    bg: "#0B0C10",
    card: "#15171E",
    line: "#23262F",
    text: "#E8EAF0",
    mute: "#8A8F9C",
    acc: "#FF7A1A",
  };
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, color: C.text }}>
      <Scroll>
        <header
          style={{ padding: "48px 18px 10px", display: "flex", alignItems: "center", gap: 10 }}
        >
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 12, color: C.mute, fontWeight: 600 }}>{dayGreeting()}، حكيم</p>
            <h1 style={{ fontSize: 26, fontWeight: 800, letterSpacing: -0.5 }}>الوارد</h1>
          </div>
          <IconBtn bg={C.card} color={C.text}>
            <Search size={18} />
          </IconBtn>
          <IconBtn bg={C.card} color={C.text}>
            <Bell size={18} />
          </IconBtn>
        </header>
        <div style={{ display: "flex", gap: 6, padding: "0 18px 12px" }}>
          {(
            [
              ["priority", "أولوية", counts.urgent + counts.today],
              ["other", "هذا الأسبوع", counts.week],
            ] as const
          ).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                padding: "7px 14px",
                borderRadius: 999,
                fontSize: 13,
                fontWeight: 700,
                background: tab === id ? C.text : C.card,
                color: tab === id ? C.bg : C.mute,
              }}
            >
              {label} <span style={{ opacity: 0.6 }}>{n}</span>
            </button>
          ))}
        </div>
        <div style={{ margin: "0 12px", borderRadius: 18, background: C.card, overflow: "hidden" }}>
          {list.map((item, idx) => {
            const Icon = KIND_ICON[item.kind];
            const urgent = item.band === "urgent";
            return (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 14px",
                  borderTop: idx ? `1px solid ${C.line}` : "none",
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 9,
                    background: urgent ? C.acc : "transparent",
                    flexShrink: 0,
                  }}
                />
                <Icon size={17} color={urgent ? C.acc : C.mute} style={{ flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p
                    style={{
                      fontSize: 14,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    <bdi>{short(item)}</bdi>
                    {item.tier && item.tier !== "free" ? (
                      <span
                        style={{
                          fontSize: 10,
                          color: item.tier === "vip" ? "#F5C451" : C.mute,
                          marginInlineStart: 6,
                        }}
                      >
                        {TIER_LABEL[item.tier]}
                      </span>
                    ) : null}
                  </p>
                  <p
                    style={{
                      fontSize: 12,
                      color: C.mute,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {item.reason}
                  </p>
                </div>
                <span style={{ fontSize: 11, color: C.mute }}>{ago(item.at)}</span>
              </div>
            );
          })}
          {!list.length ? (
            <p style={{ padding: 24, textAlign: "center", color: C.mute }}>لا شيء هنا ✨</p>
          ) : null}
        </div>
        <p style={{ textAlign: "center", fontSize: 11, color: C.mute, marginTop: 12 }}>
          اسحب السطر لليسار للإنجاز · لليمين للتأجيل
        </p>
      </Scroll>
      {/* floating frosted pill */}
      <nav
        style={{
          position: "absolute",
          bottom: 22,
          right: 16,
          display: "flex",
          gap: 2,
          padding: 6,
          borderRadius: 999,
          background: "rgba(30,32,40,0.72)",
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
          border: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        {[Inbox, Users, MessageSquare, Dumbbell, LayoutGrid].map((I, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setNav(i)}
            style={{
              width: 48,
              height: 44,
              borderRadius: 999,
              display: "grid",
              placeItems: "center",
              background: nav === i ? "rgba(255,255,255,0.14)" : "transparent",
              color: nav === i ? "#fff" : C.mute,
              position: "relative",
            }}
          >
            <I size={20} />
            {i === 0 && counts.urgent ? <Dot color={C.acc} /> : null}
          </button>
        ))}
      </nav>
      <button
        type="button"
        style={{
          position: "absolute",
          bottom: 28,
          left: 16,
          width: 48,
          height: 48,
          borderRadius: 999,
          background: C.acc,
          color: "#fff",
          display: "grid",
          placeItems: "center",
          boxShadow: "0 8px 24px rgba(255,122,26,.4)",
        }}
      >
        <Plus size={22} />
      </button>
    </div>
  );
}

/* ═════════ 2 · FEED (Shopify / Stripe) ═════════
   Light, business overview first (KPIs), then "things to do" as task cards, then quick create. */

function Feed({ items, counts, paid }: Data) {
  const [nav, setNav] = useState(0);
  const C = {
    bg: "#F4F5F7",
    card: "#FFFFFF",
    text: "#111827",
    mute: "#6B7280",
    acc: "#2F6BFF",
    ok: "#0E9F6E",
  };
  const groups = [
    { label: "تفعيلات ورسائل عاجلة", band: "urgent" as const, color: "#E11D48" },
    { label: "اليوم", band: "today" as const, color: "#F59E0B" },
    { label: "هذا الأسبوع", band: "week" as const, color: C.mute },
  ];
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, color: C.text }}>
      <Scroll>
        <header
          style={{ padding: "48px 18px 6px", display: "flex", alignItems: "center", gap: 10 }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: C.text,
              color: "#fff",
              display: "grid",
              placeItems: "center",
              fontWeight: 900,
            }}
          >
            M
          </div>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 15, fontWeight: 800 }}>MAAKFIT</p>
            <p style={{ fontSize: 11, color: C.mute }}>{dayGreeting()}، حكيم</p>
          </div>
          <IconBtn bg={C.card} color={C.text}>
            <Bell size={18} />
          </IconBtn>
        </header>
        {/* KPI strip */}
        <div style={{ display: "flex", gap: 10, overflowX: "auto", padding: "10px 18px" }}>
          {[
            {
              l: "مهام مفتوحة",
              v: counts.urgent + counts.today + counts.week,
              s: `${counts.urgent} عاجلة`,
              c: "#E11D48",
            },
            { l: "مشتركون يحتاجون متابعة", v: paid, s: "برنامج / تجديد", c: C.acc },
            {
              l: "أعضاء جدد (72س)",
              v: items.filter((i) => i.kind === "new_member").length,
              s: "رحّب بهم",
              c: C.ok,
            },
          ].map((k) => (
            <div
              key={k.l}
              style={{
                minWidth: 150,
                padding: 14,
                borderRadius: 16,
                background: C.card,
                boxShadow: "0 1px 2px rgba(0,0,0,.05)",
              }}
            >
              <p style={{ fontSize: 11, color: C.mute, fontWeight: 600 }}>{k.l}</p>
              <p style={{ fontSize: 28, fontWeight: 800, letterSpacing: -1 }}>{k.v}</p>
              <p style={{ fontSize: 11, fontWeight: 700, color: k.c }}>{k.s}</p>
            </div>
          ))}
        </div>
        {/* quick create */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4,1fr)",
            gap: 8,
            padding: "6px 18px 14px",
          }}
        >
          {[
            [Zap, "تفعيل"],
            [Dumbbell, "قالب تدريب"],
            [Sparkles, "قالب تغذية"],
            [UserPlus, "عميل"],
          ].map(([I, l]) => {
            const Ico = I as typeof Zap;
            return (
              <button
                key={l as string}
                type="button"
                style={{
                  display: "grid",
                  justifyItems: "center",
                  gap: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  color: C.text,
                }}
              >
                <span
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: 16,
                    background: C.card,
                    display: "grid",
                    placeItems: "center",
                    color: C.acc,
                    boxShadow: "0 1px 2px rgba(0,0,0,.06)",
                  }}
                >
                  <Ico size={20} />
                </span>
                {l as string}
              </button>
            );
          })}
        </div>
        {groups.map((g) => {
          const list = items.filter((i) => i.band === g.band);
          if (!list.length) return null;
          return (
            <section
              key={g.band}
              style={{
                margin: "0 14px 14px",
                background: C.card,
                borderRadius: 18,
                overflow: "hidden",
                boxShadow: "0 1px 2px rgba(0,0,0,.05)",
              }}
            >
              <div
                style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 14px 6px" }}
              >
                <span style={{ width: 8, height: 8, borderRadius: 9, background: g.color }} />
                <p style={{ fontSize: 14, fontWeight: 800, flex: 1 }}>{g.label}</p>
                <span style={{ fontSize: 12, color: C.mute, fontWeight: 700 }}>{list.length}</span>
              </div>
              {list.slice(0, 4).map((item) => {
                const Icon = KIND_ICON[item.kind];
                return (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "10px 14px",
                      borderTop: "1px solid #F0F1F3",
                    }}
                  >
                    <Icon size={18} color={C.mute} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {short(item)}
                      </p>
                      <p
                        style={{
                          fontSize: 11,
                          color: C.mute,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {item.reason}
                      </p>
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 800, color: C.acc }}>
                      {item.primaryLabel}
                    </span>
                  </div>
                );
              })}
              {list.length > 4 ? (
                <button
                  type="button"
                  style={{
                    width: "100%",
                    padding: 12,
                    fontSize: 12,
                    fontWeight: 800,
                    color: C.acc,
                    borderTop: "1px solid #F0F1F3",
                  }}
                >
                  عرض الكل ({list.length})
                </button>
              ) : null}
            </section>
          );
        })}
      </Scroll>
      <nav
        style={{
          position: "absolute",
          bottom: 0,
          insetInline: 0,
          display: "grid",
          gridTemplateColumns: "repeat(5,1fr)",
          padding: "8px 6px 24px",
          background: "rgba(255,255,255,.96)",
          borderTop: "1px solid #E5E7EB",
        }}
      >
        {[
          [Home, "الرئيسية"],
          [Users, "العملاء"],
          [ClipboardList, "البرامج"],
          [CreditCard, "الاشتراكات"],
          [LayoutGrid, "المزيد"],
        ].map(([I, l], i) => {
          const Ico = I as typeof Home;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setNav(i)}
              style={{
                display: "grid",
                justifyItems: "center",
                gap: 3,
                fontSize: 10,
                fontWeight: 700,
                color: nav === i ? C.acc : "#9CA3AF",
              }}
            >
              <Ico size={22} strokeWidth={nav === i ? 2.4 : 1.8} />
              {l as string}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/* ═════════ 3 · FOCUS (one card at a time) ═════════
   Warm brand colors. Big card for the single most important task; "done / skip" moves to the next.
   Remaining queue below. Bottom bar with a raised center + button. */

function Focus({ items }: Data) {
  const [i, setI] = useState(0);
  const [nav, setNav] = useState(0);
  const C = { bg: "#FBF6EF", text: "#1F1A14", mute: "#8C8173", acc: "#F26B1D", deep: "#2A1E14" };
  const cur = items[i];
  const rest = items.slice(i + 1, i + 6);
  const pct = items.length ? Math.round((i / items.length) * 100) : 100;
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, color: C.text }}>
      <Scroll>
        <header style={{ padding: "48px 20px 8px" }}>
          <p style={{ fontSize: 13, color: C.mute, fontWeight: 600 }}>{dayGreeting()}، حكيم 👋</p>
          <h1 style={{ fontSize: 24, fontWeight: 900 }}>
            {items.length - i > 0 ? `باقي ${items.length - i} مهام اليوم` : "أنهيت كل شيء 🎉"}
          </h1>
          <div
            style={{
              marginTop: 10,
              height: 8,
              borderRadius: 9,
              background: "#EDE3D6",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${pct}%`,
                height: "100%",
                background: C.acc,
                borderRadius: 9,
                transition: "width .3s",
              }}
            />
          </div>
        </header>
        {cur ? (
          <div
            style={{
              margin: "14px 16px",
              padding: 20,
              borderRadius: 28,
              background: C.deep,
              color: "#fff",
              boxShadow: "0 20px 40px rgba(42,30,20,.25)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: cur.band === "urgent" ? C.acc : "rgba(255,255,255,.12)",
                }}
              >
                {cur.band === "urgent" ? "عاجل" : cur.band === "today" ? "اليوم" : "هذا الأسبوع"}
              </span>
              {cur.tier ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 900,
                    color: cur.tier === "vip" ? "#F5C451" : "#D6C9B8",
                  }}
                >
                  {cur.tier === "vip" ? (
                    <Crown size={12} style={{ display: "inline", marginInlineEnd: 4 }} />
                  ) : null}
                  {TIER_LABEL[cur.tier]}
                </span>
              ) : null}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 18 }}>
              <span
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 18,
                  background: "rgba(255,255,255,.1)",
                  display: "grid",
                  placeItems: "center",
                  fontWeight: 900,
                  fontSize: 18,
                }}
              >
                {initials(cur.title)}
              </span>
              <div style={{ minWidth: 0 }}>
                <p
                  style={{
                    fontSize: 20,
                    fontWeight: 900,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {short(cur)}
                </p>
                <p style={{ fontSize: 13, color: "#D6C9B8" }}>{cur.reason}</p>
              </div>
            </div>
            <button
              type="button"
              style={{
                marginTop: 20,
                width: "100%",
                height: 52,
                borderRadius: 16,
                background: C.acc,
                fontSize: 15,
                fontWeight: 900,
              }}
            >
              {cur.primaryLabel}
            </button>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                onClick={() => setI((x) => x + 1)}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 14,
                  background: "rgba(255,255,255,.1)",
                  fontSize: 13,
                  fontWeight: 800,
                }}
              >
                <Check size={15} style={{ display: "inline", marginInlineEnd: 6 }} />
                تم
              </button>
              <button
                type="button"
                onClick={() => setI((x) => x + 1)}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 14,
                  background: "rgba(255,255,255,.1)",
                  fontSize: 13,
                  fontWeight: 800,
                }}
              >
                لاحقاً
                <ChevronLeft size={15} style={{ display: "inline", marginInlineStart: 4 }} />
              </button>
            </div>
          </div>
        ) : null}
        {rest.length ? (
          <section style={{ padding: "4px 16px" }}>
            <p style={{ fontSize: 13, fontWeight: 800, color: C.mute, marginBottom: 8 }}>التالي</p>
            {rest.map((item, k) => (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  marginBottom: 6,
                  borderRadius: 16,
                  background: "#fff",
                  opacity: 1 - k * 0.12,
                }}
              >
                <span
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 11,
                    background: "#F4ECE2",
                    display: "grid",
                    placeItems: "center",
                    fontSize: 12,
                    fontWeight: 900,
                    color: C.acc,
                  }}
                >
                  {initials(item.title)}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {short(item)}
                  </p>
                  <p
                    style={{
                      fontSize: 11,
                      color: C.mute,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {item.reason}
                  </p>
                </div>
              </div>
            ))}
          </section>
        ) : null}
      </Scroll>
      <nav
        style={{
          position: "absolute",
          bottom: 0,
          insetInline: 0,
          height: 84,
          display: "grid",
          gridTemplateColumns: "repeat(5,1fr)",
          alignItems: "start",
          paddingTop: 10,
          background: "#fff",
          borderRadius: "26px 26px 0 0",
          boxShadow: "0 -8px 30px rgba(42,30,20,.08)",
        }}
      >
        {[
          [Home, "اليوم"],
          [Users, "العملاء"],
          [Plus, ""],
          [Dumbbell, "القوالب"],
          [MessageSquare, "الرسائل"],
        ].map(([I, l], k) => {
          const Ico = I as typeof Home;
          if (k === 2)
            return (
              <div key={k} style={{ display: "grid", placeItems: "center" }}>
                <button
                  type="button"
                  style={{
                    marginTop: -30,
                    width: 60,
                    height: 60,
                    borderRadius: 22,
                    background: C.acc,
                    color: "#fff",
                    display: "grid",
                    placeItems: "center",
                    boxShadow: "0 10px 24px rgba(242,107,29,.45)",
                  }}
                >
                  <Ico size={26} />
                </button>
              </div>
            );
          return (
            <button
              key={k}
              type="button"
              onClick={() => setNav(k)}
              style={{
                display: "grid",
                justifyItems: "center",
                gap: 4,
                fontSize: 10,
                fontWeight: 800,
                color: nav === k ? C.acc : "#B5A998",
              }}
            >
              <Ico size={22} />
              {l as string}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/* ═════════ 4 · COACH CHAT (WhatsApp / Trainerize) ═════════
   Every client is a conversation. Urgent clients as a story row with colored rings.
   Filter chips, avatars with tier ring, unread-style badges. Green accent, labeled tabs with badges. */

function CoachChat({ items, counts }: Data) {
  const [chip, setChip] = useState("all");
  const [nav, setNav] = useState(0);
  const C = { bg: "#FFFFFF", text: "#0F172A", mute: "#64748B", acc: "#10B981", head: "#064E3B" };
  const ring = (tier: string | null) =>
    tier === "vip"
      ? "#F5B800"
      : tier === "premium"
        ? "#8B5CF6"
        : tier === "essential"
          ? "#10B981"
          : "#CBD5E1";
  const chips = [
    ["all", "الكل"],
    ["activation", "تفعيل"],
    ["message", "رسائل"],
    ["no_program", "بلا برنامج"],
    ["new_member", "جدد"],
    ["renewal", "تجديد"],
  ];
  const list = chip === "all" ? items : items.filter((i) => i.kind === chip);
  const stories = items.filter((i) => i.band === "urgent" || i.tier === "vip").slice(0, 8);
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, color: C.text }}>
      <Scroll>
        <header
          style={{
            padding: "44px 16px 14px",
            background: C.head,
            color: "#fff",
            borderRadius: "0 0 26px 26px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h1 style={{ flex: 1, fontSize: 22, fontWeight: 900 }}>MAAKFIT Coach</h1>
            <IconBtn bg="rgba(255,255,255,.12)" color="#fff">
              <Search size={18} />
            </IconBtn>
          </div>
          <div
            style={{ display: "flex", gap: 14, overflowX: "auto", marginTop: 14, paddingBottom: 2 }}
          >
            {stories.length ? (
              stories.map((s) => (
                <div
                  key={s.id}
                  style={{ display: "grid", justifyItems: "center", gap: 4, minWidth: 58 }}
                >
                  <span
                    style={{
                      padding: 2.5,
                      borderRadius: 999,
                      background: `conic-gradient(${ring(s.tier)}, #34D399, ${ring(s.tier)})`,
                    }}
                  >
                    <span
                      style={{
                        width: 50,
                        height: 50,
                        borderRadius: 999,
                        background: "#065F46",
                        border: `2px solid ${C.head}`,
                        display: "grid",
                        placeItems: "center",
                        fontWeight: 900,
                      }}
                    >
                      {initials(s.title)}
                    </span>
                  </span>
                  <span
                    style={{
                      fontSize: 10,
                      maxWidth: 58,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      color: "#A7F3D0",
                    }}
                  >
                    {short(s)}
                  </span>
                </div>
              ))
            ) : (
              <p style={{ fontSize: 12, color: "#A7F3D0" }}>لا يوجد عملاء عاجلون الآن ✓</p>
            )}
          </div>
        </header>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", padding: "12px 14px" }}>
          {chips.map(([id, l]) => (
            <button
              key={id}
              type="button"
              onClick={() => setChip(id)}
              style={{
                padding: "6px 12px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 800,
                whiteSpace: "nowrap",
                background: chip === id ? "#D1FAE5" : "#F1F5F9",
                color: chip === id ? "#047857" : C.mute,
              }}
            >
              {l}
            </button>
          ))}
        </div>
        {list.map((item) => (
          <div
            key={item.id}
            style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px" }}
          >
            <span style={{ padding: 2, borderRadius: 999, background: ring(item.tier) }}>
              <span
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 999,
                  background: "#F1F5F9",
                  border: "2px solid #fff",
                  display: "grid",
                  placeItems: "center",
                  fontWeight: 900,
                  fontSize: 14,
                  color: "#334155",
                }}
              >
                {initials(item.title)}
              </span>
            </span>
            <div
              style={{ flex: 1, minWidth: 0, borderBottom: "1px solid #F1F5F9", paddingBottom: 10 }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <p
                  style={{
                    flex: 1,
                    fontSize: 15,
                    fontWeight: 800,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {short(item)}
                </p>
                <span
                  style={{
                    fontSize: 11,
                    color: item.band === "urgent" ? C.acc : C.mute,
                    fontWeight: 700,
                  }}
                >
                  {ago(item.at)}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <p
                  style={{
                    flex: 1,
                    fontSize: 12.5,
                    color: C.mute,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.reason}
                </p>
                {item.band === "urgent" ? (
                  <span
                    style={{
                      minWidth: 20,
                      height: 20,
                      borderRadius: 999,
                      background: C.acc,
                      color: "#fff",
                      fontSize: 11,
                      fontWeight: 900,
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    !
                  </span>
                ) : item.whatsapp ? (
                  <MessageCircle size={16} color={C.acc} />
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </Scroll>
      <nav
        style={{
          position: "absolute",
          bottom: 0,
          insetInline: 0,
          display: "grid",
          gridTemplateColumns: "repeat(4,1fr)",
          padding: "8px 8px 24px",
          background: "#fff",
          borderTop: "1px solid #E2E8F0",
        }}
      >
        {[
          [MessageSquare, "الوارد", counts.urgent + counts.today],
          [Users, "العملاء", 0],
          [Dumbbell, "البرامج", 0],
          [LayoutGrid, "المزيد", 0],
        ].map(([I, l, n], k) => {
          const Ico = I as typeof Home;
          const active = nav === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setNav(k)}
              style={{
                display: "grid",
                justifyItems: "center",
                gap: 3,
                fontSize: 11,
                fontWeight: 800,
                color: active ? "#047857" : "#94A3B8",
                position: "relative",
              }}
            >
              <span
                style={{
                  padding: "4px 18px",
                  borderRadius: 999,
                  background: active ? "#D1FAE5" : "transparent",
                  position: "relative",
                }}
              >
                <Ico size={21} />
                {(n as number) > 0 ? (
                  <span
                    style={{
                      position: "absolute",
                      top: -2,
                      right: 8,
                      minWidth: 18,
                      height: 18,
                      padding: "0 4px",
                      borderRadius: 999,
                      background: C.acc,
                      color: "#fff",
                      fontSize: 10,
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    {n as number}
                  </span>
                ) : null}
              </span>
              {l as string}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/* ───────── tiny shared bits ───────── */

function IconBtn({ children, bg, color }: { children: ReactNode; bg: string; color: string }) {
  return (
    <button
      type="button"
      style={{
        width: 40,
        height: 40,
        borderRadius: 13,
        background: bg,
        color,
        display: "grid",
        placeItems: "center",
      }}
    >
      {children}
    </button>
  );
}

function Dot({ color }: { color: string }) {
  return (
    <span
      style={{
        position: "absolute",
        top: 8,
        right: 14,
        width: 8,
        height: 8,
        borderRadius: 9,
        background: color,
      }}
    />
  );
}

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  AdminCard,
  AdminEmptyState,
  AdminErrorState,
  AdminSection,
} from "@/components/admin/AdminPage";
import { Client360Header } from "@/components/admin/Client360Header";
import { ClientAccountManagementPanel } from "@/components/admin/ClientAccountManagementPanel";
import { ClientOverviewWorkspace } from "@/components/admin/ClientOverviewWorkspace";
import {
  AdminConfirmDialog,
  AdminSkeletonRows,
  type AdminConfirmRequest,
} from "@/components/admin/AdminConfirmDialog";
import { fetchAdminClientOverview, type AdminClientOverview } from "@/lib/admin/admin-clients-api";
import {
  CLIENT_360_SECTIONS,
  CLIENT_360_SECTION_LABELS,
  normalizeClient360Tab,
  type Client360Section,
} from "@/lib/admin/admin-architecture";
import {
  addAdminClientNote,
  archiveAdminClientNote,
  isValidCoachNoteBody,
  listAdminClientNotes,
  type AdminCoachNote,
} from "@/lib/admin/admin-notes-api";
import { buildClientAttentionAlerts } from "@/lib/admin/admin-client-ops";
import { formatAdminDate } from "@/lib/admin/admin-status";
import { normalizeClientAccountStatus } from "@/lib/admin/admin-client-account";
import { ClientMembershipWorkspace } from "@/components/admin/ClientMembershipWorkspace";
import { ClientActivityPanel } from "@/components/admin/ClientActivityPanel";
import { ClientTrainingWorkspace } from "@/components/admin/ClientTrainingWorkspace";
import {
  Activity,
  Crown,
  Dumbbell,
  LayoutGrid,
  StickyNote,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react";

const SECTION_ICON: Record<Client360Section, typeof Activity> = {
  overview: LayoutGrid,
  training: Dumbbell,
  nutrition: UtensilsCrossed,
  progress: TrendingUp,
  membership: Crown,
  activity: Activity,
  notes: StickyNote,
};

const ClientNutritionWorkspace = lazy(() =>
  import("@/components/admin/ClientNutritionWorkspace").then((module) => ({
    default: module.ClientNutritionWorkspace,
  })),
);

export const Route = createFileRoute("/admin/clients/$clientId")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    tab: normalizeClient360Tab(search.tab),
  }),
  head: () => ({ meta: [{ title: "ملف العميل | مركز التشغيل" }] }),
  component: AdminClient360Page,
});

function AdminClient360Page() {
  const { clientId } = Route.useParams();
  const { tab } = Route.useSearch();
  const navigate = useNavigate({ from: "/admin/clients/$clientId" });
  const [overview, setOverview] = useState<AdminClientOverview | null>(null);
  const [notes, setNotes] = useState<AdminCoachNote[] | null>(null);

  // Keep the active section pill visible on phones (tabs scroll horizontally).
  useEffect(() => {
    const active = document.querySelector<HTMLElement>(
      '.cc-client-360__tabs [aria-current="page"]',
    );
    active?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [tab, overview?.id]);
  const [loading, setLoading] = useState(true);
  const [notesLoading, setNotesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [notesPreview, setNotesPreview] = useState<AdminCoachNote[]>([]);
  const [confirm, setConfirm] = useState<AdminConfirmRequest | null>(null);

  useEffect(() => {
    if (tab !== "overview") return;
    void listAdminClientNotes(clientId, { includeArchived: false })
      .then((rows) => setNotesPreview(rows.slice(0, 1)))
      .catch(() => setNotesPreview([]));
  }, [clientId, tab]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setOverview(null);
    setNotes(null);
    void fetchAdminClientOverview(clientId)
      .then((row) => setOverview(row))
      .catch((err) => {
        console.error(err);
        setError("تعذر تحميل ملف العميل.");
      })
      .finally(() => setLoading(false));
  }, [clientId]);

  useEffect(() => {
    if (tab !== "notes") return;
    setNotesLoading(true);
    setNotesError(null);
    void listAdminClientNotes(clientId, { includeArchived })
      .then((rows) => setNotes(rows))
      .catch((err) => {
        console.error(err);
        setNotesError("تعذر تحميل الملاحظات. تأكد من صلاحيات Admin وعقد البيانات.");
        setNotes(null);
      })
      .finally(() => setNotesLoading(false));
  }, [clientId, tab, includeArchived]);

  const refreshOverview = async () => {
    const next = await fetchAdminClientOverview(clientId);
    if (next) setOverview(next);
  };

  const conversationId = overview?.coaching?.conversation_id;
  const attentionAlerts = overview ? buildClientAttentionAlerts(overview, clientId) : [];

  const saveNote = async () => {
    if (!isValidCoachNoteBody(draft) || saving) return;
    setSaving(true);
    setNotesError(null);
    try {
      await addAdminClientNote(clientId, draft);
      setDraft("");
      const rows = await listAdminClientNotes(clientId, { includeArchived });
      setNotes(rows);
      const next = await fetchAdminClientOverview(clientId);
      setOverview(next);
    } catch (err) {
      console.error(err);
      setNotesError("تعذر حفظ الملاحظة.");
    } finally {
      setSaving(false);
    }
  };

  const requestArchive = (noteId: string) => {
    setConfirm({
      title: "أرشفة الملاحظة",
      body: "سيتم إخفاء الملاحظة من العرض التشغيلي ولن تُحذف من السجل. الملاحظات داخلية ولا تظهر للعميل.",
      confirmLabel: "أرشفة",
      tone: "danger",
      onConfirm: () => {
        void archiveAdminClientNote(noteId)
          .then(() => listAdminClientNotes(clientId, { includeArchived }))
          .then(setNotes)
          .catch((err) => {
            console.error(err);
            setNotesError("تعذر أرشفة الملاحظة.");
          });
      },
    });
  };

  return (
    <>
      {loading ? <AdminSkeletonRows rows={5} /> : null}
      {error ? <AdminErrorState message={error} /> : null}
      {!loading && !overview && !error ? (
        <AdminEmptyState
          title="العميل غير موجود"
          body="لا يوجد صف في الملفات الشخصية لهذا المعرّف."
        />
      ) : null}

      {overview ? (
        <div className="cc-client-360 cc-focus-profile-page">
          <Client360Header
            overview={overview}
            conversationId={conversationId}
            onUpdated={refreshOverview}
            onAddNote={() => {
              void navigate({ search: { tab: "notes" } });
            }}
          />

          {normalizeClientAccountStatus(overview.account_status) === "suspended" ? (
            <div className="cc-account-banner cc-account-banner--suspended" role="status">
              هذا الحساب موقوف مؤقتًا.
            </div>
          ) : null}
          {normalizeClientAccountStatus(overview.account_status) === "archived" ? (
            <div className="cc-account-banner" role="status">
              هذا العميل مؤرشف ولا يظهر في التشغيل اليومي.
            </div>
          ) : null}
          {normalizeClientAccountStatus(overview.account_status) === "deletion_pending" ? (
            <div className="cc-account-banner cc-account-banner--danger" role="alert">
              {overview.account_deleted_at
                ? "تم تنفيذ حذف البيانات الشخصية. السجلات المحتفظ بها تبقى للفوترة والتدقيق."
                : "طلب حذف الحساب قيد المعالجة."}
            </div>
          ) : null}

          <nav
            className="cc-tabs cc-tabs--line cc-client-360__tabs cc-focus-profile__tabs"
            aria-label="أقسام العميل"
          >
            {CLIENT_360_SECTIONS.map((section) => {
              const Icon = SECTION_ICON[section];
              return (
                <Link
                  key={section}
                  to="/admin/clients/$clientId"
                  params={{ clientId }}
                  search={{ tab: section }}
                  className={tab === section ? "is-active" : undefined}
                  aria-current={tab === section ? "page" : undefined}
                >
                  <Icon aria-hidden />
                  {CLIENT_360_SECTION_LABELS[section]}
                </Link>
              );
            })}
          </nav>

          {tab === "overview" ? (
            <ClientOverviewWorkspace
              clientId={clientId}
              overview={overview}
              alerts={attentionAlerts}
              notesPreview={notesPreview}
              conversationId={conversationId}
              onUpdated={refreshOverview}
              onConfirm={setConfirm}
            />
          ) : null}

          {tab === "notes" ? (
            <AdminSection>
              <AdminCard>
                <h2 className="cc-section__title">ملاحظات المدرب</h2>
                <p className="cc-muted">داخلية فقط — لا يراها العميل.</p>
                <div className="cc-ci-note-form">
                  <label htmlFor="client-note-draft" className="sr-only">
                    ملاحظة جديدة
                  </label>
                  <textarea
                    id="client-note-draft"
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    rows={3}
                    maxLength={8000}
                    placeholder="اكتب ملاحظة عن العميل…"
                  />
                  <div className="cc-ci-note-form__foot">
                    <small>{draft.length > 0 ? `${draft.length} / 8000` : "الأرشفة تخفي الملاحظة ولا تحذفها."}</small>
                    <button
                      type="button"
                      className="cc-btn cc-btn--primary"
                      disabled={saving || !isValidCoachNoteBody(draft)}
                      onClick={() => void saveNote()}
                    >
                      {saving ? "جاري الحفظ…" : "حفظ الملاحظة"}
                    </button>
                  </div>
                </div>
              </AdminCard>
              {notesError ? <AdminErrorState message={notesError} /> : null}
              <label className="cc-ci-switch">
                <span>إظهار الملاحظات المؤرشفة</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={includeArchived}
                  onChange={(event) => setIncludeArchived(event.target.checked)}
                />
                <span className="cc-ci-switch__track" aria-hidden />
              </label>
              {notesLoading ? <AdminSkeletonRows rows={3} /> : null}
              {!notesLoading && notes && notes.length === 0 ? (
                <AdminEmptyState
                  title={includeArchived ? "لا ملاحظات" : "لا ملاحظات بعد"}
                  body="اكتب أول ملاحظة عن هذا العميل في الأعلى."
                />
              ) : null}
              {notes?.map((note) => (
                <AdminCard key={note.id} className={note.archivedAt ? "cc-ci-note is-archived" : "cc-ci-note"}>
                  <p>{note.body}</p>
                  <div className="cc-ci-note__foot">
                    <span className="cc-ci-note__meta">
                      {formatAdminDate(note.createdAt)} · المدرب
                      {note.archivedAt ? " · مؤرشفة" : ""}
                    </span>
                    {!note.archivedAt ? (
                      <button
                        type="button"
                        className="cc-btn cc-btn--compact"
                        onClick={() => requestArchive(note.id)}
                      >
                        أرشفة
                      </button>
                    ) : null}
                  </div>
                </AdminCard>
              ))}
            </AdminSection>
          ) : null}

          {tab === "membership" ? (
            <ClientMembershipWorkspace
              clientId={clientId}
              overview={overview}
              onUpdated={refreshOverview}
              sidebar={
                <ClientAccountManagementPanel overview={overview} onUpdated={refreshOverview} />
              }
            />
          ) : null}

          {tab === "activity" ? <ClientActivityPanel clientId={clientId} /> : null}

          {tab === "training" || tab === "progress" ? (
            <ClientTrainingWorkspace
              clientId={clientId}
              conversationId={conversationId}
              overview={overview}
              tab={tab}
              onOverviewRefresh={refreshOverview}
              onConfirm={setConfirm}
            />
          ) : null}

          {tab === "nutrition" || tab === "progress" ? (
            <Suspense fallback={<AdminSkeletonRows rows={5} />}>
              <ClientNutritionWorkspace
                clientId={clientId}
                conversationId={conversationId}
                overview={overview}
                tab={tab === "progress" ? "progress" : "nutrition"}
                onOverviewRefresh={async () => {
                  const next = await fetchAdminClientOverview(clientId);
                  if (next) setOverview(next);
                }}
                onConfirm={setConfirm}
              />
            </Suspense>
          ) : null}
        </div>
      ) : null}

      <AdminConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

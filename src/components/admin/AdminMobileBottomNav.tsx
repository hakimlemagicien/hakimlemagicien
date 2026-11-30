import { Link } from "@tanstack/react-router";
import {
  Crown,
  Dumbbell,
  Ellipsis,
  Megaphone,
  Plus,
  Salad,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import {
  ADMIN_MOBILE_BOTTOM_NAV,
  ADMIN_MOBILE_MORE_GROUPS,
  ADMIN_MOBILE_MORE_LINKS,
  isAdminMobileBottomNavActive,
} from "@/lib/admin/admin-nav";
import { adminNavIcon } from "@/lib/admin/admin-nav-icons";
import { canAccessNavItem, type StaffSession } from "@/lib/admin/admin-permissions";

const CREATE_ACTIONS = [
  {
    to: "/admin/memberships",
    label: "تفعيل اشتراك",
    hint: "فعّل باقة لعميل بعد الدفع",
    icon: <Crown aria-hidden />,
  },
  {
    to: "/admin/templates",
    label: "برنامج تدريب",
    hint: "راجع أو عدّل برامج الأهداف",
    icon: <Dumbbell aria-hidden />,
  },
  {
    to: "/admin/nutrition/templates",
    label: "قالب تغذية",
    hint: "خطة وجبات جاهزة للتعيين",
    icon: <Salad aria-hidden />,
  },
  {
    to: "/admin/videos",
    label: "فيديو تمرين",
    hint: "الفيديوهات المطلوبة حسب الأولوية",
    icon: <Dumbbell aria-hidden />,
  },
  {
    to: "/admin/nutrition",
    label: "وجبة",
    hint: "مكتبة الوجبات",
    icon: <UtensilsCrossed aria-hidden />,
  },
  {
    to: "/admin/notifications",
    label: "إشعار للعملاء",
    hint: "أرسل تنبيهاً داخل التطبيق",
    icon: <Megaphone aria-hidden />,
  },
];

type Props = {
  pathname: string;
  staffSession: StaffSession | null;
};

/** Mobile-only Command Center tabs — not a shrunk desktop sidebar. */
export function AdminMobileBottomNav({ pathname, staffSession }: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const sheetId = useId();

  useEffect(() => {
    setMoreOpen(false);
    setCreateOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!moreOpen && !createOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMoreOpen(false);
        setCreateOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen, createOpen]);

  const tabs = ADMIN_MOBILE_BOTTOM_NAV.filter((item) =>
    canAccessNavItem(staffSession, item.requiredPermission),
  );
  const moreItems = ADMIN_MOBILE_MORE_LINKS.filter((item) =>
    canAccessNavItem(staffSession, item.requiredPermission),
  );
  const moreActive = moreItems.some((item) => isAdminMobileBottomNavActive(pathname, item.to));

  return (
    <>
      <nav className="cc-mobile-tabbar" aria-label="تنقل الأدمن للهاتف">
        {tabs.slice(0, 2).map((item) => {
          const Icon = adminNavIcon(item.id);
          const active = isAdminMobileBottomNavActive(pathname, item.to);
          return (
            <Link
              key={item.id}
              to={item.to}
              preload={false}
              activeOptions={item.to === "/admin" ? { exact: true } : undefined}
              className={active ? "cc-mobile-tab is-active" : "cc-mobile-tab"}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="cc-mobile-tab__icon" aria-hidden />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <div className="cc-mobile-tab cc-mobile-tab--plus-slot">
          <button
            type="button"
            className="cc-mobile-plus"
            aria-label="إنشاء"
            aria-expanded={createOpen}
            onClick={() => {
              setMoreOpen(false);
              setCreateOpen((open) => !open);
            }}
          >
            {createOpen ? <X aria-hidden /> : <Plus aria-hidden />}
          </button>
        </div>
        {tabs.slice(2).map((item) => {
          const Icon = adminNavIcon(item.id);
          const active = isAdminMobileBottomNavActive(pathname, item.to);
          return (
            <Link
              key={item.id}
              to={item.to}
              preload={false}
              activeOptions={item.to === "/admin" ? { exact: true } : undefined}
              className={active ? "cc-mobile-tab is-active" : "cc-mobile-tab"}
              aria-current={active ? "page" : undefined}
            >
              <Icon className="cc-mobile-tab__icon" aria-hidden />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={moreActive || moreOpen ? "cc-mobile-tab is-active" : "cc-mobile-tab"}
          aria-expanded={moreOpen}
          aria-controls={sheetId}
          onClick={() => {
            setCreateOpen(false);
            setMoreOpen((open) => !open);
          }}
        >
          <Ellipsis className="cc-mobile-tab__icon" aria-hidden />
          <span>المزيد</span>
        </button>
      </nav>

      {moreOpen ? (
        <div
          className="cc-mobile-more-scrim"
          role="presentation"
          onClick={() => setMoreOpen(false)}
        >
          <div
            id={sheetId}
            className="cc-mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="المزيد من أقسام الأدمن"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cc-mobile-more-sheet__handle" aria-hidden />
            <div className="cc-focus-more__head">
              <p className="cc-mobile-more-sheet__title">المزيد</p>
              <button
                type="button"
                className="cc-focus-more__close"
                aria-label="إغلاق"
                onClick={() => setMoreOpen(false)}
              >
                <X aria-hidden />
              </button>
            </div>
            <div className="cc-mobile-more-sheet__groups cc-focus-more">
              {ADMIN_MOBILE_MORE_GROUPS.map((group) => {
                const groupItems = moreItems.filter((item) => item.group === group.id);
                if (!groupItems.length) return null;
                return (
                  <section key={group.id} className="cc-focus-more__group" data-group={group.id}>
                    <p className="cc-mobile-more-group__label">{group.label}</p>
                    <ul className="cc-focus-more__grid">
                      {groupItems.map((item) => {
                        const Icon = adminNavIcon(item.id);
                        const active = isAdminMobileBottomNavActive(pathname, item.to);
                        return (
                          <li key={item.id}>
                            <Link
                              to={item.to}
                              preload={false}
                              className={
                                active
                                  ? "cc-mobile-more-link cc-focus-more__tile is-active"
                                  : "cc-mobile-more-link cc-focus-more__tile"
                              }
                              aria-current={active ? "page" : undefined}
                              onClick={() => setMoreOpen(false)}
                            >
                              <span className="cc-focus-more__icon">
                                <Icon aria-hidden />
                              </span>
                              <span className="cc-focus-more__label">{item.label}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {createOpen ? (
        <div
          className="cc-mobile-more-scrim"
          role="presentation"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="cc-mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="إنشاء جديد"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="cc-mobile-more-sheet__handle" aria-hidden />
            <p className="cc-mobile-more-sheet__title">إنشاء سريع</p>
            <ul className="cc-mobile-create-list">
              {CREATE_ACTIONS.map((action) => (
                <li key={action.to}>
                  <Link
                    to={action.to}
                    preload={false}
                    className="cc-mobile-create-link"
                    onClick={() => setCreateOpen(false)}
                  >
                    <span className="cc-mobile-create-link__icon">{action.icon}</span>
                    <span>
                      <b>{action.label}</b>
                      <small>{action.hint}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}

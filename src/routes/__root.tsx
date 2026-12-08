import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";

import { FloatingWhatsApp } from "../components/FloatingWhatsApp";
import { ScrollToTopButton } from "../components/ScrollToTopButton";
import { MotionProvider } from "../components/motion/MotionProvider";
import { startVisualPropertiesEngine } from "../lib/design-lab/visual-editor";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { registerServiceWorker } from "../lib/pwa";
import { isChunkLoadError, reloadForNewBuild } from "../lib/chunk-reload";
import { assertEnvironmentIsolation, PRODUCTION_APP_ORIGIN } from "../lib/env/assert-environment";

assertEnvironmentIsolation();

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    if (isChunkLoadError(error) && reloadForNewBuild()) return;
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">تعذر فتح الصفحة</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          حدث خطأ أثناء التحميل. يمكنك المحاولة مرة أخرى أو العودة للرئيسية.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            إعادة المحاولة
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            الرئيسية
          </a>
        </div>
      </div>
    </div>
  );
}

// Shown in WhatsApp / Instagram / Facebook link previews — customer-facing copy only.
const SHARE_DESCRIPTION =
  "برنامج تدريب وتغذية مخصص لهدفك مع متابعة من مدربك. ابدأ تقييمك المجاني الآن.";
// Self-hosted (JPEG for widest preview support) so previews never depend on third-party storage.
const SHARE_IMAGE_URL = `${PRODUCTION_APP_ORIGIN}/og-image.jpg`;

const GOOGLE_FONTS_CSS =
  "https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800;900&family=Cairo:wght@400;700;800;900&display=swap";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#FF6B00" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "MAAKFIT" },
      { name: "application-name", content: "MAAKFIT" },
      { name: "author", content: "MAAKFIT" },
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${PRODUCTION_APP_ORIGIN}/` },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "MAAKFIT — منصة تدريب وتغذية مخصصة" },
      { property: "og:title", content: "MAAKFIT — منصة تدريب وتغذية مخصصة" },
      { name: "twitter:title", content: "MAAKFIT — منصة تدريب وتغذية مخصصة" },
      { name: "description", content: SHARE_DESCRIPTION },
      { property: "og:description", content: SHARE_DESCRIPTION },
      { name: "twitter:description", content: SHARE_DESCRIPTION },
      { property: "og:locale", content: "ar_AR" },
      { property: "og:site_name", content: "MAAKFIT" },
      { property: "og:image", content: SHARE_IMAGE_URL },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:type", content: "image/jpeg" },
      { name: "twitter:image", content: SHARE_IMAGE_URL },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/favicon.png", type: "image/png", sizes: "32x32" },
      { rel: "icon", href: "/app-icon-192.png", type: "image/png", sizes: "192x192" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      // Fonts must not block the first paint (perf, 2026-12-04): fetch early, apply without blocking.
      { rel: "preload", as: "style", href: GOOGLE_FONTS_CSS },
    ],
    scripts: [
      {
        children: `(function(){var l=document.createElement("link");l.rel="stylesheet";l.href=${JSON.stringify(GOOGLE_FONTS_CSS)};document.head.appendChild(l);})();`,
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function PwaRegistrar() {
  useEffect(() => {
    registerServiceWorker();
    // Vite fires this when a lazy chunk of an older build can't be loaded after a deploy.
    const onPreloadError = (event: Event) => {
      if (reloadForNewBuild()) event.preventDefault();
    };
    window.addEventListener("vite:preloadError", onPreloadError);
    return () => window.removeEventListener("vite:preloadError", onPreloadError);
  }, []);

  return null;
}

function HashScrollHandler() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const hash = useRouterState({ select: (s) => s.location.hash });

  useEffect(() => {
    if (pathname !== "/coaching" || !hash) return;
    const id = hash.replace(/^#/, "");
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);

  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isQuizEntry = pathname === "/" || pathname.startsWith("/quiz");
  const isPlatform = pathname.startsWith("/app");
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const isAuth = pathname === "/auth" || pathname.startsWith("/auth/");
  const isDevPreview = pathname.startsWith("/dev/");

  useEffect(() => {
    if (isAdmin || isAuth) return;
    return startVisualPropertiesEngine(pathname);
  }, [pathname, isAdmin, isAuth]);

  return (
    <MotionProvider>
      <QueryClientProvider client={queryClient}>
        <PwaRegistrar />
        <HashScrollHandler />
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        {!isQuizEntry && !isPlatform && !isAdmin && !isAuth && !isDevPreview && <FloatingWhatsApp />}
        {!isQuizEntry && !isPlatform && !isAdmin && !isAuth && !isDevPreview && <ScrollToTopButton />}
      </QueryClientProvider>
    </MotionProvider>
  );
}

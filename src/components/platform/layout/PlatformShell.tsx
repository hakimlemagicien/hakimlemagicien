import { useLayoutEffect, type ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";
import { MembershipUpgradeSheet } from "@/components/platform/upgrade/MembershipUpgradeSheet";
import { UpgradeProvider, useUpgradeFlow } from "@/components/platform/upgrade/UpgradeContext";
import { CalorieCalculatorSheet } from "@/components/platform/tools/CalorieCalculatorSheet";
import { ToolsProvider, useTools } from "@/components/platform/tools/ToolsContext";
import { WaterBottomSheet } from "@/components/platform/water/WaterBottomSheet";
import { SubscriptionActivatedWatcher } from "@/components/payments/SubscriptionActivatedWatcher";
import { WaterGoalFeedback, WaterUndoToast } from "@/components/platform/water/WaterFeedback";
import { WaterReminderOverlay } from "@/components/platform/water/WaterReminderOverlay";
import { TrainingReminderOverlay } from "@/components/platform/workout/TrainingReminderOverlay";
import { WaterProvider } from "@/components/platform/water/WaterContext";
import { ShellErrorBoundary } from "@/components/platform/shared/ShellErrorBoundary";
import {
  MenuDrawer,
  MenuDrawerProvider,
  MenuStage,
  useMenuDrawer,
} from "@/components/platform/shared/HeaderMenu";
import { cn } from "@/lib/utils";
import { useWorkoutMode, workoutModeHidesNav } from "@/lib/platform/workout-runtime/workout-mode";
import { WorkoutRestPill } from "@/components/platform/workout/WorkoutRestPill";
import { applyAmbientAudioSession } from "@/lib/platform/audio-session";
import { PlatformFrame } from "./PlatformLayout";
import { PlatformMobileNav, PlatformSidebar } from "./PlatformNav";
import { PlatformPageTransition } from "./PlatformPageTransition";

type PlatformShellProps = {
  children: ReactNode;
};

function CalorieCalculatorHost() {
  const { calorieSheetOpen, closeCalorieCalculator } = useTools();
  return <CalorieCalculatorSheet open={calorieSheetOpen} onClose={closeCalorieCalculator} />;
}

function PlatformShellFrame({ children }: PlatformShellProps) {
  const location = useLocation();
  const drawer = useMenuDrawer();
  const { open: upgradeOpen } = useUpgradeFlow();
  const isStudioRoute = location.pathname.startsWith("/app/studio");
  const isCoachChatRoute = location.pathname.startsWith("/app/support/chat");
  const workoutMode = useWorkoutMode();
  // Subscription pages have their own sticky button at the bottom (2026-12-10).
  const isSubscribeRoute = location.pathname.startsWith("/app/subscribe") || location.pathname.startsWith("/app/upgrade");
  const hideNav = isCoachChatRoute || isSubscribeRoute || workoutModeHidesNav(workoutMode);

  useLayoutEffect(() => {
    if (upgradeOpen) drawer?.close();
  }, [upgradeOpen, drawer]);

  // App sounds (countdown, water) mix with the client's music instead of pausing it.
  useLayoutEffect(() => {
    applyAmbientAudioSession();
  }, []);

  return (
    <div
      dir="rtl"
      lang="ar"
      className={cn(
        "platform-shell min-h-dvh font-sans text-foreground",
        drawer?.open && "is-menu-open",
      )}
    >
      <MenuDrawer />
      <MenuStage>
        <div
          className={cn(
            "platform-shell__layout mx-auto flex min-h-dvh w-full min-w-0 max-w-full overflow-x-clip",
            isStudioRoute ? "max-w-none" : "max-w-7xl",
          )}
        >
          <PlatformSidebar />
          <div
            className={cn(
              "flex min-h-0 min-w-0 flex-1 flex-col",
              isCoachChatRoute && "h-full overflow-hidden",
            )}
          >
            <main
              className={cn(
                "platform-main",
                isStudioRoute && "platform-main--studio",
                isCoachChatRoute && "platform-main--coach-chat",
              )}
            >
              {isStudioRoute || isCoachChatRoute ? (
                children
              ) : (
                <PlatformFrame>
                  <PlatformPageTransition>{children}</PlatformPageTransition>
                </PlatformFrame>
              )}
            </main>
          </div>
        </div>
        {hideNav ? null : <PlatformMobileNav />}
      </MenuStage>
      <div className="platform-shell__overlays">
        <MembershipUpgradeSheet />
        <SubscriptionActivatedWatcher />
        <CalorieCalculatorHost />
        <ShellErrorBoundary>
          <WaterBottomSheet />
          <WaterReminderOverlay />
          <TrainingReminderOverlay />
          <WaterUndoToast />
          <WaterGoalFeedback />
          <WorkoutRestPill />
        </ShellErrorBoundary>
      </div>
    </div>
  );
}

export function PlatformShell({ children }: PlatformShellProps) {
  return (
    <UpgradeProvider>
      <ToolsProvider>
        <WaterProvider>
          <MenuDrawerProvider>
            <PlatformShellFrame>{children}</PlatformShellFrame>
          </MenuDrawerProvider>
        </WaterProvider>
      </ToolsProvider>
    </UpgradeProvider>
  );
}

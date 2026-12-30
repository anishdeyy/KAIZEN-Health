"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Listens for Android Chrome Custom Tab OAuth callbacks (`com.kaizen.health://auth/callback`)
 * when running inside Capacitor Native APK, closes the Custom Tab, exchanges the OAuth code
 * for a Supabase session, and routes cleanly into `/onboarding` or `/dashboard`.
 */
export function CapacitorOAuthListener() {
  const router = useRouter();

  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let cancelled = false;

    async function setup() {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor?.isNativePlatform?.() || cancelled) return;

        const [{ App }, { Browser }] = await Promise.all([
          import("@capacitor/app"),
          import("@capacitor/browser"),
        ]);

        if (cancelled) return;

        const handle = await App.addListener("appUrlOpen", async ({ url }) => {
          if (!url) return;
          let parsed: URL;
          try {
            parsed = new URL(url);
          } catch {
            return;
          }

          if (
            parsed.protocol !== "com.kaizen.health:" ||
            parsed.host !== "auth" ||
            !parsed.pathname.startsWith("/callback")
          ) {
            return;
          }

          // Close Chrome Custom Tabs sheet immediately on return
          await Browser.close().catch(() => undefined);

          const rawError = parsed.searchParams.get("error");
          if (rawError) {
            router.replace("/login?error=auth_callback_failed");
            return;
          }

          const code = parsed.searchParams.get("code");
          const rawNext = parsed.searchParams.get("next");
          const safeNext =
            rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
              ? rawNext
              : null;

          const hashParams = new URLSearchParams(
            parsed.hash.startsWith("#") ? parsed.hash.slice(1) : parsed.hash
          );
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");

          const supabase = createClient();

          try {
            let userId: string | null = null;

            if (code) {
              const { data, error } = await supabase.auth.exchangeCodeForSession(
                code
              );
              if (error) {
                router.replace("/login?error=auth_callback_failed");
                return;
              }
              userId =
                data.user?.id ??
                (await supabase.auth.getUser()).data.user?.id ??
                null;
            } else if (accessToken && refreshToken) {
              const { data, error } = await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
              if (error) {
                router.replace("/login?error=auth_callback_failed");
                return;
              }
              userId =
                data.user?.id ??
                (await supabase.auth.getUser()).data.user?.id ??
                null;
            } else {
              router.replace("/login?error=auth_callback_failed");
              return;
            }

            if (safeNext && safeNext.startsWith("/login?mode=update_password")) {
              router.replace(safeNext);
              router.refresh();
              return;
            }

            if (userId) {
              const { data: profile } = await supabase
                .from("profiles")
                .select("user_id")
                .eq("user_id", userId)
                .maybeSingle();

              if (!profile) {
                router.replace("/onboarding");
                router.refresh();
                return;
              }
            }

            const destination =
              safeNext && safeNext !== "/login" ? safeNext : "/dashboard";
            router.replace(destination);
            router.refresh();
          } catch {
            router.replace("/login?error=auth_callback_failed");
          }
        });

        if (cancelled) {
          await handle.remove().catch(() => undefined);
          return;
        }

        cleanup = () => {
          void handle.remove().catch(() => undefined);
        };
      } catch {
        // Ignore when running outside Capacitor native shell
      }
    }

    void setup();

    return () => {
      cancelled = true;
      if (cleanup) cleanup();
    };
  }, [router]);

  return null;
}

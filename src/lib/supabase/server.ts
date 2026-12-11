import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";

type CookieStore = Awaited<ReturnType<typeof cookies>>;

/**
 * Creates a Supabase server client for Server Components, Server Actions, and Route Handlers.
 */
export async function createClient(cookieStoreArg?: CookieStore) {
  const cookieStore = cookieStoreArg ?? (await cookies());
  const { supabaseUrl, supabaseKey } = getSupabaseEnv();

  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component where mutating cookies is a no-op;
          // proxy/middleware handles session cookie refresh.
        }
      },
    },
  });
}

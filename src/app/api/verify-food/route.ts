import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/apiSecurity";
import { verifyFoodServer, type VerifyFoodInput } from "@/lib/verifyFoodServer";
import type { DbFoodCandidate } from "@/lib/nutritionGuard";

export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authErr,
    } = await supabase.auth.getUser();

    if (authErr || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "verify-food", 40, 60_000);
    if (rateLimited) return rateLimited;

    const body = (await request.json().catch(() => null)) as VerifyFoodInput | null;
    if (!body || typeof body.name !== "string" || body.name.trim().length < 2) {
      return NextResponse.json(
        { error: "Dish name must be at least 2 characters." },
        { status: 400 }
      );
    }

    // Load matching DB food candidates for grounding check
    const token = body.name.trim().split(/\s+/)[0] || "";
    let candidates: DbFoodCandidate[] = [];
    if (token.length >= 3) {
      const { data } = await supabase
        .from("foods")
        .select(
          "id, name, serving_label, serving_grams, kcal_100g, protein_100g, carbs_100g, fat_100g"
        )
        .ilike("name", `%${token}%`)
        .limit(20);
      if (data && data.length > 0) {
        candidates = data as DbFoodCandidate[];
      }
    }

    const verified = await verifyFoodServer(body, candidates);
    return NextResponse.json({ ok: true, ...verified });
  } catch (err) {
    console.error("[verify-food] error:", err);
    return NextResponse.json(
      { error: "Unable to verify food right now." },
      { status: 500 }
    );
  }
}

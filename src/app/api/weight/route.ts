import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { validateWeightInput } from "@/lib/weightValidation";
import { checkRateLimit, validateFiniteNumber } from "@/lib/apiSecurity";

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rateLimited = checkRateLimit(user.id, "weight", 30, 60_000);
    if (rateLimited) return rateLimited;

    const body = (await req.json()) as {
      weightKg?: number;
      logDate?: string;
      steps?: number;
      stepLogId?: string;
      confirmed?: boolean;
    };

    const rawWeight = validateFiniteNumber(body.weightKg, 30, 250);
    if (rawWeight === null) {
      return NextResponse.json(
        { error: "Weight must be a valid number between 30 and 250 kg." },
        { status: 400 }
      );
    }
    const roundedWeight = Number(rawWeight.toFixed(1));
    const logDate =
      typeof body.logDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.logDate)
        ? body.logDate
        : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
            new Date()
          );

    // Fetch latest logged weight before logDate (or profile weight_kg)
    const [recentStepRes, profileRes] = await Promise.all([
      supabase
        .from("step_logs")
        .select("log_date, weight_kg")
        .eq("user_id", user.id)
        .lt("log_date", logDate)
        .not("weight_kg", "is", null)
        .order("log_date", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("weight_kg")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

    let lastWeight: number | null = null;
    let daysSinceLast = 1;

    if (recentStepRes.data?.weight_kg) {
      lastWeight = Number(recentStepRes.data.weight_kg);
      const d1 = new Date(`${recentStepRes.data.log_date}T00:00:00Z`).getTime();
      const d2 = new Date(`${logDate}T00:00:00Z`).getTime();
      daysSinceLast = Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
    } else if (profileRes.data?.weight_kg) {
      lastWeight = Number(profileRes.data.weight_kg);
      daysSinceLast = 1;
    }

    const validation = validateWeightInput({
      newWeightKg: roundedWeight,
      lastWeightKg: lastWeight,
      daysSinceLastLog: daysSinceLast,
    });

    if (!validation.validBounds) {
      return NextResponse.json(
        { error: validation.error || "Invalid weight value." },
        { status: 400 }
      );
    }

    if (validation.requiresConfirmation && !body.confirmed) {
      return NextResponse.json(
        {
          requiresConfirmation: true,
          warning: validation.warning,
        },
        { status: 422 }
      );
    }

    const upsertPayload: Record<string, unknown> = {
      user_id: user.id,
      log_date: logDate,
      weight_kg: roundedWeight,
    };
    if (typeof body.stepLogId === "string" && body.stepLogId.length > 0) {
      upsertPayload.id = body.stepLogId;
    }
    const validSteps = validateFiniteNumber(body.steps, 0, 100000);
    if (validSteps !== null) {
      upsertPayload.steps = Math.round(validSteps);
    }

    const { data, error } = await supabase
      .from("step_logs")
      .upsert(upsertPayload, { onConflict: "user_id,log_date" })
      .select("id")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await supabase
      .from("profiles")
      .update({
        weight_kg: roundedWeight,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id);

    return NextResponse.json({
      ok: true,
      id: data?.id ?? body.stepLogId ?? null,
      weightKg: roundedWeight,
    });
  } catch (err) {
    console.error("[/api/weight] error:", err);
    return NextResponse.json(
      { error: "Unable to save weight right now." },
      { status: 500 }
    );
  }
}

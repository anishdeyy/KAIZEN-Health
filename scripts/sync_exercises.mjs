import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const SOURCE_URL =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json";
const IMAGE_BASE =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

function mapMuscleGroup(primaryMuscle, category) {
  const cat = String(category || "").trim().toLowerCase();
  const primary = String(primaryMuscle || "").trim().toLowerCase();

  if (cat === "cardio") return "cardio";
  if (primary === "chest") return "chest";
  if (["lats", "middle back", "lower back", "traps"].includes(primary)) {
    return "back";
  }
  if (
    [
      "quadriceps",
      "hamstrings",
      "glutes",
      "adductors",
      "abductors",
      "calves",
    ].includes(primary)
  ) {
    return "legs";
  }
  if (["shoulders", "neck"].includes(primary)) return "shoulders";
  if (["biceps", "triceps", "forearms"].includes(primary)) return "arms";
  if (primary === "abdominals") return "core";
  return primary || "core";
}

function normalizeEquipment(rawEquip) {
  const eq = String(rawEquip || "").trim().toLowerCase();
  if (!eq || eq === "body only") return "body weight";
  return eq;
}

async function main() {
  console.log(`Fetching exercises from ${SOURCE_URL}...`);
  const res = await fetch(SOURCE_URL);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching exercises.json`);
  }

  const rawList = await res.json();
  if (!Array.isArray(rawList)) {
    throw new Error("Expected JSON array from free-exercise-db");
  }

  const normalized = rawList.map((ex) => {
    const primaryList = Array.isArray(ex.primaryMuscles)
      ? ex.primaryMuscles.map((m) => String(m).trim().toLowerCase()).filter(Boolean)
      : [];
    const primary = primaryList[0] || "abdominals";

    const rawImages = Array.isArray(ex.images) ? ex.images : [];
    const images = rawImages
      .map((rel) => `${IMAGE_BASE}${String(rel).replace(/^\/+/, "")}`)
      .filter(Boolean);

    const instructionsEn = Array.isArray(ex.instructions)
      ? ex.instructions.map((s) => String(s).trim()).filter(Boolean)
      : [];

    return {
      id: String(ex.id),
      name: String(ex.name || "").trim(),
      muscle_group: mapMuscleGroup(primary, ex.category),
      target: primary,
      secondary_muscles: Array.isArray(ex.secondaryMuscles)
        ? ex.secondaryMuscles
            .map((m) => String(m).trim().toLowerCase())
            .filter(Boolean)
        : [],
      equipment: normalizeEquipment(ex.equipment),
      level: String(ex.level || "intermediate").trim().toLowerCase(),
      instructions_en: instructionsEn,
      images,
    };
  });

  const outDir = path.join(process.cwd(), "public", "data");
  await mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, "exercises.json");
  await writeFile(outPath, JSON.stringify(normalized), "utf-8");

  const groups = [...new Set(normalized.map((x) => x.muscle_group))].sort();
  console.log(
    `Saved ${normalized.length} exercises to public/data/exercises.json`
  );
  console.log("Muscle groups:", groups.join(", "));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

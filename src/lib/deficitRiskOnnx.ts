import type { RiskLevel } from "@/lib/deficitRisk";

export interface OnnxDeficitRiskOutput {
  riskPct: number;
  level: RiskLevel;
  rocAuc: number | null;
}

interface ModelMetricsSummary {
  roc_auc?: number;
}

type OrtModule = typeof import("onnxruntime-web");
type OrtSession = import("onnxruntime-web").InferenceSession;

let availabilityPromise: Promise<boolean> | null = null;
let sessionPromise: Promise<OrtSession | null> | null = null;
let metricsPromise: Promise<number | null> | null = null;

async function isOnnxModelPresent(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!availabilityPromise) {
    availabilityPromise = fetch("/models/deficit_risk.onnx", {
      method: "HEAD",
      cache: "force-cache",
    })
      .then((res) => res.ok)
      .catch(() => false);
  }
  return availabilityPromise;
}

async function fetchRocAucMetric(): Promise<number | null> {
  if (typeof window === "undefined") return null;
  if (!metricsPromise) {
    metricsPromise = fetch("/models/metrics.json", { cache: "force-cache" })
      .then(async (res) => {
        if (!res.ok) return null;
        const json = (await res.json()) as ModelMetricsSummary;
        return typeof json.roc_auc === "number" ? json.roc_auc : null;
      })
      .catch(() => null);
  }
  return metricsPromise;
}

async function getOnnxSession(): Promise<{
  ort: OrtModule;
  session: OrtSession;
} | null> {
  const present = await isOnnxModelPresent();
  if (!present) return null;

  const ort = await import("onnxruntime-web");
  ort.env.wasm.wasmPaths = "/ort/";

  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create("/models/deficit_risk.onnx", {
      executionProviders: ["wasm"],
    }).catch(() => null);
  }

  const session = await sessionPromise;
  if (!session) return null;
  return { ort, session };
}

/**
 * Runs real LightGBM ONNX inference in the browser on:
 * [cal_ratio_so_far, protein_ratio_so_far, fat_ratio_so_far, hour_normalized, rolling_7d_adherence, is_weekend]
 *
 * Returns `null` silently when `public/models/deficit_risk.onnx` is not yet deployed.
 */
export async function predictDeficitRiskWithOnnx(
  features: [number, number, number, number, number, number]
): Promise<OnnxDeficitRiskOutput | null> {
  try {
    const loaded = await getOnnxSession();
    if (!loaded) return null;

    const { ort, session } = loaded;
    const inputName = session.inputNames[0] || "float_input";
    const inputTensor = new ort.Tensor(
      "float32",
      Float32Array.from(features),
      [1, 6]
    );

    const outputs = await session.run({ [inputName]: inputTensor });
    let probClass1: number | null = null;

    // Handle standard LightGBM ONNX probability outputs (2-col float tensor or sequence map)
    for (const outName of session.outputNames) {
      const val = outputs[outName];
      if (!val) continue;
      if (val.data && val.data.length >= 2 && typeof val.data[1] === "number") {
        probClass1 = Number(val.data[1]);
        break;
      }
      if (
        Array.isArray(val.data) &&
        val.data[0] &&
        typeof val.data[0] === "object"
      ) {
        const mapObj = val.data[0] as unknown as Record<string, number>;
        if (typeof mapObj["1"] === "number") {
          probClass1 = mapObj["1"];
          break;
        }
      }
    }

    if (probClass1 === null || !Number.isFinite(probClass1)) {
      return null;
    }

    const riskPct = Math.max(5, Math.min(99, Math.round(probClass1 * 100)));
    const level: RiskLevel =
      riskPct >= 65 ? "High" : riskPct >= 35 ? "Moderate" : "Low";
    const rocAuc = await fetchRocAucMetric();

    return { riskPct, level, rocAuc };
  } catch {
    return null;
  }
}

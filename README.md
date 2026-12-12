# KAIZEN (改善) — Indian Nutrition, Strength & AI Coach

**Live Deployment:** [https://kaizen-health-six.vercel.app](https://kaizen-health-six.vercel.app)

KAIZEN is an offline-first Indian calorie, protein, hydration, and strength-training tracker powered by a multi-node **LangGraph** AI Coach, **5-layer deterministic nutrition guardrails**, **in-browser ONNX inference**, and **online Contextual Bandit personalization**.

---

## AI / ML Architecture

### 1. LangGraph + LangChain 4-Node Agentic Coach (`src/lib/coachGraph.ts`, `src/app/api/coach/route.ts`)
- Built with `@langchain/langgraph` (`StateGraph` + `Annotation.Root`) and `@langchain/core`:
  1. **`load_context`** — Parallel `Promise.all` fetch of RLS-scoped Supabase user `profiles` (`full_name`, diet, goal, `budget_mode`), 7-day `meal_logs`, `step_logs` (`steps`, `water_ml`), `workout_logs`, `user_memory`, and recent non-archived `chat_messages`.
  2. **`reason_and_plan`** — Invokes `getCoachChatModel` with Zod-validated structured action extraction to classify user intent (`add_meal`, `add_water`, `scan_image`, or `advise`).
  3. **`validate_and_execute`** — Passes every detected meal through `verifyNutritionItem` (`src/lib/nutritionGuard.ts`) before inserting into `public.meal_logs` / upserting `step_logs.water_ml` for `auth.uid()`. Prevents hallucinated log confirmations by populating `loggedMeals` / `loggedWaterMl` strictly after confirmed database writes.
  4. **`finalize_reply`** — Streams/returns the grounded coaching response (with 4L+ hydration pacing and optional Budget Protein `₹/10g Protein` guidance) and persists the turn to `public.chat_messages`.

### 2. 5-Layer Deterministic `NutritionGuard` (`src/lib/nutritionGuard.ts`)
- **Layer 1:** Physical mass (`10g–1500g`), macro-to-mass conservation, and energy-density bounds (`20–900 kcal/100g`).
- **Layer 2:** Atwater equation check (`4*P + 4*C + 9*F`; deterministic recomputation if drift >15%).
- **Layer 3:** Grounding against 30k+ Indian/regional/packaged/supplement foods (`public.foods`); overrides >30% AI calorie drift with verified database nutrition.
- **Layer 4:** Trust badge assignment (`Verified DB` | `AI Grounded` | `AI Estimate`).
- **Layer 5:** Client-side oil/ghee modifier (`Light +0`, `Normal +50`, `Rich +130 kcal`).

### 3. LightGBM (ONNX In-Browser) vs. TensorFlow/Keras MLP Benchmark + LinUCB RL
- **Deficit-Breach Risk Pipeline (`ml_pipeline/train_deficit_risk.py`):**
  - Engineers 6 intraday features (`[cal_ratio_so_far, protein_ratio_so_far, fat_ratio_so_far, hour_normalized, rolling_7d_adherence, is_weekend]`) from Kaggle MyFitnessPal diary data (`zvikinozadze/myfitnesspal-dataset`) on an 80/20 stratified split.
  - Benchmarks **Model A: LightGBM (`LGBMClassifier`)** exported to `public/models/deficit_risk.onnx` against **Model B: TensorFlow/Keras MLP** (`Dense(32, relu) -> Dropout(0.2) -> Dense(16, relu) -> Dense(1, sigmoid)`), recording ROC-AUC, Accuracy, Precision, Recall, F1, Confusion Matrix, and model size (KB) in `ml_pipeline/metrics.json`.
  - Browser inference runs directly on the client via `onnxruntime-web` (`src/lib/deficitRiskOnnx.ts`), with a clean heuristic fallback (`src/lib/deficitRisk.ts`) when the `.onnx` artifact is absent.
- **LinUCB Contextual Bandit (`src/lib/bandit.ts`):** Online ridge-regression contextual bandit updating per-user `A` / `b` weights (`public.user_bandit_state`) from real-time Like/Skip feedback.

### 4. vLLM OpenAI-Compatible Self-Hosted Inference Toggle (`src/lib/llmProvider.ts`)
- **Default (`₹0/month` production):** `gemini-3.5-flash-lite` for fast text coaching and `gemini-3.8-flash` for multimodal meal/step/photo vision.
- **Self-hosted GPU switch:** Setting `VLLM_BASE_URL` (plus optional `VLLM_API_KEY` and `VLLM_MODEL`, defaulting to `Qwen/Qwen2.5-7B-Instruct`) routes text inference through `ChatOpenAI` against any vLLM OpenAI-compatible endpoint.

---

## Local Development

```bash
npm install
npm run dev
```

To train and export the LightGBM ONNX model + TensorFlow MLP benchmark:

```bash
pip install -r ml_pipeline/requirements.txt
python ml_pipeline/train_deficit_risk.py
```

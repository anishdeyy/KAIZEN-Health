# DesiMacro AI — Design & Engineering Contract
- Color System (60 / 30 / 10 Rule):
  - Dark Mode (Default): 60% Midnight Black (#0B0B0C), Cards #141416 with 1px solid #232327,
    30% Pure White (#FFFFFF) + Muted Gray (#9CA3AF), 10% Lime Green (#C6F432) for CTAs, rings,
    and protein completion. Use Coral (#FF6B5B) ONLY when over calorie budget.
  - Light Mode (Toggle for parents): 60% Warm Cream (#F4EDE0), 30% Deep Navy (#14213D),
    10% Coral (#FF6B5B).
  - STRICTLY BANNED: Purple/indigo gradients, neon drop shadows, glassmorphism glow, AI sparkles.
- Layout: Samsung Health dark rounded cards + floating bottom pill navbar (Home, Diary, Coach,
  Progress) + floating Camera Scan button + MyFitnessPal Remaining Calories Ring & 3 Macro Rings.
- Math Core (TypeScript only): BMR Male = 10*kg + 6.25*cm - 5*age + 5; Female = -161.
  Step Burn = 0.0005 * weight_kg * steps. Daily Goal = (BMR * 1.2 + Step Burn) - deficit.
- Security & Guardrails: Verify Supabase JWT on every API route. Run all AI food outputs through
  src/lib/nutritionGuard.ts (Atwater check, density bounds, INDB override, trust badges).
- Offline-First: Write meal_logs & step_logs to Dexie IndexedDB first with client UUID, then
  auto-sync via Supabase upsert(onConflict: 'id') when internet returns.
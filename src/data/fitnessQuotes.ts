export type QuoteCategory =
  | "strength"
  | "consistency"
  | "fat_loss"
  | "bodybuilding"
  | "morning"
  | "icons"
  | "mindset"
  | "beginner"
  | "grit"
  | "women"
  | "nutrition";

export interface FitnessQuote {
  text: string;
  author?: string;
  category: QuoteCategory;
}

export const QUOTE_CATEGORY_LABELS: Record<QuoteCategory, string> = {
  strength: "STRENGTH",
  consistency: "CONSISTENCY",
  fat_loss: "FAT LOSS",
  bodybuilding: "BODYBUILDING",
  morning: "MORNING",
  icons: "ICONS",
  mindset: "MINDSET",
  beginner: "BEGINNER",
  grit: "GRIT",
  women: "WOMEN",
  nutrition: "NUTRITION",
};

export const FITNESS_QUOTES: FitnessQuote[] = [
  // Strength
  { text: "The body achieves what the mind believes.", category: "strength" },
  {
    text: "Push yourself because no one else is going to do it for you.",
    category: "strength",
  },
  {
    text: "Strength does not come from winning. Your struggles develop your strengths.",
    author: "Arnold Schwarzenegger",
    category: "strength",
  },
  {
    text: "It's not about having time, it's about making time.",
    category: "strength",
  },
  {
    text: "Progress, not perfection, fuels transformation.",
    category: "strength",
  },

  // Consistency
  { text: "Success starts with self-discipline.", category: "consistency" },
  {
    text: "Motivation gets you started. Habit keeps you going.",
    author: "Jim Ryun",
    category: "consistency",
  },
  {
    text: "Don't limit your challenges, challenge your limits.",
    category: "consistency",
  },
  {
    text: "Discipline is choosing between what you want now and what you want most.",
    category: "consistency",
  },
  {
    text: "Show up. Even on the days you don't feel like it.",
    category: "consistency",
  },

  // Fat Loss & Cardio
  { text: "Sweat is just fat crying.", category: "fat_loss" },
  {
    text: "Your body can stand almost anything. It's your mind you have to convince.",
    category: "fat_loss",
  },
  {
    text: "One workout at a time. One meal at a time. One day at a time.",
    category: "fat_loss",
  },
  {
    text: "Don't count the days, make the days count.",
    author: "Muhammad Ali",
    category: "fat_loss",
  },
  {
    text: "Fall in love with the process, and the results will come.",
    category: "fat_loss",
  },

  // Bodybuilding & Nutrition
  {
    text: "The pain you feel today will be the strength you feel tomorrow.",
    category: "bodybuilding",
  },
  {
    text: "Obsessed is just a word the lazy use to describe the dedicated.",
    category: "bodybuilding",
  },
  { text: "Lift heavy, live easy.", category: "bodybuilding" },
  {
    text: "Muscles are torn in the gym, fed in the kitchen, and built in bed.",
    category: "nutrition",
  },
  { text: "Train insane or remain the same.", category: "bodybuilding" },
  {
    text: "You can't out-train a bad diet — fuel every rep with real protein.",
    category: "nutrition",
  },
  {
    text: "Small daily protein wins build the physique you want.",
    category: "nutrition",
  },

  // Morning
  { text: "Win the morning, win the day.", category: "morning" },
  {
    text: "Wake up with determination. Go to bed with satisfaction.",
    category: "morning",
  },
  {
    text: "If you want something you've never had, you must be willing to do something you've never done.",
    author: "Thomas Jefferson",
    category: "morning",
  },
  {
    text: "A one-hour workout is 4% of your day. No excuses.",
    category: "morning",
  },
  {
    text: "Success is the sum of small efforts repeated daily.",
    category: "morning",
  },

  // Icons
  {
    text: "Strength does not come from physical capacity. It comes from an indomitable will.",
    author: "Mahatma Gandhi",
    category: "icons",
  },
  {
    text: "The last three or four reps is what makes the muscle grow.",
    author: "Arnold Schwarzenegger",
    category: "icons",
  },
  {
    text: "Don't be afraid of failure. This is the way to succeed.",
    author: "LeBron James",
    category: "icons",
  },
  {
    text: "Pain is temporary. Quitting lasts forever.",
    author: "Lance Armstrong",
    category: "icons",
  },
  {
    text: "The difference between the impossible and the possible lies in determination.",
    author: "Tommy Lasorda",
    category: "icons",
  },

  // Mental Toughness
  {
    text: "Suffer the pain of discipline or suffer the pain of regret.",
    category: "mindset",
  },
  {
    text: "What seems impossible today will one day be your warm-up.",
    category: "mindset",
  },
  {
    text: "Do something today that your future self will thank you for.",
    category: "mindset",
  },
  { text: "Your only limit is you.", category: "mindset" },
  { text: "Excuses burn zero calories.", category: "mindset" },

  // Beginners
  {
    text: "You don't have to be extreme, just consistent.",
    category: "beginner",
  },
  { text: "Small progress is still progress.", category: "beginner" },
  {
    text: "Don't compare yourself to others. Compare yourself to the person you were yesterday.",
    category: "beginner",
  },
  { text: "Every pro was once an amateur.", category: "beginner" },
  {
    text: "One workout won't change your life. But it will change your day.",
    category: "beginner",
  },

  // Grit
  {
    text: "When you feel like quitting, think about why you started.",
    category: "grit",
  },
  {
    text: "The pain you endure today sets the foundation for strength tomorrow.",
    category: "grit",
  },
  { text: "Tough times don't last, tough people do.", category: "grit" },
  { text: "Your comfort zone is your enemy.", category: "grit" },
  { text: "No pain, no gain. Shut up and train.", category: "grit" },

  // Women
  { text: "Strong is the new beautiful.", category: "women" },
  {
    text: "You don't have to be skinny to be strong.",
    category: "women",
  },
  {
    text: "Fitness is not about being better than someone else. It's about being better than you used to be.",
    category: "women",
  },
  {
    text: "Empowered women empower women even in the gym.",
    category: "women",
  },
];

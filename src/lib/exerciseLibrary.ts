// ─── Workout Modality & Equipment Types ──────────────────────────────────────

export type WorkoutType = "lift" | "cardio" | "stretch" | "sport";

export type LiftEquipment =
  | "Dumbbell"
  | "Barbell"
  | "Machine"
  | "Cable"
  | "Bodyweight"
  | "Kettlebell"
  | "Smith Machine"
  | "Resistance Band";

export type LiftLaterality = "both" | "single";

export type MuscleGroup = "Chest" | "Back" | "Legs" | "Shoulders" | "Arms" | "Core";
export type StretchTargetArea = "Hamstrings" | "Hips" | "Shoulders" | "Back" | "Calves" | "Chest";

export const LIFT_EQUIPMENT_OPTIONS: LiftEquipment[] = [
  "Barbell",
  "Dumbbell",
  "Machine",
  "Cable",
  "Bodyweight",
  "Kettlebell",
  "Smith Machine",
  "Resistance Band",
];

export const CARDIO_ACTIVITIES = [
  "Walk",
  "Run",
  "Treadmill",
  "Elliptical",
  "Stairmaster",
  "Rowing",
  "Bike",
  "Indoor Bike",
  "Swimming",
  "Other",
] as const;

export type CardioActivity = (typeof CARDIO_ACTIVITIES)[number];

export const SPORT_OPTIONS = [
  "Basketball",
  "Soccer",
  "Football",
  "Tennis",
  "Pickleball",
  "Volleyball",
  "Golf",
  "Baseball/Softball",
  "Hockey",
  "Other",
] as const;

export type SportName = (typeof SPORT_OPTIONS)[number];
export type SportSessionType = "Game / Match" | "Pickup" | "Practice / Drills";

export const FEEL_SCORE_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "Very Tight",
  2: "Tight",
  3: "Moderate",
  4: "Good",
  5: "Loose / Fluid",
};

// ─── Library Entry Definitions ────────────────────────────────────────────────

export interface LibraryExercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  defaultEquipment: LiftEquipment;
  defaultLaterality: LiftLaterality;
  isCustom?: boolean;
}

export interface LibraryStretch {
  id: string;
  name: string;
  targetArea: StretchTargetArea;
  defaultHoldSeconds: number;
  isCustom?: boolean;
}

// ─── Pre-Seeded Lift Library (72 exercises across 6 muscle groups) ───────────

const seedLift = (
  id: string,
  name: string,
  muscleGroup: MuscleGroup,
  defaultEquipment: LiftEquipment,
  defaultLaterality: LiftLaterality = "both"
): LibraryExercise => ({
  id,
  name,
  muscleGroup,
  defaultEquipment,
  defaultLaterality,
  isCustom: false,
});

export const SEED_LIFT_EXERCISES: LibraryExercise[] = [
  // Chest (11)
  seedLift("lift-bench-press", "Barbell Bench Press", "Chest", "Barbell"),
  seedLift("lift-incline-bench-press", "Incline Barbell Bench Press", "Chest", "Barbell"),
  seedLift("lift-decline-bench-press", "Decline Barbell Bench Press", "Chest", "Barbell"),
  seedLift("lift-db-chest-press", "Dumbbell Chest Press", "Chest", "Dumbbell"),
  seedLift("lift-incline-db-press", "Incline Dumbbell Press", "Chest", "Dumbbell"),
  seedLift("lift-db-fly", "Dumbbell Fly", "Chest", "Dumbbell"),
  seedLift("lift-cable-fly", "Cable Chest Fly", "Chest", "Cable"),
  seedLift("lift-pec-deck", "Pec Deck Machine", "Chest", "Machine"),
  seedLift("lift-chest-press-machine", "Chest Press Machine", "Chest", "Machine"),
  seedLift("lift-push-up", "Push-Up", "Chest", "Bodyweight"),
  seedLift("lift-chest-dip", "Chest Dip", "Chest", "Bodyweight"),

  // Back (14)
  seedLift("lift-pull-up", "Pull-Up", "Back", "Bodyweight"),
  seedLift("lift-chin-up", "Chin-Up", "Back", "Bodyweight"),
  seedLift("lift-lat-pulldown", "Lat Pulldown", "Back", "Cable"),
  seedLift("lift-barbell-row", "Barbell Bent-Over Row", "Back", "Barbell"),
  seedLift("lift-pendlay-row", "Pendlay Row", "Back", "Barbell"),
  seedLift("lift-single-arm-db-row", "Single-Arm Dumbbell Row", "Back", "Dumbbell", "single"),
  seedLift("lift-chest-supported-row", "Chest-Supported Row", "Back", "Machine"),
  seedLift("lift-seated-cable-row", "Seated Cable Row", "Back", "Cable"),
  seedLift("lift-t-bar-row", "T-Bar Row", "Back", "Machine"),
  seedLift("lift-deadlift", "Conventional Deadlift", "Back", "Barbell"),
  seedLift("lift-straight-arm-pulldown", "Straight-Arm Pulldown", "Back", "Cable"),
  seedLift("lift-face-pull", "Face Pull", "Back", "Cable"),
  seedLift("lift-back-extension", "Back Extension", "Back", "Bodyweight"),
  seedLift("lift-shrug", "Dumbbell Shrug", "Back", "Dumbbell"),

  // Legs (20)
  seedLift("lift-back-squat", "Barbell Back Squat", "Legs", "Barbell"),
  seedLift("lift-front-squat", "Front Squat", "Legs", "Barbell"),
  seedLift("lift-goblet-squat", "Goblet Squat", "Legs", "Dumbbell"),
  seedLift("lift-hack-squat", "Hack Squat", "Legs", "Machine"),
  seedLift("lift-leg-press", "Leg Press", "Legs", "Machine"),
  seedLift("lift-romanian-deadlift", "Romanian Deadlift", "Legs", "Barbell"),
  seedLift("lift-sumo-deadlift", "Sumo Deadlift", "Legs", "Barbell"),
  seedLift("lift-bulgarian-split-squat", "Bulgarian Split Squat", "Legs", "Dumbbell", "single"),
  seedLift("lift-walking-lunge", "Walking Lunge", "Legs", "Dumbbell", "single"),
  seedLift("lift-step-up", "Weighted Step-Up", "Legs", "Dumbbell", "single"),
  seedLift("lift-leg-extension", "Leg Extension", "Legs", "Machine"),
  seedLift("lift-lying-leg-curl", "Lying Leg Curl", "Legs", "Machine"),
  seedLift("lift-seated-leg-curl", "Seated Leg Curl", "Legs", "Machine"),
  seedLift("lift-hip-thrust", "Hip Thrust", "Legs", "Barbell"),
  seedLift("lift-glute-bridge", "Glute Bridge", "Legs", "Barbell"),
  seedLift("lift-standing-calf-raise", "Standing Calf Raise", "Legs", "Machine"),
  seedLift("lift-seated-calf-raise", "Seated Calf Raise", "Legs", "Machine"),
  seedLift("lift-smith-squat", "Smith Machine Squat", "Legs", "Smith Machine"),
  seedLift("lift-smith-bench-press", "Smith Machine Bench Press", "Chest", "Smith Machine"),
  seedLift("lift-kb-swing", "Kettlebell Swing", "Legs", "Kettlebell"),

  // Shoulders (10)
  seedLift("lift-overhead-press", "Overhead Press", "Shoulders", "Barbell"),
  seedLift("lift-db-shoulder-press", "Dumbbell Shoulder Press", "Shoulders", "Dumbbell"),
  seedLift("lift-arnold-press", "Arnold Press", "Shoulders", "Dumbbell"),
  seedLift("lift-machine-shoulder-press", "Machine Shoulder Press", "Shoulders", "Machine"),
  seedLift("lift-lateral-raise", "Lateral Raise", "Shoulders", "Dumbbell"),
  seedLift("lift-cable-lateral-raise", "Cable Lateral Raise", "Shoulders", "Cable", "single"),
  seedLift("lift-front-raise", "Front Raise", "Shoulders", "Dumbbell"),
  seedLift("lift-reverse-pec-deck", "Reverse Pec Deck", "Shoulders", "Machine"),
  seedLift("lift-rear-delt-fly", "Rear Delt Fly", "Shoulders", "Dumbbell"),
  seedLift("lift-upright-row", "Upright Row", "Shoulders", "Barbell"),

  // Arms (12)
  seedLift("lift-bicep-curl", "Dumbbell Bicep Curl", "Arms", "Dumbbell"),
  seedLift("lift-barbell-curl", "Barbell Curl", "Arms", "Barbell"),
  seedLift("lift-hammer-curl", "Dumbbell Hammer Curl", "Arms", "Dumbbell"),
  seedLift("lift-incline-db-curl", "Incline Dumbbell Curl", "Arms", "Dumbbell"),
  seedLift("lift-preacher-curl", "Preacher Curl Machine", "Arms", "Machine"),
  seedLift("lift-cable-curl", "Cable Bicep Curl", "Arms", "Cable"),
  seedLift("lift-tricep-pushdown", "Tricep Rope Pushdown", "Arms", "Cable"),
  seedLift("lift-overhead-tricep-ext", "Overhead Tricep Extension", "Arms", "Cable"),
  seedLift("lift-skull-crusher", "Skull Crusher", "Arms", "Barbell"),
  seedLift("lift-close-grip-bench", "Close-Grip Bench Press", "Arms", "Barbell"),
  seedLift("lift-tricep-dip", "Tricep Dip", "Arms", "Bodyweight"),
  seedLift("lift-wrist-curl", "Wrist Curl", "Arms", "Dumbbell"),

  // Core (8)
  seedLift("lift-hanging-leg-raise", "Hanging Leg Raise", "Core", "Bodyweight"),
  seedLift("lift-cable-crunch", "Cable Crunch", "Core", "Cable"),
  seedLift("lift-plank", "Plank", "Core", "Bodyweight"),
  seedLift("lift-ab-wheel-rollout", "Ab Wheel Rollout", "Core", "Bodyweight"),
  seedLift("lift-russian-twist", "Russian Twist", "Core", "Kettlebell"),
  seedLift("lift-pallof-press", "Pallof Press", "Core", "Cable", "single"),
  seedLift("lift-decline-sit-up", "Decline Sit-Up", "Core", "Bodyweight"),
  seedLift("lift-dead-bug", "Dead Bug", "Core", "Bodyweight"),
];

// ─── Pre-Seeded Stretch Library (24 stretches across 6 target areas) ──────────

const seedStretch = (
  id: string,
  name: string,
  targetArea: StretchTargetArea,
  defaultHoldSeconds = 45
): LibraryStretch => ({
  id,
  name,
  targetArea,
  defaultHoldSeconds,
  isCustom: false,
});

export const SEED_STRETCHES: LibraryStretch[] = [
  // Hamstrings (4)
  seedStretch("stretch-standing-hamstring", "Standing Hamstring Fold", "Hamstrings", 45),
  seedStretch("stretch-seated-hamstring", "Seated Single-Leg Hamstring Stretch", "Hamstrings", 45),
  seedStretch("stretch-supine-hamstring", "Supine Band Hamstring Stretch", "Hamstrings", 60),
  seedStretch("stretch-rdl-stretch", "Elevated Hamstring Scoop", "Hamstrings", 30),

  // Hips (5)
  seedStretch("stretch-pigeon-pose", "Pigeon Pose", "Hips", 60),
  seedStretch("stretch-90-90-hip", "90/90 Hip Switch", "Hips", 45),
  seedStretch("stretch-couch-stretch", "Couch Quad & Hip Flexor Stretch", "Hips", 60),
  seedStretch("stretch-half-kneeling-hip", "Half-Kneeling Hip Flexor Stretch", "Hips", 45),
  seedStretch("stretch-butterfly", "Butterfly Groin Stretch", "Hips", 45),

  // Shoulders (4)
  seedStretch("stretch-cross-body-shoulder", "Cross-Body Shoulder Stretch", "Shoulders", 30),
  seedStretch("stretch-sleeper", "Sleeper Internal Rotation Stretch", "Shoulders", 45),
  seedStretch("stretch-overhead-tricep-lat", "Overhead Lat & Tricep Stretch", "Shoulders", 30),
  seedStretch("stretch-thread-needle", "Thread the Needle", "Shoulders", 45),

  // Back (5)
  seedStretch("stretch-childs-pose", "Child's Pose", "Back", 60),
  seedStretch("stretch-cat-cow", "Cat-Cow Thoracic Flow", "Back", 45),
  seedStretch("stretch-supine-twist", "Supine Spinal Twist", "Back", 45),
  seedStretch("stretch-dead-hang", "Bar Dead Hang Decompression", "Back", 30),
  seedStretch("stretch-open-book", "Thoracic Open Book", "Back", 45),

  // Calves (3)
  seedStretch("stretch-wall-calf", "Straight-Knee Wall Calf Stretch", "Calves", 45),
  seedStretch("stretch-soleus-bent-knee", "Bent-Knee Soleus Stretch", "Calves", 45),
  seedStretch("stretch-step-heel-drop", "Step Heel Drop Calf Stretch", "Calves", 30),

  // Chest (3)
  seedStretch("stretch-doorway-pec", "Doorway Pec Stretch", "Chest", 45),
  seedStretch("stretch-floor-pec-roll", "Prone Scorpion Chest Opener", "Chest", 45),
  seedStretch("stretch-wall-angel", "Wall Angel Chest & Scapula Opener", "Chest", 45),
];

// ─── Helper Functions ─────────────────────────────────────────────────────────

export function slugifyExerciseName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function getLiftVariationKey(
  exerciseIdOrName: { exerciseId?: string; name: string; equipment?: LiftEquipment; laterality?: LiftLaterality }
): string {
  const base = exerciseIdOrName.exerciseId || `name:${slugifyExerciseName(exerciseIdOrName.name)}`;
  const eq = exerciseIdOrName.equipment || "Barbell";
  const lat = exerciseIdOrName.laterality || "both";
  return `${base}::${eq}::${lat}`;
}

export function formatLateralityLabel(lat?: LiftLaterality): string {
  return lat === "single" ? "Single Arm/Leg" : "Both Arms/Legs";
}

export function formatCardioMetrics(params: {
  activity: string;
  durationMin: number;
  distanceMiles?: number;
  floors?: number;
}): {
  avgPaceMinPerMile?: number;
  avgSpeedMph?: number;
  floorsPerMin?: number;
  paceLabel?: string;
} {
  const { activity, durationMin, distanceMiles, floors } = params;
  if (durationMin <= 0) return {};

  if (activity === "Stairmaster" && floors && floors > 0) {
    const floorsPerMin = Number((floors / durationMin).toFixed(1));
    return {
      floorsPerMin,
      paceLabel: `${floorsPerMin} fl/min`,
    };
  }

  if (distanceMiles && distanceMiles > 0) {
    const avgPaceMinPerMile = Number((durationMin / distanceMiles).toFixed(2));
    const avgSpeedMph = Number((distanceMiles / (durationMin / 60)).toFixed(1));
    const mins = Math.floor(avgPaceMinPerMile);
    const secs = Math.round((avgPaceMinPerMile - mins) * 60);
    const normalizedMins = secs === 60 ? mins + 1 : mins;
    const normalizedSecs = secs === 60 ? 0 : secs;
    return {
      avgPaceMinPerMile,
      avgSpeedMph,
      paceLabel: `${normalizedMins}:${String(normalizedSecs).padStart(2, "0")} /mi`,
    };
  }

  return {};
}

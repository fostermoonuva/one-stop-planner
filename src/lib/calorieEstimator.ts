import type { WorkoutType } from "./exerciseLibrary";
import type { CalWorkout, CardioSessionData, SportSessionData, WExercise } from "../app/App";

export const DEFAULT_BODY_WEIGHT_LBS = 165;

const SPORT_BASE_METS: Record<string, number> = {
  Basketball: 8.0,
  Soccer: 8.5,
  Football: 8.0,
  Tennis: 7.3,
  Pickleball: 5.5,
  Volleyball: 4.5,
  Golf: 4.3,
  "Baseball/Softball": 5.0,
  Hockey: 8.0,
  Other: 6.5,
};

function parseNumericFromString(text?: string): number | null {
  if (!text) return null;
  const match = text.match(/(\d+(\.\d+)?)/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) ? n : null;
}

export function getLiftMet(exercises: WExercise[], durationMin: number): number {
  const dur = Math.max(1, durationMin);
  if (!exercises || exercises.length === 0) return 5.0;
  const doneSets = exercises.reduce(
    (sum, ex) => sum + ex.sets.filter(s => s.done).length,
    0
  );
  const totalSets =
    doneSets > 0 ? doneSets : exercises.reduce((sum, ex) => sum + ex.sets.length, 0);
  if (totalSets <= 0) return 5.0;

  // Higher set density (> 1 set per 2 mins = 0.5 sets/min) scales smoothly from 4.0 to 6.5 MET
  const density = totalSets / dur;
  return Number(Math.min(6.5, Math.max(4.0, 4.3 + density * 2.2)).toFixed(2));
}

export function getCardioMet(cardio: CardioSessionData | undefined, durationMin: number): number {
  const activity = cardio?.activity || "Run";
  const dur = Math.max(1, durationMin);
  const hours = dur / 60;
  const distance = cardio?.distanceMiles;
  const mph = distance && distance > 0 ? distance / hours : undefined;
  const paceMinPerMi = distance && distance > 0 ? dur / distance : undefined;

  switch (activity) {
    case "Walk": {
      if (paceMinPerMi && paceMinPerMi < 14) return 4.5;
      if (paceMinPerMi && paceMinPerMi < 16) return 4.0;
      return 3.5;
    }
    case "Run":
    case "Treadmill": {
      let met = 8.5;
      if (mph !== undefined) {
        if (mph <= 5) met = 8.0;
        else if (mph <= 6) met = 8.0 + (mph - 5) * 2.0; // 8.0 -> 10.0
        else if (mph <= 7.5) met = 10.0 + ((mph - 6) / 1.5) * 1.5; // 10.0 -> 11.5
        else met = Math.min(13.5, 11.5 + (mph - 7.5) * 0.8);
      }
      const inclinePct = parseNumericFromString(cardio?.inclineOrResistance);
      if (inclinePct && inclinePct > 0 && inclinePct <= 25) {
        met += (inclinePct / 2) * 0.4; // +0.4 MET per 2% incline
      }
      return Number(met.toFixed(2));
    }
    case "Stairmaster": {
      const floors = cardio?.floors;
      if (floors && floors > 0) {
        const floorsPerMin = floors / dur;
        return Number(Math.min(11.5, Math.max(8.2, 8.2 + floorsPerMin * 0.25)).toFixed(2));
      }
      return 9.0;
    }
    case "Elliptical":
      return 5.5;
    case "Rowing":
      return 7.0;
    case "Bike":
    case "Indoor Bike":
      return 7.5;
    case "Swimming":
      return 8.0;
    default:
      return 6.0;
  }
}

export function getSportMet(sport?: SportSessionData): number {
  const base = SPORT_BASE_METS[sport?.sport || "Other"] ?? 6.5;
  const intensity = sport?.intensity ?? 6;
  // Scale +/- 20% around intensity 6
  const factor = Math.min(1.2, Math.max(0.8, 1 + (intensity - 6) * 0.04));
  return Number((base * factor).toFixed(2));
}

export function estimateWorkoutCalories(params: {
  workoutType: WorkoutType;
  durationMin: number;
  bodyWeightLbs?: number;
  exercises?: WExercise[];
  cardio?: CardioSessionData;
  sport?: SportSessionData;
}): number {
  const { workoutType, durationMin, bodyWeightLbs, exercises = [], cardio, sport } = params;
  const dur = Math.max(1, durationMin);
  const weightKg = (bodyWeightLbs && bodyWeightLbs > 0 ? bodyWeightLbs : DEFAULT_BODY_WEIGHT_LBS) / 2.20462;

  let met = 5.0;
  if (workoutType === "lift") {
    met = getLiftMet(exercises, dur);
  } else if (workoutType === "cardio") {
    met = getCardioMet(cardio, dur);
  } else if (workoutType === "stretch") {
    met = 2.5;
  } else if (workoutType === "sport") {
    met = getSportMet(sport);
  }

  return Math.max(0, Math.round(met * weightKg * (dur / 60)));
}

function parseMinutes(t: string): number {
  if (!t || !t.includes(":")) return 0;
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function resolveWorkoutCalories(
  workout: CalWorkout,
  bodyWeightLbs?: number
): { calories: number; isManual: boolean } {
  if (workout.caloriesManual && workout.caloriesBurned !== undefined) {
    return { calories: Math.max(0, Math.round(workout.caloriesBurned)), isManual: true };
  }
  const wType: WorkoutType = workout.workoutType ?? "lift";
  if (wType === "cardio" && workout.cardio?.calories && workout.cardio.calories > 0 && workout.caloriesManual !== false) {
    return { calories: Math.max(0, Math.round(workout.cardio.calories)), isManual: true };
  }
  const diff = parseMinutes(workout.endTime) - parseMinutes(workout.startTime);
  const durationMin = diff > 0 ? diff : 30;
  return {
    calories: estimateWorkoutCalories({
      workoutType: wType,
      durationMin,
      bodyWeightLbs,
      exercises: workout.exercises,
      cardio: workout.cardio,
      sport: workout.sport,
    }),
    isManual: false,
  };
}

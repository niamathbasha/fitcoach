import { WorkoutSession } from '../types';

export interface MobileHealthWorkoutPayload {
  title: string;
  workoutType:
    | 'Traditional Strength Training'
    | 'Functional Strength Training'
    | 'High Intensity Interval Training';
  startedAtIso: string;
  completedAtIso: string;
  durationSec: number;
  durationMin: number;
  activeCalories: number;
  totalVolumeLb: number;
  totalSets: number;
  totalReps: number;
  perceivedExertion: number;
  exerciseNames: string[];
}

export function mapSplitToHealthWorkoutType(
  splitType: string
): MobileHealthWorkoutPayload['workoutType'] {
  if (splitType === 'cardio') return 'High Intensity Interval Training';
  if (splitType === 'full_body') return 'Functional Strength Training';
  return 'Traditional Strength Training';
}

/**
 * Estimates active calories burned during strength training using METs adjusted by RPE
 * and user bodyweight (METs ~4.0 at RPE 6 up to ~6.5 at RPE 10).
 */
export function estimateActiveCalories(params: {
  durationSec: number;
  bodyWeightLb: number;
  perceivedExertion: number;
  totalSets: number;
}): number {
  const durationMin = Math.max(1, params.durationSec / 60);
  const weightKg = Math.max(40, (params.bodyWeightLb || 175) * 0.453592);
  const rpe = Math.max(5, Math.min(10, params.perceivedExertion || 7.5));
  const met = 3.6 + (rpe - 5) * 0.58; // 3.6 to 6.5 METs
  const baseKcal = (met * 3.5 * weightKg) / 200 * durationMin;
  // Small bonus for high working-set density
  const setDensityBonus = Math.min(80, Math.max(0, params.totalSets) * 2.2);
  return Math.max(15, Math.round(baseKcal + setDensityBonus));
}

export function buildMobileHealthPayload(
  workout: Pick<
    WorkoutSession,
    | 'title'
    | 'splitType'
    | 'startedAt'
    | 'completedAt'
    | 'durationSec'
    | 'totalVolume'
    | 'totalSets'
    | 'totalReps'
    | 'perceivedExertion'
    | 'exercises'
  >,
  bodyWeightLb = 175
): MobileHealthWorkoutPayload {
  const durationSec = Math.max(60, Math.round(workout.durationSec || 1800));
  const completedAt = workout.completedAt || Date.now();
  const startedAt = workout.startedAt || completedAt - durationSec * 1000;
  const activeCalories = estimateActiveCalories({
    durationSec,
    bodyWeightLb,
    perceivedExertion: workout.perceivedExertion,
    totalSets: workout.totalSets,
  });

  return {
    title: workout.title,
    workoutType: mapSplitToHealthWorkoutType(workout.splitType),
    startedAtIso: new Date(startedAt).toISOString(),
    completedAtIso: new Date(completedAt).toISOString(),
    durationSec,
    durationMin: Math.max(1, Math.round(durationSec / 60)),
    activeCalories,
    totalVolumeLb: Math.round(workout.totalVolume || 0),
    totalSets: workout.totalSets || 0,
    totalReps: workout.totalReps || 0,
    perceivedExertion: workout.perceivedExertion || 7,
    exerciseNames: (workout.exercises || []).map((e) => e.name),
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a standard Garmin / Strava / Apple Health (HealthFit/RunGap) compatible TCX file.
 */
export function buildWorkoutTcx(payload: MobileHealthWorkoutPayload): string {
  const sport =
    payload.workoutType === 'High Intensity Interval Training' ? 'Other' : 'Other';
  const notes = `${payload.title} (${payload.workoutType}) — ${payload.totalSets} sets, ${payload.totalVolumeLb} lb volume. Exercises: ${payload.exerciseNames.join(', ')}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">
  <Activities>
    <Activity Sport="${sport}">
      <Id>${payload.startedAtIso}</Id>
      <Lap StartTime="${payload.startedAtIso}">
        <TotalTimeSeconds>${payload.durationSec}</TotalTimeSeconds>
        <DistanceMeters>0</DistanceMeters>
        <Calories>${payload.activeCalories}</Calories>
        <Intensity>Active</Intensity>
        <TriggerMethod>Manual</TriggerMethod>
      </Lap>
      <Notes>${escapeXml(notes)}</Notes>
      <Creator>
        <Name>FitCoach</Name>
      </Creator>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`;
}

function toIcsTimestamp(iso: string): string {
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Generates an iCalendar (.ics) workout entry compatible with Apple Calendar & Google Calendar.
 */
export function buildWorkoutIcs(payload: MobileHealthWorkoutPayload): string {
  const uid = `fitcoach-${Date.now()}@fitcoach.app`;
  const desc = [
    `Workout Type: ${payload.workoutType}`,
    `Duration: ${payload.durationMin} min`,
    `Active Calories: ~${payload.activeCalories} kcal`,
    `Volume: ${payload.totalVolumeLb.toLocaleString()} lb (${payload.totalSets} sets · ${payload.totalReps} reps)`,
    `Effort: RPE ${payload.perceivedExertion}/10`,
    payload.exerciseNames.length ? `Exercises: ${payload.exerciseNames.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FitCoach//Mobile Workout Sync//EN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${toIcsTimestamp(new Date().toISOString())}`,
    `DTSTART:${toIcsTimestamp(payload.startedAtIso)}`,
    `DTEND:${toIcsTimestamp(payload.completedAtIso)}`,
    `SUMMARY:${payload.title} (${payload.workoutType})`,
    `DESCRIPTION:${desc}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Builds an iOS Shortcuts deep link that passes workout type, start/end time, duration,
 * and active calories directly to an Apple Health Shortcut ("Log FitCoach Workout").
 */
export function buildAppleHealthShortcutUrl(
  payload: MobileHealthWorkoutPayload,
  shortcutName = 'Log FitCoach Workout'
): string {
  const inputJson = JSON.stringify({
    title: payload.title,
    type: payload.workoutType,
    start: payload.startedAtIso,
    end: payload.completedAtIso,
    minutes: payload.durationMin,
    calories: payload.activeCalories,
    volumeLb: payload.totalVolumeLb,
  });
  return `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutName)}&input=text&text=${encodeURIComponent(inputJson)}`;
}

export function buildMobileShareText(payload: MobileHealthWorkoutPayload, unit: 'lb' | 'kg'): string {
  const vol =
    unit === 'kg'
      ? `${Math.round(payload.totalVolumeLb * 0.453592).toLocaleString()} kg`
      : `${payload.totalVolumeLb.toLocaleString()} lb`;
  return [
    `🏋️ ${payload.title}`,
    `Type: ${payload.workoutType}`,
    `Time Spent: ${payload.durationMin} min · ~${payload.activeCalories} kcal`,
    `Volume: ${vol} (${payload.totalSets} sets · ${payload.totalReps} reps · RPE ${payload.perceivedExertion}/10)`,
    payload.exerciseNames.length ? `Exercises: ${payload.exerciseNames.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Attempts direct native HealthKit / Health Connect write when wrapped with Capacitor,
 * otherwise returns false so the UI offers Apple Health Shortcut / TCX / Calendar / Share.
 */
export async function tryNativeHealthSync(payload: MobileHealthWorkoutPayload): Promise<boolean> {
  const win = window as unknown as {
    Capacitor?: {
      Plugins?: {
        Health?: { saveWorkout?: (p: unknown) => Promise<void> };
        CapacitorHealthkit?: { writeWorkout?: (p: unknown) => Promise<void> };
      };
    };
  };
  const healthPlugin = win?.Capacitor?.Plugins?.Health;
  if (healthPlugin?.saveWorkout) {
    await healthPlugin.saveWorkout({
      activityType: payload.workoutType,
      startDate: payload.startedAtIso,
      endDate: payload.completedAtIso,
      calories: payload.activeCalories,
      durationSeconds: payload.durationSec,
    });
    return true;
  }
  const hk = win?.Capacitor?.Plugins?.CapacitorHealthkit;
  if (hk?.writeWorkout) {
    await hk.writeWorkout({
      workoutActivityType: payload.workoutType,
      startDate: payload.startedAtIso,
      endDate: payload.completedAtIso,
      totalEnergyBurned: payload.activeCalories,
    });
    return true;
  }
  return false;
}

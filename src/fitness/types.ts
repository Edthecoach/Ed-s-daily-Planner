export type WorkoutType =
  | 'strength'
  | 'run'
  | 'walk'
  | 'bike'
  | 'swim'
  | 'mobility'
  | 'sports'
  | 'other';

export type WorkoutIntensity = 'easy' | 'moderate' | 'hard';
export type WorkoutFeeling = 1 | 2 | 3 | 4 | 5;
export type FitnessDistanceUnit = 'mi' | 'km';
export type FitnessWeightUnit = 'lb' | 'kg';
export type FitnessWaistUnit = 'in' | 'cm';
export type FitnessTab = 'log' | 'plan' | 'progress' | 'tasks';

export interface WorkoutSet {
  id: string;
  reps: number;
  weight: number;
  note: string;
}

export interface WorkoutExercise {
  id: string;
  name: string;
  sets: WorkoutSet[];
}

export interface Workout {
  id: string;
  ownerId: string;
  areaId: string;
  date: string; // YYYY-MM-DD
  type: WorkoutType;
  title: string;
  duration: number; // minutes
  intensity: WorkoutIntensity;
  feeling: WorkoutFeeling;
  distance: number | null;
  distanceUnit: FitnessDistanceUnit;
  calories: number | null;
  avgHeartRate: number | null;
  exercises: WorkoutExercise[];
  notes: string;
  templateId: string | null;
  plannedTaskId: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateWorkoutInput {
  areaId: string;
  date: string;
  type: WorkoutType;
  title: string;
  duration: number;
  intensity: WorkoutIntensity;
  feeling: WorkoutFeeling;
  distance?: number | null;
  distanceUnit?: FitnessDistanceUnit;
  calories?: number | null;
  avgHeartRate?: number | null;
  exercises?: WorkoutExercise[];
  notes?: string;
  templateId?: string | null;
  plannedTaskId?: string | null;
}

export interface UpdateWorkoutInput {
  date?: string;
  type?: WorkoutType;
  title?: string;
  duration?: number;
  intensity?: WorkoutIntensity;
  feeling?: WorkoutFeeling;
  distance?: number | null;
  distanceUnit?: FitnessDistanceUnit;
  calories?: number | null;
  avgHeartRate?: number | null;
  exercises?: WorkoutExercise[];
  notes?: string;
}

export interface WorkoutTemplate {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  type: WorkoutType;
  duration: number;
  intensity: WorkoutIntensity;
  distance: number | null;
  distanceUnit: FitnessDistanceUnit;
  exercises: WorkoutExercise[];
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateWorkoutTemplateInput {
  areaId: string;
  title: string;
  type: WorkoutType;
  duration: number;
  intensity: WorkoutIntensity;
  distance?: number | null;
  distanceUnit?: FitnessDistanceUnit;
  exercises?: WorkoutExercise[];
  notes?: string;
}

export interface UpdateWorkoutTemplateInput {
  title?: string;
  type?: WorkoutType;
  duration?: number;
  intensity?: WorkoutIntensity;
  distance?: number | null;
  distanceUnit?: FitnessDistanceUnit;
  exercises?: WorkoutExercise[];
  notes?: string;
}

export interface BodyMeasurement {
  id: string;
  ownerId: string;
  areaId: string;
  date: string; // YYYY-MM-DD
  weight: number | null;
  weightUnit: FitnessWeightUnit;
  waist: number | null;
  waistUnit: FitnessWaistUnit;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  restingHeartRate: number | null;
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateMeasurementInput {
  areaId: string;
  date: string;
  weight?: number | null;
  weightUnit?: FitnessWeightUnit;
  waist?: number | null;
  waistUnit?: FitnessWaistUnit;
  bpSystolic?: number | null;
  bpDiastolic?: number | null;
  restingHeartRate?: number | null;
  notes?: string;
}

export interface FitnessDayPlan {
  dayOfWeek: number; // 0=Sun, 1=Mon, ..., 6=Sat
  mode: 'rest' | 'workout';
  templateId: string | null;
  workoutType: WorkoutType;
  title: string;
  duration: number;
  intensity: WorkoutIntensity;
  distance: number | null;
  distanceUnit: FitnessDistanceUnit;
  linkedTaskSeriesId: string | null;
}

export interface FitnessWeeklyPlan {
  id: string;
  ownerId: string;
  areaId: string;
  days: FitnessDayPlan[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface FitnessMeasurementFields {
  weight: boolean;
  waist: boolean;
  bloodPressure: boolean;
  restingHeartRate: boolean;
}

export interface FitnessMeasurementTargets {
  weight: number | null;
  waist: number | null;
  restingHeartRate: number | null;
}

export interface FitnessSettingsPatch {
  fitnessDistanceUnit?: FitnessDistanceUnit;
  fitnessWeightUnit?: FitnessWeightUnit;
  fitnessWeeklyWorkoutsGoal?: number;
  fitnessWeeklyMinutesGoal?: number;
  fitnessWeeklyDistanceGoal?: number;
  fitnessMeasurementFields?: FitnessMeasurementFields;
  fitnessMeasurementTargets?: FitnessMeasurementTargets;
  fitnessWorkoutReminderEnabled?: boolean;
  fitnessWorkoutReminderTime?: string;
  fitnessWeighInReminderEnabled?: boolean;
  fitnessWeighInReminderDay?: number;
  fitnessWeighInReminderTime?: string;
}

export interface WorkoutPrefillDraft {
  date?: string;
  type?: WorkoutType;
  title?: string;
  duration?: number;
  intensity?: WorkoutIntensity;
  distance?: number | null;
  distanceUnit?: FitnessDistanceUnit;
  exercises?: WorkoutExercise[];
  notes?: string;
  templateId?: string | null;
  plannedTaskId?: string | null;
}

export const DEFAULT_FITNESS_DISTANCE_UNIT: FitnessDistanceUnit = 'mi';
export const DEFAULT_FITNESS_WEIGHT_UNIT: FitnessWeightUnit = 'lb';
export const DEFAULT_FITNESS_WEEKLY_WORKOUTS_GOAL = 4;
export const DEFAULT_FITNESS_WEEKLY_MINUTES_GOAL = 150;
export const DEFAULT_FITNESS_WEEKLY_DISTANCE_GOAL = 10;
export const DEFAULT_FITNESS_WORKOUT_REMINDER_TIME = '07:00';
export const DEFAULT_FITNESS_WEIGH_IN_REMINDER_DAY = 1; // Monday
export const DEFAULT_FITNESS_WEIGH_IN_REMINDER_TIME = '07:30';

export const DEFAULT_FITNESS_MEASUREMENT_FIELDS: FitnessMeasurementFields = {
  weight: true,
  waist: false,
  bloodPressure: false,
  restingHeartRate: false,
};

export const DEFAULT_FITNESS_MEASUREMENT_TARGETS: FitnessMeasurementTargets = {
  weight: null,
  waist: null,
  restingHeartRate: null,
};

export const WORKOUT_TYPE_META: Record<
  WorkoutType,
  {
    label: string;
    shortLabel: string;
    supportsDistance: boolean;
    supportsExercises: boolean;
    defaultDuration: number;
    accentColor: string;
  }
> = {
  strength: {
    label: 'Strength',
    shortLabel: 'Strength',
    supportsDistance: false,
    supportsExercises: true,
    defaultDuration: 45,
    accentColor: '#ea580c',
  },
  run: {
    label: 'Run',
    shortLabel: 'Run',
    supportsDistance: true,
    supportsExercises: false,
    defaultDuration: 30,
    accentColor: '#0284c7',
  },
  walk: {
    label: 'Walk',
    shortLabel: 'Walk',
    supportsDistance: true,
    supportsExercises: false,
    defaultDuration: 35,
    accentColor: '#059669',
  },
  bike: {
    label: 'Bike',
    shortLabel: 'Bike',
    supportsDistance: true,
    supportsExercises: false,
    defaultDuration: 45,
    accentColor: '#2563eb',
  },
  swim: {
    label: 'Swim',
    shortLabel: 'Swim',
    supportsDistance: true,
    supportsExercises: false,
    defaultDuration: 30,
    accentColor: '#0891b2',
  },
  mobility: {
    label: 'Stretching & Mobility',
    shortLabel: 'Mobility',
    supportsDistance: false,
    supportsExercises: false,
    defaultDuration: 20,
    accentColor: '#7c3aed',
  },
  sports: {
    label: 'Sports',
    shortLabel: 'Sports',
    supportsDistance: false,
    supportsExercises: false,
    defaultDuration: 60,
    accentColor: '#d97706',
  },
  other: {
    label: 'Other',
    shortLabel: 'Other',
    supportsDistance: false,
    supportsExercises: false,
    defaultDuration: 30,
    accentColor: '#64748b',
  },
};

export const WORKOUT_TYPE_ORDER: WorkoutType[] = [
  'strength',
  'run',
  'walk',
  'bike',
  'swim',
  'mobility',
  'sports',
  'other',
];

export const WORKOUT_FEELING_LABELS: Record<WorkoutFeeling, string> = {
  1: 'Drained',
  2: 'Sluggish',
  3: 'Steady',
  4: 'Strong',
  5: 'Energized',
};

export const COMMON_STRENGTH_EXERCISES: string[] = [
  'Bench Press',
  'Incline Dumbbell Press',
  'Overhead Press',
  'Push-Ups',
  'Pull-Ups',
  'Lat Pulldown',
  'Barbell Row',
  'Dumbbell Row',
  'Back Squat',
  'Goblet Squat',
  'Romanian Deadlift',
  'Deadlift',
  'Lunges',
  'Bulgarian Split Squat',
  'Leg Press',
  'Bicep Curls',
  'Tricep Pushdown',
  'Lateral Raises',
  'Face Pulls',
  'Plank',
  'Kettlebell Swing',
];

export const STARTER_WORKOUT_TEMPLATES: Array<
  Omit<CreateWorkoutTemplateInput, 'areaId'>
> = [
  {
    title: 'Upper body',
    type: 'strength',
    duration: 45,
    intensity: 'moderate',
    distance: null,
    distanceUnit: 'mi',
    exercises: [
      {
        id: 'ex_upper_1',
        name: 'Bench Press',
        sets: [
          { id: 'set_u1_1', reps: 8, weight: 135, note: '' },
          { id: 'set_u1_2', reps: 8, weight: 135, note: '' },
          { id: 'set_u1_3', reps: 8, weight: 135, note: '' },
        ],
      },
      {
        id: 'ex_upper_2',
        name: 'Dumbbell Row',
        sets: [
          { id: 'set_u2_1', reps: 10, weight: 45, note: '' },
          { id: 'set_u2_2', reps: 10, weight: 45, note: '' },
          { id: 'set_u2_3', reps: 10, weight: 45, note: '' },
        ],
      },
      {
        id: 'ex_upper_3',
        name: 'Overhead Press',
        sets: [
          { id: 'set_u3_1', reps: 10, weight: 65, note: '' },
          { id: 'set_u3_2', reps: 10, weight: 65, note: '' },
          { id: 'set_u3_3', reps: 10, weight: 65, note: '' },
        ],
      },
    ],
    notes: 'Warm up shoulders 5 minutes before working sets.',
  },
  {
    title: 'Lower body',
    type: 'strength',
    duration: 45,
    intensity: 'moderate',
    distance: null,
    distanceUnit: 'mi',
    exercises: [
      {
        id: 'ex_lower_1',
        name: 'Back Squat',
        sets: [
          { id: 'set_l1_1', reps: 8, weight: 135, note: '' },
          { id: 'set_l1_2', reps: 8, weight: 135, note: '' },
          { id: 'set_l1_3', reps: 8, weight: 135, note: '' },
        ],
      },
      {
        id: 'ex_lower_2',
        name: 'Romanian Deadlift',
        sets: [
          { id: 'set_l2_1', reps: 10, weight: 95, note: '' },
          { id: 'set_l2_2', reps: 10, weight: 95, note: '' },
          { id: 'set_l2_3', reps: 10, weight: 95, note: '' },
        ],
      },
      {
        id: 'ex_lower_3',
        name: 'Lunges',
        sets: [
          { id: 'set_l3_1', reps: 10, weight: 25, note: 'Each side' },
          { id: 'set_l3_2', reps: 10, weight: 25, note: 'Each side' },
        ],
      },
    ],
    notes: '',
  },
  {
    title: 'Morning 3-mile walk',
    type: 'walk',
    duration: 45,
    intensity: 'easy',
    distance: 3,
    distanceUnit: 'mi',
    exercises: [],
    notes: 'Brisk steady pace outdoors.',
  },
  {
    title: '30-min Easy Run',
    type: 'run',
    duration: 30,
    intensity: 'moderate',
    distance: 3,
    distanceUnit: 'mi',
    exercises: [],
    notes: 'Conversational pace.',
  },
  {
    title: 'Mobility & Stretching',
    type: 'mobility',
    duration: 20,
    intensity: 'easy',
    distance: null,
    distanceUnit: 'mi',
    exercises: [],
    notes: 'Hips, thoracic spine, and hamstrings.',
  },
];

export const WEEKDAY_ORDER_MON_FIRST: Array<{ dayOfWeek: number; label: string; shortLabel: string }> = [
  { dayOfWeek: 1, label: 'Monday', shortLabel: 'Mon' },
  { dayOfWeek: 2, label: 'Tuesday', shortLabel: 'Tue' },
  { dayOfWeek: 3, label: 'Wednesday', shortLabel: 'Wed' },
  { dayOfWeek: 4, label: 'Thursday', shortLabel: 'Thu' },
  { dayOfWeek: 5, label: 'Friday', shortLabel: 'Fri' },
  { dayOfWeek: 6, label: 'Saturday', shortLabel: 'Sat' },
  { dayOfWeek: 0, label: 'Sunday', shortLabel: 'Sun' },
];

export function createDefaultWeeklyPlanDays(
  distanceUnit: FitnessDistanceUnit = DEFAULT_FITNESS_DISTANCE_UNIT
): FitnessDayPlan[] {
  return WEEKDAY_ORDER_MON_FIRST.map(({ dayOfWeek }) => ({
    dayOfWeek,
    mode: 'rest',
    templateId: null,
    workoutType: 'strength',
    title: '',
    duration: 30,
    intensity: 'moderate',
    distance: null,
    distanceUnit,
    linkedTaskSeriesId: null,
  }));
}

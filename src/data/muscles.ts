import { MuscleId } from '../types';

export interface MuscleInfo {
  id: MuscleId;
  name: string;
  shortName: string;
  region: 'upper_push' | 'upper_pull' | 'lower' | 'core';
  bodySide: 'front' | 'back' | 'both';
  size: 'small' | 'medium' | 'large';
  fullRecoveryHours: number;
}

export const MUSCLES: MuscleInfo[] = [
  { id: 'chest', name: 'Chest', shortName: 'Chest', region: 'upper_push', bodySide: 'front', size: 'large', fullRecoveryHours: 72 },
  { id: 'shoulders', name: 'Shoulders', shortName: 'Delts', region: 'upper_push', bodySide: 'both', size: 'medium', fullRecoveryHours: 56 },
  { id: 'triceps', name: 'Triceps', shortName: 'Triceps', region: 'upper_push', bodySide: 'back', size: 'small', fullRecoveryHours: 48 },
  { id: 'lats', name: 'Lats', shortName: 'Lats', region: 'upper_pull', bodySide: 'back', size: 'large', fullRecoveryHours: 72 },
  { id: 'upper_back', name: 'Upper Back', shortName: 'Mid Back', region: 'upper_pull', bodySide: 'back', size: 'large', fullRecoveryHours: 68 },
  { id: 'traps', name: 'Traps', shortName: 'Traps', region: 'upper_pull', bodySide: 'back', size: 'medium', fullRecoveryHours: 54 },
  { id: 'biceps', name: 'Biceps', shortName: 'Biceps', region: 'upper_pull', bodySide: 'front', size: 'small', fullRecoveryHours: 48 },
  { id: 'forearms', name: 'Forearms', shortName: 'Forearms', region: 'upper_pull', bodySide: 'both', size: 'small', fullRecoveryHours: 42 },
  { id: 'lower_back', name: 'Lower Back', shortName: 'Low Back', region: 'core', bodySide: 'back', size: 'large', fullRecoveryHours: 78 },
  { id: 'abs', name: 'Abs & Obliques', shortName: 'Abs', region: 'core', bodySide: 'front', size: 'small', fullRecoveryHours: 42 },
  { id: 'quads', name: 'Quadriceps', shortName: 'Quads', region: 'lower', bodySide: 'front', size: 'large', fullRecoveryHours: 80 },
  { id: 'hamstrings', name: 'Hamstrings', shortName: 'Hams', region: 'lower', bodySide: 'back', size: 'large', fullRecoveryHours: 80 },
  { id: 'glutes', name: 'Glutes', shortName: 'Glutes', region: 'lower', bodySide: 'back', size: 'large', fullRecoveryHours: 76 },
  { id: 'calves', name: 'Calves', shortName: 'Calves', region: 'lower', bodySide: 'back', size: 'small', fullRecoveryHours: 44 },
  { id: 'adductors', name: 'Adductors', shortName: 'Adductors', region: 'lower', bodySide: 'front', size: 'medium', fullRecoveryHours: 56 },
  { id: 'abductors', name: 'Abductors', shortName: 'Abductors', region: 'lower', bodySide: 'back', size: 'medium', fullRecoveryHours: 56 },
];

export const MUSCLE_MAP: Record<MuscleId, MuscleInfo> = MUSCLES.reduce(
  (acc, m) => {
    acc[m.id] = m;
    return acc;
  },
  {} as Record<MuscleId, MuscleInfo>
);

export const PRIMARY_DISPLAY_MUSCLES: MuscleId[] = [
  'chest',
  'lats',
  'upper_back',
  'shoulders',
  'quads',
  'hamstrings',
  'glutes',
  'biceps',
  'triceps',
  'abs',
  'lower_back',
  'calves',
  'traps',
  'forearms',
  'adductors',
  'abductors',
];

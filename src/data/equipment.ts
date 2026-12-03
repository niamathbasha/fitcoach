import { EquipmentId } from '../types';

export interface EquipmentItem {
  id: EquipmentId;
  name: string;
  group: 'Free Weights' | 'Benches & Racks' | 'Cables & Machines' | 'Accessories & Cardio';
}

export const EQUIPMENT_LIST: EquipmentItem[] = [
  // Free Weights
  { id: 'barbell', name: 'Barbell & Plates', group: 'Free Weights' },
  { id: 'dumbbells', name: 'Dumbbells', group: 'Free Weights' },
  { id: 'kettlebells', name: 'Kettlebells', group: 'Free Weights' },
  { id: 'ez_bar', name: 'EZ-Curl Bar', group: 'Free Weights' },
  // Benches & Racks
  { id: 'flat_bench', name: 'Flat Bench', group: 'Benches & Racks' },
  { id: 'incline_bench', name: 'Adjustable / Incline Bench', group: 'Benches & Racks' },
  { id: 'squat_rack', name: 'Squat Rack / Power Cage', group: 'Benches & Racks' },
  { id: 'pullup_bar', name: 'Pull-Up Bar', group: 'Benches & Racks' },
  { id: 'dip_bars', name: 'Dip Station', group: 'Benches & Racks' },
  // Cables & Machines
  { id: 'cable_machine', name: 'Cable Machine / Pulley', group: 'Cables & Machines' },
  { id: 'lat_pulldown', name: 'Lat Pulldown Machine', group: 'Cables & Machines' },
  { id: 'leg_press', name: 'Leg Press Machine', group: 'Cables & Machines' },
  { id: 'leg_extension', name: 'Leg Extension Machine', group: 'Cables & Machines' },
  { id: 'leg_curl', name: 'Leg Curl Machine', group: 'Cables & Machines' },
  { id: 'smith_machine', name: 'Smith Machine', group: 'Cables & Machines' },
  { id: 'pec_deck', name: 'Pec Deck / Rear Delt Fly', group: 'Cables & Machines' },
  { id: 'chest_press_machine', name: 'Chest Press Machine', group: 'Cables & Machines' },
  { id: 'seated_row_machine', name: 'Seated Row Machine', group: 'Cables & Machines' },
  { id: 'calf_machine', name: 'Calf Raise Machine', group: 'Cables & Machines' },
  // Accessories & Cardio
  { id: 'resistance_bands', name: 'Resistance Bands', group: 'Accessories & Cardio' },
  { id: 'ab_wheel', name: 'Ab Wheel', group: 'Accessories & Cardio' },
  { id: 'rowing_machine', name: 'Rowing Machine', group: 'Accessories & Cardio' },
  { id: 'treadmill', name: 'Treadmill', group: 'Accessories & Cardio' },
  { id: 'stationary_bike', name: 'Stationary Bike', group: 'Accessories & Cardio' },
];

export const EQUIPMENT_MAP: Record<EquipmentId, EquipmentItem> = EQUIPMENT_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<EquipmentId, EquipmentItem>
);

export const GYM_PRESETS: { name: string; description: string; equipment: EquipmentId[] }[] = [
  {
    name: 'Commercial Gym',
    description: 'Full access to free weights, racks, cables & machines',
    equipment: EQUIPMENT_LIST.map((e) => e.id),
  },
  {
    name: 'Home Dumbbell & Bench',
    description: 'Dumbbells, adjustable bench, pull-up bar & bands',
    equipment: [
      'dumbbells',
      'kettlebells',
      'flat_bench',
      'incline_bench',
      'pullup_bar',
      'resistance_bands',
      'ab_wheel',
    ],
  },
  {
    name: 'Garage Barbell Gym',
    description: 'Power rack, barbell, bench, pull-up bar & dumbbells',
    equipment: [
      'barbell',
      'dumbbells',
      'ez_bar',
      'flat_bench',
      'incline_bench',
      'squat_rack',
      'pullup_bar',
      'dip_bars',
      'resistance_bands',
    ],
  },
  {
    name: 'Bodyweight / Travel',
    description: 'Zero equipment needed — train anywhere',
    equipment: [],
  },
];

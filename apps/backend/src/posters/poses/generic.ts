// A reasonable scene for exercises a gym added itself, chosen from muscle group and equipment.
import type { Scene } from '../scene.js';
import { curl, overheadExtension, pushdown } from './arms.js';
import { run } from './cardio.js';
import { plank } from './core.js';
import { squat } from './legs.js';
import { bentOverRow, latPulldown } from './pull.js';
import { benchPress, machineChestPress, overheadPress } from './push.js';

export function genericScene(group: string, equipment: string): Scene {
  const db = equipment === 'dumbbell';
  switch (group) {
    case 'chest': return equipment === 'machine' || equipment === 'cable' ? machineChestPress() : benchPress('flat', db ? 'dumbbell' : 'barbell');
    case 'back': return equipment === 'cable' || equipment === 'machine' ? latPulldown() : bentOverRow('barbell');
    case 'shoulders': return overheadPress(db ? 'dumbbell' : 'barbell', db);
    case 'biceps': return curl(equipment === 'barbell' ? 'barbell' : equipment === 'cable' ? 'cable' : 'dumbbell');
    case 'triceps': return equipment === 'cable' ? pushdown('bar') : overheadExtension();
    case 'legs': return squat(db ? 'goblet' : equipment === 'barbell' ? 'back' : 'bodyweight');
    case 'cardio': return run(equipment === 'machine');
    default: return plank();
  }
}

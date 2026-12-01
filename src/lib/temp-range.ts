export type TempRangeLevel = 'none' | 'ok' | 'warn' | 'alert';

export type TempRangeEval = {
  level: TempRangeLevel;
  diff: number | null;
  label: string;
};

/**
 * Evalúa la temperatura actual frente al rango de operación del equipo:
 * - Hasta +5°C sobre tempOp: OKAY
 * - Más de +5°C y menor a +15°C (incluye +10°C): Advertencia
 * - +15°C o más sobre tempOp: Alarma
 */
export function evalTempRange(
  temp: number | null | undefined,
  tempOp: number | null | undefined,
): TempRangeEval {
  if (temp === null || temp === undefined || tempOp === null || tempOp === undefined) {
    return { level: 'none', diff: null, label: 'Sin rango' };
  }
  const diff = Math.round((temp - tempOp) * 10) / 10;
  const sign = diff > 0 ? `+${diff}` : `${diff}`;
  if (diff >= 15) {
    return { level: 'alert', diff, label: `ALARMA (${sign}° sobre ${tempOp}°)` };
  }
  if (diff > 5) {
    return { level: 'warn', diff, label: `Advertencia (${sign}° sobre ${tempOp}°)` };
  }
  return { level: 'ok', diff, label: `OKAY (${sign}° sobre ${tempOp}°)` };
}

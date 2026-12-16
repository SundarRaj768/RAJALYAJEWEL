import { useMemo } from 'react';

export interface DeviceProfile {
  webgl: boolean;
  lowPower: boolean;
  touch: boolean;
}

let cached: DeviceProfile | null = null;

export function detectDevice(): DeviceProfile {
  if (cached) return cached;
  let webgl = false;
  let force3d = false;
  try {
    const params = new URLSearchParams(window.location.search);
    const forceOff = params.has('nowebgl');
    const c = document.createElement('canvas');
    webgl = !forceOff && !!(c.getContext('webgl2') || c.getContext('webgl'));
    force3d = params.has('force3d');
  } catch {
    webgl = false;
  }
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const cores = nav.hardwareConcurrency ?? 8;
  const memory = nav.deviceMemory ?? 8;
  const saveData = !!nav.connection?.saveData;
  // ?force3d lets testers bypass the low-power check
  const lowPower = !force3d && (saveData || cores <= 2 || memory <= 2);
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  cached = { webgl, lowPower, touch };
  return cached;
}

export const useDeviceProfile = () => useMemo(() => detectDevice(), []);

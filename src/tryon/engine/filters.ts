/**
 * One Euro filter (Casiez et al. 2012): smooths jitter when still, follows quickly when moving.
 * Lower tracking confidence → stronger smoothing.
 */
const alpha = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  constructor(minCutoff = 1.2, beta = 0.02, dCutoff = 1) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }
  reset() {
    this.x = null;
  }
  filter(value: number, tMs: number, confidence = 1): number {
    if (this.x == null) {
      this.x = value;
      this.t = tMs;
      return value;
    }
    const dt = Math.max(1e-3, (tMs - this.t) / 1000);
    this.t = tMs;
    const dv = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (dv - this.dx);
    const conf = Math.min(1, Math.max(0.2, confidence));
    const cutoff = (this.minCutoff + this.beta * Math.abs(this.dx)) * conf;
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }
}

/** Filters a bundle of named numbers (an anchor's x, y, scale, angle…). */
export class Smoother {
  private f = new Map<string, OneEuro>();
  private minCutoff: number;
  private beta: number;
  constructor(minCutoff = 1.2, beta = 0.02) {
    this.minCutoff = minCutoff;
    this.beta = beta;
  }
  reset() {
    this.f.clear();
  }
  apply<T extends Record<string, number>>(values: T, tMs: number, confidence = 1): T {
    const out = {} as Record<string, number>;
    for (const [k, v] of Object.entries(values)) {
      let filter = this.f.get(k);
      if (!filter) this.f.set(k, (filter = new OneEuro(this.minCutoff, this.beta)));
      out[k] = filter.filter(v, tMs, confidence);
    }
    return out as T;
  }
}

/** Fades a layer in and out instead of popping. */
export class Fader {
  value = 0;
  step(target: number, dtMs: number, speedPerSec = 5) {
    const d = Math.min(1, (dtMs / 1000) * speedPerSec);
    this.value += (target - this.value) * d;
    return this.value;
  }
}

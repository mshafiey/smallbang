// Decibels → linear amplitude gain. 0 dB = unity; -6 dB ≈ 0.501; very negative → ~0.
export function dbToGain(db: number): number { return Math.pow(10, db / 20); }

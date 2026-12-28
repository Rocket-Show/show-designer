// does the preset put its fixtures in a pattern at all?
export function hasPattern(groupSize: number, wings: number, every: number): boolean {
  return Math.round(groupSize || 1) > 1 || Math.round(wings || 1) > 1 || Math.round(every || 0) > 1;
}

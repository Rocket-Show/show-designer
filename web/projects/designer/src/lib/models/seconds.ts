// The times of a scene and a preset are kept in milliseconds, and shown and typed in seconds.

// what a field shows for a time, nothing for none
export function millisToSeconds(millis: number): number {
  return millis === undefined || millis === null ? undefined : Math.round(millis) / 1000;
}

// The time a field ends up with, in milliseconds: what was typed in (2, 2.5 or 2,5), or the time it had before, if it was
// left alone or is no time. Nothing typed in is 0.
export function secondsToMillis(typed: any, beforeMillis: number): number {
  if (typed === millisToSeconds(beforeMillis)) {
    return beforeMillis;
  }

  const seconds = Number(String(typed ?? '').replace(',', '.'));

  return isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : beforeMillis;
}

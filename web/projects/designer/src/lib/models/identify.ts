// how long a fixture being identified stays lit, and then dark, while it blinks
export const identifyBlinkMillis = 500;

// is a fixture being identified lit at the passed time (or dark)? It blinks from the start of the clock on.
export function identifyIsLit(timeMillis: number): boolean {
  return ((Math.floor(timeMillis / identifyBlinkMillis) % 2) + 2) % 2 === 0;
}

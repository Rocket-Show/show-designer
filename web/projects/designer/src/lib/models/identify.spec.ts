import { identifyBlinkMillis, identifyIsLit } from './identify';

describe('identify', () => {
  it('should blink, lit first', () => {
    expect(identifyIsLit(0)).toBe(true);
    expect(identifyIsLit(identifyBlinkMillis - 0.1)).toBe(true);
    expect(identifyIsLit(identifyBlinkMillis)).toBe(false);
    expect(identifyIsLit(2 * identifyBlinkMillis)).toBe(true);
    // before the clock started, the other way round
    expect(identifyIsLit(-1)).toBe(false);
    expect(identifyIsLit(-identifyBlinkMillis - 1)).toBe(true);
  });
});

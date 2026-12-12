import { getHeldMillis } from './composition-hold';

// The time a timeline held at its hold points between two positions, which the steps and the effects of a clip run on for
describe('composition-hold', () => {
  const holds = [
    { positionMillis: 1000, heldMillis: 300 },
    { positionMillis: 4000, heldMillis: 1200 },
  ];

  it('adds up the holds between two positions, the ends included', () => {
    expect(getHeldMillis(holds, 0, 5000)).toBe(1500);
    expect(getHeldMillis(holds, 1000, 4000)).toBe(1500);
    expect(getHeldMillis(holds, 1001, 3999)).toBe(0);
    expect(getHeldMillis(holds, 2000, 4000)).toBe(1200);
  });

  it('holds nothing without holds', () => {
    expect(getHeldMillis(undefined, 0, 5000)).toBe(0);
    expect(getHeldMillis([], 0, 5000)).toBe(0);
  });
});

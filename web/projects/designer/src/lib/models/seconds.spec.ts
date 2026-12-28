import { millisToSeconds, secondsToMillis } from './seconds';

describe('the times shown in seconds', () => {
  it('are shown without more digits than there are milliseconds', () => {
    expect([0, 2, 250, 2000, 333.3333].map(millisToSeconds)).toEqual([0, 0.002, 0.25, 2, 0.333]);
    expect(millisToSeconds(undefined)).toBeUndefined();
    expect(millisToSeconds(null)).toBeUndefined();
  });

  it('are typed in with a point or a comma', () => {
    expect(['2', '2.5', '2,5', ' 0.25 ', '', 3].map((typed) => secondsToMillis(typed, 700))).toEqual([2000, 2500, 2500, 250, 0, 3000]);
    expect(secondsToMillis('0.0004', 700)).toBe(0);
  });

  it('stay what they were for anything which is no time, or if nothing was typed in', () => {
    expect(['later', '-1', 'Infinity', '1.2.3'].map((typed) => secondsToMillis(typed, 700))).toEqual([700, 700, 700, 700]);
    expect(secondsToMillis(0.333, 333.3333)).toBe(333.3333);
    expect(secondsToMillis(undefined, undefined)).toBeUndefined();
  });
});

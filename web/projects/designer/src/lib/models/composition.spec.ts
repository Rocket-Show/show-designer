import { Composition, wholeBeats } from './composition';

// A composition as the designer reads it from a project
describe('Composition', () => {
  it('reads a time signature as whole beats, as the lighting engine plays it', () => {
    expect(new Composition({ timeSignatureUpper: '12.50', timeSignatureLower: 8 }).timeSignatureUpper).toBe(13);
    expect(new Composition({ timeSignatureUpper: 3.4, timeSignatureLower: '4' }).timeSignatureUpper).toBe(3);
    expect(new Composition({ timeSignatureUpper: 0, timeSignatureLower: -2 }).timeSignatureLower).toBe(1);
    expect(new Composition({ timeSignatureUpper: 7, timeSignatureLower: 8 }).timeSignatureUpper).toBe(7);
  });

  it('leaves a time signature which is none alone', () => {
    expect(new Composition({}).timeSignatureUpper).toBeUndefined();
    expect(wholeBeats(undefined)).toBeUndefined();
    expect(wholeBeats(NaN)).toBeNaN();
  });

  it('plays a composition saved without a tempo at 120', () => {
    expect(new Composition({}).beatsPerMinute).toBe(120);
    expect(new Composition({ beatsPerMinute: '96' }).beatsPerMinute).toBe(96);
    expect(new Composition({ beatsPerMinute: 0 }).beatsPerMinute).toBe(120);
  });
});

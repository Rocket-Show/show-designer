import { Preset } from './preset';
import { getStepsLoopMillis } from './preset-step';
import { getStepLengths, getStepsOrderIndices } from './preset-steps-order';

// The order the steps of a preset are played in, pass by pass
describe('preset-steps-order', () => {
  // four steps of 100 ms each
  function preset(data: any = {}): Preset {
    return new Preset({
      uuid: 'steps',
      steps: [0, 100, 200, 300].map((startMillis, index) => ({ uuid: 'step-' + index, startMillis })),
      stepsLoopMillis: 400,
      ...data,
    });
  }

  it('loops a sequence of fewer than two steps over nothing, unless it is told how long', () => {
    expect(getStepsLoopMillis([], undefined)).toBe(0);
    expect(getStepsLoopMillis(preset().steps.slice(0, 1), undefined)).toBe(0);
    expect(getStepsLoopMillis(preset().steps.slice(0, 1), 300)).toBe(300);
  });

  it('knows how long each step lasts, none without steps', () => {
    expect(getStepLengths(preset())).toEqual([100, 100, 100, 100]);
    expect(getStepLengths(new Preset({ uuid: 'empty', steps: [] }))).toEqual([]);
  });

  it('plays the steps back again, the ends once, without the first one where the sequence starts over', () => {
    expect(getStepsOrderIndices(preset({ stepsOrder: 'backward' }))).toEqual([3, 2, 1, 0]);
    expect(getStepsOrderIndices(preset({ stepsOrder: 'pingpong', stepsLoop: false }))).toEqual([0, 1, 2, 3, 2, 1, 0]);
    expect(getStepsOrderIndices(preset({ stepsOrder: 'pingpong', stepsLoop: true }))).toEqual([0, 1, 2, 3, 2, 1]);
  });

  it('lets two steps take turns in a random order', () => {
    const two = preset({ stepsOrder: 'random' });
    two.steps = two.steps.slice(0, 2);
    two.stepsLoopMillis = 200;

    expect(getStepsOrderIndices(two, 0)).toEqual([0, 1]);
    expect(getStepsOrderIndices(two, 1)).toEqual([0, 1]);
  });
});

import { Project } from './project';

// The parts of the project which are no work on the show, because they say what the user is looking at rather than what
// the show is, or because they identify the project on the server. They stay as they are through an undo and a redo.
export const untrackedProjectKeys = [
  'id',
  'shareToken',
  'selectedPresetUuid',
  'selectedSceneUuids',
  'selectedStepUuid',
  'selectedCompositionUuid',
  'previewPreset',
  'stepPreviewRunning',
  'stepPreviewStartMillis',
  'identifyFixtureUuids',
  'resetFixtureUuids',
  'lampOnFixtureUuids',
  'dmxOverrides',
  'previewHolds',
  'previewHolding',
];

// everything of the project the user works on, as it is right now
export function getProjectState(project: Project): string {
  const tracked = { ...project } as any;

  for (const key of untrackedProjectKeys) {
    delete tracked[key];
  }

  return JSON.stringify(tracked);
}

// Is there nothing in one of the states which would be missed in the other? Whether a folder or a scene is open in its
// list is saved with the project as well, but it is no work to be lost. (A text typed by the user keeps its quotes
// escaped, so it is never taken for one of these.)
export function isSameWork(state1: string, state2: string): boolean {
  const work = (state: string) => state?.replace(/"expanded":(true|false)/g, '');

  return state1 === state2 || work(state1) === work(state2);
}

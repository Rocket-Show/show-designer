import { Project } from './project';
import { getProjectState, isSameWork } from './project-state';

// What of a project is work to be undone, saved and kept
describe('the state of a project', () => {
  let project: Project;

  beforeEach(() => {
    project = new Project({ uuid: 'show', name: 'Rock', scenes: [{ uuid: 'verse', name: 'Verse' }] });
  });

  it('holds the show, but not what the user is looking at', () => {
    const before = getProjectState(project);

    project.id = 5;
    project.selectedSceneUuids = ['verse'];
    project.previewPreset = true;
    expect(getProjectState(project)).toBe(before);

    project.scenes[0].name = 'Intro';
    expect(getProjectState(project)).not.toBe(before);
  });

  it('is the same work with a scene folded in the list, unlike with another name', () => {
    const before = getProjectState(project);

    project.scenes[0].expanded = false;
    expect(getProjectState(project)).not.toBe(before);
    expect(isSameWork(getProjectState(project), before)).toBe(true);

    project.scenes[0].name = '"expanded":true';
    const named = getProjectState(project);
    project.scenes[0].name = '"expanded":false';
    expect(isSameWork(getProjectState(project), named)).toBe(false);
  });

  it('is never the same as the one of a project never saved', () => {
    expect(isSameWork(getProjectState(project), undefined)).toBe(false);
  });
});

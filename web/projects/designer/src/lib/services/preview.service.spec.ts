import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrModule } from 'ngx-toastr';
import * as THREE from 'three';
import { Preset } from '../models/preset';
import { PresetRegionScene } from '../models/preset-region-scene';
import { Project } from '../models/project';
import { Scene } from '../models/scene';
import { ScenePlaybackRegion } from '../models/scene-playback-region';
import { PresetService } from './preset.service';
import { PreviewService } from './preview.service';
import { ProjectService } from './project.service';
import { SceneService } from './scene.service';

// The stage of the 3D preview, built from the sizes of the project.
// What the preview plays while nothing runs on the timeline: the selected preset on its own (soloed,
// or while no scene is selected), or else the presets of the selected scenes. And which step of the
// preset being edited it is on, for its list to mark and fill.
describe('PreviewService picking what to play', () => {
  let previewService: PreviewService;
  let presetService: PresetService;
  let sceneService: SceneService;
  let project: Project;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), ToastrModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });

    previewService = TestBed.inject(PreviewService);
    presetService = TestBed.inject(PresetService);
    sceneService = TestBed.inject(SceneService);

    project = new Project({
      presets: [
        {
          uuid: 'a',
          steps: [
            { uuid: 'dark', startMillis: 0 },
            { uuid: 'bright', startMillis: 1000 },
          ],
        },
        { uuid: 'b', steps: [{ uuid: 'b-step' }] },
        { uuid: 'c', steps: [{ uuid: 'c-step' }] },
      ],
      scenes: [
        { uuid: 'first', presetUuids: ['a', 'b'] },
        { uuid: 'second', presetUuids: ['c'] },
      ],
    });
    TestBed.inject(ProjectService).project = project;
    presetService.selectedPreset = project.presets[2];
  });

  function played(): string[] {
    return previewService.getPresets(0).map((playing) => playing.preset.uuid + (playing.scene ? ' in ' + playing.scene.uuid : ''));
  }

  it('plays the selected preset on its own while it is soloed', () => {
    project.previewPreset = true;
    sceneService.selectedScenes = [project.scenes[0]];

    expect(played()).toEqual(['c']);
  });

  it('plays the selected preset on its own while no scene is selected', () => {
    project.previewPreset = false;
    sceneService.selectedScenes = [];

    expect(played()).toEqual(['c']);
  });

  it('plays nothing while neither a preset nor a scene is selected', () => {
    presetService.selectedPreset = undefined;
    sceneService.selectedScenes = [];

    expect(played()).toEqual([]);
  });

  it('plays the presets of the selected scenes, the first ones on top', () => {
    project.previewPreset = false;
    sceneService.selectedScenes = [project.scenes[1], project.scenes[0]];

    // from the bottom to the top
    expect(played()).toEqual(['c in second', 'b in first', 'a in first']);
  });

  function marked(playing: PresetRegionScene, timeMillis: number): [string, number] {
    previewService.getChannelValues(timeMillis, [playing]);

    return [presetService.activeStep?.uuid, presetService.activeStepProgress];
  }

  it('marks the step the selected preset is on while its steps run', () => {
    presetService.selectedPreset = project.presets[0];
    project.stepPreviewRunning = true;
    project.stepPreviewStartMillis = 500;

    expect(marked(new PresetRegionScene(project.presets[0], undefined, undefined), 2000)).toEqual(['bright', 0.5]);
  });

  it('marks the step the selected preset is on while it plays on the timeline', () => {
    presetService.selectedPreset = project.presets[0];
    const region = new ScenePlaybackRegion({ startMillis: 1000, endMillis: 10000 });

    expect(marked(new PresetRegionScene(project.presets[0], region, project.scenes[0]), 1500)).toEqual(['dark', 0.5]);
  });

  it('marks no step while the selected preset holds the step being edited', () => {
    presetService.selectedPreset = project.presets[0];

    expect(marked(new PresetRegionScene(project.presets[0], undefined, undefined), 1500)).toEqual([undefined, 0]);
  });

  it('marks no step of a preset which is not the selected one', () => {
    project.stepPreviewRunning = true;
    const region = new ScenePlaybackRegion({ startMillis: 0, endMillis: 10000 });

    expect(marked(new PresetRegionScene(project.presets[0], region, project.scenes[0]), 1500)).toEqual([undefined, 0]);
  });
});

describe('PreviewService building the stage', () => {
  let service: PreviewService;
  let project: Project;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), ToastrModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });

    project = new Project({
      stageWidthCm: 800,
      stageHeightCm: 400,
      stageDepthCm: 500,
      stageFloorHeightCm: 50,
      stageCeilingHeightCm: 10,
      stagePillarWidthCm: 20,
    });
    TestBed.inject(ProjectService).project = project;
    service = TestBed.inject(PreviewService);
  });

  function boxes(): number[][] {
    return service.scene.children
      .filter((child) => child instanceof THREE.Mesh && (child as THREE.Mesh).geometry instanceof THREE.BoxGeometry)
      .map((child) => {
        const parameters = ((child as THREE.Mesh).geometry as THREE.BoxGeometry).parameters;
        return [parameters.width, parameters.height, parameters.depth, ...child.position.toArray()];
      });
  }

  it('builds nothing without a scene to show it in', () => {
    service.updateStage();

    expect(service.scene).toBeUndefined();
  });

  it('puts the floor, four pillars and the ceiling onto the ground', () => {
    service.scene = new THREE.Scene();

    service.updateStage();

    expect(service.scene.children.length).toBe(7);
    expect(boxes()).toEqual([
      [800, 50, 500, 0, 25, 0],
      [20, 400, 20, -390, 250, 240],
      [20, 400, 20, 390, 250, 240],
      [20, 400, 20, -390, 250, -240],
      [20, 400, 20, 390, 250, -240],
      [800, 10, 500, 0, 455, 0],
    ]);
    expect(service.scene.children.every((child) => !child.castShadow && !child.receiveShadow)).toBe(true);
  });

  it('builds the stage again with its new sizes', () => {
    service.scene = new THREE.Scene();
    service.updateStage();
    const old = service.scene.children[1] as THREE.Mesh;
    spyOn(old.geometry, 'dispose');

    project.stageWidthCm = 1000;
    service.updateStage();

    expect(service.scene.children.length).toBe(7);
    expect(service.scene.children).not.toContain(old);
    expect(old.geometry.dispose).toHaveBeenCalled();
    expect(boxes()[0][0]).toBe(1000);
  });

  it('builds a project without a stage of its own on the default stage', () => {
    const defaults = new Project();
    const loaded = new Project({ name: 'Old' });

    expect([
      loaded.stageWidthCm,
      loaded.stageHeightCm,
      loaded.stageDepthCm,
      loaded.stageFloorHeightCm,
      loaded.stageCeilingHeightCm,
      loaded.stagePillarWidthCm,
    ]).toEqual([
      defaults.stageWidthCm,
      defaults.stageHeightCm,
      defaults.stageDepthCm,
      defaults.stageFloorHeightCm,
      defaults.stageCeilingHeightCm,
      defaults.stagePillarWidthCm,
    ]);
    expect(loaded.selectedSceneUuids).toEqual([]);
  });

  it('marks the stage and the positions to be updated', () => {
    const fixtureSetup = jasmine.createSpy('fixtureSetup');
    service.doUpdateFixtureSetup.subscribe(fixtureSetup);

    service.stageAndPositionsDirty = false;
    service.doUpdateStageAndPositions.next();
    expect(service.stageAndPositionsDirty).toBe(true);

    service.stageAndPositionsDirty = false;
    service.updateFixtureSetup();
    expect(service.stageAndPositionsDirty).toBe(true);
    expect(fixtureSetup).toHaveBeenCalled();
  });

  it('highlights the fixtures of the presets edited', () => {
    const preset = new Preset({ uuid: 'p', fixtures: [{ fixtureUuid: 'f' }, { fixtureUuid: 'm', pixelKey: 'A1' }] });
    const presets = [new PresetRegionScene(preset, undefined, undefined)];

    expect(service.fixtureIsSelected('f', undefined, presets)).toBe(true);
    expect(service.fixtureIsSelected('m', 'A1', presets)).toBe(true);
    expect(service.fixtureIsSelected('m', 'A2', presets)).toBe(false);
    expect(service.fixtureIsSelected('other', undefined, presets)).toBe(false);
    expect(service.fixtureIsSelected('f', undefined, [])).toBe(false);
  });

  it('frees its materials', () => {
    const materials = [(service as any).fixtureMaterial, (service as any).fixtureSelectedMaterial];
    materials.forEach((material) => spyOn(material, 'dispose'));

    service.ngOnDestroy();

    expect(materials.map((material) => material.dispose.calls.count())).toEqual([1, 1]);
  });
});

// A scene of the AI looks plays on the stage before it is added: in place of the scenes or the preset picked, like a
// scene triggered at the moment it was picked, outside the timeline
describe('PreviewService previewing a scene of the AI looks', () => {
  let service: PreviewService;
  let timelineService: { playState: string; holds: any[] };

  beforeEach(() => {
    timelineService = { playState: 'stopped', holds: [{ positionMillis: 500, heldMillis: 2000 }] };
    service = new PreviewService(undefined, undefined, undefined, timelineService as any, undefined, undefined);
  });

  it('plays the presets of the scene, the topmost one last, from the moment it was picked', () => {
    const top = new Preset({ uuid: 'top' });
    const below = new Preset({ uuid: 'below' });
    const scene = new Scene({ uuid: 'ai', name: 'Chorus' });

    service.previewAiScene(scene, [top, below], 1000);

    const presets = service.getPresets(1200);
    expect(presets.map((preset) => preset.preset)).toEqual([below, top]);
    expect(presets.every((preset) => preset.scene === scene && preset.region.startMillis === 1000)).toBe(true);
    expect(service.aiPreviewScene).toBe(scene);

    // outside the timeline: its hold points are none of its business
    expect(service['getHolds'](presets[0])).toEqual([]);
    expect(service['getHolds'](new PresetRegionScene(top, new ScenePlaybackRegion(), scene))).toBe(timelineService.holds);
  });

  it('leaves the stage to the timeline while it plays, and to the project once it ends', () => {
    service.previewAiScene(new Scene({ uuid: 'ai' }), [new Preset({ uuid: 'top' })], 0);
    timelineService.playState = 'playing';
    (timelineService as any).getPresetsInTime = () => [];
    expect(service.getPresets(0)).toEqual([]);

    service.endAiPreview();
    expect(service.aiPreviewScene).toBeUndefined();
  });
});

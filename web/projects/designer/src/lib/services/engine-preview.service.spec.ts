import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NgZone } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrModule } from 'ngx-toastr';

import { profiles } from '../../../conformance/index';
import { FakeEngine } from '../engine/fake-engine.spec';
import { CompileCode } from '../engine/lighting-engine';
import { Preset } from '../models/preset';
import { Project } from '../models/project';
import { Scene } from '../models/scene';
import { ConfigService } from './config.service';
import { DmxService } from './dmx.service';
import { EnginePreviewService } from './engine-preview.service';
import { FixtureService } from './fixture.service';
import { PresetService } from './preset.service';
import { PreviewService } from './preview.service';
import { ProjectService } from './project.service';
import { SceneService } from './scene.service';
import { TimelineService } from './timeline.service';

describe('EnginePreviewService', () => {
  let fake: FakeEngine;
  let service: EnginePreviewService;
  let configService: ConfigService;
  let projectService: ProjectService;
  let fixtureService: FixtureService;
  let presetService: PresetService;
  let sceneService: SceneService;
  let timelineService: TimelineService;
  let previewService: PreviewService;
  let project: Project;

  // a par (6 channels) and a bar of three pixels (10 channels), on two universes
  function newProject(): Project {
    return new Project({
      version: 11,
      fixtureProfiles: [
        { ...JSON.parse(JSON.stringify(profiles['test/rgb-par'])), uuid: 'test/rgb-par' },
        { ...JSON.parse(JSON.stringify(profiles['test/pixel-bar'])), uuid: 'test/pixel-bar' },
      ],
      fixtures: [
        { uuid: 'par', name: 'Par', profileUuid: 'test/rgb-par', modeShortName: '6ch', dmxUniverseUuid: 'u', dmxFirstChannel: 0 },
        { uuid: 'bar', name: 'Bar', profileUuid: 'test/pixel-bar', modeShortName: '10ch', dmxUniverseUuid: 'v', dmxFirstChannel: 0 },
      ],
      presetFixtures: [{ fixtureUuid: 'par' }, { fixtureUuid: 'bar' }],
      presets: [{ uuid: 'look', name: 'Look', fixtures: [{ fixtureUuid: 'par' }], steps: [{ uuid: 'look-1' }, { uuid: 'look-2' }] }],
      scenes: [
        { uuid: 'scene-1', name: 'One', presetUuids: ['look'] },
        { uuid: 'scene-2', name: 'Two', presetUuids: [] },
      ],
      compositions: [{ uuid: 'song', name: 'Song' }],
      masterDimmerValue: 0.5,
    });
  }

  // the index the compiler would make: every part of the designer with its channels, in their order
  function indexOf(): any {
    const parts = fixtureService.cachedFixtures.map((cachedFixture) => ({
      fixture: cachedFixture.fixture.uuid === 'par' ? 0 : 1,
      pixelKey: cachedFixture.pixel ? cachedFixture.pixel.key : null,
      channels: cachedFixture.channels.map((channel) => channel.name),
    }));

    return {
      fixtures: ['par', 'bar'],
      parts,
      presets: ['look'],
      steps: [['look-1', 'look-2']],
      scenes: ['scene-1', 'scene-2'],
      compositions: [{ uuid: 'song', name: 'Song' }],
      universes: ['u', 'v'],
    };
  }

  // every channel of every part with a value: its number among the values of the frame
  function fillValues() {
    const count = fake.index.parts.reduce((sum, part) => sum + part.channels.length, 0);
    fake.frameValues = [];

    for (let value = 0; value < count; value++) {
      fake.frameValues.push(value);
    }
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), ToastrModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });

    service = TestBed.inject(EnginePreviewService);
    configService = TestBed.inject(ConfigService);
    projectService = TestBed.inject(ProjectService);
    fixtureService = TestBed.inject(FixtureService);
    presetService = TestBed.inject(PresetService);
    sceneService = TestBed.inject(SceneService);
    timelineService = TestBed.inject(TimelineService);
    previewService = TestBed.inject(PreviewService);

    project = newProject();
    projectService.project = project;
    fixtureService.updateCachedFixtures();
    timelineService.playState = 'paused';

    fake = new FakeEngine();
    fake.index = indexOf();
    fillValues();
    service.useEngine(fake.engine);
  });

  // what the browser tells the designer of an edit of the user (see EnginePreviewService.editEvents)
  function edited() {
    document.dispatchEvent(new Event('input'));
  }

  it('plays nothing without a project', () => {
    projectService.project = undefined;

    expect(service.getChannelValues(0)).toBeUndefined();
  });

  it('compiles the project without what the designer previews', () => {
    project.selectedPresetUuid = 'look';
    project.identifyFixtureUuids = ['par'];

    service.getChannelValues(0);

    const compiled = JSON.parse(fake.compiled[0]);
    expect(compiled.fixtures.length).toBe(2);
    expect(compiled.fixtureProfiles.length).toBe(2);
    expect(compiled.selectedPresetUuid).toBeUndefined();
    expect(compiled.identifyFixtureUuids).toBeUndefined();
    expect(compiled.masterDimmerValue).toBeUndefined();
    expect(service.compileMillis).toBeGreaterThanOrEqual(0);
  });

  it('hands the engine the tempo of the project with it, and its compositions as they are', () => {
    project.beatsPerMinute = 96;

    service.getChannelValues(0);

    const compiled = JSON.parse(fake.compiled[0]);
    expect(compiled.beatsPerMinute).toBe(96);
    expect(compiled.compositions.map((composition: any) => composition.uuid)).toEqual(['song']);
    expect(compiled.selectedCompositionUuid).toBeUndefined();

    // a new tempo compiles the show again
    project.beatsPerMinute = 100;
    edited();
    service.getChannelValues(1);
    expect(fake.compiled.length).toBe(2);
    expect(JSON.parse(fake.compiled[1]).beatsPerMinute).toBe(100);
  });

  it('looks at the project again only after the user did something, or after half a second', () => {
    let now = 1000;
    spyOn(performance, 'now').and.callFake(() => now);
    const signature = spyOn(service as any, 'projectJson').and.callThrough();

    service.getChannelValues(0);
    expect(fake.compiled.length).toBe(1);
    signature.calls.reset();

    // an edit nobody told of: not seen in the next frames, but within half a second
    project.stageWidthCm = 800;
    now += 16;
    service.getChannelValues(16);
    now += 16;
    service.getChannelValues(32);
    expect(signature).not.toHaveBeenCalled();
    expect(fake.compiled.length).toBe(1);

    now += EnginePreviewService.lookAgainMillis;
    service.getChannelValues(532);
    expect(fake.compiled.length).toBe(2);

    // an edit of the user's: seen in the next frame
    project.stageDepthCm = 900;
    edited();
    now += 16;
    service.getChannelValues(548);
    expect(fake.compiled.length).toBe(3);

    // a pointer moving without a button changes nothing: the project isn't looked at
    signature.calls.reset();
    document.dispatchEvent(new PointerEvent('pointermove', { buttons: 0 }));
    now += 16;
    service.getChannelValues(564);
    expect(signature).not.toHaveBeenCalled();

    // a new project is compiled at once
    projectService.project = newProject();
    fixtureService.updateCachedFixtures();
    now += 16;
    service.getChannelValues(580);
    expect(fake.compiled.length).toBe(4);
  });

  it('runs the steps of a scene of the AI looks from the moment it was picked', () => {
    const scene = new Scene({ uuid: 'ai-scene', name: 'AI', presetUuids: ['ai-look'] });
    const look = new Preset({ uuid: 'ai-look', name: 'AI look', fixtures: [{ fixtureUuid: 'par' }], steps: [{ uuid: 'ai-look-1' }] });
    fake.index = {
      ...indexOf(),
      presets: ['look', 'ai-look'],
      steps: [['look-1', 'look-2'], ['ai-look-1']],
      scenes: ['scene-1', 'scene-2', 'ai-scene'],
    };

    previewService.previewAiScene(scene, [look], 2500);
    service.getChannelValues(3000);

    // (running, from 2.5 s on)
    expect(fake.callsOf('le_set_step_preview').pop()).toEqual([1, 1, 2500000]);
  });

  it('plays a scene of the AI looks, compiled into the show, and lets it go again', () => {
    const scene = new Scene({ uuid: 'ai-scene', name: 'AI', presetUuids: ['ai-look'] });
    const look = new Preset({ uuid: 'ai-look', name: 'AI look', fixtures: [{ fixtureUuid: 'par' }], steps: [{ uuid: 'ai-look-1' }] });
    fake.index = {
      ...indexOf(),
      presets: ['look', 'ai-look'],
      steps: [['look-1', 'look-2'], ['ai-look-1']],
      scenes: ['scene-1', 'scene-2', 'ai-scene'],
    };
    sceneService.selectedScenes = [project.scenes[0]];

    previewService.previewAiScene(scene, [look], 0);
    service.getChannelValues(0);

    const compiled = JSON.parse(fake.compiled[fake.compiled.length - 1]);
    expect(compiled.presets.map((preset: any) => preset.uuid)).toEqual(['look', 'ai-look']);
    expect(compiled.scenes.map((compiledScene: any) => compiledScene.uuid)).toEqual(['scene-1', 'scene-2', 'ai-scene']);
    // the project itself stays as it is
    expect(project.presets.length).toBe(1);
    // the scene of the AI looks alone, not the scenes selected
    expect(fake.callsOf('le_clear_scenes').length).toBeGreaterThan(0);
    expect(fake.callsOf('le_select_scene').map((call) => call[1])).toEqual([2]);

    previewService.endAiPreview();
    fake.calls = [];
    service.getChannelValues(16);
    expect(JSON.parse(fake.compiled[fake.compiled.length - 1]).scenes.length).toBe(2);
    expect(fake.callsOf('le_select_scene').map((call) => call[1])).toEqual([0]);
  });

  it('has the universes of the frame it played', () => {
    const universe = new Array(512).fill(0);
    universe[7] = 42;
    fake.universes = [universe, new Array(512).fill(1)];

    expect(service.getUniverse('u')).toBeUndefined();
    const values = service.getChannelValues(0);

    expect(service.playedFrame(values)).toBe(true);
    expect(service.playedFrame(new Map())).toBe(false);
    expect(service.getUniverse('u')[7]).toBe(42);
    expect(service.getUniverse('unknown')).toBeUndefined();
    expect(service.getUniverse(undefined)).toBeUndefined();
  });

  it('forgets its show when it is done with', () => {
    service.getChannelValues(0);
    service.ngOnDestroy();

    expect(fake.freed).toEqual([1]);
    expect(service.getUniverse('u')).toBeUndefined();
  });

  it('leaves the stage dark and says why without engine.wasm', async () => {
    const fresh = new EnginePreviewService(
      configService,
      projectService,
      fixtureService,
      presetService,
      sceneService,
      timelineService,
      TestBed.inject(NgZone)
    );
    spyOn(console, 'error');
    spyOn(window, 'fetch').and.returnValue(Promise.resolve(new Response('', { status: 404 })));

    const loading = fresh.load();
    expect(fresh.state).toBe('loading');
    expect(fresh.playing).toBe(false);
    await loading;

    expect(fresh.state).toBe('missing');
    expect(fresh.playing).toBe(false);
    expect(fresh.getChannelValues(0)).toBeUndefined();
    expect(console.error).toHaveBeenCalled();
    expect(window.fetch).toHaveBeenCalledWith('assets/engine/engine.wasm');
    fresh.ngOnDestroy();
  });

  it('compiles the project again only once the show changed', () => {
    service.getChannelValues(0);
    project.selectedPresetUuid = 'look';
    project.masterDimmerValue = 1;
    service.getChannelValues(25);
    expect(fake.compiled.length).toBe(1);

    project.stageWidthCm = 800;
    edited();
    service.getChannelValues(50);
    expect(fake.compiled.length).toBe(2);
    expect(fake.freed).toEqual([1]);

    project.fixtureProfiles.push(project.fixtureProfiles[0]);
    service.getChannelValues(75);
    expect(fake.compiled.length).toBe(3);

    project.fixtureProfiles = project.fixtureProfiles.slice();
    service.getChannelValues(100);
    expect(fake.compiled.length).toBe(4);

    service.invalidate();
    service.getChannelValues(125);
    expect(fake.compiled.length).toBe(5);

    projectService.project = newProject();
    fixtureService.updateCachedFixtures();
    service.getChannelValues(150);
    expect(fake.compiled.length).toBe(6);
  });

  it('gives each part of the designer the values of its part of the show', () => {
    const values = service.getChannelValues(0);
    const par = fixtureService.cachedFixtures.find((cachedFixture) => cachedFixture.fixture.uuid === 'par');
    const pixel = fixtureService.cachedFixtures.find((cachedFixture) => cachedFixture.pixel);
    const parIndex = fake.index.parts.findIndex((part: any) => part.fixture === 0 && part.pixelKey === null);
    let base = 0;

    for (let part = 0; part < parIndex; part++) {
      base += fake.index.parts[part].channels.length;
    }

    const parValues = values.get(par);
    expect(parValues.map((value) => value.channelName)).toEqual(par.channels.map((channel) => channel.name));
    expect(parValues[0].value).toBe(base);
    expect(parValues[0].profileUuid).toBe('test/rgb-par');
    expect(values.get(pixel).length).toBe(pixel.channels.length);
  });

  it('leaves out the channels without a value, and the second channel of a name', () => {
    const par = fixtureService.cachedFixtures.find((cachedFixture) => cachedFixture.fixture.uuid === 'par');
    const part = fake.index.parts.find((candidate: any) => candidate.fixture === 0 && candidate.pixelKey === null);
    part.channels = ['Dimmer', 'Red', 'Red'];
    fake.index.parts = [part];
    fake.frameValues = [NaN, 10, 20];

    const values = service.getChannelValues(0);

    expect(values.get(par).map((value) => [value.channelName, value.value])).toEqual([['Red', 10]]);
    // a part the show hasn't gets no values
    expect(values.get(fixtureService.cachedFixtures.find((cachedFixture) => cachedFixture.pixel))).toEqual([]);
  });

  it('finds the parts again once the fixtures changed', () => {
    service.getChannelValues(0);
    fixtureService.updateCachedFixtures();

    const values = service.getChannelValues(25);

    expect(values.get(fixtureService.cachedFixtures[0]).length).toBeGreaterThan(0);
  });

  it('previews the preset being edited, at its step or with its steps running', () => {
    project.previewPreset = true;
    presetService.selectedPreset = project.presets[0];
    presetService.selectedStep = project.presets[0].steps[1];

    service.getChannelValues(0);
    project.stepPreviewRunning = true;
    project.stepPreviewStartMillis = 300;
    service.getChannelValues(25);

    expect(fake.callsOf('le_play_preview')).toEqual([
      [1, 1],
      [1, 1],
    ]);
    expect(fake.callsOf('le_select_preset')).toEqual([
      [1, 0, 1],
      [1, 0, 1],
    ]);
    expect(fake.callsOf('le_set_step_preview')).toEqual([
      [1, 0, 0],
      [1, 1, 300000],
    ]);
  });

  it('previews no preset if none is selected, or one the show does not know', () => {
    service.getChannelValues(0);
    presetService.selectedPreset = new Preset({ uuid: 'unknown' });
    presetService.selectedStep = undefined;
    service.getChannelValues(25);

    expect(fake.callsOf('le_select_preset')).toEqual([
      [1, -1, -1],
      [1, -1, -1],
    ]);
  });

  it('previews the selected scenes it knows', () => {
    sceneService.selectedScenes = [project.scenes[1], new Scene({ uuid: 'unknown' })];

    service.getChannelValues(0);

    expect(fake.callsOf('le_play_preview')).toEqual([[1, 0]]);
    expect(fake.callsOf('le_select_scene')).toEqual([[1, 1, 1]]);
  });

  describe('fading between the scenes', () => {
    const before = Number.MAX_SAFE_INTEGER / 1e6;

    beforeEach(() => {
      sceneService.selectScenes([project.scenes[0]]);
      service.getChannelValues(0);
      fake.calls = [];
    });

    it('fades from the scene played to the next one, from the moment it was picked', () => {
      spyOn(performance, 'now').and.returnValue(5000);
      sceneService.stepScene(true);

      service.getChannelValues(5010);
      service.getChannelValues(5026);

      // (once, before the scenes selected are told like with each frame)
      expect(fake.callsOf('le_fade_scene')).toEqual([
        [1, 5000000, 0, 0],
        [1, 5000000, 1, 1],
      ]);
      expect(fake.callsOf('le_live_reset')).toEqual([]);
      expect(fake.calls.map(([name]) => name).lastIndexOf('le_fade_scene')).toBeLessThan(
        fake.calls.map(([name]) => name).lastIndexOf('le_select_scene')
      );
      expect(fake.callsOf('le_select_scene').slice(-1)).toEqual([[1, 1, 1]]);
    });

    it('goes on fading, when the next scene is picked before it is over', () => {
      sceneService.stepScene(true);
      sceneService.stepScene(false);
      service.getChannelValues(before);

      expect(fake.callsOf('le_fade_scene').map(([, , scene, selected]) => [scene, selected])).toEqual([
        [0, 0],
        [1, 1],
        [1, 0],
        [0, 1],
      ]);
      expect(fake.callsOf('le_live_reset')).toEqual([]);
    });

    it('switches at once to a scene which was clicked, whatever still fades', () => {
      sceneService.stepScene(true);
      sceneService.selectScenes([project.scenes[0]]);
      service.getChannelValues(before);
      service.getChannelValues(before);

      expect(fake.callsOf('le_fade_scene')).toEqual([]);
      expect(fake.callsOf('le_live_reset')).toEqual([[1]]);
    });

    it('leaves out a scene the show does not know', () => {
      sceneService.selectedScenes = [new Scene({ uuid: 'unknown' })];
      sceneService.stepScene(true);
      service.getChannelValues(before);

      expect(fake.callsOf('le_fade_scene').map(([, , scene, selected]) => [scene, selected])).toEqual([[0, 1]]);
    });

    it('ends them for the scenes of the AI looks', () => {
      sceneService.stepScene(true);
      service.previewAiScene(new Scene({ uuid: 'ai' }), []);
      service.getChannelValues(before);
      service.endAiScene();
      service.getChannelValues(before);

      expect(fake.callsOf('le_fade_scene')).toEqual([]);
      expect(fake.callsOf('le_live_reset')).toEqual([[jasmine.any(Number)]] as any);
    });
  });

  it('plays the timeline of the composition playing, with its holds', () => {
    timelineService.selectedComposition = project.compositions[0];
    timelineService.playState = 'playing';
    timelineService.holds = [{ positionMillis: 1000, heldMillis: 400 }];

    service.getChannelValues(2000);
    service.getChannelValues(2025);

    // (once: playing it again starts what follows the beat over)
    expect(fake.callsOf('le_play_timeline')).toEqual([[1, 0, 0]]);
    expect(fake.callsOf('le_add_hold')).toEqual([
      [1, 1000000, 400000],
      [1, 1000000, 400000],
    ]);
    expect(fake.callsOf('le_set_position')[1]).toEqual([1, 2025000, 2025000, 0]);
  });

  it('plays no composition the show does not know', () => {
    timelineService.selectedComposition = undefined;
    timelineService.playState = 'playing';

    expect(service.getChannelValues(0)).toBeUndefined();
  });

  it('marks the fixtures identified, reset or lamped on', () => {
    project.identifyFixtureUuids = ['bar'];
    project.resetFixtureUuids = ['par'];
    project.lampOnFixtureUuids = ['par', 'bar'];

    service.getChannelValues(0);

    expect(fake.callsOf('le_identify')).toEqual([
      [1, 0, 0],
      [1, 1, 1],
    ]);
    expect(fake.callsOf('le_reset_fixture')).toEqual([
      [1, 0, 1],
      [1, 1, 0],
    ]);
    expect(fake.callsOf('le_lamp_on')).toEqual([
      [1, 0, 1],
      [1, 1, 1],
    ]);
  });

  it('holds the channels of the faders and dims by the master dimmer', () => {
    project.dmxOverrides = [
      { universeUuid: 'v', dmxChannel: 4, value: 99 },
      { universeUuid: 'unknown', dmxChannel: 1, value: 1 },
    ];

    service.getChannelValues(0);
    project.masterDimmerValue = undefined;
    service.getChannelValues(25);

    expect(fake.callsOf('le_set_override')).toEqual([
      [1, 1, 4, 99],
      [1, 1, 4, 99],
    ]);
    expect(fake.callsOf('le_set_master_dimmer')).toEqual([
      [1, 0.5],
      [1, 1],
    ]);
  });

  it('hands over the audio of the last 6 s, then only the frames it does not have', () => {
    const audio = (index: number) => (index === 5 ? undefined : [index]);

    service.getChannelValues(6000, audio);
    let frames = fake.callsOf('le_audio_frame').map((call) => call[1]);
    expect(frames.length).toBe(300);
    expect(frames[0]).toBe(0);
    expect(frames[frames.length - 1]).toBe(300);

    fake.calls = [];
    service.getChannelValues(6045, audio);
    expect(fake.callsOf('le_audio_frame').map((call) => call[1])).toEqual([301, 302]);
    expect(fake.callsOf('le_clear_audio').length).toBe(0);

    // a jump back starts over
    fake.calls = [];
    service.getChannelValues(100, audio);
    expect(fake.callsOf('le_clear_audio').length).toBe(1);
    frames = fake.callsOf('le_audio_frame').map((call) => call[1]);
    expect(frames).toEqual([0, 1, 2, 3, 4]);

    // no audio anymore: forgotten once
    fake.calls = [];
    service.getChannelValues(125);
    service.getChannelValues(150);
    expect(fake.callsOf('le_clear_audio').length).toBe(1);
  });

  it('plays no project it can not compile, and says why', () => {
    spyOn(console, 'warn');
    fake.compileCode = CompileCode.unreadable;
    fake.message = 'no such profile';

    expect(service.getChannelValues(0)).toBeUndefined();
    expect(service.getChannelValues(25)).toBeUndefined();
    expect(service.unplayable).toBe('no such profile');
    expect(console.warn).toHaveBeenCalledTimes(1);

    fake.message = '';
    service.invalidate();
    service.getChannelValues(50);
    expect(service.unplayable).toBe('code 1');

    fake.compileCode = CompileCode.show;
    service.invalidate();
    expect(service.getChannelValues(75)).toBeDefined();
    expect(service.unplayable).toBeUndefined();
  });

  it('says so where the engine does not take the show', () => {
    spyOn(console, 'warn');
    fake.refuseShows = true;

    expect(service.getChannelValues(0)).toBeUndefined();
    expect(service.unplayable).toBe('the engine took no show of the project');
  });

  it('loads a new engine once the engine traps, and gives it up when that one traps as well', () => {
    spyOn(console, 'error');
    const load = spyOn(service, 'load').and.returnValue(Promise.resolve(undefined));
    service.getChannelValues(0);
    expect(service.playing).toBe(true);

    fake.trapping = 'le_render';
    expect(service.getChannelValues(1)).toBeUndefined();

    // the first time: the show forgotten, a new engine asked for
    expect(fake.freed.length).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(service.playing).toBe(false);
    expect(service.state).not.toBe('failed');
    expect(service.getUniverse('u')).toBeUndefined();

    // the new one plays on, until it traps as well
    const fresh = new FakeEngine();
    fresh.index = fake.index;
    fresh.frameValues = fake.frameValues;
    service.useEngine(fresh.engine);
    expect(service.getChannelValues(2)).toBeDefined();

    fresh.trapping = 'le_render';
    expect(service.getChannelValues(3)).toBeUndefined();
    expect(service.state).toBe('failed');
    expect(load).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledTimes(2);

    // and is asked no more
    fresh.trapping = undefined;
    const compiles = fresh.compiled.length;
    expect(service.getChannelValues(4)).toBeUndefined();
    expect(previewService.getChannelValues(4, previewService.getPresets(4)).size).toBe(0);
    expect(fresh.compiled.length).toBe(compiles);
  });

  it('loads a new engine as well where the universes trap', () => {
    spyOn(console, 'error');
    const load = spyOn(service, 'load').and.returnValue(Promise.resolve(undefined));
    fake.universes = [new Array(512).fill(0)];
    service.getChannelValues(0);

    fake.trapping = 'le_universes_ptr';
    expect(service.getUniverse('u')).toBeUndefined();

    expect(load).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('asks for engine.wasm again after it could not be loaded, less and less often', async () => {
    const fresh = new EnginePreviewService(
      configService,
      projectService,
      fixtureService,
      presetService,
      sceneService,
      timelineService,
      TestBed.inject(NgZone)
    );
    spyOn(console, 'error');
    let now = 1000;
    spyOn(performance, 'now').and.callFake(() => now);
    const fetched = spyOn(window, 'fetch').and.returnValue(Promise.resolve(new Response('', { status: 404 })));

    await fresh.load();
    expect(fresh.state).toBe('missing');

    // not before 5 s
    now += EnginePreviewService.firstRetryMillis - 1;
    fresh.getChannelValues(0);
    expect(fetched).toHaveBeenCalledTimes(1);

    now += 1;
    fresh.getChannelValues(0);
    expect(fetched).toHaveBeenCalledTimes(2);
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // then 15 s later
    now += EnginePreviewService.firstRetryMillis;
    fresh.getChannelValues(0);
    expect(fetched).toHaveBeenCalledTimes(2);
    fresh.ngOnDestroy();
  });

  it('is ready once engine.wasm is loaded', async () => {
    // the real one, where karma serves it (see engine-conformance.spec.ts)
    const available = await fetch('/assets/engine/engine.wasm').then(
      (response) => response.ok,
      () => false
    );
    if (!available) {
      pending('engine.wasm is not built (web/engine/build.sh)');
      return;
    }
    configService.engineUrl = '/assets/engine/engine.wasm';
    (service as any).loading = undefined;

    const engine = await service.load();

    expect(engine).toBeDefined();
    expect(service.state).toBe('ready');
    expect(await service.load()).toBe(engine);
  });

  describe('in the preview', () => {
    it('works out the frames of the preview and keeps the step list going', () => {
      presetService.selectedPreset = project.presets[0];
      project.stepPreviewRunning = true;
      project.stepPreviewStartMillis = 0;

      const values = previewService.getChannelValues(1100, previewService.getPresets(1100));

      expect(service.playedFrame(values)).toBe(true);
      expect(project.presets[0].steps).toContain(presetService.activeStep);
    });

    it('leaves the stage dark where the engine can not play', () => {
      fake.compileCode = CompileCode.tooLarge;
      spyOn(console, 'warn');

      const values = previewService.getChannelValues(100, previewService.getPresets(100));

      expect(values).toBeDefined();
      expect(service.playedFrame(values)).toBe(false);
    });

    it('hands the engine the audio the effects follow', () => {
      const frames = () => [1];
      previewService.audioFrames = frames;
      expect(previewService.getEngineAudioFrames()).toBe(frames);

      previewService.audioFrames = undefined;
      expect(previewService.getEngineAudioFrames()).toBeDefined();

      const composition = () => [2];
      spyOn(timelineService, 'audioFramesFor').and.returnValue(composition);
      timelineService.playState = 'playing';
      expect(previewService.getEngineAudioFrames()).toBe(composition);
    });

    it('sends the universes of the frame of the engine on the DMX channels', () => {
      const dmxService = TestBed.inject(DmxService);
      const universe = new Array(512).fill(0);
      universe[2] = 77;
      fake.universes = [universe, new Array(512).fill(0)];

      const values = previewService.getChannelValues(100, previewService.getPresets(100));

      expect(dmxService.getUniverseValues('u', values)[2]).toBe(77);
      // a universe the show hasn't: the faders on it, worked out by the designer
      expect(dmxService.getUniverseValues('w', values)[2]).toBe(0);
      // values of no frame of the engine: the faders only
      expect(dmxService.getUniverseValues('u', new Map())[2]).toBe(0);
      dmxService.setOverride('w', 2, 40);
      expect(dmxService.getUniverseValues('w', values)[2]).toBe(40);
      expect(dmxService.getUniverseValues('w', new Map())[2]).toBe(40);
    });
  });
});

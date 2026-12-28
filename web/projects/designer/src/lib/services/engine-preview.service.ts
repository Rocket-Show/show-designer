import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { CachedFixture } from '../models/cached-fixture';
import { FixtureChannelValue } from '../models/fixture-channel-value';
import { AudioFrames } from '../models/pixel-audio';
import { Preset } from '../models/preset';
import { Project } from '../models/project';
import { Scene } from '../models/scene';
import { CompileCode, EngineShow, LightingEngine, loadLightingEngine } from '../engine/lighting-engine';
import { ConfigService } from './config.service';
import { FixtureService } from './fixture.service';
import { PresetService } from './preset.service';
import { ProjectService } from './project.service';
import { ScenesPlayed, SceneService } from './scene.service';
import { TimelineService } from './timeline.service';

// How the engine stands: not loaded yet, being loaded, ready, not to be had (engine.wasm is not there, or the browser
// can't run it), or failed (it threw while it played, see giveUp). Only a ready engine plays the preview: the designer
// has no other engine.
export type EngineState = 'off' | 'loading' | 'ready' | 'missing' | 'failed';

// the parts of a project which say what the designer previews rather than what the show is: the engine is told them
// with each frame, so a change of them doesn't compile the project again. The master dimmer is the engine's master
// dimmer of the host (the compiled show keeps it at full).

const previewKeys = [
  'id',
  'shareToken',
  'selectedPresetUuid',
  'selectedSceneUuids',
  'selectedStepUuid',
  'previewPreset',
  'stepPreviewRunning',
  'stepPreviewStartMillis',
  'identifyFixtureUuids',
  'resetFixtureUuids',
  'lampOnFixtureUuids',
  'dmxOverrides',
  'previewHolds',
  'previewHolding',
  'masterDimmerValue',
];

// how many frames of audio the engine is handed back from the moment of a frame (6 s, what it keeps)
const audioHistoryFrames = 300;
const audioFrameMillis = 20;

// The preview and the DMX output, played by the shared lighting engine (engine.wasm, see docs/lighting-engine.md), the
// only engine of the designer. The project is compiled again whenever it changes, on the frame after the change; each
// frame tells the engine what the designer previews (the timeline playing, the preset being edited, the selected scenes,
// a scene of the AI looks, the identified fixtures, the faders) and reads the values of every channel of every part, for
// the 3D preview, and the universes, for the DMX channels.
@Injectable({
  providedIn: 'root',
})
export class EnginePreviewService implements OnDestroy {
  // How often the project is looked at again (serialized and compared with the one compiled) while nothing announced a
  // change: an edit which doesn't come from the user's hand (an answer of the server, the tempo of an audio file) reaches
  // the preview within this. An edit of the user's is looked at on the next frame (see changed).
  static readonly lookAgainMillis = 500;

  // the events of the user which may change the project
  static readonly editEvents = ['pointerdown', 'pointerup', 'pointermove', 'keydown', 'keyup', 'input', 'change', 'wheel', 'drop', 'click'];

  // engine.wasm which could not be loaded (e.g. the network was down) is asked for again after 5 s, then less often, at
  // least once a minute
  static readonly firstRetryMillis = 5000;
  static readonly lastRetryMillis = 60000;

  state: EngineState = 'off';

  // why the project can't be played by the engine (it can't be compiled), if it can't
  unplayable: string;

  // how long the last compile took (in ms), with the JSON of the project
  compileMillis: number;

  private engine: LightingEngine;
  private loading: Promise<LightingEngine>;
  private show: EngineShow;

  // the project the show was compiled from: the project itself, its JSON without the parts of the preview and the
  // profiles it was compiled with
  private compiledProject: Project;
  private compiledSignature: string;
  private compiledProfiles: any[];
  private compiledProfileCount: number;

  // which part of the show each part of the designer is (by the parts of the fixture service they were found for)
  private partsOf: CachedFixture[];
  private parts = new Map<CachedFixture, number>();

  // what the show plays: the composition of the timeline playing (-1: the preview)
  private playingComposition: number;

  // the audio handed to the engine: whose frames, and up to which
  private audioSource: AudioFrames;
  private audioNewest: number;

  // the values the last frame came to, see playsFrame
  private lastValues: Map<CachedFixture, FixtureChannelValue[]>;

  // Whether the project may have changed since it was looked at last (the user did something), and when it was looked
  // at last. The project is changed in place by the editors, which announce few of their changes: rather than serialize
  // it in every frame, it is looked at after the user did something, and every lookAgainMillis.
  private changed = true;
  private lookedAtMillis = -Infinity;
  private editListener = (event: Event) => {
    // a pointer moving without a button pressed changes nothing
    if (event.type !== 'pointermove' || (event as PointerEvent).buttons) {
      this.changed = true;
    }
  };

  // the scene of the AI looks the stage plays, with its presets: not in the project, it is compiled into the show
  // the preview plays while it is there (see previewAiScene)
  private aiScene: { scene: Scene; presets: Preset[]; startMillis: number };

  // the scenes the preview fades to with its next frame, one after the other, and when they were selected
  private fades: { played: ScenesPlayed; atMillis: number }[] = [];

  // the scenes were selected at once: whatever still fades is over with the next frame
  private endFades = false;

  // engine.wasm not there: when it is asked for again, and how long the next wait is
  private retryAtMillis = 0;
  private retryDelayMillis = EnginePreviewService.firstRetryMillis;

  // how often the engine trapped: once, a new one is loaded; twice, it is given up (see giveUp)
  private traps = 0;

  constructor(
    private configService: ConfigService,
    private projectService: ProjectService,
    private fixtureService: FixtureService,
    private presetService: PresetService,
    private sceneService: SceneService,
    private timelineService: TimelineService,
    private ngZone: NgZone
  ) {
    if (typeof document !== 'undefined') {
      // (outside of Angular: an event alone doesn't need a round of change detection)
      this.ngZone.runOutsideAngular(() => {
        for (const type of EnginePreviewService.editEvents) {
          document.addEventListener(type, this.editListener, { capture: true, passive: true });
        }
      });
    }

    this.projectService.projectChanged.subscribe(() => (this.changed = true));

    this.sceneService.scenesPlayed.subscribe((played) => {
      if (played.fading) {
        this.fades.push({ played, atMillis: performance.now() });
      } else {
        this.stopFades();
      }
    });
  }

  private get project(): Project {
    return this.projectService.project;
  }

  // engine.wasm, loaded once (again after it could not be)
  load(): Promise<LightingEngine> {
    if (!this.loading) {
      this.state = 'loading';
      this.loading = loadLightingEngine(this.configService.engineUrl).then(
        (engine) => {
          this.engine = engine;
          this.state = 'ready';
          this.retryDelayMillis = EnginePreviewService.firstRetryMillis;
          return engine;
        },
        (error) => {
          this.loading = undefined;
          this.state = 'missing';
          this.retryAtMillis = performance.now() + this.retryDelayMillis;
          this.retryDelayMillis = Math.min(this.retryDelayMillis * 3, EnginePreviewService.lastRetryMillis);
          console.error('The lighting engine could not be loaded: the preview stays dark until it is', error);
          return undefined;
        }
      );
    }

    return this.loading;
  }

  // use an engine already loaded (e.g. by a test)
  useEngine(engine: LightingEngine) {
    this.forgetShow();
    this.engine = engine;
    this.loading = Promise.resolve(engine);
    this.state = 'ready';
  }

  // does the engine play the preview (engine.wasm loaded, and nothing failed)?
  get playing(): boolean {
    return this.state === 'ready';
  }

  // Plays the passed scene of the AI looks with its presets on the stage, outside of the timeline, until endAiScene: its
  // steps run from the passed moment on (a sequence of colors chases)
  previewAiScene(scene: Scene, presets: Preset[], startMillis = 0) {
    this.aiScene = { scene, presets, startMillis };
    this.changed = true;
    this.stopFades();
  }

  endAiScene() {
    if (this.aiScene) {
      this.aiScene = undefined;
      this.changed = true;
    }
  }

  private stopFades() {
    this.fades = [];
    this.endFades = true;
  }

  // Hand the engine the fades between the scenes since the last frame. The clock of the preview is the one of the browser:
  // a fade started while the preview was hidden is over once it is shown again.
  private setFades(show: EngineShow, timeMillis: number) {
    const numbers = (scenes: Scene[]) => scenes.map((scene) => show.index.scenes.indexOf(scene.uuid)).filter((number) => number >= 0);

    if (this.endFades) {
      show.endFades();
      this.endFades = false;
    }

    for (const { played, atMillis } of this.fades) {
      show.fadeScenes(Math.min(atMillis, timeMillis), numbers(played.from), numbers(played.to));
    }

    this.fades = [];
  }

  // Compile the project again on the next frame, whatever changed (a change the project's JSON doesn't show)
  invalidate() {
    this.compiledSignature = undefined;
    this.changed = true;
  }

  // the JSON the project is compiled from: without the parts of the preview
  private projectJson(project: Project, withProfiles: boolean): string {
    const copy = { ...project };

    for (const key of previewKeys) {
      delete copy[key];
    }

    if (!withProfiles) {
      delete copy.fixtureProfiles;
    }

    // the scene of the AI looks the stage plays, with its presets, as if they were the project's
    if (this.aiScene) {
      copy.presets = [...(project.presets || []), ...this.aiScene.presets];
      copy.scenes = [...(project.scenes || []), this.aiScene.scene];
    }

    // the tempo of the project (Project.beatsPerMinute) goes with it: the engine plays it where no composition selected
    // sets one
    return JSON.stringify(copy);
  }

  // The show of the project as it is now: compiled again if anything of it changed since. Undefined if it can't be
  // played by the engine.
  private currentShow(): EngineShow {
    const project = this.project;

    if (!project || !this.engine) {
      return undefined;
    }

    // (the profiles weigh the most and change the least: they are looked at by their list, in every frame)
    const profiles = project.fixtureProfiles || [];
    const now = performance.now();

    if (
      project !== this.compiledProject ||
      profiles !== this.compiledProfiles ||
      profiles.length !== this.compiledProfileCount ||
      this.changed ||
      now - this.lookedAtMillis >= EnginePreviewService.lookAgainMillis
    ) {
      this.changed = false;
      this.lookedAtMillis = now;
      const signature = this.projectJson(project, false);

      if (
        project !== this.compiledProject ||
        signature !== this.compiledSignature ||
        profiles !== this.compiledProfiles ||
        profiles.length !== this.compiledProfileCount
      ) {
        this.compile(project, signature, profiles);
      }
    }

    if (this.show && this.partsOf !== this.fixtureService.cachedFixtures) {
      this.findParts();
    }

    return this.show;
  }

  private compile(project: Project, signature: string, profiles: any[]) {
    this.forgetShow();
    this.compiledProject = project;
    this.compiledSignature = signature;
    this.compiledProfiles = profiles;
    this.compiledProfileCount = profiles.length;

    const started = performance.now();
    const compiled = this.engine.compile(this.projectJson(project, true));

    if (compiled.code !== CompileCode.show) {
      this.compileMillis = performance.now() - started;

      if (this.unplayable !== compiled.message) {
        console.warn('The lighting engine can not play the project, the stage stays dark:', compiled.message);
      }

      this.unplayable = compiled.message || 'code ' + compiled.code;
      return;
    }

    this.unplayable = undefined;
    this.show = this.engine.play(compiled.show, compiled.index, 0);
    this.compileMillis = performance.now() - started;

    if (!this.show) {
      this.unplayable = 'the engine took no show of the project';
      console.warn('The lighting engine can not play the project:', this.unplayable);
    }
  }

  private forgetShow() {
    if (this.show) {
      this.show.free();
    }

    this.show = undefined;
    this.compiledProject = undefined;
    this.compiledSignature = undefined;
    this.partsOf = undefined;
    this.playingComposition = undefined;
    this.audioSource = undefined;
    this.lastValues = undefined;
  }

  // which part of the show each part of the designer is: a fixture by its uuid, a pixel by it and its key
  private findParts() {
    const index = this.show.index;
    const byKey = new Map<string, number>();

    index.parts.forEach((part, number) => {
      const key = index.fixtures[part.fixture] + (part.pixelKey === null || part.pixelKey === undefined ? '' : '/' + part.pixelKey);

      // (the first part of a key is the one found by it)
      if (!byKey.has(key)) {
        byKey.set(key, number);
      }
    });

    this.parts.clear();

    for (const cachedFixture of this.fixtureService.cachedFixtures) {
      const part = byKey.get(cachedFixture.fixture.uuid + (cachedFixture.pixel ? '/' + cachedFixture.pixel.key : ''));

      if (part !== undefined) {
        this.parts.set(cachedFixture, part);
      }
    }

    this.partsOf = this.fixtureService.cachedFixtures;
  }

  // Tell the engine what the designer previews now. False if it can't play it (a composition it doesn't know).
  private setInputs(show: EngineShow, timeMillis: number, audio: AudioFrames): boolean {
    const project = this.project;
    const index = show.index;

    if (this.aiScene && this.timelineService.playState !== 'playing') {
      // the scene of the AI looks, alone on the stage
      this.playingComposition = -1;
      show.playPreview(false);
      show.selectPreset(-1, -1, this.aiScene.startMillis);
      const scene = index.scenes.indexOf(this.aiScene.scene.uuid);
      show.selectScenes(scene >= 0 ? [scene] : []);
      show.setHolds([]);
    } else if (this.timelineService.playState === 'playing') {
      const composition = this.timelineService.selectedComposition;
      const number = composition ? index.compositions.findIndex((candidate) => candidate.uuid === composition.uuid) : -1;

      if (number < 0) {
        return false;
      }

      // (playing it again starts what follows the beat over)
      if (this.playingComposition !== number) {
        show.playTimeline(number);
        this.playingComposition = number;
      }

      show.setHolds(this.timelineService.holds || []);
    } else {
      this.playingComposition = -1;
      show.playPreview(project.previewPreset);

      const selectedPreset = this.presetService.selectedPreset;
      const preset = selectedPreset ? index.presets.indexOf(selectedPreset.uuid) : -1;
      const selectedStep = this.presetService.selectedStep;
      const step = preset >= 0 && selectedStep ? (index.steps[preset] || []).indexOf(selectedStep.uuid) : -1;
      show.selectPreset(preset, step, project.stepPreviewRunning ? project.stepPreviewStartMillis || 0 : undefined);

      this.setFades(show, timeMillis);

      const scenes: number[] = [];

      for (const scene of this.sceneService.selectedScenes || []) {
        const number = index.scenes.indexOf(scene.uuid);

        if (number >= 0) {
          scenes.push(number);
        }
      }

      show.selectScenes(scenes);
      show.setHolds([]);
    }

    const identify = project.identifyFixtureUuids || [];
    const reset = project.resetFixtureUuids || [];
    const lampOn = project.lampOnFixtureUuids || [];

    index.fixtures.forEach((uuid, fixture) =>
      show.markFixture(fixture, identify.indexOf(uuid) >= 0, reset.indexOf(uuid) >= 0, lampOn.indexOf(uuid) >= 0)
    );

    const overrides: { universe: number; dmxChannel: number; value: number }[] = [];

    for (const dmxOverride of project.dmxOverrides || []) {
      const universe = index.universes.indexOf(dmxOverride.universeUuid);

      if (universe >= 0) {
        overrides.push({ universe, dmxChannel: dmxOverride.dmxChannel, value: dmxOverride.value });
      }
    }

    show.setOverrides(overrides);
    show.setMasterDimmer(project.masterDimmerValue === undefined || project.masterDimmerValue === null ? 1 : project.masterDimmerValue);
    this.feedAudio(show, timeMillis, audio);
    return true;
  }

  // Hand the engine the frames of the audio up to the moment of a frame: the ones it doesn't have yet, all of the
  // last 6 s after a jump or for other audio
  private feedAudio(show: EngineShow, timeMillis: number, audio: AudioFrames) {
    const current = Math.floor(Math.max(timeMillis, 0) / audioFrameMillis);

    if (!audio) {
      if (this.audioSource) {
        show.clearAudio();
        this.audioSource = undefined;
      }

      return;
    }

    let first = Math.max(current - audioHistoryFrames, 0);

    if (audio === this.audioSource && this.audioNewest <= current && this.audioNewest >= first) {
      first = this.audioNewest + 1;
    } else {
      show.clearAudio();
    }

    for (let frame = first; frame <= current; frame++) {
      const values = audio(frame);

      if (values) {
        show.audioFrame(frame, values);
      }
    }

    this.audioSource = audio;
    this.audioNewest = current;
  }

  // The values of every channel of every part of the designer at a moment (like PreviewService.getChannelValues),
  // worked out by the engine: undefined if it doesn't play the preview, or can't play what is previewed
  getChannelValues(timeMillis: number, audio?: AudioFrames): Map<CachedFixture, FixtureChannelValue[]> {
    if (this.state === 'missing' && performance.now() >= this.retryAtMillis) {
      this.load();
    }

    if (!this.playing) {
      return undefined;
    }

    try {
      return this.playFrame(timeMillis, audio);
    } catch (error) {
      this.giveUp(error);
      return undefined;
    }
  }

  // An error of the engine (a trap of engine.wasm, an export it lacks), in a frame of the preview, which calls it in
  // each frame and must go on drawing. The memory of an engine which trapped can't be trusted: the first time, a new one is
  // loaded and plays on; the second time, the stage stays dark and says so until the designer is opened again.
  private giveUp(error: any) {
    this.traps++;

    try {
      this.forgetShow();
    } catch {
      // (the show of a broken engine is left to the garbage)
      this.show = undefined;
    }

    this.engine = undefined;
    this.loading = undefined;

    if (this.traps === 1) {
      console.error('The lighting engine failed: it is loaded anew', error);
      this.state = 'off';
      this.load();
    } else {
      console.error('The lighting engine failed again: the preview stays dark until the designer is opened again', error);
      this.state = 'failed';
    }
  }

  private playFrame(timeMillis: number, audio?: AudioFrames): Map<CachedFixture, FixtureChannelValue[]> {
    const show = this.currentShow();

    if (!show || !this.setInputs(show, timeMillis, audio)) {
      return undefined;
    }

    show.render(timeMillis);

    const { values, flags } = show.values();
    const result = new Map<CachedFixture, FixtureChannelValue[]>();

    for (const cachedFixture of this.fixtureService.cachedFixtures) {
      const fixtureValues: FixtureChannelValue[] = [];
      const part = this.parts.get(cachedFixture);

      if (part !== undefined) {
        const channels = show.index.parts[part].channels;
        const base = show.valueBases[part];
        const seen = new Set<string>();

        for (let channel = 0; channel < channels.length; channel++) {
          // (the first channel of a name is the one found by the name)
          if (flags[base + channel] & 1 && !seen.has(channels[channel])) {
            seen.add(channels[channel]);
            const value = new FixtureChannelValue();
            value.channelName = channels[channel];
            value.profileUuid = cachedFixture.profile.uuid;
            value.value = values[base + channel];
            fixtureValues.push(value);
          }
        }
      }

      result.set(cachedFixture, fixtureValues);
    }

    this.lastValues = result;
    return result;
  }

  // were these the values of the last frame of the engine (the universes of the same frame are there)?
  playedFrame(values: Map<CachedFixture, FixtureChannelValue[]>): boolean {
    return !!values && values === this.lastValues && !!this.show && !this.show.freed;
  }

  // The 512 values sent on a universe in the last frame of the engine, undefined for a universe of no fixture of the
  // show (nothing is sent there but the faders)
  getUniverse(universeUuid: string): number[] {
    if (!this.show || this.show.freed) {
      return undefined;
    }

    try {
      const universe = this.show.universe(this.show.index.universes.indexOf(universeUuid === undefined ? '' : universeUuid));
      return universe ? Array.prototype.slice.call(universe) : undefined;
    } catch (error) {
      this.giveUp(error);
      return undefined;
    }
  }

  ngOnDestroy() {
    this.forgetShow();

    if (typeof document !== 'undefined') {
      for (const type of EnginePreviewService.editEvents) {
        document.removeEventListener(type, this.editListener, { capture: true });
      }
    }
  }
}

import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Observable, Subject } from 'rxjs';
import { finalize, tap } from 'rxjs/operators';
import { AiLooks, AiLooksAnswer, AiLooksRequest, AiLooksResponse, AiLooksStatus, AiRig, AiSettings } from '../models/ai-looks';
import { AiCompiled, aiRotationPercentage, compileAiLooks, genericStrobePercentage } from '../models/ai-looks-compiler';
import { AiWheelGobo, buildAiRig, getWheelGobos } from '../models/ai-rig';
import { CachedFixtureChannel } from '../models/cached-fixture-channel';
import { getPositionedCapability, getPropertyRank } from '../models/capability-position';
import { EffectCurve } from '../models/effect-curve';
import { FixtureCapabilityType } from '../models/fixture-capability';
import { FixtureCapabilityValue } from '../models/fixture-capability-value';
import { Preset } from '../models/preset';
import { Scene } from '../models/scene';
import { ColorService } from './color.service';
import { FixtureService } from './fixture.service';
import { FolderService } from './folder.service';
import { PresetService } from './preset.service';
import { ProjectService } from './project.service';
import { SceneService } from './scene.service';
import { TimelineService } from './timeline.service';
import { UndoService } from './undo.service';
import { UserEnsureLoginService } from './user-ensure-login.service';
import { UserService } from './user.service';
import { UuidService } from './uuid.service';

// A request for looks on its way, kept in the browser: a designer closed or reloaded before the answer arrived asks the
// API for it again the next time it opens the project (see AiLooksService.recover). The rig tells the project apart.
interface AiLooksPending {
  id: string;
  started: number;
  rig: string;
  settings: AiSettings;
  prompt: string;
}

// The AI looks (see ai-looks): asks the API of the online designer for them, for a logged in user, and adds what it
// answers to the project as presets and scenes.
@Injectable({
  providedIn: 'root',
})
export class AiLooksService {
  // where the request on its way is kept in the browser
  static readonly pendingKey = 'aiLooksPending';
  // how long the API keeps an answer (a day), a little less, and how long the AI may take, a little more
  static readonly pendingHours = 23;
  static readonly workingMinutes = 15;
  // how often the designer asks whether the AI is done
  static readonly askAgainSeconds = 5;

  // the requests this designer still waits for itself, and whether it asks for an earlier one's answer
  private waiting = new Set<string>();
  private recovering = false;

  // what the user picked and got the last time the panel was open, to start from the next time
  last: { settings: AiSettings; prompt: string; looks: AiLooks };

  // whether the panel of the AI looks is open beside the designer (see AiLooksComponent), and when it opens or closes
  panelOpen = false;
  panelToggled = new Subject<boolean>();

  constructor(
    private http: HttpClient,
    private userService: UserService,
    private projectService: ProjectService,
    private fixtureService: FixtureService,
    private presetService: PresetService,
    private sceneService: SceneService,
    private folderService: FolderService,
    private colorService: ColorService,
    private timelineService: TimelineService,
    private undoService: UndoService,
    private uuidService: UuidService,
    private userEnsureLoginService: UserEnsureLoginService,
    private translateService: TranslateService,
    private toastrService: ToastrService
  ) {
    // a project opened: the answer of a request the designer was closed or reloaded during may be there for it
    this.projectService.projectChanged.subscribe(() => this.recover());
  }

  // Opens the panel, for a logged in user: like saving a project, the AI looks need one. A user who isn't is asked to
  // log in (or to register) first.
  start() {
    this.userEnsureLoginService.login().subscribe(() => this.openPanel());
  }

  // can the AI looks be used, and how many requests the user has left
  getStatus(): Observable<AiLooksStatus> {
    return this.http.get<AiLooksStatus>('ai-looks', { headers: this.userService.getHeaders() });
  }

  // The looks of the AI. The request gets an id, under which the API keeps the answer for a day: if the designer is closed
  // or reloaded before it arrives, it asks for the answer again the next time (see recover).
  design(request: AiLooksRequest): Observable<AiLooksResponse> {
    const id = this.uuidService.getUuid();
    this.waiting.add(id);
    this.setPending({ id, started: Date.now(), rig: this.rigKey(request.rig.groups), settings: request.settings, prompt: request.prompt });

    return this.http
      .post<AiLooksResponse>('ai-looks', JSON.stringify(request), {
        headers: (this.userService.getHeaders() || new HttpHeaders()).set('Content-Type', 'application/json'),
        params: { request: id },
      })
      .pipe(
        tap({
          next: () => this.forgetPending(id),
          error: (error) => {
            this.waiting.delete(id);
            // the connection broke (status 0) while the API may still be at work: its answer is asked for again
            if (error?.status === 0) {
              setTimeout(() => this.recover(), AiLooksService.askAgainSeconds * 1000);
            } else {
              this.forgetPending(id);
            }
          },
        }),
        finalize(() => this.waiting.delete(id))
      );
  }

  // The answer of a request the designer stopped waiting for (closed, reloaded, the connection broken), once the
  // project it was for is open again: asked for until the AI is done, then shown in the panel of the AI looks.
  recover() {
    const pending = this.getPending();
    if (!pending || this.recovering || this.waiting.has(pending.id)) {
      return;
    }
    if (Date.now() - pending.started > AiLooksService.pendingHours * 3600 * 1000) {
      this.forgetPending(pending.id);
      return;
    }
    // the answer is the user's (asked for after a login, the next time a project opens), and fits the rig it was for
    if (
      !this.userService.isLoggedIn() ||
      !this.projectService.project ||
      this.rigKey(this.getRig().groups.map((group) => group.group)) !== pending.rig
    ) {
      return;
    }

    this.recovering = true;
    this.askAgain(pending);
  }

  private askAgain(pending: AiLooksPending) {
    this.http.get<AiLooksAnswer>('ai-looks', { headers: this.userService.getHeaders(), params: { request: pending.id } }).subscribe({
      next: (answer) => {
        // a newer request took its place meanwhile
        if (this.getPending()?.id !== pending.id) {
          this.recovering = false;
          return;
        }
        if (answer.state === 'pending' && Date.now() - pending.started < AiLooksService.workingMinutes * 60 * 1000) {
          setTimeout(() => this.askAgain(pending), AiLooksService.askAgainSeconds * 1000);
          return;
        }

        this.recovering = false;
        this.forgetPending(pending.id);
        if (answer.state === 'answered' && answer.looks) {
          this.showRecovered(pending, answer.looks);
        }
      },
      error: (error) => {
        this.recovering = false;
        // refused (the session ran out, another user): not to be had; else asked for the next time a project opens
        if (error?.status >= 400 && error?.status < 500) {
          this.forgetPending(pending.id);
        }
      },
    });
  }

  // the looks in the panel, as if the AI had just answered them: opened anew where it is open
  private showRecovered(pending: AiLooksPending, looks: AiLooks) {
    this.last = { settings: pending.settings, prompt: pending.prompt, looks };

    if (this.panelOpen) {
      this.closePanel();
      setTimeout(() => this.openPanel());
    } else {
      this.openPanel();
    }

    this.translateService.get('designer.ai.recovered').subscribe((message) => this.toastrService.info(message));
  }

  private getPending(): AiLooksPending {
    try {
      const pending = JSON.parse(localStorage.getItem(AiLooksService.pendingKey));
      return pending && typeof pending.id === 'string' ? pending : undefined;
    } catch {
      return undefined;
    }
  }

  private setPending(pending: AiLooksPending) {
    try {
      localStorage.setItem(AiLooksService.pendingKey, JSON.stringify(pending));
    } catch {
      // without a storage, an answer which arrives too late is lost
    }
  }

  // forgets the request, unless a newer one took its place
  private forgetPending(id: string) {
    try {
      if (this.getPending()?.id === id) {
        localStorage.removeItem(AiLooksService.pendingKey);
      }
    } catch {
      // nothing kept
    }
  }

  // the groups of a rig, as a short text which tells rigs apart
  private rigKey(groups: any[]): string {
    const text = JSON.stringify(groups);
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
      hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
    }
    return text.length + '-' + hash.toString(16);
  }

  // whether the user has seen the tip about the AI looks, shown once (see DesignerComponent)
  get tipSeen(): boolean {
    try {
      return localStorage.getItem('aiTipSeen') === 'true';
    } catch {
      return true;
    }
  }

  dismissTip() {
    try {
      localStorage.setItem('aiTipSeen', 'true');
    } catch {
      // without a storage, the tip isn't shown anyway
    }
  }

  openPanel() {
    if (!this.panelOpen) {
      this.panelOpen = true;
      this.panelToggled.next(true);
    }
  }

  closePanel() {
    if (this.panelOpen) {
      this.panelOpen = false;
      this.panelToggled.next(false);
    }
  }

  // the fixtures of the project in groups (see ai-rig)
  getRig(): AiRig {
    const project = this.projectService.project;

    return buildAiRig({
      fixtures: project.fixtures,
      presetFixtures: project.presetFixtures,
      fixtureFolders: project.fixtureFolders,
      cachedFixtures: this.fixtureService.cachedFixtures,
      goboPatterns: project.goboPatterns,
      stageHeightCm: project.stageHeightCm,
      stageFloorHeightCm: project.stageFloorHeightCm,
    });
  }

  // the tempo the looks follow at first: the one playing (of the composition open, else of the project)
  getTempo(): number {
    const beatsPerMinute = this.timelineService.beatsPerMinute;

    return beatsPerMinute > 0 ? Math.round(beatsPerMinute) : EffectCurve.defaultBeatsPerMinute;
  }

  // The request of looks, or of a change of the current looks: all of them, one scene (its index) or one more scene,
  // which needs no instruction
  getRequest(
    rig: AiRig,
    settings: AiSettings,
    prompt: string,
    current?: AiLooks,
    instruction?: string,
    change?: { scene?: number; add?: boolean }
  ): AiLooksRequest {
    const request: AiLooksRequest = { rig: { groups: rig.groups.map((group) => group.group) }, settings, prompt: prompt || '' };
    const add = !!change && change.add === true;

    if (current && (instruction || add)) {
      request.current = current;

      if (instruction) {
        request.instruction = instruction;
      }

      if (add) {
        request.add = true;
      } else if (change && change.scene !== undefined) {
        request.scene = change.scene;
      }
    }

    return request;
  }

  // The presets and scenes of the looks for the fixtures of the project, made to play and to add, but not added yet
  compile(looks: AiLooks, rig: AiRig, bpm: number): AiCompiled {
    const project = this.projectService.project;

    return compileAiLooks(looks, {
      stageWidthCm: project.stageWidthCm,
      stageDepthCm: project.stageDepthCm,
      stageFloorHeightCm: project.stageFloorHeightCm,
      presetFixtures: project.presetFixtures,
      rig,
      bpm,
      newUuid: () => this.uuidService.getUuid(),
      strobeValues: (fixtureUuids, effect, flashesPerSecond) => this.getStrobeValues(fixtureUuids, effect, flashesPerSecond),
      goboValues: (fixtureUuids, pattern, rotation) => this.getGoboValues(fixtureUuids, pattern, rotation),
    });
  }

  // the presets of a compiled scene, the topmost one first
  getScenePresets(compiled: AiCompiled, scene: Scene): Preset[] {
    return scene.presetUuids.map((uuid) => compiled.presets.find((preset) => preset.uuid === uuid)).filter((preset) => !!preset);
  }

  // The presets and scenes of the looks, added to the project in a folder of the presets and one of the scenes named
  // after them, as one step to undo. The first scene is selected, which previews it, and its topmost preset is edited.
  addToProject(looks: AiLooks, rig: AiRig, bpm: number): AiCompiled {
    return this.addCompiled(this.compile(looks, rig, bpm), looks.name);
  }

  // The passed scenes of compiled looks (all of them, if none are passed) with the presets they play, added to the
  // project in folders named after the looks, as one step to undo. The passed scene to play (else the first one added)
  // is selected, which previews it, and its topmost preset is edited. What was added.
  addCompiled(compiled: AiCompiled, name: string, scenes?: Scene[], play?: Scene): AiCompiled {
    const project = this.projectService.project;
    const added: AiCompiled = {
      presets: [],
      scenes: scenes ? compiled.scenes.filter((scene) => scenes.indexOf(scene) >= 0) : compiled.scenes,
    };
    added.presets = compiled.presets.filter((preset) => added.scenes.some((scene) => scene.presetUuids.indexOf(preset.uuid) >= 0));

    if (!scenes) {
      // all of the looks: the presets no scene plays as well
      added.presets = compiled.presets;
    }

    if (added.presets.length === 0 && added.scenes.length === 0) {
      return added;
    }

    const presetFolder = this.folderService.createFolder(project.presetFolders, project.presets, name || 'AI looks');
    const sceneFolder = this.folderService.createFolder(project.sceneFolders, project.scenes, name || 'AI looks');

    added.presets.forEach((preset, index) => {
      preset.folderUuid = presetFolder.uuid;
      preset.sortIndex = index;
      project.presets.push(preset);
    });

    added.scenes.forEach((scene: Scene, index) => {
      scene.folderUuid = sceneFolder.uuid;
      scene.sortIndex = index;
      scene.color = this.colorService.getNewSceneColor(project.scenes.length);
      project.scenes.push(scene);
    });

    this.folderService.sortItems(project.presetFolders, project.presets);
    this.folderService.sortItems(project.sceneFolders, project.scenes);

    this.presetService.presetsChanged.next();
    this.sceneService.scenesChanged.next();

    // the scene to play, its topmost preset is the one the editor shows
    const first = added.scenes.indexOf(play) >= 0 ? play : added.scenes[0];

    if (first) {
      const preset = added.presets.find((candidate) => candidate.uuid === first.presetUuids[0]) || added.presets[0];
      this.sceneService.selectScenes([first], preset);
    }

    this.undoService.captureChanges();

    return added;
  }

  // The strobe of the fixtures of a preset flashing in an effect, as fast as asked on every model: each model takes its
  // own place in the range of its strobe (and of a channel of its own for the speed), as fast as its profile says it
  // flashes there. A model which doesn't say how fast flashes like one going from 1 to 20 times a second.
  getStrobeValues(fixtureUuids: string[], effect: string, flashesPerSecond: number): FixtureCapabilityValue[] {
    const channelsOfProfiles = new Map<string, CachedFixtureChannel[]>();

    for (const cachedFixture of this.fixtureService.cachedFixtures) {
      if (fixtureUuids.indexOf(cachedFixture.fixture.uuid) < 0) {
        continue;
      }

      const profileUuid = cachedFixture.profile.uuid;

      if (!channelsOfProfiles.has(profileUuid)) {
        channelsOfProfiles.set(profileUuid, []);
      }
      channelsOfProfiles.get(profileUuid).push(...cachedFixture.channels);
    }

    const values: FixtureCapabilityValue[] = [];
    const generic = genericStrobePercentage(flashesPerSecond);

    channelsOfProfiles.forEach((channels, profileUuid) => {
      const strobe = this.getStrobePercentage(channels, FixtureCapabilityType.ShutterStrobe, effect, flashesPerSecond);
      const speed = this.getStrobePercentage(channels, FixtureCapabilityType.StrobeSpeed, effect, flashesPerSecond);
      const strobeValue = new FixtureCapabilityValue({
        type: FixtureCapabilityType.ShutterStrobe,
        profileUuid,
        valuePercentage: strobe ?? speed ?? generic,
      });

      if (effect && effect !== 'Strobe') {
        strobeValue.shutterEffect = effect;
      }

      values.push(
        strobeValue,
        new FixtureCapabilityValue({ type: FixtureCapabilityType.StrobeSpeed, profileUuid, valuePercentage: speed ?? strobe ?? generic })
      );
    });

    return values;
  }

  // A gobo of a kind in the beams of the fixtures of a preset, without knowing what the gobos of their wheels look like:
  // each model puts the first of its gobo wheels having a gobo of that kind on it, as the preview draws its gobos (the
  // pattern the user matched to a gobo, or else the one its name brings), like the gobo picker of the designer does.
  // A model without one (or asked for any gobo) puts its first gobo wheel on its first gobo, so it shows a gobo all the
  // same, the same one every time. The gobo turns on its wheel at the speed asked, where the wheel can turn it.
  getGoboValues(fixtureUuids: string[], pattern: string, rotation: number): FixtureCapabilityValue[] {
    const wheelsOfProfiles = new Map<string, AiWheelGobo[][]>();

    for (const cachedFixture of this.fixtureService.cachedFixtures) {
      const profileUuid = cachedFixture.profile.uuid;

      if (fixtureUuids.indexOf(cachedFixture.fixture.uuid) < 0 || wheelsOfProfiles.has(profileUuid)) {
        continue;
      }

      const wheels = cachedFixture.channels
        .map((channel) => getWheelGobos(profileUuid, channel, this.projectService.project.goboPatterns))
        .filter((gobos) => gobos.length > 0);

      wheelsOfProfiles.set(profileUuid, wheels);
    }

    const values: FixtureCapabilityValue[] = [];

    wheelsOfProfiles.forEach((wheels, profileUuid) => {
      if (wheels.length === 0) {
        return;
      }

      const matching = pattern === 'any' ? undefined : ([] as AiWheelGobo[]).concat(...wheels).find((gobo) => gobo.pattern === pattern);
      const gobo = matching || wheels[0][0];

      values.push(
        new FixtureCapabilityValue({ type: FixtureCapabilityType.WheelSlot, wheel: gobo.wheel, slotNumber: gobo.slotNumber, profileUuid })
      );

      if (rotation) {
        values.push(
          new FixtureCapabilityValue({
            type: FixtureCapabilityType.WheelSlotRotation,
            wheel: gobo.wheel,
            profileUuid,
            valuePercentage: aiRotationPercentage(rotation),
          })
        );
      }
    });

    return values;
  }

  // where in the range of the capability a channel strobes with (in the effect) it flashes as fast as asked, or
  // undefined if no channel says how fast it flashes
  private getStrobePercentage(
    channels: CachedFixtureChannel[],
    type: FixtureCapabilityType,
    effect: string,
    flashesPerSecond: number
  ): number {
    const words: { [word: string]: number } = { slow: 1, fast: 20 };
    const read = (text: string) => {
      const trimmed = text === undefined || text === null ? undefined : String(text).trim();

      return trimmed === undefined
        ? undefined
        : Object.prototype.hasOwnProperty.call(words, trimmed)
        ? words[trimmed]
        : getPropertyRank(trimmed);
    };

    for (const channel of channels) {
      const channelCapability = getPositionedCapability(
        channel,
        type,
        1,
        undefined,
        type === FixtureCapabilityType.ShutterStrobe ? effect : undefined
      );

      if (!channelCapability || channelCapability.capability.type !== type) {
        continue;
      }

      const capability = channelCapability.capability;
      const start = read(capability.speedStart || capability.speed);
      const end = read(capability.speedEnd || capability.speed);

      if (typeof start === 'number' && typeof end === 'number' && start !== end) {
        const slow = Math.min(start, end);
        const fast = Math.max(start, end);
        const percentage = (flashesPerSecond - slow) / (fast - slow);

        // a strobe at 0 is no strobe at all
        return Math.round(Math.min(Math.max(percentage, 0.01), 1) * 1000) / 1000;
      }
    }

    return undefined;
  }
}

import { Injectable } from '@angular/core';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { BsModalService } from 'ngx-bootstrap/modal';
import { Observable } from 'rxjs';
import { finalize, map } from 'rxjs/operators';
import { Preset } from '../models/preset';
import { Project } from '../models/project';
import { WaitDialogComponent } from '../wait-dialog/wait-dialog.component';
import { FixtureService } from './fixture.service';
import { PresetService } from './preset.service';
import { PresetStepService } from './preset-step.service';
import { PreviewService } from './preview.service';
import { ProjectService } from './project.service';
import { SceneService } from './scene.service';
import { TimelineService } from './timeline.service';
import { UuidService } from './uuid.service';
import { PresetFixture } from '../models/preset-fixture';
import { WarningDialogService } from './warning-dialog.service';
import { LivePreviewService } from './live-preview.service';
import { ConfigService } from './config.service';
import { EffectService } from './effect.service';
import { Composition } from '../models/composition';
import { EffectCurve } from '../models/effect-curve';
import { EffectPanTilt } from '../models/effect-pan-tilt';
import { assignTracks } from '../models/timeline-track';
import { FixtureLibraryService } from './fixture-library.service';

@Injectable({
  providedIn: 'root',
})
export class ProjectLoadService {
  // the project a new one starts from, online and on a Rocket Show device
  static readonly templateProjectId = 1;

  constructor(
    private projectService: ProjectService,
    private previewService: PreviewService,
    private fixtureService: FixtureService,
    private presetService: PresetService,
    private presetStepService: PresetStepService,
    private sceneService: SceneService,
    private modalService: BsModalService,
    private uuidService: UuidService,
    private timelineService: TimelineService,
    private router: Router,
    private activatedRoute: ActivatedRoute,
    private warningDialogService: WarningDialogService,
    private livePreviewService: LivePreviewService,
    private configService: ConfigService,
    private effectService: EffectService,
    private fixtureLibraryService: FixtureLibraryService
  ) {}

  // the fixture itself (if it has a channel of its own) and its pixels, as a project of version 1
  // meant them. A fixture without its profile or mode is left out, like in Rocket Show.
  private getPresetFixturesOfVersion1(fixtureUuid: string): PresetFixture[] {
    const presetFixtures: PresetFixture[] = [];
    const fixture = this.fixtureService.getFixtureByUuid(fixtureUuid);
    const profile = fixture ? this.fixtureService.getProfileByUuid(fixture.profileUuid) : undefined;

    if (!profile || !this.fixtureService.getModeByFixture(profile, fixture)) {
      return presetFixtures;
    }

    if (this.fixtureService.fixtureHasGeneralChannel(fixture)) {
      const presetFixture = new PresetFixture();
      presetFixture.fixtureUuid = fixtureUuid;
      presetFixtures.push(presetFixture);
    }

    for (const pixel of this.fixtureService.fixtureGetUniquePixels(fixture)) {
      const presetFixture = new PresetFixture();
      presetFixture.fixtureUuid = fixtureUuid;
      presetFixture.pixelKey = pixel.key;
      presetFixtures.push(presetFixture);
    }

    return presetFixtures;
  }

  private migrateToVersion2() {
    for (const fixture of this.projectService.project.fixtures) {
      this.projectService.project.presetFixtures.push(...this.getPresetFixturesOfVersion1(fixture.uuid));
    }
    for (const preset of this.projectService.project.presets) {
      for (const fixtureUuid of preset.fixtureUuids || []) {
        preset.fixtures.push(...this.getPresetFixturesOfVersion1(fixtureUuid));
      }
      preset.fixtureUuids = undefined;
    }
    this.projectService.project.version = 2;
  }

  private migrateToVersion3() {
    // the presets of a scene and the fixtures of a preset are ordered per scene/preset
    // now. Until now, the global lists defined both orders -> sort them accordingly, so
    // the projects still look exactly the same.
    for (const scene of this.projectService.project.scenes) {
      scene.presetUuids = this.projectService.project.presets
        .filter((preset) => scene.presetUuids.indexOf(preset.uuid) >= 0)
        .map((preset) => preset.uuid);
    }

    for (const preset of this.projectService.project.presets) {
      preset.fixtures.sort((fixture1, fixture2) => this.globalFixtureIndex(fixture1) - this.globalFixtureIndex(fixture2));
      preset.useGlobalFixtureOrder = true;
    }

    this.projectService.project.version = 3;
  }

  private migrateToVersion4() {
    // previewPreset used to mean "a preset was clicked last", it is the solo switch of
    // the preset now -> don't open an old project soloed
    this.projectService.project.previewPreset = false;

    this.projectService.project.version = 4;
  }

  private migrateToVersion5() {
    // the presets can be grouped in folders now -> put them all at the top level, in
    // the order they had so far
    this.projectService.project.presets.forEach((preset, index) => {
      preset.folderUuid = undefined;
      preset.sortIndex = index;
    });

    this.projectService.project.version = 5;
  }

  private migrateToVersion6() {
    // the scenes and the fixtures can be grouped in folders now, like the presets ->
    // put them all at the top level, in the order they had so far
    this.projectService.project.scenes.forEach((scene, index) => {
      scene.folderUuid = undefined;
      scene.sortIndex = index;
    });

    this.projectService.project.presetFixtures.forEach((presetFixture, index) => {
      presetFixture.folderUuid = undefined;
      presetFixture.sortIndex = index;
    });

    this.projectService.project.version = 6;
  }

  private migrateToVersion7() {
    // a preset runs through steps now: the single look it had so far becomes its first
    // one, which is the whole preset for as long as no further step is added
    for (const preset of this.projectService.project.presets) {
      preset.steps = [];
      this.presetStepService.ensureStep(preset);
    }

    this.projectService.project.version = 7;
  }

  private migrateToVersion8() {
    // every curve swings over its whole amplitude now, like the square did already. the
    // others swung over half of it -> halve their amplitude, so the show looks the same.
    for (const preset of this.projectService.project.presets) {
      for (const effect of preset.effects) {
        // (a movement of the pan and the tilt runs on the timing of a curve, but swings over no amplitude)
        if (effect instanceof EffectCurve && !(effect instanceof EffectPanTilt) && effect.curveType !== 'square') {
          effect.amplitude /= 2;
        }
      }
    }

    this.projectService.project.version = 8;
  }

  private migrateToVersion9() {
    // the pixels of a matrix given by its pixel count are named like in the fixture library now
    // (e.g. "3" or "(2, 3)" instead of "Pixel 3-1-1") -> rename them in the presets and effects,
    // so they still light the same pixels
    const project = this.projectService.project;
    const pixelCountByProfile = new Map<string, number[]>();
    const pixelCountByFixture = new Map<string, number[]>();

    for (const profile of project.fixtureProfiles) {
      if (profile.matrix && !profile.matrix.pixelKeys && profile.matrix.pixelCount.length === 3) {
        pixelCountByProfile.set(profile.uuid, profile.matrix.pixelCount);
      }
    }

    for (const fixture of project.fixtures) {
      if (pixelCountByProfile.has(fixture.profileUuid)) {
        pixelCountByFixture.set(fixture.uuid, pixelCountByProfile.get(fixture.profileUuid));
      }
    }

    // the pixel keys in a pixel key or a channel name (e.g. "Red Pixel 3-1-1")
    const rename = (name: string, pixelCount: number[], pattern: RegExp) =>
      name.replace(pattern, (key: string, x: string, y: string, z: string) =>
        +x >= 1 && +x <= pixelCount[0] && +y >= 1 && +y <= pixelCount[1] && +z >= 1 && +z <= pixelCount[2]
          ? FixtureService.getDefaultPixelKey(pixelCount, +x, +y, +z)
          : key
      );
    const pixelKey = /^Pixel (\d+)-(\d+)-(\d+)$/;
    const channelName = /Pixel (\d+)-(\d+)-(\d+)/g;

    const renamePresetFixtures = (presetFixtures: PresetFixture[]) => {
      for (const presetFixture of presetFixtures) {
        if (presetFixture.pixelKey && pixelCountByFixture.has(presetFixture.fixtureUuid)) {
          presetFixture.pixelKey = rename(presetFixture.pixelKey, pixelCountByFixture.get(presetFixture.fixtureUuid), pixelKey);
        }
      }
    };

    renamePresetFixtures(project.presetFixtures);

    for (const preset of project.presets) {
      renamePresetFixtures(preset.fixtures);

      for (const step of preset.steps) {
        for (const channelValue of step.fixtureChannelValues) {
          if (channelValue.channelName && pixelCountByProfile.has(channelValue.profileUuid)) {
            channelValue.channelName = rename(channelValue.channelName, pixelCountByProfile.get(channelValue.profileUuid), channelName);
          }
        }
      }

      for (const effect of preset.effects) {
        if (effect instanceof EffectCurve) {
          for (const profileChannels of effect.channels) {
            if (pixelCountByProfile.has(profileChannels.profileUuid)) {
              const pixelCount = pixelCountByProfile.get(profileChannels.profileUuid);
              profileChannels.channels = profileChannels.channels.map((name) => rename(name, pixelCount, channelName));
            }
          }
        }
      }
    }

    project.version = 9;
  }

  private migrateToVersion10() {
    // the timeline has tracks now. Before, all scenes played on one lane, layered in the
    // order of the scenes -> one track per scene, in that order, plays the show the same way
    for (const composition of this.projectService.project.compositions) {
      assignTracks(composition, this.projectService.project.scenes, () => this.uuidService.getUuid());
    }

    this.projectService.project.version = 10;
  }

  private globalFixtureIndex(presetFixture: PresetFixture): number {
    return this.projectService.project.presetFixtures.findIndex((projectFixture) =>
      this.presetService.fixtureUuidAndPixelKeyEquals(
        projectFixture.fixtureUuid,
        presetFixture.fixtureUuid,
        projectFixture.pixelKey,
        presetFixture.pixelKey
      )
    );
  }

  private migrateFromOldProject() {
    let migrated = false;

    if (!(this.projectService.project.version >= 2)) {
      // Migrate from version 1, which a project of version 1 mostly doesn't say (like in Rocket Show)
      this.migrateToVersion2();
      migrated = true;
    }

    if (this.projectService.project.version < 3) {
      this.migrateToVersion3();
      migrated = true;
    }

    if (this.projectService.project.version < 4) {
      this.migrateToVersion4();
      migrated = true;
    }

    if (this.projectService.project.version < 5) {
      this.migrateToVersion5();
      migrated = true;
    }

    if (this.projectService.project.version < 6) {
      this.migrateToVersion6();
      migrated = true;
    }

    if (this.projectService.project.version < 7) {
      this.migrateToVersion7();
      migrated = true;
    }

    if (this.projectService.project.version < 8) {
      this.migrateToVersion8();
      migrated = true;
    }

    if (this.projectService.project.version < 9) {
      this.migrateToVersion9();
      migrated = true;
    }

    if (this.projectService.project.version < 10) {
      this.migrateToVersion10();
      migrated = true;
    }

    // version 11 brought the pixel effects, which an older designer would drop when it saves the project (it refuses a
    // newer one instead), and the dimmers of the fixtures lighting in colors at full (see Project.colorDimmersAtFull).
    // An older project keeps them off, so nothing changes and nothing is said about it.
    if (this.projectService.project.version < 11) {
      this.projectService.project.colorDimmersAtFull = false;
      this.projectService.project.version = 11;
    }

    if (migrated) {
      this.warningDialogService.show('designer.project.migrated').subscribe();
    }
  }

  private setupUniverses() {
    if (this.configService.freeUniverseEdit) {
      // when the user manages universes freely, the project itself stores the
      // universes -> use them as the working list
      this.configService.universes = this.projectService.project.universes;

      // ensure a default universe exists
      if (this.configService.universes.length === 0) {
        this.configService.universes.push({ uuid: this.uuidService.getUuid(), name: 'Universe 1' });
      }
    }

    if (this.configService.universes.length === 0) {
      // no universe available to assign the fixtures to (e.g. the host
      // application did not provide any)
      return;
    }

    // assign all fixtures without a universe to the first (default) universe
    const defaultUniverseUuid = this.configService.universes[0].uuid;

    for (const fixture of this.projectService.project.fixtures) {
      if (!fixture.dmxUniverseUuid) {
        fixture.dmxUniverseUuid = defaultUniverseUuid;
      }
    }
  }

  // a project starting anew from one of an older version (the template) is a new show: it plays like one
  private afterLoad(startsNew = false) {
    this.migrateFromOldProject();

    if (startsNew) {
      this.projectService.project.colorDimmersAtFull = true;
    }
    // the panels look the fixtures of the selected preset up in the cache as soon as they
    // hear of the new project or of its selected step -> it has to hold the fixtures of
    // the new project by then, not those of the one before it
    this.fixtureService.updateCachedFixtures();
    this.presetService.selectStepFromProject();
    this.projectService.projectChanged.next();
    this.setupUniverses();
    this.presetService.removeDeletedFixtures();
    this.previewService.updateFixtureSetup();
    this.presetService.fixtureSelectionChanged.next();
    this.presetService.autoOpenFirstEffect();
    this.previewService.updateStage();
    this.livePreviewService.previewLive();
    this.sceneService.selectPresetFromSelectedScene();
    this.announceChanges();
  }

  // The panels keep what they show in fields of their own and only read the project
  // again when they are told that it changed. A project which has just been loaded or
  // put back by an undo changed all of it at once, so tell them everything: otherwise
  // e.g. the color picker keeps showing the color of the project before it, and the
  // next turn of its wheel writes that color back.
  private announceChanges() {
    this.presetService.previewSelectionChanged.next();
    this.presetService.presetsChanged.next();
    this.presetService.capabilityValuesChanged.next();
    this.presetService.fixtureColorChanged.next();
    this.presetService.fixtureSelectionSettingsChanged.next();
    this.sceneService.scenesChanged.next();
    this.effectService.effectsChanged.next();
  }

  private selectScenesPresetComposition() {
    this.presetService.selectedPreset = this.presetService.getPresetByUuid(this.projectService.project.selectedPresetUuid);
    this.sceneService.selectedScenes = [];
    if (this.projectService.project.selectedSceneUuids) {
      for (const uuid of this.projectService.project.selectedSceneUuids) {
        this.sceneService.selectedScenes.push(this.sceneService.getSceneByUuid(uuid));
      }
    }
    this.timelineService.selectedComposition = undefined;
    this.timelineService.selectedCompositionIndex = undefined;
    this.timelineService.destroyWaveSurfer();
    for (let i = 0; i < this.projectService.project.compositions.length; i++) {
      if (this.projectService.project.compositions[i].uuid === this.projectService.project.selectedCompositionUuid) {
        this.timelineService.selectCompositionIndex(i);
        break;
      }
    }
  }

  // open a project of the server. The template is opened as a new project: it has no address of its own (an address
  // naming the template opened the template itself again after a reload, and saving it was refused or, for an admin,
  // overwrote the template of everyone) and gets its id and share token once it is saved.
  load(id: number, name: string, shareToken?: string, asTemplate = false): Observable<void> {
    const ref = this.modalService.show(WaitDialogComponent, { keyboard: false, ignoreBackdropClick: true });

    return this.projectService.getProject(id, name, shareToken).pipe(
      map((project) => {
        if (project.version > this.projectService.currentProjectVersion) {
          throw new Error(
            'The project version ' +
              project.version +
              ' is created with a newer version of the designer. Please update your Rocket Show version to open this project.'
          );
        }
        if (asTemplate) {
          project.id = undefined;
          project.shareToken = undefined;

          // a new show lights the white and the amber LEDs with the parts of its colors, like a preset added to it
          for (const preset of project.presets) {
            preset.emittersFromColor = true;
          }
        }

        // (the template, kept in the version it was saved with)
        const startsNew = asTemplate && !(project.version >= 11);

        this.projectService.project = project;
        this.selectScenesPresetComposition();
        this.afterLoad(startsNew);

        // whether the library has better versions of its profiles by now
        this.fixtureLibraryService.checkVersions(project.fixtureProfiles);

        // the link to set a new password the designer may have been opened with is no part of a project's address
        const queryParams: Params = asTemplate ? { id: '', token: '', reset: null } : { id, token: project.shareToken, reset: null };
        this.router.navigate([], {
          relativeTo: this.activatedRoute,
          queryParams,
          queryParamsHandling: 'merge', // remove to replace all query params by provided
        });
      }),
      finalize(() => {
        // hide the modal again because of:
        // https://github.com/valor-software/ngx-bootstrap/issues/3711
        setTimeout(() => {
          ref.hide();
        }, 250);
        setTimeout(() => {
          ref.hide();
        }, 500);
        setTimeout(() => {
          ref.hide();
        }, 1500);
      })
    );
  }

  new() {
    // create an empty new project
    const project = new Project();
    project.uuid = this.uuidService.getUuid();
    project.version = this.projectService.currentProjectVersion;
    this.projectService.project = project;
    this.projectService.project.shareToken = this.uuidService.getUuid();

    // Add a default scene and preset
    const preset = new Preset();
    preset.uuid = this.uuidService.getUuid();
    preset.name = 'New Preset';
    preset.emittersFromColor = true;
    this.projectService.project.presets.push(preset);
    this.presetService.selectPreset(0);

    this.sceneService.addScene();
    this.projectService.project.scenes[0].presetUuids.push(preset.uuid);

    this.projectService.project.previewPreset = false;

    this.sceneService.selectedScenes = [this.projectService.project.scenes[0]];
    this.presetService.selectedPreset = this.projectService.project.presets[0];

    this.timelineService.selectedComposition = undefined;
    this.timelineService.selectedCompositionIndex = undefined;
    this.timelineService.destroyWaveSurfer();

    this.afterLoad();

    this.showAddress(project);
  }

  template() {
    // load the template project
    this.load(ProjectLoadService.templateProjectId, null, undefined, true).subscribe();
  }

  import(data: string) {
    // import a project from a string
    const project = new Project(JSON.parse(data));
    project.id = undefined;
    this.projectService.project = project;

    this.selectScenesPresetComposition();
    this.afterLoad();
    this.fixtureLibraryService.checkVersions(project.fixtureProfiles);
    this.showAddress(project);
  }

  // go on with a project the browser kept, with the changes which were not saved (see ProjectDraftService)
  openDraft(project: Project) {
    this.projectService.project = project;

    this.selectScenesPresetComposition();
    this.afterLoad();
    this.fixtureLibraryService.checkVersions(project.fixtureProfiles);
    this.showAddress(project);
  }

  // the address opens the project again after a reload, a project never saved has none
  private showAddress(project: Project) {
    const queryParams: Params = {
      id: project.id || '',
      token: (project.id && project.shareToken) || '',
      reset: null,
    };
    this.router.navigate([], {
      relativeTo: this.activatedRoute,
      queryParams,
      queryParamsHandling: 'merge', // remove to replace all query params by provided
    });
  }

  // the composition the timeline shows after a state of the project has been put back.

  // Its audio file is only loaded again, if another composition is selected now, so
  // that undoing an edit does not interrupt what is playing.
  private restoreSelectedComposition(previousComposition: Composition) {
    const project = this.projectService.project;
    const index = project.compositions.findIndex((composition) => composition.uuid === project.selectedCompositionUuid);

    this.timelineService.selectedPlaybackRegion = undefined;

    if (index < 0) {
      // the composition which was selected is not part of the restored project -> show
      // the first one there is, the same way deleting a composition does
      this.timelineService.selectedComposition = undefined;
      this.timelineService.selectedCompositionIndex = undefined;
      this.timelineService.destroyWaveSurfer();

      if (project.compositions.length > 0) {
        this.timelineService.selectCompositionIndex(0);
      }

      return;
    }

    const composition = project.compositions[index];

    if (
      previousComposition &&
      previousComposition.uuid === composition.uuid &&
      previousComposition.syncType === composition.syncType &&
      previousComposition.audioFileName === composition.audioFileName
    ) {
      // the same audio file (or none) is still the one to play -> keep it loaded and only
      // point the timeline at the restored objects
      this.timelineService.selectedComposition = composition;
      this.timelineService.selectedCompositionIndex = index;
      this.timelineService.redrawAllRegions();
      return;
    }

    this.timelineService.selectCompositionIndex(index);
  }

  // put a state of the project back in place, e.g. after an undo. Everything a load
  // sets up is built again from the restored project, which consists of new objects:
  // what was being edited before is picked up again by its uuid, so the panels keep
  // showing what they were showing.
  restoreProject(project: Project) {
    const previousComposition = this.timelineService.selectedComposition;
    const selectedEffectUuid = this.effectService.selectedEffect ? this.effectService.selectedEffect.uuid : undefined;
    const selectedSettingsFixtureUuids = this.fixtureService.selectedSettingsFixtures.map((fixture) => fixture.uuid);

    this.projectService.project = project;

    this.presetService.selectedPreset = this.presetService.getPresetByUuid(project.selectedPresetUuid);
    this.sceneService.selectedScenes = (project.selectedSceneUuids || [])
      .map((uuid) => this.sceneService.getSceneByUuid(uuid))
      .filter((scene) => !!scene);

    this.restoreSelectedComposition(previousComposition);

    if (this.sceneService.selectedScenes.length === 0 && project.scenes.length > 0) {
      // the scenes which were selected are not part of the restored project -> play the
      // first one there is, the same way a project which has just been opened does
      this.sceneService.selectScene(0);
    }

    this.effectService.selectedEffect = this.presetService.selectedPreset
      ? this.presetService.selectedPreset.effects.find((effect) => effect.uuid === selectedEffectUuid)
      : undefined;

    this.fixtureService.selectedSettingsFixtures = selectedSettingsFixtureUuids
      .map((uuid) => this.fixtureService.getFixtureByUuid(uuid))
      .filter((fixture) => !!fixture);

    this.afterLoad();
  }
}

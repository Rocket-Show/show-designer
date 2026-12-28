import { Injectable, OnDestroy } from '@angular/core';
import { Subject, Subscription } from 'rxjs';
import * as THREE from 'three';
import { CachedFixture } from '../models/cached-fixture';
import { FixtureChannelValue } from '../models/fixture-channel-value';
import { Preset } from '../models/preset';
import { Scene } from '../models/scene';
import { ScenePlaybackRegion } from '../models/scene-playback-region';
import { PresetRegionScene } from '../models/preset-region-scene';
import { PresetStep } from '../models/preset-step';
import { PresetStepState } from '../models/preset-step-state';
import { getStepsTimeMillis } from '../models/preset-steps-order';
import { AudioFrames } from '../models/pixel-audio';
import { demoAudioFrames } from '../models/pixel-audio-analysis';
import { EnginePreviewService } from './engine-preview.service';
import { GoboPatternChoice } from '../models/gobo-pattern-choice';
import { getHeldMillis } from '../models/composition-hold';
import { PresetService } from './preset.service';
import { PresetStepService } from './preset-step.service';
import { ProjectService } from './project.service';
import { SceneService } from './scene.service';
import { TimelineService } from './timeline.service';

// Colours for the 3d preview. These mirror the design tokens in
// lib/styles/_tokens.scss, which SCSS cannot hand to three.js.
export const PREVIEW_BACKGROUND_COLOR = 0x131519; // --sd-bg
export const PREVIEW_STAGE_COLOR = 0x0f1115;
export const PREVIEW_FIXTURE_COLOR = 0x0f1115;
export const PREVIEW_FIXTURE_EMISSIVE = 0x0d0e11;
export const PREVIEW_FIXTURE_SELECTED_COLOR = 0x7a3a05; // --sd-primary, darkened
export const PREVIEW_FIXTURE_SELECTED_EMISSIVE = 0xfd7e14; // --sd-primary

// remembers whether the lights of the 3d preview glow, across sessions
const PREVIEW_GLOW_STORAGE_KEY = 'previewGlow';

// the layer of the scene the lights which glow are on as well (the LEDs and the lenses), see PreviewComponent.render
export const PREVIEW_GLOW_LAYER = 1;

@Injectable({
  providedIn: 'root',
})
export class PreviewService implements OnDestroy {
  public doUpdateFixtureSetup: Subject<void> = new Subject();
  public doUpdateStageAndPositions: Subject<void> = new Subject();

  private updateStageAndPositionsSubscription: Subscription;
  public stageAndPositionsDirty: boolean = true;

  public scene: THREE.Scene;

  // The frames of the audio the pixel effects follow, if they are given (e.g. by a test). Otherwise the ones of the
  // composition while the timeline plays it, and a beat to show what they do while it doesn't.
  public audioFrames: AudioFrames;

  // Whether the lights glow in the 3d preview, the way they do in the dark (it costs a bit of performance). On unless
  // it was turned off.
  public glow = localStorage.getItem(PREVIEW_GLOW_STORAGE_KEY) !== 'false';

  // the glow left out while the designer is open, because the preview got too slow with it (see
  // PreviewComponent.watchGlow), until it is switched on again
  public glowSuspended = false;

  // switched on again after that: it stays on, however slow the preview is
  public glowKept = false;

  // do the lights glow right now?
  get glowing(): boolean {
    return this.glow && !this.glowSuspended;
  }

  private stageMeshes: THREE.Mesh[] = [];

  // a spot on the stage being picked with a click into the 3D preview (e.g. to aim the moving heads at), and the spot
  // picked, in cm
  public pickingSpot = false;
  public spotPicked = new Subject<number[]>();
  private stageMaterial: THREE.MeshStandardMaterial;
  fixtureMaterial: THREE.MeshStandardMaterial;
  fixtureSelectedMaterial: THREE.MeshLambertMaterial;

  // half the width and half the depth of the stage floor and how high it is, where the beams end (see updateStage)
  public stageFloor = new THREE.Vector3(300, 300, 0);

  // the patterns picked for the gobos of the fixture models, which the preview shows them with
  get goboPatterns(): GoboPatternChoice[] {
    return this.projectService?.project?.goboPatterns || [];
  }

  public setGlow(glow: boolean) {
    this.glowKept = glow && this.glowSuspended;
    this.glowSuspended = false;
    this.glow = glow;
    localStorage.setItem(PREVIEW_GLOW_STORAGE_KEY, glow ? 'true' : 'false');
  }

  // The scene of the AI looks being previewed (see AiLooksPanelComponent): the stage plays it in place of the scenes or
  // the preset picked, like a scene triggered at the moment it was picked, until the preview ends. Neither the scene
  // nor its presets are in the project.
  private aiPreview: { scene: Scene; presets: Preset[]; region: ScenePlaybackRegion };

  constructor(
    private presetService: PresetService,
    private presetStepService: PresetStepService,
    private sceneService: SceneService,
    private timelineService: TimelineService,
    private projectService: ProjectService,
    private enginePreviewService?: EnginePreviewService
  ) {
    this.stageMaterial = new THREE.MeshStandardMaterial({
      color: PREVIEW_STAGE_COLOR,
      // roughness: 0.5,
      // metalness: 0.5,
    });
    this.fixtureMaterial = new THREE.MeshLambertMaterial({
      color: PREVIEW_FIXTURE_COLOR,
      emissive: PREVIEW_FIXTURE_EMISSIVE,
    });
    this.fixtureSelectedMaterial = new THREE.MeshLambertMaterial({
      color: PREVIEW_FIXTURE_SELECTED_COLOR,
      emissive: PREVIEW_FIXTURE_SELECTED_EMISSIVE,
      emissiveIntensity: 0.000000000000000000001,
    });
    this.updateStageAndPositionsSubscription = this.doUpdateStageAndPositions.subscribe(() => {
      this.stageAndPositionsDirty = true;
    });
  }

  // Plays the passed scene of the AI looks with its presets (the topmost one first) on the stage, faded in and running
  // from the passed time on (see aiPreview)
  previewAiScene(scene: Scene, presets: Preset[], timeMillis: number) {
    this.aiPreview = { scene, presets, region: new ScenePlaybackRegion({ startMillis: timeMillis, endMillis: Infinity }) };
    this.enginePreviewService?.previewAiScene(scene, presets, timeMillis);
  }

  endAiPreview() {
    this.aiPreview = undefined;
    this.enginePreviewService?.endAiScene();
  }

  // the scene of the AI looks the stage plays, if it plays one
  get aiPreviewScene(): Scene {
    return this.aiPreview?.scene;
  }

  // The hold points of the timeline a preset runs on through: none for a scene of the AI looks, which plays outside the
  // timeline
  private getHolds(preset: PresetRegionScene) {
    return this.aiPreview && preset.region === this.aiPreview.region ? [] : this.timelineService.holds;
  }

  public getPresets(timeMillis: number): PresetRegionScene[] {
    // Get relevant presets in correct order to process with their corresponding scene, if available
    let presets: PresetRegionScene[] = [];

    if (this.aiPreview && this.timelineService.playState !== 'playing') {
      // the topmost preset is the last one to play, over the ones below it
      for (let index = this.aiPreview.presets.length - 1; index >= 0; index--) {
        presets.push(new PresetRegionScene(this.aiPreview.presets[index], this.aiPreview.region, this.aiPreview.scene));
      }
    } else if (this.timelineService.playState === 'playing') {
      // Only use active presets in current regions
      presets = this.timelineService.getPresetsInTime(timeMillis);
    } else {
      // previewPreset = solo. Without a selected scene there is nothing else to show
      // than the selected preset anyway.
      if (this.projectService.project.previewPreset || this.sceneService.selectedScenes.length === 0) {
        // Only preview the selected preset
        if (this.presetService.selectedPreset) {
          presets.push(new PresetRegionScene(this.presetService.selectedPreset, undefined, undefined));
        }
      } else {
        // Preview the selected scenes
        for (let sceneIndex = this.projectService.project.scenes.length - 1; sceneIndex >= 0; sceneIndex--) {
          const scene = this.projectService.project.scenes[sceneIndex];

          if (!this.sceneService.sceneIsSelected(scene)) {
            continue;
          }

          // the presets are ordered inside their scene: the first one is the topmost
          // layer -> process it last, so it overwrites the ones below it
          const scenePresets = this.sceneService.getScenePresets(scene);

          for (let presetIndex = scenePresets.length - 1; presetIndex >= 0; presetIndex--) {
            presets.push(new PresetRegionScene(scenePresets[presetIndex], undefined, scene));
          }
        }
      }
    }

    return presets;
  }

  // where the preset itself starts, which is what its steps are timed against. The
  // fades may reach outside it, but a step at 0 belongs to the preset's own start.
  private getPresetStartMillis(preset: PresetRegionScene): number {
    if (!preset.region) {
      return 0;
    }

    return preset.preset.startMillis === undefined ? preset.region.startMillis : preset.region.startMillis + preset.preset.startMillis;
  }

  // the values a preset applies at the passed time. While nothing is playing, the
  // panels are editing one step of the selected preset, so that is the one to show:
  // the sequence only runs on the timeline, or when the designer asks to watch it.
  //
  // The steps run from the start of the preset, also through the holds of the timeline, as written down or (following
  // the beat) as much faster or slower as the tempo is than the one they are written at. A chase shifts them by the
  // passed time of the steps of a fixture.
  private getPresetStepState(preset: PresetRegionScene, timeMillis: number, phasingMillis = 0): PresetStepState {
    const followsBeat = preset.preset.stepsLengthMode === 'beats';

    if (preset.region) {
      const startMillis = this.getPresetStartMillis(preset);
      const heldMillis = getHeldMillis(this.getHolds(preset), startMillis, timeMillis);

      if (followsBeat) {
        const presetTimeMillis = timeMillis - startMillis + heldMillis;
        return this.presetStepService.getStateAtMillis(
          preset.preset,
          getStepsTimeMillis(preset.preset, presetTimeMillis, this.getBeatsPerMinute()) - phasingMillis
        );
      }

      return this.presetStepService.getStateAtMillis(preset.preset, timeMillis - phasingMillis - startMillis + heldMillis);
    }

    if (this.presetService.stepPreviewRunning) {
      // the sequence was started by hand, so it runs from the point it was started at
      if (followsBeat) {
        const presetTimeMillis = timeMillis - this.presetService.stepPreviewStartMillis;
        return this.presetStepService.getStateAtMillis(
          preset.preset,
          getStepsTimeMillis(preset.preset, presetTimeMillis, this.getBeatsPerMinute()) - phasingMillis
        );
      }

      return this.presetStepService.getStateAtMillis(preset.preset, timeMillis - phasingMillis - this.presetService.stepPreviewStartMillis);
    }

    if (preset.preset.steps.length === 0) {
      // an old project keeps its values on the preset itself (until it is given its first step),
      // like on the timeline and in Rocket Show
      return this.presetStepService.getStateAtMillis(preset.preset, 0);
    }

    return this.presetStepService.getStepState(this.presetService.getEditStep(preset.preset));
  }

  // the tempo the curves synced to the beat follow. a preset can be edited without a
  // composition being open, which leaves the curves on their default tempo.
  private getBeatsPerMinute(): number {
    return this.timelineService.beatsPerMinute;
  }

  // The values of every channel of every part of the fixtures at a moment, with the passed presets playing (see
  // getPresets), worked out by the lighting engine (see EnginePreviewService). Empty while it isn't there (being loaded,
  // or a browser which can't run it) or can't play the project: the stage stays dark then.
  public getChannelValues(timeMillis: number, presets: PresetRegionScene[]): Map<CachedFixture, FixtureChannelValue[]> {
    const values = this.enginePreviewService?.getChannelValues(timeMillis, this.getEngineAudioFrames());

    // the step list still shows how far the preset being edited is
    this.updateActiveStep(presets, timeMillis);

    return values || new Map<CachedFixture, FixtureChannelValue[]>();
  }

  // the audio the shared engine is handed: the one the effects follow, of all buses (see getAudioFrames)
  getEngineAudioFrames(): AudioFrames {
    if (this.audioFrames) {
      return this.audioFrames;
    }

    const frames = this.timelineService.playState === 'playing' ? this.timelineService.audioFramesFor([]) : undefined;

    return frames || demoAudioFrames;
  }

  // which step the preset being edited is on and how far into it, for its list to mark and fill while it runs
  private updateActiveStep(presets: PresetRegionScene[], timeMillis: number) {
    let activeStep: PresetStep;
    let activeStepProgress = 0;

    for (const preset of presets) {
      if (preset.preset === this.presetService.selectedPreset && (preset.region || this.presetService.stepPreviewRunning)) {
        const state = this.getPresetStepState(preset, timeMillis);
        activeStep = state.currentStep;
        activeStepProgress = state.currentStepProgress;
      }
    }

    this.presetService.activeStep = activeStep;
    this.presetService.activeStepProgress = activeStepProgress;
  }

  public fixtureIsSelected(uuid: string, pixelKey: string, presets: PresetRegionScene[]): boolean {
    for (const preset of presets) {
      if (this.presetService.getPresetFixture(preset.preset, uuid, pixelKey)) {
        return true;
      }
    }

    return false;
  }

  // the spot on the stage (or on the ground around it) the passed ray hits first, in cm, or undefined if it misses
  public getStageSpot(raycaster: THREE.Raycaster): number[] {
    const hits = raycaster.intersectObjects(this.stageMeshes, false);

    if (hits.length === 0) {
      return undefined;
    }

    const point = hits[0].point;

    return [Math.round(point.x), Math.round(point.y), Math.round(point.z)];
  }

  // pick a spot on the stage with the next click into the 3D preview, or stop picking it
  public pickSpot(picking: boolean) {
    this.pickingSpot = picking;
  }

  public updateFixtureSetup() {
    this.stageAndPositionsDirty = true;
    this.doUpdateFixtureSetup.next();
  }

  private prepareStageMesh(mesh: THREE.Mesh) {
    mesh.receiveShadow = false;
    mesh.castShadow = false;
  }

  // the stage from one corner to the opposite one, in cm
  getStageSize(): number {
    const project = this.projectService.project;

    return Math.hypot(project.stageWidthCm, project.stageHeightCm, project.stageDepthCm);
  }

  public updateStage() {
    if (!this.scene) {
      return;
    }

    const project = this.projectService.project;
    this.stageFloor.set(project.stageWidthCm / 2, project.stageDepthCm / 2, project.stageFloorHeightCm);

    let geometry: any;
    let mesh: any;

    // Remove old meshes from the scene
    for (const existingMesh of this.stageMeshes) {
      this.scene.remove(existingMesh);
      existingMesh.geometry.dispose();
    }
    this.stageMeshes = [];

    // Ground, which goes on behind the stage however far it is looked at from (see PreviewComponent.updateZoomLimits)
    const groundSize = Math.max(5000, this.getStageSize() * 6);
    geometry = new THREE.PlaneGeometry(groundSize, groundSize);
    mesh = new THREE.Mesh(geometry, this.stageMaterial);
    this.prepareStageMesh(mesh);
    mesh.position.set(0, 0, 0);
    mesh.rotateX((Math.PI / 180) * -90);
    this.scene.add(mesh);
    this.stageMeshes.push(mesh);

    // Floor
    geometry = new THREE.BoxGeometry(
      this.projectService.project.stageWidthCm,
      this.projectService.project.stageFloorHeightCm,
      this.projectService.project.stageDepthCm
    );
    mesh = new THREE.Mesh(geometry, this.stageMaterial);
    this.prepareStageMesh(mesh);
    mesh.position.set(0, this.projectService.project.stageFloorHeightCm / 2, 0);
    this.scene.add(mesh);
    this.stageMeshes.push(mesh);

    // Pillar front left
    geometry = new THREE.BoxGeometry(
      this.projectService.project.stagePillarWidthCm,
      this.projectService.project.stageHeightCm,
      this.projectService.project.stagePillarWidthCm
    );
    mesh = new THREE.Mesh(geometry, this.stageMaterial);
    this.prepareStageMesh(mesh);
    mesh.position.set(
      -this.projectService.project.stageWidthCm / 2 + this.projectService.project.stagePillarWidthCm / 2,
      this.projectService.project.stageHeightCm / 2 + this.projectService.project.stageFloorHeightCm,
      this.projectService.project.stageDepthCm / 2 - this.projectService.project.stagePillarWidthCm / 2
    );
    this.scene.add(mesh);
    this.stageMeshes.push(mesh);

    // Pillar front right
    geometry = new THREE.BoxGeometry(
      this.projectService.project.stagePillarWidthCm,
      this.projectService.project.stageHeightCm,
      this.projectService.project.stagePillarWidthCm
    );
    mesh = new THREE.Mesh(geometry, this.stageMaterial);
    this.prepareStageMesh(mesh);
    mesh.position.set(
      this.projectService.project.stageWidthCm / 2 - this.projectService.project.stagePillarWidthCm / 2,
      this.projectService.project.stageHeightCm / 2 + this.projectService.project.stageFloorHeightCm,
      this.projectService.project.stageDepthCm / 2 - this.projectService.project.stagePillarWidthCm / 2
    );
    this.scene.add(mesh);
    this.stageMeshes.push(mesh);

    // Pillar back left
    geometry = new THREE.BoxGeometry(
      this.projectService.project.stagePillarWidthCm,
      this.projectService.project.stageHeightCm,
      this.projectService.project.stagePillarWidthCm
    );
    mesh = new THREE.Mesh(geometry, this.stageMaterial);
    this.prepareStageMesh(mesh);
    mesh.position.set(
      -this.projectService.project.stageWidthCm / 2 + this.projectService.project.stagePillarWidthCm / 2,
      this.projectService.project.stageHeightCm / 2 + this.projectService.project.stageFloorHeightCm,
      -this.projectService.project.stageDepthCm / 2 + this.projectService.project.stagePillarWidthCm / 2
    );
    this.scene.add(mesh);
    this.stageMeshes.push(mesh);

    // Pillar back right
    geometry = new THREE.BoxGeometry(
      this.projectService.project.stagePillarWidthCm,
      this.projectService.project.stageHeightCm,
      this.projectService.project.stagePillarWidthCm
    );
    mesh = new THREE.Mesh(geometry, this.stageMaterial);
    this.prepareStageMesh(mesh);
    mesh.position.set(
      this.projectService.project.stageWidthCm / 2 - this.projectService.project.stagePillarWidthCm / 2,
      this.projectService.project.stageHeightCm / 2 + this.projectService.project.stageFloorHeightCm,
      -this.projectService.project.stageDepthCm / 2 + this.projectService.project.stagePillarWidthCm / 2
    );
    this.scene.add(mesh);
    this.stageMeshes.push(mesh);

    // Ceiling
    geometry = new THREE.BoxGeometry(
      this.projectService.project.stageWidthCm,
      this.projectService.project.stageCeilingHeightCm,
      this.projectService.project.stageDepthCm
    );
    mesh = new THREE.Mesh(geometry, this.stageMaterial);
    this.prepareStageMesh(mesh);
    mesh.position.set(
      0,
      this.projectService.project.stageHeightCm +
        this.projectService.project.stageCeilingHeightCm / 2 +
        this.projectService.project.stageFloorHeightCm,
      0
    );
    this.scene.add(mesh);
    this.stageMeshes.push(mesh);
  }

  ngOnDestroy() {
    this.fixtureMaterial.dispose();
    this.fixtureSelectedMaterial.dispose();
  }
}

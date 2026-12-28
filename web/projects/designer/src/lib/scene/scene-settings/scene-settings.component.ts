import { Component, HostListener, OnInit } from '@angular/core';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { millisToSeconds, secondsToMillis } from '../../models/seconds';
import { TransitionCurveType, transitionCurveTypes } from '../../models/transition-curve';
import { Scene } from '../../models/scene';
import { ColorService } from '../../services/color.service';
import { LivePreviewService } from '../../services/live-preview.service';
import { SceneService } from '../../services/scene.service';

@Component({
  selector: 'lib-scene-settings',
  templateUrl: './scene-settings.component.html',
  styleUrls: ['./scene-settings.component.css'],
  standalone: false,
})
export class SceneSettingsComponent implements OnInit {
  scene: Scene;

  name: string;
  color: string;
  colorAuto: boolean;
  icon: string;
  dimmer: number;
  fadeInSeconds: any;
  fadeOutSeconds: any;
  fadeInPre: boolean;
  fadeOutPost: boolean;
  fadeInCurve: TransitionCurveType;
  fadeOutCurve: TransitionCurveType;

  transitionCurveTypes = transitionCurveTypes;

  // the color the scene takes from its presets, which cannot change while the dialog
  // is open
  derivedColor: string;

  readonly defaultIcon = SceneService.defaultIcon;

  palette: string[];

  constructor(
    public bsModalRef: BsModalRef,
    private colorService: ColorService,
    private sceneService: SceneService,
    private livePreviewService: LivePreviewService
  ) {}

  ngOnInit() {
    this.name = this.scene.name;
    this.color = this.scene.color;
    this.colorAuto = this.scene.colorAuto;
    this.icon = this.scene.icon;
    this.dimmer = this.scene.dimmer;
    this.fadeInSeconds = millisToSeconds(this.scene.fadeInMillis);
    this.fadeOutSeconds = millisToSeconds(this.scene.fadeOutMillis);
    this.fadeInPre = this.scene.fadeInPre;
    this.fadeOutPost = this.scene.fadeOutPost;
    this.fadeInCurve = this.scene.fadeInCurve;
    this.fadeOutCurve = this.scene.fadeOutCurve;

    this.derivedColor = this.colorService.getDerivedSceneColor(this.scene);
    this.palette = this.colorService.pickerColors;
  }

  // the dimmer is kept as a factor, the field beside the slider shows it as a percentage
  dimmerPercentage(): number {
    return Math.round(this.dimmer * 100 * 100) / 100;
  }

  setDimmer(value: any) {
    if (isNaN(value) || value < 0 || value > 1) {
      return;
    }

    this.dimmer = value;
  }

  // what the scene ends up being marked with, so the icons are shown the way the scene
  // tree will show them
  shownColor(): string {
    return (this.colorAuto ? this.derivedColor : undefined) || this.color;
  }

  ok() {
    this.scene.name = this.name;
    this.scene.color = this.color;
    this.scene.colorAuto = this.colorAuto;
    this.scene.icon = this.icon;
    this.scene.dimmer = this.dimmer;

    this.scene.fadeInMillis = secondsToMillis(this.fadeInSeconds, this.scene.fadeInMillis);
    this.scene.fadeOutMillis = secondsToMillis(this.fadeOutSeconds, this.scene.fadeOutMillis);

    this.scene.fadeInPre = this.fadeInPre;
    this.scene.fadeOutPost = this.fadeOutPost;
    this.scene.fadeInCurve = this.fadeInCurve;
    this.scene.fadeOutCurve = this.fadeOutCurve;

    // the icon and the color of the scene are part of the tree and of the timeline
    // regions, which are only built again when the scenes change
    this.sceneService.scenesChanged.next();

    // unlike the name or the fades, the dimmer changes what the scene puts on stage
    // right now -> let the stage follow it
    this.livePreviewService.previewLive();

    this.bsModalRef.hide();
  }

  cancel() {
    this.bsModalRef.hide();
  }

  @HostListener('document:keydown.enter', ['$event'])
  handleKeyboardEvent(event: any) {
    this.ok();
  }
}

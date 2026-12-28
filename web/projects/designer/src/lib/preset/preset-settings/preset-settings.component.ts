import { Component, HostListener, OnInit } from '@angular/core';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { fanOrders } from '../../models/fan';
import { millisToSeconds, secondsToMillis } from '../../models/seconds';
import { TransitionCurveType, transitionCurveTypes } from '../../models/transition-curve';
import { Preset } from '../../models/preset';
import { ColorService } from '../../services/color.service';
import { PresetService } from '../../services/preset.service';

@Component({
  selector: 'lib-preset-settings',
  templateUrl: './preset-settings.component.html',
  styleUrls: ['./preset-settings.component.css'],
  standalone: false,
})
export class PresetSettingsComponent implements OnInit {
  preset: Preset;

  name: string;
  color: string;
  colorAuto: boolean;
  icon: string;
  startSeconds: any;
  endSeconds: any;
  fadeInSeconds: any;
  fadeOutSeconds: any;
  fadeInPre: boolean;
  fadeOutPost: boolean;
  fadeInCurve: TransitionCurveType;
  fadeOutCurve: TransitionCurveType;

  transitionCurveTypes = transitionCurveTypes;

  // the color the preset takes from what it puts on its fixtures, which cannot change
  // while the dialog is open
  derivedColor: string;

  readonly defaultIcon = PresetService.defaultIcon;

  palette: string[];

  // the order everything fanned out over the fixtures of the preset follows (see fan)
  readonly fanOrders = fanOrders;
  fanOrder = 'preset';

  // the pattern of the chases and of the fans in the order of the preset (see selection-pattern)
  patternGroupSize: any = 1;
  patternWings: any = 1;
  patternEvery: any = 0;

  constructor(public bsModalRef: BsModalRef, private colorService: ColorService, private presetService: PresetService) {}

  ngOnInit() {
    this.name = this.preset.name;
    this.color = this.preset.color;
    this.colorAuto = this.preset.colorAuto;
    this.icon = this.preset.icon;
    this.startSeconds = millisToSeconds(this.preset.startMillis);
    this.endSeconds = millisToSeconds(this.preset.endMillis);
    this.fadeInSeconds = millisToSeconds(this.preset.fadeInMillis);
    this.fadeOutSeconds = millisToSeconds(this.preset.fadeOutMillis);
    this.fadeInPre = this.preset.fadeInPre;
    this.fadeOutPost = this.preset.fadeOutPost;
    this.fadeInCurve = this.preset.fadeInCurve;
    this.fadeOutCurve = this.preset.fadeOutCurve;
    this.fanOrder = this.preset.fanOrder || 'preset';
    this.patternGroupSize = this.preset.patternGroupSize;
    this.patternWings = this.preset.patternWings;
    this.patternEvery = this.preset.patternEvery;

    this.derivedColor = this.colorService.getDerivedPresetColor(this.preset);
    this.palette = this.colorService.pickerColors;
  }

  // what the preset ends up being marked with, so the icons are shown the way the
  // lists will show them
  shownColor(): string {
    return (this.colorAuto ? this.derivedColor : undefined) || this.color;
  }

  ok() {
    this.preset.name = this.name;
    this.preset.color = this.color;
    this.preset.colorAuto = this.colorAuto;
    this.preset.icon = this.icon;

    this.preset.startMillis = this.boundMillis(this.startSeconds, this.preset.startMillis);
    this.preset.endMillis = this.boundMillis(this.endSeconds, this.preset.endMillis);
    this.preset.fadeInMillis = secondsToMillis(this.fadeInSeconds, this.preset.fadeInMillis);
    this.preset.fadeOutMillis = secondsToMillis(this.fadeOutSeconds, this.preset.fadeOutMillis);

    this.preset.fadeInPre = this.fadeInPre;
    this.preset.fadeOutPost = this.fadeOutPost;
    this.preset.fadeInCurve = this.fadeInCurve;
    this.preset.fadeOutCurve = this.fadeOutCurve;
    this.preset.fanOrder = this.fanOrder;
    this.preset.patternGroupSize = this.patternNumber(this.patternGroupSize, 1);
    this.preset.patternWings = this.patternNumber(this.patternWings, 1);
    this.preset.patternEvery = this.patternNumber(this.patternEvery, 0);

    // the icon and the color of the preset are part of the lists, which are only built
    // again when the presets change
    this.presetService.presetsChanged.next();

    this.bsModalRef.hide();
  }

  // where the preset starts or ends inside its scene: nothing typed in is where the scene does
  private boundMillis(typed: any, beforeMillis: number): number {
    return typed === undefined || typed === null || typed === '' ? undefined : secondsToMillis(typed, beforeMillis);
  }

  // a whole number of a pattern typed in, at least the passed one (which nothing typed is as well)
  private patternNumber(value: any, least: number): number {
    const number = Math.round(Number(value));

    return value === '' || value === null || value === undefined || isNaN(number) ? least : Math.max(number, least);
  }

  cancel() {
    this.bsModalRef.hide();
  }

  @HostListener('document:keydown.enter', ['$event'])
  handleKeyboardEvent(event: any) {
    this.ok();
  }
}

import { Component } from '@angular/core';
import { hasOwnTempo } from '../../models/composition';
import { TimelineService } from '../../services/timeline.service';

// The tempo in the bar of the timeline, there with a composition or without one: the one of the project, typed in or
// tapped along to the beat. A composition selected which has a tempo of its own shows it here, and it is set in the
// settings of the composition (see TimelineService.beatsPerMinute).
@Component({
  selector: 'lib-timeline-tempo',
  templateUrl: './timeline-tempo.component.html',
  styleUrls: ['./timeline-tempo.component.css'],
  standalone: false,
})
export class TimelineTempoComponent {
  // taps further apart than this start counting anew
  static readonly tapGapMillis = 2000;

  // the tempo is the mean of the gaps between the last ones of the taps
  static readonly tapCount = 5;

  // when the last taps fell, in milliseconds
  private taps: number[] = [];

  constructor(public timelineService: TimelineService) {}

  // the tempo as it is shown: without the decimals of a whole tempo, else with up to two
  get shown(): string {
    return String(Math.round(this.timelineService.beatsPerMinute * 100) / 100);
  }

  // whether it is the own tempo of the composition selected (only shown), or the one of the project
  get ofComposition(): boolean {
    return hasOwnTempo(this.timelineService.selectedComposition);
  }

  // A tempo typed in (a comma taken for a point). One which is no tempo leaves the one there, and the field shows it again.
  set(value: string, input?: HTMLInputElement) {
    if (this.ofComposition) {
      return;
    }

    const beatsPerMinute = Number(String(value).trim().replace(',', '.'));

    if (!this.timelineService.setBeatsPerMinute(beatsPerMinute) && input) {
      input.value = this.shown;
    }
  }

  // A tap along to the beat: from the second one on, the tempo is the mean of the gaps between the last taps
  tap(nowMillis = performance.now()) {
    if (this.ofComposition) {
      return;
    }

    if (this.taps.length > 0 && nowMillis - this.taps[this.taps.length - 1] > TimelineTempoComponent.tapGapMillis) {
      this.taps = [];
    }

    this.taps.push(nowMillis);

    if (this.taps.length > TimelineTempoComponent.tapCount) {
      this.taps.shift();
    }

    if (this.taps.length >= 2) {
      const gapMillis = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
      this.timelineService.setBeatsPerMinute(Math.round(60000 / gapMillis));
    }
  }
}

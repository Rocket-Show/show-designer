import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'lib-app-stage-dimension',
  templateUrl: './stage-dimension.component.html',
  standalone: false,
})
export class StageDimensionComponent {
  @Input() label: string;
  @Input() min: number;
  @Input() max: number;
  @Input() value: number;
  @Output() valueChange = new EventEmitter<number>();

  commit(input: HTMLInputElement) {
    const next = input.valueAsNumber;
    if (!Number.isInteger(next) || next < this.min || next > this.max) {
      input.value = String(this.value);
      return;
    }
    if (next !== this.value) {
      this.valueChange.emit(next);
    }
  }
}

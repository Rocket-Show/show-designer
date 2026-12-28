import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NgxBootstrapSliderModule, SliderComponent } from 'ngx-bootstrap-slider';
import { ToastrModule } from 'ngx-toastr';

import { Project } from '../../../models/project';
import { PreviewService } from '../../../services/preview.service';
import { ProjectService } from '../../../services/project.service';
import { StageDimensionComponent } from './stage-dimension.component';
import { FixtureSettingsStageComponent } from './fixture-settings-stage.component';

// The size of the stage the preview shows the fixtures on, set with a slider per measure.
describe('FixtureSettingsStageComponent', () => {
  let fixture: ComponentFixture<FixtureSettingsStageComponent>;
  let project: Project;
  let updateStage: jasmine.Spy;
  let updates: number;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      declarations: [FixtureSettingsStageComponent, StageDimensionComponent],
      imports: [FormsModule, NgxBootstrapSliderModule, TranslateModule.forRoot(), ToastrModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });

    project = new Project({
      stageWidthCm: 800,
      stageHeightCm: 400,
      stageDepthCm: 500,
      stageFloorHeightCm: 40,
      stageCeilingHeightCm: 20,
      stagePillarWidthCm: 30,
    });
    TestBed.inject(ProjectService).project = project;

    const previewService = TestBed.inject(PreviewService);
    updateStage = spyOn(previewService, 'updateStage');
    updates = 0;
    previewService.doUpdateStageAndPositions.subscribe(() => updates++);

    fixture = TestBed.createComponent(FixtureSettingsStageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  const sliders = (): any[] =>
    fixture.debugElement.queryAll(By.directive(SliderComponent)).map((slider) => slider.componentInstance.slider);
  const values = (): string[] =>
    Array.from(fixture.nativeElement.querySelectorAll('input.slider-input')).map((input: HTMLInputElement) => input.value);

  it('shows the size of the stage', () => {
    expect(values()).toEqual(['800', '400', '500', '40', '20', '30']);
    expect(sliders().map((slider) => slider.getValue())).toEqual([800, 400, 500, 40, 20, 30]);
  });

  it('sets the size of the stage with the sliders, and builds the stage of the preview again', async () => {
    const measures = [1000, 500, 700, 50, 25, 35];

    sliders().forEach((slider, index) => slider.setValue(measures[index], false, true));
    fixture.detectChanges();
    await fixture.whenStable();

    expect([
      project.stageWidthCm,
      project.stageHeightCm,
      project.stageDepthCm,
      project.stageFloorHeightCm,
      project.stageCeilingHeightCm,
      project.stagePillarWidthCm,
    ]).toEqual(measures);
    expect(values()).toEqual(['1000', '500', '700', '50', '25', '35']);
    expect(updateStage).toHaveBeenCalledTimes(6);
    expect(updates).toBe(6);
  });

  function enter(index: number, value: string) {
    const input: HTMLInputElement = fixture.nativeElement.querySelectorAll('input.slider-input')[index];
    input.value = value;
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('accepts numeric dimensions at the limits and keeps the sliders in sync', () => {
    const measures = [100, 2000, 735, 1, 1000, 200];
    measures.forEach((value, index) => enter(index, String(value)));

    expect([
      project.stageWidthCm,
      project.stageHeightCm,
      project.stageDepthCm,
      project.stageFloorHeightCm,
      project.stageCeilingHeightCm,
      project.stagePillarWidthCm,
    ]).toEqual(measures);
    expect(sliders().map((slider) => slider.getValue())).toEqual(measures);
    expect(updateStage).toHaveBeenCalledTimes(6);
    expect(updates).toBe(6);
  });

  it('restores invalid edits without rebuilding the preview', () => {
    const initial = values();
    for (const value of ['', 'abc', '99', '2001', '800.5', '800']) {
      enter(0, value);
    }
    enter(3, '0');
    enter(4, '1001');
    enter(5, '201');

    expect(values()).toEqual(initial);
    expect(project.stageWidthCm).toBe(800);
    expect(updateStage).not.toHaveBeenCalled();
    expect(updates).toBe(0);
  });
});

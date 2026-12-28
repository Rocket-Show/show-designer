import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { PopoverModule } from 'ngx-bootstrap/popover';
import { ToastrModule } from 'ngx-toastr';
import { Composition } from '../../models/composition';
import { Project } from '../../models/project';
import { ProjectService } from '../../services/project.service';
import { TimelineService } from '../../services/timeline.service';
import { TimelineTempoComponent } from './timeline-tempo.component';

// The tempo in the bar of the timeline: of the composition selected, else of the project, typed in or tapped
describe('TimelineTempoComponent', () => {
  let fixture: ComponentFixture<TimelineTempoComponent>;
  let component: TimelineTempoComponent;
  let project: Project;
  let timelineService: TimelineService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [TimelineTempoComponent],
      imports: [TranslateModule.forRoot(), ToastrModule.forRoot(), PopoverModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });

    project = new Project({ name: 'Gig', beatsPerMinute: 96 });
    TestBed.inject(ProjectService).project = project;
    timelineService = TestBed.inject(TimelineService);
    timelineService.selectedComposition = undefined;

    fixture = TestBed.createComponent(TimelineTempoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const input = (): HTMLInputElement => fixture.nativeElement.querySelector('.tl-tempo-input');

  function type(value: string) {
    input().value = value;
    input().dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('shows the tempo of the project without a composition, and sets it', () => {
    expect(input().value).toBe('96');
    expect(component.ofComposition).toBe(false);

    type('104,5');

    expect(project.beatsPerMinute).toBe(104.5);
    expect(input().value).toBe('104.5');
  });

  it('shows the own tempo of the composition selected, which is set in the settings of the composition', () => {
    const composition = new Composition({ name: 'Song', beatsPerMinute: 128 });
    project.compositions.push(composition);
    timelineService.selectedComposition = composition;
    fixture.detectChanges();

    expect(input().value).toBe('128');
    expect(component.ofComposition).toBe(true);
    expect(input().readOnly).toBe(true);
    expect(fixture.nativeElement.querySelector('.tl-tap').classList).toContain('disabled');

    type('132');
    component.tap(1000);
    component.tap(1500);

    expect(composition.beatsPerMinute).toBe(128);
    expect(project.beatsPerMinute).toBe(96);
  });

  it('sets the tempo of the project, which a composition without one of its own follows', () => {
    const composition = new Composition({ name: 'Song', beatsPerMinute: 96, ownTempo: false });
    project.compositions.push(composition);
    timelineService.selectedComposition = composition;
    fixture.detectChanges();

    expect(input().value).toBe('96');
    expect(component.ofComposition).toBe(false);
    expect(input().readOnly).toBe(false);

    type('100');

    expect(project.beatsPerMinute).toBe(100);
    expect(composition.beatsPerMinute).toBe(100);
  });

  it('keeps the tempo there for one typed which is none', () => {
    for (const typed of ['', 'fast', '0', '1000']) {
      type(typed);

      expect(project.beatsPerMinute).toBe(96);
      expect(input().value).toBe('96');
    }
  });

  it('takes the tempo of the taps, the mean of the gaps between the last ones', () => {
    component.tap(1000);
    expect(project.beatsPerMinute).toBe(96);

    component.tap(1500);
    expect(project.beatsPerMinute).toBe(120);

    // the mean of the last four gaps: 500, 500, 600, 600
    component.tap(2100);
    component.tap(2700);
    component.tap(3200);
    component.tap(3800);
    expect(project.beatsPerMinute).toBe(Math.round(60000 / ((3800 - 1500) / 4)));

    fixture.detectChanges();
    expect(input().value).toBe(String(project.beatsPerMinute));
  });

  it('counts anew after a pause in the taps', () => {
    component.tap(1000);
    component.tap(1500);
    expect(project.beatsPerMinute).toBe(120);

    component.tap(10000);
    expect(project.beatsPerMinute).toBe(120);

    component.tap(11000);
    expect(project.beatsPerMinute).toBe(60);
  });

  it('is tapped with its button', () => {
    const tap = spyOn(component, 'tap');

    fixture.nativeElement.querySelector('.tl-tap').click();

    expect(tap).toHaveBeenCalled();
  });
});

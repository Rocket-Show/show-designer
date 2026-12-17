import { HttpClient } from '@angular/common/http';
import { Component, HostListener, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { DropzoneConfigInterface } from 'ngx-dropzone-wrapper';
import { ToastrService } from 'ngx-toastr';
import { Subject } from 'rxjs';
import { map } from 'rxjs/operators';
import { Composition, hasOwnTempo, wholeBeats } from '../../models/composition';
import { ConfigService } from '../../services/config.service';
import { HardwarePromoService } from '../../services/hardware-promo.service';
import { ProjectService } from '../../services/project.service';
import { TimelineService } from '../../services/timeline.service';
import { WarningDialogService } from '../../services/warning-dialog.service';

@Component({
  selector: 'lib-app-composition-settings',
  templateUrl: './composition-settings.component.html',
  styleUrls: ['./composition-settings.component.css'],
  standalone: false,
})
export class CompositionSettingsComponent implements OnInit {
  composition: Composition;
  existingCompositionNames: string[] = [];

  public onClose: Subject<number> = new Subject();

  public dropzoneConfig: DropzoneConfigInterface;
  public uploadMessage: string;

  public existingFiles: string[] = [];
  public filteredExistingFiles: string[] = [];

  public uploading = false;

  public promoLink: string;

  // the tempo as it is set in the dialog: one of the composition's own (typed in), else the one of the project
  public ownTempo = true;
  public tempo = '';

  // the time signature as it is typed in the dialog
  public timeSignatureUpper = '';
  public timeSignatureLower = '';

  constructor(
    public bsModalRef: BsModalRef,
    private timelineService: TimelineService,
    public configService: ConfigService,
    private translateService: TranslateService,
    private http: HttpClient,
    private warningDialogService: WarningDialogService,
    private toastrService: ToastrService,
    public projectService: ProjectService,
    public hardwarePromoService: HardwarePromoService
  ) {
    this.promoLink = this.hardwarePromoService.link('composition-audio');
  }

  ngOnInit() {
    this.ownTempo = hasOwnTempo(this.composition);
    this.tempo = String(Math.round(this.composition.beatsPerMinute * 100) / 100);
    this.timeSignatureUpper = String(this.composition.timeSignatureUpper);
    this.timeSignatureLower = String(this.composition.timeSignatureLower);
    this.loadFiles();

    if (this.timelineService.externalCompositionsAvailable) {
      this.timelineService.getExternalCompositionNames().subscribe((compositionNames) => {
        this.existingCompositionNames = compositionNames;
      });
    }
  }

  getDropzoneUrl() {
    const projectId = this.projectService.project.id ? this.projectService.project.id : '';
    return 'file/upload?compositionUuid=' + this.composition.uuid + '&projectId=' + projectId;
  }

  // the tempo of the project, as the composition plays it without one of its own
  get projectTempo(): number {
    return Math.round(this.projectService.project.beatsPerMinute * 100) / 100;
  }

  ok() {
    this.composition.ownTempo = this.ownTempo;

    if (this.ownTempo) {
      // a tempo typed in (a comma taken for a point): one which is no tempo leaves the one there
      const beatsPerMinute = Number(String(this.tempo).trim().replace(',', '.'));

      if (beatsPerMinute >= TimelineService.minBeatsPerMinute && beatsPerMinute <= TimelineService.maxBeatsPerMinute) {
        this.composition.beatsPerMinute = Math.round(beatsPerMinute * 100) / 100;
      }
    } else {
      // a copy of the one of the project (see Composition.ownTempo)
      this.composition.beatsPerMinute = this.projectService.project.beatsPerMinute;
    }

    // in whole beats, as the lighting engine plays it; one which is no number leaves the one there
    this.composition.timeSignatureUpper = CompositionSettingsComponent.beats(this.timeSignatureUpper, this.composition.timeSignatureUpper);
    this.composition.timeSignatureLower = CompositionSettingsComponent.beats(this.timeSignatureLower, this.composition.timeSignatureLower);

    this.onClose.next(1);
    this.bsModalRef.hide();
  }

  private static beats(typed: string, current: number): number {
    const value = String(typed).trim();
    return value === '' || isNaN(+value) ? current : wholeBeats(+value);
  }

  cancel() {
    this.onClose.next(2);
    this.bsModalRef.hide();
  }

  @HostListener('document:keydown.enter', ['$event'])
  handleKeyboardEvent(event: any) {
    this.ok();
  }

  private getNameFromFile(data: any): string {
    return data.name;
  }

  private loadFiles() {
    if (!this.configService.enableMediaLibrary) {
      return;
    }

    this.http
      .get('file/list')
      .pipe(
        map((response: object[]) => {
          this.existingFiles = [];

          for (const file of response) {
            // only load audio files
            if ((file as any).audioFile) {
              this.existingFiles.push(this.getNameFromFile((file as any).audioFile));
            }
          }

          // listed by name
          this.existingFiles.sort((file1, file2) => file1.localeCompare(file2));

          this.filterExistingFiles();
        })
      )
      .subscribe();
  }

  public onUploadError(args: any) {
    const msg = 'designer.misc.toast-upload-error';
    const title = 'designer.misc.toast-upload-error-title';
    this.translateService.get([msg, title]).subscribe((result) => {
      this.toastrService.error(result[msg] + args[1], result[title], { timeOut: 0, extendedTimeOut: 0, enableHtml: true });
      // Hide the preview element
      args[0].previewElement.hidden = true;
    });
  }

  public onUploadSuccess(args: any) {
    this.loadFiles();

    // allow to guess the bpm of the newly uploaded file
    this.composition.tempoGuessed = false;

    // hide the preview element
    args[0].previewElement.hidden = true;

    // select this file
    this.composition.audioFileName = args[0].name;

    if (this.configService.enableMediaLibrary) {
      // the file has been uploaded to the media library
      this.composition.audioFileInLibrary = true;
    }
  }

  public onQueueComplete(args: any) {
    this.uploading = false;
  }

  public onAddedFile(args: any) {
    this.uploading = true;
  }

  // Filter the existing files
  filterExistingFiles(searchValue?: string) {
    if (!searchValue) {
      this.filteredExistingFiles = this.existingFiles;
      return;
    }

    this.filteredExistingFiles = [];

    for (const file of this.existingFiles) {
      if (file.toLowerCase().indexOf(searchValue.toLowerCase()) !== -1) {
        this.filteredExistingFiles.push(file);
      }
    }
  }

  selectExistingFile(existingFile: string) {
    this.composition.audioFileName = existingFile;

    // the file has been selected from the media library
    this.composition.audioFileInLibrary = true;
  }

  deleteFile(existingFile: string) {
    this.warningDialogService
      .show('designer.timeline.warning-delete-file')
      .pipe(
        map((result) => {
          if (result) {
            this.http
              .post('file/delete?name=' + encodeURIComponent(existingFile) + '&type=AUDIO', undefined)
              .pipe(
                map((response: Response) => {
                  this.loadFiles();
                })
              )
              .subscribe();
          }
        })
      )
      .subscribe();
  }
}

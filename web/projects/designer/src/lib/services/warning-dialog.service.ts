import { Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BsModalService } from 'ngx-bootstrap/modal';
import { Observable } from 'rxjs';
import { map, mergeMap } from 'rxjs/operators';
import { WarningDialogComponent } from '../warning-dialog/warning-dialog.component';

// what a warning says instead of what warnings usually do, as keys of its texts
export interface WarningDialogTexts {
  title?: string;
  ok?: string;
  cancel?: string;

  // filled into the message
  params?: { [name: string]: string };
}

@Injectable({
  providedIn: 'root',
})
export class WarningDialogService {
  constructor(private modalService: BsModalService, private translateService: TranslateService) {}

  // Show a warning dialog and return true, when the user clicked OK
  show(message: string, texts: WarningDialogTexts = {}): Observable<boolean> {
    return this.translateService.get(message, texts.params).pipe(
      map((result) => {
        return result;
      }),
      mergeMap((result) => {
        const fileDialog = this.modalService.show(WarningDialogComponent, { keyboard: false, ignoreBackdropClick: true });
        const content = fileDialog.content as WarningDialogComponent;
        content.message = result;
        content.title = texts.title || content.title;
        content.okLabel = texts.ok || content.okLabel;
        content.cancelLabel = texts.cancel || content.cancelLabel;

        return content.onClose.pipe(
          map((warningResult) => {
            if (warningResult === 1) {
              return true;
            }

            return false;
          })
        );
      })
    );
  }
}

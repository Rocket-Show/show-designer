import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Project } from '../models/project';
import { isSameWork } from '../models/project-state';
import { ConfigService } from './config.service';
import { ProjectDraft, ProjectDraftStoreService } from './project-draft-store.service';
import { ProjectLoadService } from './project-load.service';
import { ProjectService } from './project.service';
import { UndoService } from './undo.service';
import { UuidService } from './uuid.service';
import { WarningDialogService } from './warning-dialog.service';

/**
 * Looks after the changes which are not saved yet. It knows whether there are any, and keeps them in the browser all the
 * while: when the designer has been left without saving (e.g. with a swipe on the touchpad, or because the browser
 * crashed), it offers to go on with them the next time. Nothing is saved on the server without the user, who may only
 * be trying something out on a show which works.
 */
@Injectable({
  providedIn: 'root',
})
export class ProjectDraftService implements OnDestroy {
  // how many projects are kept with their changes, and for how long
  private static readonly maxDrafts = 10;
  private static readonly maxAgeMillis = 30 * 24 * 60 * 60 * 1000;

  // the project which is open, by the key its changes are kept under. None, while the designer is not open.
  private key: string;

  // the state of the project which is saved. None, if it went on from changes kept in the browser.
  private savedState: string;

  // the designer is open
  private open = false;

  // the project has just been opened, its first state is still to come
  private opening = false;

  // go on with the changes kept last, whatever project they belong to: the designer was opened without naming one
  private offerAny = false;

  // the project went on from changes kept in the browser
  private openedFromDraft = false;

  // one after the other, so that a draft which has been dropped is not written after all
  private storing: Promise<unknown> = Promise.resolve();

  private leavingListener = () => {
    // the page goes to the background, from where a phone may drop it without another word
    if (this.key && document.visibilityState === 'hidden') {
      this.undoService.captureChanges();
    }
  };

  constructor(
    private projectService: ProjectService,
    private projectLoadService: ProjectLoadService,
    private undoService: UndoService,
    private configService: ConfigService,
    private warningDialogService: WarningDialogService,
    private translateService: TranslateService,
    private uuidService: UuidService,
    private store: ProjectDraftStoreService,
    private ngZone: NgZone
  ) {
    this.undoService.projectOpened.subscribe(() => this.projectOpened());
    this.undoService.stateChanged.subscribe((state) => this.stateChanged(state));
    this.projectService.projectSaved.subscribe((saved) => this.projectSaved(saved));

    this.ngZone.runOutsideAngular(() => document.addEventListener('visibilitychange', this.leavingListener));
  }

  ngOnDestroy() {
    document.removeEventListener('visibilitychange', this.leavingListener);
  }

  // The designer opens and is about to load its first project. Opened without naming one, it offers the changes kept
  // last, whatever project they belong to. Otherwise only the ones of the project it opens.
  start(offerAny: boolean) {
    this.open = true;
    this.offerAny = offerAny;
  }

  // the designer closes (e.g. for another page of the host): the changes stay in the browser
  stop() {
    if (this.key) {
      this.undoService.captureChanges();
    }

    this.open = false;
    this.key = undefined;
  }

  hasUnsavedChanges(): boolean {
    if (!this.key) {
      return false;
    }

    this.undoService.captureChanges();

    return !this.opening && !isSameWork(this.undoService.state, this.savedState);
  }

  // A project of the server is found again by its id, or by its name on a host which has no ids. Each one never saved is
  // on its own.
  private getKey(project: Project): string {
    if (project.id) {
      return 'id:' + project.id;
    }

    if (!this.configService.loginAvailable && project.name) {
      return 'name:' + project.name;
    }

    return 'new:' + this.uuidService.getUuid();
  }

  private projectOpened() {
    if (!this.open) {
      return;
    }

    if (this.key) {
      // the user has let go of the changes of the project which was open before
      this.drop(this.key);
    }

    this.key = this.getKey(this.projectService.project);
    this.opening = true;
    this.openedFromDraft = false;
    this.offer(this.offerAny);
    this.offerAny = false;
  }

  private stateChanged(state: string) {
    if (!this.key) {
      return;
    }

    if (this.opening) {
      this.opening = false;
      this.savedState = this.openedFromDraft ? undefined : state;
      return;
    }

    if (isSameWork(state, this.savedState)) {
      this.drop(this.key);
    } else {
      this.keep();
    }
  }

  private projectSaved(saved: { uuid: string; state: string }) {
    // (another project may have been opened while it was saved)
    if (!this.key || this.projectService.project.uuid !== saved.uuid) {
      return;
    }

    // saved for the first time, the project has an id from now on
    this.drop(this.key);
    this.key = this.getKey(this.projectService.project);
    this.savedState = saved.state;

    if (this.hasUnsavedChanges()) {
      // the user went on working while it was saved
      this.keep();
    } else {
      this.drop(this.key);
    }
  }

  // a browser which keeps nothing (e.g. in a private window) is no reason to bother the user
  private storeNext(action: () => Promise<unknown>) {
    this.storing = this.storing.then(action).catch(() => {});
  }

  private keep() {
    const project = this.projectService.project;
    const draft: ProjectDraft = {
      key: this.key,
      name: project.name,
      changedAtMillis: Date.now(),
      project: JSON.stringify(project),
    };

    this.storeNext(() => this.store.put(draft));
  }

  private drop(key: string) {
    this.storeNext(() => this.store.delete(key));
  }

  // the changes kept in the browser, the latest first
  private async getDrafts(): Promise<ProjectDraft[]> {
    await this.storing;

    const drafts = (await this.store.getAll()).sort((draft1, draft2) => draft2.changedAtMillis - draft1.changedAtMillis);
    const oldest = Date.now() - ProjectDraftService.maxAgeMillis;

    return drafts.filter((draft, index) => {
      if (index < ProjectDraftService.maxDrafts && draft.changedAtMillis > oldest) {
        return true;
      }

      this.drop(draft.key);
      return false;
    });
  }

  // offer to go on with the changes kept of the project which has just been opened, or with the latest ones of any
  private async offer(any: boolean) {
    const key = this.key;
    let draft: ProjectDraft;
    let project: Project;

    try {
      draft = (await this.getDrafts()).find((candidate) => any || candidate.key === key);
      project = draft && new Project(JSON.parse(draft.project));
    } catch {
      return;
    }

    // (a newer version of the designer may have been open at this address before)
    if (!project || project.version > this.projectService.currentProjectVersion || this.key !== key) {
      return;
    }

    this.ngZone.run(() => {
      this.warningDialogService
        .show(draft.name ? 'designer.project.draft' : 'designer.project.draft-unnamed', {
          title: 'designer.project.draft-title',
          ok: 'designer.project.draft-restore',
          cancel: 'designer.project.draft-discard',
          params: { name: draft.name, date: this.formatDate(draft.changedAtMillis) },
        })
        .subscribe((restore) => {
          if (restore) {
            this.restore(draft, project);
          } else {
            this.drop(draft.key);
          }
        });
    });
  }

  private formatDate(millis: number): string {
    return new Date(millis).toLocaleString(this.translateService.currentLang || undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  private restore(draft: ProjectDraft, project: Project) {
    // the project opened so far has not been touched, there is nothing of it to be dropped or offered
    this.key = undefined;
    this.open = false;
    this.projectLoadService.openDraft(project);
    this.open = true;

    this.key = draft.key;
    this.opening = true;
    this.openedFromDraft = true;
  }
}

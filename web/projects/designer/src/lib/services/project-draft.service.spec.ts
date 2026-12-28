import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Project } from '../models/project';
import { getProjectState } from '../models/project-state';
import { ConfigService } from './config.service';
import { ProjectDraft, ProjectDraftStoreService } from './project-draft-store.service';
import { ProjectDraftService } from './project-draft.service';
import { ProjectLoadService } from './project-load.service';
import { ProjectService } from './project.service';
import { UndoService } from './undo.service';
import { WarningDialogService } from './warning-dialog.service';

// The changes which are not saved: whether there are any, keeping them in the browser, and offering them the next time
describe('ProjectDraftService', () => {
  let service: ProjectDraftService;
  let undoService: UndoService;
  let configService: ConfigService;
  let projectService: any;
  let store: any;
  let drafts: Map<string, ProjectDraft>;
  let dialogs: { message: string; texts: any; answer: Subject<boolean> }[];

  beforeEach(() => {
    projectService = {
      project: undefined,
      currentProjectVersion: 11,
      projectChanged: new Subject<void>(),
      projectSaved: new Subject<{ uuid: string; state: string }>(),
    };
    drafts = new Map();
    store = {
      getAll: jasmine.createSpy('getAll').and.callFake(async () => Array.from(drafts.values())),
      put: jasmine.createSpy('put').and.callFake(async (draft: ProjectDraft) => drafts.set(draft.key, draft)),
      delete: jasmine.createSpy('delete').and.callFake(async (key: string) => drafts.delete(key)),
    };
    dialogs = [];

    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ProjectService, useValue: projectService },
        { provide: ProjectLoadService, useValue: { restoreProject: opened, openDraft: opened } },
        { provide: ProjectDraftStoreService, useValue: store },
        {
          provide: WarningDialogService,
          useValue: {
            show: (message: string, texts: any) => {
              const answer = new Subject<boolean>();
              dialogs.push({ message, texts, answer });
              return answer;
            },
          },
        },
      ],
    });

    configService = TestBed.inject(ConfigService);
    configService.loginAvailable = true;
    undoService = TestBed.inject(UndoService);
    service = TestBed.inject(ProjectDraftService);
  });

  afterEach(() => {
    undoService.ngOnDestroy();
    service.ngOnDestroy();
  });

  // a project has been loaded, created, imported or put back
  function opened(project: Project) {
    projectService.project = project;
    projectService.projectChanged.next();
  }

  // open a project like the user does, and let it come to a rest
  async function open(data: any = { uuid: 'show', name: 'Rock', id: 5 }) {
    opened(new Project({ version: 11, ...data }));
    undoService.captureChanges();
    await settled();
  }

  // what is stored and offered runs behind
  async function settled() {
    for (let turn = 0; turn < 20; turn++) {
      await Promise.resolve();
    }
  }

  async function change(masterDimmerValue: number) {
    projectService.project.masterDimmerValue = masterDimmerValue;
    undoService.captureChanges();
    await settled();
  }

  function save() {
    projectService.projectSaved.next({ uuid: projectService.project.uuid, state: getProjectState(projectService.project) });
  }

  function keepDraft(draft: { key: string; name?: string; changedAtMillis?: number }, project: any = {}) {
    drafts.set(draft.key, {
      changedAtMillis: Date.now(),
      project: JSON.stringify({ version: 11, uuid: 'show', masterDimmerValue: 0.3, ...project }),
      ...draft,
    });
  }

  describe('noticing the changes', () => {
    it('finds none in a project which has just been opened, nor before', async () => {
      expect(service.hasUnsavedChanges()).toBe(false);

      service.start(false);
      expect(service.hasUnsavedChanges()).toBe(false);

      await open();
      expect(service.hasUnsavedChanges()).toBe(false);
      expect(drafts.size).toBe(0);
    });

    it('finds the ones made right now, and none once they are undone', async () => {
      service.start(false);
      await open();

      projectService.project.masterDimmerValue = 0.5;
      expect(service.hasUnsavedChanges()).toBe(true);
      await settled();
      expect(drafts.size).toBe(1);

      undoService.undo();
      expect(service.hasUnsavedChanges()).toBe(false);
      await settled();
      expect(drafts.size).toBe(0);
    });

    it('finds none in what the user looks at', async () => {
      service.start(false);
      await open({ uuid: 'show', id: 5, scenes: [{ uuid: 'verse' }] });

      projectService.project.selectedSceneUuids = ['verse'];
      projectService.project.scenes[0].expanded = false;

      expect(service.hasUnsavedChanges()).toBe(false);
    });

    it('finds none after a save, unless the user went on working meanwhile', async () => {
      service.start(false);
      await open();
      await change(0.5);

      save();
      expect(service.hasUnsavedChanges()).toBe(false);
      await settled();
      expect(drafts.size).toBe(0);

      await change(0.6);
      const state = getProjectState(projectService.project);
      projectService.project.masterDimmerValue = 0.7;
      projectService.projectSaved.next({ uuid: 'show', state });
      expect(service.hasUnsavedChanges()).toBe(true);
      await settled();
      expect(JSON.parse(drafts.get('id:5').project).masterDimmerValue).toBe(0.7);
    });

    it('leaves a project alone, when another one has been saved', async () => {
      service.start(false);
      await open();
      await change(0.5);

      projectService.projectSaved.next({ uuid: 'another', state: getProjectState(projectService.project) });

      expect(service.hasUnsavedChanges()).toBe(true);
    });
  });

  describe('keeping the changes in the browser', () => {
    it('keeps the whole project, with what tells which one it is', async () => {
      service.start(false);
      await open({ uuid: 'show', name: 'Rock', id: 5, shareToken: 'token' });
      await change(0.5);

      const draft = drafts.get('id:5');
      expect(draft.name).toBe('Rock');
      expect(Date.now() - draft.changedAtMillis).toBeLessThan(5000);
      expect(JSON.parse(draft.project)).toEqual(jasmine.objectContaining({ id: 5, shareToken: 'token', masterDimmerValue: 0.5 }));
    });

    it('keeps each project never saved on its own, until it is saved', async () => {
      service.start(false);
      await open({ uuid: 'template' });
      await change(0.5);
      const [key] = drafts.keys();
      expect(key).toMatch(/^new:.+/);

      projectService.project.id = 12;
      save();
      await settled();
      expect(drafts.size).toBe(0);

      await change(0.6);
      expect(Array.from(drafts.keys())).toEqual(['id:12']);
    });

    it('tells the projects apart by their names, where they have no ids (on a Rocket Show device)', async () => {
      configService.loginAvailable = false;
      service.start(false);
      await open({ uuid: 'show', name: 'Rock' });
      await change(0.5);

      expect(Array.from(drafts.keys())).toEqual(['name:Rock']);
    });

    it('drops them once the user has let go of them for another project', async () => {
      service.start(false);
      await open();
      await change(0.5);

      await open({ uuid: 'jazz', name: 'Jazz', id: 6 });

      expect(drafts.size).toBe(0);
      expect(dialogs.length).toBe(0);
    });

    it('keeps them when the designer closes, and looks after nothing until it opens again', async () => {
      service.start(false);
      await open();
      projectService.project.masterDimmerValue = 0.5;

      service.stop();
      await settled();
      expect(Array.from(drafts.keys())).toEqual(['id:5']);
      expect(service.hasUnsavedChanges()).toBe(false);

      await open({ uuid: 'jazz', id: 6 });
      await change(0.8);
      save();
      service.stop();
      await settled();
      expect(Array.from(drafts.keys())).toEqual(['id:5']);
    });

    it('keeps the ones made just before the page goes to the background', async () => {
      service.start(false);
      await open();
      projectService.project.masterDimmerValue = 0.5;

      document.dispatchEvent(new Event('visibilitychange'));
      await settled();
      expect(drafts.size).toBe(0);

      spyOnProperty(document, 'visibilityState').and.returnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await settled();
      expect(drafts.size).toBe(1);
    });

    it('goes on without a word, when the browser keeps nothing', async () => {
      store.put.and.rejectWith(new Error('full'));
      store.getAll.and.rejectWith(new Error('not allowed'));
      service.start(true);

      await open();
      await change(0.5);

      expect(service.hasUnsavedChanges()).toBe(true);
      expect(dialogs.length).toBe(0);
    });
  });

  describe('offering the changes kept', () => {
    it('offers the ones of the project which is opened, and goes on with them', async () => {
      keepDraft({ key: 'id:5', name: 'Rock' }, { id: 5, name: 'Rock' });
      keepDraft({ key: 'id:6', name: 'Jazz' });
      service.start(false);
      await open();

      expect(dialogs.length).toBe(1);
      expect(dialogs[0].message).toBe('designer.project.draft');
      expect(dialogs[0].texts.ok).toBe('designer.project.draft-restore');
      expect(dialogs[0].texts.params.name).toBe('Rock');
      expect(dialogs[0].texts.params.date).toContain(String(new Date().getFullYear()));

      dialogs[0].answer.next(true);
      expect(projectService.project.id).toBe(5);
      expect(projectService.project.masterDimmerValue).toBe(0.3);

      // they are not saved yet, and are kept until then
      expect(service.hasUnsavedChanges()).toBe(true);
      await settled();
      expect(Array.from(drafts.keys())).toEqual(['id:5', 'id:6']);

      save();
      expect(service.hasUnsavedChanges()).toBe(false);
      await settled();
      expect(Array.from(drafts.keys())).toEqual(['id:6']);
    });

    it('drops them, when the user does not want them', async () => {
      keepDraft({ key: 'id:5', name: 'Rock' });
      service.start(false);
      await open();

      dialogs[0].answer.next(false);
      await settled();

      expect(projectService.project.masterDimmerValue).toBe(1);
      expect(drafts.size).toBe(0);
    });

    it('offers the latest ones of any project, when the designer is opened without naming one, but only once', async () => {
      const now = Date.now();
      keepDraft({ key: 'id:6', name: 'Jazz', changedAtMillis: now - 5000 });
      keepDraft({ key: 'new:a', changedAtMillis: now - 1000 });
      service.start(true);
      await open();

      expect(dialogs.map((dialog) => dialog.message)).toEqual(['designer.project.draft-unnamed']);

      dialogs[0].answer.next(true);
      undoService.captureChanges();
      await change(0.4);
      expect(JSON.parse(drafts.get('new:a').project).masterDimmerValue).toBe(0.4);

      await open({ uuid: 'template' });
      expect(dialogs.length).toBe(1);
    });

    it('offers the ones of a project picked later on', async () => {
      keepDraft({ key: 'id:6', name: 'Jazz' });
      service.start(false);
      await open();
      expect(dialogs.length).toBe(0);

      await open({ uuid: 'jazz', name: 'Jazz', id: 6 });
      expect(dialogs.length).toBe(1);
    });

    it('leaves out the ones it can not read', async () => {
      keepDraft({ key: 'id:5' }, { version: 12 });
      service.start(false);
      await open();
      expect(dialogs.length).toBe(0);

      drafts.set('id:5', { key: 'id:5', changedAtMillis: Date.now(), project: 'no json' });
      await open();
      expect(dialogs.length).toBe(0);
    });

    it('lets go of the old ones and of too many of them', async () => {
      const day = 24 * 60 * 60 * 1000;
      keepDraft({ key: 'old', changedAtMillis: Date.now() - 31 * day });
      for (let index = 0; index < 12; index++) {
        keepDraft({ key: 'new:' + index, changedAtMillis: Date.now() - index * day });
      }

      service.start(false);
      await open();

      expect(Array.from(drafts.keys())).toEqual(Array.from({ length: 10 }, (_, index) => 'new:' + index));
    });
  });
});

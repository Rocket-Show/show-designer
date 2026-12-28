import { TestBed } from '@angular/core/testing';

import { ConfigService } from './config.service';
import { ProjectDraft, ProjectDraftStoreService } from './project-draft-store.service';

// The drafts in the database of the browser
describe('ProjectDraftStoreService', () => {
  const prefix = 'spec-';
  let store: ProjectDraftStoreService;

  function draft(key: string, name: string): ProjectDraft {
    return { key, name, changedAtMillis: 1000, project: '{}' };
  }

  beforeEach(() => {
    TestBed.inject(ConfigService).autoLoadKeyPrefix = prefix;
    store = TestBed.inject(ProjectDraftStoreService);
  });

  afterEach(async () => {
    (store as any).close();
    await new Promise((resolve) => {
      const request = indexedDB.deleteDatabase(prefix + 'designer');
      request.onsuccess = resolve;
      request.onerror = resolve;
    });
  });

  // the error of what fails, nothing if it does not
  function errorOf(action: Promise<unknown>): Promise<Error> {
    return action.then(
      () => undefined,
      (error) => error
    );
  }

  it('keeps one draft for each project, until it is deleted', async () => {
    expect(await store.getAll()).toEqual([]);

    await store.put(draft('id:5', 'Rock'));
    await store.put(draft('id:6', 'Jazz'));
    await store.put(draft('id:5', 'Rock night'));
    expect((await store.getAll()).map((kept) => kept.name)).toEqual(['Rock night', 'Jazz']);

    await store.delete('id:5');
    expect((await store.getAll()).map((kept) => kept.name)).toEqual(['Jazz']);
  });

  it('keeps the drafts of each host at an address on their own', async () => {
    await store.put(draft('id:5', 'Rock'));

    const other = new ProjectDraftStoreService({ autoLoadKeyPrefix: prefix + 'other-' } as ConfigService);
    expect(await other.getAll()).toEqual([]);

    (other as any).close();
    indexedDB.deleteDatabase(prefix + 'other-designer');
  });

  it('connects anew after the browser has dropped the connection', async () => {
    await store.put(draft('id:5', 'Rock'));
    (await (store as any).database).close();

    expect(await errorOf(store.getAll())).toBeDefined();
    expect((await store.getAll()).length).toBe(1);
  });

  it('says so, when the browser keeps nothing', async () => {
    spyOn(indexedDB, 'open').and.throwError('not allowed');

    expect((await errorOf(store.getAll())).message).toBe('not allowed');
  });
});

import { Injectable } from '@angular/core';
import { ConfigService } from './config.service';

// the changes of a project which were not saved, as the browser keeps them
export interface ProjectDraft {
  // which project they belong to (see ProjectDraftService.getKey)
  key: string;

  // the name of the project, if it has one already
  name?: string;

  // when the project was changed last
  changedAtMillis: number;

  // the whole project as JSON
  project: string;
}

/**
 * Keeps the drafts of the projects in the database of the browser. The local storage would not do: a project with a lot
 * of fixture profiles in it weighs a few megabytes, which is about all the local storage holds.
 */
@Injectable({
  providedIn: 'root',
})
export class ProjectDraftStoreService {
  private static readonly storeName = 'drafts';

  private database: Promise<IDBDatabase>;

  constructor(private configService: ConfigService) {}

  getAll(): Promise<ProjectDraft[]> {
    return this.run('readonly', (store) => store.getAll());
  }

  put(draft: ProjectDraft): Promise<unknown> {
    return this.run('readwrite', (store) => store.put(draft));
  }

  delete(key: string): Promise<unknown> {
    return this.run('readwrite', (store) => store.delete(key));
  }

  private open(): Promise<IDBDatabase> {
    if (!this.database) {
      this.database = new Promise((resolve, reject) => {
        // two hosts at one address each have their own, like the project they open again (see ConfigService)
        const request = indexedDB.open(this.configService.autoLoadKeyPrefix + 'designer', 1);

        request.onupgradeneeded = () => request.result.createObjectStore(ProjectDraftStoreService.storeName, { keyPath: 'key' });
        request.onsuccess = () => {
          // a newer version of the designer in another tab is not held up
          request.result.onversionchange = () => this.close();
          resolve(request.result);
        };
        request.onerror = () => reject(request.error);
      });
    }

    return this.database;
  }

  private close() {
    this.database?.then((database) => database.close()).catch(() => {});
    this.database = undefined;
  }

  private async run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    try {
      const database = await this.open();

      return await new Promise<T>((resolve, reject) => {
        const transaction = database.transaction(ProjectDraftStoreService.storeName, mode);
        const request = action(transaction.objectStore(ProjectDraftStoreService.storeName));

        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
      });
    } catch (error) {
      // the browser may have dropped the connection (Safari does so in the background) -> connect anew the next time
      this.close();
      throw error;
    }
  }
}

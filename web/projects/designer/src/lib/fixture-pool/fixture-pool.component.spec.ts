import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BsModalRef, BsModalService } from 'ngx-bootstrap/modal';
import { PopoverModule } from 'ngx-bootstrap/popover';
import { ToastrModule, ToastrService } from 'ngx-toastr';
import { Subject } from 'rxjs';

import { profiles } from '../../../conformance/index';
import { Fixture } from '../models/fixture';
import { FixtureMode } from '../models/fixture-mode';
import { FixtureProfile } from '../models/fixture-profile';

import { Preset } from '../models/preset';
import { Project } from '../models/project';
import { InlineEditComponent } from '../inline-edit/inline-edit.component';
import { ConfigService } from '../services/config.service';
import { FixtureOrderService } from '../services/fixture-order.service';
import { FixtureExchangeService } from '../services/fixture-exchange.service';
import { FixtureService } from '../services/fixture.service';
import { LivePreviewService } from '../services/live-preview.service';
import { PresetService } from '../services/preset.service';
import { ProjectService } from '../services/project.service';
import { TreeComponent, TreeNode } from '../tree/tree.component';
import { FixturePoolCreateFromFileComponent } from './fixture-pool-create-from-file/fixture-pool-create-from-file.component';
import { FixturePoolEditUniversesComponent } from './fixture-pool-edit-universes/fixture-pool-edit-universes.component';
import { FixturePoolComponent } from './fixture-pool.component';
import { FixtureVersionBadgesComponent } from '../fixture-library/fixture-version-badges/fixture-version-badges.component';
import { FixtureVersionsComponent } from '../fixture-library/fixture-versions/fixture-versions.component';
import { FixtureVoteComponent } from '../fixture-library/fixture-vote/fixture-vote.component';
import { FixtureAiComponent } from '../fixture-library/fixture-ai/fixture-ai.component';
import { FixtureOfferComponent } from '../fixture-library/fixture-offer/fixture-offer.component';
import { FixtureMaintenanceConfirmComponent } from '../fixture-library/fixture-maintenance-confirm/fixture-maintenance-confirm.component';
import { FixtureLibraryService } from '../services/fixture-library.service';
import { UserService } from '../services/user.service';

// The fixture pool patches the fixtures of the project: which profiles they are, in which
// folder, universe, mode and on which channels. It works on a copy, the project only takes
// it on OK. The rig: two pars in the front folder and a pixel bar on the stage universe, a
// moving head and a second pixel bar (in another mode) on the floor.
describe('FixturePoolComponent', () => {
  let fixture: ComponentFixture<FixturePoolComponent>;
  let pool: FixturePoolComponent;
  let project: Project;
  let http: HttpTestingController;
  let config: ConfigService;
  let fixtureService: FixtureService;
  let hide: jasmine.Spy;
  let show: jasmine.Spy;
  let previewLive: jasmine.Spy;
  let error: jasmine.Spy;
  let success: jasmine.Spy;
  let dialog: { onClose: Subject<any> };
  let modalsCount: number;
  let closed: number[];

  // the library as the search lists it: only the metadata of a profile
  const library = [
    { uuid: 'test/rgb-par', name: 'RGB par', manufacturerName: 'Test', categories: ['Color Changer'] },
    { uuid: 'chauvet-dj/colorband-pix', name: 'COLORband PiX', manufacturerName: 'Chauvet DJ', categories: ['Pixel Bar'] },
    { uuid: 'test/rgb', name: 'RGB par without dimmer', manufacturerName: 'Test', categories: ['Color Changer'] },
    { uuid: 'test/moving-head', name: 'Moving head', manufacturerName: 'Test', categories: ['Moving Head'] },
  ];

  function profile(name: string): any {
    return { ...JSON.parse(JSON.stringify(profiles[name])), uuid: name };
  }

  beforeEach(() => {
    hide = jasmine.createSpy('hide');
    modalsCount = 1;
    dialog = { onClose: new Subject() };
    show = jasmine.createSpy('show').and.callFake(() => ({ content: dialog }));

    TestBed.configureTestingModule({
      declarations: [
        FixturePoolComponent,
        TreeComponent,
        InlineEditComponent,
        FixtureVersionBadgesComponent,
        FixtureVersionsComponent,
        FixtureVoteComponent,
      ],
      imports: [FormsModule, TranslateModule.forRoot(), ToastrModule.forRoot(), PopoverModule.forRoot()],

      providers: [
        { provide: BsModalRef, useValue: { hide } },
        { provide: BsModalService, useValue: { show, getModalsCount: () => modalsCount } },
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideNoopAnimations(),
      ],
    });

    project = new Project({
      fixtureProfiles: [profile('test/rgb-par'), profile('chauvet-dj/colorband-pix'), profile('test/moving-head')],
      fixtures: [
        { uuid: 'par-1', name: 'Par 1', profileUuid: 'test/rgb-par', modeShortName: '6ch', dmxUniverseUuid: 'stage', dmxFirstChannel: 0 },
        { uuid: 'par-2', name: 'Par 2', profileUuid: 'test/rgb-par', modeShortName: '6ch', dmxUniverseUuid: 'stage', dmxFirstChannel: 6 },
        // two pixels of three channels
        {
          uuid: 'bar',
          name: 'Bar',
          profileUuid: 'chauvet-dj/colorband-pix',
          modeShortName: '6ch',
          dmxUniverseUuid: 'stage',
          dmxFirstChannel: 12,
        },
        { uuid: 'head', name: 'Head', profileUuid: 'test/moving-head', modeShortName: '6ch', dmxUniverseUuid: 'floor', dmxFirstChannel: 0 },
        // the whole bar on three channels
        {
          uuid: 'bar-2',
          name: 'Bar 2',
          profileUuid: 'chauvet-dj/colorband-pix',
          modeShortName: '3ch',
          dmxUniverseUuid: 'floor',
          dmxFirstChannel: 6,
        },
      ],
      fixtureFolders: [{ uuid: 'front', name: 'Front', sortIndex: 0 }],
      presetFixtures: [
        { fixtureUuid: 'par-1', folderUuid: 'front', sortIndex: 0 },
        { fixtureUuid: 'par-2', folderUuid: 'front', sortIndex: 1 },
        { fixtureUuid: 'bar', pixelKey: '1/2', sortIndex: 1 },
        { fixtureUuid: 'bar', pixelKey: '2/2', sortIndex: 2 },
        { fixtureUuid: 'head', sortIndex: 3 },
        { fixtureUuid: 'bar-2', sortIndex: 4 },
      ],
      presets: [{ uuid: 'warm', name: 'Warm', fixtures: [{ fixtureUuid: 'par-2' }, { fixtureUuid: 'bar', pixelKey: '1/2' }] }],
    });
    TestBed.inject(ProjectService).project = project;

    config = TestBed.inject(ConfigService);
    config.universes = [
      { uuid: 'stage', name: 'Stage' },
      { uuid: 'floor', name: 'Floor' },
    ];

    fixtureService = TestBed.inject(FixtureService);
    fixtureService.updateCachedFixtures();
    http = TestBed.inject(HttpTestingController);
    previewLive = spyOn(TestBed.inject(LivePreviewService), 'previewLive');
    error = spyOn(TestBed.inject(ToastrService), 'error');
    success = spyOn(TestBed.inject(ToastrService), 'success');
    closed = [];
  });

  afterEach(() => {
    http.verify();
    FixturePoolComponent.offerEnabled = false;
  });

  async function open(searchProfiles: any[] = library) {
    fixture = TestBed.createComponent(FixturePoolComponent);
    pool = fixture.componentInstance;
    pool.onClose.subscribe((result) => closed.push(result));

    // the channel map lays out 20 channels on a row
    fixture.nativeElement.style.display = 'block';
    fixture.nativeElement.style.width = '560px';

    fixture.detectChanges();
    http.expectOne('fixtures').flush(searchProfiles);
    await update();
  }

  async function update() {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const element = (): HTMLElement => fixture.nativeElement;
  const treeRows = (): HTMLElement[] => Array.from(element().querySelectorAll('.tree-node'));
  // the name on a row of the tree: of its fixture (the row tells its channels as well), or of its folder
  const treeName = (row: HTMLElement): string => (row.querySelector('.fixture-name') ?? row).textContent.trim();
  const treeNames = (): string[] => treeRows().map(treeName);
  const treeRow = (name: string): HTMLElement => treeRows().find((row) => treeName(row) === name);
  const profileRows = (): string[] =>
    Array.from(element().querySelectorAll('.list-group-flush > .list-group-item:not(.add-profile-row)')).map((row: HTMLElement) =>
      row.textContent.replace(/\s+/g, ' ').trim()
    );
  const selects = (): HTMLSelectElement[] => Array.from(element().querySelectorAll('select'));
  const folderButtons = (): HTMLElement[] => Array.from(element().querySelectorAll('.fixtures-card .card-header a'));
  const poolFixture = (uuid: string) => pool.fixturePool.find((candidate) => candidate.uuid === uuid);
  const rows = () =>
    project.presetFixtures.map((presetFixture) => [
      presetFixture.fixtureUuid + (presetFixture.pixelKey ? ' ' + presetFixture.pixelKey : ''),
      presetFixture.folderUuid,
      presetFixture.sortIndex,
    ]);

  async function choose(select: HTMLSelectElement, text: string) {
    select.value = Array.from(select.options).find((option) => option.textContent.trim().startsWith(text)).value;
    select.dispatchEvent(new Event('change'));
    await update();
  }

  async function type(input: HTMLInputElement, value: string) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await update();
  }

  async function click(target: HTMLElement) {
    target.click();
    await update();
  }

  // the channels of the map which are taken, by the first channel of each run
  function occupied(): string[] {
    const runs: string[] = [];
    let start = -1;

    pool.dmxChannels.forEach((channel, index) => {
      if (channel.occupied && start < 0) {
        start = index;
      }
      if (start >= 0 && (!channel.occupied || channel.end)) {
        runs.push(start + '-' + (channel.occupied ? index : index - 1));
        start = -1;
      }
    });

    return runs;
  }

  function flags(name: 'selected' | 'overlapped'): number[] {
    return pool.dmxChannels.map((channel, index) => (channel[name] ? index : -1)).filter((index) => index >= 0);
  }

  describe('the fixture tree', () => {
    it('shows the fixtures of the project in the folders of the fixture panel, a bar with its pixels on one row', async () => {
      await open();

      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Bar', 'Head', 'Bar 2']);
      expect(treeRow('Par 1').querySelector('.tree-icon').classList).toContain('icon-color-changer');
      expect(treeRow('Front').querySelector('.tree-icon').classList).toContain('fa-folder-open-o');
    });

    it('puts a fixture which has no row in the fixture panel last', async () => {
      project.fixtures.push(new Fixture({ ...project.fixtures[0], uuid: 'spare', name: 'Spare', dmxFirstChannel: 30 }));

      await open();

      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Bar', 'Head', 'Bar 2', 'Spare']);
    });

    it('edits the first fixture of the first universe, and marks it', async () => {
      await open();

      expect(pool.selectedFixture.uuid).toBe('par-1');
      expect(treeRow('Par 1').classList).toContain('selected');
      expect(treeRow('Par 1').classList).toContain('focused');
      expect((element().querySelector('#fixtureName') as HTMLInputElement).value).toBe('Par 1');
    });

    it('edits the fixture clicked in the tree', async () => {
      await open();

      await click(treeRow('Bar'));

      expect(pool.selectedFixture.uuid).toBe('bar');
      expect(treeRow('Bar').classList).toContain('selected');
      expect(treeRow('Par 1').classList).not.toContain('selected');
      expect(selects()[1].selectedOptions[0].textContent).toContain('6-channel');
    });

    it('keeps several rows selected to drag them together', async () => {
      await open();

      await click(treeRow('Par 1'));
      treeRow('Bar').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
      await update();

      expect(treeRow('Par 1').classList).toContain('selected');
      expect(treeRow('Bar').classList).toContain('selected');

      // also when the tree is built again
      await click(folderButtons()[2]);

      expect(treeRow('Par 1').classList).toContain('selected');
      expect(treeRow('Bar').classList).toContain('selected');
    });

    it('lets nothing go into a fixture, and no folder into its own content', async () => {
      await open();

      const front = pool.treeNodes[0];
      const bar = pool.treeNodes[1];

      expect(pool.allowDrop([front.children[0]], bar, 'inside')).toBe(false);
      expect(pool.allowDrop([front.children[0]], bar, 'after')).toBe(true);
      expect(pool.allowDrop([bar], front, 'inside')).toBe(true);
      expect(pool.allowDrop([front], front.children[1], 'before')).toBe(false);
      expect(pool.allowDrop([front], bar, 'before')).toBe(true);
    });
  });

  describe('the universes', () => {
    it('dims the fixtures which are not in the universe shown, and shows the universe of a fixture clicked', async () => {
      await open();

      expect(selects()[0].selectedOptions[0].textContent.trim()).toBe('Stage');
      expect(treeRow('Head').classList).toContain('inactive-list-item');
      expect(treeRow('Bar 2').classList).toContain('inactive-list-item');
      expect(treeRow('Par 1').classList).not.toContain('inactive-list-item');

      await click(treeRow('Head'));

      expect(pool.selectedUniverse.uuid).toBe('floor');
      expect(selects()[0].selectedOptions[0].textContent.trim()).toBe('Floor');
      expect(treeRow('Par 1').classList).toContain('inactive-list-item');
      expect(treeRow('Head').classList).not.toContain('inactive-list-item');
      expect(occupied()).toEqual(['0-5', '6-8']);
    });

    it('edits the first fixture of a universe chosen, unless the one edited is in it', async () => {
      await open();

      await choose(selects()[0], 'Floor');

      expect(pool.selectedFixture.uuid).toBe('head');
      expect(occupied()).toEqual(['0-5', '6-8']);

      pool.selectUniverse(pool.universes[1]);

      expect(pool.selectedFixture.uuid).toBe('head');
    });

    it('shows all fixtures together, when there are no universes', async () => {
      config.universes = [];
      await open();

      expect(selects()[0].disabled).toBe(true);
      expect(pool.currentUniverseFixtures.length).toBe(5);
      expect(treeRows().some((row) => row.classList.contains('inactive-list-item'))).toBe(false);
      expect(pool.selectedFixture.uuid).toBe('par-1');
      expect(element().querySelector('.input-group-append')).toBeNull();
    });

    it('brings a first universe along, where the user names the universes', async () => {
      config.universes = [];
      config.freeUniverseEdit = true;
      await open();

      expect(pool.universes.map((universe) => universe.name)).toEqual(['Universe 1']);
      expect(pool.selectedUniverse).toBe(pool.universes[0]);
      expect(element().querySelector('.input-group-append button')).not.toBeNull();

      pool.ok();

      // the designer keeps them, as nobody else has a list of them
      expect(config.universes).toBe(pool.universes);
      expect(TestBed.inject(ProjectService).project.universes).toBe(pool.universes);
    });

    it('opens the universes to be edited on a copy, and takes the ones edited', async () => {
      config.freeUniverseEdit = true;
      await open();

      await click(element().querySelector('.input-group-append button'));

      expect(show).toHaveBeenCalled();
      expect(show.calls.mostRecent().args[0]).toBe(FixturePoolEditUniversesComponent);

      const handedOver = show.calls.mostRecent().args[1].initialState.universes;
      expect(handedOver).toEqual(pool.universes);
      expect(handedOver[0]).not.toBe(pool.universes[0]);

      // renamed the stage, removed the floor and added the back
      dialog.onClose.next([
        { uuid: 'stage', name: 'Main stage' },
        { uuid: 'back', name: 'Back' },
      ]);
      await update();

      expect(pool.selectedUniverse.name).toBe('Main stage');
      expect(selects()[0].selectedOptions[0].textContent.trim()).toBe('Main stage');
      // the fixtures of the floor are in no universe anymore
      expect(poolFixture('head').dmxUniverseUuid).toBeUndefined();
      expect(poolFixture('bar-2').dmxUniverseUuid).toBeUndefined();
      expect(poolFixture('par-1').dmxUniverseUuid).toBe('stage');
      // the project only takes them on OK
      expect(project.fixtures[3].dmxUniverseUuid).toBe('floor');
    });

    it('shows the first universe left, when the one shown was removed', async () => {
      config.freeUniverseEdit = true;
      await open();
      await click(treeRow('Head'));

      pool.openEditUniverses();
      dialog.onClose.next([{ uuid: 'stage', name: 'Stage' }]);
      await update();

      expect(pool.selectedUniverse.uuid).toBe('stage');
      expect(pool.selectedFixture.uuid).toBe('par-1');
    });

    it('keeps the universes, when their editing is cancelled', async () => {
      config.freeUniverseEdit = true;
      await open();
      const universes = pool.universes;

      pool.openEditUniverses();
      dialog.onClose.next(undefined);

      expect(pool.universes).toBe(universes);
      expect(poolFixture('head').dmxUniverseUuid).toBe('floor');
    });
  });

  describe('the profiles', () => {
    it('lists the profiles of the library in their order, while it shows a spinner until they are there', async () => {
      fixture = TestBed.createComponent(FixturePoolComponent);
      pool = fixture.componentInstance;
      fixture.detectChanges();

      expect(element().querySelector('.list-group-flush .fa-spinner')).not.toBeNull();

      http.expectOne('fixtures').flush(library);
      await update();

      expect(element().querySelector('.list-group-flush .fa-spinner')).toBeNull();
      expect(profileRows()).toEqual([
        'Chauvet DJ - COLORband PiX',
        'Test - Moving head',
        'Test - RGB par without dimmer',
        'Test - RGB par',
      ]);
      expect(element().querySelector('.list-group-flush .icon-pixel-bar')).not.toBeNull();
    });

    it('finds the profiles which match all words searched for, in their name, manufacturer or key', async () => {
      await open();
      const search: HTMLInputElement = element().querySelector('#searchSet');

      await type(search, 'test  rgb');

      expect(profileRows()).toEqual(['Test - RGB par without dimmer', 'Test - RGB par']);

      await type(search, 'chauvet-dj/');

      expect(profileRows()).toEqual(['Chauvet DJ - COLORband PiX']);

      await type(search, 'MOVING');

      expect(profileRows()).toEqual(['Test - Moving head']);

      await type(search, '');

      expect(profileRows().length).toBe(4);
    });

    it('shows the first matches of a wide search and says how many more there are', async () => {
      const many = [];
      for (let i = 0; i < 60; i++) {
        many.push({ uuid: 'maker/par-' + (100 + i), name: 'Par ' + i, manufacturerName: 'Maker', categories: [] });
      }

      await open(many);

      expect(pool.filteredProfiles.length).toBe(50);
      expect(pool.hiddenProfileCount).toBe(10);
      expect(profileRows().length).toBe(51);
      expect(profileRows()[50]).toBe('designer.fixture-pool.more-profiles');
    });

    it('updates the profiles of a designer which keeps them itself', async () => {
      config.localProfiles = true;
      await open();
      const button: HTMLButtonElement = element().querySelector('button.update-profiles');

      await click(button);

      expect(button.disabled).toBe(true);
      expect(button.querySelector('.fa-spinner')).not.toBeNull();

      http.expectOne('update-profiles').flush({});
      http.expectOne('fixtures').flush(library.slice(0, 1));
      await update();

      expect(button.disabled).toBe(false);
      expect(button.querySelector('.fa-download')).not.toBeNull();
      expect(profileRows()).toEqual(['Test - RGB par']);
      expect(success).toHaveBeenCalledWith('designer.fixture-pool.profiles-updated', 'designer.fixture-pool.profiles-updated-title');
    });

    it('says so, when the profiles could not be updated', async () => {
      config.localProfiles = true;
      await open();

      pool.updateProfiles();
      http.expectOne('update-profiles').flush('', { status: 500, statusText: 'Server Error' });
      await update();

      expect(pool.updatingProfiles).toBe(false);
      expect(error).toHaveBeenCalledWith(
        'designer.fixture-pool.profiles-update-error',
        'designer.fixture-pool.profiles-update-error-title'
      );
      expect(success).not.toHaveBeenCalled();
    });
  });

  describe('adding and removing fixtures', () => {
    it('adds a fixture of a profile from the library on the next free channels, next to the one edited', async () => {
      await open();
      await type(element().querySelector('#searchSet'), 'rgb');

      await click(element().querySelectorAll('.list-group-flush .btn-primary')[0] as HTMLElement);

      http.expectOne('fixtures?uuid=test/rgb').flush([library[2]]);
      http.expectOne('fixture?uuid=test/rgb').flush(profiles['test/rgb']);
      await update();

      const added = pool.selectedFixture;

      expect(added.name).toBe('RGB par without dimmer');
      expect(added.profileUuid).toBe('test/rgb');
      expect(added.modeShortName).toBe('4ch');
      expect(added.dmxUniverseUuid).toBe('stage');
      expect(added.dmxFirstChannel).toBe(18);
      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'RGB par without dimmer', 'Bar', 'Head', 'Bar 2']);
      expect(treeRow('RGB par without dimmer').classList).toContain('selected');
      expect(occupied()).toEqual(['0-5', '6-11', '12-17', '18-21']);
      expect(flags('selected')).toEqual([18, 19, 20, 21]);
      // the profile is in the project from now on
      expect(fixtureService.getProfileByUuid('test/rgb').manufacturerName).toBe('Test');
    });

    it('adds a fixture of a profile in the project without loading it again, into the folder clicked last', async () => {
      await open();
      await click(treeRow('Head'));
      // clicking a folder opens and closes it, the second click opens it again
      await click(treeRow('Front'));
      await click(treeRow('Front'));

      pool.addFixture(new FixtureProfile(library[0]));
      await update();

      // the same mode as the other fixtures of the profile, on the universe shown
      expect(pool.selectedFixture.modeShortName).toBe('6ch');
      expect(pool.selectedFixture.dmxUniverseUuid).toBe('floor');
      expect(pool.selectedFixture.dmxFirstChannel).toBe(9);
      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'RGB par', 'Bar', 'Head', 'Bar 2']);
    });

    it('says so, when the universe has no room for another fixture', async () => {
      // the stage is full up to its last two channels
      for (let i = 0; i < 82; i++) {
        project.fixtures.push(new Fixture({ ...project.fixtures[0], uuid: 'par-' + (100 + i), dmxFirstChannel: 18 + i * 6 }));
      }
      await open();

      pool.addFixture(new FixtureProfile(library[0]));
      await update();

      expect(error).toHaveBeenCalledWith('designer.fixture-pool.no-free-space', 'designer.fixture-pool.no-free-space-title');
      expect(pool.fixturePool.length).toBe(87);
      expect(pool.selectedFixture.uuid).toBe('par-1');
    });

    it('adds a copy of the fixture edited on the same channels, next to it', async () => {
      await open();
      await click(treeRow('Par 2'));

      await click(element().querySelector('#settings button.btn-primary'));

      const copy = pool.selectedFixture;

      expect(copy.uuid).not.toBe('par-2');
      expect(copy.name).toBe('Par 2');
      expect(copy.profileUuid).toBe('test/rgb-par');
      expect(copy.modeShortName).toBe('6ch');
      expect(copy.dmxFirstChannel).toBe(6);
      expect(copy.dmxUniverseUuid).toBe('stage');
      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Par 2', 'Bar', 'Head', 'Bar 2']);
      // the same lamp patched twice does not collide
      expect(flags('overlapped')).toEqual([]);
    });

    it('removes a fixture with the button on its row, and edits the first one of the universe instead', async () => {
      await open();

      await click(treeRow('Par 2').querySelector('.fixture-remove'));

      expect(treeNames()).toEqual(['Front', 'Par 1', 'Bar', 'Head', 'Bar 2']);
      expect(pool.selectedFixture.uuid).toBe('par-1');
      expect(occupied()).toEqual(['0-5', '12-17']);

      await click(treeRow('Par 1').querySelector('.fixture-remove'));

      expect(pool.selectedFixture.uuid).toBe('bar');
      expect(treeRow('Bar').classList).toContain('selected');

      // the project only loses them on OK
      expect(project.fixtures.length).toBe(5);
    });

    it('edits no fixture, when the last one of the universe is removed', async () => {
      config.universes = [{ uuid: 'floor', name: 'Floor' }];
      project.fixtures = project.fixtures.filter((candidate) => candidate.uuid === 'head');
      await open();

      pool.removeFixture(pool.selectedFixture);
      await update();

      expect(pool.selectedFixture).toBeUndefined();
      expect(element().querySelector('#fixtureName')).toBeNull();
    });

    it('keeps the profiles of the project, when the fixture pool is cancelled', async () => {
      await open();

      pool.removeFixture(poolFixture('head'));
      pool.cancel();

      expect(project.fixtures.map((candidate) => candidate.uuid)).toContain('head');
      expect(fixtureService.getProfileByUuid('test/moving-head')).toBeDefined();
    });

    it('takes the profiles no fixture uses anymore out of the project on OK', async () => {
      await open();

      pool.removeFixture(poolFixture('head'));
      pool.removeFixture(poolFixture('bar'));
      pool.ok();

      expect(project.fixtureProfiles.map((candidate) => candidate.uuid)).toEqual(['test/rgb-par', 'chauvet-dj/colorband-pix']);

      const second = TestBed.createComponent(FixturePoolComponent);
      second.detectChanges();
      http.expectOne('fixtures').flush(library);
      pool = second.componentInstance;
      pool.removeFixture(poolFixture('bar-2'));
      pool.removeFixture(poolFixture('par-1'));
      pool.removeFixture(poolFixture('par-2'));
      pool.ok();

      expect(project.fixtureProfiles).toEqual([]);
    });

    it('adds a fixture from a profile file into the folder of the fixture edited', async () => {
      await open();

      await click(element().querySelector('.add-profile'));
      (document.querySelector('popover-container .add-profile-file') as HTMLElement).click();
      await update();

      expect(show.calls.mostRecent().args[0]).toBe(FixturePoolCreateFromFileComponent);

      const fromFile = profile('test/rgb');
      fromFile.uuid = 'acme/rgb';
      fromFile.name = 'Acme RGB';
      project.fixtureProfiles.push(new FixtureProfile(fromFile));

      dialog.onClose.next(fixtureService.getProfileByUuid('acme/rgb'));
      await update();

      expect(pool.selectedFixture.name).toBe('Acme RGB');
      expect(pool.selectedFixture.dmxUniverseUuid).toBe('stage');
      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Acme RGB', 'Bar', 'Head', 'Bar 2']);
    });

    it('adds nothing, when the profile file dialog is closed without a file', fakeAsync(() => {
      fixture = TestBed.createComponent(FixturePoolComponent);
      pool = fixture.componentInstance;
      fixture.detectChanges();
      http.expectOne('fixtures').flush(library);

      pool.createFixtureFromProfileFile();
      dialog.onClose.next(undefined);
      flush();

      expect(pool.fixturePool.length).toBe(5);
      expect(pool.selectedFixture.uuid).toBe('par-1');
    }));
  });

  describe('the channel map', () => {
    it('marks the channels the fixtures of the universe take, the ones of the fixture edited and the ones two fixtures collide on', async () => {
      await open();

      expect(occupied()).toEqual(['0-5', '6-11', '12-17']);
      expect(flags('selected')).toEqual([0, 1, 2, 3, 4, 5]);
      expect(flags('overlapped')).toEqual([]);
      expect(pool.dmxChannels[6].start).toBe(true);
      expect(pool.dmxChannels[11].end).toBe(true);

      await click(treeRow('Par 2'));
      await type(element().querySelector('input[type=number]'), '4');

      expect(poolFixture('par-2').dmxFirstChannel).toBe(3);
      expect(flags('overlapped')).toEqual([3, 4, 5]);
      expect(flags('selected')).toEqual([3, 4, 5, 6, 7, 8]);
    });

    it('keeps the address typed in on the map', async () => {
      await open();
      const input: HTMLInputElement = element().querySelector('input[type=number]');

      expect(input.value).toBe('1');

      await type(input, '0');
      expect(pool.selectedFixture.dmxFirstChannel).toBe(0);

      await type(input, '600');
      expect(pool.selectedFixture.dmxFirstChannel).toBe(511);

      await type(input, '100.4');
      expect(pool.selectedFixture.dmxFirstChannel).toBe(99);
    });

    it('draws the channels on the map, in the colours of the stylesheet', async () => {
      await open();

      // 32 channels of 16 px on a row
      const map: HTMLElement = element().querySelector('.dmx-map');
      map.style.width = '560px';
      map.style.setProperty('--dmx-free', 'rgb(64, 64, 64)');
      map.style.setProperty('--dmx-fill', 'rgb(0, 0, 255)');
      map.style.setProperty('--dmx-selected-fill', 'rgb(0, 255, 0)');
      map.style.setProperty('--dmx-overlap-fill', 'rgb(255, 0, 0)');
      map.style.setProperty('--dmx-edge', 'rgb(0, 0, 128)');
      map.style.setProperty('--dmx-overlap-edge', 'rgb(128, 0, 0)');

      poolFixture('bar').dmxFirstChannel = 29;
      pool.updateChannelMap();

      const canvas: HTMLCanvasElement = element().querySelector('canvas');
      const ratio = window.devicePixelRatio || 1;
      const context = canvas.getContext('2d');

      // the colours across the middle of a channel, below the names written on the blocks
      const colours = (channel: number): string[] => {
        const box = pool.channelBox(channel);
        const data = context.getImageData(
          Math.floor((box.x + 4) * ratio),
          Math.floor((box.y + box.height - 4) * ratio),
          Math.floor((box.width - 8) * ratio),
          1
        ).data;
        const found = new Set<string>();

        for (let i = 0; i < data.length; i += 4) {
          found.add(Array.from(data.slice(i, i + 4)).join(','));
        }

        return Array.from(found);
      };

      expect(colours(0)).toEqual(['0,255,0,255']);
      expect(colours(6)).toEqual(['0,0,255,255']);
      // the bar goes on past the end of the row, onto the next one
      expect(pool.channelBox(32).x).toBe(36);
      expect(colours(31)).toEqual(['0,0,255,255']);
      expect(colours(32)).toEqual(['0,0,255,255']);
      expect(colours(40)).toEqual(['64,64,64,255']);

      poolFixture('par-2').dmxFirstChannel = 3;
      pool.updateChannelMap();

      // the channels two fixtures collide on are hatched
      expect(colours(4)).toContain('255,0,0,255');
      expect(colours(1)).toEqual(['0,255,0,255']);
      expect(colours(7)).toEqual(['0,0,255,255']);
    });

    it('lays the map out over the width it is given, 32 channels on a row where they fit, without the browser complaining', async () => {
      const errors: string[] = [];
      const listener = (event: ErrorEvent) => errors.push(event.message);
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

      window.addEventListener('error', listener);
      await open();
      await frame();
      await frame();
      await frame();
      window.removeEventListener('error', listener);

      expect(errors).toEqual([]);

      // 400 px: 32 channels would be too narrow, 16 of 22 px go on a row, behind the column with the number of the
      // first channel of each row
      const map: HTMLElement = element().querySelector('.dmx-map');
      map.style.width = '400px';
      await frame();
      await frame();

      const canvas: HTMLCanvasElement = element().querySelector('canvas');
      const last = pool.channelBox(511);

      expect(canvas.style.width).toBe(36 + 16 * 22 + 'px');
      expect(pool.channelBox(16)).toEqual(jasmine.objectContaining({ x: 36, width: 22 }));
      expect(canvas.style.height).toBe(last.y + last.height + 'px');

      // the row of the fixture edited is taller, it tells what each of its channels does
      expect(pool.channelBox(0).height).toBeGreaterThan(pool.channelBox(16).height);

      map.style.width = '1100px';
      await frame();
      await frame();

      expect(pool.channelBox(32).x).toBe(36);
      expect(pool.channelBox(31).x).toBe(36 + 31 * 33);
    });

    it('shows what each channel of the fixture edited does: an icon, or the colour of a colour channel', async () => {
      await open();
      pool.updateChannelMap();

      const functions = Array.from(element().querySelectorAll('.dmx-functions .dmx-function')) as HTMLElement[];
      const box = pool.channelBox(5);

      // Dimmer, Red, Green, Blue, an unused channel, Strobe
      expect(functions.length).toBe(5);
      expect(functions[0].classList).toContain('icon-intensity');
      expect(element().querySelectorAll('.dmx-functions .dmx-function-color').length).toBe(3);
      expect(functions[4].classList).toContain('icon-strobe');
      expect(functions[4].style.left).toBe(box.x + 'px');

      await click(treeRow('Head'));

      expect(Array.from(element().querySelectorAll('.dmx-functions .icon-pan')).length).toBeGreaterThan(0);
    });

    it('shows the number of the channel under the cursor, with the fixture on it and what the channel does', async () => {
      await open();
      const map: HTMLElement = element().querySelector('.dmx-map');
      const label: HTMLElement = element().querySelector('.dmx-channel-label');

      pool.updateChannelMap();
      const box = pool.channelBox(45);
      move(map, 'mousemove', 45);

      expect(label.hidden).toBe(false);
      expect(label.textContent).toBe('46');
      expect(label.style.left).toBe(box.x + box.width / 2 + 'px');
      expect(label.style.top).toBe(box.y + 'px');

      move(map, 'mousemove', 7);

      expect(label.textContent).toBe('8 · Par 2 · Red');

      // right of the last channel of a row there is none, nor on the numbers of the rows
      move(map, 'mousemove', parseFloat(element().querySelector('canvas').style.width) + 4, box.y + 5, true);

      expect(label.hidden).toBe(true);

      move(map, 'mousemove', 1);
      move(map, 'mousemove', 20, box.y + 5, true);

      expect(label.hidden).toBe(true);

      move(map, 'mousemove', 1);
      map.dispatchEvent(new MouseEvent('mouseleave'));

      expect(label.hidden).toBe(true);
    });

    it('moves a fixture dragged across the map, as far as it fits', async () => {
      await open();
      const map: HTMLElement = element().querySelector('.dmx-map');
      pool.updateChannelMap();

      // grab the bar at its second channel
      move(map, 'mousedown', 13);
      await update();

      expect(pool.selectedFixture.uuid).toBe('bar');

      move(map, 'mousemove', 41);
      await update();

      expect(poolFixture('bar').dmxFirstChannel).toBe(40);
      expect(occupied()).toEqual(['0-5', '6-11', '40-45']);

      // it stays on the map
      move(map, 'mousemove', 0);
      move(map, 'mousemove', 511);

      expect(poolFixture('bar').dmxFirstChannel).toBe(40);

      window.dispatchEvent(new MouseEvent('mouseup'));
      move(map, 'mousemove', 101);

      expect(poolFixture('bar').dmxFirstChannel).toBe(40);
    });

    it('keeps the fixture edited, when the channel grabbed is shared with another one', async () => {
      await open();
      const map: HTMLElement = element().querySelector('.dmx-map');
      pool.updateChannelMap();

      await click(treeRow('Par 2'));
      poolFixture('par-2').dmxFirstChannel = 3;
      pool.updateChannelMap();

      move(map, 'mousedown', 4);

      expect(pool.selectedFixture.uuid).toBe('par-2');

      window.dispatchEvent(new MouseEvent('mouseup'));
      await click(treeRow('Par 1'));
      move(map, 'mousedown', 4);

      expect(pool.selectedFixture.uuid).toBe('par-1');

      // a channel nobody is on grabs nothing
      window.dispatchEvent(new MouseEvent('mouseup'));
      move(map, 'mousedown', 300);

      expect(pool.channelDragFixture).toBeUndefined();
      expect(pool.selectedFixture.uuid).toBe('par-1');

      move(map, 'mousedown', 21 * 28, 0, true);

      expect(pool.channelDragFixture).toBeUndefined();
    });

    it('stops following the cursor once it is closed', async () => {
      await open();
      const map: HTMLElement = element().querySelector('.dmx-map');
      const label: HTMLElement = element().querySelector('.dmx-channel-label');
      pool.updateChannelMap();

      fixture.destroy();
      move(map, 'mousemove', 45);

      expect(label.hidden).toBe(true);
    });

    // a mouse event on the map, at the middle of a channel (or at a raw position in px)
    it('tells the channels of each fixture in the tree and how full the universe is, and moves a fixture off another one', async () => {
      await open();
      const address = (name: string): HTMLElement => treeRow(name).querySelector('.fixture-address');

      expect(address('Par 2').textContent.trim()).toBe('7–12');
      expect(pool.usedChannels).toBe(18);
      expect(pool.nextFreeChannel).toBe(19);
      expect(element().querySelector('.patch-collision')).toBeNull();

      await click(treeRow('Par 2'));
      await type(element().querySelector('#fixtureFirstChannel'), '4');

      // par 2 collides with par 1 on 4-6: both are marked in the tree, and par 2 is offered the first gap it fits in
      expect(address('Par 2').classList).toContain('fixture-address-overlapped');
      expect(address('Par 1').classList).toContain('fixture-address-overlapped');
      expect(address('Bar').classList).not.toContain('fixture-address-overlapped');
      expect(
        pool.collisions.map((collision) => [collision.fixture.uuid, collision.other.uuid, collision.first, collision.last, collision.free])
      ).toEqual([['par-2', 'par-1', 4, 6, 7]]);

      await click(element().querySelector('.patch-collision-move'));

      expect(poolFixture('par-2').dmxFirstChannel).toBe(6);
      expect(element().querySelector('.patch-collision')).toBeNull();
      expect(address('Par 1').classList).not.toContain('fixture-address-overlapped');
    });

    // the cursor on a channel of the map (its middle), or at a place in px (raw)
    function move(map: HTMLElement, type: string, channel: number, y = 0, raw = false) {
      const rect = map.getBoundingClientRect();
      const box = raw ? undefined : pool.channelBox(channel);
      const x = raw ? channel : box.x + box.width / 2;
      const top = raw ? y : box.y + box.height / 2;

      map.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: rect.left + x, clientY: rect.top + top }));
    }
  });

  describe('the settings of a fixture', () => {
    it('renames the fixture edited', async () => {
      await open();

      await type(element().querySelector('#fixtureName'), 'Left par');

      expect(poolFixture('par-1').name).toBe('Left par');
      expect(treeNames()[1]).toBe('Left par');
      expect(project.fixtures[0].name).toBe('Par 1');
    });

    it('switches the mode of the fixture edited, which takes the channels of it', async () => {
      await open();
      await click(treeRow('Bar'));

      expect(Array.from(selects()[1].options).map((option) => option.textContent.replace(/\s+/g, ' ').trim())[1]).toBe(
        '3-channel - 3 designer.fixture-pool.channels'
      );

      await choose(selects()[1], '3-channel');

      expect(poolFixture('bar').modeShortName).toBe('3ch');
      expect(occupied()).toEqual(['0-5', '6-11', '12-14']);
    });

    it('moves the fixture edited into another universe', async () => {
      await open();
      await click(treeRow('Bar'));

      await choose(element().querySelector('#fixtureUniverse'), 'Floor');

      // the map follows it into its universe, where the fixtures of the other one are dimmed
      expect(poolFixture('bar').dmxUniverseUuid).toBe('floor');
      expect(pool.selectedUniverse.uuid).toBe('floor');
      expect(occupied()).toEqual(['0-5', '6-8', '12-17']);
      expect(treeRow('Bar').classList).not.toContain('inactive-list-item');
      expect(treeRow('Par 1').classList).toContain('inactive-list-item');
    });
  });

  // The pars of the venue are another model than the ones the show was written for: the fixtures selected become
  // fixtures of the profile picked, and what the presets set for the old model goes over to the new one on OK
  describe('changing fixtures to another model', () => {
    // the button changing the fixtures to the profile of the row, e.g. "Test - RGB par"
    const exchangeButton = (rowText: string): HTMLElement =>
      (Array.from(element().querySelectorAll('.list-group-flush > .list-group-item')) as HTMLElement[])
        .find((row) => row.textContent.replace(/\s+/g, ' ').trim() === rowText)
        .querySelector('.profile-exchange');

    async function exchangeTo(rowText: string) {
      await click(exchangeButton(rowText));
    }

    async function loadProfile(name: string, searchProfile: any) {
      http.expectOne('fixtures?uuid=' + name).flush([searchProfile]);
      http.expectOne('fixture?uuid=' + name).flush(profiles[name]);
      await update();
    }

    it('changes the fixture edited to the profile picked, in the mode it fits its address with, keeping its name', async () => {
      await open();
      await click(treeRow('Head'));

      // the moving head of the project becomes an RGB par
      await exchangeTo('Test - RGB par');

      expect(poolFixture('head').profileUuid).toBe('test/rgb-par');
      expect(poolFixture('head').modeShortName).toBe('6ch');
      expect(poolFixture('head').name).toBe('Head');
      expect(poolFixture('head').dmxFirstChannel).toBe(0);
      expect(element().querySelector('#settings .fixture-type').textContent.trim()).toBe('RGB par');
      expect(project.fixtures[3].profileUuid).toBe('test/moving-head');
    });

    it('loads the profile picked from the library, and renames a fixture named after its old model', async () => {
      await open();
      poolFixture('par-1').name = 'RGB par';

      await exchangeTo('Test - RGB par without dimmer');
      await loadProfile('test/rgb', library[2]);

      // without a mode of as many channels, the first mode of the new model
      expect(poolFixture('par-1').profileUuid).toBe('test/rgb');
      expect(poolFixture('par-1').modeShortName).toBe('4ch');
      expect(poolFixture('par-1').name).toBe('RGB par without dimmer');
      expect(occupied()).toEqual(['0-3', '6-11', '12-17']);
    });

    it('changes all the fixtures selected in the tree, and nothing without a fixture to change', async () => {
      await open();
      pool.onSelectedNodesChange([pool.treeNodes[0].children[0], pool.treeNodes[0].children[1]]);
      await update();

      await exchangeTo('Test - Moving head');

      expect(['par-1', 'par-2'].map((uuid) => poolFixture(uuid).profileUuid)).toEqual(['test/moving-head', 'test/moving-head']);
      expect(poolFixture('bar').profileUuid).toBe('chauvet-dj/colorband-pix');

      // a pool without fixtures to change leaves the button off
      pool.removeFixture(poolFixture('par-1'));
      pool.removeFixture(poolFixture('par-2'));
      pool.removeFixture(poolFixture('bar'));
      pool.removeFixture(poolFixture('head'));
      pool.removeFixture(poolFixture('bar-2'));
      pool.onSelectedNodesChange([]);
      await update();
      expect(exchangeButton('Test - RGB par').classList).toContain('disabled');
      pool.exchangeProfile(new FixtureProfile(library[0]));
    });

    it('tells what the presets set for the old model carry over and what not', async () => {
      project.presets.push(
        new Preset({
          uuid: 'flash',
          name: 'Flash',
          fixtures: [{ fixtureUuid: 'par-2' }],
          steps: [
            {
              uuid: 'flash-1',
              fixtureChannelValues: [
                { profileUuid: 'test/rgb-par', channelName: 'Strobe', value: 132.5 },
                { profileUuid: 'test/rgb-par', channelName: 'Red', value: 255 },
              ],
            },
          ],
        })
      );
      await open();
      await click(treeRow('Par 2'));

      expect(element().querySelector('#settings .exchange-report')).toBeNull();

      await exchangeTo('Test - Moving head');

      const report = element().querySelector('#settings .exchange-report');
      expect(pool.exchangedFrom.uuid).toBe('test/rgb-par');
      expect(report.querySelector('.exchange-carried').textContent).toContain('designer.fixture-pool.exchange-carried');
      // the moving head has no red to carry the red to
      expect(pool.exchangeReport.carried.map((item) => item.from + ' > ' + item.to)).toEqual(['Strobe > Dimmer']);
      expect(Array.from(report.querySelectorAll('.exchange-lost li')).map((item) => item.textContent.replace(/\s+/g, ' ').trim())).toEqual([
        'Flash: Red - designer.fixture-pool.exchange-reason.nothing',
      ]);

      // the values stay as they are until OK
      expect(project.presets[1].steps[0].fixtureChannelValues.length).toBe(2);
    });

    it('tells how many values the presets set which only the model of the fixture edited plays', async () => {
      project.presets.push(
        new Preset({
          uuid: 'flash',
          name: 'Flash',
          fixtures: [{ fixtureUuid: 'par-2' }],
          steps: [{ uuid: 'flash-1', fixtureChannelValues: [{ profileUuid: 'test/rgb-par', channelName: 'Strobe', value: 132.5 }] }],
        })
      );
      await open();

      expect(pool.modelSpecificCount).toBe(1);
      expect(element().querySelector('#settings .model-specific-count')).not.toBeNull();

      await click(treeRow('Head'));
      expect(pool.modelSpecificCount).toBe(0);
      expect(element().querySelector('#settings .model-specific-count')).toBeNull();
    });

    it('carries the values of the old model over on OK, keeping the fixture in its presets', async () => {
      project.presets.push(
        new Preset({
          uuid: 'flash',
          name: 'Flash',
          fixtures: [{ fixtureUuid: 'par-2' }],
          steps: [{ uuid: 'flash-1', fixtureChannelValues: [{ profileUuid: 'test/rgb-par', channelName: 'Strobe', value: 132.5 }] }],
        })
      );
      await open();
      await click(treeRow('Par 2'));
      await exchangeTo('Test - Moving head');

      pool.ok();

      const values = project.presets[1].steps[0].fixtureChannelValues.map((value) => [value.profileUuid, value.channelName, value.value]);
      // the strobe of the moving head shares its dimmer channel (135 to 255), half way through it
      expect(values).toEqual([
        ['test/rgb-par', 'Strobe', 132.5],
        ['test/moving-head', 'Dimmer', 195],
      ]);
      expect(project.fixtures.find((candidate) => candidate.uuid === 'par-2').profileUuid).toBe('test/moving-head');
      expect(project.presets.map((preset) => preset.fixtures.map((presetFixture) => presetFixture.fixtureUuid))).toEqual([
        ['par-2', 'bar'],
        ['par-2'],
      ]);
      // the profile of the old model stays for the other par
      expect(fixtureService.getProfileByUuid('test/rgb-par')).toBeDefined();
    });

    it('carries nothing over for a fixture changed back to its model', async () => {
      project.presets.push(
        new Preset({
          uuid: 'flash',
          name: 'Flash',
          fixtures: [{ fixtureUuid: 'par-2' }],
          steps: [{ uuid: 'flash-1', fixtureChannelValues: [{ profileUuid: 'test/rgb-par', channelName: 'Strobe', value: 132.5 }] }],
        })
      );
      await open();
      await click(treeRow('Par 2'));
      await exchangeTo('Test - Moving head');
      await exchangeTo('Test - RGB par');

      expect(pool.exchangeReport).toBeUndefined();

      pool.ok();

      expect(project.presets[1].steps[0].fixtureChannelValues.length).toBe(1);
    });

    it('carries the values to the mode picked for the new model', async () => {
      await open();
      await click(treeRow('Par 1'));
      await exchangeTo('Chauvet DJ - COLORband PiX');
      const report = spyOn(TestBed.inject(FixtureExchangeService), 'exchange').and.callThrough();

      await choose(selects()[1], '3-channel');

      expect(report).toHaveBeenCalled();
      expect(report.calls.mostRecent().args[4].shortName).toBe('3ch');
    });

    it('keeps the pixels of a bar changed to a bar of as many pixels in its presets', async () => {
      // the bar of the stage is the one of the floor, in the mode of the same number of pixels
      const halves = {
        ...profile('chauvet-dj/colorband-pix'),
        uuid: 'halves',
        name: 'Halves',
      };
      project.fixtureProfiles.push(new FixtureProfile(halves));
      await open();
      await click(treeRow('Bar'));

      pool.exchangeProfile(new FixtureProfile({ uuid: 'halves' }));
      await update();
      expect(poolFixture('bar').modeShortName).toBe('6ch');

      pool.ok();

      expect(project.presets[0].fixtures.map((presetFixture) => presetFixture.fixtureUuid + ' ' + presetFixture.pixelKey)).toEqual([
        'par-2 undefined',
        'bar 1/2',
      ]);
    });
  });

  describe('patching fixtures one after another', () => {
    it('patches the fixtures selected in the order of the tree, from the lowest address among them', async () => {
      await open();
      poolFixture('par-1').dmxFirstChannel = 40;
      poolFixture('par-2').dmxFirstChannel = 30;
      pool.onSelectedNodesChange([pool.treeNodes[0].children[1], pool.treeNodes[0].children[0]]);
      await update();

      await click(element().querySelector('#settings .patch-in-a-row'));

      expect(poolFixture('par-1').dmxFirstChannel).toBe(30);
      expect(poolFixture('par-2').dmxFirstChannel).toBe(36);
    });

    it('only offers it for more than one fixture', async () => {
      await open();

      expect(element().querySelector('#settings .patch-in-a-row')).toBeNull();
      pool.patchInARow();
      expect(poolFixture('par-1').dmxFirstChannel).toBe(0);
    });

    it('says so, when the fixtures do not fit into the universe from there on', async () => {
      await open();
      poolFixture('par-1').dmxFirstChannel = 510;
      poolFixture('par-2').dmxFirstChannel = 505;
      pool.onSelectedNodesChange([pool.treeNodes[0].children[0], pool.treeNodes[0].children[1]]);

      pool.patchInARow();

      expect(error).toHaveBeenCalledWith('designer.fixture-pool.patch-in-a-row-full', 'designer.fixture-pool.channel-occupied-title');
      expect(poolFixture('par-1').dmxFirstChannel).toBe(510);
    });
  });

  // A fixture blinks at full white in the preview and on the stage while its bulb in the tree is on, in the patch
  // edited here (e.g. right after moving it to another address)
  describe('identifying fixtures', () => {
    let previewPatch: jasmine.Spy;
    let endPatchPreview: jasmine.Spy;

    beforeEach(() => {
      previewPatch = spyOn(TestBed.inject(LivePreviewService), 'previewPatch');
      endPatchPreview = spyOn(TestBed.inject(LivePreviewService), 'endPatchPreview').and.callThrough();
    });

    const bulb = (name: string): HTMLElement => treeRow(name).querySelector('.fixture-identify');

    it('lets the fixtures blink while their bulbs are on, on the patch edited', async () => {
      await open();

      await click(bulb('Par 2'));
      await click(bulb('Head'));

      expect(project.identifyFixtureUuids).toEqual(['par-2', 'head']);
      expect(bulb('Par 2').classList).toContain('identifying');
      expect(bulb('Par 1').classList).not.toContain('identifying');
      expect(previewPatch).toHaveBeenCalledWith(pool.fixturePool);
      // the row is not edited by the click
      expect(pool.selectedFixture.uuid).toBe('par-1');

      // moved on the map, the fixture is found on its new channels
      previewPatch.calls.reset();
      pool.setFirstChannel(30);
      expect(previewPatch).toHaveBeenCalled();

      await click(bulb('Par 2'));
      await click(bulb('Head'));

      expect(project.identifyFixtureUuids).toEqual([]);
      expect(endPatchPreview).toHaveBeenCalled();
      expect(previewLive).toHaveBeenCalled();
    });

    it('stops identifying on OK and on cancel, and when it is closed', async () => {
      await open();
      await click(bulb('Par 2'));
      pool.ok();
      expect(project.identifyFixtureUuids).toEqual([]);

      await open();
      await click(bulb('Par 2'));
      previewLive.calls.reset();
      pool.cancel();
      expect(project.identifyFixtureUuids).toEqual([]);
      expect(previewLive).toHaveBeenCalled();

      await open();
      await click(bulb('Par 2'));
      fixture.destroy();
      expect(project.identifyFixtureUuids).toEqual([]);
    });

    it('leaves the stage alone on cancel, when nothing was identified', async () => {
      await open();

      pool.cancel();

      expect(previewLive).not.toHaveBeenCalled();
    });
  });

  // A fixture which can is asked to reset itself or to switch its lamp on, on the stage, for as long as it asks for
  describe('maintaining fixtures', () => {
    let previewPatch: jasmine.Spy;
    let endPatchPreview: jasmine.Spy;

    beforeEach(() => {
      previewPatch = spyOn(TestBed.inject(LivePreviewService), 'previewPatch');
      endPatchPreview = spyOn(TestBed.inject(LivePreviewService), 'endPatchPreview');

      project.fixtureProfiles.push(new FixtureProfile(profile('test/wide-mover')));
      project.fixtures.push(
        new Fixture({
          uuid: 'wide',
          name: 'Wide',
          profileUuid: 'test/wide-mover',
          modeShortName: '5ch',
          dmxUniverseUuid: 'floor',
          dmxFirstChannel: 20,
        })
      );
      project.presetFixtures.push({ fixtureUuid: 'wide' } as any);
    });

    const wide = () => pool.fixturePool.find((candidate) => candidate.uuid === 'wide');

    it('offers it to the fixtures which can, and holds it for as long as they ask for', async () => {
      await open();

      expect(pool.canMaintain(wide(), 'reset')).toBe(true);
      expect(pool.canMaintain(wide(), 'lamp-on')).toBe(true);
      expect(pool.canMaintain(pool.fixturePool[0], 'reset')).toBe(false);
      expect(treeRow('Wide').querySelectorAll('.fixture-maintenance').length).toBe(2);
      expect(treeRow('Par 1').querySelector('.fixture-maintenance')).toBeNull();

      // the time each of them is held for
      const timers: { callback: () => void; millis: number }[] = [];
      spyOn(window, 'setTimeout').and.callFake(((callback: () => void, millis: number) => timers.push({ callback, millis })) as any);

      pool.maintain(wide(), 'reset');
      pool.maintain(wide(), 'reset');
      pool.maintain(wide(), 'lamp-on');
      fixture.detectChanges();

      expect(project.resetFixtureUuids).toEqual(['wide']);
      expect(project.lampOnFixtureUuids).toEqual(['wide']);
      expect(previewPatch).toHaveBeenCalledWith(pool.fixturePool);
      expect(pool.isMaintaining(wide(), 'reset')).toBe(true);
      expect(treeRow('Wide').querySelector('.fixture-maintenance').classList).toContain('maintaining');

      // the reset is held for five seconds, the lamp for three (and a bit)
      expect(timers.map((timer) => timer.millis)).toEqual([5500, 3500]);

      timers[1].callback();
      expect(project.lampOnFixtureUuids).toEqual([]);
      expect(project.resetFixtureUuids).toEqual(['wide']);
      expect(endPatchPreview).not.toHaveBeenCalled();

      timers[0].callback();
      expect(project.resetFixtureUuids).toEqual([]);
      expect(endPatchPreview).toHaveBeenCalled();
    });

    it('asks first for a profile of the AI or a user, what it sends, once per project and profile', async () => {
      const wideMover = project.fixtureProfiles.find((candidate) => candidate.uuid === 'test/wide-mover');
      wideMover.origin = 'ai';
      await open();

      pool.maintain(wide(), 'reset');

      expect(show.calls.mostRecent().args[0]).toBe(FixtureMaintenanceConfirmComponent);
      expect(show.calls.mostRecent().args[1].initialState).toEqual({
        action: 'reset',
        profile: wideMover,
        channelName: 'Control',
        range: [40, 49],
        label: 'Reset',
      });
      expect(project.resetFixtureUuids).toEqual([]);

      // declined, it is asked again the next time
      dialog.onClose.next(false);
      expect(project.resetFixtureUuids).toEqual([]);
      expect(wideMover.confirmedMaintenance).toEqual([]);

      dialog = { onClose: new Subject() };
      pool.maintain(wide(), 'reset');
      dialog.onClose.next(true);

      expect(project.resetFixtureUuids).toEqual(['wide']);
      expect(wideMover.confirmedMaintenance).toEqual(['reset']);

      // the lamp is asked for apart, the reset not anymore
      const asked = show.calls.count();
      pool.maintain(wide(), 'lamp-on');
      expect(show.calls.count()).toBe(asked + 1);

      wideMover.confirmedMaintenance.push('lamp-on');
      pool.maintain(wide(), 'lamp-on');
      expect(show.calls.count()).toBe(asked + 1);
      expect(project.lampOnFixtureUuids).toEqual(['wide']);
    });

    it('asks nothing of a fixture which can not, and stops asking when it is closed', async () => {
      await open();

      pool.maintain(pool.fixturePool[0], 'lamp-on');
      expect(project.lampOnFixtureUuids).toEqual([]);

      pool.maintain(wide(), 'reset');
      expect(project.resetFixtureUuids).toEqual(['wide']);

      fixture.destroy();
      expect(project.resetFixtureUuids).toEqual([]);
    });
  });

  describe('folders', () => {
    it('adds a folder in the folder of the fixture edited, after what is in it', async () => {
      await open();

      await click(folderButtons()[2]);

      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'designer.fixture.new-folder', 'Bar', 'Head', 'Bar 2']);
      expect(treeRow('designer.fixture.new-folder').classList).toContain('focused');

      pool.ok();

      const added = project.fixtureFolders[1];
      expect(added.name).toBe('designer.fixture.new-folder');
      expect(added.parentUuid).toBe('front');
      expect(added.sortIndex).toBe(2);
    });

    it('adds a folder next to the folder clicked last', async () => {
      await open();
      await click(treeRow('Front'));

      expect(treeNames()).toEqual(['Front', 'Bar', 'Head', 'Bar 2']);
      expect(pool.fixtureFolders[0].expanded).toBe(false);

      await click(folderButtons()[2]);

      expect(treeNames()).toEqual(['Front', 'Bar', 'Head', 'Bar 2', 'designer.fixture.new-folder']);
      // the project keeps its folders until OK
      expect(project.fixtureFolders.length).toBe(1);
      expect(project.fixtureFolders[0].expanded).toBe(true);
    });

    it('renames a folder in place', async () => {
      await open();

      await click(treeRow('Front').querySelector('.inline-edit-value'));
      const input: HTMLInputElement = element().querySelector('.tree-node input.inline-edit-input');
      input.value = 'Truss';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      await update();

      expect(treeNames()[0]).toBe('Truss');
      // the click went to the name, not to the folder
      expect(pool.fixtureFolders[0].expanded).toBe(true);

      pool.ok();

      expect(project.fixtureFolders[0].name).toBe('Truss');
    });

    it('removes the folder clicked last, and keeps what was in it in its place', async () => {
      await open();

      await click(folderButtons()[1]);

      // no folder clicked yet
      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Bar', 'Head', 'Bar 2']);

      await click(treeRow('Front'));
      await click(folderButtons()[1]);

      expect(treeNames()).toEqual(['Par 1', 'Par 2', 'Bar', 'Head', 'Bar 2']);

      pool.ok();

      expect(project.fixtureFolders).toEqual([]);
      expect(rows()).toEqual([
        ['par-1', undefined, 0],
        ['par-2', undefined, 1],
        ['bar 1/2', undefined, 2],
        ['bar 2/2', undefined, 3],
        ['head', undefined, 4],
        ['bar-2', undefined, 5],
      ]);
    });

    it('closes all folders and opens them again', async () => {
      await open();
      const icon = () => folderButtons()[0].querySelector('i').classList;

      expect(icon()).toContain('fa-compress');

      await click(folderButtons()[0]);

      expect(treeNames()).toEqual(['Front', 'Bar', 'Head', 'Bar 2']);
      expect(icon()).toContain('fa-expand');

      await click(folderButtons()[0]);

      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Bar', 'Head', 'Bar 2']);
    });
  });

  describe('OK and cancel', () => {
    it('leaves the project as it was, when it is cancelled', async () => {
      await open();
      const fixtures = project.fixtures;

      await type(element().querySelector('#fixtureName'), 'Left par');
      pool.removeFixture(poolFixture('head'));

      await click(element().querySelector('.modal-footer a'));

      expect(project.fixtures).toBe(fixtures);
      expect(project.fixtures.map((candidate) => candidate.name)).toEqual(['Par 1', 'Par 2', 'Bar', 'Head', 'Bar 2']);
      expect(closed).toEqual([2]);
      expect(hide).toHaveBeenCalled();

      await click(element().querySelector('.modal-header button.close'));

      expect(closed).toEqual([2, 2]);
    });

    it('hands the fixtures over to the project on OK and lets everything know', async () => {
      await open();
      const presetService = TestBed.inject(PresetService);
      let selectionChanged = 0;
      presetService.fixtureSelectionChanged.subscribe(() => selectionChanged++);

      await type(element().querySelector('#fixtureName'), 'Left par');
      await click(element().querySelector('.modal-footer button'));

      expect(project.fixtures.map((candidate) => candidate.name)).toEqual(['Left par', 'Par 2', 'Bar', 'Head', 'Bar 2']);
      expect(fixtureService.getCachedFixtureByUuid('par-1', undefined).fixture.name).toBe('Left par');
      expect(selectionChanged).toBe(1);
      expect(previewLive).toHaveBeenCalled();
      expect(closed).toEqual([1]);
      expect(hide).toHaveBeenCalled();
    });

    it('keeps the order of the fixture panel, when nothing was moved', async () => {
      await open();
      const before = rows();

      pool.ok();

      expect(rows()).toEqual(before);
      expect(project.presets[0].fixtures.length).toBe(2);
    });

    it('does not take fixtures which collide on their channels', async () => {
      await open();
      await click(treeRow('Head'));
      poolFixture('bar-2').dmxFirstChannel = 2;

      pool.ok();

      expect(error).toHaveBeenCalledWith('designer.fixture-pool.channel-occupied', 'designer.fixture-pool.channel-occupied-title');
      expect(closed).toEqual([]);
      expect(hide).not.toHaveBeenCalled();
      expect(project.fixtures[4].dmxFirstChannel).toBe(6);
    });

    it('does not take two different fixtures on the same channels, even with modes of the same name', async () => {
      await open();
      await click(treeRow('Head'));

      // the moving head onto the channels of the first par, both in their '6ch' mode
      await choose(selects()[2], 'Stage');
      await choose(selects()[0], 'Stage');
      await click(treeRow('Head'));

      expect(flags('overlapped')).toEqual([0, 1, 2, 3, 4, 5]);

      pool.ok();

      expect(error).toHaveBeenCalledWith('designer.fixture-pool.channel-occupied', 'designer.fixture-pool.channel-occupied-title');
      expect(closed).toEqual([]);
    });

    it('adds the rows of a new fixture into its folder, in the order the presets chase in as well', async () => {
      await open();

      pool.addFixture(new FixtureProfile(library[0]));
      await update();
      const added = pool.selectedFixture.uuid;

      pool.ok();

      expect(rows()).toEqual([
        ['par-1', 'front', 0],
        ['par-2', 'front', 1],
        [added, 'front', 2],
        ['bar 1/2', undefined, 1],
        ['bar 2/2', undefined, 2],
        ['head', undefined, 3],
        ['bar-2', undefined, 4],
      ]);
    });

    it('adds the rows of a new fixture at the end of its folder, also where a removed fixture left a gap', async () => {
      await open();
      pool.removeFixture(poolFixture('bar'));
      await click(treeRow('Head'));
      await click(element().querySelector('#settings button.btn-primary'));
      const copy = pool.selectedFixture.uuid;

      pool.ok();

      expect(rows()).toEqual([
        ['par-1', 'front', 0],
        ['par-2', 'front', 1],
        ['head', undefined, 1],
        ['bar-2', undefined, 2],
        [copy, undefined, 3],
      ]);
    });

    it('adds the rows of a new fixture and its pixels at the end of its folder, and drops the ones of a removed fixture', async () => {
      await open();
      await click(treeRow('Bar'));
      await click(element().querySelector('#settings button.btn-primary'));
      const copy = pool.selectedFixture.uuid;
      pool.removeFixture(poolFixture('par-2'));

      pool.ok();

      expect(rows()).toEqual([
        ['par-1', 'front', 0],
        ['bar 1/2', undefined, 1],
        ['bar 2/2', undefined, 2],
        ['head', undefined, 3],
        ['bar-2', undefined, 4],
        [copy + ' 1/2', undefined, 5],
        [copy + ' 2/2', undefined, 6],
      ]);
      // the preset does not light the removed fixture anymore, but the copy of the bar along
      // with the bar, as it is the same lamp
      expect(project.presets[0].fixtures.map((presetFixture) => presetFixture.fixtureUuid)).toEqual(['bar', copy]);
    });

    it('builds the rows of a fixture whose mode changed again', async () => {
      await open();
      await click(treeRow('Bar'));
      await choose(selects()[1], '3-channel');

      pool.ok();

      expect(rows()).toEqual([
        ['par-1', 'front', 0],
        ['par-2', 'front', 1],
        ['head', undefined, 1],
        ['bar-2', undefined, 2],
        ['bar', undefined, 3],
      ]);
      // the pixel is gone from the preset as well
      expect(project.presets[0].fixtures.map((presetFixture) => presetFixture.fixtureUuid)).toEqual(['par-2']);
    });

    it('puts a fixture moved in the tree there in the panel too, its pixels along with it', async () => {
      await open();

      dragAndDrop(treeRow('Bar'), treeRow('Front'));
      await update();

      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Bar', 'Head', 'Bar 2']);
      expect(pool.treeNodes[0].children.map((node: TreeNode) => node.fixture.uuid)).toEqual(['par-1', 'par-2', 'bar']);

      const syncPresetOrders = spyOn(TestBed.inject(FixtureOrderService), 'syncPresetOrders').and.callThrough();
      pool.ok();

      expect(rows()).toEqual([
        ['par-1', 'front', 0],
        ['par-2', 'front', 1],
        ['bar 1/2', 'front', 2],
        ['bar 2/2', 'front', 3],
        ['head', undefined, 1],
        ['bar-2', undefined, 2],
      ]);
      expect(project.fixtures.map((candidate) => candidate.uuid)).toEqual(['par-1', 'par-2', 'bar', 'head', 'bar-2']);
      expect(syncPresetOrders).toHaveBeenCalled();
    });

    it('gives the fixtures without rows theirs where the tree has them, when the tree was moved', async () => {
      project.fixtures.push(new Fixture({ ...project.fixtures[0], uuid: 'spare', name: 'Spare', dmxFirstChannel: 30 }));
      project.presetFixtures = project.presetFixtures.filter((presetFixture) => presetFixture.fixtureUuid !== 'head');
      await open();

      dragAndDrop(treeRow('Bar 2'), treeRow('Bar'), 0.1);
      await update();

      expect(treeNames()).toEqual(['Front', 'Par 1', 'Par 2', 'Bar 2', 'Bar', 'Head', 'Spare']);

      pool.ok();

      expect(rows().map((row) => row[0] + ' ' + row[2])).toEqual([
        'par-1 0',
        'par-2 1',
        'bar-2 1',
        'bar 1/2 2',
        'bar 2/2 3',
        'head 4',
        'spare 5',
      ]);
    });

    it('confirms on enter, unless a name is typed or another dialog is on top of it', async () => {
      await open();

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(closed).toEqual([1]);

      element()
        .querySelector('#fixtureName')
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(closed).toEqual([1]);

      modalsCount = 2;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

      expect(closed).toEqual([1]);
    });

    it('points to the hardware which plays the patch, in the online designer', async () => {
      config.hardwarePromo = true;
      await open();

      expect(element().querySelector('.dmx-promo-hint a').getAttribute('href')).toContain('utm_content=dmx-overview');
    });

    // drag a row of the tree onto the middle of another one (into a folder) or its top
    function dragAndDrop(from: HTMLElement, to: HTMLElement, at = 0.5) {
      for (const [type, target] of [
        ['dragstart', from],
        ['dragover', to],
        ['drop', to],
      ] as [string, HTMLElement][]) {
        const rect = target.getBoundingClientRect();
        const event = new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + 4,
          clientY: rect.top + rect.height * at,
        });
        Object.defineProperty(event, 'dataTransfer', { value: { setData: () => {} } });
        target.dispatchEvent(event);
        fixture.detectChanges();
      }
    }
  });

  // The versions of the library: what is known about them, the better version for a fixture, the AI, the votes and a
  // profile from a file offered to the library
  describe('the fixture library', () => {
    let library$: FixtureLibraryService;

    // the RGB par of the library in two versions: the copy of the project and the best one, which does its mode
    // differently
    const best = {
      uuid: 'test/rgb-par~2',
      name: 'RGB par',
      manufacturerName: 'Test',
      mainCategory: 'Color Changer',
      origin: 'ai',
      state: 'open',
      usage: 3,
      versions: 2,
      best: true,
      modeStates: [{ shortName: '6ch', name: '6-channel', hash: 'b', state: 'open', good: 0, bad: 0 }],
    };
    const current = {
      ...best,
      uuid: 'test/rgb-par~1',
      origin: 'ofl',
      best: false,
      modeStates: [{ shortName: '6ch', name: '6-channel', hash: 'a', state: 'open', good: 0, bad: 0 }],
    };

    // the pars of the project are of a version of the library
    function parsOfVersion() {
      project.fixtureProfiles = project.fixtureProfiles.map((candidate) =>
        candidate.uuid === 'test/rgb-par' ? new FixtureProfile({ ...profile('test/rgb-par'), ...current }) : candidate
      );
      project.fixtures = project.fixtures.map((candidate) =>
        candidate.profileUuid === 'test/rgb-par' ? new Fixture({ ...candidate, profileUuid: 'test/rgb-par~1' }) : candidate
      );
      fixtureService.updateCachedFixtures();
    }

    async function loadVersion(uuid: string, metadata: any, json: any) {
      http.expectOne('fixtures?uuid=' + uuid).flush([metadata]);
      http.expectOne('fixture?uuid=' + uuid).flush(json);
      await update();
    }

    beforeEach(() => {
      library$ = TestBed.inject(FixtureLibraryService);
    });

    afterEach(() => {
      document.querySelectorAll('popover-container').forEach((popover) => popover.remove());

      // the votes the settings of a fixture of a version asked for
      http.match((request) => request.url.startsWith('fixture-vote')).forEach((request) => request.flush({ modes: [] }));
    });

    // a profile as the library answers it, without the uuid the profiles of the project have
    function json(name: string): any {
      const { uuid, ...rest } = profile(name);
      return rest;
    }

    it('marks a profile of the search by where it comes from, and lists the versions of its fixture to add one of', async () => {
      await open([...library, best]);

      const row = (Array.from(element().querySelectorAll('.list-group-flush > .list-group-item')) as HTMLElement[]).find((candidate) =>
        candidate.querySelector('.profile-library')
      );
      expect(row.textContent).toContain('designer.fixture-library.origin-ai');
      expect(row.textContent).toContain('designer.fixture-library.state-unconfirmed');

      await click(row.querySelector('.profile-versions'));
      http.expectOne('fixtures?fixture=test%2Frgb-par~2').flush([best, current]);
      await update();

      const popover = document.querySelector('popover-container');
      expect(popover.querySelectorAll('.fixture-version').length).toBe(2);

      (popover.querySelectorAll('.fixture-version-use')[1] as HTMLElement).click();
      await loadVersion('test/rgb-par~1', current, json('test/rgb-par'));

      expect(pool.selectedFixture.profileUuid).toBe('test/rgb-par~1');
      expect(document.querySelector('popover-container')).toBeNull();
    });

    it('adds a fixture in the mode asked for, if the profile has it', async () => {
      await open();

      pool.addFixture({ uuid: 'chauvet-dj/colorband-pix' }, '3ch');
      expect(pool.selectedFixture.modeShortName).toBe('3ch');

      // (else the one of the fixtures of the profile in the pool)
      pool.addFixture({ uuid: 'chauvet-dj/colorband-pix' }, '5ch');
      expect(pool.selectedFixture.modeShortName).toBe('6ch');
    });

    it("tells the user when the library doesn't have the profile, e.g. one newer than the library of a device", async () => {
      await open();

      pool.addFixture({ uuid: 'test/new~4' });
      await loadVersion('test/new~4', { uuid: 'test/new~4' }, null);
      pool.exchangeProfile({ uuid: 'test/new~4' });
      await loadVersion('test/new~4', { uuid: 'test/new~4' }, null);

      expect(error).toHaveBeenCalledTimes(2);
      expect(error.calls.argsFor(0)[0]).toBe('designer.fixture-library.load-error');
      expect(pool.fixturePool.length).toBe(5);
    });

    it('changes a fixture to the mode of the same name of another version, where several have as many channels', async () => {
      await open();

      const other = json('test/rgb-par');
      other.modes.unshift({ ...other.modes[0], name: 'Six', shortName: '6x' });
      pool.exchangeProfile({ uuid: 'test/rgb-par~3' }, [pool.fixturePool[0]]);
      await loadVersion('test/rgb-par~3', { uuid: 'test/rgb-par~3' }, other);

      expect(poolFixture('par-1').profileUuid).toBe('test/rgb-par~3');
      expect(poolFixture('par-1').modeShortName).toBe('6ch');
      expect(poolFixture('par-2').profileUuid).toBe('test/rgb-par');
    });

    it('marks a fixture for which the library has a better version once it knows, and changes it to that one', async () => {
      parsOfVersion();
      await open();
      expect(treeRow('Par 1').querySelector('.fixture-better-version')).toBeNull();

      // the versions arrive while the pool is open
      library$.checkVersions(project.fixtureProfiles);
      http.expectOne('fixtures?fixture=test%2Frgb-par~1').flush([best, current]);
      await update();

      expect(pool.getBetterVersion(poolFixture('par-1'))).toEqual({ reason: 'changed', version: best as any });
      expect(treeRow('Par 1').querySelector('.fixture-better-version')).not.toBeNull();
      expect(treeRow('Par 1').querySelector('.fixture-maintenance')).toBeNull();
      expect(treeRow('Head').querySelector('.fixture-better-version')).toBeNull();

      await click(treeRow('Par 2').querySelector('.fixture-better-version'));
      await loadVersion('test/rgb-par~2', best, json('test/rgb-par'));

      expect(pool.selectedFixture.uuid).toBe('par-2');
      expect(poolFixture('par-2').profileUuid).toBe('test/rgb-par~2');
      expect(poolFixture('par-2').modeShortName).toBe('6ch');
      expect(poolFixture('par-1').profileUuid).toBe('test/rgb-par~1');
      expect(treeRow('Par 2').querySelector('.fixture-better-version')).toBeNull();

      // the settings of a fixture tell why, and change it as well
      await click(treeRow('Par 1'));
      const hint: HTMLElement = element().querySelector('#settings .fixture-better-version-hint');
      expect(hint.textContent).toContain('designer.fixture-library.better-changed');

      await click(hint.querySelector('a'));
      expect(poolFixture('par-1').profileUuid).toBe('test/rgb-par~2');
    });

    it('shows what is known about the version of the fixture edited, and the state of each of its modes', async () => {
      parsOfVersion();
      const copy = fixtureService.getProfileByUuid('test/rgb-par~1');
      copy.modeStates = [{ shortName: '6ch', name: '6-channel', hash: 'a', state: 'problem', good: 0, bad: 1 }];
      await open();

      expect(element().querySelector('#settings .fixture-type-library').textContent).toContain('designer.fixture-library.origin-ofl');
      expect(selects()[1].options[0].textContent).toContain('· designer.fixture-library.state-problems-one');
      expect(pool.modeBadge(copy.modes[0])).toEqual({
        badge: { state: 'problems', count: 1 },
        key: 'designer.fixture-library.state-problems-one',
      });
      expect(pool.modeBadge(new FixtureMode({ name: '6ch' })).key).toBe('designer.fixture-library.state-problems-one');

      // the votes on its mode
      expect(http.match('fixture-vote?uuid=test%2Frgb-par~1').length).toBeGreaterThan(0);

      // the copy of an older project knows nothing of a version, but the versions of its fixture are there to change to
      await click(treeRow('Head'));
      expect(pool.modeBadge(pool.selectedFixtureProfile.modes[0])).toBeUndefined();

      await click(element().querySelector('#settings .fixture-versions-button'));
      http.expectOne('fixtures?fixture=test%2Fmoving-head').flush([{ uuid: 'test/moving-head~1', best: true }]);
      await update();

      (document.querySelector('popover-container .fixture-version-use') as HTMLElement).click();
      await loadVersion('test/moving-head~1', { uuid: 'test/moving-head~1' }, json('test/moving-head'));
      expect(poolFixture('head').profileUuid).toBe('test/moving-head~1');

      // a profile from a file is of no fixture of the library
      fixtureService.getProfileByUuid('test/moving-head~1').createdFromFile = true;
      await update();
      expect(element().querySelector('#settings .fixture-versions-button')).toBeNull();
    });

    it('has the AI improve the version of the fixture edited, for a user logged in, and changes the fixture to it', async () => {
      parsOfVersion();
      config.aiFixtures = true;
      const loggedIn = spyOn(TestBed.inject(UserService), 'isLoggedIn').and.returnValue(false);
      await open();

      expect(pool.canUseAi).toBe(false);
      loggedIn.and.returnValue(true);
      expect(pool.canUseAi).toBe(true);

      await click(element().querySelector('#settings .fixture-versions-button'));
      http.expectOne('fixtures?fixture=test%2Frgb-par~1').flush([best, current]);
      await update();

      (document.querySelector('popover-container .fixture-version-improve') as HTMLElement).click();

      expect(show.calls.mostRecent().args[0]).toBe(FixtureAiComponent);
      expect(show.calls.mostRecent().args[1]).toEqual({
        keyboard: false,
        ignoreBackdropClick: true,
        class: 'modal-lg',
        initialState: { parent: best, exchange: true },
      });

      // the improved version, in the project already
      const improved = new FixtureProfile({ ...profile('test/rgb-par'), uuid: 'test/rgb-par~5', origin: 'ai' });
      project.fixtureProfiles.push(improved);
      dialog.onClose.next({ profile: improved, mode: '6ch' });
      await update();

      expect(poolFixture('par-1').profileUuid).toBe('test/rgb-par~5');
      expect(poolFixture('par-2').profileUuid).toBe('test/rgb-par~1');
    });

    it('adds a missing profile from a file, or from the editor of the Open Fixture Library, where there is no AI', async () => {
      await open();
      expect(element().querySelector('.add-profile').classList).toContain('btn-primary');

      // the last row of the list, where the user looks who doesn't find the fixture, also when the search finds nothing
      const rows = () => element().querySelectorAll('.profiles-card .list-group-item');
      expect(rows()[rows().length - 1].querySelector('.add-profile')).not.toBeNull();

      pool.searchExpression = 'no such fixture';
      pool.filterProfiles();
      await update();
      expect(rows().length).toBe(1);
      expect(rows()[0].querySelector('.add-profile')).not.toBeNull();

      await click(element().querySelector('.add-profile'));
      expect(document.querySelector('popover-container .add-profile-ai')).toBeNull();
      expect(document.querySelector('popover-container .add-profile-file').classList).toContain('btn-primary');
      expect(document.querySelector('popover-container .add-profile-ofl').getAttribute('href')).toBe(
        'https://open-fixture-library.org/fixture-editor'
      );

      (document.querySelector('popover-container .add-profile-file') as HTMLElement).click();
      await update();
      expect(show.calls.mostRecent().args[0]).toBe(FixturePoolCreateFromFileComponent);
      expect(document.querySelector('popover-container')).toBeNull();
    });

    it('creates a missing profile with the AI, the first choice, and adds a fixture of it or of a version found', async () => {
      config.aiFixtures = true;
      config.aiAccount = 'host';
      await open();
      expect(pool.canUseAi).toBe(true);

      await click(element().querySelector('.add-profile'));
      const choices = Array.from(document.querySelectorAll('popover-container .add-profile-choice'));
      expect(choices.map((choice) => choice.classList.contains('add-profile-ai'))).toEqual([true, false, false]);
      expect(choices.map((choice) => choice.classList.contains('btn-primary'))).toEqual([true, false, false]);

      (choices[0] as HTMLElement).click();
      await update();
      expect(show.calls.mostRecent().args[1].initialState).toEqual({ parent: undefined, exchange: false });
      expect(document.querySelector('popover-container')).toBeNull();

      const made = new FixtureProfile({ ...profile('chauvet-dj/colorband-pix'), uuid: 'chauvet-dj/colorband-pix~9', name: 'Made' });
      project.fixtureProfiles.push(made);
      dialog.onClose.next({ profile: made, mode: '3ch' });
      await update();

      expect(pool.selectedFixture.profileUuid).toBe('chauvet-dj/colorband-pix~9');
      expect(pool.selectedFixture.modeShortName).toBe('3ch');

      dialog.onClose.next({ uuid: 'test/moving-head', mode: '6ch' });
      await update();
      expect(pool.selectedFixture.profileUuid).toBe('test/moving-head');

      dialog.onClose.next(undefined);
      await update();
      expect(pool.fixturePool.length).toBe(7);
    });

    it('offers no profile to the library while that is switched off', async () => {
      const fromFile = new FixtureProfile({ ...profile('test/rgb-par'), uuid: 'acme/par-64', name: 'Par 64', createdFromFile: true });
      project.fixtureProfiles = [...project.fixtureProfiles, fromFile];
      config.loginAvailable = true;
      await open();

      expect(FixturePoolComponent.offerEnabled).toBe(false);
      expect(pool.canOffer(fromFile)).toBe(false);
      expect(element().querySelector('#settings .fixture-offer-button')).toBeNull();
    });

    it('offers a profile from a file to the library, and changes its fixtures to the version it became', async () => {
      FixturePoolComponent.offerEnabled = true;
      const fromFile = new FixtureProfile({ ...profile('test/rgb-par'), uuid: 'acme/par-64', name: 'Par 64', createdFromFile: true });
      project.fixtureProfiles = [...project.fixtureProfiles, fromFile];
      project.fixtures = project.fixtures.map((candidate) =>
        candidate.profileUuid === 'test/rgb-par' ? new Fixture({ ...candidate, profileUuid: 'acme/par-64' }) : candidate
      );
      fixtureService.updateCachedFixtures();
      await open();

      // only for a user who can have an account
      expect(pool.canOffer(fromFile)).toBe(false);
      config.loginAvailable = true;
      await update();
      expect(pool.canOffer(fixtureService.getProfileByUuid('test/moving-head'))).toBe(false);

      await click(element().querySelector('#settings .fixture-offer-button'));
      expect(show.calls.mostRecent().args[0]).toBe(FixtureOfferComponent);
      expect(show.calls.mostRecent().args[1].initialState).toEqual({ profile: fromFile });

      const version = new FixtureProfile({ ...profile('test/rgb-par'), uuid: 'acme/par-64~1', origin: 'user' });
      project.fixtureProfiles.push(version);
      expect(pool.canOffer(version)).toBe(false);

      dialog.onClose.next(version);
      await update();

      expect(poolFixture('par-1').profileUuid).toBe('acme/par-64~1');
      expect(poolFixture('par-2').profileUuid).toBe('acme/par-64~1');
      expect(poolFixture('par-1').modeShortName).toBe('6ch');
      expect(poolFixture('head').profileUuid).toBe('test/moving-head');

      dialog.onClose.next(undefined);
      expect(poolFixture('par-1').profileUuid).toBe('acme/par-64~1');
    });
  });
});

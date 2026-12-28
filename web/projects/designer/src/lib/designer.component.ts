import {
  AfterViewInit,
  Component,
  ElementRef,
  HostBinding,
  HostListener,
  Input,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BsModalService } from 'ngx-bootstrap/modal';
import { DmxChannelsComponent } from './dmx-channels/dmx-channels.component';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { DesignerLayout } from './designer-layout';
import { PreviewComponent } from './preview/preview.component';
import { ProjectBrowserComponent } from './project/project-browser/project-browser.component';
import { ProjectImportComponent } from './project/project-import/project-import.component';
import { ProjectSaveComponent } from './project/project-save/project-save.component';
import { ProjectShareComponent } from './project/project-share/project-share.component';
import { ColorService } from './services/color.service';
import { ConfigService } from './services/config.service';
import { ErrorDialogService } from './services/error-dialog.service';
import { FixturePoolService } from './services/fixture-pool.service';
import { FixtureService } from './services/fixture.service';
import { HotkeyTargetExcludeService } from './services/hotkey-target-exclude.service';
import { IntroService } from './services/intro.service';
import { PresetService } from './services/preset.service';
import { ProjectDraftService } from './services/project-draft.service';
import { ProjectLoadService } from './services/project-load.service';
import { ProjectService } from './services/project.service';
import { SceneService } from './services/scene.service';
import { TimelineService } from './services/timeline.service';
import { UserEnsureLoginService } from './services/user-ensure-login.service';
import { UserService } from './services/user.service';
import { WarningDialogService } from './services/warning-dialog.service';
import { TimelineComponent } from './timeline/timeline.component';
import { UserRegisterComponent } from './user/user-register/user-register.component';
import { EffectService } from './services/effect.service';
import { HardwarePromoService } from './services/hardware-promo.service';
import { HardwarePromoDialogComponent } from './hardware-promo/hardware-promo-dialog.component';
import { getProjectLoadError } from './models/project-load-error';
import { UniverseConfig } from './models/universe-config';
import { UndoService } from './services/undo.service';
import { LayoutService } from './services/layout.service';
import { AiLooksService } from './services/ai-looks.service';
import { UserDevicesComponent } from './user/user-devices/user-devices.component';
import { EnginePreviewService } from './services/engine-preview.service';

@Component({
  selector: 'lib-designer',
  templateUrl: './designer.component.html',
  styleUrls: ['./designer.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: false,
})
export class DesignerComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input()
  set menuHeightPx(value: number) {
    this.configService.menuHeightPx = value;
    this.configService.menuHeightChanged.next();
  }

  @Input()
  set externalCompositionsAvailable(value: boolean) {
    this.timelineService.externalCompositionsAvailable = value;
  }

  @Input()
  set restUrl(value: string) {
    this.configService.restUrl = value;
  }

  @Input()
  set enableMediaLibrary(value: boolean) {
    this.configService.enableMediaLibrary = value;
  }

  @Input()
  set loginAvailable(value: boolean) {
    this.configService.loginAvailable = value;
  }

  @Input()
  set shareAvailable(value: boolean) {
    this.configService.shareAvailable = value;
  }

  @Input()
  set languageSwitch(value: boolean) {
    this.configService.languageSwitch = value;
  }

  @Input()
  set livePreview(value: boolean) {
    this.configService.livePreview = value;
  }

  @Input()
  set localProfiles(value: boolean) {
    this.configService.localProfiles = value;
  }

  @Input()
  set intro(value: boolean) {
    this.configService.intro = value;
    this.introService.refresh();
  }

  @Input()
  set aiLooks(value: boolean) {
    this.configService.aiLooks = value;
  }

  @Input()
  set aiFixtures(value: boolean) {
    this.configService.aiFixtures = value;
  }

  // the login of the designer, or the account of the host (see ConfigService.aiAccount)
  @Input()
  set aiAccount(value: 'designer' | 'host') {
    this.configService.aiAccount = value || 'designer';
  }

  @Input()
  set uniqueProjectNames(value: boolean) {
    this.configService.uniqueProjectNames = value;
  }

  @Input()
  set dropzoneChunking(value: boolean) {
    this.configService.dropzoneChunking = value;
  }

  @Input()
  set universes(value: UniverseConfig[]) {
    this.configService.universes = value || [];
  }

  @Input()
  set freeUniverseEdit(value: boolean) {
    this.configService.freeUniverseEdit = value;
  }

  @Input()
  set hardwarePromo(value: boolean) {
    this.configService.hardwarePromo = value;
  }

  // where engine.wasm is loaded from (see ConfigService.engineUrl): the host serves it
  @Input()
  set engineUrl(value: string) {
    this.configService.engineUrl = value || this.configService.engineUrl;
  }

  // projects are opened and saved without an account as well (see ConfigService.projectsWithoutLogin)
  @Input()
  set projectsWithoutLogin(value: boolean) {
    this.configService.projectsWithoutLogin = value;
  }

  // the project opened last is remembered under names of the host's own (see ConfigService.autoLoadKeyPrefix)
  @Input()
  set autoLoadKeyPrefix(value: string) {
    this.configService.autoLoadKeyPrefix = value || '';
  }

  // the size of the menu used in the designer
  private designerMenuSizePx = 34;

  private splitGutterSizePx = 13;

  public totalMenuHeightPx = 0;

  // the panels, split and folded
  private layout: DesignerLayout;

  // on a phone, the panels are stacked down the page (see LayoutService.compact)
  @HostBinding('class.designer-compact')
  get compact(): boolean {
    return this.layoutService.compact;
  }

  currentTab = 'properties';

  @ViewChild(PreviewComponent)
  previewComponent: PreviewComponent;

  @ViewChild(TimelineComponent)
  timelineComponent: TimelineComponent;

  constructor(
    private translateService: TranslateService,
    public projectService: ProjectService,
    public configService: ConfigService,
    private fixturePoolService: FixturePoolService,
    private hotkeyTargetExcludeService: HotkeyTargetExcludeService,
    private modalService: BsModalService,
    public userService: UserService,
    private userEnsureLoginService: UserEnsureLoginService,
    private projectLoadService: ProjectLoadService,
    private warningDialogService: WarningDialogService,
    private errorDialogService: ErrorDialogService,
    private fixtureService: FixtureService,
    private timelineService: TimelineService,
    public introService: IntroService,
    public presetService: PresetService,
    public colorService: ColorService,
    private effectService: EffectService,
    private hardwarePromoService: HardwarePromoService,
    public undoService: UndoService,
    public layoutService: LayoutService,
    public aiLooksService: AiLooksService,
    private enginePreviewService: EnginePreviewService,
    private projectDraftService: ProjectDraftService,
    private sceneService: SceneService,
    private elementRef: ElementRef
  ) {
    this.configService.menuHeightChanged.subscribe(() => {
      this.calcTotalMenuHeight();
    });

    // the panels are laid out again when they are folded or opened, and in another
    // language for the titles of the arrows
    this.layoutService.changed.subscribe(() => this.layout?.build());
    this.translateService.onLangChange.subscribe(() => this.layout?.build());

    // the panel of the AI looks takes room from the stage and the timeline, or gives it back
    this.aiLooksService.panelToggled.subscribe(() => setTimeout(() => this.onResize()));
  }

  private loadError(response: any) {
    console.error(response);
    const error = getProjectLoadError(response);
    this.errorDialogService.show(error.message, error.details).subscribe(() => {
      this.projectLoadService.new();
    });
  }

  ngOnInit() {
    // the lighting engine, which plays the preview and the DMX output (from where the host serves it, see engineUrl)
    this.enginePreviewService.load();

    this.hardwarePromoService.countSession();

    // two fingers on the touchpad don't go back a page (see designer.component.scss)
    document.documentElement.classList.add('designer-open');

    if (localStorage.getItem('language')) {
      this.translateService.use(localStorage.getItem('language'));
    } else {
      this.translateService.use('en');
    }

    this.calcTotalMenuHeight();

    const urlParams = new URLSearchParams(window.location.search);
    const projectId = urlParams.get('id');

    // the link of the mail to set a new password (the address loses it as soon as a project is loaded)
    const resetToken = urlParams.get('reset');
    if (resetToken && this.configService.loginAvailable) {
      this.userEnsureLoginService.setNewPassword(resetToken);
    }
    const projectName = urlParams.get('name');
    let shareToken = urlParams.get('token');

    // changes which were not saved: the ones of the project the address names, or the latest ones
    const linkedTemplate = Number.parseInt(projectId, 10) === ProjectLoadService.templateProjectId;
    this.projectDraftService.start(!projectId || linkedTemplate);

    if (linkedTemplate) {
      // a link to the template, like the designer put into the address up to October 2026 (and still kept in bookmarks
      // and the history of the browser): it starts a new project from the template, like opening the designer without
      // a link. Opened as the template itself, the audio files picked for its compositions were refused, as were saving
      // it (only an admin may change the template of everyone, from the projects)
      this.projectLoadService.template();
    } else if (projectId) {
      // load a project by query param ID
      if (!shareToken) {
        shareToken = '';
      }

      this.projectLoadService.load(Number.parseInt(projectId, 10), projectName, shareToken).subscribe(
        () => {},
        (response) => {
          this.loadError(response);
        }
      );
    } else if (
      (this.userService.isLoggedIn() || !this.configService.loginAvailable || this.configService.projectsWithoutLogin) &&
      (this.userService.getAutoLoadProjectId() || this.userService.getAutoLoadProjectName())
    ) {
      // restore the last saved project
      this.projectLoadService.load(this.userService.getAutoLoadProjectId(), this.userService.getAutoLoadProjectName()).subscribe(
        () => {},
        (response) => {
          this.loadError(response);
        }
      );
    } else {
      // load the new project template
      this.projectLoadService.template();
    }
  }

  ngOnDestroy() {
    this.projectDraftService.stop();
    document.documentElement.classList.remove('designer-open');
  }

  // Ask before the page is left with changes which are not saved. The browser asks in its own words, and only a user who
  // has done something on the page.
  @HostListener('window:beforeunload', ['$event'])
  handleBeforeUnload(event: any) {
    if (this.projectDraftService.hasUnsavedChanges()) {
      event.preventDefault();
      event.returnValue = true;
    }
  }

  private calcTotalMenuHeight() {
    // split.js already subtracts the gutters from the rows themselves, so
    // reserving another gutter here only left dead space under the timeline
    this.totalMenuHeightPx = this.designerMenuSizePx + this.configService.menuHeightPx;
  }

  // The tip about the AI looks below their button: shown once, as soon as the project has fixtures to design for, unless
  // the tour or the panel is open
  showAiTip(): boolean {
    return (
      this.configService.aiLooks &&
      !this.aiLooksService.panelOpen &&
      !this.introService.showIntro &&
      this.projectService.project?.fixtures.length > 0 &&
      !this.aiLooksService.tipSeen
    );
  }

  // the tip taken up (the panel opens) or put aside, for good
  closeAiTip(tryIt: boolean) {
    this.aiLooksService.dismissTip();

    if (tryIt) {
      this.aiLooksService.start();
    }
  }

  private onResize() {
    if (this.previewComponent) {
      this.previewComponent.onResize();
    }

    if (this.timelineComponent) {
      this.timelineComponent.onResize();
    }
  }

  ngAfterViewInit(): void {
    // Set up the splitter
    setTimeout(() => {
      this.layout = new DesignerLayout(
        this.elementRef.nativeElement,
        this.layoutService,
        this.translateService,
        this.splitGutterSizePx,
        this.onResize.bind(this)
      );
      this.layout.build();
    });
  }

  openTab(tab: string) {
    // open a side tab (e.g. effects, channels, settings, etc.)

    if (tab === 'settings') {
      this.fixtureService.settingsSelection = true;
    } else {
      this.fixtureService.settingsSelection = false;
    }

    if (tab === 'effects') {
      this.effectService.effectsOpen = true;
    } else {
      this.effectService.effectsOpen = false;
    }
    this.effectService.effectsOpenChanged.next();

    this.currentTab = tab;
  }

  openFixturePool() {
    this.fixturePoolService.open();
  }

  // The DMX channels with the values sent on them and a fader for each. They open over the lower part of the designer,
  // without darkening the rest, so that the preview above them shows what the faders do.
  openDmxChannels() {
    this.modalService.show(DmxChannelsComponent, { keyboard: true, backdrop: false, ignoreBackdropClick: true, class: 'modal-dmx' });
  }

  undo() {
    this.undoService.undo();
  }

  redo() {
    this.undoService.redo();
  }

  setProjectName(name: string) {
    if (this.projectService.project) {
      this.projectService.project.name = name;
    }
  }

  // the changes which are not saved are lost with the project: does the user want that? (without any, there is nothing to
  // ask)
  private letGoOfChanges(): Observable<boolean> {
    return this.projectDraftService.hasUnsavedChanges()
      ? this.warningDialogService.show('designer.misc.warning-proceed-unsaved')
      : of(true);
  }

  projectNew() {
    this.letGoOfChanges()
      .pipe(
        map((result) => {
          if (result) {
            this.projectLoadService.new();
          }
        })
      )
      .subscribe();
  }

  projectOpen() {
    this.letGoOfChanges()
      .pipe(
        map((result) => {
          if (result) {
            this.userEnsureLoginService.loginForProjects().subscribe(() => {
              this.modalService.show(ProjectBrowserComponent, { keyboard: true, ignoreBackdropClick: false });
            });
          }
        })
      )
      .subscribe();
  }

  projectSave() {
    this.userEnsureLoginService.loginForProjects().subscribe(() => {
      if (this.projectService.project.name) {
        // this project has been saved before -> just save it again
        this.projectService.save(this.projectService.project);
      } else {
        // this project has not yet been saved -> show the save as-dialog
        this.modalService.show(ProjectSaveComponent, { keyboard: true, ignoreBackdropClick: false });
      }
    });
  }

  projectSaveAs() {
    this.userEnsureLoginService.loginForProjects().subscribe(() => {
      this.modalService.show(ProjectSaveComponent, { keyboard: true, ignoreBackdropClick: false });
    });
  }

  userRegister() {
    this.modalService.show(UserRegisterComponent, { keyboard: true, ignoreBackdropClick: false });
  }

  // the devices linked with the account of the user (online only: a device holds its own account)
  userDevices() {
    this.modalService.show(UserDevicesComponent, { keyboard: true, ignoreBackdropClick: false, class: 'modal-lg' });
  }

  projectImport() {
    this.letGoOfChanges()
      .pipe(
        map((result) => {
          if (result) {
            this.modalService.show(ProjectImportComponent, { keyboard: true, ignoreBackdropClick: false });
          }
        })
      )
      .subscribe();
  }

  projectExport() {
    this.projectService.writeCompatibilityValues(this.projectService.project);

    // like it is saved, with the colors of the scenes, which Rocket Show shows them in on its Play screen
    const json = this.projectService.getSavedJson(this.projectService.project, 2);
    const element = document.createElement('a');
    element.setAttribute('href', 'data:text/json;charset=UTF-8,' + encodeURIComponent(json));
    element.setAttribute('download', this.projectService.project.name + '.rsd');
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);

    // the exported show has nowhere to be played yet -> point at the hardware
    if (this.hardwarePromoService.enabled) {
      this.modalService.show(HardwarePromoDialogComponent, { keyboard: true, ignoreBackdropClick: false });
    }
  }

  projectShare() {
    if (!this.projectService.project.id) {
      // a save is required first
      this.errorDialogService.show('designer.project.share-no-save').subscribe();
      return;
    }

    // ignore backdrop click, because selecting the link text will also close the modal
    this.modalService.show(ProjectShareComponent, { keyboard: true, ignoreBackdropClick: true });
  }

  @HostListener('document:keydown', ['$event'])
  handleKeyboardEvent(event: any) {
    if (this.handleUndoRedo(event)) {
      return;
    }

    if (this.handleSceneStep(event) || this.hotkeyTargetExcludeService.exclude(event)) {
      return;
    }

    if (event.key === 'p') {
      this.openFixturePool();

      // prevent checkboxes being toggled, if in focus e.g.
      event.stopPropagation();
      event.preventDefault();
    }

    if ((event.ctrlKey || event.metaKey) && event.key === 'n') {
      this.projectNew();
      event.stopPropagation();
      event.preventDefault();
    }

    if ((event.ctrlKey || event.metaKey) && event.key === 's') {
      this.projectSave();
      event.stopPropagation();
      event.preventDefault();
    }

    if ((event.ctrlKey || event.metaKey) && event.key === 'o') {
      this.projectOpen();
      event.stopPropagation();
      event.preventDefault();
    }
  }

  // The enter key plays the next scene of the list, shift+enter the one before: a cue after the other. It belongs to a
  // dialog or a menu which is open, and to the host outside of the designer. (The DMX channels leave the rest of the
  // designer to be used, and show what a scene puts on them.)
  private handleSceneStep(event: any): boolean {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) {
      return false;
    }

    const designer: HTMLElement = this.elementRef.nativeElement;
    // (the DMX channels, the only dialog the key passes, are in front of the designer rather than in it)
    const inDesigner =
      event.target === document ||
      event.target === document.body ||
      designer.contains(event.target) ||
      !!event.target.closest('modal-container');
    const dialogs = Array.from(document.querySelectorAll('modal-container')).filter((dialog) => !dialog.querySelector('.modal-dmx'));

    if (
      !inDesigner ||
      designer.getClientRects().length === 0 ||
      dialogs.length > 0 ||
      document.querySelector('.dropdown-menu.show') ||
      this.hotkeyTargetExcludeService.excludeEnter(event)
    ) {
      return false;
    }

    // holding the key down doesn't race through the scenes
    if (!event.repeat) {
      this.sceneService.stepScene(!event.shiftKey);
    }

    event.stopPropagation();
    event.preventDefault();

    return true;
  }

  // Undo and redo on ctrl/cmd+z and, both of the common ways to redo, on ctrl/cmd+y and
  // ctrl/cmd+shift+z. They are only left alone while the user types, where the browser
  // undoes what was typed; anything else which happens to be in focus (a checkbox of
  // the fixture list, a slider) has no undo of its own to get in the way of.
  private handleUndoRedo(event: any): boolean {
    if (!(event.ctrlKey || event.metaKey) || this.hotkeyTargetExcludeService.excludeTyping(event)) {
      return false;
    }

    const key = event.key.toLowerCase();

    if (key !== 'z' && key !== 'y') {
      return false;
    }

    if (key === 'y' || event.shiftKey) {
      this.redo();
    } else {
      this.undo();
    }

    event.stopPropagation();
    event.preventDefault();

    return true;
  }

  switchLanguage(language: string) {
    this.translateService.use(language);
    localStorage.setItem('language', language);
  }
}

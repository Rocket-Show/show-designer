import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { NgxBootstrapSliderModule } from 'ngx-bootstrap-slider';
import { AccordionModule } from 'ngx-bootstrap/accordion';
import { PopoverModule } from 'ngx-bootstrap/popover';
import { TypeaheadModule } from 'ngx-bootstrap/typeahead';
import { DropzoneModule } from 'ngx-dropzone-wrapper';
import { ToastrModule } from 'ngx-toastr';
import { ArraySortPipe } from './array-sort-pipe';
import { ColorPickerComponent } from './color-picker/color-picker.component';
import { DesignerComponent } from './designer.component';
import { EffectCurveAdvancedComponent } from './effect/effect-curve/effect-curve-advanced/effect-curve-advanced.component';
import { EffectCurveComponent } from './effect/effect-curve/effect-curve.component';
import { EffectComponent } from './effect/effect.component';
import { ErrorDialogComponent } from './error-dialog/error-dialog.component';
import { FixturePoolCreateFromFileComponent } from './fixture-pool/fixture-pool-create-from-file/fixture-pool-create-from-file.component';
import { FixturePoolEditUniversesComponent } from './fixture-pool/fixture-pool-edit-universes/fixture-pool-edit-universes.component';
import { FixturePoolComponent } from './fixture-pool/fixture-pool.component';
import { DmxChannelsComponent } from './dmx-channels/dmx-channels.component';
import { FixtureCapabilityChannelComponent } from './fixture/fixture-capability/fixture-capability-channel/fixture-capability-channel.component';
import { FixtureCapabilityColorWheelComponent } from './fixture/fixture-capability/fixture-capability-color-wheel/fixture-capability-color-wheel.component';
import { FixtureCapabilityColorComponent } from './fixture/fixture-capability/fixture-capability-color/fixture-capability-color.component';
import { FixtureCapabilityDimmerComponent } from './fixture/fixture-capability/fixture-capability-dimmer/fixture-capability-dimmer.component';
import { FixtureCapabilityPanTiltComponent } from './fixture/fixture-capability/fixture-capability-pan-tilt/fixture-capability-pan-tilt.component';
import { FixtureCapabilityPositionComponent } from './fixture/fixture-capability/fixture-capability-position/fixture-capability-position.component';
import { FixtureCapabilityFanComponent } from './fixture/fixture-capability/fixture-capability-fan/fixture-capability-fan.component';
import { FixtureCapabilityGobosComponent } from './fixture/fixture-capability/fixture-capability-gobos/fixture-capability-gobos.component';
import { FixtureCapabilityCommandComponent } from './fixture/fixture-capability/fixture-capability-command/fixture-capability-command.component';
import { FixtureCapabilityGoboWheelComponent } from './fixture/fixture-capability/fixture-capability-gobo-wheel/fixture-capability-gobo-wheel.component';
import { FixtureCapabilityComponent } from './fixture/fixture-capability/fixture-capability.component';
import { FixtureChannelComponent } from './fixture/fixture-channel/fixture-channel.component';
import { FixtureSettingsPositionComponent } from './fixture/fixture-settings/fixture-settings-position/fixture-settings-position.component';
import { StageDimensionComponent } from './fixture/fixture-settings/fixture-settings-stage/stage-dimension.component';
import { FixtureSettingsStageComponent } from './fixture/fixture-settings/fixture-settings-stage/fixture-settings-stage.component';
import { FixtureSettingsComponent } from './fixture/fixture-settings/fixture-settings.component';
import { FixtureComponent } from './fixture/fixture.component';
import { FixturePixelGridComponent } from './fixture/fixture-pixel-grid/fixture-pixel-grid.component';
import { GradientEditorComponent } from './gradient-editor/gradient-editor.component';
import { HardwarePromoBarComponent } from './hardware-promo/hardware-promo-bar.component';
import { HardwarePromoDialogComponent } from './hardware-promo/hardware-promo-dialog.component';
import { IconPickerComponent } from './icon-picker/icon-picker.component';
import { IntroComponent } from './intro/intro.component';
import { MasterDimmerComponent } from './master-dimmer/master-dimmer.component';
import { PresetSettingsComponent } from './preset/preset-settings/preset-settings.component';
import { PresetStepSettingsComponent } from './preset/preset-step/preset-step-settings/preset-step-settings.component';
import { PresetStepsSettingsComponent } from './preset/preset-step/preset-steps-settings/preset-steps-settings.component';
import { PresetStepComponent } from './preset/preset-step/preset-step.component';
import { PresetComponent } from './preset/preset.component';
import { PreviewComponent } from './preview/preview.component';
import { ProjectBrowserComponent } from './project/project-browser/project-browser.component';
import { ProjectImportComponent } from './project/project-import/project-import.component';
import { ProjectSaveComponent } from './project/project-save/project-save.component';
import { AiLooksComponent } from './ai/ai-looks/ai-looks.component';
import { ProjectShareComponent } from './project/project-share/project-share.component';
import { SceneSettingsComponent } from './scene/scene-settings/scene-settings.component';
import { SceneComponent } from './scene/scene.component';
import { CompositionSettingsComponent } from './timeline/composition-settings/composition-settings.component';
import { TimelineGridComponent } from './timeline/timeline-grid/timeline-grid.component';
import { TimelineTempoComponent } from './timeline/timeline-tempo/timeline-tempo.component';
import { MarkerSettingsComponent } from './timeline/marker-settings/marker-settings.component';
import { TimelineComponent } from './timeline/timeline.component';
import { UserLoginComponent } from './user/user-login/user-login.component';
import { UserPasswordResetComponent } from './user/user-password-reset/user-password-reset.component';
import { UserRegisterComponent } from './user/user-register/user-register.component';
import { WaitDialogComponent } from './wait-dialog/wait-dialog.component';
import { WarningDialogComponent } from './warning-dialog/warning-dialog.component';
import { DropzoneComponent } from './dropzone/dropzone.component';
import { TreeComponent } from './tree/tree.component';
import { SortablejsDirective } from './sortablejs/sortablejs.directive';
import { InlineEditComponent } from './inline-edit/inline-edit.component';
import { FixtureVersionBadgesComponent } from './fixture-library/fixture-version-badges/fixture-version-badges.component';
import { FixtureVersionsComponent } from './fixture-library/fixture-versions/fixture-versions.component';
import { FixtureVoteComponent } from './fixture-library/fixture-vote/fixture-vote.component';
import { FixtureAiComponent } from './fixture-library/fixture-ai/fixture-ai.component';
import { FixtureOfferComponent } from './fixture-library/fixture-offer/fixture-offer.component';
import { FixtureMaintenanceConfirmComponent } from './fixture-library/fixture-maintenance-confirm/fixture-maintenance-confirm.component';
import { UserDevicesComponent } from './user/user-devices/user-devices.component';
import { ColorService } from './services/color.service';
import { SCENE_COLOR_SOURCE } from './services/scene-color-source';
import { keepSliderValues } from './slider-value';

@NgModule({
  declarations: [
    DesignerComponent,
    WarningDialogComponent,
    PreviewComponent,
    EffectCurveComponent,
    EffectCurveAdvancedComponent,
    SceneComponent,
    TimelineComponent,
    FixtureCapabilityColorComponent,
    FixtureComponent,
    FixturePixelGridComponent,
    GradientEditorComponent,
    FixtureSettingsPositionComponent,
    FixtureCapabilityComponent,
    FixtureSettingsComponent,
    EffectComponent,
    FixturePoolComponent,
    DmxChannelsComponent,
    PresetComponent,
    MasterDimmerComponent,
    FixtureCapabilityDimmerComponent,
    TimelineGridComponent,
    TimelineTempoComponent,
    MarkerSettingsComponent,
    CompositionSettingsComponent,
    ArraySortPipe,
    FixtureCapabilityPanTiltComponent,
    FixtureCapabilityPositionComponent,
    FixtureCapabilityFanComponent,
    FixtureCapabilityGobosComponent,
    FixtureCapabilityCommandComponent,
    FixtureCapabilityGoboWheelComponent,
    FixtureCapabilityChannelComponent,
    FixtureChannelComponent,
    FixtureCapabilityColorWheelComponent,
    UserLoginComponent,
    UserPasswordResetComponent,
    UserRegisterComponent,
    ProjectBrowserComponent,
    WaitDialogComponent,
    ProjectImportComponent,
    ProjectShareComponent,
    ErrorDialogComponent,
    FixtureSettingsStageComponent,
    StageDimensionComponent,
    IntroComponent,
    PresetSettingsComponent,
    PresetStepComponent,
    PresetStepSettingsComponent,
    PresetStepsSettingsComponent,
    SceneSettingsComponent,
    ProjectSaveComponent,
    AiLooksComponent,
    FixturePoolCreateFromFileComponent,
    FixturePoolEditUniversesComponent,
    DropzoneComponent,
    SortablejsDirective,
    TreeComponent,
    InlineEditComponent,
    ColorPickerComponent,
    IconPickerComponent,
    HardwarePromoBarComponent,
    HardwarePromoDialogComponent,
    FixtureVersionBadgesComponent,
    FixtureVersionsComponent,
    FixtureVoteComponent,
    FixtureAiComponent,
    FixtureOfferComponent,
    FixtureMaintenanceConfirmComponent,
    UserDevicesComponent,
  ],

  exports: [DesignerComponent],
  imports: [
    RouterModule.forRoot([], {}),
    BrowserModule,
    BrowserAnimationsModule,
    FormsModule,
    NgxBootstrapSliderModule,
    TranslateModule,
    AccordionModule,
    PopoverModule,
    TypeaheadModule,
    DropzoneModule,
    ToastrModule.forRoot({
      newestOnTop: true,
    }),
  ],
  providers: [
    provideHttpClient(withInterceptorsFromDi()),
    // the colors of the scenes, saved with the project (see ProjectService.getSavedJson)
    { provide: SCENE_COLOR_SOURCE, useExisting: ColorService },
  ],
})
export class DesignerModule {
  constructor() {
    keepSliderValues();
  }
}

import { Injectable, NgZone, OnDestroy } from '@angular/core';

@Injectable({
  providedIn: 'root',
})
export class HotkeyTargetExcludeService implements OnDestroy {
  // the kinds of input the user types text into. The others (a checkbox of the fixture
  // list, a slider, a color field) only take clicks and keep the focus afterwards.
  private static readonly textInputTypes = [
    'text',
    'search',
    'url',
    'tel',
    'email',
    'password',
    'number',
    'date',
    'datetime-local',
    'month',
    'week',
    'time',
  ];

  // the kinds of input the enter key does nothing to
  private static readonly inputTypesWithoutEnter = ['checkbox', 'radio', 'range'];

  // Does the user get around with the tab key? As long as the mouse has not been used, too: what is in focus then did not
  // get there with a click. (:focus-visible does not tell: with the first key pressed, it matches what was clicked.)
  private tabbing = true;

  private tabListener = (event: KeyboardEvent) => {
    if (event.key === 'Tab') {
      this.tabbing = true;
    }
  };

  private mouseListener = () => {
    this.tabbing = false;
  };

  constructor(ngZone: NgZone) {
    // there is nothing to show for it
    ngZone.runOutsideAngular(() => {
      document.addEventListener('keydown', this.tabListener, { capture: true, passive: true });
      document.addEventListener('mousedown', this.mouseListener, { capture: true, passive: true });
    });
  }

  ngOnDestroy() {
    document.removeEventListener('keydown', this.tabListener, { capture: true });
    document.removeEventListener('mousedown', this.mouseListener, { capture: true });
  }

  // the fields which handle the keys of the designer themselves: the space bar opens a list,
  // the backspace deletes a character
  private static readonly fieldNames = ['INPUT', 'SELECT', 'TEXTAREA'];

  exclude(event: any): boolean {
    // don't react on certain targets (e.g. the user is inside an input field)
    if (!event.target) {
      return false;
    }

    return !!event.target.isContentEditable || HotkeyTargetExcludeService.fieldNames.indexOf(event.target.nodeName) >= 0;
  }

  // is the user typing into a field? Those bring their own way of reacting to the
  // keyboard, e.g. the undo of the browser, and keep it to themselves.
  excludeTyping(event: any): boolean {
    const target = event.target;

    if (!target) {
      return false;
    }

    if (target.isContentEditable || target.nodeName === 'TEXTAREA') {
      return true;
    }

    return target.nodeName === 'INPUT' && HotkeyTargetExcludeService.textInputTypes.indexOf((target.type || 'text').toLowerCase()) >= 0;
  }

  // Does the enter key mean something to what is in focus already? A button or a link is only pressed with it by a user
  // who got there with the keyboard: one who has just clicked it doesn't expect to do the same once more.
  excludeEnter(event: any): boolean {
    const target = event.target;

    if (!target?.nodeName || target === document) {
      return false;
    }

    if (target.nodeName === 'INPUT') {
      return HotkeyTargetExcludeService.inputTypesWithoutEnter.indexOf((target.type || 'text').toLowerCase()) < 0;
    }

    if (target.nodeName === 'A' || target.nodeName === 'BUTTON') {
      return this.tabbing;
    }

    return this.exclude(event) || target.getAttribute('role') === 'button';
  }
}

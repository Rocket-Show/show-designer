import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { ToastrService } from 'ngx-toastr';
import { Subject } from 'rxjs';

import { UserService } from '../../services/user.service';
import { UserPasswordResetComponent } from './user-password-reset.component';

// A new password for a user who forgot theirs: a link by mail, which opens the designer to set the new password
describe('UserPasswordResetComponent', () => {
  const keys = ['token', 'tokenExpiration', 'username'];
  let fixture: ComponentFixture<UserPasswordResetComponent>;
  let http: HttpTestingController;
  let hide: jasmine.Spy;
  let success: jasmine.Spy;

  function clearStorage() {
    for (const key of keys) {
      localStorage.removeItem(key);
    }
  }

  beforeEach(() => {
    clearStorage();
    hide = jasmine.createSpy('hide');
    success = jasmine.createSpy('success');

    TestBed.configureTestingModule({
      declarations: [UserPasswordResetComponent],
      imports: [FormsModule, TranslateModule.forRoot()],
      providers: [
        { provide: BsModalRef, useValue: { hide } },
        { provide: ToastrService, useValue: { success } },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpTestingController);
    TestBed.inject(TranslateService).use('de');
  });

  afterEach(() => {
    http.verify();
    clearStorage();
  });

  async function open(state: Partial<UserPasswordResetComponent>) {
    fixture = TestBed.createComponent(UserPasswordResetComponent);
    Object.assign(fixture.componentInstance, state);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  // the API says whether it can mail the link
  async function available(answer: boolean) {
    http.expectOne((request) => request.method === 'GET' && request.url === 'password-reset').flush({ available: answer });
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function type(id: string, value: string) {
    const input: HTMLInputElement = fixture.nativeElement.querySelector('#' + id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function submit() {
    fixture.nativeElement.querySelector('button[type=submit]').click();
    fixture.detectChanges();
  }

  function shown(selector: string): string {
    const element: HTMLElement = fixture.nativeElement.querySelector(selector);
    return element ? element.textContent.trim() : undefined;
  }

  it('mails a link to the address typed, in the language of the designer', async () => {
    await open({ mode: 'request', email: 'user@example.com' });
    await available(true);

    expect((fixture.nativeElement.querySelector('#resetEmail') as HTMLInputElement).value).toBe('user@example.com');
    submit();

    const request = http.expectOne((r) => r.method === 'POST' && r.url === 'password-reset');
    expect(request.request.body).toBe('email=user%40example.com&language=de');
    request.flush({});
    fixture.detectChanges();

    expect(fixture.componentInstance.mode).toBe('sent');
    expect(shown('.user-reset-sent')).toBe('designer.user.reset-sent');
    expect(hide).not.toHaveBeenCalled();

    // closed with OK
    submit();
    expect(hide).toHaveBeenCalled();
  });

  it('says so where the API can mail no link', async () => {
    await open({ mode: 'request', email: 'user@example.com' });
    await available(false);

    expect(shown('.user-reset-unavailable')).toBe('designer.user.error.mail-unavailable');
    expect(fixture.nativeElement.querySelector('#resetEmail')).toBeNull();
    expect(fixture.nativeElement.querySelector('button[type=submit]').disabled).toBe(true);
  });

  it('asks for the address', async () => {
    await open({ mode: 'request' });
    await available(true);

    submit();

    expect(shown('.user-reset-error')).toBe('designer.user.error.fill-all-fields');
  });

  it('says why no link was mailed', async () => {
    await open({ mode: 'request', email: 'user@example.com' });
    await available(true);
    submit();

    http.expectOne((r) => r.method === 'POST').flush({ error: 'reset-limit-reached' }, { status: 429, statusText: 'Too Many Requests' });
    fixture.detectChanges();

    expect(shown('.user-reset-error')).toBe('designer.user.error.reset-limit-reached');
    expect(fixture.componentInstance.mode).toBe('request');
    expect(fixture.componentInstance.working).toBe(false);
  });

  it('sets the new password with the token of the link, which logs the user in', async () => {
    const subject = new Subject<void>();
    const loggedIn = jasmine.createSpy('loggedIn');
    subject.subscribe(loggedIn);
    await open({ mode: 'confirm', token: 'abc123', subject });

    type('resetPassword', 'new s&cret');
    type('resetPasswordRepeat', 'new s&cret');
    await fixture.whenStable();
    submit();

    const request = http.expectOne((r) => r.method === 'POST' && r.url === 'password-reset-confirm');
    expect(request.request.body).toBe('token=abc123&password=new%20s%26cret');
    request.flush({ token: 'session', username: 'Moritz' });

    expect(TestBed.inject(UserService).isLoggedIn()).toBe(true);
    expect(TestBed.inject(UserService).username).toBe('Moritz');
    expect(hide).toHaveBeenCalled();
    expect(success).toHaveBeenCalledWith('designer.user.reset-done');
    expect(loggedIn).toHaveBeenCalled();
  });

  it('asks for the same new password twice', async () => {
    await open({ mode: 'confirm', token: 'abc123' });

    type('resetPassword', 'one');
    type('resetPasswordRepeat', 'other');
    await fixture.whenStable();
    submit();

    expect(shown('.user-reset-error')).toBe('designer.user.error.password-mismatch');
  });

  it('offers a new link where the link ran out', async () => {
    await open({ mode: 'confirm', token: 'old' });
    type('resetPassword', 'new');
    type('resetPasswordRepeat', 'new');
    await fixture.whenStable();
    submit();

    http.expectOne((r) => r.method === 'POST').flush({ error: 'reset-invalid' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(shown('.user-reset-error')).toContain('designer.user.error.reset-invalid');

    fixture.nativeElement.querySelector('.user-reset-new-link').click();
    fixture.detectChanges();
    await available(true);

    expect(fixture.componentInstance.mode).toBe('request');
    expect(fixture.nativeElement.querySelector('#resetEmail')).not.toBeNull();
    expect(TestBed.inject(UserService).isLoggedIn()).toBe(false);
  });
});

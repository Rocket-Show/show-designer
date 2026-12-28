import { Component, HostListener, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { BsModalRef } from 'ngx-bootstrap/modal';
import { ToastrService } from 'ngx-toastr';
import { Subject } from 'rxjs';
import { UserService } from '../../services/user.service';

// A new password for a user who forgot theirs: they ask for a link by mail (request), which opens the designer with
// the token of the link, where they set the new password (confirm). Setting it logs them in.
@Component({
  selector: 'lib-user-password-reset',
  templateUrl: './user-password-reset.component.html',
  standalone: false,
})
export class UserPasswordResetComponent implements OnInit {
  // request: the address to mail the link to, sent: the link is on its way, confirm: the new password
  mode: 'request' | 'sent' | 'confirm' = 'request';
  error = '';
  working = false;
  // whether the API can mail the link, once it said so
  available: boolean;

  // the address (e.g. the one typed into the login), the token of the link, the new password
  email = '';
  token = '';
  password = '';
  passwordRepeat = '';

  // emits, when logged in with the new password
  subject: Subject<void>;

  constructor(
    private bsModalRef: BsModalRef,
    private userService: UserService,
    private translateService: TranslateService,
    private toastrService: ToastrService
  ) {}

  ngOnInit() {
    if (this.mode === 'request') {
      this.checkAvailable();
    }
  }

  private checkAvailable() {
    this.userService.passwordResetAvailable().subscribe((available) => (this.available = available));
  }

  cancel() {
    this.bsModalRef.hide();
  }

  submit() {
    if (this.working) {
      return;
    }

    if (this.mode === 'request') {
      if (this.available) {
        this.sendLink();
      }
    } else if (this.mode === 'confirm') {
      this.setPassword();
    } else {
      this.cancel();
    }
  }

  // a link that ran out: a new one is asked for, to the address the user types
  requestNewLink() {
    this.mode = 'request';
    this.error = '';
    if (this.available === undefined) {
      this.checkAvailable();
    }
  }

  private sendLink() {
    this.error = '';

    if (!this.email.trim()) {
      this.error = 'fill-all-fields';
      return;
    }

    this.working = true;
    this.userService.requestPasswordReset(this.email.trim(), this.translateService.currentLang).subscribe({
      next: () => {
        this.working = false;
        this.mode = 'sent';
      },
      error: (response) => this.showError(response),
    });
  }

  private setPassword() {
    this.error = '';

    if (!this.password || !this.passwordRepeat) {
      this.error = 'fill-all-fields';
      return;
    }

    if (this.password !== this.passwordRepeat) {
      this.error = 'password-mismatch';
      return;
    }

    this.working = true;
    this.userService.confirmPasswordReset(this.token, this.password).subscribe({
      next: () => {
        this.working = false;
        this.bsModalRef.hide();
        this.translateService.get('designer.user.reset-done').subscribe((message) => this.toastrService.success(message));
        if (this.subject) {
          this.subject.next();
        }
      },
      error: (response) => this.showError(response),
    });
  }

  private showError(response: any) {
    this.error = response?.error?.error || 'internal';
    this.working = false;
  }

  @HostListener('document:keydown.enter', ['$event'])
  handleKeyboardEvent(event: any) {
    event?.preventDefault?.();
    this.submit();
  }
}

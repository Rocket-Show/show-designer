import { Component, HostListener, OnInit } from '@angular/core';
import { BsModalRef, BsModalService } from 'ngx-bootstrap/modal';
import { Subject } from 'rxjs';
import { UserService } from '../../services/user.service';
import { UserLoginComponent } from '../user-login/user-login.component';
import { UserPasswordResetComponent } from '../user-password-reset/user-password-reset.component';

@Component({
  selector: 'lib-user-register',
  templateUrl: './user-register.component.html',
  styleUrls: ['./user-register.component.css'],
  standalone: false,
})
export class UserRegisterComponent implements OnInit {
  error = '';
  registering = false;

  username = '';
  email = '';
  password = '';
  passwordRepeat = '';
  // the user wants to receive news and updates by email
  newsletter = false;

  // emits, when logged in
  subject: Subject<void>;

  constructor(private bsModalRef: BsModalRef, private modalService: BsModalService, private userService: UserService) {}

  ngOnInit() {}

  cancel() {
    this.bsModalRef.hide();
  }

  login() {
    this.bsModalRef.hide();
    this.modalService.show(UserLoginComponent, { keyboard: true, ignoreBackdropClick: false, initialState: { subject: this.subject } });
  }

  // the address has an account already: a link to set a new password for it
  forgotPassword() {
    this.bsModalRef.hide();
    this.modalService.show(UserPasswordResetComponent, {
      keyboard: true,
      ignoreBackdropClick: false,
      initialState: { mode: 'request', email: this.email, subject: this.subject },
    });
  }

  private emailIsValid(email: string): boolean {
    // tslint:disable-next-line:max-line-length
    const re =
      /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
    return re.test(String(email).toLowerCase());
  }

  register() {
    this.registering = true;
    this.error = '';

    if (!this.username || !this.email || !this.password || !this.passwordRepeat) {
      this.error = 'fill-all-fields';
      this.registering = false;
      return;
    }

    if (!this.emailIsValid(this.email)) {
      this.error = 'email-valid';
      this.registering = false;
      return;
    }

    if (this.password !== this.passwordRepeat) {
      this.error = 'password-mismatch';
      this.registering = false;
      return;
    }

    this.userService.register(this.email, this.username, this.password, this.newsletter).subscribe(
      () => {
        // automatically login after registering
        this.userService.login(this.email, this.password).subscribe(
          () => {
            this.registering = false;
            this.bsModalRef.hide();

            // go on with what the login was required for (e.g. saving the project)
            if (this.subject) {
              this.subject.next();
            }
          },
          (response) => this.showError(response)
        );
      },
      (response) => this.showError(response)
    );
  }

  private showError(response: any) {
    if (response.error && response.error.error) {
      this.error = response.error.error;
    } else {
      this.error = 'internal';
    }
    this.registering = false;
  }

  @HostListener('document:keydown.enter', ['$event'])
  handleKeyboardEvent(event: any) {
    this.register();
  }
}

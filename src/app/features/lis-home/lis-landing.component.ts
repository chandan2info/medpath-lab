import { Component, signal, computed, inject, ChangeDetectionStrategy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { UserSessionService } from '../../core/services/user-session.service';
import { ThemeService } from '../../core/services/theme.service';
import { HttpLoadingService } from '../../core/http/http-loading.service';

/** localStorage key used to remember the last username when "Remember me" is checked. */
const REMEMBERED_USERNAME_KEY = 'medpath.lis.rememberedUsername';

@Component({
  selector: 'app-lis-landing',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
    templateUrl: './lis-landing.component.html',
    styleUrl: './lis-landing.component.css',
})
export class LisLandingComponent implements OnInit {
  private readonly themeService = inject(ThemeService);
  private readonly httpLoading = inject(HttpLoadingService);

  username = '';
  password = '';
  remember = false;
  displayName = '';
  confirmPassword = '';
  setupRequired = signal<boolean | null>(null);
  setupStatusLoading = signal(true);
  setupStatusError = signal(false);
  setupError = signal(false);
  setupErrorMessage = signal('Unable to complete administrator setup. Please try again.');
  setupLoading = signal(false);
  setupUsernameError = signal(false);
  displayNameError = signal(false);
  setupPasswordError = signal(false);
  confirmPasswordError = signal(false);
  showPw   = signal(false);
  loginError = signal(false);
  loginErrorMessage = signal('Invalid username or password.');
  usernameError = signal(false);
  passwordError = signal(false);
  loginLoading = signal(false);
  mobileMenuOpen = signal(false);
  activeSection = signal('hero');

  /** No self-service reset flow exists yet — this drives an honest inline message instead of a dead link. */
  showForgotPasswordInfo = signal(false);

  /** Drives the sun/moon icon and a11y labels on the theme toggle. */
  protected readonly isDark = computed(() => this.themeService.theme() === 'dark');


  protected readonly testCats = [
    { name:'Blood tests',    icon:'droplet',           desc:'CBC, Sugar, Lipid profile & more',       bg:'#DCEAFE', fg:'#3B82F6' },
    { name:'Thyroid tests',  icon:'activity',          desc:'T3, T4, TSH & advanced panels',          bg:'#F1E4FB', fg:'#8B5CF6' },
    { name:'Liver function', icon:'heart-rate-monitor',desc:'LFT, liver enzymes & more',              bg:'#FDECD5', fg:'#F59E0B' },
    { name:'Diabetes tests', icon:'needle',            desc:'FBS, PPBS, HbA1c & more',                bg:'#FCE1E4', fg:'#EF4444' },
    { name:'Kidney function',icon:'lungs',             desc:'KFT, Creatinine, Urea & more',           bg:'#D8F2E8', fg:'#14B8A6' },
    { name:'Vitamin tests',  icon:'pill',              desc:'Vitamin D, B12 & more',                  bg:'#FDF1D6', fg:'#F0B429' },
  ];
  protected readonly stats = [
    { value:'10,000+',   label:'Happy patients',   icon:'users',        fg:'#1D9E75' },
    { value:'1,50,000+', label:'Tests conducted',  icon:'flask',        fg:'#3B82F6' },
    { value:'98.6%',     label:'Accurate results', icon:'target-arrow', fg:'#8B5CF6' },
    { value:'24–48 hrs', label:'Report delivery',  icon:'clock',        fg:'#F59E0B' },
  ];
  protected readonly whyCards = [
    { icon:'certificate',  title:'Certified lab',         desc:'NABL certified laboratory with the highest quality standards and accreditation.', bg:'#D8F2E8', fg:'#1D9E75' },
    { icon:'cpu',          title:'Advanced technology',   desc:'State-of-the-art diagnostic equipment for precise, reliable results every time.', bg:'#E0E7FF', fg:'#6366F1' },
    { icon:'stethoscope',  title:'Expert professionals',  desc:'Experienced pathologists and lab technicians overseeing every test.',              bg:'#FDECD5', fg:'#F59E0B' },
    { icon:'headset',      title:'Patient support',       desc:'We are here to help you at every step — from booking to report collection.',       bg:'#FCE1E4', fg:'#F43F5E' },
  ];

  constructor(
    private router: Router,
    private session: UserSessionService
  ) {
    const rememberedUsername = localStorage.getItem(REMEMBERED_USERNAME_KEY);
    if (rememberedUsername) {
      this.username = rememberedUsername;
      this.remember = true;
    }
  }

  ngOnInit(): void {
    void this.loadSetupStatus();
  }

  async loadSetupStatus(): Promise<void> {
    this.setupStatusLoading.set(true);
    this.setupStatusError.set(false);
    this.httpLoading.beginAction('Checking connection to MedPath…');
    try {
      this.setupRequired.set(await this.session.checkInitialSetup());
    } catch {
      this.setupRequired.set(null);
      this.setupStatusError.set(true);
    } finally {
      this.setupStatusLoading.set(false);
      this.httpLoading.endAction();
    }
  }

  async setupInitialAdministrator(): Promise<void> {
    const usernameInvalid = this.username.trim().length < 3 || this.username.trim().length > 40;
    const displayNameInvalid = this.displayName.trim().length < 2 || this.displayName.trim().length > 80;
    const passwordInvalid = this.password.length < 5 || this.password.length > 128;
    const confirmationInvalid = this.confirmPassword !== this.password || this.confirmPassword.length === 0;
    this.setupUsernameError.set(usernameInvalid);
    this.displayNameError.set(displayNameInvalid);
    this.setupPasswordError.set(passwordInvalid);
    this.confirmPasswordError.set(confirmationInvalid);
    if (usernameInvalid || displayNameInvalid || passwordInvalid || confirmationInvalid || this.setupLoading()) return;

    this.setupError.set(false);
    this.setupLoading.set(true);
    this.httpLoading.beginAction('Creating administrator account…');
    try {
      await this.session.setupInitialAdministrator(this.username, this.displayName, this.password);
      await this.router.navigate(['/dashboard/home']);
    } catch (error: any) {
      const status = error?.status;
      this.setupErrorMessage.set(
        status === 0 ? 'Unable to reach the MedPath server. Check the connection and try again.'
          : status === 409 ? 'Administrator setup has already been completed. Refreshing setup status…'
          : status === 400 ? 'Please check the details. Username, display name or password may not meet the requirements.'
          : 'Administrator setup failed. Please try again or contact support.'
      );
      this.setupError.set(true);
      if (status === 409) await this.loadSetupStatus();
    } finally {
      this.setupLoading.set(false);
      this.httpLoading.endAction();
    }
  }

  scrollToLogin(): void {
    this.activeSection.set('login-card');
    document.getElementById('login-card')?.scrollIntoView({ behavior:'smooth', block:'start' });
  }

  scrollToSection(sectionId: string): void {
    this.activeSection.set(sectionId);
    this.mobileMenuOpen.set(false);
    document.getElementById(sectionId)?.scrollIntoView({ behavior:'smooth', block:'start' });
  }

  togglePasswordVisibility(): void {
    this.showPw.set(!this.showPw());
  }

  toggleTheme(): void {
    this.themeService.toggle();
  }


  async login(): Promise<void> {
    const usernameEmpty = this.username.trim() === '';
    const passwordEmpty = this.password.trim() === '';
    this.usernameError.set(usernameEmpty);
    this.passwordError.set(passwordEmpty);
    if (usernameEmpty || passwordEmpty || this.loginLoading()) return;

    this.loginError.set(false);
    this.loginLoading.set(true);
    try {
      await this.session.login(this.username, this.password);
      if (this.remember) localStorage.setItem(REMEMBERED_USERNAME_KEY, this.username);
      else localStorage.removeItem(REMEMBERED_USERNAME_KEY);
      await this.router.navigate(['/dashboard/home']);
    } catch (error: any) {
      const status = error?.status;
      this.loginErrorMessage.set(
        status === 0 ? 'Unable to reach the MedPath server. Check the connection and try again.'
          : status === 401 ? 'Invalid username or password.'
          : status === 403 ? 'Your account is not permitted to sign in.'
          : 'Sign-in failed. Please try again or contact your administrator.'
      );
      this.loginError.set(true);
    } finally {
      this.loginLoading.set(false);
    }
  }
}
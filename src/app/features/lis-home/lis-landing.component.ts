import { Component, signal, computed, inject, ChangeDetectionStrategy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { UserSessionService, Operator } from '../../core/services/user-session.service';
import { IdentityApiService } from '../../core/auth/identity-api.service';
import { ThemeService } from '../../core/services/theme.service';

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
  private readonly identityApi = inject(IdentityApiService);

  username = '';
  displayName = '';
  setupRequired = signal(false);
  setupStatusLoading = signal(true);
  displayNameError = signal(false);
  password = '';
  remember = false;
  showPw   = signal(false);
  loginError = signal(false);
  loginErrorMessage = signal('Unable to sign in. Check your credentials and try again.');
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
    this.identityApi.setupStatus().subscribe({
      next: status => { this.setupRequired.set(status.setupRequired); this.setupStatusLoading.set(false); },
      error: () => this.setupStatusLoading.set(false),
    });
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


  login(): void {
    const normalizedUsername = this.username.trim();
    const normalizedDisplayName = this.displayName.trim();
    const usernameEmpty = normalizedUsername === '';
    const passwordEmpty = this.password.trim() === '';
    const displayNameEmpty = this.setupRequired() && normalizedDisplayName === '';
    this.usernameError.set(usernameEmpty);
    this.passwordError.set(passwordEmpty);
    this.displayNameError.set(displayNameEmpty);
    if (usernameEmpty || passwordEmpty || displayNameEmpty || this.setupStatusLoading()) return;

    this.loginError.set(false);
    this.loginLoading.set(true);
    const request = this.setupRequired()
      ? this.identityApi.setup(normalizedUsername, normalizedDisplayName, this.password)
      : this.identityApi.login(normalizedUsername, this.password);
    request.subscribe({
      next: response => {
        const displayName = response.displayName || response.username;
        const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
        const operator: Operator = {
          name: displayName,
          initials: initials || 'OP',
          role: response.role.replace(/_/g, ' '),
          labName: 'MedPath Diagnostics',
        };
        this.session.setAuthenticatedSession(response.accessToken, operator);
        if (this.remember) localStorage.setItem(REMEMBERED_USERNAME_KEY, normalizedUsername);
        else localStorage.removeItem(REMEMBERED_USERNAME_KEY);
        this.loginLoading.set(false);
        this.router.navigate(['/dashboard/home']);
      },
      error: error => {
        this.loginLoading.set(false);
        this.loginErrorMessage.set(error?.status === 0
          ? 'Cannot reach the local MedPath service. Start the backend and retry.'
          : this.setupRequired()
            ? 'Administrator setup failed. Check the details and try again.'
            : 'Sign-in failed. Check your username and password.');
        this.loginError.set(true);
      },
    });
  }
}
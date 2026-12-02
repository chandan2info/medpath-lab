import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { SettingsComponent } from './settings.component';
import { UserSessionService } from '../../core/services/user-session.service';
import { ThemeService } from '../../core/services/theme.service';
import { CursorPreferenceService } from '../../core/services/cursor-preference.service';
import { PdfPreferencesService } from '../../core/services/pdf-preferences.service';
import { InteractionPreferencesService } from '../../core/services/interaction-preferences.service';

describe('SettingsComponent operating mode', () => {
  let http: HttpTestingController;
  let component: SettingsComponent;
  let profile: ReturnType<typeof signal<any>>;
  let permissions: Set<string>;
  let refreshProfile: jasmine.Spy;

  beforeEach(() => {
    profile = signal({ userId: 'admin-1', username: 'admin', displayName: 'Admin', role: 'ADMINISTRATOR', permissions: ['SETTINGS_MANAGE'] });
    permissions = new Set(['SETTINGS_MANAGE']);
    refreshProfile = jasmine.createSpy('refreshProfile').and.resolveTo();
    const sessionStub = {
      profile: profile.asReadonly(),
      hasPermission: (permission: string) => permissions.has(permission),
      refreshProfile,
      logout: jasmine.createSpy('logout').and.resolveTo(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        { provide: UserSessionService, useValue: sessionStub },
        { provide: ThemeService, useValue: { paletteOptions: [], palette: signal('teal'), theme: signal('light'), toggle: jasmine.createSpy(), setPalette: jasmine.createSpy() } },
        { provide: CursorPreferenceService, useValue: { enabled: signal(false), shape: signal('classic'), color: signal('#000000'), toggle: jasmine.createSpy(), setColor: jasmine.createSpy(), setShape: jasmine.createSpy(), resetColor: jasmine.createSpy() } },
        { provide: PdfPreferencesService, useValue: { customSettingsEnabled: signal(false), setCustomSettingsEnabled: jasmine.createSpy() } },
        { provide: InteractionPreferencesService, useValue: { isEnabled: () => false, toggle: jasmine.createSpy() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    component = TestBed.runInInjectionContext(() => new SettingsComponent());
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('shows operating mode controls only for an administrator with SETTINGS_MANAGE', () => {
    expect(component.canManageOperatingMode()).toBeTrue();
    profile.set({ userId: 'staff-1', username: 'tech', displayName: 'Tech', role: 'LAB_TECHNICIAN', permissions: [] });
    permissions.clear();
    expect(component.canManageOperatingMode()).toBeFalse();
    profile.set({ userId: 'staff-2', username: 'staff', displayName: 'Staff', role: 'RECEPTIONIST', permissions: ['SETTINGS_MANAGE'] });
    permissions.add('SETTINGS_MANAGE');
    expect(component.canManageOperatingMode()).toBeFalse();
  });

  it('loads the current mode, confirms the change, updates the API and refreshes permissions', async () => {
    const loading = component.ngOnInit();
    http.expectOne('/api/v1/system/settings/operating-mode').flush({ multiStaffEnabled: false, mode: 'SINGLE_OPERATOR' });
    await loading;
    expect(component.operatingMode()).toBeFalse();

    component.requestModeChange();
    expect(component.pendingMode()).toBeTrue();
    const saving = component.confirmModeChange();
    const request = http.expectOne('/api/v1/system/settings/operating-mode');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ multiStaffEnabled: true });
    request.flush({ multiStaffEnabled: true, mode: 'MULTI_STAFF' });
    await saving;

    expect(component.operatingMode()).toBeTrue();
    expect(component.pendingMode()).toBeNull();
    expect(refreshProfile).toHaveBeenCalled();
  });

  it('keeps the displayed mode unchanged when the server rejects an update', async () => {
    const loading = component.ngOnInit();
    http.expectOne('/api/v1/system/settings/operating-mode').flush({ multiStaffEnabled: false, mode: 'SINGLE_OPERATOR' });
    await loading;
    component.requestModeChange();
    const saving = component.confirmModeChange();
    http.expectOne('/api/v1/system/settings/operating-mode').flush(
      { message: 'Forbidden' }, { status: 403, statusText: 'Forbidden' }
    );
    await saving;
    expect(component.operatingMode()).toBeFalse();
    expect(component.modeError()).toContain('Only an administrator');
    expect(component.pendingMode()).toBeNull();
  });
});

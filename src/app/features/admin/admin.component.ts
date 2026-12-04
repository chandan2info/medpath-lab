import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UserSessionService } from '../../core/services/user-session.service';

interface AdminSystemInfo { application?: string; service?: string; mode?: string; status?: string; }
interface AdminActivity { timestamp: string; actor: string; deletedFiles: number; }

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-page">
      <header class="admin-heading">
        <div class="admin-heading-icon"><i class="ti ti-shield-check"></i></div>
        <div><h1>Administrator Center</h1><p>Manage users, access, operating mode, data and system activities.</p></div>
        <span class="admin-role"><i class="ti ti-shield-lock"></i> Administrator</span>
      </header>

      <div class="admin-stats">
        <article class="stat-card stat-users"><span class="stat-icon"><i class="ti ti-user-shield"></i></span><div><small>Access</small><strong>Administrator</strong><span>Permission verified</span></div></article>
        <article class="stat-card stat-data"><span class="stat-icon"><i class="ti ti-database"></i></span><div><small>Storage</small><strong>Excel</strong><span>Local-first · Phase 1</span></div></article>
        <article class="stat-card stat-activity"><span class="stat-icon"><i class="ti ti-activity"></i></span><div><small>Recorded admin actions</small><strong>{{ activities().length }}</strong><span>Data reset audit entries</span></div></article>
        <article class="stat-card stat-mode"><span class="stat-icon"><i class="ti ti-user-check"></i></span><div><small>Operating mode</small><strong>Single-Operator</strong><span>Active in Phase 1</span></div></article>
      </div>

      <div class="admin-section-label"><h2>Quick Actions</h2><span>Administration & maintenance</span></div>
      <div class="admin-quick-actions">
        <button type="button" class="quick-action" (click)="scrollTo('data-management')"><i class="ti ti-trash"></i><strong>Reset Test Data</strong><small>Development / test only</small></button>
        <button type="button" class="quick-action" (click)="scrollTo('activity-logs')"><i class="ti ti-file-text"></i><strong>View Activity Logs</strong><small>Recorded admin actions</small></button>
        <a class="quick-action" routerLink="/dashboard/settings"><i class="ti ti-test-pipe"></i><strong>Manage Test Master</strong><small>Catalogue configuration</small></a>
        <button type="button" class="quick-action is-disabled" disabled><i class="ti ti-users"></i><strong>User Management</strong><small>Available in a later phase</small></button>
        <button type="button" class="quick-action is-disabled" disabled><i class="ti ti-device-floppy"></i><strong>Backups</strong><small>Backup API not yet available</small></button>
      </div>

      <div class="admin-content-grid">
        <section class="admin-panel data-panel" id="data-management">
          <div class="panel-heading"><span class="panel-icon"><i class="ti ti-database-cog"></i></span><div><h2>Data Management</h2><p>Manage application data for testing and maintenance.</p></div></div>
          <div class="reset-card">
            <span class="reset-icon"><i class="ti ti-trash"></i></span>
            <div class="reset-copy"><h3>Reset Test Data</h3><p>Permanently deletes test workflow records (patients, visits, orders, billing, samples, results and reports). Test Master, settings and administrator accounts are preserved.</p></div>
            <button type="button" class="reset-button" [disabled]="!resetEnabled() || resetLoading() || resetRunning()" (click)="showResetDialog.set(true)"><i class="ti ti-refresh"></i>{{ resetEnabled() ? 'Reset Test Data' : 'Reset Disabled' }}</button>
          </div>
          <div class="info-note"><i class="ti ti-info-circle"></i><span>{{ resetEnabled() ? 'This action is intended for development and testing only. Ensure required data is backed up before continuing.' : 'The backend safety setting MEDPATH_ALLOW_DATA_RESET is disabled. This destructive action cannot be started.' }}</span></div>
          @if (resetMessage()) { <p class="feedback success" role="status">{{ resetMessage() }}</p> }
          @if (resetError()) { <p class="feedback error" role="alert">{{ resetError() }}</p> }
        </section>

        <section class="admin-panel activity-panel" id="activity-logs">
          <div class="panel-heading"><span class="panel-icon"><i class="ti ti-list-details"></i></span><div><h2>Recent Admin Activity</h2><p>Administrative actions recorded by the backend.</p></div></div>
          <div class="activity-table-wrap">
            <table><thead><tr><th>Date & Time</th><th>Admin</th><th>Activity</th><th>Details</th></tr></thead>
              <tbody>
                @for (item of activities(); track item.timestamp) {
                  <tr><td>{{ item.timestamp | date:'dd MMM yyyy, hh:mm a' }}</td><td>{{ item.actor }}</td><td><span class="activity-type"><i class="ti ti-trash"></i> Test Data Reset</span></td><td>{{ item.deletedFiles }} files removed</td></tr>
                } @empty { <tr><td colspan="4" class="empty-state">{{ activityLoading() ? 'Loading activity…' : 'No administrative activity has been recorded yet.' }}</td></tr> }
              </tbody>
            </table>
          </div>
          @if (activityError()) { <p class="feedback error">{{ activityError() }}</p> }
          <button type="button" class="text-action" (click)="loadActivities()" [disabled]="activityLoading()"><i class="ti ti-refresh"></i> Refresh activity</button>
        </section>

        <section class="admin-panel storage-panel">
          <div class="panel-heading"><span class="panel-icon"><i class="ti ti-database"></i></span><div><h2>Storage & Backup</h2><p>Excel storage status and backup management.</p></div></div>
          <dl class="system-list"><div><dt>Storage Mode</dt><dd>Local (Excel)</dd></div><div><dt>Application Phase</dt><dd>Phase 1 · Local-First</dd></div><div><dt>Data location</dt><dd>Configured backend storage root</dd></div></dl>
          <div class="info-note"><i class="ti ti-info-circle"></i><span>Backup creation and opening local folders will be enabled after secure desktop/backend integration is available.</span></div>
        </section>

        <section class="admin-panel master-panel" id="master-data">
          <div class="panel-heading"><span class="panel-icon"><i class="ti ti-stack-2"></i></span><div><h2>Master Data · Test Master</h2><p>Manage the laboratory test catalogue and packages.</p></div></div>
    @if (canManageTestCatalog()) {
      <section class="settings-card test-catalog-card" aria-labelledby="test-catalog-heading">
        <div class="settings-card-head">
          <i class="ti ti-file-spreadsheet settings-card-icon" aria-hidden="true"></i>
          <div>
            <h2 id="test-catalog-heading" class="settings-card-title">Test Master</h2>
            <p class="settings-card-sub">Upload your laboratory's Test Master Excel workbook. Active tests, prices, turnaround times, sample types and preparation instructions will update from the uploaded file.</p>
          </div>
        </div>
        <div class="mode-row">
          <div class="mode-row-text">
            <span class="theme-label">Current catalogue</span>
            <span class="theme-desc">{{ testCatalogLoading() ? 'Checking workbook…' : testCatalogConfigured() ? testCatalogActiveCount() + ' active tests configured' : 'Not configured yet' }}</span>
          </div>
          <span class="admin-access-state"><i class="ti ti-shield-check" aria-hidden="true"></i> Admin only</span>
        </div>
        <div class="catalog-upload">
          <label class="theme-label" for="admin-test-master-file">Test Master workbook (.xlsx)</label>
          <input id="admin-test-master-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            (change)="onTestMasterFileSelected($event)" [disabled]="testCatalogUploading()" />
          <p class="theme-desc">Required worksheet: <strong>Tests</strong> (id, name, category, pricePaise, tatHours, tubeType, sampleType, preparation, active). Optional package worksheets: <strong>Packages</strong> (id, name, category, description, pricePaise, tatHours, active) and <strong>PackageTests</strong> (packageId, testId, required). Each package mapping must reference an active test ID from Tests. All worksheets are validated before the workbook is replaced.</p>
          @if (testCatalogFileName()) { <span class="theme-desc">Selected: {{ testCatalogFileName() }}</span> }
          <div class="mode-switch-control">
            <button type="button" class="mode-confirm-submit" [disabled]="!testCatalogFile() || testCatalogUploading()" (click)="uploadTestMaster()">
              {{ testCatalogUploading() ? 'Validating and uploading…' : 'Upload Test Master' }}
            </button>
            <button type="button" class="mode-confirm-cancel" [disabled]="testCatalogLoading() || testCatalogUploading()" (click)="downloadTestMasterTemplate()">
              Download template
            </button>
          </div>
        </div>
        @if (testCatalogMessage()) { <p class="mode-feedback" role="status">{{ testCatalogMessage() }}</p> }
        @if (testCatalogError()) { <p class="mode-feedback mode-feedback-error" role="alert">{{ testCatalogError() }}</p> }
      </section>
    }


        </section>
        <section class="admin-panel system-panel">
          <div class="panel-heading"><span class="panel-icon"><i class="ti ti-info-circle"></i></span><div><h2>System Information</h2><p>Application and environment details.</p></div></div>
          <div class="system-grid"><div><i class="ti ti-code"></i><span><small>Application</small><strong>{{ systemInfo()?.application || 'MedPath LIS' }}</strong></span></div><div><i class="ti ti-tag"></i><span><small>Version</small><strong>Phase 1 (Local-First)</strong></span></div><div><i class="ti ti-database"></i><span><small>Storage</small><strong>Excel</strong></span></div><div><i class="ti ti-settings"></i><span><small>Operating Mode</small><strong class="mode-pill">Single-Operator (Active)</strong></span></div></div>
          @if (systemError()) { <p class="feedback error">{{ systemError() }}</p> }
        </section>
      </div>
    </section>

    @if (showResetDialog()) {
      <div class="dialog-backdrop" role="presentation" (click)="closeResetDialog()">
        <section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title" (click)="$event.stopPropagation()">
          <span class="dialog-warning"><i class="ti ti-alert-triangle"></i></span><h2 id="reset-dialog-title">Permanently reset all test data?</h2>
          <p>This cannot be undone. Type the exact phrase below to continue.</p>
          <label for="admin-reset-confirm">Confirmation phrase</label>
          <input id="admin-reset-confirm" type="text" autocomplete="off" [value]="confirmation()" (input)="confirmation.set($any($event.target).value)" placeholder="DELETE ALL TEST DATA">
          <div class="dialog-actions"><button type="button" class="cancel-button" (click)="closeResetDialog()" [disabled]="resetRunning()">Cancel</button><button type="button" class="reset-button" [disabled]="confirmation() !== 'DELETE ALL TEST DATA' || resetRunning()" (click)="resetTestData()">{{ resetRunning() ? 'Resetting…' : 'Permanently delete data' }}</button></div>
        </section>
      </div>
    }
  `,
  styles: [`
    :host{display:block;color:var(--text-primary);font-family:var(--font-sans,system-ui,sans-serif)}.admin-page{width:100%;max-width:1500px;margin:0 auto;padding:2px 0 28px}
    .admin-heading{display:flex;align-items:center;gap:13px;margin:0 0 21px;padding:0 0 16px;border-bottom:1px solid var(--border)}.heading-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:11px;background:var(--primary-xlight);color:var(--primary-dark);font-size:21px;flex:0 0 auto}.admin-heading h1{margin:0 0 3px;font-size:23px;line-height:1.25;font-weight:700;letter-spacing:-.025em;color:var(--text-primary)}.admin-heading p{margin:0;color:var(--text-secondary);font-size:12px}.admin-role{margin-left:auto;padding:7px 10px;border:1px solid var(--border);border-radius:20px;background:var(--bg-surface);color:var(--text-secondary);font-size:10px;font-weight:600}
    .overview-section,.quick-section{margin-bottom:20px}.section-heading{margin:0 0 10px}.section-heading h2{margin:0 0 2px;font-size:15px;font-weight:700;color:var(--text-primary)}.section-heading p{margin:0;font-size:10px;color:var(--text-secondary)}.overview-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}.overview-card{display:flex;align-items:center;gap:11px;min-height:82px;padding:12px;border:1px solid var(--border);border-radius:var(--radius-lg,12px);background:var(--bg-surface);box-shadow:var(--shadow-card)}.overview-card>i{width:38px;height:38px;display:grid;place-items:center;flex:0 0 auto;border-radius:10px;background:var(--primary-xlight);color:var(--primary-dark);font-size:20px}.overview-card div{display:grid;gap:3px;min-width:0}.overview-card small,.overview-card span{font-size:10px;color:var(--text-secondary)}.overview-card strong{font-size:14px;line-height:1.2;color:var(--text-primary);overflow-wrap:anywhere}.overview-card:nth-child(2)>i{background:var(--color-accent-soft);color:var(--color-accent)}.overview-card:nth-child(3)>i{background:var(--accent-light);color:var(--primary-dark)}.overview-card:nth-child(4)>i{background:var(--secondary-xlight);color:var(--secondary-dark)}
    .quick-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.quick-link{display:flex;align-items:center;gap:10px;min-width:0;padding:11px 12px;border:1px solid var(--border);border-radius:var(--radius-lg,12px);background:var(--bg-surface);color:var(--text-primary);text-align:left;box-shadow:var(--shadow-sm);cursor:pointer;transition:all var(--transition-fast)}.quick-link:hover{border-color:var(--primary);box-shadow:var(--shadow-card);transform:translateY(-1px)}.quick-link>i:first-child{width:34px;height:34px;display:grid;place-items:center;flex:0 0 auto;border-radius:9px;background:var(--primary-xlight);color:var(--primary-dark);font-size:18px}.quick-link>span{display:grid;gap:3px;min-width:0}.quick-link strong{font-size:11px;font-weight:700}.quick-link small{font-size:9px;color:var(--text-secondary)}.quick-link>i:last-child{margin-left:auto;color:var(--text-tertiary);font-size:15px}
    .admin-content-grid{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:13px;align-items:start}.admin-panel{min-width:0;padding:16px;border:1px solid var(--border);border-radius:var(--radius-lg,12px);background:var(--bg-surface);box-shadow:var(--shadow-card)}.panel-heading{display:flex;align-items:center;gap:10px;margin-bottom:14px}.panel-heading-spread{justify-content:space-between}.panel-heading-main{display:flex;align-items:center;gap:10px}.panel-icon{width:35px;height:35px;display:grid;place-items:center;flex:0 0 auto;border-radius:9px;background:var(--primary-xlight);color:var(--primary-dark);font-size:18px}.warning-panel-icon{background:var(--secondary-xlight);color:var(--color-danger)}.panel-heading h2{margin:0 0 3px;font-size:14px;font-weight:700;color:var(--text-primary)}.panel-heading p{margin:0;font-size:10px;color:var(--text-secondary)}
    .master-panel{grid-column:1;grid-row:1}.data-panel{grid-column:2;grid-row:1}.catalog-status{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 11px;margin-bottom:11px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}.catalog-status>div{display:grid;gap:3px}.catalog-status strong{font-size:11px;color:var(--text-primary)}.catalog-status span{font-size:10px;color:var(--text-secondary)}.permission-label{padding:5px 8px;border-radius:18px;background:var(--primary-xlight);color:var(--primary-dark)!important;font-size:9px!important;font-weight:650;white-space:nowrap}
    .catalog-upload{padding:12px;border:1px dashed var(--border-strong);border-radius:9px;background:var(--bg-surface)}.catalog-upload label{display:block;margin:0 0 6px;font-size:11px;font-weight:700;color:var(--text-primary)}.catalog-upload p{margin:0 0 10px;font-size:10px;line-height:1.55;color:var(--text-secondary)}.catalog-upload input{display:block;width:100%;padding:8px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface-alt);color:var(--text-primary);font:inherit;font-size:10px}.selected-file{display:flex;gap:6px;margin-top:8px;color:var(--primary-dark);font-size:10px;overflow-wrap:anywhere}.catalog-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:11px}
    .primary-button,.secondary-button,.danger-button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:7px 11px;border:1px solid transparent;border-radius:8px;font:600 10px var(--font-sans,system-ui,sans-serif);cursor:pointer}.primary-button{background:var(--primary-dark);color:var(--text-on-primary);box-shadow:var(--shadow-btn)}.secondary-button{border-color:var(--border-strong);background:var(--bg-surface);color:var(--text-primary)}.danger-button{background:var(--color-danger);color:#fff}.primary-button:disabled,.secondary-button:disabled,.danger-button:disabled{opacity:.45;cursor:not-allowed}
    .permission-warning{padding:11px;border-radius:8px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:10px}.maintenance-card{display:grid;gap:11px;padding:12px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}.maintenance-card h3{margin:0 0 5px;font-size:12px;font-weight:700;color:var(--text-primary)}.maintenance-card p{margin:0;font-size:10px;line-height:1.55;color:var(--text-secondary)}.availability-label{justify-self:start;padding:5px 8px;border-radius:18px;background:var(--bg-surface);color:var(--text-secondary);font-size:9px;font-weight:650}.availability-label.available{background:var(--accent-light);color:var(--primary-dark)}.maintenance-card .danger-button{justify-self:start}.notice{display:flex;gap:7px;margin-top:10px;padding:9px;border-radius:8px;background:var(--primary-xlight);color:var(--text-secondary);font-size:9px;line-height:1.5}.notice i{color:var(--primary-dark);font-size:14px;flex:0 0 auto}
    .activity-panel{grid-column:1/-1;grid-row:2}.refresh-button{display:inline-flex;align-items:center;gap:5px;padding:6px 9px;border:1px solid var(--border);border-radius:7px;background:var(--bg-surface);color:var(--primary-dark);font:600 10px var(--font-sans,system-ui,sans-serif);cursor:pointer}.refresh-button:disabled{opacity:.5}.activity-table-wrap{overflow:auto;border:1px solid var(--border);border-radius:8px}table{width:100%;border-collapse:collapse;font-size:10px}th{text-align:left;padding:9px 10px;background:var(--bg-surface-alt);color:var(--text-primary);font-size:9px;font-weight:700;white-space:nowrap}td{padding:10px;border-top:1px solid var(--border);color:var(--text-secondary)}tbody tr:hover{background:var(--bg-surface-alt)}.activity-type{color:var(--color-danger);font-size:10px;font-weight:700;white-space:nowrap}.empty-state{text-align:center;padding:22px;color:var(--text-secondary)}
    .system-panel{grid-column:1/-1;grid-row:3}.system-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:7px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}.system-grid>div{display:grid;gap:4px;padding:8px 11px;border-right:1px solid var(--border)}.system-grid>div:last-child{border:0}.system-grid small{font-size:9px;color:var(--text-secondary)}.system-grid strong{font-size:10px;font-weight:650;color:var(--text-primary);overflow-wrap:anywhere}
    .feedback{margin:9px 0 0;font-size:10px;line-height:1.5}.feedback.success{color:var(--color-success)}.feedback.error{color:var(--color-danger)}.dialog-backdrop{position:fixed;inset:0;z-index:var(--z-modal,400);display:grid;place-items:center;padding:16px;background:var(--bg-overlay);backdrop-filter:blur(4px)}.confirm-dialog{width:min(440px,100%);padding:21px;border:1px solid var(--border);border-radius:14px;background:var(--bg-surface);color:var(--text-primary);box-shadow:var(--shadow-float)}.dialog-warning{display:grid;place-items:center;width:40px;height:40px;border-radius:10px;background:var(--secondary-xlight);color:var(--color-danger);font-size:21px}.confirm-dialog h2{margin:13px 0 6px;font-size:17px;font-weight:700}.confirm-dialog p{font-size:11px;color:var(--text-secondary)}.confirm-dialog label{display:block;margin:14px 0 6px;font-size:10px;font-weight:700}.confirm-dialog input{width:100%;padding:10px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-surface);color:var(--text-primary);font:inherit;font-size:11px}.dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:17px}
    @media(max-width:1050px){.overview-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.admin-content-grid{grid-template-columns:1fr}.master-panel,.data-panel,.activity-panel,.system-panel{grid-column:1;grid-row:auto}}@media(max-width:680px){.admin-heading{flex-wrap:wrap}.admin-heading h1{font-size:20px}.admin-role{margin-left:55px;margin-top:-7px}.overview-grid{gap:8px}.overview-card{min-height:72px;padding:9px;gap:8px}.overview-card>i{width:32px;height:32px;font-size:16px}.overview-card strong{font-size:12px}.overview-card small,.overview-card span{font-size:9px}.quick-grid{grid-template-columns:1fr;gap:7px}.quick-link{padding:9px}.admin-panel{padding:12px}.system-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.system-grid>div:nth-child(2){border-right:0}.system-grid>div:nth-child(-n+2){border-bottom:1px solid var(--border)}table{min-width:570px}}@media(prefers-reduced-motion:reduce){.quick-link{transition:none}}
  `]})
export class AdminComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly session = inject(UserSessionService);
  readonly resetEnabled = signal(false);
  readonly resetLoading = signal(true);
  readonly resetRunning = signal(false);
  readonly resetMessage = signal('');
  readonly resetError = signal('');
  readonly showResetDialog = signal(false);
  readonly confirmation = signal('');
  readonly activities = signal<AdminActivity[]>([]);
  readonly testCatalogLoading = signal(false);
  readonly testCatalogUploading = signal(false);
  readonly testCatalogConfigured = signal(false);
  readonly testCatalogActiveCount = signal(0);
  readonly testCatalogFile = signal<File | null>(null);
  readonly testCatalogFileName = signal('');
  readonly testCatalogMessage = signal('');
  readonly testCatalogError = signal('');

  readonly activityLoading = signal(false);
  readonly activityError = signal('');
  readonly systemInfo = signal<AdminSystemInfo | null>(null);
  readonly systemError = signal('');

  isAdministrator(): boolean {
    return this.session.profile()?.role?.toUpperCase() === 'ADMINISTRATOR';
  }

  canManageTestCatalog(): boolean {
    return this.isAdministrator() && this.session.hasPermission('TEST_CATALOG_MANAGE');
  }

  private async loadTestCatalogStatus(): Promise<void> {
    if (!this.canManageTestCatalog()) return;
    this.testCatalogLoading.set(true);
    this.testCatalogError.set('');
    try {
      const result = await firstValueFrom(this.http.get<{ data?: { data?: { configured?: boolean; activeTests?: number } }; configured?: boolean; activeTests?: number }>(
        environment.apiUrl + '/test-catalog/master/status'
      ));
      const data = (result.data as any)?.data ?? result.data ?? result as any;
      this.testCatalogConfigured.set(!!data.configured);
      this.testCatalogActiveCount.set(Number(data.activeTests ?? 0));
    } catch (error: any) {
      this.testCatalogError.set(error?.status === 403 ? 'You do not have permission to manage the test master.'
        : error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : 'Test Master status could not be loaded. Please retry.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.testCatalogLoading.set(false); }
  }

  onTestMasterFileSelected(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const file = input.files?.[0] ?? null;
    this.testCatalogFile.set(file);
    this.testCatalogFileName.set(file?.name ?? '');
    this.testCatalogMessage.set('');
    this.testCatalogError.set('');
  }

  async uploadTestMaster(): Promise<void> {
    const file = this.testCatalogFile();
    if (!file || !this.canManageTestCatalog() || this.testCatalogUploading()) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      this.testCatalogError.set('Select an .xlsx workbook.');
      return;
    }
    const body = new FormData();
    body.append('file', file, file.name);
    this.testCatalogUploading.set(true);
    this.testCatalogError.set('');
    this.testCatalogMessage.set('');
    try {
      const result = await firstValueFrom(this.http.post<{ data?: { data?: { importedRows?: number; activeTests?: number; configured?: boolean } }; importedRows?: number; activeTests?: number; configured?: boolean }>(
        environment.apiUrl + '/test-catalog/master/import', body
      ));
      const data = (result.data as any)?.data ?? result.data ?? result as any;
      this.testCatalogConfigured.set(!!data.configured);
      this.testCatalogActiveCount.set(Number(data.activeTests ?? 0));
      this.testCatalogMessage.set(`Test Master uploaded successfully. ${data.importedRows ?? 0} tests imported; ${data.activeTests ?? 0} active.`);
      this.testCatalogFile.set(null);
      this.testCatalogFileName.set('');
      const input = document.getElementById('admin-test-master-file') as HTMLInputElement | null;
      if (input) input.value = '';
    } catch (error: any) {
      this.testCatalogError.set(error?.status === 400 ? (error?.error?.detail || error?.error?.message || 'The workbook is invalid. The current catalogue was not changed.')
        : error?.status === 403 ? 'Only an administrator with test catalogue management permission can upload this workbook.'
        : error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : 'Upload failed. The active catalogue was not changed. Please retry.');
      if (error?.status === 401) await this.session.logout();
    } finally {
      this.testCatalogUploading.set(false);
    }
  }

  async downloadTestMasterTemplate(): Promise<void> {
    if (!this.canManageTestCatalog()) return;
    try {
      const blob = await firstValueFrom(this.http.get(environment.apiUrl + '/test-catalog/master/template', { responseType: 'blob' }));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'Test_Master_Template.xlsx';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      this.testCatalogError.set('Template download failed. Please retry.');
    }
  }

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadResetStatus(), this.loadActivities(), this.loadSystemInfo(), this.loadTestCatalogStatus()]);
  }

  scrollTo(id: string): void { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  closeResetDialog(): void { if (!this.resetRunning()) { this.showResetDialog.set(false); this.confirmation.set(''); } }

  private unwrap<T>(response: any): T { return (response?.data?.data ?? response?.data ?? response) as T; }

  async loadResetStatus(): Promise<void> {
    this.resetLoading.set(true);
    try {
      const response = await firstValueFrom(this.http.get<any>(environment.apiUrl + '/system/settings/data-reset'));
      this.resetEnabled.set(!!this.unwrap<{enabled:boolean}>(response).enabled);
    } catch (error: any) {
      this.resetError.set(error?.status === 403 ? 'Administrator permission is required.' : 'Reset availability could not be loaded.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.resetLoading.set(false); }
  }

  async loadActivities(): Promise<void> {
    this.activityLoading.set(true); this.activityError.set('');
    try {
      const response = await firstValueFrom(this.http.get<any>(environment.apiUrl + '/system/admin/activity'));
      this.activities.set(this.unwrap<AdminActivity[]>(response) ?? []);
    } catch (error: any) {
      this.activityError.set(error?.status === 403 ? 'You do not have permission to view administrative activity.' : 'Activity log could not be loaded.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.activityLoading.set(false); }
  }

  async loadSystemInfo(): Promise<void> {
    try { this.systemInfo.set(await firstValueFrom(this.http.get<AdminSystemInfo>(environment.apiUrl + '/system/info'))); }
    catch { this.systemError.set('System information is temporarily unavailable.'); }
  }

  async resetTestData(): Promise<void> {
    if (this.confirmation() !== 'DELETE ALL TEST DATA' || !this.resetEnabled() || this.resetRunning()) return;
    this.resetRunning.set(true); this.resetError.set(''); this.resetMessage.set('');
    try {
      const response = await firstValueFrom(this.http.post<any>(environment.apiUrl + '/system/settings/data-reset', { confirmation: this.confirmation() }));
      const result = this.unwrap<{deletedFiles:number}>(response);
      this.resetMessage.set(`Test data reset completed. ${result.deletedFiles ?? 0} files removed.`);
      this.closeResetDialog(); await this.loadActivities();
    } catch (error: any) {
      this.resetError.set(error?.status === 401 ? 'Your session has expired. Please sign in again.' : error?.status === 403 ? 'Only an administrator can reset test data.' : error?.error?.message || error?.error?.detail || 'Test data reset failed. Inspect the backend log before retrying.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.resetRunning.set(false); }
  }
}

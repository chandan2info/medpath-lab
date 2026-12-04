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
    :host{display:block;color:var(--text-primary)}.admin-page{max-width:1600px;margin:0 auto;padding:4px 2px 28px}
    .admin-heading{display:flex;align-items:center;gap:16px;margin:4px 0 24px}.admin-heading-icon{width:54px;height:54px;display:grid;place-items:center;border-radius:17px;color:var(--text-on-primary);background:linear-gradient(145deg,var(--primary),var(--primary-dark));box-shadow:var(--shadow-card);font-size:27px}.admin-heading h1{font-size:clamp(23px,2vw,30px);font-weight:750;letter-spacing:-.035em;margin:0 0 4px}.admin-heading p{margin:0;color:var(--text-secondary);font-size:14px}.admin-role{margin-left:auto;display:flex;align-items:center;gap:7px;padding:8px 12px;border-radius:20px;background:var(--primary-xlight);color:var(--primary-dark);font-size:12px;font-weight:700}
    .admin-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:25px}.stat-card{display:flex;align-items:center;gap:13px;min-height:104px;padding:17px;border:1px solid var(--border);border-radius:17px;background:linear-gradient(135deg,var(--bg-surface),var(--bg-surface-alt));box-shadow:0 5px 18px #0b6f7410}.stat-icon{width:46px;height:46px;display:grid;place-items:center;border-radius:14px;background:var(--primary-xlight);color:var(--primary-dark);font-size:23px}.stat-card div{display:grid;gap:3px;min-width:0}.stat-card small{font-size:12px;color:var(--text-secondary)}.stat-card strong{font-size:20px;line-height:1.15;color:var(--text-primary)}.stat-card span:last-child{font-size:11px;color:var(--text-secondary)}.stat-data .stat-icon{background:var(--color-accent-soft);color:var(--color-accent)}.stat-activity .stat-icon{background:var(--secondary-xlight);color:var(--secondary-dark)}.stat-mode .stat-icon{background:var(--accent-light);color:var(--primary-dark)}
    .admin-section-label{display:flex;align-items:center;justify-content:space-between;margin:0 2px 12px}.admin-section-label h2{font-size:18px;font-weight:750;margin:0}.admin-section-label span{font-size:12px;color:var(--text-secondary,var(--text-secondary))}
    .admin-quick-actions{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-bottom:22px}.quick-action{min-height:112px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:14px 8px;border:1px solid var(--border);border-radius:15px;text-align:center;text-decoration:none;color:inherit;background:linear-gradient(145deg,var(--bg-surface),var(--bg-surface-alt));box-shadow:var(--shadow-card);transition:transform .18s ease,box-shadow .18s ease}.quick-action:hover:not(:disabled){transform:translateY(-2px);box-shadow:0 8px 20px #0b77751c}.quick-action>i{font-size:25px;color:var(--primary-dark)}.quick-action strong{font-size:13px}.quick-action small{font-size:10px;color:var(--text-secondary)}.quick-action.is-disabled{opacity:.58;cursor:not-allowed}
    .admin-content-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(320px,1fr);gap:16px}.admin-panel{min-width:0;padding:20px;border:1px solid var(--border);border-radius:19px;background:linear-gradient(145deg,#fff,var(--bg-surface-alt));box-shadow:0 5px 20px #123c5010}.panel-heading{display:flex;align-items:center;gap:12px;margin-bottom:17px}.panel-icon{width:43px;height:43px;display:grid;place-items:center;border-radius:14px;background:#def8f5;color:#087f7e;font-size:22px;flex:0 0 auto}.panel-heading h2{font-size:18px;font-weight:750;margin:0 0 3px}.panel-heading p{font-size:12px;color:var(--text-secondary);margin:0}.reset-card{display:flex;align-items:center;gap:15px;padding:16px;border:1px solid #dcebed;border-radius:15px;background:var(--bg-surface)}.reset-icon{width:48px;height:48px;display:grid;place-items:center;flex:0 0 auto;border-radius:14px;background:var(--secondary-xlight);color:var(--color-danger);font-size:25px}.reset-copy{flex:1;min-width:0}.reset-copy h3{font-size:16px;margin:0 0 4px}.reset-copy p{font-size:12px;line-height:1.5;color:#526477;margin:0}.reset-button{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 15px;border:0;border-radius:11px;background:linear-gradient(135deg,#0ca7a4,#087b83);color:#fff;font-weight:700;font-size:12px;white-space:nowrap;box-shadow:0 5px 12px #087b8333}.reset-button:disabled{opacity:.45;cursor:not-allowed}.info-note{display:flex;align-items:flex-start;gap:9px;margin-top:13px;padding:11px 13px;border-radius:12px;background:var(--primary-xlight);color:var(--text-secondary);font-size:12px;line-height:1.5}.info-note i{font-size:17px;flex:0 0 auto}.activity-table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;font-size:11px}th{text-align:left;padding:10px 8px;background:var(--bg-surface-alt);color:var(--text-primary);white-space:nowrap}td{padding:11px 8px;border-bottom:1px solid var(--border);color:var(--text-secondary)}.activity-type{display:inline-flex;align-items:center;gap:5px;color:#c23c42;font-weight:700;white-space:nowrap}.empty-state{text-align:center;padding:24px;color:#718096}.text-action{margin-top:12px;border:0;background:transparent;color:var(--primary-dark);font-weight:700;font-size:12px}.system-list{margin:0}.system-list div{display:flex;justify-content:space-between;gap:12px;padding:11px 4px;border-bottom:1px solid #e6eff1;font-size:13px}.system-list dt{color:#53697a}.system-list dd{margin:0;font-weight:650}.panel-link{display:flex;justify-content:space-between;align-items:center;padding:14px 15px;border:1px solid var(--border);border-radius:13px;text-decoration:none;color:var(--text-primary);background:#f4fbfb;font-size:13px;font-weight:700}.panel-link span{display:flex;align-items:center;gap:10px}.panel-link span i{font-size:20px;color:var(--primary-dark)}.system-panel{grid-column:1/-1}.system-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--border);border-radius:14px;background:var(--bg-surface);padding:14px}.system-grid>div{display:flex;align-items:center;gap:12px;padding:8px 13px;border-right:1px solid var(--border)}.system-grid>div:last-child{border:0}.system-grid>div>i{font-size:23px;color:var(--primary-dark)}.system-grid span{display:grid;gap:5px}.system-grid small{font-size:11px;color:var(--text-secondary)}.system-grid strong{font-size:13px}.mode-pill{display:inline-block;padding:5px 8px;border-radius:8px;background:#d9f6e3;color:#13733b}.feedback{font-size:12px;margin:12px 0 0}.feedback.success{color:#147a47}.feedback.error{color:#c53030}.dialog-backdrop{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:18px;background:#102b3b80;backdrop-filter:blur(4px)}.confirm-dialog{width:min(480px,100%);padding:25px;border-radius:20px;background:#fff;box-shadow:0 20px 70px #092c3c50}.dialog-warning{display:grid;place-items:center;width:48px;height:48px;border-radius:14px;background:var(--secondary-xlight);color:var(--color-danger);font-size:25px}.confirm-dialog h2{font-size:20px;margin:16px 0 7px}.confirm-dialog p{font-size:13px;color:var(--text-secondary)}.confirm-dialog label{display:block;margin:17px 0 6px;font-size:12px;font-weight:700}.confirm-dialog input{width:100%;padding:12px;border:1px solid var(--border-strong);border-radius:10px;font-size:14px}.dialog-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:20px}.cancel-button{padding:10px 14px;border:1px solid var(--border-strong);border-radius:10px;background:#fff;color:var(--text-primary);font-weight:650}
    .admin-panel.master-panel{grid-column:1/-1}.admin-panel.master-panel .settings-card{padding:0;border:0;background:transparent;box-shadow:none}.admin-panel.master-panel .settings-card-head{display:none}.admin-panel.master-panel .mode-row{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:12px 14px;border:1px solid var(--border);border-radius:12px;background:var(--bg-surface);margin:12px 0}.admin-panel.master-panel .mode-row-text{display:grid;gap:4px}.admin-panel.master-panel .theme-label{font-size:13px;font-weight:700;color:var(--text-primary)}.admin-panel.master-panel .theme-desc{font-size:12px;line-height:1.5;color:var(--text-secondary)}.admin-panel.master-panel .admin-access-state{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:20px;background:var(--primary-xlight);color:var(--primary-dark);font-size:11px;font-weight:700}.admin-panel.master-panel .catalog-upload{padding:15px;border:1px dashed var(--border-strong);border-radius:14px;background:var(--bg-surface)}.admin-panel.master-panel .catalog-upload label{display:block;margin-bottom:8px;font-size:13px;font-weight:700;color:var(--text-primary)}.admin-panel.master-panel .catalog-upload input{display:block;width:100%;max-width:560px;padding:10px;border:1px solid var(--border);border-radius:10px;color:var(--text-primary);background:var(--bg-surface)}.admin-panel.master-panel .catalog-upload .mode-switch-control{display:flex;gap:9px;flex-wrap:wrap;margin-top:13px}.admin-panel.master-panel .mode-confirm-submit{padding:10px 14px;border:0;border-radius:10px;background:var(--primary-dark);color:var(--text-on-primary);font-weight:700}.admin-panel.master-panel .mode-confirm-cancel{padding:10px 14px;border:1px solid var(--border-strong);border-radius:10px;background:var(--bg-surface);color:var(--text-primary);font-weight:650}.admin-panel.master-panel button:disabled{opacity:.5;cursor:not-allowed}.admin-panel.master-panel .mode-feedback{font-size:12px;margin:12px 0 0;color:var(--color-success)}.admin-panel.master-panel .mode-feedback-error{color:var(--color-danger)}
    @media(max-width:1100px){.admin-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.admin-quick-actions{grid-template-columns:repeat(3,minmax(0,1fr))}.admin-content-grid{grid-template-columns:1fr}.system-panel{grid-column:auto}.system-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.system-grid>div:nth-child(2){border-right:0}.system-grid>div:nth-child(-n+2){border-bottom:1px solid var(--border)}}
    @media(max-width:640px){.admin-heading{align-items:flex-start;flex-wrap:wrap}.admin-heading p{font-size:12px}.admin-role{margin-left:0}.admin-stats{grid-template-columns:1fr 1fr;gap:8px}.stat-card{min-height:86px;padding:10px;gap:8px}.stat-icon{width:36px;height:36px;font-size:18px}.stat-card strong{font-size:15px}.stat-card small,.stat-card span:last-child{font-size:10px}.admin-quick-actions{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.quick-action{min-height:100px}.admin-panel{padding:14px}.reset-card{align-items:flex-start;flex-wrap:wrap}.reset-copy{flex-basis:calc(100% - 65px)}.reset-button{margin-left:63px}.system-grid{grid-template-columns:1fr}.system-grid>div{border-right:0!important;border-bottom:1px solid var(--border)!important}.system-grid>div:last-child{border-bottom:0!important}table{min-width:650px}}
    @media(prefers-reduced-motion:reduce){.quick-action{transition:none}}
  `]
})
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

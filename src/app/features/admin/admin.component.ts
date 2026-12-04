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
        <div class="heading-title">
          <span class="heading-icon"><i class="ti ti-shield-check"></i></span>
          <div><h1>Administrator Center</h1><p>Manage laboratory configuration, data and system operations.</p></div>
        </div>
        <span class="admin-role"><i class="ti ti-shield-check"></i> Administrator access</span>
      </header>

      <div class="admin-workspace">
        <nav class="admin-section-nav" aria-label="Administrator sections">
          <span class="nav-caption">WORKSPACE</span>
          <button type="button" class="section-nav-item" [class.active]="activeSection() === 'overview'" (click)="scrollTo('admin-overview')"><i class="ti ti-layout-dashboard"></i><span>Overview</span></button>
          <span class="nav-caption nav-caption-spaced">MANAGEMENT</span>
          <button type="button" class="section-nav-item" [class.active]="activeSection() === 'master-data'" (click)="scrollTo('master-data')"><i class="ti ti-test-pipe"></i><span>Master Data</span></button>
          <button type="button" class="section-nav-item" [class.active]="activeSection() === 'data-management'" (click)="scrollTo('data-management')"><i class="ti ti-database-cog"></i><span>Data Management</span></button>
          <button type="button" class="section-nav-item" [class.active]="activeSection() === 'activity-logs'" (click)="scrollTo('activity-logs')"><i class="ti ti-list-details"></i><span>Activity Logs</span></button>
          <button type="button" class="section-nav-item" [class.active]="activeSection() === 'system-information'" (click)="scrollTo('system-information')"><i class="ti ti-info-circle"></i><span>System Information</span></button>
          <div class="nav-help"><i class="ti ti-lock-check"></i><span>Administrator-only workspace</span></div>
        </nav>

        <div class="admin-main-content">
          <section class="admin-overview" id="admin-overview">
            <div class="overview-heading"><div><h2>Workspace overview</h2><p>A quick view of the areas you manage most.</p></div><span class="mode-chip"><i class="ti ti-user-check"></i> Single-Operator</span></div>
            <div class="summary-strip">
              <article class="summary-item"><span class="summary-icon tests-icon"><i class="ti ti-test-pipe"></i></span><div><small>Active tests</small><strong>{{ testCatalogLoading() ? '—' : testCatalogConfigured() ? testCatalogActiveCount() : 'Not set' }}</strong></div></article>
              <article class="summary-item"><span class="summary-icon master-icon"><i class="ti ti-stack-2"></i></span><div><small>Catalogue status</small><strong>{{ testCatalogLoading() ? 'Checking' : testCatalogConfigured() ? 'Configured' : 'Needs setup' }}</strong></div></article>
              <article class="summary-item"><span class="summary-icon data-icon"><i class="ti ti-database"></i></span><div><small>Data reset</small><strong>{{ resetLoading() ? 'Checking' : resetEnabled() ? 'Enabled' : 'Protected' }}</strong></div></article>
              <article class="summary-item"><span class="summary-icon activity-icon"><i class="ti ti-activity"></i></span><div><small>Recent audit entries</small><strong>{{ activityLoading() ? '—' : activities().length }}</strong></div></article>
            </div>
          </section>

          <section class="quick-actions" aria-label="Quick actions">
            <div class="quick-label"><i class="ti ti-bolt"></i><span>Quick actions</span></div>
            <button type="button" class="quick-action primary-action" (click)="scrollTo('master-data')"><i class="ti ti-upload"></i> Upload Test Master</button>
            <button type="button" class="quick-action" (click)="downloadTestMasterTemplate()" [disabled]="!canManageTestCatalog() || testCatalogLoading()"><i class="ti ti-download"></i> Download template</button>
            <button type="button" class="quick-action" (click)="scrollTo('data-management')"><i class="ti ti-database-cog"></i> Data management</button>
            <button type="button" class="quick-action" (click)="scrollTo('activity-logs')"><i class="ti ti-list-details"></i> Activity logs</button>
          </section>

          <div class="management-grid">
            <section class="admin-panel master-panel" id="master-data">
              <div class="panel-heading"><span class="panel-icon"><i class="ti ti-test-pipe"></i></span><div><h2>Test Master</h2><p>Manage laboratory tests, packages and mappings.</p></div><span class="panel-count">{{ testCatalogLoading() ? '…' : testCatalogConfigured() ? testCatalogActiveCount() + ' tests' : 'Setup required' }}</span></div>
              @if (canManageTestCatalog()) {
                <div class="catalog-status"><span class="status-dot" [class.status-ready]="testCatalogConfigured()"></span><div><strong>{{ testCatalogConfigured() ? 'Catalogue is configured' : 'Catalogue not configured' }}</strong><small>{{ testCatalogLoading() ? 'Checking workbook status…' : testCatalogConfigured() ? 'Current active test catalogue is available.' : 'Upload the approved workbook to configure the catalogue.' }}</small></div><span class="permission-label"><i class="ti ti-lock-check"></i> Admin</span></div>
                <div class="catalog-upload">
                  <div class="upload-instructions"><i class="ti ti-file-spreadsheet"></i><div><strong>Import Test Master workbook</strong><p>Upload a validated .xlsx file containing a <b>Tests</b> worksheet. Optional <b>Packages</b> and <b>PackageTests</b> worksheets define package mappings.</p></div></div>
                  <label class="file-picker" for="admin-test-master-file"><i class="ti ti-paperclip"></i><span>{{ testCatalogFileName() || 'Choose an Excel workbook (.xlsx)' }}</span><i class="ti ti-folder-open"></i></label>
                  <input class="visually-hidden-input" id="admin-test-master-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" (change)="onTestMasterFileSelected($event)" [disabled]="testCatalogUploading()" />
                  <div class="catalog-actions"><button class="primary-button" type="button" [disabled]="!testCatalogFile() || testCatalogUploading()" (click)="uploadTestMaster()"><i class="ti ti-upload"></i>{{ testCatalogUploading() ? 'Validating and uploading…' : 'Upload workbook' }}</button><button class="secondary-button" type="button" [disabled]="testCatalogLoading() || testCatalogUploading()" (click)="downloadTestMasterTemplate()"><i class="ti ti-download"></i>Download template</button></div>
                </div>
                @if (testCatalogMessage()) { <p class="feedback success" role="status"><i class="ti ti-circle-check"></i>{{ testCatalogMessage() }}</p> }
                @if (testCatalogError()) { <p class="feedback error" role="alert">{{ testCatalogError() }}</p> }
              } @else { <div class="permission-warning"><i class="ti ti-lock"></i><span>Your account does not have Test Master management permission.</span></div> }
            </section>

            <section class="admin-panel data-panel" id="data-management">
              <div class="panel-heading"><span class="panel-icon warning-panel-icon"><i class="ti ti-database-cog"></i></span><div><h2>Data Management</h2><p>Maintenance tools for local test data.</p></div></div>
              <div class="maintenance-card">
                <div class="maintenance-title"><span class="maintenance-icon"><i class="ti ti-trash"></i></span><div><h3>Reset Test Data</h3><span class="availability-label" [class.available]="resetEnabled()">{{ resetLoading() ? 'Checking status' : resetEnabled() ? 'Enabled for this environment' : 'Protected · Disabled' }}</span></div></div>
                <p>Deletes patient and workflow test records, including visits, orders, billing, samples, results and reports. Test Master, settings and administrator accounts are preserved.</p>
                <button class="danger-button" type="button" [disabled]="!resetEnabled() || resetLoading() || resetRunning()" (click)="showResetDialog.set(true)"><i class="ti ti-trash"></i>{{ resetRunning() ? 'Resetting…' : 'Reset test data' }}</button>
              </div>
              <div class="notice"><i class="ti ti-shield-lock"></i><span>{{ resetEnabled() ? 'Destructive development/test operation. Confirm that required data is backed up before proceeding.' : 'The backend safety setting MEDPATH_ALLOW_DATA_RESET is off. This operation cannot be started here.' }}</span></div>
              @if (resetMessage()) { <p class="feedback success" role="status">{{ resetMessage() }}</p> }
              @if (resetError()) { <p class="feedback error" role="alert">{{ resetError() }}</p> }
            </section>

            <section class="admin-panel system-panel" id="system-information">
              <div class="panel-heading"><span class="panel-icon system-icon"><i class="ti ti-server-cog"></i></span><div><h2>System Information</h2><p>Current application and storage configuration.</p></div></div>
              <div class="system-list">
                <div><i class="ti ti-app-window"></i><span>Application</span><strong>{{ systemInfo()?.application || 'MedPath LIS' }}</strong></div>
                <div><i class="ti ti-code"></i><span>Release</span><strong>Phase 1 · Local-first</strong></div>
                <div><i class="ti ti-database"></i><span>Storage</span><strong>Excel · Local</strong></div>
                <div><i class="ti ti-users"></i><span>Operating mode</span><strong>Single-Operator</strong></div>
                <div><i class="ti ti-shield-check"></i><span>Access</span><strong>Administrator</strong></div>
              </div>
              @if (systemError()) { <p class="feedback error">{{ systemError() }}</p> }
            </section>
          </div>

          <section class="admin-panel activity-panel" id="activity-logs">
            <div class="panel-heading panel-heading-spread"><div class="panel-heading-main"><span class="panel-icon activity-panel-icon"><i class="ti ti-list-details"></i></span><div><h2>Recent Admin Activity</h2><p>Actions recorded by the backend audit log.</p></div></div><button type="button" class="refresh-button" (click)="loadActivities()" [disabled]="activityLoading()"><i class="ti ti-refresh"></i>{{ activityLoading() ? 'Refreshing…' : 'Refresh' }}</button></div>
            <div class="activity-table-wrap"><table><thead><tr><th>Date & Time</th><th>Administrator</th><th>Activity</th><th>Details</th></tr></thead><tbody>
              @for (item of activities(); track item.timestamp) { <tr><td>{{ item.timestamp | date:'dd MMM yyyy, hh:mm a' }}</td><td>{{ item.actor }}</td><td><span class="activity-type"><i class="ti ti-trash"></i> Test Data Reset</span></td><td>{{ item.deletedFiles }} files removed</td></tr> }
              @empty { <tr><td colspan="4" class="empty-state">{{ activityLoading() ? 'Loading activity…' : 'No administrative activity has been recorded yet.' }}</td></tr> }
            </tbody></table></div>
            @if (activityError()) { <p class="feedback error">{{ activityError() }}</p> }
          </section>
        </div>
      </div>

      @if (showResetDialog()) { <div class="dialog-backdrop" role="presentation" (click)="closeResetDialog()"><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title" (click)="$event.stopPropagation()"><span class="dialog-warning"><i class="ti ti-alert-triangle"></i></span><h2 id="reset-dialog-title">Permanently reset all test data?</h2><p>This cannot be undone. Type the exact phrase below to continue.</p><label for="admin-reset-confirm">Confirmation phrase</label><input id="admin-reset-confirm" type="text" autocomplete="off" [value]="confirmation()" (input)="confirmation.set($any($event.target).value)" placeholder="DELETE ALL TEST DATA"><div class="dialog-actions"><button class="secondary-button" type="button" (click)="closeResetDialog()" [disabled]="resetRunning()">Cancel</button><button class="danger-button" type="button" [disabled]="confirmation() !== 'DELETE ALL TEST DATA' || resetRunning()" (click)="resetTestData()">{{ resetRunning() ? 'Resetting…' : 'Permanently delete data' }}</button></div></section></div> }
  `,
  styles: [`
    :host{display:block;color:var(--text-primary);font-family:var(--font-sans,system-ui,sans-serif)}
    .admin-page{width:100%;max-width:1600px;margin:0 auto;padding:2px 0 28px}
    .admin-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:17px;padding:0 0 14px;border-bottom:1px solid var(--border)}
    .heading-title{display:flex;align-items:center;gap:12px}.heading-icon{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;background:var(--primary-xlight);color:var(--primary-dark);font-size:21px}
    .admin-heading h1{margin:0 0 3px;font-size:22px;line-height:1.25;font-weight:700;letter-spacing:-.02em;color:var(--text-primary)}.admin-heading p{margin:0;font-size:11px;color:var(--text-secondary)}
    .admin-role{display:inline-flex;align-items:center;gap:6px;padding:7px 10px;border:1px solid var(--border);border-radius:20px;background:var(--bg-surface);color:var(--text-secondary);font-size:10px;font-weight:650;white-space:nowrap}
    .admin-workspace{display:grid;grid-template-columns:174px minmax(0,1fr);gap:16px;align-items:start}
    .admin-section-nav{position:sticky;top:14px;display:flex;flex-direction:column;gap:4px;padding:11px 9px;border:1px solid var(--border);border-radius:12px;background:var(--bg-surface);box-shadow:var(--shadow-sm)}
    .nav-caption{padding:7px 9px 5px;color:var(--text-tertiary);font-size:9px;font-weight:750;letter-spacing:.09em}.nav-caption-spaced{margin-top:8px}
    .section-nav-item{display:flex;align-items:center;gap:9px;width:100%;min-height:36px;padding:8px 9px;border:0;border-radius:8px;background:transparent;color:var(--text-secondary);font:600 11px var(--font-sans,system-ui,sans-serif);text-align:left;cursor:pointer;transition:background var(--transition-fast),color var(--transition-fast)}
    .section-nav-item i{font-size:16px;color:var(--primary-dark)}.section-nav-item:hover{background:var(--bg-surface-alt);color:var(--text-primary)}.section-nav-item.active{background:var(--primary-xlight);color:var(--primary-dark);box-shadow:inset 3px 0 0 var(--primary)}
    .nav-help{display:flex;align-items:flex-start;gap:7px;margin-top:15px;padding:10px 8px 3px;border-top:1px solid var(--border);color:var(--text-tertiary);font-size:9px;line-height:1.4}.nav-help i{color:var(--primary-dark);font-size:13px}
    .admin-main-content{display:grid;gap:13px;min-width:0}.admin-overview{scroll-margin-top:18px}.overview-heading{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:9px}.overview-heading h2{margin:0 0 2px;font-size:15px;font-weight:700}.overview-heading p{margin:0;font-size:10px;color:var(--text-secondary)}
    .mode-chip{display:inline-flex;align-items:center;gap:5px;padding:5px 9px;border-radius:20px;background:var(--primary-xlight);color:var(--primary-dark);font-size:9px;font-weight:700;white-space:nowrap}
    .summary-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--border);border-radius:11px;background:var(--bg-surface);box-shadow:var(--shadow-card);overflow:hidden}
    .summary-item{display:flex;align-items:center;gap:10px;min-width:0;padding:11px 13px;border-right:1px solid var(--border)}.summary-item:last-child{border:0}
    .summary-icon{width:34px;height:34px;display:grid;place-items:center;flex:0 0 auto;border-radius:9px;background:var(--primary-xlight);color:var(--primary-dark);font-size:17px}.master-icon{background:var(--accent-light);color:var(--primary-dark)}.data-icon{background:var(--secondary-xlight);color:var(--color-danger)}.activity-icon{background:var(--color-accent-soft);color:var(--color-accent)}
    .summary-item div{display:grid;gap:3px;min-width:0}.summary-item small{font-size:9px;color:var(--text-secondary)}.summary-item strong{font-size:12px;font-weight:700;color:var(--text-primary);overflow-wrap:anywhere}
    .quick-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding:9px 10px;border:1px solid var(--border);border-radius:10px;background:var(--bg-surface-alt)}
    .quick-label{display:flex;align-items:center;gap:6px;margin-right:3px;padding:0 8px 0 2px;color:var(--text-primary);font-size:10px;font-weight:750;white-space:nowrap}.quick-label i{color:var(--primary-dark);font-size:15px}
    .quick-action{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:6px 9px;border:1px solid var(--border-strong);border-radius:7px;background:var(--bg-surface);color:var(--text-primary);font:600 9px var(--font-sans,system-ui,sans-serif);cursor:pointer}.quick-action i{color:var(--primary-dark);font-size:13px}.quick-action:hover:not(:disabled){border-color:var(--primary);background:var(--primary-xlight)}.quick-action:disabled{opacity:.45;cursor:not-allowed}.quick-action.primary-action{border-color:var(--primary-dark);background:var(--primary-dark);color:var(--text-on-primary)}.quick-action.primary-action i{color:inherit}
    .management-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
    .admin-panel{min-width:0;padding:14px;border:1px solid var(--border);border-radius:11px;background:var(--bg-surface);box-shadow:var(--shadow-card);scroll-margin-top:16px}
    .panel-heading{display:flex;align-items:center;gap:9px;margin-bottom:12px}.panel-heading-main{display:flex;align-items:center;gap:9px}.panel-heading-spread{justify-content:space-between}
    .panel-icon{width:33px;height:33px;display:grid;place-items:center;flex:0 0 auto;border-radius:9px;background:var(--primary-xlight);color:var(--primary-dark);font-size:17px}.warning-panel-icon{background:var(--secondary-xlight);color:var(--color-danger)}.system-icon{background:var(--color-accent-soft);color:var(--color-accent)}.activity-panel-icon{background:var(--primary-xlight)}
    .panel-heading h2{margin:0 0 2px;font-size:13px;font-weight:750;color:var(--text-primary)}.panel-heading p{margin:0;font-size:9px;color:var(--text-secondary)}.panel-count{margin-left:auto;padding:5px 7px;border-radius:15px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px;font-weight:650;white-space:nowrap}
    .catalog-status{display:flex;align-items:center;gap:8px;padding:9px 10px;margin-bottom:10px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface-alt)}.status-dot{width:7px;height:7px;border-radius:50%;background:var(--color-warning);flex:0 0 auto}.status-dot.status-ready{background:var(--color-success)}
    .catalog-status>div{display:grid;gap:2px;min-width:0}.catalog-status strong{font-size:10px;color:var(--text-primary)}.catalog-status small{font-size:9px;color:var(--text-secondary)}.permission-label{margin-left:auto;padding:4px 7px;border-radius:14px;background:var(--primary-xlight);color:var(--primary-dark);font-size:8px;font-weight:700;white-space:nowrap}
    .catalog-upload{padding:10px;border:1px dashed var(--border-strong);border-radius:8px;background:var(--bg-surface)}
    .upload-instructions{display:flex;align-items:flex-start;gap:8px;margin-bottom:9px}.upload-instructions>i{font-size:17px;color:var(--primary-dark)}.upload-instructions strong{font-size:10px;color:var(--text-primary)}.upload-instructions p{margin:3px 0 0;font-size:9px;line-height:1.45;color:var(--text-secondary)}
    .visually-hidden-input{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
    .file-picker{display:flex;align-items:center;gap:8px;min-height:34px;padding:7px 9px;border:1px solid var(--border);border-radius:7px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px;cursor:pointer}.file-picker span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.file-picker i:last-child{color:var(--primary-dark)}.file-picker:hover{border-color:var(--primary)}
    .catalog-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:9px}
    .primary-button,.secondary-button,.danger-button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:30px;padding:6px 10px;border:1px solid transparent;border-radius:7px;font:650 9px var(--font-sans,system-ui,sans-serif);cursor:pointer}.primary-button{background:var(--primary-dark);color:var(--text-on-primary);box-shadow:var(--shadow-btn)}.secondary-button{border-color:var(--border-strong);background:var(--bg-surface);color:var(--text-primary)}.danger-button{background:var(--color-danger);color:#fff}.primary-button:disabled,.secondary-button:disabled,.danger-button:disabled{opacity:.45;cursor:not-allowed}
    .maintenance-card{display:grid;gap:9px;padding:11px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}.maintenance-title{display:flex;align-items:center;gap:8px}.maintenance-icon{width:30px;height:30px;display:grid;place-items:center;border-radius:8px;background:var(--secondary-xlight);color:var(--color-danger);font-size:16px}.maintenance-title>div{display:grid;gap:4px}.maintenance-card h3{margin:0;font-size:11px;font-weight:750;color:var(--text-primary)}.maintenance-card p{margin:0;font-size:9px;line-height:1.5;color:var(--text-secondary)}
    .availability-label{justify-self:start;width:max-content;padding:3px 6px;border-radius:12px;background:var(--bg-surface);color:var(--text-secondary);font-size:8px;font-weight:700}.availability-label.available{background:var(--accent-light);color:var(--primary-dark)}.maintenance-card .danger-button{justify-self:start}.notice{display:flex;gap:7px;margin-top:9px;padding:8px;border-radius:7px;background:var(--primary-xlight);color:var(--text-secondary);font-size:8px;line-height:1.45}.notice i{color:var(--primary-dark);font-size:13px;flex:0 0 auto}
    .system-panel{grid-column:1/-1}.system-list{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid var(--border);border-radius:8px;overflow:hidden}.system-list>div{display:grid;grid-template-columns:16px 1fr;column-gap:6px;align-items:center;padding:9px;border-right:1px solid var(--border)}.system-list>div:last-child{border:0}.system-list i{grid-row:span 2;color:var(--primary-dark);font-size:14px}.system-list span{font-size:8px;color:var(--text-secondary)}.system-list strong{font-size:9px;color:var(--text-primary);font-weight:700;overflow-wrap:anywhere}
    .activity-panel{grid-column:1/-1}.refresh-button{display:inline-flex;align-items:center;gap:5px;padding:6px 8px;border:1px solid var(--border);border-radius:7px;background:var(--bg-surface);color:var(--primary-dark);font:650 9px var(--font-sans,system-ui,sans-serif);cursor:pointer}.refresh-button:disabled{opacity:.5;cursor:wait}
    .activity-table-wrap{width:100%;overflow:auto;border:1px solid var(--border);border-radius:8px}table{width:100%;border-collapse:collapse;font-size:9px}th{text-align:left;padding:8px 9px;background:var(--bg-surface-alt);color:var(--text-primary);font-size:8px;font-weight:750;white-space:nowrap}td{padding:8px 9px;border-top:1px solid var(--border);color:var(--text-secondary);vertical-align:middle}tbody tr:hover{background:var(--bg-surface-alt)}.activity-type{display:inline-flex;align-items:center;gap:5px;color:var(--color-danger);font-size:8px;font-weight:750;white-space:nowrap}.empty-state{text-align:center;padding:18px;color:var(--text-secondary)}
    .feedback{display:flex;align-items:flex-start;gap:6px;margin:8px 0 0;font-size:9px;line-height:1.45}.feedback.success{color:var(--color-success)}.feedback.error{color:var(--color-danger)}.permission-warning{display:flex;gap:8px;padding:10px;border-radius:8px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px}
    .dialog-backdrop{position:fixed;inset:0;z-index:var(--z-modal,400);display:grid;place-items:center;padding:16px;background:var(--bg-overlay);backdrop-filter:blur(4px)}.confirm-dialog{width:min(440px,100%);padding:20px;border:1px solid var(--border);border-radius:14px;background:var(--bg-surface);color:var(--text-primary);box-shadow:var(--shadow-float)}.dialog-warning{display:grid;place-items:center;width:40px;height:40px;border-radius:10px;background:var(--secondary-xlight);color:var(--color-danger);font-size:21px}.confirm-dialog h2{margin:13px 0 6px;font-size:16px;font-weight:750}.confirm-dialog p{font-size:10px;color:var(--text-secondary)}.confirm-dialog label{display:block;margin:13px 0 6px;font-size:9px;font-weight:750}.confirm-dialog input{width:100%;padding:9px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-surface);color:var(--text-primary);font:inherit;font-size:10px}.dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
    @media(max-width:1150px){.admin-workspace{grid-template-columns:150px minmax(0,1fr);gap:11px}.summary-item{padding:9px}.management-grid{grid-template-columns:1fr}.system-panel,.activity-panel{grid-column:1}.system-list{grid-template-columns:repeat(3,minmax(0,1fr))}.system-list>div:nth-child(3){border-right:0}.system-list>div:nth-child(-n+3){border-bottom:1px solid var(--border)}}
    @media(max-width:720px){.admin-heading{align-items:flex-start}.admin-heading h1{font-size:19px}.admin-heading p{font-size:10px}.admin-role{font-size:8px}.admin-workspace{grid-template-columns:1fr;gap:10px}.admin-section-nav{position:static;display:flex;flex-direction:row;overflow-x:auto;gap:4px;padding:6px;border-radius:9px}.nav-caption,.nav-help{display:none}.section-nav-item{width:auto;min-width:max-content;min-height:32px;padding:7px 9px;font-size:9px}.section-nav-item.active{box-shadow:inset 0 -2px 0 var(--primary)}.summary-strip{grid-template-columns:repeat(2,minmax(0,1fr))}.summary-item{border-bottom:1px solid var(--border)}.summary-item:nth-child(2){border-right:0}.summary-item:nth-child(3),.summary-item:nth-child(4){border-bottom:0}.summary-item{padding:8px}.summary-icon{width:29px;height:29px;font-size:14px}.quick-actions{gap:6px}.quick-label{width:100%;padding-bottom:3px}.quick-action{flex:1 1 calc(50% - 6px);font-size:8px}.admin-panel{padding:11px}.system-list{grid-template-columns:repeat(2,minmax(0,1fr))}.system-list>div{border-bottom:1px solid var(--border)}.system-list>div:nth-child(2n){border-right:0}.system-list>div:last-child{border-bottom:0}.system-list>div:nth-child(3){border-right:1px solid var(--border)}table{min-width:570px}}
    @media(prefers-reduced-motion:reduce){.section-nav-item{transition:none}}
  `],
)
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
  readonly activeSection = signal('overview');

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

  openTestMasterPicker(): void {
    if (!this.canManageTestCatalog() || this.testCatalogUploading()) return;
    document.getElementById('admin-test-master-file')?.click();
    this.scrollTo('master-data');
  }

  scrollTo(id: string): void {
    this.activeSection.set(id === 'admin-overview' ? 'overview' : id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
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

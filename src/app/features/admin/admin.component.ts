import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UserSessionService } from '../../core/services/user-session.service';
import { AuthTokenService } from '../../core/services/auth-token.service';
import { BackupRestoreComponent } from '../backup-restore/backup-restore.component';

interface AdminSystemInfo { application?: string; service?: string; mode?: string; status?: string; }
interface AdminActivity { timestamp: string; actor: string; action: string; module: string; description: string; status: string; }
interface AdminActivityPage { content: AdminActivity[]; page: number; size: number; totalElements: number; totalPages: number; }
type CollectionPaymentMethod = 'PERCENTAGE' | 'SLAB' | 'FIXED';
interface CollectionPaymentPolicy {
  schemaVersion: number;
  method: CollectionPaymentMethod;
  percentage: number;
  minimumFloorPaise: number;
  maximumCapPaise: number | null;
  fixedAmountPaise: number;
  slabs: Array<{ maxInvoicePaise: number; minimumPaymentPaise: number }>;
}

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [DatePipe, BackupRestoreComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="admin-page">
      <header class="admin-heading">
        <div class="heading-title"><span class="heading-icon"><i class="ti ti-shield-check"></i></span><div><h1>Admin Center</h1><p>Manage laboratory configuration, master data and system operations.</p></div></div>
        <div class="header-status"><span class="mode-chip"><i class="ti ti-user"></i> Single-Operator</span><span class="admin-access"><i class="ti ti-crown"></i> Administrator Access</span></div>
      </header>

      <nav class="admin-tabs" aria-label="Admin Center sections">
        <button type="button" class="admin-tab" [class.active]="activeSection() === 'overview'" (click)="selectSection('overview')"><i class="ti ti-home"></i> Overview</button>
        <button type="button" class="admin-tab" [class.active]="activeSection() === 'master-data'" (click)="selectSection('master-data')"><i class="ti ti-stack-2"></i> Master Data</button>
        <button type="button" class="admin-tab" [class.active]="activeSection() === 'data-management'" (click)="selectSection('data-management')"><i class="ti ti-database"></i> Data Management</button>
        <button type="button" class="admin-tab" [class.active]="activeSection() === 'billing-policy'" (click)="selectSection('billing-policy')"><i class="ti ti-wallet"></i> Billing &amp; Collection</button>
        <button type="button" class="admin-tab" [class.active]="activeSection() === 'security'" (click)="selectSection('security')"><i class="ti ti-shield-lock"></i> Security</button>
        <button type="button" class="admin-tab" [class.active]="activeSection() === 'activity-logs'" (click)="selectSection('activity-logs')"><i class="ti ti-file-text"></i> Activity Logs</button>
        <button type="button" class="admin-tab" [class.active]="activeSection() === 'system-information'" (click)="selectSection('system-information')"><i class="ti ti-info-circle"></i> System Information</button>
      </nav>

      @if (activeSection() === 'security') {
        <section class="workspace-section security-section">
          <div class="section-heading"><div><h2>Security &amp; Sessions</h2><p>Manage the inactivity policy applied to every signed-in user.</p></div><span class="policy-admin-chip"><i class="ti ti-shield-check"></i> Administrator only</span></div>
          <section class="session-timeout-card" aria-labelledby="session-timeout-heading">
            <div class="session-timeout-header">
              <span class="session-timeout-icon"><i class="ti ti-clock-shield"></i></span>
              <div class="session-timeout-title"><h3 id="session-timeout-heading">Automatic Session Timeout</h3><p>Automatically sign out users after a period of inactivity.</p></div>
              <div class="session-timeout-status"><span [class.status-disabled]="!idleTimeoutEnabledDraft()">{{ idleTimeoutEnabledDraft() ? 'Enabled' : 'Disabled' }}</span>
                <button type="button" class="policy-switch" role="switch" [attr.aria-checked]="idleTimeoutEnabledDraft()" [attr.aria-label]="'Automatic session timeout ' + (idleTimeoutEnabledDraft() ? 'enabled' : 'disabled')" [class.is-enabled]="idleTimeoutEnabledDraft()" [disabled]="timeoutLoading() || timeoutSaving()" (click)="toggleTimeoutEnabledDraft()"><span></span></button>
              </div>
            </div>
            <div class="session-timeout-duration">
              <div class="duration-heading"><strong>Session Timeout Duration</strong><p>Select how long a user can remain inactive before automatic sign out.</p></div>
              <div class="timeout-options" role="group" aria-label="Session timeout duration">
                @for (minute of timeoutOptions; track minute) {
                  <button type="button" class="timeout-option" [class.selected]="idleTimeoutMinutesDraft() === minute" [attr.aria-pressed]="idleTimeoutMinutesDraft() === minute" [disabled]="timeoutLoading() || timeoutSaving() || !idleTimeoutEnabledDraft()" (click)="selectTimeoutDuration(minute)"><span class="timeout-option-indicator"></span><span>{{ minute }} min</span></button>
                }
              </div>
              @if (!idleTimeoutEnabledDraft()) { <p class="duration-disabled-note"><i class="ti ti-info-circle"></i> Duration is saved for when automatic timeout is enabled again.</p> }
            </div>
            <div class="session-timeout-details">
              <div class="timeout-detail"><i class="ti ti-users"></i><span><small>Applies to</small><strong>All Users</strong></span></div>
              <div class="timeout-detail"><i class="ti ti-alert-triangle"></i><span><small>Warning Before Logout</small><strong>2 minutes</strong></span></div>
              <div class="timeout-detail"><i class="ti ti-logout"></i><span><small>Action on Timeout</small><strong>Automatic sign out</strong></span></div>
            </div>
            <div class="session-timeout-footer">
              <p class="session-timeout-hint"><i class="ti ti-info-circle"></i><span>Users will see a warning dialog 2 minutes before their session expires, with an option to continue the session.</span></p>
              <div class="session-timeout-actions">
                <button type="button" class="secondary-button" [disabled]="timeoutLoading() || timeoutSaving() || !timeoutHasChanges()" (click)="resetTimeoutDraft()"><i class="ti ti-refresh"></i> Reset</button>
                <button type="button" class="primary-button" [disabled]="timeoutLoading() || timeoutSaving() || !timeoutHasChanges()" (click)="saveSessionTimeout()"><i class="ti ti-device-floppy"></i>{{ timeoutSaving() ? 'Saving…' : 'Save Changes' }}</button>
              </div>
            </div>
            @if (timeoutLoading()) { <p class="feedback" role="status">Loading security settings…</p> }
            @if (timeoutSaving()) { <p class="feedback" role="status">Saving session timeout policy…</p> }
            @if (timeoutError()) { <p class="feedback error" role="alert">{{ timeoutError() }}</p> }
            @if (timeoutMessage()) { <p class="feedback success" role="status">{{ timeoutMessage() }}</p> }
          </section>
        </section>
      }
      @if (activeSection() === 'overview') {
        <div class="overview-heading"><div><h2>Workspace Overview</h2><p>Key configuration and master data status.</p></div></div>
        <div class="overview-layout">
          <div class="overview-left">
            <section class="overview-panel test-master-panel">
              <div class="overview-panel-heading"><span class="overview-panel-icon"><i class="ti ti-flask"></i></span><div><h2>Test Master</h2><p>Manage laboratory tests, packages and mappings.</p></div><span class="test-count">{{ testCatalogLoading() ? '…' : testCatalogConfigured() ? testCatalogActiveCount() + ' Tests' : 'Setup required' }}</span></div>
              @if (canManageTestCatalog()) {
                <div class="master-workspace">
                  <div class="master-tabs" role="tablist" aria-label="Test Master tools">
                    <button type="button" role="tab" [attr.aria-selected]="masterTab() === 'import'" [class.active]="masterTab() === 'import'" (click)="masterTab.set('import')"><i class="ti ti-upload"></i> Import / Update</button>
                    <button type="button" role="tab" [attr.aria-selected]="masterTab() === 'catalogue'" [class.active]="masterTab() === 'catalogue'" (click)="masterTab.set('catalogue')"><i class="ti ti-list"></i> Catalogue</button>
                    <button type="button" role="tab" [attr.aria-selected]="masterTab() === 'packages'" [class.active]="masterTab() === 'packages'" (click)="masterTab.set('packages')"><i class="ti ti-stack-2"></i> Packages</button>
                    <button type="button" role="tab" [attr.aria-selected]="masterTab() === 'package-tests'" [class.active]="masterTab() === 'package-tests'" (click)="masterTab.set('package-tests')"><i class="ti ti-layout-grid"></i> Package Tests</button>
                  </div>
                  @if (masterTab() === 'import') {
                    <div class="import-panel">
                      <div class="import-copy"><span class="excel-icon"><i class="ti ti-file-spreadsheet"></i></span><div><h3>Import Test Master Workbook</h3><p>Upload a validated .xlsx file with a <b>Tests</b> worksheet.<br>Optional <b>Packages</b> and <b>PackageTests</b> worksheets define mappings.</p></div></div>
                      <label class="file-picker" for="admin-test-master-file"><i class="ti ti-paperclip"></i><span>{{ testCatalogFileName() || 'Choose an Excel workbook (.xlsx)' }}</span><i class="ti ti-folder"></i></label>
                      <input class="visually-hidden-input" id="admin-test-master-file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" (change)="onTestMasterFileSelected($event)" [disabled]="testCatalogUploading()" />
                      <div class="import-actions"><button class="primary-button" type="button" [disabled]="!testCatalogFile() || testCatalogUploading()" (click)="uploadTestMaster()"><i class="ti ti-upload"></i>{{ testCatalogUploading() ? 'Uploading…' : 'Upload Workbook' }}</button><button class="secondary-button" type="button" [disabled]="testCatalogLoading() || testCatalogUploading()" (click)="downloadTestMasterTemplate()"><i class="ti ti-download"></i>Download Template</button></div>
                    </div>
                  } @else {
                    <div class="feature-placeholder"><i class="ti ti-tool"></i><strong>{{ masterTab() === 'catalogue' ? 'Test Catalogue' : masterTab() === 'packages' ? 'Test Packages' : 'Package Test Mapping' }}</strong><p>This view will be enabled when its dedicated read and update APIs are available. Workbook import remains available under Import / Update.</p></div>
                  }
                  @if (testCatalogMessage()) { <p class="feedback success" role="status"><i class="ti ti-circle-check"></i>{{ testCatalogMessage() }}</p> }
                  @if (testCatalogError()) { <p class="feedback error" role="alert">{{ testCatalogError() }}</p> }
                </div>
              } @else { <div class="permission-warning"><i class="ti ti-lock"></i><span>Your account does not have Test Master management permission.</span></div> }
            </section>
          </div>

          <div class="overview-right">
            <section class="overview-panel reset-panel">
              <div class="overview-panel-heading"><span class="overview-panel-icon reset-icon"><i class="ti ti-trash"></i></span><div><h2>Reset Test Data</h2><p>Destructive environment maintenance</p></div></div>
              <div class="reset-description">
                <p class="reset-impact">This permanently removes patient and workflow test records:</p>
                <ul class="reset-scope-list"><li>Patients and visits</li><li>Orders and billing</li><li>Samples and results</li><li>Generated reports</li></ul>
                <p class="reset-preserve"><i class="ti ti-shield-check"></i> Test Master, settings and administrator accounts are preserved.</p>
                <div class="reset-status-row"><span class="availability-label" [class.available]="resetEnabled()"><i class="ti ti-circle-check"></i>{{ resetLoading() ? 'Checking…' : resetEnabled() ? 'Enabled for this environment' : 'Protected · Disabled' }}</span><small class="reset-safety"><i class="ti ti-shield-lock"></i> Two-step confirmation required</small></div>
              </div>
              <div class="reset-action-row"><button class="danger-button reset-open-button" type="button" [disabled]="!resetEnabled() || resetLoading() || resetRunning()" (click)="openResetConfirmation()"><i class="ti ti-trash"></i> Reset test data</button></div>
              @if (resetMessage()) { <p class="feedback success" role="status">{{ resetMessage() }}</p> }
              @if (resetError()) { <p class="feedback error" role="alert">{{ resetError() }}</p> }
            </section>
          </div>
        </div>
        <section class="overview-panel activity-overview">
          <div class="overview-panel-heading activity-heading"><span class="overview-panel-icon"><i class="ti ti-list"></i></span><div><h2>Recent Admin Activity</h2><p>Actions recorded by the backend audit log.</p></div><button type="button" class="refresh-button" (click)="loadActivities()" [disabled]="activityLoading()"><i class="ti ti-refresh"></i>{{ activityLoading() ? 'Refreshing…' : 'Refresh' }}</button></div>
          @if (activityLoading() || activities().length > 0) {
            <div class="activity-table-wrap"><table><thead><tr><th>Date & Time</th><th>Administrator</th><th>Action</th><th>Module</th><th>Details</th><th>Status</th></tr></thead><tbody>
              @for (item of activities().slice(0, 10); track item.timestamp + item.action) { <tr><td>{{ item.timestamp | date:'dd MMM yyyy, hh:mm a' }}</td><td>{{ item.actor }}</td><td><span class="activity-type">{{ formatActivityAction(item.action) }}</span></td><td>{{ formatActivityAction(item.module) }}</td><td>{{ item.description }}</td><td><span class="activity-status" [class.failed]="item.status === 'FAILED'">{{ item.status }}</span></td></tr> }
              @empty { <tr><td colspan="6" class="empty-state">Loading activity…</td></tr> }
            </tbody></table></div>
          } @else {
            <div class="activity-empty-state" role="status">
              <i class="ti ti-history" aria-hidden="true"></i>
              <div><strong>No recent admin activity</strong><p>Recorded administrator actions will appear here.</p></div>
            </div>
          }
          @if (activityError()) { <p class="feedback error">{{ activityError() }}</p> }
        </section>
      }

      @if (activeSection() === 'master-data') {
        <section class="workspace-section"><div class="section-heading"><div><h2>Master Data</h2><p>Manage tests, packages and mappings.</p></div></div><p class="section-hint">Test Master tools are available in the Overview workspace. Select the relevant Test Master tab there.</p><button type="button" class="secondary-button" (click)="selectSection('overview')"><i class="ti ti-arrow-left"></i> Back to Overview</button></section>
      }
      @if (activeSection() === 'data-management') {
        <section class="workspace-section admin-data-management">
          <div class="section-heading"><div><h2>Data Management</h2><p>Protect, back up and restore the laboratory's local records.</p></div></div>
          <app-backup-restore />
        </section>
      }
      @if (activeSection() === 'billing-policy') {
        <section class="workspace-section collection-policy-section">
          <div class="section-heading">
            <div><h2>Billing &amp; Collection Policy</h2><p>Configure the minimum invoice payment required before sample collection can begin.</p></div>
            <span class="policy-admin-chip"><i class="ti ti-shield-check"></i> Administrator only</span>
          </div>
          @if (paymentPolicyLoading()) {
            <div class="policy-loading"><i class="ti ti-loader-2"></i> Loading current payment policy…</div>
          } @else {
            <div class="policy-intro"><i class="ti ti-info-circle"></i><span>This policy is evaluated separately for each test-order invoice. Zero payment remains blocked. Report release continues to require full payment.</span></div>
            <div class="policy-method-grid">
              <button type="button" class="policy-method-card" [class.selected]="paymentMethod() === 'PERCENTAGE'" (click)="paymentMethod.set('PERCENTAGE')">
                <i class="ti ti-percentage"></i><strong>Percentage-based</strong><small>Calculate a percentage of the invoice, with optional floor and cap.</small>
              </button>
              <button type="button" class="policy-method-card" [class.selected]="paymentMethod() === 'SLAB'" (click)="paymentMethod.set('SLAB')">
                <i class="ti ti-layers-subtract"></i><strong>Slab-based</strong><small>Set a minimum payment for each invoice value range.</small>
              </button>
              <button type="button" class="policy-method-card" [class.selected]="paymentMethod() === 'FIXED'" (click)="paymentMethod.set('FIXED')">
                <i class="ti ti-currency-rupee"></i><strong>Fixed amount</strong><small>Require the same configured amount, capped at the invoice total.</small>
              </button>
            </div>
            @if (paymentMethod() === 'PERCENTAGE') {
              <div class="policy-fields">
                <label><span>Invoice percentage (%)</span><input type="number" min="1" max="100" step="1" [value]="paymentPercentage()" (input)="paymentPercentage.set(+$any($event.target).value)" /></label>
                <label><span>Minimum floor (₹)</span><input type="number" min="0" step="1" [value]="paymentFloor()" (input)="paymentFloor.set($any($event.target).value)" /></label>
                <label><span>Maximum cap (₹) <small>Optional</small></span><input type="number" min="1" step="1" placeholder="No maximum" [value]="paymentCap()" (input)="paymentCap.set($any($event.target).value)" /></label>
              </div>
              <p class="policy-example">Example: a ₹2,000 invoice requires {{ previewMinimumPayment(200000) }} before sample collection.</p>
            }
            @if (paymentMethod() === 'FIXED') {
              <div class="policy-fields policy-fields--single">
                <label><span>Required fixed payment (₹)</span><input type="number" min="1" step="1" [value]="paymentFixedAmount()" (input)="paymentFixedAmount.set($any($event.target).value)" /></label>
              </div>
              <p class="policy-example">The required amount is capped at the invoice total. Small invoices must be paid in full if their total is below this amount.</p>
            }
            @if (paymentMethod() === 'SLAB') {
              <div class="policy-slab-table">
                <div class="policy-slab-heading"><strong>Invoice amount range</strong><strong>Minimum payment (₹)</strong></div>
                @for (slab of paymentSlabs(); track slab.id; let i = $index) {
                  <div class="policy-slab-row">
                    <label><span>{{ i === paymentSlabs().length - 1 ? 'Above previous range' : 'Up to (₹)' }}</span>
                      @if (i === paymentSlabs().length - 1) { <input value="No upper limit" disabled /> }
                      @else { <input type="number" min="1" step="1" [value]="slab.maxInvoice" (input)="updatePaymentSlab(i, 'maxInvoice', $any($event.target).value)" /> }
                    </label>
                    <label><span>Minimum payment (₹)</span><input type="number" min="1" step="1" [value]="slab.minimumPayment" (input)="updatePaymentSlab(i, 'minimumPayment', $any($event.target).value)" /></label>
                  </div>
                }
              </div>
              <p class="policy-example">Invoice ranges are checked from lowest to highest. The final range applies to all larger invoices.</p>
            }
            <div class="policy-actions">
              <span class="policy-save-feedback" [class.error]="paymentPolicyError()" role="status">{{ paymentPolicyError() || paymentPolicyMessage() }}</span>
              <button type="button" class="primary-button" (click)="saveCollectionPaymentPolicy()" [disabled]="paymentPolicySaving()">
                <i class="ti ti-device-floppy"></i>{{ paymentPolicySaving() ? 'Saving policy…' : 'Save Collection Policy' }}
              </button>
            </div>
          }
        </section>
      }
      @if (activeSection() === 'activity-logs') {
        <section class="workspace-section activity-section">
          <div class="section-heading"><div><h2>Activity Logs</h2><p>Search and review the complete administrator audit history.</p></div><button type="button" class="refresh-button" (click)="loadActivityPage()" [disabled]="activityPageLoading()"><i class="ti ti-refresh"></i>{{ activityPageLoading() ? 'Refreshing…' : 'Refresh' }}</button></div>
          <div class="activity-filters">
            <label class="activity-search"><span>Search activities</span><input type="search" placeholder="Administrator, action or details…" [value]="activitySearch()" (input)="activitySearch.set($any($event.target).value); applyActivityFilters()" /></label>
            <label><span>Module</span><select [value]="activityModule()" (change)="activityModule.set($any($event.target).value); applyActivityFilters()"><option value="">All modules</option><option value="TEST_MASTER">Test Master</option><option value="DATA_MANAGEMENT">Data Management</option><option value="SYSTEM">System</option><option value="ADMIN">Admin</option></select></label>
            <label><span>Status</span><select [value]="activityStatus()" (change)="activityStatus.set($any($event.target).value); applyActivityFilters()"><option value="">All statuses</option><option value="SUCCESS">Success</option><option value="FAILED">Failed</option></select></label>
            <label><span>From</span><input type="date" [value]="activityFrom()" (change)="activityFrom.set($any($event.target).value); applyActivityFilters()" /></label>
            <label><span>To</span><input type="date" [value]="activityTo()" (change)="activityTo.set($any($event.target).value); applyActivityFilters()" /></label>
          </div>
          <div class="activity-table-wrap"><table><thead><tr><th>Date &amp; Time</th><th>Administrator</th><th>Action</th><th>Module</th><th>Details</th><th>Status</th></tr></thead><tbody>@for (item of activityPageItems(); track item.timestamp + item.action + item.actor) { <tr><td>{{ item.timestamp | date:'dd MMM yyyy, hh:mm a' }}</td><td>{{ item.actor }}</td><td><span class="activity-type">{{ formatActivityAction(item.action) }}</span></td><td>{{ formatActivityAction(item.module) }}</td><td>{{ item.description }}</td><td><span class="activity-status" [class.failed]="item.status === 'FAILED'">{{ item.status }}</span></td></tr> } @empty { <tr><td colspan="6" class="empty-state">{{ activityPageLoading() ? 'Loading activity…' : 'No matching administrative activity.' }}</td></tr> }</tbody></table></div>
          <div class="activity-pagination"><span>Showing {{ activityTotalElements() === 0 ? 0 : activityPage() * activityPageSize() + 1 }}–{{ Math.min((activityPage() + 1) * activityPageSize(), activityTotalElements()) }} of {{ activityTotalElements() }} activities</span><div><label>Rows <select [value]="activityPageSize()" (change)="activityPageSize.set(+$any($event.target).value); loadActivityPage(0)"><option value="10">10</option><option value="20">20</option><option value="50">50</option></select></label><button type="button" class="secondary-button" [disabled]="activityPage() === 0 || activityPageLoading()" (click)="loadActivityPage(activityPage() - 1)">Previous</button><span>Page {{ activityTotalPages() === 0 ? 0 : activityPage() + 1 }} of {{ activityTotalPages() }}</span><button type="button" class="secondary-button" [disabled]="activityPage() + 1 >= activityTotalPages() || activityPageLoading()" (click)="loadActivityPage(activityPage() + 1)">Next</button></div></div>
        </section>
      }
      @if (activeSection() === 'system-information') {
        <section class="workspace-section"><div class="section-heading"><div><h2>System Information</h2><p>Current application and storage configuration.</p></div></div><div class="system-list"><div><i class="ti ti-app-window"></i><span>Application</span><strong>{{ systemInfo()?.application || 'MedPath LIS' }}</strong></div><div><i class="ti ti-code"></i><span>Release</span><strong>Phase 1 · Local-first</strong></div><div><i class="ti ti-database"></i><span>Storage</span><strong>Excel · Local</strong></div><div><i class="ti ti-users"></i><span>Operating mode</span><strong>Single-Operator</strong></div><div><i class="ti ti-shield-check"></i><span>Access</span><strong>Administrator</strong></div></div>@if(systemError()){<p class="feedback error">{{systemError()}}</p>}</section>
      }

      @if (showResetDialog()) {
        <div class="dialog-backdrop" role="presentation" (click)="closeResetDialog()"><section class="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title" (click)="$event.stopPropagation()">
          <button class="dialog-close" type="button" aria-label="Close confirmation" (click)="closeResetDialog()" [disabled]="resetRunning()"><i class="ti ti-x"></i></button>
          <div class="dialog-stepper"><span [class.current]="resetDialogStep() === 1" [class.complete]="resetDialogStep() > 1">1</span><i></i><span [class.current]="resetDialogStep() === 2">2</span></div>
          @if (resetDialogStep() === 1) {
            <span class="dialog-warning"><i class="ti ti-alert-triangle"></i></span><h2 id="reset-dialog-title">Are you sure you want to reset test data?</h2><p class="dialog-intro">This will permanently delete the following data:</p>
            <ul class="reset-impact-list"><li><i class="ti ti-check"></i> Patient and visit records</li><li><i class="ti ti-check"></i> Test orders and billing data</li><li><i class="ti ti-check"></i> Sample and result entries</li><li><i class="ti ti-check"></i> Reports and related workflow data</li></ul>
            <div class="dialog-actions"><button class="secondary-button" type="button" (click)="closeResetDialog()">Cancel</button><button class="danger-button" type="button" (click)="goToFinalResetConfirmation()">Proceed to Final Confirmation <i class="ti ti-arrow-right"></i></button></div>
          } @else {
            <span class="dialog-warning"><i class="ti ti-shield-lock"></i></span><h2 id="reset-dialog-title">Final Confirmation</h2><p class="dialog-intro">This action cannot be undone. Test Master, settings and administrator accounts will be preserved.</p>
            <label for="admin-reset-confirm">Type the exact phrase to authorize deletion</label><input id="admin-reset-confirm" type="text" autocomplete="off" [value]="confirmation()" (input)="confirmation.set($any($event.target).value)" placeholder="DELETE ALL TEST DATA">
            <div class="dialog-actions"><button class="secondary-button" type="button" (click)="resetDialogStep.set(1)" [disabled]="resetRunning()">Back</button><button class="danger-button" type="button" [disabled]="confirmation() !== 'DELETE ALL TEST DATA' || resetRunning()" (click)="resetTestData()">{{ resetRunning() ? 'Resetting…' : 'Permanently delete data' }}</button></div>
          }
        </section></div>
      }
    </section>
  `,
  styles: [`
    :host{display:block;color:var(--text-primary);font-family:var(--font-sans,system-ui,sans-serif)}
    .admin-page{width:100%;max-width:1600px;margin:0 auto;padding:2px 0 28px}
    .admin-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:13px;padding-bottom:12px;border-bottom:1px solid var(--border)}
    .heading-title{display:flex;align-items:center;gap:12px}.heading-icon{width:40px;height:40px;display:grid;place-items:center;border-radius:11px;background:var(--primary-xlight);color:var(--primary-dark);font-size:20px}
    .admin-heading h1{margin:0 0 3px;font-size:21px;line-height:1.25;font-weight:700;letter-spacing:-.02em}.admin-heading p{margin:0;font-size:11px;color:var(--text-secondary)}
    .overview-landing{display:grid;gap:16px;min-height:350px;padding:22px;border:1px solid var(--border);border-radius:11px;background:var(--bg-surface);box-shadow:var(--shadow-card)}
    .overview-welcome{display:flex;align-items:center;gap:14px;padding:18px;border-radius:9px;background:var(--bg-surface-alt)}
    .welcome-mark{display:grid;place-items:center;width:48px;height:48px;flex:0 0 auto;border-radius:12px;background:var(--primary-xlight);color:var(--primary-dark);font-size:24px}
    .overview-welcome h2{margin:0 0 5px;font-size:18px;font-weight:750}.overview-welcome p{margin:0;max-width:680px;font-size:11px;line-height:1.5;color:var(--text-secondary)}
    .overview-destinations{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;align-items:stretch}
    .destination-card{display:flex;align-items:center;gap:11px;min-width:0;min-height:112px;padding:14px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface);color:var(--text-primary);text-align:left;cursor:pointer;transition:border-color var(--transition-fast),background var(--transition-fast),transform var(--transition-fast)}
    .destination-card:hover{border-color:var(--primary);background:var(--bg-surface-alt);transform:translateY(-1px)}
    .destination-icon{display:grid;place-items:center;width:42px;height:42px;flex:0 0 auto;border-radius:10px;background:var(--primary-xlight);color:var(--primary-dark);font-size:21px}
    .data-destination-icon{background:var(--secondary-xlight);color:var(--color-danger)}.activity-destination-icon{background:var(--bg-surface-alt);color:var(--primary-dark)}
    .destination-copy{display:grid;gap:5px;min-width:0;flex:1}.destination-copy strong{font-size:11px;font-weight:750}.destination-copy small{font-size:9px;line-height:1.45;color:var(--text-secondary)}
    .destination-action{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto;color:var(--primary-dark);font-size:9px;font-weight:750}
    .admin-tabs{display:flex;align-items:stretch;gap:3px;margin-bottom:15px;padding:5px;border:1px solid var(--border);border-radius:10px;background:var(--bg-surface);box-shadow:var(--shadow-sm);overflow-x:auto}
    .admin-tab{display:inline-flex;align-items:center;justify-content:center;gap:8px;flex:1;min-width:max-content;padding:9px 14px;border:0;border-radius:7px;background:transparent;color:var(--text-secondary);font:650 11px var(--font-sans,system-ui,sans-serif);cursor:pointer;white-space:nowrap;transition:background var(--transition-fast),color var(--transition-fast)}
    .admin-tab i{font-size:15px;color:var(--primary-dark)}.admin-tab:hover{background:var(--bg-surface-alt);color:var(--text-primary)}.admin-tab.active{background:var(--primary-dark);color:var(--text-on-primary);box-shadow:var(--shadow-btn)}.admin-tab.active i{color:inherit}
    .workspace-section{margin-bottom:13px;padding:15px;border:1px solid var(--border);border-radius:11px;background:var(--bg-surface);box-shadow:var(--shadow-card);scroll-margin-top:16px}
    .section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}.section-heading h2{margin:0 0 3px;font-size:15px;font-weight:750}.section-heading p{margin:0;font-size:10px;color:var(--text-secondary)}
    .test-count{padding:6px 10px;border:1px solid var(--border);border-radius:20px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px;font-weight:700;white-space:nowrap}
    .catalog-status{display:flex;align-items:center;gap:9px;margin-bottom:10px;padding:9px 11px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface-alt)}.status-dot{width:8px;height:8px;flex:0 0 auto;border-radius:50%;background:var(--color-warning)}.status-dot.status-ready{background:var(--color-success)}.catalog-status>div{display:grid;gap:2px}.catalog-status strong{font-size:10px}.catalog-status small{font-size:9px;color:var(--text-secondary)}
    .master-workspace{border:1px solid var(--border);border-radius:9px;overflow:hidden}.master-tabs{display:flex;gap:2px;padding:5px;border-bottom:1px solid var(--border);background:var(--bg-surface-alt);overflow-x:auto}
    .master-tabs button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:max-content;padding:8px 12px;border:0;border-radius:6px;background:transparent;color:var(--text-secondary);font:650 9px var(--font-sans,system-ui,sans-serif);cursor:pointer}.master-tabs button i{font-size:13px;color:var(--primary-dark)}.master-tabs button.active{background:var(--primary-dark);color:var(--text-on-primary)}.master-tabs button.active i{color:inherit}
    .import-panel{padding:14px}.import-copy{display:flex;align-items:flex-start;gap:11px;margin-bottom:12px}.excel-icon{width:42px;height:42px;display:grid;place-items:center;flex:0 0 auto;border-radius:9px;background:var(--primary-xlight);color:var(--primary-dark);font-size:23px}.import-copy h3{margin:1px 0 4px;font-size:12px}.import-copy p{max-width:760px;margin:0;font-size:10px;line-height:1.5;color:var(--text-secondary)}
    .visually-hidden-input{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.file-picker{display:flex;align-items:center;gap:9px;min-height:38px;padding:8px 11px;border:1px solid var(--border-strong);border-radius:7px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:10px;cursor:pointer}.file-picker span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.file-picker i:last-child{color:var(--primary-dark)}.file-picker:hover{border-color:var(--primary)}
    .import-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.primary-button,.secondary-button,.danger-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;padding:7px 12px;border:1px solid transparent;border-radius:7px;font:650 10px var(--font-sans,system-ui,sans-serif);cursor:pointer}.primary-button{background:var(--primary-dark);color:var(--text-on-primary);box-shadow:var(--shadow-btn)}.secondary-button{border-color:var(--border-strong);background:var(--bg-surface);color:var(--text-primary)}.danger-button{background:var(--color-danger);color:#fff}.primary-button:disabled,.secondary-button:disabled,.danger-button:disabled{opacity:.45;cursor:not-allowed}
    .feature-placeholder{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:145px;padding:22px;text-align:center;color:var(--text-secondary)}.feature-placeholder>i{margin-bottom:8px;font-size:24px;color:var(--primary-dark)}.feature-placeholder strong{font-size:11px;color:var(--text-primary)}.feature-placeholder p{max-width:430px;margin:5px 0 0;font-size:9px;line-height:1.5}
    .data-section{padding-bottom:12px}.maintenance-layout{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:14px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}.maintenance-description{display:flex;align-items:flex-start;gap:11px;min-width:0}.maintenance-icon{width:38px;height:38px;display:grid;place-items:center;flex:0 0 auto;border-radius:9px;background:var(--secondary-xlight);color:var(--color-danger);font-size:19px}.maintenance-description h3{margin:0 0 5px;font-size:12px}.maintenance-description p{max-width:750px;margin:0 0 8px;font-size:9px;line-height:1.5;color:var(--text-secondary)}.availability-label{display:inline-flex;padding:4px 8px;border-radius:15px;background:var(--bg-surface);color:var(--text-secondary);font-size:8px;font-weight:750}.availability-label.available{background:var(--accent-light);color:var(--primary-dark)}.maintenance-action{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:0 0 auto}.maintenance-action small{display:flex;align-items:center;gap:4px;color:var(--text-tertiary);font-size:8px;white-space:nowrap}.notice{display:flex;gap:7px;margin-top:9px;padding:8px 10px;border-radius:7px;background:var(--primary-xlight);color:var(--text-secondary);font-size:9px;line-height:1.45}.notice i{color:var(--primary-dark);font-size:13px;flex:0 0 auto}
    .activity-section{margin-bottom:0}.refresh-button{display:inline-flex;align-items:center;gap:5px;padding:7px 9px;border:1px solid var(--border);border-radius:7px;background:var(--bg-surface);color:var(--primary-dark);font:650 9px var(--font-sans,system-ui,sans-serif);cursor:pointer}.refresh-button:disabled{opacity:.5;cursor:wait}.activity-table-wrap{width:100%;overflow:auto;border:1px solid var(--border);border-radius:8px}table{width:100%;border-collapse:collapse;font-size:9px}th{text-align:left;padding:9px 10px;background:var(--bg-surface-alt);color:var(--text-primary);font-size:8px;font-weight:750;white-space:nowrap}td{padding:9px 10px;border-top:1px solid var(--border);color:var(--text-secondary);vertical-align:middle}tbody tr:hover{background:var(--bg-surface-alt)}.activity-type{display:inline-flex;align-items:center;gap:5px;color:var(--color-danger);font-size:8px;font-weight:750;white-space:nowrap}.empty-state{text-align:center;padding:20px;color:var(--text-secondary)}
    .security-section{padding:18px}
    .session-timeout-card{overflow:hidden;border:1px solid var(--border);border-radius:13px;background:var(--bg-surface);box-shadow:var(--shadow-card)}
    .session-timeout-header{display:flex;align-items:center;gap:13px;padding:17px 19px;border-bottom:1px solid var(--border);background:linear-gradient(110deg,var(--bg-surface-alt),var(--bg-surface))}
    .session-timeout-icon{display:grid;place-items:center;width:48px;height:48px;flex:0 0 auto;border-radius:12px;background:var(--primary-xlight);color:var(--primary-dark);font-size:23px}
    .session-timeout-title{min-width:0;flex:1}.session-timeout-title h3{margin:0 0 4px;font-size:15px;font-weight:750;letter-spacing:-.01em}.session-timeout-title p{margin:0;color:var(--text-secondary);font-size:10px;line-height:1.45}
    .session-timeout-status{display:flex;align-items:center;gap:11px;font-size:10px;font-weight:750;color:var(--color-success)}.session-timeout-status .status-disabled{color:var(--text-secondary)}
    .policy-switch{position:relative;width:44px;height:25px;padding:0;border:1px solid var(--border-strong);border-radius:20px;background:var(--bg-surface-alt);cursor:pointer;transition:background var(--transition-fast),border-color var(--transition-fast)}
    .policy-switch span{position:absolute;top:3px;left:3px;width:17px;height:17px;border-radius:50%;background:var(--text-tertiary);box-shadow:var(--shadow-sm);transition:transform var(--transition-fast),background var(--transition-fast)}
    .policy-switch.is-enabled{border-color:var(--primary);background:var(--primary)}.policy-switch.is-enabled span{transform:translateX(19px);background:#fff}.policy-switch:disabled{opacity:.55;cursor:wait}
    .session-timeout-duration{padding:17px 19px 16px}.duration-heading strong{font-size:12px;font-weight:750}.duration-heading p{margin:4px 0 12px;color:var(--text-secondary);font-size:10px}
    .timeout-options{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:9px}
    .timeout-option{display:flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:8px 10px;border:1px solid var(--border-strong);border-radius:9px;background:var(--bg-surface);color:var(--text-primary);font:700 11px var(--font-sans,system-ui,sans-serif);cursor:pointer;transition:border-color var(--transition-fast),background var(--transition-fast),color var(--transition-fast),box-shadow var(--transition-fast)}
    .timeout-option:hover:not(:disabled){border-color:var(--primary);background:var(--bg-surface-alt)}.timeout-option.selected{border-color:var(--primary);background:var(--primary-xlight);color:var(--primary-dark);box-shadow:inset 0 0 0 1px var(--primary)}
    .timeout-option-indicator{width:15px;height:15px;flex:0 0 auto;border:1.5px solid var(--text-tertiary);border-radius:50%;background:transparent}.timeout-option.selected .timeout-option-indicator{border:4px solid var(--primary);background:var(--bg-surface)}
    .timeout-option:disabled{opacity:.5;cursor:not-allowed}.duration-disabled-note{display:flex;align-items:center;gap:6px;margin:10px 0 0;color:var(--text-secondary);font-size:9px}.duration-disabled-note i{color:var(--primary-dark);font-size:13px}
    .session-timeout-details{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:13px 19px;border-top:1px solid var(--border);background:var(--bg-surface-alt)}
    .timeout-detail{display:flex;align-items:center;justify-content:center;gap:10px;min-width:0;padding:2px 12px}.timeout-detail+.timeout-detail{border-left:1px solid var(--border)}.timeout-detail>i{flex:0 0 auto;color:var(--primary-dark);font-size:20px}.timeout-detail span{display:grid;gap:3px;min-width:0}.timeout-detail small{color:var(--text-secondary);font-size:9px}.timeout-detail strong{font-size:10px;font-weight:750}
    .session-timeout-footer{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:13px 18px;border-top:1px solid var(--border)}.session-timeout-hint{display:flex;align-items:flex-start;gap:8px;max-width:650px;margin:0;padding:10px 12px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px;line-height:1.5}.session-timeout-hint i{flex:0 0 auto;color:var(--primary-dark);font-size:14px}
    .session-timeout-actions{display:flex;align-items:center;gap:8px;flex:0 0 auto}.session-timeout-actions button{min-height:37px;padding:8px 13px;font-size:10px}
    @media(max-width:900px){.timeout-options{grid-template-columns:repeat(3,minmax(0,1fr))}.session-timeout-footer{align-items:stretch;flex-direction:column}.session-timeout-actions{justify-content:flex-end}}
    @media(max-width:560px){.security-section{padding:11px}.session-timeout-header{align-items:flex-start;flex-wrap:wrap;padding:13px}.session-timeout-status{width:100%;justify-content:space-between;padding-left:61px}.session-timeout-duration{padding:13px}.timeout-options{grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.timeout-option{min-height:40px}.session-timeout-details{grid-template-columns:1fr;gap:10px;padding:12px 14px}.timeout-detail{justify-content:flex-start;padding:3px 0}.timeout-detail+.timeout-detail{padding-top:10px;border-top:1px solid var(--border);border-left:0}.session-timeout-footer{padding:12px}.session-timeout-actions{display:grid;grid-template-columns:1fr 1fr}.session-timeout-actions button{width:100%}}
    .feedback{display:flex;align-items:flex-start;gap:6px;margin:9px 0 0;font-size:9px;line-height:1.45}.feedback.success{color:var(--color-success)}.feedback.error{color:var(--color-danger)}.permission-warning{display:flex;gap:8px;padding:11px;border-radius:8px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px}
    .dialog-backdrop{position:fixed;inset:0;z-index:var(--z-modal,400);display:grid;place-items:center;padding:16px;background:var(--bg-overlay);backdrop-filter:blur(5px)}.confirm-dialog{position:relative;width:min(500px,100%);padding:22px;border:1px solid var(--border-strong);border-radius:14px;background:var(--bg-surface);color:var(--text-primary);box-shadow:var(--shadow-float)}.dialog-close{position:absolute;top:12px;right:12px;width:30px;height:30px;border:0;border-radius:7px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:15px;cursor:pointer}.dialog-stepper{display:flex;align-items:center;justify-content:center;gap:10px;margin:0 0 18px}.dialog-stepper span{display:grid;place-items:center;width:25px;height:25px;border:1px solid var(--border-strong);border-radius:50%;color:var(--text-secondary);font-size:10px}.dialog-stepper span.current{border-color:var(--primary);background:var(--primary);color:var(--text-on-primary)}.dialog-stepper span.complete{border-color:var(--color-success);background:var(--color-success);color:#fff}.dialog-stepper i{width:50px;height:1px;background:var(--border-strong)}
    .dialog-warning{display:grid;place-items:center;width:42px;height:42px;margin-bottom:12px;border-radius:11px;background:var(--secondary-xlight);color:var(--color-danger);font-size:22px}.confirm-dialog h2{margin:0 0 7px;font-size:17px;font-weight:750}.dialog-intro{margin:0 0 12px;font-size:10px;line-height:1.5;color:var(--text-secondary)}.reset-impact-list{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:0;padding:12px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface-alt);list-style:none}.reset-impact-list li{display:flex;align-items:center;gap:6px;font-size:9px;color:var(--text-primary)}.reset-impact-list i{color:var(--color-success);font-size:13px}.confirm-dialog label{display:block;margin:12px 0 6px;font-size:9px;font-weight:750}.confirm-dialog input{width:100%;padding:10px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-surface);color:var(--text-primary);font:inherit;font-size:10px}.dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:17px}
    @media(max-width:760px){.overview-destinations{grid-template-columns:1fr}.destination-card{min-height:84px}.admin-heading h1{font-size:19px}.admin-tabs{justify-content:flex-start}.admin-tab{flex:0 0 auto;padding:9px 11px;font-size:9px}.workspace-section{padding:11px}.maintenance-layout{align-items:flex-start;flex-direction:column;gap:12px}.maintenance-action{align-items:flex-start}.reset-impact-list{grid-template-columns:1fr}.confirm-dialog{padding:17px}.dialog-actions{flex-wrap:wrap}.dialog-actions button{flex:1}}
    @media(prefers-reduced-motion:reduce){.admin-tab{transition:none}}


    /* Compact Test Master sizing: preserve the approved hierarchy without oversized desktop scaling. */
    .test-master-panel{padding:16px;border-radius:12px}
    .test-master-panel>.overview-panel-heading{gap:12px;margin-bottom:14px}
    .test-master-panel>.overview-panel-heading .overview-panel-icon{width:44px;height:44px;border-radius:11px;font-size:22px}
    .test-master-panel>.overview-panel-heading h2{font-size:17px;line-height:1.25;letter-spacing:-.01em}
    .test-master-panel>.overview-panel-heading p{font-size:11px;line-height:1.4}
    .test-master-panel>.overview-panel-heading .test-count{padding:8px 12px;font-size:11px;border:0;border-radius:24px}
    .test-master-panel .master-workspace{border:1px solid var(--border);border-radius:10px}
    .test-master-panel .master-tabs{gap:3px;padding:5px;background:var(--bg-surface-alt)}
    .test-master-panel .master-tabs button{gap:7px;padding:10px 12px;border-radius:7px;font-size:11px;font-weight:650}
    .test-master-panel .master-tabs button i{font-size:15px}
    .test-master-panel .import-panel{padding:14px}
    .test-master-panel .import-copy{align-items:flex-start;gap:11px;margin-bottom:13px}
    .test-master-panel .excel-icon{width:44px;height:44px;border-radius:10px;font-size:22px}
    .test-master-panel .import-copy h3{margin:1px 0 5px;font-size:13px;line-height:1.3;font-weight:750;letter-spacing:.01em}
    .test-master-panel .import-copy p{max-width:none;font-size:11px;line-height:1.45}
    .test-master-panel .file-picker{min-height:42px;gap:9px;padding:9px 12px;border-width:1px;border-radius:8px;font-size:11px}
    .test-master-panel .file-picker i{font-size:14px}
    .test-master-panel .import-actions{gap:9px;margin-top:11px}
    .test-master-panel .import-actions .primary-button,.test-master-panel .import-actions .secondary-button{min-height:40px;padding:9px 14px;border-radius:8px;font-size:11px;font-weight:700}
    .test-master-panel .import-actions button i{font-size:14px}
    .test-master-panel .feature-placeholder{min-height:140px;font-size:12px}
    .reset-panel{min-height:0}
    .reset-panel .reset-description{flex:initial}
    @media(max-width:950px){
      .test-master-panel{padding:14px}
      .test-master-panel>.overview-panel-heading h2{font-size:16px}
      .test-master-panel>.overview-panel-heading p{font-size:10px}
      .test-master-panel .master-tabs button{padding:9px 10px;font-size:10px}
      .test-master-panel .import-copy h3{font-size:12px}
      .test-master-panel .import-copy p,.test-master-panel .file-picker{font-size:10px}
      .test-master-panel .import-actions .primary-button,.test-master-panel .import-actions .secondary-button{font-size:10px}
    }
    @media(max-width:560px){
      .test-master-panel{padding:11px}
      .test-master-panel>.overview-panel-heading .overview-panel-icon{width:40px;height:40px;font-size:19px}
      .test-master-panel>.overview-panel-heading h2{font-size:15px}
      .test-master-panel>.overview-panel-heading p{font-size:10px}
      .test-master-panel .master-tabs{overflow-x:auto}
      .test-master-panel .master-tabs button{flex:0 0 auto;padding:8px;font-size:9px}
      .test-master-panel .import-copy{gap:8px}
      .test-master-panel .excel-icon{width:38px;height:38px;font-size:18px}
      .test-master-panel .import-copy h3{font-size:11px}
      .test-master-panel .import-copy p{font-size:9px}
      .test-master-panel .file-picker{min-height:38px;font-size:9px}
      .test-master-panel .import-actions{display:grid;grid-template-columns:1fr}
      .test-master-panel .import-actions .primary-button,.test-master-panel .import-actions .secondary-button{width:100%;min-height:38px;font-size:10px}
    }

    .admin-access{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border:1px solid var(--color-success);border-radius:22px;background:var(--bg-surface);color:var(--text-primary);font-size:10px;font-weight:750;white-space:nowrap}.admin-access i{color:var(--color-success);font-size:16px}
    .overview-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:18px 2px 12px}.overview-heading h2{margin:0 0 3px;font-size:17px;font-weight:750}.overview-heading p{margin:0;font-size:10px;color:var(--text-secondary)}.mode-chip{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border:1px solid var(--primary);border-radius:20px;background:var(--primary-xlight);color:var(--primary-dark);font-size:10px;font-weight:750}
    .overview-layout{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(300px,.9fr);gap:14px;align-items:stretch;margin-bottom:14px}.overview-left,.overview-right{display:flex;flex-direction:column;gap:12px;min-width:0}
    .overview-metrics{display:flex;align-items:center;gap:16px;min-height:80px;padding:12px 16px;border:1px solid var(--border-strong);border-radius:12px;background:var(--bg-surface);box-shadow:var(--shadow-card)}.metric-item{display:flex;align-items:center;gap:12px;flex:1;min-width:0}.metric-icon{width:46px;height:46px;display:grid;place-items:center;flex:0 0 auto;border-radius:11px;background:var(--primary-xlight);color:var(--primary-dark);font-size:24px}.catalogue-metric{background:var(--accent-light);color:var(--primary-dark)}.metric-item div{display:grid;gap:3px}.metric-item small{font-size:10px;color:var(--text-secondary)}.metric-item strong{font-size:15px;font-weight:750;color:var(--text-primary)}.metric-divider{height:44px;width:1px;background:var(--border-strong)}.status-check{margin-left:5px;color:var(--color-success)}.status-check.hidden{display:none}
    .overview-panel{min-width:0;padding:14px;border:1px solid var(--border-strong);border-radius:12px;background:var(--bg-surface);box-shadow:var(--shadow-card)}.overview-panel-heading{display:flex;align-items:center;gap:10px;margin-bottom:12px}.overview-panel-icon{width:42px;height:42px;display:grid;place-items:center;flex:0 0 auto;border-radius:10px;background:var(--primary-xlight);color:var(--primary-dark);font-size:21px}.overview-panel-heading h2{margin:0 0 3px;font-size:15px;font-weight:750}.overview-panel-heading p{margin:0;font-size:10px;color:var(--text-secondary)}.test-count{margin-left:auto;padding:7px 11px;border-radius:20px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:10px;font-weight:750;white-space:nowrap}
    .test-master-panel{flex:1}.master-workspace{border:1px solid var(--border);border-radius:9px;overflow:hidden}.master-tabs{display:flex;gap:3px;padding:5px;border-bottom:1px solid var(--border);background:var(--bg-surface-alt);overflow-x:auto}.master-tabs button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:max-content;padding:9px 11px;border:0;border-radius:7px;background:transparent;color:var(--text-secondary);font:650 10px var(--font-sans,system-ui,sans-serif);cursor:pointer}.master-tabs button i{font-size:14px;color:var(--primary-dark)}.master-tabs button.active{background:var(--primary-dark);color:var(--text-on-primary)}.master-tabs button.active i{color:inherit}
    .import-panel{padding:13px}.import-copy{display:flex;align-items:flex-start;gap:10px;margin-bottom:11px}.excel-icon{width:43px;height:43px;display:grid;place-items:center;flex:0 0 auto;border-radius:10px;background:var(--primary-xlight);color:var(--primary-dark);font-size:24px}.import-copy h3{margin:1px 0 4px;font-size:12px;font-weight:750}.import-copy p{margin:0;font-size:10px;line-height:1.5;color:var(--text-secondary)}.visually-hidden-input{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.file-picker{display:flex;align-items:center;gap:9px;min-height:38px;padding:8px 11px;border:1px solid var(--border-strong);border-radius:8px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:10px;cursor:pointer}.file-picker span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.file-picker i:last-child{color:var(--primary-dark)}.import-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
    .reset-panel{display:flex;flex-direction:column;min-height:100%}.reset-icon{background:var(--secondary-xlight);color:var(--color-danger)}.reset-description{flex:1;padding:13px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}.reset-description p{margin:0 0 11px;font-size:10px;line-height:1.55;color:var(--text-secondary)}.availability-label{display:inline-flex;padding:5px 9px;border-radius:16px;background:var(--bg-surface);color:var(--text-secondary);font-size:9px;font-weight:750}.availability-label.available{background:var(--accent-light);color:var(--primary-dark)}.reset-open-button{align-self:flex-end;margin-top:11px}.reset-safety{display:flex;align-items:center;justify-content:flex-end;gap:5px;margin-top:7px;color:var(--text-tertiary);font-size:9px}.activity-overview{margin-bottom:0}.activity-heading{margin-bottom:10px}.activity-heading .refresh-button{margin-left:auto}
    .section-hint{margin:0 0 12px;color:var(--text-secondary);font-size:11px}.system-list{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid var(--border);border-radius:8px;overflow:hidden}.system-list>div{display:grid;grid-template-columns:16px 1fr;column-gap:6px;align-items:center;padding:10px;border-right:1px solid var(--border)}.system-list>div:last-child{border:0}.system-list i{grid-row:span 2;color:var(--primary-dark);font-size:14px}.system-list span{font-size:9px;color:var(--text-secondary)}.system-list strong{font-size:10px;color:var(--text-primary);font-weight:700;overflow-wrap:anywhere}
    @media(max-width:950px){.overview-layout{grid-template-columns:1fr}.overview-right{order:2}.reset-panel{min-height:0}.reset-description{flex:initial}.system-list{grid-template-columns:repeat(3,minmax(0,1fr))}.system-list>div:nth-child(3){border-right:0}.system-list>div:nth-child(-n+3){border-bottom:1px solid var(--border)}}
    @media(max-width:700px){.admin-heading{align-items:flex-start}.admin-access{padding:6px 8px;font-size:8px}.admin-tabs{justify-content:flex-start}.admin-tab{flex:0 0 auto}.overview-heading{align-items:flex-start}.overview-metrics{gap:9px;padding:9px}.metric-icon{width:35px;height:35px;font-size:18px}.metric-item{gap:7px}.metric-item small{font-size:8px}.metric-item strong{font-size:12px}.overview-panel{padding:10px}.master-tabs button{padding:8px;font-size:9px}.import-actions button{flex:1}.system-list{grid-template-columns:repeat(2,minmax(0,1fr))}.system-list>div:nth-child(2n){border-right:0}.system-list>div:nth-child(3){border-right:1px solid var(--border)}.system-list>div{border-bottom:1px solid var(--border)}.system-list>div:last-child{border-bottom:0}}
  
    /* Overview space optimisation: keep controls compact and give audit history room. */
    .header-status{display:flex;align-items:center;gap:10px;flex:0 0 auto}
    .admin-heading{gap:16px}
    .overview-heading{margin:14px 2px 10px}
    .overview-layout{grid-template-columns:minmax(0,1.25fr) minmax(300px,.9fr);gap:12px;align-items:start;margin-bottom:12px}
    .overview-left,.overview-right{gap:0;min-width:0}
    .test-master-panel{padding:14px;border-radius:12px}
    .test-master-panel>.overview-panel-heading{gap:11px;margin-bottom:12px}
    .test-master-panel>.overview-panel-heading .overview-panel-icon{width:42px;height:42px;border-radius:10px;font-size:21px}
    .test-master-panel>.overview-panel-heading h2{font-size:16px;line-height:1.25}
    .test-master-panel>.overview-panel-heading p{font-size:10px;line-height:1.35}
    .test-master-panel>.overview-panel-heading .test-count{padding:7px 11px;font-size:10px}
    .test-master-panel .master-tabs{gap:2px;padding:4px}
    .test-master-panel .master-tabs button{gap:6px;padding:9px 10px;border-radius:7px;font-size:10px}
    .test-master-panel .master-tabs button i{font-size:14px}
    .test-master-panel .import-panel{padding:12px}
    .test-master-panel .import-copy{gap:10px;margin-bottom:10px}
    .test-master-panel .excel-icon{width:40px;height:40px;border-radius:9px;font-size:20px}
    .test-master-panel .import-copy h3{font-size:12px;margin:0 0 4px}
    .test-master-panel .import-copy p{font-size:10px;line-height:1.4}
    .test-master-panel .file-picker{min-height:38px;padding:8px 10px;font-size:10px}
    .test-master-panel .import-actions{gap:8px;margin-top:9px}
    .test-master-panel .import-actions .primary-button,.test-master-panel .import-actions .secondary-button{min-height:36px;padding:7px 12px;font-size:10px}
    .reset-panel{padding:14px;min-height:0;align-self:start}
    .reset-panel .overview-panel-heading{margin-bottom:9px}
    .reset-panel .overview-panel-icon{width:40px;height:40px;font-size:20px}
    .reset-panel .overview-panel-heading h2{font-size:15px}
    .reset-panel .overview-panel-heading p{font-size:10px}
    .reset-description{padding:11px 12px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}
    .reset-description .reset-impact{margin:0 0 7px;font-size:10px;font-weight:700;color:var(--text-primary)}
    .reset-scope-list{display:grid;grid-template-columns:1fr 1fr;gap:5px 12px;margin:0 0 9px;padding:0;list-style:none}
    .reset-scope-list li{position:relative;padding-left:13px;font-size:10px;line-height:1.35;color:var(--text-secondary)}
    .reset-scope-list li:before{content:"";position:absolute;left:0;top:5px;width:5px;height:5px;border-radius:50%;background:var(--color-danger)}
    .reset-preserve{display:flex;align-items:flex-start;gap:6px;margin:0 0 9px;padding-top:8px;border-top:1px solid var(--border);font-size:9px;line-height:1.4;color:var(--text-secondary)}
    .reset-preserve i{flex:0 0 auto;color:var(--color-success);font-size:13px}
    .reset-status-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
    .reset-status-row .availability-label{align-items:center;gap:5px;font-size:9px}
    .reset-status-row .reset-safety{margin:0;font-size:8px}
    .reset-action-row{display:flex;justify-content:flex-end;margin-top:9px}
    .reset-action-row .reset-open-button{margin:0}
    .activity-overview{min-height:240px;padding:14px}
    .activity-overview .activity-table-wrap{min-height:135px}
    .activity-overview table{min-height:135px}
    .activity-overview tbody tr:only-child td.empty-state{height:90px}
    @media(max-width:950px){
      .overview-layout{grid-template-columns:1fr;gap:12px}
      .reset-panel{align-self:stretch}
      .reset-description{flex:initial}
    }
    @media(max-width:700px){
      .header-status{gap:6px}
      .header-status .mode-chip,.header-status .admin-access{padding:6px 8px;font-size:8px}
      .reset-scope-list{grid-template-columns:1fr 1fr}
      .activity-overview{min-height:200px}
    }
    @media(max-width:520px){
      .admin-heading{align-items:flex-start}
      .header-status{align-items:flex-end;flex-direction:column}
      .reset-scope-list{grid-template-columns:1fr}
    }

    /* Prevent the right-hand maintenance card from stretching to the Test Master height.
       The activity panel below now owns the available vertical space instead. */
    .overview-layout{align-items:start}
    .overview-left,.overview-right{align-self:start}
    .test-master-panel{flex:0 0 auto}
    .reset-panel{height:auto;min-height:0;align-self:start}
    .reset-description{flex:initial}
    .activity-overview{min-height:0;display:flex;flex-direction:column;gap:10px}
    .activity-overview .activity-table-wrap{min-height:0;max-height:360px;overflow:auto}
    .activity-overview table{width:100%;height:auto;min-height:0}
    .activity-overview .activity-empty-state{display:flex;align-items:center;gap:12px;min-height:76px;padding:14px 16px;border:1px dashed var(--border);border-radius:9px;background:var(--bg-surface-alt)}
    .activity-overview .activity-empty-state>i{display:grid;place-items:center;width:36px;height:36px;flex:0 0 auto;border-radius:9px;background:var(--primary-xlight);color:var(--primary-dark);font-size:19px}
    .activity-overview .activity-empty-state strong{display:block;margin:0 0 3px;font-size:11px;font-weight:750;color:var(--text-primary)}
    .activity-overview .activity-empty-state p{margin:0;font-size:10px;line-height:1.4;color:var(--text-secondary)}
    .activity-overview .activity-table-wrap tbody tr:only-child td.empty-state{height:52px}
    @media(max-width:950px){
      .overview-layout{align-items:stretch}
      .overview-left,.overview-right{align-self:stretch}
      .reset-panel{align-self:stretch}
      .activity-overview{min-height:0}
    }
    @media(max-width:520px){
      .activity-overview{min-height:0}
    }

    /* Keep Test Master and Reset Test Data visually balanced on desktop. */
    .overview-layout{grid-template-columns:repeat(2,minmax(0,1fr));column-gap:16px}
    .overview-left,.overview-right{width:100%;min-width:0}
    .test-master-panel,.reset-panel{width:100%;box-sizing:border-box}
    @media(max-width:950px){
      .overview-layout{grid-template-columns:minmax(0,1fr)}
    }

    /* Equalise the two overview cards to the height of the taller card. */
    .overview-layout{align-items:stretch}
    .overview-left,.overview-right{align-self:stretch;height:100%}
    .overview-left>.overview-panel,.overview-right>.overview-panel{height:100%;box-sizing:border-box}
    .test-master-panel,.reset-panel{height:100%;box-sizing:border-box}
    .reset-panel{display:flex;flex-direction:column}
    .reset-panel .reset-action-row{margin-top:auto;padding-top:9px}
    @media(max-width:950px){
      .overview-layout{align-items:stretch}
      .overview-left,.overview-right{height:auto}
      .overview-left>.overview-panel,.overview-right>.overview-panel{height:auto}
      .test-master-panel,.reset-panel{height:auto}
    }

    .activity-filters{display:grid;grid-template-columns:minmax(220px,2fr) repeat(4,minmax(110px,1fr));gap:9px;margin:0 0 12px}
    .activity-filters label{display:grid;gap:5px;min-width:0;color:var(--text-secondary);font-size:9px;font-weight:650}
    .activity-filters input,.activity-filters select,.activity-pagination select{width:100%;min-width:0;box-sizing:border-box;padding:8px 9px;border:1px solid var(--border-strong);border-radius:7px;background:var(--bg-surface);color:var(--text-primary);font:inherit;font-size:10px}
    .activity-table-wrap{max-height: min(58vh, 560px);overflow:auto;border:1px solid var(--border);border-radius:8px}
    .activity-section .activity-table-wrap table{width:100%;min-width:900px;border-collapse:separate;border-spacing:0}
    .activity-pagination{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:11px;color:var(--text-secondary);font-size:9px}
    .activity-pagination>div{display:flex;align-items:center;gap:8px}
    .activity-pagination label{display:flex;align-items:center;gap:5px}
    .activity-pagination select{width:auto;padding:6px}
    .activity-pagination .secondary-button{min-height:29px;padding:5px 9px}
    @media(max-width:900px){.activity-filters{grid-template-columns:repeat(2,minmax(0,1fr))}.activity-search{grid-column:1/-1}}
    @media(max-width:560px){.activity-pagination{align-items:flex-start;flex-direction:column}.activity-pagination>div{width:100%;flex-wrap:wrap}}
    .activity-status{display:inline-flex;align-items:center;padding:4px 8px;border-radius:999px;background:var(--primary-xlight);color:var(--color-success);font-size:9px;font-weight:750;white-space:nowrap}
    .activity-status.failed{background:var(--bg-surface-alt);color:var(--color-danger)}
    .activity-overview .activity-table-wrap,.activity-section .activity-table-wrap{overflow:auto}
    .activity-overview table,.activity-section table{min-width:760px;border-collapse:separate;border-spacing:0}
    .activity-overview .activity-table-wrap thead th,.activity-section .activity-table-wrap thead th{position:sticky;top:0;z-index:2;background:var(--bg-surface-alt)}
    .policy-admin-chip{display:inline-flex;align-items:center;gap:5px;padding:6px 9px;border:1px solid var(--border);border-radius:20px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px;font-weight:700;white-space:nowrap}
    .policy-intro{display:flex;align-items:flex-start;gap:9px;margin-bottom:13px;padding:11px 12px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:10px;line-height:1.5}
    .policy-intro i{color:var(--primary-dark);font-size:15px}
    .policy-method-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:14px}
    .policy-method-card{display:grid;justify-items:start;gap:6px;min-height:105px;padding:13px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface);color:var(--text-primary);text-align:left;cursor:pointer}
    .policy-method-card>i{font-size:19px;color:var(--primary-dark)}.policy-method-card strong{font-size:11px}.policy-method-card small{font-size:9px;line-height:1.45;color:var(--text-secondary)}
    .policy-method-card:hover,.policy-method-card.selected{border-color:var(--primary);background:var(--primary-xlight)}.policy-method-card.selected{box-shadow:inset 0 0 0 1px var(--primary)}
    .policy-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px;padding:13px;border:1px solid var(--border);border-radius:9px;background:var(--bg-surface-alt)}
    .policy-fields--single{grid-template-columns:minmax(220px,1fr);max-width:420px}
    .policy-fields label,.policy-slab-row label{display:grid;gap:6px;color:var(--text-secondary);font-size:9px;font-weight:700}
    .policy-fields label small{font-weight:500}.policy-fields input,.policy-slab-row input{width:100%;min-height:35px;box-sizing:border-box;padding:8px 10px;border:1px solid var(--border-strong);border-radius:7px;background:var(--bg-surface);color:var(--text-primary);font:inherit;font-size:11px}
    .policy-slab-table{overflow:hidden;border:1px solid var(--border);border-radius:9px}.policy-slab-heading,.policy-slab-row{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:10px 12px}.policy-slab-heading{background:var(--bg-surface-alt);color:var(--text-secondary);font-size:9px}.policy-slab-row+.policy-slab-row{border-top:1px solid var(--border)}
    .policy-example{margin:9px 0 0;color:var(--text-secondary);font-size:9px;line-height:1.5}
    .policy-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px}.policy-save-feedback{color:var(--color-success);font-size:10px}.policy-save-feedback.error{color:var(--color-danger)}
    .policy-loading{display:flex;align-items:center;gap:8px;min-height:130px;justify-content:center;color:var(--text-secondary);font-size:11px}
    @media(max-width:760px){.policy-method-grid{grid-template-columns:1fr}.policy-fields{grid-template-columns:1fr}.policy-actions{align-items:stretch;flex-direction:column}.policy-slab-heading,.policy-slab-row{grid-template-columns:1fr}}
`],

})
export class AdminComponent implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly session = inject(UserSessionService);
  private readonly tokenStore = inject(AuthTokenService);
  private activityStreamAbort: AbortController | null = null;
  private activityStreamStopped = false;
  readonly resetEnabled = signal(false);
  readonly resetLoading = signal(true);
  readonly resetRunning = signal(false);
  readonly resetMessage = signal('');
  readonly resetError = signal('');
  readonly showResetDialog = signal(false);
  readonly confirmation = signal('');
  readonly activities = signal<AdminActivity[]>([]);
  readonly activityPageItems = signal<AdminActivity[]>([]);
  readonly activityPage = signal(0);
  readonly activityPageSize = signal(20);
  readonly activityTotalElements = signal(0);
  readonly activityTotalPages = signal(0);
  readonly activityPageLoading = signal(false);
  readonly activitySearch = signal('');
  readonly activityModule = signal('');
  readonly activityStatus = signal('');
  readonly activityFrom = signal('');
  readonly activityTo = signal('');
  readonly Math = Math;
  readonly testCatalogLoading = signal(false);
  readonly testCatalogUploading = signal(false);
  readonly testCatalogConfigured = signal(false);
  readonly testCatalogActiveCount = signal(0);
  readonly testCatalogFile = signal<File | null>(null);
  readonly testCatalogFileName = signal('');
  readonly testCatalogMessage = signal('');
  readonly testCatalogError = signal('');
  readonly paymentPolicyLoading = signal(false);
  readonly paymentPolicySaving = signal(false);
  readonly paymentPolicyMessage = signal('');
  readonly paymentPolicyError = signal('');
  readonly paymentMethod = signal<CollectionPaymentMethod>('PERCENTAGE');
  readonly paymentPercentage = signal(20);
  readonly paymentFloor = signal('100');
  readonly paymentCap = signal('');
  readonly paymentFixedAmount = signal('100');
  readonly paymentSlabs = signal([
    { id: 1, maxInvoice: '500', minimumPayment: '100' },
    { id: 2, maxInvoice: '1000', minimumPayment: '200' },
    { id: 3, maxInvoice: '2500', minimumPayment: '500' },
    { id: 4, maxInvoice: '5000', minimumPayment: '1000' },
    { id: 5, maxInvoice: '', minimumPayment: '1250' }
  ]);

  readonly activityLoading = signal(false);
  readonly activityError = signal('');
  readonly systemInfo = signal<AdminSystemInfo | null>(null);
  readonly systemError = signal('');
  readonly idleTimeoutMinutes = signal(30);
  readonly idleTimeoutEnabled = signal(true);
  readonly idleTimeoutMinutesDraft = signal(30);
  readonly idleTimeoutEnabledDraft = signal(true);
  readonly timeoutOptions = [5, 10, 15, 20, 25, 30];
  readonly timeoutLoading = signal(false);
  readonly timeoutSaving = signal(false);
  readonly timeoutError = signal('');
  readonly timeoutMessage = signal('');
  readonly activeSection = signal('overview');
  readonly masterTab = signal<'import' | 'catalogue' | 'packages' | 'package-tests'>('import');
  readonly resetDialogStep = signal<1 | 2>(1);

  formatActivityAction(value: string): string {
    return (value || 'ADMIN ACTION')
      .toLowerCase()
      .split('_')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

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
    await Promise.all([this.loadResetStatus(), this.loadActivities(), this.loadSystemInfo(), this.loadTestCatalogStatus(), this.loadCollectionPaymentPolicy(), this.loadSessionTimeout()]);
    this.activityStreamStopped = false;
    void this.connectActivityStream();
  }

  ngOnDestroy(): void {
    this.activityStreamStopped = true;
    this.activityStreamAbort?.abort();
    this.activityStreamAbort = null;
  }

  private async connectActivityStream(): Promise<void> {
    while (!this.activityStreamStopped && this.session.isLoggedIn()) {
      const token = this.tokenStore.get();
      if (!token) return;
      const abort = new AbortController();
      this.activityStreamAbort = abort;
      try {
        const response = await fetch(environment.apiUrl + '/system/admin/activity/stream', {
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'text/event-stream' },
          cache: 'no-store',
          signal: abort.signal
        });
        if (response.status === 401) {
          await this.session.logout();
          return;
        }
        if (!response.ok || !response.body) throw new Error('Activity stream unavailable');
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!this.activityStreamStopped) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          let boundary = buffer.indexOf('\n\n');
          while (boundary >= 0) {
            const frame = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const payload = frame.split('\n').find(line => line.startsWith('data:'));
            if (payload) {
              try {
                const activity = JSON.parse(payload.slice(5).trim()) as AdminActivity;
                this.activities.update(current => [
                  activity,
                  ...current.filter(item => item.timestamp !== activity.timestamp || item.action !== activity.action || item.actor !== activity.actor)
                ].slice(0, 100));
                if (this.activeSection() === 'activity-logs'
                    && !this.activitySearch() && !this.activityModule() && !this.activityStatus()
                    && !this.activityFrom() && !this.activityTo() && this.activityPage() === 0) {
                  this.activityPageItems.update(current => [
                    activity,
                    ...current.filter(item => item.timestamp !== activity.timestamp || item.action !== activity.action || item.actor !== activity.actor)
                  ].slice(0, this.activityPageSize()));
                  this.activityTotalElements.update(total => total + 1);
                  this.activityTotalPages.set(Math.ceil(this.activityTotalElements() / this.activityPageSize()));
                }
              } catch { /* Ignore malformed frames and keep the stream alive. */ }
            }
            boundary = buffer.indexOf('\n\n');
          }
        }
      } catch {
        if (this.activityStreamStopped || abort.signal.aborted) return;
      } finally {
        if (this.activityStreamAbort === abort) this.activityStreamAbort = null;
      }
      if (!this.activityStreamStopped) {
        await new Promise(resolve => window.setTimeout(resolve, 2000));
      }
    }
  }

  private async loadSessionTimeout(): Promise<void> {
    this.timeoutLoading.set(true);
    this.timeoutError.set('');
    try {
      const result = await firstValueFrom(this.http.get<{ enabled: boolean; idleTimeoutMinutes: number }>(environment.apiUrl + '/system/settings/session-timeout'));
      this.idleTimeoutEnabled.set(result.enabled);
      this.idleTimeoutEnabledDraft.set(result.enabled);
      this.idleTimeoutMinutes.set(result.idleTimeoutMinutes);
      this.idleTimeoutMinutesDraft.set(result.idleTimeoutMinutes);
      this.session.setIdleTimeoutPolicy(result.enabled, result.idleTimeoutMinutes);
    } catch (error: any) {
      this.timeoutError.set(error?.status === 401 ? 'Your session has expired. Please sign in again.' : error?.status === 403 ? 'Only an administrator can view session timeout settings.' : 'Session timeout settings could not be loaded.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.timeoutLoading.set(false); }
  }

  timeoutHasChanges(): boolean {
    return this.idleTimeoutEnabledDraft() !== this.idleTimeoutEnabled() || this.idleTimeoutMinutesDraft() !== this.idleTimeoutMinutes();
  }

  toggleTimeoutEnabledDraft(): void {
    if (this.timeoutLoading() || this.timeoutSaving()) return;
    this.idleTimeoutEnabledDraft.update(enabled => !enabled);
    this.timeoutError.set(''); this.timeoutMessage.set('');
  }

  selectTimeoutDuration(minutes: number): void {
    if (!this.timeoutOptions.includes(minutes) || this.timeoutLoading() || this.timeoutSaving() || !this.idleTimeoutEnabledDraft()) return;
    this.idleTimeoutMinutesDraft.set(minutes);
    this.timeoutError.set(''); this.timeoutMessage.set('');
  }

  resetTimeoutDraft(): void {
    this.idleTimeoutEnabledDraft.set(this.idleTimeoutEnabled());
    this.idleTimeoutMinutesDraft.set(this.idleTimeoutMinutes());
    this.timeoutError.set(''); this.timeoutMessage.set('');
  }

  async saveSessionTimeout(): Promise<void> {
    if (!this.isAdministrator() || !this.session.hasPermission('SETTINGS_MANAGE') || this.timeoutSaving() || !this.timeoutHasChanges()) return;
    this.timeoutSaving.set(true); this.timeoutError.set(''); this.timeoutMessage.set('');
    try {
      const result = await firstValueFrom(this.http.put<{ enabled: boolean; idleTimeoutMinutes: number }>(
        environment.apiUrl + '/system/settings/session-timeout',
        { enabled: this.idleTimeoutEnabledDraft(), idleTimeoutMinutes: this.idleTimeoutMinutesDraft() }
      ));
      this.idleTimeoutEnabled.set(result.enabled); this.idleTimeoutEnabledDraft.set(result.enabled);
      this.idleTimeoutMinutes.set(result.idleTimeoutMinutes); this.idleTimeoutMinutesDraft.set(result.idleTimeoutMinutes);
      this.session.setIdleTimeoutPolicy(result.enabled, result.idleTimeoutMinutes);
      this.timeoutMessage.set(result.enabled
        ? `Automatic session timeout enabled for all users. Idle limit: ${result.idleTimeoutMinutes} minutes.`
        : 'Automatic session timeout disabled for all users.');
      await this.loadActivities();
    } catch (error: any) {
      this.timeoutError.set(error?.status === 401 ? 'Your session has expired. Please sign in again.' : error?.status === 403 ? 'Only an administrator can change the session timeout.' : error?.error?.message || 'Session timeout policy could not be saved. Please try again.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.timeoutSaving.set(false); }
  }

  selectSection(section: 'overview' | 'master-data' | 'data-management' | 'billing-policy' | 'security' | 'activity-logs' | 'system-information'): void {
    this.activeSection.set(section);
    if (section === 'overview') this.masterTab.set('import');
    if (section === 'activity-logs') void this.loadActivityPage(0);
  }
  openResetConfirmation(): void {
    if (!this.resetEnabled() || this.resetLoading() || this.resetRunning()) return;
    this.confirmation.set('');
    this.resetDialogStep.set(1);
    this.showResetDialog.set(true);
  }
  goToFinalResetConfirmation(): void {
    this.confirmation.set('');
    this.resetDialogStep.set(2);
  }
  closeResetDialog(): void {
    if (!this.resetRunning()) {
      this.showResetDialog.set(false);
      this.confirmation.set('');
      this.resetDialogStep.set(1);
    }
  }

  private unwrap<T>(response: any): T { return (response?.data?.data ?? response?.data ?? response) as T; }

  async loadCollectionPaymentPolicy(): Promise<void> {
    if (!this.isAdministrator() || !this.session.hasPermission('SETTINGS_MANAGE')) return;
    this.paymentPolicyLoading.set(true);
    this.paymentPolicyError.set('');
    try {
      const response = await firstValueFrom(this.http.get<any>(environment.apiUrl + '/system/settings/collection-payment-policy'));
      const policy = this.unwrap<CollectionPaymentPolicy>(response);
      this.paymentMethod.set(policy.method ?? 'PERCENTAGE');
      this.paymentPercentage.set(policy.percentage ?? 20);
      this.paymentFloor.set(String((policy.minimumFloorPaise ?? 10000) / 100));
      this.paymentCap.set(policy.maximumCapPaise == null ? '' : String(policy.maximumCapPaise / 100));
      this.paymentFixedAmount.set(String((policy.fixedAmountPaise ?? 10000) / 100));
      if (policy.slabs?.length) {
        this.paymentSlabs.set(policy.slabs.map((slab, index) => ({
          id: index + 1,
          maxInvoice: slab.maxInvoicePaise === 0 ? '' : String(slab.maxInvoicePaise / 100),
          minimumPayment: String(slab.minimumPaymentPaise / 100)
        })));
      }
    } catch (error: any) {
      this.paymentPolicyError.set(error?.status === 403 ? 'Administrator settings permission is required.'
        : error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : 'Collection payment policy could not be loaded. Please retry.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.paymentPolicyLoading.set(false); }
  }

  updatePaymentSlab(index: number, field: 'maxInvoice' | 'minimumPayment', value: string): void {
    this.paymentSlabs.update(slabs => slabs.map((slab, i) => i === index ? { ...slab, [field]: value } : slab));
  }

  previewMinimumPayment(invoiceTotalPaise: number): string {
    const rupees = invoiceTotalPaise / 100;
    let minimum = 0;
    if (this.paymentMethod() === 'PERCENTAGE') {
      minimum = Math.max(Number(this.paymentFloor()) || 0, Math.ceil(rupees * this.paymentPercentage() / 100));
      if (this.paymentCap().trim()) minimum = Math.min(minimum, Number(this.paymentCap()));
    } else if (this.paymentMethod() === 'FIXED') {
      minimum = Number(this.paymentFixedAmount()) || 0;
    } else {
      const slabs = this.paymentSlabs();
      const selected = slabs.find((slab, index) => index === slabs.length - 1 || rupees <= Number(slab.maxInvoice));
      minimum = Number(selected?.minimumPayment) || 0;
    }
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Math.min(rupees, Math.max(0, minimum)));
  }

  async saveCollectionPaymentPolicy(): Promise<void> {
    if (!this.isAdministrator() || !this.session.hasPermission('SETTINGS_MANAGE') || this.paymentPolicySaving()) return;
    const slabs = this.paymentSlabs();
    const policy: CollectionPaymentPolicy = {
      schemaVersion: 1,
      method: this.paymentMethod(),
      percentage: this.paymentPercentage(),
      minimumFloorPaise: Math.round(Number(this.paymentFloor()) * 100),
      maximumCapPaise: this.paymentCap().trim() ? Math.round(Number(this.paymentCap()) * 100) : null,
      fixedAmountPaise: Math.round(Number(this.paymentFixedAmount()) * 100),
      slabs: slabs.map((slab, index) => ({
        maxInvoicePaise: index === slabs.length - 1 ? 0 : Math.round(Number(slab.maxInvoice) * 100),
        minimumPaymentPaise: Math.round(Number(slab.minimumPayment) * 100)
      }))
    };
    if (policy.method === 'PERCENTAGE' && (!Number.isInteger(policy.percentage) || policy.percentage < 1 || policy.percentage > 100)) {
      this.paymentPolicyError.set('Percentage must be between 1 and 100.'); return;
    }
    if (policy.method === 'PERCENTAGE' && (!Number.isFinite(policy.minimumFloorPaise) || policy.minimumFloorPaise < 0 ||
        (policy.maximumCapPaise != null && (!Number.isFinite(policy.maximumCapPaise) || policy.maximumCapPaise <= 0)))) {
      this.paymentPolicyError.set('Enter a valid minimum floor. The optional maximum cap must be at least the floor.'); return;
    }
    if (policy.method === 'FIXED' && (!Number.isFinite(policy.fixedAmountPaise) || policy.fixedAmountPaise <= 0)) {
      this.paymentPolicyError.set('Fixed payment must be greater than zero.'); return;
    }
    if (policy.method === 'SLAB' && (policy.slabs.some(s => !Number.isFinite(s.minimumPaymentPaise) || s.minimumPaymentPaise <= 0) ||
        policy.slabs.slice(0, -1).some(s => !Number.isFinite(s.maxInvoicePaise) || s.maxInvoicePaise <= 0) ||
        policy.slabs.slice(1, -1).some((s, i) => s.maxInvoicePaise <= policy.slabs[i].maxInvoicePaise))) {
      this.paymentPolicyError.set('Enter increasing invoice ranges and a positive minimum payment for every slab.'); return;
    }
    this.paymentPolicySaving.set(true);
    this.paymentPolicyError.set('');
    this.paymentPolicyMessage.set('');
    try {
      const response = await firstValueFrom(this.http.put<any>(environment.apiUrl + '/system/settings/collection-payment-policy', policy));
      const saved = this.unwrap<CollectionPaymentPolicy>(response);
      this.paymentMethod.set(saved.method);
      this.paymentPolicyMessage.set('Collection payment policy saved successfully. New sample collection requests will use this policy.');
      await this.loadActivities();
    } catch (error: any) {
      this.paymentPolicyError.set(error?.status === 400 ? (error?.error?.detail || error?.error?.message || 'The payment policy is invalid.')
        : error?.status === 403 ? 'Only an administrator can change the collection payment policy.'
        : error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : 'Collection payment policy could not be saved. The previous policy remains active.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.paymentPolicySaving.set(false); }
  }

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

  applyActivityFilters(): void {
    void this.loadActivityPage(0);
  }

  async loadActivityPage(page = this.activityPage()): Promise<void> {
    this.activityPageLoading.set(true);
    const params = new URLSearchParams({
      page: String(page),
      size: String(this.activityPageSize())
    });
    if (this.activitySearch().trim()) params.set('search', this.activitySearch().trim());
    if (this.activityModule()) params.set('module', this.activityModule());
    if (this.activityStatus()) params.set('status', this.activityStatus());
    if (this.activityFrom()) params.set('from', this.activityFrom());
    if (this.activityTo()) params.set('to', this.activityTo());
    try {
      const response = await firstValueFrom(this.http.get<any>(environment.apiUrl + '/system/admin/activity/page?' + params.toString()));
      const result = this.unwrap<AdminActivityPage>(response);
      this.activityPageItems.set(result.content ?? []);
      this.activityPage.set(result.page ?? page);
      this.activityPageSize.set(result.size ?? this.activityPageSize());
      this.activityTotalElements.set(result.totalElements ?? 0);
      this.activityTotalPages.set(result.totalPages ?? 0);
    } catch (error: any) {
      this.activityError.set(error?.status === 403 ? 'You do not have permission to view administrative activity.' : 'Activity log could not be loaded.');
      if (error?.status === 401) await this.session.logout();
    } finally {
      this.activityPageLoading.set(false);
    }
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

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UserSessionService } from '../../core/services/user-session.service';
import { HttpLoadingService } from '../../core/http/http-loading.service';

type StaffRole = 'ADMINISTRATOR' | 'RECEPTIONIST' | 'LAB_TECHNICIAN' | 'PATHOLOGIST' | 'BILLING_OPERATOR';
interface StaffMember {
  userId: string;
  staffCode: string;
  username: string;
  displayName: string;
  role: StaffRole;
  enabled: boolean;
}
type DialogMode = 'create' | 'role' | 'password' | null;

@Component({
  selector: 'app-staff-management',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="staff-page">
      <header class="page-heading">
        <div>
          <p class="eyebrow">ADMINISTRATION</p>
          <h1>Staff management</h1>
          <p class="subtitle">Create staff accounts and manage role-based access to your laboratory.</p>
        </div>
        <button class="primary-btn" type="button" (click)="openCreate()"> <span aria-hidden="true">＋</span> Add staff member</button>
      </header>

      @if (notice()) { <div class="notice success" role="status">{{ notice() }}</div> }
      @if (error()) { <div class="notice error" role="alert">{{ error() }}</div> }

      <section class="summary-grid" aria-label="Staff account summary">
        <article class="summary-card"><span class="summary-label">Total accounts</span><strong>{{ staff().length }}</strong></article>
        <article class="summary-card"><span class="summary-label">Active accounts</span><strong>{{ activeCount() }}</strong></article>
        <article class="summary-card"><span class="summary-label">Administrators</span><strong>{{ adminCount() }}</strong></article>
      </section>

      <section class="staff-panel">
        <div class="panel-heading">
          <div><h2>Staff accounts</h2><p>Only enabled accounts can sign in.</p></div>
          <button class="quiet-btn" type="button" (click)="loadStaff()" [disabled]="loading()">↻ Refresh</button>
        </div>
        @if (loading()) {
          <div class="empty-state">Loading staff accounts…</div>
        } @else if (staff().length === 0) {
          <div class="empty-state"><strong>No staff accounts found</strong><span>Add the first staff account to get started.</span></div>
        } @else {
          <div class="table-wrap">
            <table>
              <thead><tr><th>Staff member</th><th>Staff ID</th><th>Username</th><th>Role</th><th>Status</th><th class="actions-heading">Actions</th></tr></thead>
              <tbody>
                @for (member of staff(); track member.userId) {
                  <tr>
                    <td><div class="member-cell"><span class="avatar">{{ initials(member.displayName) }}</span><span><strong>{{ member.displayName }}</strong>@if (member.userId === session.profile()?.userId) { <small class="you-label">You</small> }</span></div></td>
                    <td class="staff-code">{{ member.staffCode || 'Not assigned' }}</td>
                    <td class="username">{{ member.username }}</td>
                    <td><span class="role-pill">{{ roleLabel(member.role) }}</span></td>
                    <td><span class="status" [class.status-active]="member.enabled" [class.status-disabled]="!member.enabled"><i></i>{{ member.enabled ? 'Active' : 'Disabled' }}</span></td>
                    <td><div class="row-actions">
                      <button type="button" class="text-action" (click)="openRole(member)">Edit role</button>
                      <button type="button" class="text-action" (click)="openPassword(member)">Reset password</button>
                      @if (member.userId !== session.profile()?.userId) {
                        <button type="button" class="text-action" [class.danger-action]="member.enabled" (click)="toggleStatus(member)" [disabled]="busyId() === member.userId">{{ member.enabled ? 'Disable' : 'Enable' }}</button>
                      }
                    </div></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      @if (dialog()) {
        <div class="dialog-backdrop" role="presentation" (click)="closeDialog()">
          <section class="dialog" role="dialog" aria-modal="true" [attr.aria-labelledby]="'staff-dialog-title'" (click)="$event.stopPropagation()">
            <header class="dialog-header">
              <div><p class="eyebrow">STAFF ACCOUNT</p><h2 id="staff-dialog-title">{{ dialogTitle() }}</h2></div>
              <button type="button" class="close-btn" aria-label="Close dialog" (click)="closeDialog()">×</button>
            </header>
            @if (dialogError()) { <div class="notice error" role="alert">{{ dialogError() }}</div> }
            <form (ngSubmit)="submitDialog()" #staffForm="ngForm">
              @if (dialog() === 'create') {
                <label>Full name<input name="displayName" [(ngModel)]="form.displayName" required minlength="2" maxlength="80" placeholder="e.g. Rahul Kumar"></label>
                <label>Username<input name="username" [(ngModel)]="form.username" required minlength="3" maxlength="40" pattern="[A-Za-z0-9._-]+" placeholder="e.g. rahul.kumar" autocomplete="off"></label>
                <label>Temporary password<input name="password" [(ngModel)]="form.password" type="password" required minlength="12" maxlength="128" autocomplete="new-password" placeholder="At least 12 characters"><small>Use at least 12 characters. Share it securely and ask the staff member to change it.</small></label>
                <label>Role<select name="role" [(ngModel)]="form.role" required>@for (role of roles; track role.value) { <option [value]="role.value">{{ role.label }}</option> }</select></label>
              } @else if (dialog() === 'role') {
                <p class="dialog-description">Change the role assigned to <strong>{{ selected()?.displayName }}</strong>. Permissions update the next time the user signs in.</p>
                <label>Role<select name="role" [(ngModel)]="form.role" required>@for (role of roles; track role.value) { <option [value]="role.value">{{ role.label }}</option> }</select></label>
              } @else {
                <p class="dialog-description">Set a new password for <strong>{{ selected()?.displayName }}</strong>. Their existing sessions will be revoked.</p>
                <label>New password<input name="password" [(ngModel)]="form.password" type="password" required minlength="12" maxlength="128" autocomplete="new-password" placeholder="At least 12 characters"></label>
              }
              <footer class="dialog-actions">
                <button type="button" class="quiet-btn" [disabled]="saving()" (click)="closeDialog()">Cancel</button>
                <button type="submit" class="primary-btn" [disabled]="staffForm.invalid || saving()">{{ saving() ? 'Saving…' : dialogSubmitLabel() }}</button>
              </footer>
            </form>
          </section>
        </div>
      }
    </div>
  `,
  styles: [`
    :host{display:block;color:var(--text-primary)}.staff-page{max-width:1280px;margin:0 auto;padding:4px 2px 32px}
    .page-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin:0 0 24px}.eyebrow{margin:0 0 7px;color:var(--primary-deeper);font-size:10px;font-weight:800;letter-spacing:.14em}
    h1{margin:0;font-size:26px;font-weight:750;letter-spacing:-.035em}.subtitle,.panel-heading p{margin:7px 0 0;color:var(--text-secondary);font-size:13px}
    button{font:inherit;cursor:pointer}.primary-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;padding:0 15px;border:1px solid var(--primary-deeper);border-radius:9px;background:var(--primary-deeper);color:#fff;font-size:12px;font-weight:700;transition:filter .18s,transform .18s}
    .primary-btn:hover:not(:disabled){filter:brightness(1.08);transform:translateY(-1px)}button:disabled{opacity:.55;cursor:not-allowed}
    .summary-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:18px}.summary-card,.staff-panel{border:1px solid var(--border);border-radius:13px;background:var(--bg-surface);box-shadow:0 3px 14px rgba(15,23,42,.035)}
    .summary-card{padding:17px 19px}.summary-label{display:block;color:var(--text-secondary);font-size:11px;font-weight:600}.summary-card strong{display:block;margin-top:8px;font-size:25px;letter-spacing:-.04em}
    .staff-panel{overflow:hidden}.panel-heading{display:flex;align-items:center;justify-content:space-between;padding:18px 20px;border-bottom:1px solid var(--border)}.panel-heading h2{margin:0;font-size:15px;font-weight:700}
    .quiet-btn{min-height:35px;padding:0 12px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface);color:var(--text-primary);font-size:11px;font-weight:650}.quiet-btn:hover:not(:disabled){background:var(--bg-surface-alt)}
    .table-wrap{overflow-x:auto}table{width:100%;border-collapse:collapse;min-width:760px}th{padding:12px 18px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:10px;font-weight:750;text-align:left;letter-spacing:.07em;text-transform:uppercase}
    td{padding:14px 18px;border-top:1px solid var(--border);font-size:12px;vertical-align:middle}tbody tr:hover{background:var(--bg-surface-alt)}.member-cell{display:flex;align-items:center;gap:10px}.member-cell strong{font-size:12px;font-weight:700}.avatar{display:grid;place-items:center;width:33px;height:33px;flex:0 0 33px;border-radius:10px;background:var(--primary-xlight);color:var(--primary-deeper);font-size:10px;font-weight:800}
    .you-label{display:inline-block;margin-left:7px;color:var(--primary-deeper);font-size:9px;font-weight:700}.username{color:var(--text-secondary);font-family:ui-monospace,monospace}.role-pill{display:inline-flex;padding:5px 8px;border:1px solid var(--border);border-radius:6px;background:var(--bg-surface-alt);font-size:10px;font-weight:650}
    .status{display:inline-flex;align-items:center;gap:6px;color:var(--text-secondary);font-size:11px}.status i{width:7px;height:7px;border-radius:50%;background:#9ca3af}.status-active{color:#16845c}.status-active i{background:#20a36f}.status-disabled{color:#b45309}.status-disabled i{background:#d97706}
    .row-actions{display:flex;align-items:center;gap:12px;white-space:nowrap}.text-action{padding:3px 0;border:0;background:transparent;color:var(--primary-deeper);font-size:10px;font-weight:700}.text-action:hover{text-decoration:underline}.danger-action{color:#c2413b}
    .empty-state{display:flex;flex-direction:column;align-items:center;gap:7px;padding:42px 20px;color:var(--text-secondary);font-size:12px}.empty-state strong{color:var(--text-primary);font-size:14px}
    .notice{margin:0 0 14px;padding:10px 13px;border:1px solid var(--border);border-radius:8px;font-size:12px}.notice.success{border-color:#9bd8bd;background:color-mix(in srgb,#16a36a 8%,var(--bg-surface));color:#16845c}.notice.error{border-color:#e8b4ae;background:color-mix(in srgb,#c2413b 7%,var(--bg-surface));color:#b42318}
    .dialog-backdrop{position:fixed;inset:0;z-index:1200;display:grid;place-items:center;padding:20px;background:rgba(15,23,42,.48);backdrop-filter:blur(3px)}.dialog{width:min(100%,480px);max-height:min(90vh,720px);overflow:auto;padding:22px;border:1px solid var(--border);border-radius:15px;background:var(--bg-surface);box-shadow:0 24px 70px rgba(0,0,0,.22)}
    .dialog-header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:20px}.dialog-header h2{margin:0;font-size:19px;font-weight:750}.close-btn{width:30px;height:30px;border:0;border-radius:8px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:22px}
    form{display:grid;gap:14px}label{display:grid;gap:6px;color:var(--text-primary);font-size:11px;font-weight:700}input,select{width:100%;height:40px;padding:0 11px;border:1px solid var(--border);border-radius:8px;background:var(--bg-surface);color:var(--text-primary);font:inherit;font-size:12px;outline:none}input:focus,select:focus{border-color:var(--primary-deeper);box-shadow:0 0 0 3px var(--primary-xlight)}label small,.dialog-description{color:var(--text-secondary);font-size:11px;line-height:1.55}.dialog-description{margin:0}
    .dialog-actions{display:flex;justify-content:flex-end;gap:9px;padding-top:8px}.actions-heading{text-align:right}
    @media(max-width:700px){.page-heading{align-items:flex-start;flex-direction:column}.summary-grid{gap:8px}.summary-card{padding:13px}.summary-card strong{font-size:21px}.summary-label{font-size:10px}}
  `]
})
export class StaffManagementComponent implements OnInit {
  readonly session = inject(UserSessionService);
  private readonly http = inject(HttpClient);
  private readonly httpLoading = inject(HttpLoadingService);
  readonly staff = signal<StaffMember[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly busyId = signal('');
  readonly error = signal('');
  readonly notice = signal('');
  readonly dialogError = signal('');
  readonly dialog = signal<DialogMode>(null);
  readonly selected = signal<StaffMember | null>(null);
  readonly activeCount = () => this.staff().filter(member => member.enabled).length;
  readonly adminCount = () => this.staff().filter(member => member.enabled && member.role === 'ADMINISTRATOR').length;
  readonly roles = [
    { value: 'RECEPTIONIST', label: 'Receptionist' },
    { value: 'LAB_TECHNICIAN', label: 'Lab Technician' },
    { value: 'PATHOLOGIST', label: 'Pathologist' },
    { value: 'BILLING_OPERATOR', label: 'Billing Operator' },
    { value: 'ADMINISTRATOR', label: 'Administrator' },
  ] as const;
  form = { displayName: '', username: '', password: '', role: 'LAB_TECHNICIAN' as StaffRole };

  ngOnInit(): void { void this.loadStaff(); }

  async loadStaff(): Promise<void> {
    this.loading.set(true); this.error.set('');
    try { this.staff.set(await firstValueFrom(this.http.get<StaffMember[]>(environment.apiUrl + '/staff'))); }
    catch (error: any) { this.error.set(this.messageFor(error, 'Staff accounts could not be loaded.')); }
    finally { this.loading.set(false); }
  }

  openCreate(): void { this.resetForm(); this.dialogError.set(''); this.dialog.set('create'); }
  openRole(member: StaffMember): void { this.resetForm(); this.selected.set(member); this.form.role = member.role; this.dialogError.set(''); this.dialog.set('role'); }
  openPassword(member: StaffMember): void { this.resetForm(); this.selected.set(member); this.dialogError.set(''); this.dialog.set('password'); }
  closeDialog(): void { if (!this.saving()) { this.dialog.set(null); this.selected.set(null); } }
  dialogTitle(): string { return this.dialog() === 'create' ? 'Add staff member' : this.dialog() === 'role' ? 'Change staff role' : 'Reset password'; }
  dialogSubmitLabel(): string { return this.dialog() === 'create' ? 'Create account' : this.dialog() === 'role' ? 'Save role' : 'Reset password'; }
  roleLabel(role: string): string { return role.toLowerCase().split('_').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' '); }
  initials(name: string): string { return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join(''); }

  async submitDialog(): Promise<void> {
    if (this.saving()) return;
    const mode = this.dialog(); if (!mode) return;
    this.saving.set(true); this.dialogError.set('');
    const creatingAccount = mode === 'create';
    if (creatingAccount) {
      this.httpLoading.beginAction(this.form.role === 'ADMINISTRATOR'
        ? 'Creating administrator account…'
        : 'Creating user account…');
    }
    try {
      if (mode === 'create') {
        await firstValueFrom(this.http.post<StaffMember>(environment.apiUrl + '/staff', {
          username: this.form.username.trim(), displayName: this.form.displayName.trim(),
          password: this.form.password, role: this.form.role
        }));
        this.notice.set('Staff account created successfully.');
      } else if (mode === 'role') {
        const member = this.selected(); if (!member) return;
        await firstValueFrom(this.http.patch<StaffMember>(environment.apiUrl + '/staff/' + member.userId + '/role', { role: this.form.role }));
        this.notice.set('Staff role updated. The user must sign in again for the new permissions to apply.');
      } else {
        const member = this.selected(); if (!member) return;
        await firstValueFrom(this.http.put<void>(environment.apiUrl + '/staff/' + member.userId + '/password', { password: this.form.password }));
        this.notice.set('Password reset successfully. The user’s existing sessions have been revoked.');
      }
      this.dialog.set(null); this.selected.set(null); this.resetForm(); await this.loadStaff();
    } catch (error: any) { this.dialogError.set(this.messageFor(error, 'The staff account could not be updated.')); }
    finally {
      if (creatingAccount) this.httpLoading.endAction();
      this.saving.set(false);
    }
  }

  async toggleStatus(member: StaffMember): Promise<void> {
    if (this.busyId()) return;
    const action = member.enabled ? 'disable' : 'enable';
    if (!window.confirm(`Are you sure you want to ${action} ${member.displayName}?`)) return;
    this.busyId.set(member.userId); this.error.set(''); this.notice.set('');
    try {
      await firstValueFrom(this.http.patch<StaffMember>(environment.apiUrl + '/staff/' + member.userId + '/status', { enabled: !member.enabled }));
      this.notice.set(member.enabled ? 'Staff account disabled. Their active sessions have been revoked.' : 'Staff account enabled.');
      await this.loadStaff();
    } catch (error: any) { this.error.set(this.messageFor(error, 'The account status could not be changed.')); }
    finally { this.busyId.set(''); }
  }

  private resetForm(): void { this.form = { displayName: '', username: '', password: '', role: 'LAB_TECHNICIAN' }; }
  private messageFor(error: any, fallback: string): string {
    if (error?.status === 0) return 'Cannot connect to the server. Check that the backend is running.';
    if (error?.status === 401) return 'Your session has expired. Please sign in again.';
    if (error?.status === 403) return 'You do not have permission to manage staff accounts.';
    if (error?.status === 409) return error?.error?.message || 'This action conflicts with the current account configuration.';
    if (error?.status === 400) return error?.error?.message || 'Please check the details and password policy.';
    return error?.error?.message || fallback;
  }
}

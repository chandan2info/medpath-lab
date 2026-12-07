import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UserSessionService } from '../../core/services/user-session.service';

interface BackupInfo { fileName: string; sizeBytes: number; createdAt: string; }
interface RestorePlan { planId: string; stagedFileName: string; archiveSizeBytes: number; entryCount: number; expandedBytes: number; schemaVersion: number; status: string; message: string; }
interface ApiEnvelope<T> { data: T; }

declare global {
  interface Window {
    medpathDesktop?: {
      getRuntimeInfo(): Promise<{ platform: string; dataDirectory: string; backendUrl: string; desktopVersion: string }>;
      restoreStagedBackup(fileName: string): Promise<{ status: string }>;
    };
  }
}

@Component({
  selector: 'app-backup-restore',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="backup-page">
      <header class="page-head">
        <div>
          <p class="eyebrow">SYSTEM · DATA MANAGEMENT</p>
          <h1>Backup &amp; Restore</h1>
          <p class="subhead">Protect your lab records with local, verified backups.</p>
        </div>
        <button class="primary" type="button" [disabled]="creating()" (click)="createBackup()">
          {{ creating() ? 'Creating backup…' : '＋ Create backup' }}
        </button>
      </header>

      @if (error()) { <div class="alert error" role="alert">{{ error() }}</div> }
      @if (notice()) { <div class="alert success" role="status">{{ notice() }}</div> }

      <section class="summary-grid">
        <article class="summary-card">
          <span class="summary-icon">▣</span>
          <span class="summary-label">Available backups</span>
          <strong>{{ backups().length }}</strong>
          <small>Stored on this device</small>
        </article>
        <article class="summary-card">
          <span class="summary-icon">◷</span>
          <span class="summary-label">Last successful backup</span>
          <strong class="date-value">{{ backups()[0] ? formatDate(backups()[0].createdAt) : 'Not yet created' }}</strong>
          <small>Most recent local archive</small>
        </article>
        <article class="summary-card">
          <span class="summary-icon">⌂</span>
          <span class="summary-label">Backup location</span>
          <strong class="location-value">{{ dataDirectory() || 'Loading…' }}</strong>
          <small>Local MedPath data directory</small>
        </article>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div><h2>Backup history</h2><p>Download a copy or review when it was created.</p></div>
          <button class="secondary" type="button" (click)="loadBackups()" [disabled]="loading()">Refresh</button>
        </div>
        @if (loading()) {
          <div class="empty">Loading backup history…</div>
        } @else if (backups().length === 0) {
          <div class="empty">No backups yet. Create your first backup to protect your lab data.</div>
        } @else {
          <div class="backup-list">
            @for (backup of backups(); track backup.fileName) {
              <div class="backup-row">
                <span class="file-icon">ZIP</span>
                <div class="backup-meta">
                  <strong>{{ backup.fileName }}</strong>
                  <small>{{ formatDate(backup.createdAt) }} · {{ formatSize(backup.sizeBytes) }}</small>
                </div>
                <span class="verified">● Local archive</span>
                <button class="download" type="button" (click)="downloadBackup(backup.fileName)">Download</button>
              </div>
            }
          </div>
        }
      </section>

      <section class="panel restore-panel">
        <div class="panel-head">
          <div><h2>Restore from backup</h2><p>Validate an archive before replacing the active lab data.</p></div>
          <span class="warning-label">Requires application restart</span>
        </div>
        <label class="file-picker">
          <input type="file" accept=".zip,application/zip" (change)="onFileSelected($event)" [disabled]="validating() || restoring()">
          <span class="upload-mark">↑</span>
          <strong>{{ selectedFile()?.name || 'Choose a MedPath backup archive' }}</strong>
          <small>ZIP archive · Maximum compressed size 512 MB</small>
        </label>
        <div class="restore-actions">
          <button class="secondary" type="button" [disabled]="!selectedFile() || validating() || restoring()" (click)="validateAndStage()">
            {{ validating() ? 'Validating archive…' : 'Validate backup' }}
          </button>
          @if (restorePlan()) {
            <button class="danger" type="button" [disabled]="restoring() || !desktopAvailable()" (click)="restore()">
              {{ restoring() ? 'Restoring…' : 'Close app & restore' }}
            </button>
          }
        </div>
        @if (restorePlan(); as plan) {
          <div class="validation-result">
            <div class="validation-title"><span>✓</span><strong>Backup passed preflight validation</strong></div>
            <div class="validation-stats">
              <span><b>{{ plan.entryCount }}</b> files</span>
              <span><b>{{ formatSize(plan.expandedBytes) }}</b> expanded size</span>
              <span><b>Schema {{ plan.schemaVersion }}</b></span>
            </div>
            <p>{{ plan.message }} Active data has not been changed.</p>
            @if (!desktopAvailable()) {
              <p class="desktop-required">Restore activation is available only in the installed MedPath desktop application. You can validate and stage this archive here, but it will not replace live data.</p>
            }
          </div>
        }
        <p class="safety-note">Restore creates a pre-restore recovery copy. Do not turn off the computer while the restore is running. Never restore an archive from an unknown source.</p>
      </section>
    </main>
  `,
  styles: [`
    :host{display:block;color:var(--text-primary)}.backup-page{max-width:1180px;margin:0 auto;padding:4px 0 36px}
    .page-head{display:flex;justify-content:space-between;align-items:flex-end;gap:18px;margin-bottom:24px}
    .eyebrow{margin:0 0 8px;color:var(--primary-deeper);font-size:10px;font-weight:800;letter-spacing:.13em}
    h1{margin:0;font-size:25px;font-weight:700;letter-spacing:-.03em}.subhead{margin:7px 0 0;color:var(--text-secondary);font-size:13px}
    button{font:inherit;cursor:pointer;border-radius:9px;padding:10px 14px;font-size:12px;font-weight:700}
    button:disabled{opacity:.48;cursor:not-allowed}.primary{background:var(--primary-deeper);color:white;border:1px solid var(--primary-deeper)}
    .secondary{background:var(--bg-surface);border:1px solid var(--border);color:var(--text-primary)}
    .danger{background:#b42318;color:#fff;border:1px solid #b42318}.alert{padding:12px 14px;border-radius:10px;margin:0 0 16px;font-size:12px}
    .error{background:#fff1f0;color:#b42318;border:1px solid #fecdca}.success{background:#ecfdf3;color:#067647;border:1px solid #abefc6}
    .summary-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:18px}
    .summary-card,.panel{background:var(--bg-surface);border:1px solid var(--border);border-radius:14px;box-shadow:var(--shadow-card)}
    .summary-card{padding:18px;display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-width:0}
    .summary-icon{width:30px;height:30px;display:grid;place-items:center;border-radius:9px;background:var(--primary-xlight);color:var(--primary-deeper);font-size:17px}
    .summary-label{margin-top:6px;color:var(--text-secondary);font-size:11px}.summary-card strong{font-size:22px;font-weight:750;letter-spacing:-.03em}
    .summary-card small{font-size:10px;color:var(--text-secondary)}.date-value{font-size:14px!important;padding:5px 0}.location-value{font-size:12px!important;overflow-wrap:anywhere}
    .panel{padding:20px;margin-bottom:16px}.panel-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px}
    h2{font-size:15px;margin:0;font-weight:700}.panel-head p{font-size:11px;color:var(--text-secondary);margin:5px 0 0}
    .empty{padding:28px 10px;text-align:center;color:var(--text-secondary);font-size:12px}.backup-list{display:grid}
    .backup-row{display:flex;align-items:center;gap:12px;padding:13px 0;border-top:1px solid var(--border);min-width:0}
    .file-icon{width:36px;height:36px;display:grid;place-items:center;border-radius:9px;background:var(--bg-surface-alt);color:var(--text-secondary);font-size:10px;font-weight:800}
    .backup-meta{display:grid;gap:4px;min-width:0;flex:1}.backup-meta strong{font-size:11px;overflow-wrap:anywhere}.backup-meta small{font-size:10px;color:var(--text-secondary)}
    .verified{font-size:10px;color:#067647;white-space:nowrap}.download{border:1px solid var(--border);background:transparent;color:var(--primary-deeper)}
    .warning-label{font-size:10px;color:#9a6700;background:#fffaeb;padding:7px 9px;border-radius:99px;white-space:nowrap}
    .file-picker{display:flex;flex-direction:column;align-items:center;gap:7px;padding:26px;border:1px dashed var(--border);border-radius:12px;background:var(--bg-surface-alt);cursor:pointer;text-align:center}
    .file-picker input{max-width:100%;font-size:11px}.file-picker strong{font-size:12px}.file-picker small{font-size:10px;color:var(--text-secondary)}
    .upload-mark{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--primary-xlight);color:var(--primary-deeper);font-size:19px}
    .restore-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:14px}.validation-result{margin-top:16px;padding:14px;border:1px solid #abefc6;background:#f6fef9;border-radius:10px}
    .validation-title{display:flex;align-items:center;gap:8px;color:#067647;font-size:12px}.validation-title span{font-size:16px}
    .validation-stats{display:flex;flex-wrap:wrap;gap:18px;margin:12px 0;color:var(--text-secondary);font-size:10px}.validation-stats b{color:var(--text-primary)}
    .validation-result p,.safety-note{font-size:10px;line-height:1.55;color:var(--text-secondary);margin:8px 0 0}
    .desktop-required{color:#9a6700!important}.safety-note{margin-top:14px}
    @media(max-width:760px){.page-head{align-items:flex-start;flex-direction:column}.summary-grid{grid-template-columns:1fr}.summary-card{min-height:115px}.panel{padding:15px}.verified{display:none}.backup-row{gap:8px}}
  `]
})
export class BackupRestoreComponent {
  private readonly http = inject(HttpClient);
  readonly session = inject(UserSessionService);
  readonly backups = signal<BackupInfo[]>([]);
  readonly loading = signal(false);
  readonly creating = signal(false);
  readonly validating = signal(false);
  readonly restoring = signal(false);
  readonly selectedFile = signal<File | null>(null);
  readonly restorePlan = signal<RestorePlan | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly dataDirectory = signal('');

  constructor() {
    void this.loadBackups();
    void window.medpathDesktop?.getRuntimeInfo().then(info => this.dataDirectory.set(info.dataDirectory));
  }

  desktopAvailable(): boolean { return !!window.medpathDesktop; }

  private unwrap<T>(response: ApiEnvelope<T> | T): T {
    return (response as ApiEnvelope<T>)?.data ?? response as T;
  }

  async loadBackups(): Promise<void> {
    this.loading.set(true); this.error.set('');
    try {
      const response = await firstValueFrom(this.http.get<ApiEnvelope<BackupInfo[]>>(`${environment.apiUrl}/system/storage/backups`));
      this.backups.set(this.unwrap(response) ?? []);
    } catch (error: any) {
      this.error.set(error?.status === 403 ? 'Administrator settings permission is required to manage backups.'
        : error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : 'Backup history could not be loaded. Check that the local backend is running.');
    } finally { this.loading.set(false); }
  }

  async createBackup(): Promise<void> {
    if (!this.session.hasPermission('SETTINGS_MANAGE') || this.creating()) return;
    this.creating.set(true); this.error.set(''); this.notice.set('');
    try {
      const response = await firstValueFrom(this.http.post<ApiEnvelope<{fileName:string}>>(`${environment.apiUrl}/system/storage/backups`, {}));
      const result = this.unwrap(response);
      this.notice.set(`Backup created successfully: ${result.fileName}`);
      await this.loadBackups();
    } catch (error: any) { this.error.set(error?.error?.message || 'Backup could not be created. Check available disk space and try again.'); }
    finally { this.creating.set(false); }
  }

  async downloadBackup(fileName: string): Promise<void> {
    try {
      const blob = await firstValueFrom(this.http.get(`${environment.apiUrl}/system/storage/backups/${encodeURIComponent(fileName)}`, { responseType: 'blob' }));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click();
      URL.revokeObjectURL(url);
    } catch { this.error.set('The selected backup could not be downloaded.'); }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.selectedFile.set(input.files?.[0] ?? null);
    this.restorePlan.set(null); this.error.set(''); this.notice.set('');
  }

  async validateAndStage(): Promise<void> {
    const file = this.selectedFile();
    if (!file || !this.session.hasPermission('SETTINGS_MANAGE')) return;
    if (file.size > 512 * 1024 * 1024) { this.error.set('The selected archive exceeds the 512 MB compressed size limit.'); return; }
    this.validating.set(true); this.error.set(''); this.restorePlan.set(null);
    try {
      const form = new FormData(); form.append('file', file, file.name);
      const response = await firstValueFrom(this.http.post<ApiEnvelope<RestorePlan>>(`${environment.apiUrl}/system/storage/restore/prepare`, form));
      this.restorePlan.set(this.unwrap(response));
    } catch (error: any) {
      this.error.set(error?.error?.message || 'This archive could not be validated. The active lab data has not been changed.');
    } finally { this.validating.set(false); }
  }

  async restore(): Promise<void> {
    const plan = this.restorePlan();
    if (!plan || !window.medpathDesktop || !this.session.hasPermission('SETTINGS_MANAGE')) return;
    this.restoring.set(true); this.error.set(''); this.notice.set('');
    try {
      const result = await window.medpathDesktop.restoreStagedBackup(plan.stagedFileName);
      if (result.status === 'RESTORED_AND_VERIFIED') {
        this.notice.set('Restore completed and the local backend restarted successfully. Please sign in again.');
        this.restorePlan.set(null); this.selectedFile.set(null);
        await this.loadBackups();
      } else if (result.status === 'CANCELLED') this.notice.set('Restore cancelled. Your active lab data was not changed.');
    } catch (error: any) {
      this.error.set(error?.message || 'Restore did not complete. Do not retry until the recovery state has been checked.');
    } finally { this.restoring.set(false); }
  }

  formatDate(value: string): string { return new Date(value).toLocaleString(); }
  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}

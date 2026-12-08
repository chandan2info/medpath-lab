import { Component, ChangeDetectionStrategy, inject, signal, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { UserSessionService } from '../../core/services/user-session.service';
import { ThemeService, Palette } from '../../core/services/theme.service';
import { CursorPreferenceService } from '../../core/services/cursor-preference.service';
import { PdfPreferencesService } from '../../core/services/pdf-preferences.service';
import { InteractionPreferencesService, INTERACTION_EFFECTS } from '../../core/services/interaction-preferences.service';

@Component({
  selector: 'app-settings',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page-header">
      <div><h1 class="page-title">Settings</h1></div>
    </div>

    <div class="settings-layout">
    @if (canManageOperatingMode()) {
      <section class="settings-card" aria-labelledby="session-timeout-heading">
        <div class="settings-card-head">
          <i class="ti ti-clock-hour-4 settings-card-icon" aria-hidden="true"></i>
          <div>
            <h2 id="session-timeout-heading" class="settings-card-title">Session timeout</h2>
            <p class="settings-card-sub">Automatically sign out after inactivity. This security setting applies to all users and is managed by an administrator.</p>
          </div>
        </div>
        <div class="mode-row">
          <div class="mode-row-text">
            <span class="theme-label">Idle timeout</span>
            <span class="theme-desc">Choose between 5 and 30 minutes. Current default is 5 minutes.</span>
          </div>
          <div class="mode-switch-control">
            <select aria-label="Session idle timeout in minutes" [value]="idleTimeoutMinutes()"
              [disabled]="timeoutLoading() || timeoutSaving()"
              (change)="onIdleTimeoutChange($event)">
              @for (minute of timeoutOptions; track minute) {
                <option [value]="minute">{{ minute }} minutes</option>
              }
            </select>
          </div>
        </div>
        @if (timeoutSaving()) { <p class="theme-desc" role="status">Saving session timeout…</p> }
        @if (timeoutError()) { <p class="mode-feedback mode-feedback-error" role="alert">{{ timeoutError() }}</p> }
        @if (timeoutMessage()) { <p class="theme-desc" role="status">{{ timeoutMessage() }}</p> }
      </section>
    }

    @if (multiStaffEnabled && canManageOperatingMode()) {
      <section class="settings-card operating-mode-card" aria-labelledby="operating-mode-heading">
        <div class="settings-card-head">
          <i class="ti ti-users settings-card-icon" aria-hidden="true"></i>
          <div>
            <h2 id="operating-mode-heading" class="settings-card-title">Operating mode</h2>
            <p class="settings-card-sub">Choose whether this lab runs with one operator or multiple staff accounts. This setting is managed by an administrator.</p>
          </div>
        </div>
        <div class="mode-row operating-mode-row">
          <div class="mode-row-text">
            <span class="theme-label">{{ operatingMode() ? 'Multi-Staff Mode' : 'Single-Operator Mode' }}</span>
            <span class="theme-desc">{{ operatingMode() ? 'Staff can sign in with their own role-based accounts.' : 'The lab runs with one administrator account.' }}</span>
          </div>
          <div class="mode-switch-control">
            <button type="button" class="mode-switch" role="switch" aria-label="Enable Multi-Staff Mode"
              [disabled]="modeLoading() || modeSaving()" [class.is-on]="operatingMode()"
              [attr.aria-checked]="operatingMode()" (click)="requestModeChange()">
              <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
            </button>
            <span class="switch-state">{{ modeLoading() ? 'Loading' : operatingMode() ? 'On' : 'Off' }}</span>
          </div>
        </div>
        @if (modeError()) { <p class="mode-feedback mode-feedback-error" role="alert">{{ modeError() }}</p> }
        @if (pendingMode() !== null) {
          <div class="mode-confirm" role="dialog" aria-modal="true" aria-labelledby="mode-confirm-title">
            <div class="mode-confirm-panel">
              <h3 id="mode-confirm-title">{{ pendingMode() ? 'Enable Multi-Staff Mode?' : 'Disable Multi-Staff Mode?' }}</h3>
              <p>{{ pendingMode() ? 'Staff accounts and role-based permissions will become available. Continue only if staff access is ready to be configured.' : 'Non-administrator sessions will be revoked. Staff will need to sign in again after Multi-Staff Mode is disabled.' }}</p>
              <div class="mode-confirm-actions">
                <button type="button" class="mode-confirm-cancel" [disabled]="modeSaving()" (click)="cancelModeChange()">Cancel</button>
                <button type="button" class="mode-confirm-submit" [disabled]="modeSaving()" (click)="confirmModeChange()">{{ modeSaving() ? 'Saving…' : 'Confirm change' }}</button>
              </div>
            </div>
          </div>
        }
      </section>
    }

    <section class="settings-card appearance-card" aria-labelledby="appearance-heading">
      <div class="settings-card-head">
        <i class="ti ti-palette settings-card-icon" aria-hidden="true"></i>
        <div>
          <h2 id="appearance-heading" class="settings-card-title">Appearance</h2>
          <p class="settings-card-sub">Choose a color theme for MedPath LIS. Your selection applies instantly and is saved on this device.</p>
        </div>
      </div>

      <div class="theme-grid" role="radiogroup" aria-label="Color theme">
        @for (option of theme.paletteOptions; track option.id) {
          <button type="button" class="theme-option"
            [class.active]="theme.palette() === option.id"
            role="radio" [attr.aria-checked]="theme.palette() === option.id"
            (click)="selectPalette(option.id)">
            <span class="theme-swatches" aria-hidden="true">
              <span class="swatch" [style.background]="option.swatches.primary"></span>
              <span class="swatch" [style.background]="option.swatches.accent"></span>
              <span class="swatch" [style.background]="option.swatches.secondary"></span>
            </span>
            <span class="theme-text">
              <span class="theme-label">{{ option.label }}</span>
              <span class="theme-desc">{{ option.description }}</span>
            </span>
            @if (theme.palette() === option.id) {
              <i class="ti ti-circle-check-filled theme-check" aria-hidden="true"></i>
            }
          </button>
        }
      </div>

      <div class="mode-row">
        <div class="mode-row-text">
          <span class="theme-label">Dark mode</span>
          <span class="theme-desc">Switch between light and dark backgrounds.</span>
        </div>
        <div class="mode-switch-control">
          <button type="button" class="mode-switch" role="switch" aria-label="Dark mode"
            [class.is-on]="theme.theme() === 'dark'"
            [attr.aria-checked]="theme.theme() === 'dark'" (click)="theme.toggle()">
            <span class="switch-track" aria-hidden="true"><span class="switch-thumb"><i class="ti" [class.ti-moon]="theme.theme() === 'dark'" [class.ti-sun]="theme.theme() === 'light'"></i></span></span>
          </button>
          <span class="switch-state">{{ theme.theme() === 'dark' ? 'On' : 'Off' }}</span>
        </div>
      </div>
    </section>

    <section class="settings-card motion-card" aria-labelledby="interaction-heading">
<div class="settings-card-head interaction-card-head">
        <i class="ti ti-sparkles settings-card-icon" aria-hidden="true"></i>
        <div class="interaction-card-copy">
          <h2 id="interaction-heading" class="settings-card-title">Interaction effects</h2>
          <p class="settings-card-sub">Independently enable or disable each visual transition and hover effect. Your choices apply instantly and are saved on this device.</p>
        </div>
        <button type="button" class="interaction-expand-toggle"
          [attr.aria-expanded]="interactionEffectsExpanded()"
          aria-controls="interaction-preference-list"
          (click)="toggleInteractionEffectsExpanded()">
          <span>{{ interactionEffectsExpanded() ? 'Hide effects' : 'Show effects' }}</span>
          <i class="ti" [class.ti-chevron-down]="!interactionEffectsExpanded()" [class.ti-chevron-up]="interactionEffectsExpanded()" aria-hidden="true"></i>
        </button>
      </div>
      @if (interactionEffectsExpanded()) {
      <div class="interaction-preference-list" id="interaction-preference-list">
        @for (effect of interactionEffects; track effect.id) {
          <div class="mode-row interaction-preference-row">
            <div class="mode-row-text">
              <span class="theme-label">{{ effect.label }}</span>
              <span class="theme-desc">{{ effect.description }}</span>
            </div>
            <div class="mode-switch-control">
              <button type="button" class="mode-switch" role="switch"
                [attr.aria-label]="'Enable ' + effect.label"
                [class.is-on]="interactions.isEnabled(effect.id)"
                [attr.aria-checked]="interactions.isEnabled(effect.id)"
                (click)="interactions.toggle(effect.id)">
                <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
              </button>
              <span class="switch-state">{{ interactions.isEnabled(effect.id) ? 'On' : 'Off' }}</span>
            </div>
          </div>
        }
      </div>
      }
    </section>

    <section class="settings-card cursor-card" aria-labelledby="cursor-heading">
      <div class="settings-card-head">
        <i class="ti ti-pointer settings-card-icon" aria-hidden="true"></i>
        <div>
          <h2 id="cursor-heading" class="settings-card-title">Custom cursor</h2>
          <p class="settings-card-sub">Personalize the arrow and pointer-hand colors. Changes apply instantly and are saved on this device.</p>
        </div>
      </div>

      <div class="cursor-enable-row">
        <div class="mode-row-text">
          <span class="theme-label">Enable custom cursor</span>
          <span class="theme-desc">Use the MedPath cursor instead of the browser default on desktop.</span>
        </div>
        <div class="mode-switch-control">
          <button type="button" class="mode-switch" role="switch" aria-label="Enable custom cursor"
            [class.is-on]="cursor.enabled()" [attr.aria-checked]="cursor.enabled()"
            (click)="cursor.toggle()">
            <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
          </button>
          <span class="switch-state">{{ cursor.enabled() ? 'On' : 'Off' }}</span>
        </div>
      </div>

      <div class="cursor-shape-row">
        <div class="cursor-color-copy">
          <span class="theme-label">Cursor shape</span>
          <span class="theme-desc">Choose the pointer style used across MedPath.</span>
        </div>
        <div class="cursor-shape-options" role="radiogroup" aria-label="Cursor shape">
          <button type="button" class="cursor-shape-option" [class.selected]="cursor.shape() === 'classic'"
            role="radio" [attr.aria-checked]="cursor.shape() === 'classic'" (click)="cursor.setShape('classic')">
            <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 3 L5 25 L11 19 L16 29 L21 26 L16 16 L25 16 Z" [attr.fill]="cursor.shape() === 'classic' ? cursor.color() : 'var(--text-secondary)'" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
            <span>Classic</span>
            @if (cursor.shape() === 'classic') { <i class="ti ti-circle-check-filled" aria-hidden="true"></i> }
          </button>
          <button type="button" class="cursor-shape-option" [class.selected]="cursor.shape() === 'soft-pointer'"
            role="radio" [attr.aria-checked]="cursor.shape() === 'soft-pointer'" (click)="cursor.setShape('soft-pointer')">
            <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 3.5 C4 1.4 6.5 .2 8.2 1.6 L28 17.4 C31.4 20.1 29.5 25.6 25.2 25.6 H18.7 C16.3 25.6 14.1 26.7 12.6 28.6 L8.6 29.5 C5.9 32 .8 30.7 .6 27.9 Z" [attr.fill]="cursor.shape() === 'soft-pointer' ? cursor.color() : 'var(--text-secondary)'" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
            <span>Soft Pointer</span>
            @if (cursor.shape() === 'soft-pointer') { <i class="ti ti-circle-check-filled" aria-hidden="true"></i> }
          </button>
          <button type="button" class="cursor-shape-option" [class.selected]="cursor.shape() === 'rounded'"
            role="radio" [attr.aria-checked]="cursor.shape() === 'rounded'" (click)="cursor.setShape('rounded')">
            <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 3.5 Q6 1.5 8 3 L27 17 Q31 20 26 23 L19 23 Q17 23 15 26 L12 30 Q9 33 8 28 Z" [attr.fill]="cursor.shape() === 'rounded' ? cursor.color() : 'var(--text-secondary)'" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
            <span>Rounded</span>
            @if (cursor.shape() === 'rounded') { <i class="ti ti-circle-check-filled" aria-hidden="true"></i> }
          </button>
          <button type="button" class="cursor-shape-option" [class.selected]="cursor.shape() === 'compact'"
            role="radio" [attr.aria-checked]="cursor.shape() === 'compact'" (click)="cursor.setShape('compact')">
            <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 3 L5 25 L10 20 L14 28 L18 26 L14 18 L23 18 Z" [attr.fill]="cursor.shape() === 'compact' ? cursor.color() : 'var(--text-secondary)'" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
            <span>Compact</span>
            @if (cursor.shape() === 'compact') { <i class="ti ti-circle-check-filled" aria-hidden="true"></i> }
          </button>
        </div>
      </div>

      <div class="cursor-color-row">
        <div class="cursor-color-copy">
          <span class="theme-label">Cursor color</span>
          <span class="theme-desc">Choose a color for both the arrow and clickable hand.</span>
        </div>
        <div class="color-picker-control">
          <label class="color-picker" [style.--picker-color]="cursor.color()" for="cursor-color">
            <input id="cursor-color" type="color" [value]="cursor.color()" (input)="onCursorColorInput($event)" aria-label="Choose custom cursor color">
            <span class="color-picker-preview" aria-hidden="true"></span>
          </label>
          <code class="color-value">{{ cursor.color() }}</code>
          <button type="button" class="reset-color" (click)="cursor.resetColor()">Reset</button>
        </div>
      </div>

      <div class="cursor-presets" aria-label="Preset cursor colors">
        @for (color of cursorColors; track color.value) {
          <button type="button" class="color-preset"
            [style.--preset-color]="color.value"
            [class.selected]="cursor.color() === color.value"
            [attr.aria-label]="'Set cursor color to ' + color.label"
            [attr.aria-pressed]="cursor.color() === color.value"
            (click)="cursor.setColor(color.value)">
            <span></span>
            <small>{{ color.label }}</small>
          </button>
        }
      </div>
    </section>

    <section class="settings-card pdf-card" aria-labelledby="pdf-export-heading">
      <div class="settings-card-head">
        <i class="ti ti-file-type-pdf settings-card-icon" aria-hidden="true"></i>
        <div>
          <h2 id="pdf-export-heading" class="settings-card-title">PDF export</h2>
          <p class="settings-card-sub">Control whether report exports can use custom paper size, orientation and margin settings. When disabled, reports use the standard A4 portrait format.</p>
        </div>
      </div>
      <div class="mode-row pdf-preference-row">
        <div class="mode-row-text">
          <span class="theme-label">Enable custom PDF settings</span>
          <span class="theme-desc">Allow users to change paper size, orientation and margins in the report PDF preview.</span>
        </div>
        <div class="mode-switch-control">
          <button type="button" class="mode-switch" role="switch" aria-label="Enable custom PDF settings"
            [class.is-on]="pdfPreferences.customSettingsEnabled()"
            [attr.aria-checked]="pdfPreferences.customSettingsEnabled()"
            (click)="togglePdfSettings()">
            <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
          </button>
          <span class="switch-state">{{ pdfPreferences.customSettingsEnabled() ? 'On' : 'Off' }}</span>
        </div>
      </div>
      <p class="settings-card-sub pdf-preference-status">
        {{ pdfPreferences.customSettingsEnabled() ? 'Custom PDF controls are available on the Reports page.' : 'Custom PDF controls are hidden. Standard A4 portrait defaults will be used.' }}
      </p>
    </section>
    </div>


    <div class="placeholder-page" role="region" aria-label="More settings coming soon">
      <i class="ti ti-settings placeholder-icon" aria-hidden="true"></i>
      <h2 class="placeholder-title">More settings — Coming soon</h2>
      <p class="placeholder-sub">Lab profile, user management, printer config, and backup settings will appear here.</p>
    </div>`,
  styles: [`
    :host { display:block; }
    .page-header { margin-bottom:14px; }
    .page-title { font-size:20px; font-weight:500; color:var(--text-primary); margin:0; }
    .operating-mode-card { grid-column:1 / -1; }
    .operating-mode-row { margin-top:0; padding-top:0; border-top:0; }
    .mode-feedback { margin:14px 0 0; font-size:12px; }
    .mode-feedback-error { color:var(--danger,#dc2626); }
    .mode-confirm { position:fixed; inset:0; z-index:1000; display:grid; place-items:center; padding:20px; background:rgba(15,23,42,.48); }
    .mode-confirm-panel { width:min(440px,100%); padding:24px; border:1px solid var(--border); border-radius:16px; background:var(--bg-surface); box-shadow:0 18px 55px rgba(0,0,0,.22); }
    .mode-confirm-panel h3 { margin:0 0 10px; color:var(--text-primary); font-size:17px; font-weight:650; }
    .mode-confirm-panel p { margin:0; color:var(--text-secondary); font-size:13px; line-height:1.55; }
    .mode-confirm-actions { display:flex; justify-content:flex-end; gap:10px; margin-top:22px; }
    .mode-confirm-actions button { min-height:38px; padding:0 14px; border:1px solid var(--border); border-radius:9px; font:inherit; font-size:12px; font-weight:600; cursor:pointer; }
    .mode-confirm-cancel { background:var(--bg-surface-alt); color:var(--text-primary); }
    .mode-confirm-submit { background:var(--primary-deeper); border-color:var(--primary-deeper) !important; color:#fff; }
    .mode-confirm-actions button:disabled { opacity:.55; cursor:not-allowed; }
    .settings-layout {
      display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:20px;
      align-items:stretch;
    }
    .settings-card {
      min-width:0; background:var(--bg-surface); border:1px solid var(--border); border-radius:var(--radius-lg);
      box-shadow:var(--shadow-card); padding:var(--space-6); margin:0;
    }
    .appearance-card,.motion-card { grid-column:1 / -1; }
    .cursor-card,.pdf-card { height:100%; }
    .pdf-card { display:flex; flex-direction:column; }
    .pdf-preference-row { align-items:center; }
    .pdf-preference-status { margin-top:auto; padding-top:18px; }
    .settings-card-head { display:flex; align-items:flex-start; gap:var(--space-3); margin-bottom:var(--space-5); }
    .settings-card-icon { font-size:22px; color:var(--primary-deeper); flex-shrink:0; margin-top:2px; }
    .settings-card-title { font-size:15px; font-weight:600; color:var(--text-primary); margin:0 0 2px; }
    .settings-card-sub { font-size:13px; color:var(--text-secondary); margin:0; max-width:520px; }
    .theme-grid { display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:12px; }
    .theme-option {
      min-width:0; position:relative; display:flex; align-items:center; gap:var(--space-3); text-align:left;
      padding:var(--space-3) var(--space-4); border:1.5px solid var(--border); border-radius:var(--radius-md);
      background:var(--bg-surface-alt); cursor:pointer; transition:border-color var(--transition-fast),box-shadow var(--transition-fast),transform var(--transition-fast); font-family:inherit;
    }
    .theme-option:hover { border-color:var(--primary-light); transform:translateY(-1px); }
    .theme-option:focus-visible { outline:2px solid var(--primary-deeper); outline-offset:2px; }
    .theme-option.active { border-color:var(--primary-deeper); box-shadow:0 0 0 3px var(--primary-xlight); background:var(--bg-surface); }
    .theme-swatches { display:flex; flex-shrink:0; }
    .swatch { width:18px; height:18px; border-radius:50%; border:2px solid var(--bg-surface); box-shadow:0 0 0 1px var(--border); }
    .swatch + .swatch { margin-left:-7px; }
    .theme-text,.cursor-color-copy,.mode-row-text { display:flex; flex-direction:column; gap:3px; min-width:0; }
    .theme-text { padding-right:12px; }
    .theme-desc { line-height:1.45; }
    .theme-label { font-size:13px; font-weight:600; color:var(--text-primary); }
    .theme-desc { font-size:11.5px; color:var(--text-secondary); }
    .theme-check { position:absolute; top:8px; right:8px; font-size:16px; color:var(--primary-deeper); }
    .cursor-shape-row {
      display:flex; flex-direction:column; align-items:flex-start; gap:12px;
      margin-top:var(--space-5); padding-top:var(--space-5); border-top:1px solid var(--border);
    }
    .cursor-shape-options {
      display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px;
      width:100%; max-width:620px;
    }
    .cursor-shape-option {
      position:relative; display:flex; flex-direction:column; align-items:center; justify-content:center;
      gap:9px; min-width:0; min-height:112px; padding:12px;
      border:1px solid var(--border); border-radius:12px;
      background:var(--bg-surface-alt); color:var(--text-secondary);
      font:inherit; font-size:12px; font-weight:600; line-height:1.3;
      cursor:pointer; transition:border-color .2s ease,background .2s ease,box-shadow .2s ease,transform .2s ease;
    }
    .cursor-shape-option svg {
      display:block; width:38px; height:38px; max-width:38px; max-height:38px;
      flex:0 0 38px; overflow:visible;
    }
    .cursor-shape-option span { display:block; white-space:nowrap; }
    .cursor-shape-option:hover { border-color:var(--primary-light); transform:translateY(-1px); }
    .cursor-shape-option.selected {
      border-color:var(--primary-deeper); background:var(--primary-xlight);
      color:var(--text-primary);
      box-shadow:0 0 0 2px color-mix(in srgb,var(--primary-deeper) 12%,transparent);
    }
    .cursor-shape-option i {
      position:absolute; top:8px; right:8px; color:var(--primary-deeper); font-size:15px;
    }
    .cursor-shape-option:focus-visible { outline:2px solid var(--primary-deeper); outline-offset:3px; }
    @media(max-width:560px) {
      .cursor-shape-options { grid-template-columns:repeat(2,minmax(0,1fr)); max-width:100%; }
      .cursor-shape-option { min-height:104px; padding:10px 6px; }
      .cursor-shape-option svg { width:38px; height:38px; flex-basis:38px; }
    }
    .mode-row,.cursor-enable-row,.cursor-color-row {
      display:flex; align-items:center; justify-content:space-between; gap:var(--space-4);
      margin-top:var(--space-5); padding-top:var(--space-5); border-top:1px solid var(--border);
    }
        .interaction-card-head { align-items:center; margin-bottom:0; }
    .interaction-card-copy { flex:1 1 auto; min-width:0; }
    .interaction-expand-toggle {
      display:inline-flex; align-items:center; justify-content:center; gap:8px;
      flex:0 0 auto; min-height:36px; padding:0 12px;
      border:1px solid var(--border); border-radius:10px;
      background:var(--bg-surface-alt); color:var(--primary-deeper);
      font:inherit; font-size:12px; font-weight:600; cursor:pointer;
      transition:background .2s ease,border-color .2s ease,transform .2s ease;
    }
    .interaction-expand-toggle:hover { background:var(--primary-xlight); border-color:var(--primary-light); }
    .interaction-expand-toggle:active { transform:scale(.97); }
    .interaction-expand-toggle:focus-visible { outline:2px solid var(--primary-deeper); outline-offset:3px; }
    .interaction-expand-toggle i { font-size:14px; }
    .interaction-preference-list {
      display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px;
    }
    .interaction-preference-row {
      min-width:0; min-height:72px; margin:0; padding:11px 12px;
      border:1px solid var(--border); border-radius:12px; background:var(--bg-surface-alt);
      gap:12px; transition:border-color .2s ease,background .2s ease,box-shadow .2s ease;
    }
    .interaction-preference-row:hover {
      border-color:var(--primary-light); background:var(--bg-surface);
      box-shadow:0 3px 12px color-mix(in srgb,var(--primary-deeper) 7%,transparent);
    }
    .interaction-preference-row .mode-row-text { flex:1 1 auto; }
    .interaction-preference-row .theme-label { font-size:12px; }
    .interaction-preference-row .theme-desc { font-size:10.5px; line-height:1.35; }
    .interaction-preference-row .mode-switch-control { min-width:66px; gap:7px; }
    .interaction-preference-row .mode-switch { width:44px; height:26px; flex-basis:44px; }
    .interaction-preference-row .switch-thumb { width:18px; height:18px; }
    .interaction-preference-row .mode-switch.is-on .switch-thumb { transform:translateX(18px); }
    .interaction-preference-row .switch-state { font-size:9px; min-width:20px; }
    .mode-switch-control {
      display:inline-flex; align-items:center; justify-content:flex-end; gap:12px;
      flex:0 0 auto; min-width:78px;
    }
    .mode-switch {
      position:relative; display:inline-flex; align-items:center; width:52px; height:30px;
      flex:0 0 52px; padding:3px; border:1px solid var(--border);
      border-radius:999px; background:linear-gradient(145deg,var(--bg-surface-alt),var(--bg-surface));
      box-shadow:inset 0 1px 3px rgba(0,0,0,.22),0 1px 1px rgba(255,255,255,.035);
      cursor:pointer; transition:border-color .28s ease,background .32s ease,box-shadow .32s ease,transform .2s ease;
      -webkit-tap-highlight-color:transparent;
    }
    .mode-switch:hover { border-color:var(--primary-light); transform:translateY(-1px); }
    .mode-switch:active { transform:scale(.96); }
    .mode-switch:focus-visible { outline:2px solid var(--primary-deeper); outline-offset:4px; }
    .switch-track {
      position:relative; display:flex; align-items:center; width:100%; height:100%;
      border-radius:inherit; background:transparent;
    }
    .switch-thumb {
      position:relative; z-index:1; display:grid; place-items:center;
      width:22px; height:22px; border-radius:50%;
      color:var(--text-secondary);
      background:linear-gradient(150deg,#fff 0%,#dce5ee 100%);
      box-shadow:0 2px 5px rgba(0,0,0,.28),inset 0 1px 1px rgba(255,255,255,.9);
      transform:translateX(0);
      transition:transform .36s cubic-bezier(.2,.85,.25,1.25),background .28s ease,box-shadow .28s ease;
    }
    .switch-thumb i { font-size:11px; }
    .mode-switch.is-on {
      border-color:color-mix(in srgb,var(--primary-deeper) 76%,transparent);
      background:linear-gradient(135deg,color-mix(in srgb,var(--primary-deeper) 88%,#fff 12%),var(--primary-deeper));
      box-shadow:inset 0 1px 3px rgba(0,0,0,.16),0 0 0 3px var(--primary-xlight),0 3px 12px color-mix(in srgb,var(--primary-deeper) 22%,transparent);
    }
    .mode-switch.is-on .switch-thumb {
      transform:translateX(22px); color:var(--primary-deeper);
      box-shadow:0 2px 7px rgba(0,0,0,.24),0 0 0 2px rgba(255,255,255,.22);
    }
    .switch-state {
      min-width:24px; color:var(--text-secondary); font-size:11px;
      font-weight:700; letter-spacing:.08em; line-height:1; text-transform:uppercase;
      text-align:left; transition:color .25s ease;
    }
    .mode-switch-control:has(.mode-switch.is-on) .switch-state { color:var(--primary-deeper); }
    @media (prefers-reduced-motion: reduce) {
      .mode-switch,.switch-thumb,.switch-state { transition:none !important; }
    }
.color-picker-control { display:flex; align-items:center; gap:10px; }
    .color-picker { width:38px; height:38px; display:grid; place-items:center; padding:4px; border:1px solid var(--border); border-radius:10px; background:var(--bg-surface-alt); cursor:pointer; }
    .color-picker input { position:absolute; width:1px; height:1px; opacity:0; }
    .color-picker-preview { width:26px; height:26px; border-radius:7px; background:var(--picker-color); box-shadow:inset 0 0 0 1px rgba(0,0,0,.12); }
    .color-picker:focus-within { outline:2px solid var(--primary-deeper); outline-offset:2px; }
    .color-value { font-size:12px; color:var(--text-secondary); min-width:64px; }
    .reset-color { border:0; background:transparent; color:var(--primary-deeper); font:inherit; font-size:12px; font-weight:600; cursor:pointer; padding:6px; }
    .cursor-presets { display:flex; flex-wrap:wrap; gap:14px; margin-top:18px; }
    .color-preset { display:flex; flex-direction:column; align-items:center; gap:5px; padding:4px; border:1px solid transparent; border-radius:9px; background:transparent; cursor:pointer; }
    .color-preset span { width:22px; height:22px; border-radius:50%; background:var(--preset-color); box-shadow:0 0 0 1px var(--border),inset 0 0 0 2px var(--bg-surface); }
    .color-preset small { font-size:10px; color:var(--text-secondary); }
    .color-preset.selected { border-color:var(--primary-deeper); background:var(--primary-xlight); }
    .pdf-preference-row { margin-top:0; padding-top:0; border-top:0; }
    .pdf-preference-status { margin:auto 0 0; padding-top:18px; }

    .admin-access-state { display:inline-flex; align-items:center; gap:7px; color:var(--primary-deeper); font-size:12px; font-weight:700; white-space:nowrap; }
    .admin-permission-list { display:flex; flex-wrap:wrap; gap:8px; padding-top:14px; }
    .admin-permission-list span { display:inline-flex; align-items:center; gap:6px; border:1px solid var(--border); border-radius:999px; padding:7px 10px; color:var(--text-secondary); font-size:11px; font-weight:600; }
    .admin-permission-list i { color:var(--primary-deeper); }
    .admin-phase-note { margin:14px 0 0; padding:11px 13px; border-radius:9px; background:var(--bg-surface-alt); color:var(--text-secondary); font-size:12px; line-height:1.55; }
    .placeholder-page { display:flex; flex-direction:column; align-items:center; justify-content:center; padding:60px 20px; gap:14px; text-align:center; }
    .placeholder-icon { font-size:48px; color:var(--lis-primary,#1D9E75); opacity:.35; }
    .placeholder-title { font-size:18px; font-weight:500; color:var(--text-primary); margin:0; }
    .placeholder-sub { font-size:13px; color:var(--text-secondary); margin:0; max-width:360px; }
    @media(max-width:1100px) {
      .theme-grid { grid-template-columns:repeat(3,minmax(0,1fr)); }
    }
    @media(max-width:760px) {
      .theme-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }
    }
    @media(max-width:1100px) {
      .interaction-preference-list { grid-template-columns:repeat(2,minmax(0,1fr)); }
    }
    .catalog-upload { display:grid; gap:10px; margin-top:14px; }
    .catalog-upload input[type=file] { width:100%; max-width:560px; padding:10px; border:1px solid var(--border-color); border-radius:10px; color:var(--text-primary); background:var(--bg-surface,var(--card-bg)); }
    .catalog-upload .mode-switch-control { justify-content:flex-start; gap:10px; flex-wrap:wrap; }
    .catalog-upload .theme-desc strong { color:var(--text-primary); }
    @media(max-width:900px) {
      .settings-layout { grid-template-columns:minmax(0,1fr); gap:16px; }
      .appearance-card,.motion-card { grid-column:auto; }
      .interaction-preference-list { grid-template-columns:repeat(3,minmax(0,1fr)); }
    }
    @media(max-width:760px) {
      .interaction-preference-list { grid-template-columns:repeat(2,minmax(0,1fr)); }
    }
    @media(max-width:560px) {
      .interaction-preference-list { grid-template-columns:minmax(0,1fr); }
      .interaction-preference-row { min-height:66px; }
      .interaction-card-head { align-items:flex-start; flex-wrap:wrap; }
      .interaction-card-copy { flex:1 1 calc(100% - 42px); }
      .interaction-expand-toggle { margin-left:34px; }
      .settings-card { padding:16px; }
      .theme-grid { grid-template-columns:minmax(0,1fr); }
      .cursor-enable-row,.cursor-color-row,.cursor-shape-row { align-items:flex-start; flex-direction:column; }
      .color-picker-control { flex-wrap:wrap; }
    }
  `]
})
export class SettingsComponent implements OnInit {
  readonly multiStaffEnabled = environment.features.multiStaff;
  private readonly http = inject(HttpClient);
  readonly session = inject(UserSessionService);
  readonly operatingMode = signal(false);
  readonly modeLoading = signal(false);
  readonly modeSaving = signal(false);
  readonly modeError = signal('');
  readonly pendingMode = signal<boolean | null>(null);
  readonly dataResetLoading = signal(false);
  readonly dataResetEnabled = signal(false);
  readonly dataResetRunning = signal(false);
  readonly dataResetConfirmation = signal('');
  readonly dataResetMessage = signal('');
  readonly dataResetError = signal('');
  readonly idleTimeoutMinutes = signal(5);
  readonly timeoutOptions = [5, 10, 15, 20, 25, 30];
  readonly timeoutLoading = signal(false);
  readonly timeoutSaving = signal(false);
  readonly timeoutError = signal('');
  readonly timeoutMessage = signal('');

  isAdministrator(): boolean {
    return this.session.profile()?.role?.toUpperCase() === 'ADMINISTRATOR';
  }

  canManageOperatingMode(): boolean {
    return this.isAdministrator() && this.session.hasPermission('SETTINGS_MANAGE');
  }

  async ngOnInit(): Promise<void> {
    if (!this.canManageOperatingMode()) return;
    await this.loadSessionTimeout();
    if (!this.multiStaffEnabled) return;
    this.modeLoading.set(true);
    try {
      const result = await firstValueFrom(this.http.get<{ multiStaffEnabled: boolean }>(
        environment.apiUrl + '/system/settings/operating-mode'
      ));
      this.operatingMode.set(result.multiStaffEnabled);
    } catch (error: any) {
      this.modeError.set(error?.status === 0
        ? 'Unable to connect to the server. Operating mode could not be loaded.'
        : error?.status === 403 ? 'You do not have permission to manage operating mode.'
        : 'Operating mode could not be loaded. Please refresh and try again.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.modeLoading.set(false); }
  }


  private async loadSessionTimeout(): Promise<void> {
    this.timeoutLoading.set(true);
    try {
      const result = await firstValueFrom(this.http.get<{ idleTimeoutMinutes: number }>(
        environment.apiUrl + '/system/settings/session-timeout'
      ));
      this.idleTimeoutMinutes.set(result.idleTimeoutMinutes);
      this.session.setIdleTimeoutMinutes(result.idleTimeoutMinutes);
    } catch (error: any) {
      this.timeoutError.set(error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : error?.status === 403 ? 'Only an administrator can view session timeout settings.'
        : 'Session timeout settings could not be loaded.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.timeoutLoading.set(false); }
  }

  async onIdleTimeoutChange(event: Event): Promise<void> {
    const value = Number((event.target as HTMLSelectElement).value);
    if (!this.timeoutOptions.includes(value) || this.timeoutSaving()) return;
    this.timeoutSaving.set(true);
    this.timeoutError.set('');
    this.timeoutMessage.set('');
    try {
      const result = await firstValueFrom(this.http.put<{ idleTimeoutMinutes: number }>(
        environment.apiUrl + '/system/settings/session-timeout',
        { idleTimeoutMinutes: value }
      ));
      this.idleTimeoutMinutes.set(result.idleTimeoutMinutes);
      this.session.setIdleTimeoutMinutes(result.idleTimeoutMinutes);
      this.timeoutMessage.set(`Session timeout updated to ${result.idleTimeoutMinutes} minutes for all users.`);
    } catch (error: any) {
      this.timeoutError.set(error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : error?.status === 403 ? 'Only an administrator can change the session timeout.'
        : error?.error?.message || 'Session timeout could not be saved. Please try again.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.timeoutSaving.set(false); }
  }

  private async loadDataResetStatus(): Promise<void> {
    this.dataResetLoading.set(true);
    try {
      const response = await firstValueFrom(this.http.get<any>(environment.apiUrl + '/system/settings/data-reset'));
      const data = response?.data?.data ?? response?.data ?? response;
      this.dataResetEnabled.set(!!data.enabled);
    } catch (error: any) {
      this.dataResetError.set(error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : error?.status === 403 ? 'Only an administrator can manage test data.'
        : 'Test data reset status could not be loaded.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.dataResetLoading.set(false); }
  }

  async resetTestData(): Promise<void> {
    if (!this.canManageOperatingMode() || !this.dataResetEnabled()
        || this.dataResetConfirmation() !== 'DELETE ALL TEST DATA' || this.dataResetRunning()) return;
    this.dataResetRunning.set(true);
    this.dataResetError.set('');
    this.dataResetMessage.set('');
    try {
      const response = await firstValueFrom(this.http.post<any>(
        environment.apiUrl + '/system/settings/data-reset',
        { confirmation: this.dataResetConfirmation() }
      ));
      const result = response?.data?.data ?? response?.data ?? response;
      this.dataResetMessage.set(`Test data reset completed. ${result.deletedFiles ?? 0} files removed.`);
      this.dataResetConfirmation.set('');
    } catch (error: any) {
      this.dataResetError.set(error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : error?.status === 403 ? 'Only an administrator can reset test data.'
        : error?.error?.message || error?.error?.detail || 'Test data reset failed. Check the backend log before retrying.');
      if (error?.status === 401) await this.session.logout();
    } finally { this.dataResetRunning.set(false); }
  }

  requestModeChange(): void {
    if (!this.modeSaving()) this.pendingMode.set(!this.operatingMode());
  }
  cancelModeChange(): void { this.pendingMode.set(null); }

  async confirmModeChange(): Promise<void> {
    const nextMode = this.pendingMode();
    if (nextMode === null || this.modeSaving()) return;
    this.modeSaving.set(true);
    this.modeError.set('');
    try {
      const result = await firstValueFrom(this.http.put<{ multiStaffEnabled: boolean }>(
        environment.apiUrl + '/system/settings/operating-mode', { multiStaffEnabled: nextMode }
      ));
      this.operatingMode.set(result.multiStaffEnabled);
      this.pendingMode.set(null);
      await this.session.refreshProfile();
    } catch (error: any) {
      this.modeError.set(error?.status === 0
        ? 'The server is unavailable. The operating mode was not changed.'
        : error?.status === 401 ? 'Your session has expired. Please sign in again.'
        : error?.status === 403 ? 'Only an administrator with settings permission can change this mode.'
        : 'The operating mode could not be changed. Please try again.');
      if (error?.status === 401) await this.session.logout();
      if (error?.status === 403) this.pendingMode.set(null);
    } finally { this.modeSaving.set(false); }
  }
  readonly interactionEffectsExpanded = signal(false);
  readonly interactions = inject(InteractionPreferencesService);

  protected toggleInteractionEffectsExpanded(): void {
    this.interactionEffectsExpanded.update(value => !value);
  }
  readonly interactionEffects = INTERACTION_EFFECTS;
  protected readonly theme = inject(ThemeService);
  protected readonly cursor = inject(CursorPreferenceService);
  protected readonly pdfPreferences = inject(PdfPreferencesService);
  protected readonly cursorColors = [
    { label: 'Violet', value: '#8b5cf6' },
    { label: 'Teal', value: '#0d9488' },
    { label: 'Blue', value: '#2563eb' },
    { label: 'Rose', value: '#e11d48' },
    { label: 'Amber', value: '#d97706' },
    { label: 'Black', value: '#171717' },
  ];

  protected togglePdfSettings(): void {
    this.pdfPreferences.setCustomSettingsEnabled(!this.pdfPreferences.customSettingsEnabled());
  }

  protected selectPalette(id: Palette): void {
    this.theme.setPalette(id);
  }

  protected onCursorColorInput(event: Event): void {
    const input = event.target;
    if (input instanceof HTMLInputElement) this.cursor.setColor(input.value);
  }
}

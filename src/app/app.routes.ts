import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { activePatientVisitGuard, reviewOrderGuard } from './core/guards/order-workflow.guard';
import { environment } from '../environments/environment';
import { adminGuard } from './core/guards/admin.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'lis-home',
    pathMatch: 'full',
  },
  {
    path: 'lis-home',
    loadComponent: () =>
      import('./features/lis-home/lis-landing.component').then(m => m.LisLandingComponent),
    title: 'MedPath Diagnostics — Lab Information System',
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./layout/components/main-layout/main-layout.component').then(m => m.MainLayoutComponent),
    canActivate: [authGuard],
    children: [
      {
        path: '',
        redirectTo: 'home',
        pathMatch: 'full',
      },
      {
        path: 'home',
        loadComponent: () =>
          import('./features/lis-home/lis-home.component').then(m => m.LisHomeComponent),
        title: 'Home — MedPath LIS',
      },
      // ── Workflow screens ──────────────────────────────────
      {
        path: 'registration',
        loadComponent: () =>
          import('./features/patient-registration/patient-registration.component')
            .then(m => m.PatientRegistrationComponent),
        title: 'Patient Registration — MedPath LIS',
      },
      {
        path: 'patients/:patientId',
        loadComponent: () =>
          import('./features/patient-overview/patient-overview.component')
            .then(m => m.PatientOverviewComponent),
        title: 'Patient Overview — MedPath LIS',
      },
      {
        path: 'patients/:patientId/visits/new',
        loadComponent: () =>
          import('./features/patient-registration/patient-registration.component')
            .then(m => m.PatientRegistrationComponent),
        title: 'New Visit — MedPath LIS',
      },
      {
        path: 'test-order',
        canActivate: [activePatientVisitGuard],
        loadComponent: () =>
          import('./features/test-order/test-order.component')
            .then(m => m.TestOrderComponent),
        title: 'Test Order — MedPath LIS',
      },
      {
        path: 'review-order',
        canActivate: [reviewOrderGuard],
        loadComponent: () => import('./features/review-order/review-order.component').then(m => m.ReviewOrderComponent),
        title: 'Review Order — MedPath LIS',
      },
      {
        path: 'billing/new',
        loadComponent: () =>
          import('./features/billing/billing.component').then(m => m.BillingComponent),
        title: 'New Invoice — MedPath LIS',
      },
      {
        path: 'billing',
        loadComponent: () =>
          import('./features/billing-dashboard/billing-dashboard.component').then(m => m.BillingDashboardComponent),
        title: 'Billing Overview — MedPath LIS',
      },
      {
        path: 'collection',
        loadComponent: () =>
          import('./features/sample-collection-queue/sample-collection-queue.component')
            .then(m => m.SampleCollectionQueueComponent),
        title: 'Sample Collection — MedPath LIS',
      },
      {
        path: 'collection/:visitId',
        loadComponent: () =>
          import('./features/sample-collection/sample-collection.component')
            .then(m => m.SampleCollectionComponent),
        title: 'Collect Sample — MedPath LIS',
      },
      // ── Lab operations ────────────────────────────────────
      {
        path: 'tracking',
        loadComponent: () =>
          import('./features/sample-tracking/sample-tracking.component')
            .then(m => m.SampleTrackingComponent),
        title: 'Sample Tracking — MedPath LIS',
      },
      {
        path: 'results',
        loadComponent: () =>
          import('./features/result-entry/result-entry.component')
            .then(m => m.ResultEntryComponent),
        title: 'Result Entry — MedPath LIS',
      },
      {
        path: 'results/:sampleId',
        loadComponent: () =>
          import('./features/result-entry/result-entry.component')
            .then(m => m.ResultEntryComponent),
        title: 'Result Entry — MedPath LIS',
      },
      {
        path: 'validation',
        loadComponent: () => import('./features/result-validation/result-validation.component').then(m => m.ResultValidationComponent),
        title: 'Result Validation — MedPath LIS',
      },
      {
        path: 'reports',
        loadComponent: () =>
          import('./features/reports/reports.component').then(m => m.ReportsComponent),
        title: 'Reports — MedPath LIS',
      },
      {
        path: 'report-preview',
        loadComponent: () =>
          import('./features/report-preview/report-preview.component')
            .then(m => m.ReportPreviewComponent),
        title: 'Report Preview — MedPath LIS',
      },
      // ── Records ───────────────────────────────────────────
      {
        path: 'history',
        loadComponent: () =>
          import('./features/patient-history/patient-history.component')
            .then(m => m.PatientHistoryComponent),
        title: 'Patient History — MedPath LIS',
      },
      {
        path: 'analytics',
        loadComponent: () =>
          import('./features/analytics/analytics.component')
            .then(m => m.AnalyticsComponent),
        title: 'Analytics — MedPath LIS',
      },
      ...(environment.features.multiStaff ? [{
        path: 'staff',
        loadComponent: () => import('./features/staff-management/staff-management.component').then(m => m.StaffManagementComponent),
        title: 'Staff Management — MedPath LIS',
      }] : []),
      {
        path: 'admin',
        canActivate: [adminGuard],
        loadComponent: () => import('./features/admin/admin.component').then(m => m.AdminComponent),
        title: 'Admin Center — MedPath LIS',
      },
      {
        path: 'data-management',
        loadComponent: () => import('./features/backup-restore/backup-restore.component').then(m => m.BackupRestoreComponent),
        title: 'Backup & Restore — MedPath LIS',
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/settings/settings.component').then(m => m.SettingsComponent),
        title: 'Settings — MedPath LIS',
      },
      {
        path: '**',
        redirectTo: 'home',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'lis-home',
  },
];
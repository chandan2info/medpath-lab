import { Injectable, computed, inject } from '@angular/core';
import { KpiCard } from '../../../shared/models/lis.models';
import { LabWorkflowFacade } from '../../../features/workflow/data-access/lab-workflow.facade';
import { SampleTrackingFacade } from '../../../features/specimens/data-access/sample-tracking.facade';

export interface DashboardAlert {
  id: string;
  level: 'red' | 'amber' | 'teal';
  text: string;
  time: string;
  actionLabel?: string;
  actionRoute?: string;
}

@Injectable({ providedIn: 'root' })
export class DashboardFacade {
  private readonly store = inject(LabWorkflowFacade);
  private readonly tracking = inject(SampleTrackingFacade);

  readonly worklist = this.tracking.samples;
  readonly kpis = computed<KpiCard[]>(() => {
    const visitsToday = this.store.visits().filter(visit => visit.createdAt.slice(0, 10) === new Date().toISOString().slice(0, 10)).length;
    const queue = this.store.samples().filter(sample => !['validated', 'rejected'].includes(sample.status)).length;
    const reportsReady = this.store.reports().filter(report => report.status === 'generated').length;
    const dues = this.store.invoices().reduce((sum, invoice) => sum + invoice.balanceDue, 0);
    return [
      { id:'patients', label:'Patients today', value:visitsToday, delta:'Live demo workspace', icon:'users', barPct:Math.min(100, visitsToday * 12), barColor:'teal' },
      { id:'queue', label:'Samples in queue', value:queue, delta:'From active sample records', icon:'test-pipe', barPct:Math.min(100, queue * 18), barColor:'amber' },
      { id:'reports', label:'Reports ready', value:reportsReady, delta:'Awaiting dispatch', icon:'file-text', barPct:Math.min(100, reportsReady * 20), barColor:'teal' },
      { id:'dues', label:'Pending payments', value:`₹${dues.toLocaleString('en-IN')}`, delta:`${this.store.invoices().filter(invoice => invoice.balanceDue > 0).length} invoices due`, icon:'currency-rupee', barPct:Math.min(100, dues / 100), barColor:'red' },
    ];
  });
  readonly alerts = computed<DashboardAlert[]>(() => {
    const pendingReports = this.store.reports().filter(report => report.status === 'generated').length;
    const unpaid = this.store.invoices().filter(invoice => invoice.balanceDue > 0);
    const alerts: DashboardAlert[] = [];
    if (pendingReports) alerts.push({ id:'reports-pending-dispatch', level:'amber', text:`${pendingReports} demo report${pendingReports === 1 ? '' : 's'} ready for dispatch.`, time:'Updated just now', actionLabel:'Review reports', actionRoute:'/dashboard/reports' });
    if (unpaid.length) alerts.push({ id:'unpaid-invoices', level:'amber', text:`${unpaid.length} invoice${unpaid.length === 1 ? '' : 's'} have a balance due.`, time:'Updated just now', actionLabel:'Review billing', actionRoute:'/dashboard/billing' });
    return alerts;
  });
  readonly stats = computed(() => ({
    revenue:`₹${this.store.invoices().reduce((sum, invoice) => sum + invoice.amountReceived, 0).toLocaleString('en-IN')}`,
    samples:this.store.samples().length,
    reportsDone:this.store.reports().filter(report => report.status === 'dispatched').length,
  }));

  /** Simulate a live refresh (wire to WebSocket / polling in production). */
  refresh(): void {
    // TODO: replace with HTTP call.
  }
}

import { Component, signal, computed, ChangeDetectionStrategy, inject, ElementRef, DestroyRef } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { map, switchMap } from 'rxjs';
import { StatusPillComponent } from '../../shared/components/status-pill/status-pill.component';
import { Sample, SampleStatus } from '../../shared/models/lis.models';
import { TableSort } from '../../shared/utils/table-sort';
import { SampleTrackingFacade, SpecimenAction } from '../specimens/data-access/sample-tracking.facade';
import { ApiErrorService } from '../../core/http/api-error.service';
type QueueTab='all'|'pending'|'received'|'processing'|'attention'|'completed';
type PriorityFilter='all'|Sample['priority'];
type DateFilter='all'|'today'|'7days';
interface SampleRow extends Sample { prioritySortRank:number; statusSortRank:number; stageElapsedMinutes:number|null; }
const PRIORITY_RANK:Record<Sample['priority'],number>={stat:0,urgent:1,routine:2};
const STATUS_RANK:Record<SampleStatus,number>={critical:0,rejected:1,'correction-required':2,pending:3,received:4,processing:5,ready:6,'awaiting-validation':7,validated:8,'report-ready':9,dispatched:10};
const STATUS_LABEL:Record<SampleStatus,string>={pending:'Pending receipt',received:'Received',processing:'Processing',ready:'Ready for entry','awaiting-validation':'Awaiting validation','correction-required':'Correction required',validated:'Validated','report-ready':'Report ready',critical:'Critical',rejected:'Rejected',dispatched:'Dispatched'};
const ATTENTION:SampleStatus[]=['critical','rejected','correction-required'];
const COMPLETED:SampleStatus[]=['report-ready','dispatched'];
const IN_PROGRESS:SampleStatus[]=['processing','ready','awaiting-validation','validated'];
const STATUSES:SampleStatus[]=['pending','received','processing','ready','awaiting-validation','correction-required','validated','report-ready','critical','rejected','dispatched'];
@Component({selector:'app-sample-tracking',standalone:true,imports:[RouterLink,StatusPillComponent],changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./sample-tracking.component.html',styleUrl:'./sample-tracking.component.css'})
export class SampleTrackingComponent {
 private readonly host=inject(ElementRef<HTMLElement>); protected readonly svc=inject(SampleTrackingFacade); private readonly route=inject(ActivatedRoute); private readonly destroyRef=inject(DestroyRef); private readonly apiErrors=inject(ApiErrorService);
 readonly queueLoading=this.svc.loading; readonly queueError=this.svc.error;
 searchQ=signal(''); pageIndex=signal(0); pageSize=signal(10); activeTab=signal<QueueTab>('all'); contextualNavigation=signal(false); private contextualTab:QueueTab='all'; priorityFilter=signal<PriorityFilter>('all'); exactStatusFilter=signal<SampleStatus|'all'>('all'); dateFilter=signal<DateFilter>('all'); advancedOpen=signal(false); selectedSample=signal<Sample|null>(null); actionError=signal(''); actionSaving=signal(false); clearSpin=signal(false);
 protected readonly statusOptions=STATUSES.map(value=>({value,label:STATUS_LABEL[value]})); protected readonly sort=new TableSort<SampleRow>('prioritySortRank','asc');
 constructor(){this.route.queryParamMap.pipe(
  switchMap(params=>this.svc.loadSamples().pipe(map(()=>params))),
  takeUntilDestroyed(),
 ).subscribe({
  next:params=>{
   const q=params.get('search')?.trim()??'';
   const sampleId=params.get('sampleId')?.trim()??'';
   const contextual=params.get('source')==='workflow'&&!!sampleId;
   const target=sampleId?this.svc.getById(sampleId):undefined;
   this.contextualNavigation.set(contextual&&!!target);
   this.contextualTab=target?this.tabForStatus(target.status):'all';
   this.activeTab.set(this.contextualNavigation()?this.contextualTab:'all');
   this.searchQ.set(q);this.pageIndex.set(0);
   const exact=target??(q?this.svc.samples().find(s=>s.id.toLowerCase()===q.toLowerCase()||s.accessionNumber?.toLowerCase()===q.toLowerCase()):undefined);
   this.selectedSample.set(exact??(q?null:this.svc.samples()[0]??null));
   this.syncSelection();
  },
  error:error=>this.actionError.set(this.svc.error()||this.apiErrors.normalize(error).message),
 });}
 totalCount=computed(()=>this.svc.samples().length);
 counts=computed(()=>{const a=this.svc.samples();return {all:a.length,pending:a.filter(s=>s.status==='pending').length,received:a.filter(s=>s.status==='received').length,processing:a.filter(s=>IN_PROGRESS.includes(s.status)).length,attention:a.filter(s=>ATTENTION.includes(s.status)).length,completed:a.filter(s=>COMPLETED.includes(s.status)).length};});
 filteredSamples=computed(()=>{const q=this.searchQ().trim().toLowerCase(),tab=this.activeTab(),p=this.priorityFilter(),st=this.exactStatusFilter(),d=this.dateFilter(),now=Date.now(),today=new Date(),start=new Date(today.getFullYear(),today.getMonth(),today.getDate()).getTime();return this.svc.samples().filter(s=>{const tabOk=tab==='all'||(tab==='pending'&&s.status==='pending')||(tab==='received'&&s.status==='received')||(tab==='processing'&&IN_PROGRESS.includes(s.status))||(tab==='attention'&&ATTENTION.includes(s.status))||(tab==='completed'&&COMPLETED.includes(s.status));const date=new Date(s.collectedAt).getTime();const dateOk=d==='all'||(Number.isFinite(date)&&(d==='today'?date>=start:date>=now-7*86400000));return tabOk&&(!q||[s.patientName,s.id,s.accessionNumber ?? '',s.patientId].some(v=>v.toLowerCase().includes(q)))&&(p==='all'||s.priority===p)&&(st==='all'||s.status===st)&&dateOk;});});
 protected readonly sortedSamples=computed<SampleRow[]>(()=>this.sort.apply(this.filteredSamples().map(s=>{const changed=(s as Sample&{statusChangedAt?:string}).statusChangedAt,t=changed?new Date(changed).getTime():NaN;return {...s,prioritySortRank:PRIORITY_RANK[s.priority],statusSortRank:STATUS_RANK[s.status],stageElapsedMinutes:Number.isFinite(t)?Math.max(0,Math.floor((Date.now()-t)/60000)):null};})));
 pageCount=computed(()=>Math.max(1,Math.ceil(this.sortedSamples().length/this.pageSize())));
 pagedSamples=computed(()=>{const rows=this.sortedSamples(),maxPage=Math.max(0,Math.ceil(rows.length/this.pageSize())-1),page=Math.min(this.pageIndex(),maxPage);return rows.slice(page*this.pageSize(),(page+1)*this.pageSize());});
 pageStart=computed(()=>this.sortedSamples().length?this.pageIndex()*this.pageSize()+1:0);
 pageEnd=computed(()=>Math.min((this.pageIndex()+1)*this.pageSize(),this.sortedSamples().length));
 setPage(page:number):void{this.pageIndex.set(Math.max(0,Math.min(page,this.pageCount()-1)));}
 setPageSize(value:string):void{this.pageSize.set(Number(value)||10);this.pageIndex.set(0);}
 getStageDuration(s:Sample):string{const v=(s as Sample&{statusChangedAt?:string}).statusChangedAt;if(!v)return '—';const t=new Date(v).getTime();if(!Number.isFinite(t))return '—';const n=Math.max(0,Math.floor((Date.now()-t)/60000));return n<60?n+' min':Math.floor(n/60)+'h '+n%60+'m';}
 getStageLabel(s:Sample):string{return COMPLETED.includes(s.status)?'Completed':'Since status update';}
 statusLabel(s:SampleStatus):string{return STATUS_LABEL[s];}
 tubeLabelSummary(s:Sample):string{return s.tubes.map(t=>t.label+' ('+t.id+')').join(', ');}
 formatCollectedAt(v:string):string{const d=new Date(v);return Number.isNaN(d.getTime())?v:new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(d);}
 private syncSelection():void{const rows=this.sortedSamples(),id=this.selectedSample()?.id;if(id&&rows.some(s=>s.id===id))return;this.selectedSample.set(rows[0]??null);this.actionError.set('');}
 updateSearch(v:string):void{this.searchQ.set(v);this.pageIndex.set(0);this.syncSelection();}
 private tabForStatus(status:SampleStatus):QueueTab{return status==='pending'?'pending':status==='received'?'received':ATTENTION.includes(status)?'attention':COMPLETED.includes(status)?'completed':'processing';}
 setTab(v:QueueTab):void{this.activeTab.set(v);this.pageIndex.set(0);this.syncSelection();}
 setPriority(v:string):void{this.priorityFilter.set(v as PriorityFilter);this.pageIndex.set(0);this.syncSelection();}
 setExactStatus(v:string):void{this.exactStatusFilter.set(v as SampleStatus|'all');this.pageIndex.set(0);this.syncSelection();}
 setDate(v:string):void{this.dateFilter.set(v as DateFilter);this.pageIndex.set(0);this.syncSelection();}
 selectSample(s:Sample):void{this.selectedSample.set(s);this.actionError.set('');}
 focusSample(e:Event):void{const k=(e as KeyboardEvent).key;if(k!=='ArrowDown'&&k!=='ArrowUp')return;e.preventDefault();const rows=Array.from(this.host.nativeElement.querySelectorAll('.sample-tbl tbody tr[tabindex="0"]')) as HTMLElement[],i=rows.indexOf(e.currentTarget as HTMLElement),n=Math.max(0,Math.min(rows.length-1,i+(k==='ArrowDown'?1:-1)));rows[n]?.focus();const s=this.sortedSamples()[n];if(s)this.selectSample(s);}
 private runSampleAction(action:SpecimenAction,reason=''):void{
  const sample=this.selectedSample();if(!sample||this.actionSaving())return;
  this.actionError.set('');this.actionSaving.set(true);
  this.svc.transition(sample.id,action,reason).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
   next:updated=>{this.actionSaving.set(false);if(updated)this.selectedSample.set(updated);else this.actionError.set('The specimen was updated, but its refreshed view is unavailable.');},
   error:error=>{this.actionSaving.set(false);this.actionError.set(this.apiErrors.normalize(error).message);},
  });
 }
 receiveSample():void{this.runSampleAction('receive');}
 startProcessing():void{this.runSampleAction('start-processing');}
 markReady():void{this.runSampleAction('results-entered');}
 rejectSample():void{const r=window.prompt('Enter the specimen rejection reason:');if(!r?.trim()||!window.confirm('Reject this specimen and return it for recollection?'))return;this.runSampleAction('reject',r);}
 requestRecollection():void{const r=window.prompt('Enter the recollection reason:');if(!r?.trim())return;this.runSampleAction('recollect',r);}
 isProcessingWorkspace():boolean{const status=this.selectedSample()?.status;return status==='processing'||status==='ready'||status==='awaiting-validation'||status==='validated'||status==='report-ready'||status==='dispatched';}
 canEnterResults():boolean{const s=this.selectedSample()?.status;return s==='ready'||s==='critical'||s==='correction-required';}
 canRejectSample():boolean{const s=this.selectedSample()?.status;return s==='pending'||s==='received'||s==='processing';}
 clearFilters():void{this.pageIndex.set(0);this.searchQ.set('');this.activeTab.set(this.contextualNavigation()?this.contextualTab:'all');this.priorityFilter.set('all');this.exactStatusFilter.set('all');this.dateFilter.set('all');this.syncSelection();}
 clearSearch():void{this.updateSearch('');this.clearSpin.set(true);setTimeout(()=>this.clearSpin.set(false),350);}
 initials(n:string):string{const p=n.trim().split(/\s+/).filter(Boolean);return p.length?(p[0][0]+(p[1]?.[0]??'')).toUpperCase():'?';}
 printLabels():void{if(!this.sortedSamples().length)return;window.print();}
}
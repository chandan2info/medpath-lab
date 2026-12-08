import {Component,ChangeDetectionStrategy,computed,inject,OnInit,signal,ElementRef,HostListener,DestroyRef} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Router,RouterLink} from '@angular/router';
import {DatePipe,TitleCasePipe} from '@angular/common';
import {PatientFlowFacade} from '../test-order/data-access/patient-flow.facade';
import {WorkflowStepperComponent,WorkflowStep} from '../../shared/components/workflow-stepper/workflow-stepper.component';
import { PatientCardComponent } from '../../shared/components/patient-card/patient-card.component';
import { OrderApiService } from '../test-order/data-access/order-api.service';
import { ApiErrorService } from '../../core/http/api-error.service';
import { IdempotencyKeyService } from '../../core/http/idempotency-key.service';
import { HttpLoadingService } from '../../core/http/http-loading.service';
@Component({selector:'app-review-order',standalone:true,imports:[RouterLink,TitleCasePipe,DatePipe,WorkflowStepperComponent,PatientCardComponent],changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./review-order.component.html',styleUrl:'./review-order.component.css'})
export class ReviewOrderComponent implements OnInit{
 protected readonly flow=inject(PatientFlowFacade);private readonly router=inject(Router);private readonly elementRef=inject(ElementRef<HTMLElement>);private readonly destroyRef=inject(DestroyRef);private readonly orderApi=inject(OrderApiService);private readonly apiErrors=inject(ApiErrorService);private readonly idempotency=inject(IdempotencyKeyService);private readonly httpLoading=inject(HttpLoadingService);private pendingOrderKey:string|null=null;private pendingOrderSignature:string|null=null;saving=signal(false);errorMessage=signal('');
 alertsOpen=signal(false);
 alertFilter=signal<'all'|'action'|'warning'|'info'>('all');
 alertItems=computed(()=>{const items:{id:string,title:string,message:string,severity:'action'|'warning'|'info',icon:string}[]=[];if(this.hasFastingRequirement())items.push({id:'fasting-confirmation',title:'Fasting confirmation required',message:'Confirm whether the patient has fasted for 8–10 hours before collection.',severity:'action',icon:'ti-alert-triangle'});for(const [index,note] of this.preparationNotes().filter(n=>!/fasting/i.test(n)).entries())items.push({id:'prep-'+index,title:'Preparation instruction',message:note,severity:'warning',icon:'ti-alert-triangle'});if(this.flow.priority()==='stat')items.push({id:'stat-processing',title:'STAT processing selected',message:'Process this order immediately and notify the responsible team.',severity:'action',icon:'ti-bolt'});return items;});
 filteredAlerts=computed(()=>this.alertItems().filter(item=>this.alertFilter()==='all'||item.severity===this.alertFilter()));

 protected readonly workflowSteps:WorkflowStep[]=[{label:'Register',icon:'ti-user-plus'},{label:'Test Order',icon:'ti-test-pipe'},{label:'Review Order',icon:'ti-clipboard-check'},{label:'Billing',icon:'ti-receipt'}];protected readonly workflowActiveIndex=2;
 protected readonly priorities=[{value:'routine' as const,label:'Routine',hint:'Normal queue',icon:'ti-list-check'},{value:'urgent' as const,label:'Urgent',hint:'Priority queue',icon:'ti-clock-bolt'},{value:'stat' as const,label:'STAT',hint:'Immediate',icon:'ti-bolt'}];
 get patient(){return this.flow.patient();}
 ngOnInit():void{if(!this.flow.patient())this.router.navigate(['/dashboard/registration']);}
 get patientInitials():string{const p=this.patient;return p?(p.firstName[0]+p.lastName[0]).toUpperCase():'?';}
 specimenGroups=computed(()=>{const groups=new Map<string,{tube:string,sample:string,tests:string[]}>();for(const t of this.flow.selectedTests()){const key=t.tubeType;const g=groups.get(key)??{tube:key,sample:t.sampleType,tests:[]};g.tests.push(t.id);groups.set(key,g);}return [...groups.values()];});
 preparationNotes=computed(()=>[...new Set(this.flow.selectedTests().map(t=>t.prep).filter(p=>p&&p!=='None'))]);
 hasFastingRequirement():boolean{return this.preparationNotes().some(n=>/fasting/i.test(n));}
 countAlerts(severity:'action'|'warning'|'info'):number{return this.alertItems().filter(item=>item.severity===severity).length;}
 toggleAlerts():void{this.alertsOpen.update(open=>!open);}
 closeAlerts():void{this.alertsOpen.set(false);}
 setAlertFilter(filter:'all'|'action'|'warning'|'info'):void{this.alertFilter.set(filter);}
 @HostListener('document:click',['$event']) onDocumentClick(event:MouseEvent):void{if(this.alertsOpen()&&!this.elementRef.nativeElement.querySelector('.alert-popover-host')?.contains(event.target as Node))this.closeAlerts();}
 @HostListener('document:keydown.escape') onEscape():void{this.closeAlerts();}
 removeTest(testId:string,testName:string):void{if(!window.confirm('Remove '+testName+' from this order?'))return;this.flow.toggleTest(testId);}
 continueToBilling():void{
  if(!this.flow.selectedTests().length||this.saving())return;
  const visitId=this.flow.activeVisitId();
  if(!visitId){this.errorMessage.set('The active patient visit is missing. Return to registration and retry.');return;}
  const orderRequest={
   visitId,
   testIds:this.flow.selectedTests().map(test=>test.id),
   priority:this.flow.priority(),
   discountPaise:Math.round(this.flow.discountAmt()*100),
  };
  this.saving.set(true);
  this.errorMessage.set('');
  this.httpLoading.beginAction('Saving the test order and preparing billing…');
  this.reconcileVisitOrders(orderRequest,true);
 }
 private reconcileVisitOrders(orderRequest:{visitId:string;testIds:string[];priority:'routine'|'urgent'|'stat';discountPaise:number},saveDraftIfMissing:boolean):void{
  this.orderApi.byVisit(orderRequest.visitId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
   next:response=>{
    const requestedTests=[...orderRequest.testIds].sort();
    const matches=response.data.items
     .filter(order=>order.status!=='cancelled' && order.priority===orderRequest.priority
       && order.discountPaise===orderRequest.discountPaise
       && [...order.testIds].sort().join('|')===requestedTests.join('|'))
     .sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    const placed=matches.find(order=>order.status==='placed');
    if(placed){
     this.attachOrderAndContinue(placed);
     return;
    }
    const draft=matches.find(order=>order.status==='draft');
    if(draft){
     const reviewAndConfirm=()=>{
      this.orderApi.get(draft.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
       next:latest=>{
        this.orderApi.review(latest.data.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
         next:review=>{
          this.orderApi.confirm(review.data.order.id,review.data.order.version,this.idempotency.create())
           .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next:confirmed=>this.attachOrderAndContinue(confirmed.data),
            error:error=>{this.saving.set(false);this.httpLoading.endAction();this.errorMessage.set(this.apiErrors.normalize(error).message);},
           });
         },
         error:error=>{this.saving.set(false);this.httpLoading.endAction();this.errorMessage.set(this.apiErrors.normalize(error).message);},
        });
       },
       error:error=>{this.saving.set(false);this.httpLoading.endAction();this.errorMessage.set(this.apiErrors.normalize(error).message);},
      });
     };
     if(this.flow.activeDraftId()===draft.id){
      this.flow.saveOrderDraft(
       reviewAndConfirm,
       error=>{this.saving.set(false);this.httpLoading.endAction();this.errorMessage.set(error instanceof Error?error.message:this.apiErrors.normalize(error).message);},
      );
     }else reviewAndConfirm();
     return;
    }
    if(saveDraftIfMissing){
     this.flow.saveOrderDraft(
      ()=>this.reconcileVisitOrders(orderRequest,false),
      error=>{
       this.saving.set(false);
       this.httpLoading.endAction();
       this.errorMessage.set(error instanceof Error?error.message:this.apiErrors.normalize(error).message);
      },
     );
     return;
    }
    this.createBackendOrder(orderRequest);
   },
   error:error=>{
    this.saving.set(false);
    this.httpLoading.endAction();
    this.errorMessage.set(this.apiErrors.normalize(error).message);
   },
  });
 }
 private attachOrderAndContinue(order:{id:string;visitId:string;patientId:string;testIds:string[];priority:'routine'|'urgent'|'stat';subtotalPaise:number;discountPaise:number;totalPaise:number}):void{
  try{
   this.flow.registerBackendOrder(order);
   this.saving.set(false);
   this.httpLoading.endAction();
   this.router.navigate(['/dashboard/billing/new']);
  }catch(error){
   this.saving.set(false);
   this.httpLoading.endAction();
   this.errorMessage.set(error instanceof Error?error.message:'The saved order could not be attached to the active workflow.');
  }
 }
 private createBackendOrder(orderRequest:{visitId:string;testIds:string[];priority:'routine'|'urgent'|'stat';discountPaise:number}):void{
  const signature=JSON.stringify(orderRequest);
  if(!this.pendingOrderKey||this.pendingOrderSignature!==signature){
   this.pendingOrderKey=this.idempotency.create();
   this.pendingOrderSignature=signature;
  }
  this.orderApi.createForVisit(orderRequest,this.pendingOrderKey).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
   next:response=>{
    this.pendingOrderKey=null;this.pendingOrderSignature=null;
    try{
     this.flow.registerBackendOrder(response.data);
     this.saving.set(false);
     this.httpLoading.endAction();
     this.router.navigate(['/dashboard/billing/new']);
    }catch(error){
     this.saving.set(false);
     this.httpLoading.endAction();
     this.errorMessage.set(error instanceof Error?error.message:'The order was saved but could not be attached to the active workflow.');
    }
   },
   error:error=>{
    this.saving.set(false);
    this.httpLoading.endAction();
    this.errorMessage.set(this.apiErrors.normalize(error).message);
   },
  });
 }
}
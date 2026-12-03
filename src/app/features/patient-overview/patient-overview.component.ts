import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PatientApiService, PatientDto } from '../patient-registration/data-access/patient-api.service';
import { VisitApiService, VisitDto } from '../patient-registration/data-access/visit-api.service';
import { PatientFlowFacade } from '../test-order/data-access/patient-flow.facade';
import { ApiErrorService } from '../../core/http/api-error.service';
type VisitFilter = 'all' | 'open' | 'completed';
@Component({selector:'app-patient-overview',standalone:true,imports:[DatePipe,RouterLink],changeDetection:ChangeDetectionStrategy.OnPush,templateUrl:'./patient-overview.component.html',styleUrl:'./patient-overview.component.css'})
export class PatientOverviewComponent implements OnInit {
 private readonly route=inject(ActivatedRoute); private readonly router=inject(Router);
 private readonly patientsApi=inject(PatientApiService); private readonly visitsApi=inject(VisitApiService);
 private readonly flow=inject(PatientFlowFacade); private readonly apiErrors=inject(ApiErrorService);
 readonly patient=signal<PatientDto|null>(null); readonly visits=signal<VisitDto[]>([]);
 readonly filter=signal<VisitFilter>('all'); readonly loading=signal(true); readonly visitsLoading=signal(true);
 readonly error=signal(''); readonly visitsError=signal('');
 readonly filteredVisits=computed(()=>this.visits().filter(v=>this.filter()==='all'||(this.filter()==='completed'?v.status==='completed':v.status!=='completed')));
 readonly openCount=computed(()=>this.visits().filter(v=>v.status!=='completed').length);
 readonly completedCount=computed(()=>this.visits().filter(v=>v.status==='completed').length);
 readonly initials=computed(()=>{const p=this.patient();return p?((p.givenName?.[0]??'')+(p.familyName?.[0]??'')).toUpperCase():'P';});
 readonly ageLabel=computed(()=>this.patient()?.dateOfBirth?this.flow.calcAge(this.patient()!.dateOfBirth!):'Not recorded');
 ngOnInit():void{this.route.paramMap.subscribe(params=>{const id=params.get('patientId');if(id)this.load(id);});}
 private load(id:string):void{
  this.loading.set(true);this.visitsLoading.set(true);this.error.set('');this.visitsError.set('');
  this.patientsApi.get(id).subscribe({next:r=>this.patient.set(r.data),error:e=>this.error.set(this.apiErrors.normalize(e).message),complete:()=>this.loading.set(false)});
  this.visitsApi.byPatient(id).subscribe({next:r=>this.visits.set(r.data?.items??[]),error:e=>this.visitsError.set(this.apiErrors.normalize(e).message),complete:()=>this.visitsLoading.set(false)});
 }
 newVisit():void{const p=this.patient();if(p)this.router.navigate(['/dashboard/registration'],{queryParams:{patientId:p.id,newVisit:'true'}});}
 editPatient():void{const p=this.patient();if(p)this.router.navigate(['/dashboard/registration'],{queryParams:{patientId:p.id,edit:'true'}});}
 resumeVisit(v:VisitDto):void{
  const p=this.patient();if(!p||v.status!=='registered')return;
  this.flow.registerPatient({patientCode:p.patientCode,version:p.version,firstName:p.givenName,lastName:p.familyName,dob:p.dateOfBirth??'',ageYears:this.flow.calcAge(p.dateOfBirth??''),gender:p.administrativeSex??'unknown',bloodGroup:p.bloodGroup??'Unknown',mobile:p.mobile??'',email:p.email??'',address:p.address??'',refDoctor:v.referringDoctor??'',visitType:v.visitType,fasting:v.fastingStatus??'Unknown',collection:v.collectionMethod,clinicalNotes:v.clinicalNotes??'',medications:v.medications??'',collectionAddress:v.collectionAddress??'',collectionDate:v.collectionDate??'',collectionTime:v.collectionTime??'',collectionInstructions:v.collectionInstructions??''},p.id,v.id);
  this.router.navigate(['/dashboard/test-order']);
 }
 statusLabel(s:VisitDto['status']):string{return s==='in-lab'?'In Lab':s.charAt(0).toUpperCase()+s.slice(1);}
 viewHistory():void{this.router.navigate(['/dashboard/history'],{queryParams:{patientId:this.patient()?.id}});}
 viewReports():void{this.router.navigate(['/dashboard/reports'],{queryParams:{patientId:this.patient()?.id}});}
 viewReport(v:VisitDto):void{this.router.navigate(['/dashboard/reports'],{queryParams:{patientId:this.patient()?.id,visitId:v.id}});}
}

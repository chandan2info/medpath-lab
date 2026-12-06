package com.medpath.lis.report.repository.infrastructure.excel;

import com.medpath.lis.common.storage.ExcelWorkbookWriter;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.exception.BusinessConflictException;
import com.medpath.lis.common.exception.BusinessValidationException;
import com.medpath.lis.common.exception.LocalStorageException;
import com.medpath.lis.common.storage.PdfArtifactWriter;
import com.medpath.lis.report.constants.ReportConstants;
import com.medpath.lis.report.domain.model.LabReport;
import com.medpath.lis.report.domain.model.ReportDelivery;
import com.medpath.lis.report.repository.ReportRepository;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenAction;
import com.medpath.lis.specimen.repository.SpecimenRepository;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.order.repository.OrderRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Repository;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneId;
import com.medpath.lis.common.util.BusinessIdGenerator;
import java.time.format.TextStyle;
import java.util.*;

@Repository
public class ExcelReportRepository implements ReportRepository {
    private static final String[] REPORT_HEADERS={"id","reportNumber","version","resultSetId","status","contentHash","createdAt","pdfPath","templateVersion"};
    private static final String[] DELIVERY_HEADERS={"deliveryId","reportId","version","channel","recipientRef","status","dispatchedAt","dispatchedBy","idempotencyKey"};
    private static final String[] EVENT_HEADERS={"idempotencyKey","reportId","action","payloadHash","createdAt"};
    private final Path workbookPath;
    private final Path dataRoot;
    private final ResultService results;
    private final SpecimenRepository specimens;
    private final PatientRepository patients;
    private final OrderRepository orders;
    private final PdfReportRenderer renderer=new PdfReportRenderer();

    public ExcelReportRepository(StorageProperties storage, ResultService results, SpecimenRepository specimens) {
        this(storage, results, specimens, null, null);
    }

    public ExcelReportRepository(StorageProperties storage, ResultService results, SpecimenRepository specimens, PatientRepository patients) {
        this(storage, results, specimens, patients, null);
    }

    @Autowired
    public ExcelReportRepository(StorageProperties storage, ResultService results, SpecimenRepository specimens,
                                 PatientRepository patients, OrderRepository orders) {
        this.dataRoot=storage.getRoot().toAbsolutePath().normalize();
        this.workbookPath=storage.resolve(StorageConstants.DATA_DIRECTORY,ReportConstants.WORKBOOK_FILE_NAME);
        this.results=results; this.specimens=specimens; this.patients=patients; this.orders=orders;
    }

    public synchronized List<LabReport> list(String status,String query){
        String q=clean(query).toLowerCase(Locale.ROOT);
        Map<String,LabReport> latest=new LinkedHashMap<>();
        read().reports().stream().sorted(Comparator.comparing(LabReport::createdAt)).forEach(r->latest.put(r.id(),r));
        return latest.values().stream().filter(r->status==null||status.isBlank()||r.status().equalsIgnoreCase(status))
                .filter(r->q.isBlank()||r.id().toLowerCase(Locale.ROOT).contains(q)||r.reportNumber().toLowerCase(Locale.ROOT).contains(q)||r.resultSetId().toLowerCase(Locale.ROOT).contains(q))
                .sorted(Comparator.comparing(LabReport::createdAt).reversed()).toList();
    }
    public synchronized Optional<LabReport> find(String id){
        return read().reports().stream().filter(r->r.id().equals(id)).max(Comparator.comparingInt(LabReport::version));
    }
    public synchronized Optional<LabReport> findVersion(String id,int version){
        return read().reports().stream().filter(r->r.id().equals(id)&&r.version()==version).findFirst();
    }
    public synchronized LabReport generate(String resultSetId,String templateVersion,String key,String actor,String correctionReason){
        WorkbookData data=read();
        String action=correctionReason==null||correctionReason.isBlank()?"generate":"correct";
        Event replay=replay(data,key,resultSetId,action,templateVersion+"|"+clean(correctionReason));
        if(replay!=null){ LabReport existing=find(replay.reportId()).orElseThrow(); syncSpecimen(existing.resultSetId(), SpecimenAction.REPORT_GENERATED, "report-generated:"+existing.id()+":v"+existing.version()); return existing; }
        LabResultSet result=results.review(resultSetId);
        if(!"approved".equals(result.status()))throw new BusinessValidationException("A report can only be generated from an approved result set.");
        Specimen specimen=specimens.findById(result.specimenId()).orElseThrow(()->new BusinessValidationException("The specimen linked to this result no longer exists."));
        LabReport previous=data.reports().stream().filter(r->r.resultSetId().equals(resultSetId))
                .max(Comparator.comparingInt(LabReport::version)).orElse(null);
        if(previous!=null&&action.equals("generate")){ syncSpecimen(result.specimenId(), SpecimenAction.REPORT_GENERATED, "report-generated:"+previous.id()+":v"+previous.version()); return previous; }
        String reportId=previous==null?BusinessIdGenerator.next(ReportConstants.REPORT_NUMBER_PREFIX,
                data.reports().stream().map(LabReport::id).toList()):previous.id();
        String reportNumber=previous==null?reportId:previous.reportNumber();
        int version=previous==null?1:previous.version()+1;
        String now=Instant.now().toString();
        String patientCode = patients == null ? "Not available" : patients.findById(specimen.patientId()).map(Patient::patientCode).orElse("Not available");
        String orderCode = orders == null ? "Not available" : orders.findById(specimen.orderId()).map(order -> order.orderCode()).orElse("Not available");
        byte[] pdf=renderer.render(reportNumber,version,specimen,result,correctionReason,patientCode,orderCode);
        String hash=sha256(pdf);
        YearMonth period=YearMonth.from(Instant.parse(now).atZone(ZoneId.systemDefault()));
        String month=period.getMonth().getDisplayName(TextStyle.FULL,Locale.ENGLISH);
        Path folder=dataRoot.resolve(ReportConstants.REPORT_DIRECTORY).resolve(String.valueOf(period.getYear())).resolve(month);
        Path pdfPath=folder.resolve(reportNumber+"-v"+version+".pdf");
        try {
            Files.createDirectories(folder);
            PdfArtifactWriter.write(pdfPath, pdf);
        } catch (Exception exception) {
            throw new LocalStorageException("Unable to archive the generated PDF report.", exception);
        }
        List<LabReport> reports=new ArrayList<>(data.reports());
        if(previous!=null){
            reports.removeIf(r->r.id().equals(previous.id())&&r.version()==previous.version());
            reports.add(new LabReport(previous.id(),previous.reportNumber(),previous.version(),previous.resultSetId(),
                    ReportConstants.SUPERSEDED,previous.contentHash(),previous.createdAt(),previous.pdfPath(),previous.templateVersion()));
        }
        LabReport created=new LabReport(reportId,reportNumber,version,resultSetId,ReportConstants.GENERATED,hash,now,pdfPath.toString(),clean(templateVersion));
        reports.add(created);
        List<Event> events=new ArrayList<>(data.events());events.add(new Event(key,reportId,action,sha256((templateVersion+"|"+clean(correctionReason)).getBytes(java.nio.charset.StandardCharsets.UTF_8)),now));
        write(new WorkbookData(reports,data.deliveries(),events));
        syncSpecimen(result.specimenId(), SpecimenAction.REPORT_GENERATED, "report-generated:"+created.id()+":v"+created.version());
        return created;
    }
    public synchronized byte[] content(String id,int version){
        LabReport report=findVersion(id,version).orElseThrow(()->new com.medpath.lis.common.exception.ResourceNotFoundException("The report version does not exist."));
        try{return Files.readAllBytes(Path.of(report.pdfPath()));}
        catch(Exception ex){throw new LocalStorageException("The archived PDF report is unavailable.",ex);}
    }
    public synchronized ReportDelivery dispatch(String id,int version,String channel,String recipient,String key,String actor){
        WorkbookData data=read();
        Event replay=replay(data,key,id,"dispatch",version+"|"+channel+"|"+clean(recipient));
        if(replay!=null){ ReportDelivery existing=data.deliveries().stream().filter(d->d.idempotencyKey().equals(key)).findFirst().orElseThrow(); LabReport replayed=find(id).orElseThrow(); syncSpecimen(replayed.resultSetId(), SpecimenAction.DISPATCHED, "report-dispatched:"+id+":v"+version); return existing; }
        LabReport report=findVersion(id,version).orElseThrow(()->new com.medpath.lis.common.exception.ResourceNotFoundException("The report version does not exist."));
        if(!Set.of("portal","email","sms","print").contains(channel))throw new BusinessValidationException("Unsupported report delivery channel.");
        if(ReportConstants.SUPERSEDED.equals(report.status()))throw new BusinessConflictException("A superseded report revision cannot be dispatched.");
        if(!Files.exists(Path.of(report.pdfPath())))throw new LocalStorageException("The PDF report must exist before dispatch.",new java.io.IOException("Missing report file."));
        String now=Instant.now().toString();
        ReportDelivery delivery=new ReportDelivery(UUID.randomUUID().toString(),id,version,channel,clean(recipient),"dispatched",now,actor,key);
        List<ReportDelivery> deliveries=new ArrayList<>(data.deliveries());deliveries.add(delivery);
        List<LabReport> reports=new ArrayList<>(data.reports());
        reports.removeIf(r->r.id().equals(id)&&r.version()==version);
        reports.add(new LabReport(report.id(),report.reportNumber(),report.version(),report.resultSetId(),ReportConstants.FINALIZED,
                report.contentHash(),report.createdAt(),report.pdfPath(),report.templateVersion()));
        List<Event> events=new ArrayList<>(data.events());events.add(new Event(key,id,"dispatch",sha256((version+"|"+channel+"|"+clean(recipient)).getBytes(java.nio.charset.StandardCharsets.UTF_8)),now));
        write(new WorkbookData(reports,deliveries,events));
        LabReport dispatchedReport = find(id).orElse(report);
        syncSpecimen(dispatchedReport.resultSetId(), SpecimenAction.DISPATCHED, "report-dispatched:"+id+":v"+version);
        return delivery;
    }
    private void syncSpecimen(String resultSetId, SpecimenAction action, String key){
        LabResultSet result = results.review(resultSetId);
        Specimen specimen = specimens.findById(result.specimenId()).orElseThrow(() -> new BusinessValidationException("The specimen linked to this report no longer exists."));
        if (specimen.status().equals(action == SpecimenAction.REPORT_GENERATED ? "report_generated" : "dispatched")) return;
        specimens.transition(specimen.id(), action.value(), specimen.version(), key, "");
    }
    private Event replay(WorkbookData data,String key,String subjectId,String action,String payload){
        if(key==null||key.isBlank())throw new BusinessValidationException("Idempotency-Key is required.");
        for(Event event:data.events())if(event.key().equals(key)){
            boolean sameSubject;
            if(action.equals("dispatch")) sameSubject=event.reportId().equals(subjectId);
            else sameSubject=data.reports().stream().anyMatch(r->r.id().equals(event.reportId())&&r.resultSetId().equals(subjectId));
            if(!sameSubject||!event.action().equals(action)||!event.payloadHash().equals(sha256(payload.getBytes(java.nio.charset.StandardCharsets.UTF_8))))
                throw new BusinessConflictException("Idempotency key was reused with a different report request.");
            return event;
        }
        return null;
    }
    private String sha256(byte[] bytes){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}
        catch(Exception ex){throw new IllegalStateException("Unable to calculate report checksum.",ex);}
    }
    private String clean(String value){return value==null?"":value.trim();}
    private WorkbookData read(){
        if(!Files.exists(workbookPath))return new WorkbookData(List.of(),List.of(),List.of());
        try(InputStream in=Files.newInputStream(workbookPath);Workbook wb=new XSSFWorkbook(in)){
            List<LabReport> reports=new ArrayList<>();Sheet rs=wb.getSheet(ReportConstants.REPORT_SHEET);
            if(rs!=null)for(int i=1;i<=rs.getLastRowNum();i++){Row r=rs.getRow(i);if(r!=null)reports.add(new LabReport(cell(r,0),cell(r,1),integer(r,2),cell(r,3),cell(r,4),cell(r,5),cell(r,6),cell(r,7),cell(r,8)));}
            List<ReportDelivery> deliveries=new ArrayList<>();Sheet ds=wb.getSheet(ReportConstants.DELIVERY_SHEET);
            if(ds!=null)for(int i=1;i<=ds.getLastRowNum();i++){Row r=ds.getRow(i);if(r!=null)deliveries.add(new ReportDelivery(cell(r,0),cell(r,1),integer(r,2),cell(r,3),cell(r,4),cell(r,5),cell(r,6),cell(r,7),cell(r,8)));}
            List<Event> events=new ArrayList<>();Sheet es=wb.getSheet(ReportConstants.EVENT_SHEET);
            if(es!=null)for(int i=1;i<=es.getLastRowNum();i++){Row r=es.getRow(i);if(r!=null)events.add(new Event(cell(r,0),cell(r,1),cell(r,2),cell(r,3),cell(r,4)));}
            return new WorkbookData(reports,deliveries,events);
        }catch(Exception ex){throw new LocalStorageException("Unable to read report register workbook.",ex);}
    }
    private void write(WorkbookData data){
        try {
            ExcelWorkbookWriter.write(workbookPath, output -> {
                try (Workbook workbook = new XSSFWorkbook()) {
                    Sheet reportsSheet = workbook.createSheet(ReportConstants.REPORT_SHEET);
                    header(reportsSheet, REPORT_HEADERS);
                    int row = 1;
                    for (LabReport report : data.reports()) {
                        cells(reportsSheet.createRow(row++), new String[]{report.id(), report.reportNumber(),
                                String.valueOf(report.version()), report.resultSetId(), report.status(),
                                report.contentHash(), report.createdAt(), report.pdfPath(), report.templateVersion()});
                    }
                    Sheet deliveriesSheet = workbook.createSheet(ReportConstants.DELIVERY_SHEET);
                    header(deliveriesSheet, DELIVERY_HEADERS);
                    row = 1;
                    for (ReportDelivery delivery : data.deliveries()) {
                        cells(deliveriesSheet.createRow(row++), new String[]{delivery.deliveryId(), delivery.reportId(),
                                String.valueOf(delivery.version()), delivery.channel(), delivery.recipientRef(),
                                delivery.status(), delivery.dispatchedAt(), delivery.dispatchedBy(), delivery.idempotencyKey()});
                    }
                    Sheet eventsSheet = workbook.createSheet(ReportConstants.EVENT_SHEET);
                    header(eventsSheet, EVENT_HEADERS);
                    row = 1;
                    for (Event event : data.events()) {
                        cells(eventsSheet.createRow(row++), new String[]{event.key(), event.reportId(), event.action(),
                                event.payloadHash(), event.createdAt()});
                    }
                    workbook.write(output);
                }
            });
        } catch (Exception exception) {
            throw new com.medpath.lis.common.exception.LocalStorageException("Unable to save report register workbook.", exception);
        }
    }
    private void header(Sheet s,String[] h){cells(s.createRow(0),h);}
    private void cells(Row r,String[] values){for(int i=0;i<values.length;i++)r.createCell(i,CellType.STRING).setCellValue(values[i]==null?"":values[i]);}
    private String cell(Row r,int i){Cell c=r.getCell(i);return c==null?"":c.toString();}
    private int integer(Row r,int i){try{return Integer.parseInt(cell(r,i));}catch(Exception ex){return 0;}}
    private record Event(String key,String reportId,String action,String payloadHash,String createdAt){}
    private record WorkbookData(List<LabReport> reports,List<ReportDelivery> deliveries,List<Event> events){}
}

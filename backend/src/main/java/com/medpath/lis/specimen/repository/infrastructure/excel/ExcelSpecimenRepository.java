package com.medpath.lis.specimen.repository.infrastructure.excel;

import com.medpath.lis.common.storage.ExcelWorkbookWriter;
import com.medpath.lis.specimen.domain.model.SpecimenAction;
import com.medpath.lis.specimen.domain.model.SpecimenStatus;

import com.medpath.lis.common.constants.StorageConstants;

import com.medpath.lis.common.util.BusinessIdGenerator;
import com.medpath.lis.specimen.constants.SpecimenConstants;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.repository.BillingRepository;
import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.catalog.repository.TestCatalogRepository;
import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.repository.OrderRepository;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenEvent;
import com.medpath.lis.specimen.domain.model.SpecimenGroup;
import com.medpath.lis.specimen.domain.model.SpecimenCollection;
import com.medpath.lis.specimen.domain.model.ChecklistCompletion;
import com.medpath.lis.specimen.domain.model.CollectionPlan;
import com.medpath.lis.specimen.domain.model.CollectionRequirement;
import com.medpath.lis.specimen.domain.model.SpecimenLabel;
import com.medpath.lis.specimen.repository.SpecimenRepository;
import com.medpath.lis.settings.service.MinimumCollectionPaymentCalculator;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import com.medpath.lis.common.config.StorageProperties;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;

@Repository
public class ExcelSpecimenRepository implements SpecimenRepository {
    private static final String[] SAMPLE_HEADERS={"id","accessionNumber","barcode","orderId","patientId","patientName",
            "testIds","priority","status","collectedAt","statusChangedAt","collector","fastingStatus","collectionSite",
            "notes","checklistJson","groupsJson","version","labelVersion"};
    private static final String[] EVENT_HEADERS={"id","sampleId","type","occurredAt","actorId","reason","idempotencyKey","labelVersion"};
    private static final Set<String> REQUIRED_CHECKLIST=SpecimenConstants.REQUIRED_CHECKLIST;
    private final Path workbookPath;
    private final OrderRepository orders;
    private final TestCatalogRepository catalog;
    private final PatientRepository patients;
    private final BillingRepository billing;
    private final MinimumCollectionPaymentCalculator paymentCalculator;
    private final ObjectMapper mapper=new ObjectMapper();

    @Autowired
    public ExcelSpecimenRepository(StorageProperties storage, OrderRepository orders,
            TestCatalogRepository catalog, PatientRepository patients, BillingRepository billing,
            MinimumCollectionPaymentCalculator paymentCalculator) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, SpecimenConstants.WORKBOOK_FILE_NAME);
        this.orders = orders;
        this.catalog = catalog;
        this.patients = patients;
        this.billing = billing;
        this.paymentCalculator = paymentCalculator;
    }

    /** Backwards-compatible test constructor retaining the original ₹100 default policy. */
    public ExcelSpecimenRepository(StorageProperties storage, OrderRepository orders,
            TestCatalogRepository catalog, PatientRepository patients, BillingRepository billing) {
        this(storage, orders, catalog, patients, billing,
                invoiceTotal -> Math.min(SpecimenConstants.MINIMUM_COLLECTION_PAYMENT_PAISE, invoiceTotal));
    }

    public ExcelSpecimenRepository(String root, OrderRepository orders, TestCatalogRepository catalog,
            PatientRepository patients, BillingRepository billing) {
        this(new StorageProperties(root), orders, catalog, patients, billing);
    }

    public synchronized CollectionPlan collectionPlan(String orderId){
        LabOrder order=orders.findById(orderId).orElseThrow(UnknownOrderException::new);
        List<CollectionRequirement> requirements=order.testIds().stream().map(id->{
            TestDefinition test=catalog.findById(id).orElseThrow(()->new UnknownTestException(id));
            return new CollectionRequirement(test.id(),test.sampleType(),test.tubeType(),
                    List.copyOf(SpecimenConstants.REQUIRED_CHECKLIST_ITEMS));
        }).toList();
        return new CollectionPlan(order.id(),requirements);
    }

    public synchronized List<Specimen> collect(SpecimenCollection request,String idempotencyKey){
        if(idempotencyKey==null||idempotencyKey.isBlank())throw new InvalidSpecimenTransitionException("Idempotency-Key is required.");
        WorkbookData data=readWorkbook();
        Optional<List<String>> duplicate=data.events().stream().filter(row->row.get(6).equals(idempotencyKey)).findFirst();
        if(duplicate.isPresent()){
            List<String> event=duplicate.get();
            if(!event.get(2).equals(SpecimenAction.COLLECTED.value()))throw new InvalidSpecimenTransitionException("Idempotency key was already used for another specimen action.");
            List<String> prior=data.samples().stream().filter(row->row.get(0).equals(event.get(1))).findFirst()
                    .orElseThrow(SpecimenNotFoundException::new);
            Set<String> retriedChecklist=new HashSet<>();
            request.checklist().stream().filter(ChecklistCompletion::completed).map(ChecklistCompletion::item).forEach(retriedChecklist::add);
            if(!prior.get(3).equals(request.orderId()) || !prior.get(9).equals(request.collectedAt()) ||
                    !prior.get(11).equals(clean(request.collectorName())) || !prior.get(12).equals(clean(request.fastingStatus())) ||
                    !prior.get(13).equals(clean(request.collectionSite())) || !prior.get(14).equals(clean(request.notes())) ||
                    !new HashSet<>(readJson(prior.get(15),new TypeReference<List<String>>(){})).equals(retriedChecklist))
                throw new InvalidSpecimenTransitionException("Idempotency key was reused with different collection details.");
            return List.of(toDomain(prior));
        }
        LabOrder order=orders.findById(request.orderId()).orElseThrow(UnknownOrderException::new);
        Invoice invoice=billing.findByOrderId(order.id()).orElseThrow(PaymentRequiredException::new);
        long minimum = paymentCalculator.minimumPaymentPaise(invoice.totalPaise());
        if (invoice.totalPaise() <= 0 || invoice.paidPaise() < minimum) throw new PaymentRequiredException();
        Set<String> completed=new HashSet<>();
        request.checklist().stream().filter(ChecklistCompletion::completed).map(ChecklistCompletion::item).forEach(completed::add);
        if(!completed.containsAll(REQUIRED_CHECKLIST))throw new InvalidSpecimenTransitionException("Complete all required collection checklist items before saving.");
        Instant collectedAt;
        try{collectedAt=Instant.parse(request.collectedAt());}
        catch(RuntimeException ex){throw new InvalidSpecimenTransitionException("collectedAt must be a valid ISO-8601 timestamp.");}
        Patient patient=patients.findById(order.patientId()).orElseThrow(UnknownPatientException::new);
        List<SpecimenGroup> groups=buildGroups(order.testIds());
        String id=UUID.randomUUID().toString();
        String accession=BusinessIdGenerator.next(SpecimenConstants.ACCESSION_NUMBER_PREFIX,
                data.samples().stream().map(row->row.get(1)).toList());
        String barcode="MP"+UUID.randomUUID().toString().replace("-","").substring(0,12).toUpperCase(Locale.ROOT);
        String timestamp=collectedAt.toString();
        List<String> checklist=REQUIRED_CHECKLIST.stream().sorted().toList();
        List<String> row=new ArrayList<>(List.of(id,accession,barcode,order.id(),order.patientId(),
                (patient.givenName()+" "+patient.familyName()).trim(),String.join(",",order.testIds()),order.priority(),
                SpecimenStatus.COLLECTED.value(),timestamp,timestamp,clean(request.collectorName()),clean(request.fastingStatus()),
                clean(request.collectionSite()),clean(request.notes()),writeJson(checklist),writeJson(groups),"1","1"));
        data.samples().add(row);
        data.events().add(event(id,SpecimenAction.COLLECTED.value(),timestamp,"",idempotencyKey,1));
        writeWorkbook(data);
        return List.of(toDomain(row));
    }

    public synchronized List<Specimen> queue(String status,String priority,String query){
        String q=clean(query).toLowerCase(Locale.ROOT);
        return readWorkbook().samples().stream().map(this::toDomain)
                .filter(sample->status==null||status.isBlank()||sample.status().equalsIgnoreCase(status))
                .filter(sample->priority==null||priority.isBlank()||sample.priority().equalsIgnoreCase(priority))
                .filter(sample->q.isBlank()||sample.patientName().toLowerCase(Locale.ROOT).contains(q)||
                        sample.patientId().toLowerCase(Locale.ROOT).contains(q)||sample.accessionNumber().toLowerCase(Locale.ROOT).contains(q)||
                        sample.testIds().stream().anyMatch(test->test.toLowerCase(Locale.ROOT).contains(q)))
                .sorted(Comparator.comparing(Specimen::collectedAt).reversed()).toList();
    }

    public synchronized Optional<Specimen> findById(String id){
        return readWorkbook().samples().stream().filter(row->row.get(0).equals(id)||row.get(1).equalsIgnoreCase(id))
                .map(this::toDomain).findFirst();
    }

    public synchronized Specimen transition(String id,String action,long expectedVersion,String idempotencyKey,String reason){
        if(idempotencyKey==null||idempotencyKey.isBlank())throw new InvalidSpecimenTransitionException("Idempotency-Key is required.");
        WorkbookData data=readWorkbook();
        Optional<List<String>> duplicate=data.events().stream().filter(row->row.get(6).equals(idempotencyKey)).findFirst();
        if(duplicate.isPresent()){
            List<String> event=duplicate.get();
            if(!event.get(1).equals(id)||!event.get(2).equals(action)||!event.get(5).equals(clean(reason)))
                throw new InvalidSpecimenTransitionException("Idempotency key was reused for different specimen action details.");
            return data.samples().stream().filter(row->row.get(0).equals(id)).findFirst().map(this::toDomain).orElseThrow(SpecimenNotFoundException::new);
        }
        List<String> row=data.samples().stream().filter(value->value.get(0).equals(id)||value.get(1).equalsIgnoreCase(id))
                .findFirst().orElseThrow(SpecimenNotFoundException::new);
        long version=Long.parseLong(row.get(17));
        if(version!=expectedVersion)throw new StaleSpecimenVersionException();
        String current=row.get(8);
        SpecimenAction specimenAction=SpecimenAction.fromValue(action);
        String next=switch(specimenAction){
            case RECEIVE->{if(!current.equals(SpecimenStatus.COLLECTED.value()))throw invalid(current,action);yield SpecimenStatus.RECEIVED.value();}
            case START_PROCESSING->{if(!current.equals(SpecimenStatus.RECEIVED.value()))throw invalid(current,action);yield SpecimenStatus.PROCESSING.value();}
            case RESULTS_ENTERED->{if(!Set.of(SpecimenStatus.PROCESSING.value(),SpecimenStatus.CORRECTION_REQUIRED.value()).contains(current))throw invalid(current,action);yield SpecimenStatus.RESULTS_ENTERED.value();}
            case RETURN_FOR_CORRECTION->{if(!Set.of(SpecimenStatus.RESULTS_ENTERED.value(),SpecimenStatus.REPORT_GENERATED.value(),SpecimenStatus.DISPATCHED.value()).contains(current))throw invalid(current,action);yield SpecimenStatus.CORRECTION_REQUIRED.value();}
            case REPORT_GENERATED->{if(!Set.of(SpecimenStatus.PROCESSING.value(),SpecimenStatus.RESULTS_ENTERED.value(),SpecimenStatus.REPORT_GENERATED.value(),SpecimenStatus.DISPATCHED.value()).contains(current))throw invalid(current,action);yield SpecimenStatus.REPORT_GENERATED.value();}
            case DISPATCHED->{if(!Set.of(SpecimenStatus.REPORT_GENERATED.value(),SpecimenStatus.DISPATCHED.value()).contains(current))throw invalid(current,action);yield SpecimenStatus.DISPATCHED.value();}
            case REJECT->{if(!SpecimenConstants.REJECTABLE_STATUSES.contains(current))throw invalid(current,action);if(clean(reason).isBlank())throw new InvalidSpecimenTransitionException("A rejection reason is required.");yield SpecimenStatus.REJECTED.value();}
            case RECOLLECT->{if(!current.equals(SpecimenStatus.REJECTED.value()))throw invalid(current,action);yield SpecimenStatus.COLLECTED.value();}
            default->throw new InvalidSpecimenTransitionException("Unsupported specimen action.");
        };
        String now=Instant.now().toString();
        row.set(8,next);row.set(10,now);row.set(17,Long.toString(version+1));
        data.events().add(event(row.get(0),action,now,reason,idempotencyKey,Integer.parseInt(row.get(18))));
        writeWorkbook(data);
        return toDomain(row);
    }

    public synchronized List<SpecimenEvent> events(String id){
        if(findById(id).isEmpty())throw new SpecimenNotFoundException();
        return readWorkbook().events().stream().filter(row->row.get(1).equals(id))
                .map(row->new SpecimenEvent(row.get(0),row.get(2),row.get(3),row.get(4),row.get(5))).toList();
    }

    public synchronized SpecimenLabel label(String id){
        List<String> row=findSampleRow(id);
        int version=Integer.parseInt(row.get(18));
        return new SpecimenLabel(row.get(2),version,Map.of("accessionNumber",row.get(1),"patientName",row.get(5),
                "patientId",patients.findById(row.get(4)).map(Patient::patientCode).orElse(""),"collectedAt",row.get(9),"barcode",row.get(2)));
    }

    public synchronized SpecimenLabel reprintLabel(String id,int labelVersion,String reason,String idempotencyKey){
        WorkbookData data=readWorkbook();
        List<String> row=data.samples().stream().filter(value->value.get(0).equals(id)||value.get(1).equalsIgnoreCase(id))
                .findFirst().orElseThrow(SpecimenNotFoundException::new);
        if(clean(reason).isBlank())throw new InvalidSpecimenTransitionException("A label reprint reason is required.");
        int current=Integer.parseInt(row.get(18));
        if(idempotencyKey==null||idempotencyKey.isBlank())throw new InvalidSpecimenTransitionException("Idempotency-Key is required.");
        Optional<List<String>> duplicate=data.events().stream().filter(event->event.get(6).equals(idempotencyKey)).findFirst();
        if(duplicate.isPresent()) {
            List<String> prior=duplicate.get();
            if(!prior.get(1).equals(id)||!prior.get(2).equals(SpecimenAction.LABEL_REPRINTED.value())||!prior.get(5).equals(clean(reason)))
                throw new InvalidSpecimenTransitionException("Idempotency key was reused for a different label reprint.");
            return labelAtVersion(row, Integer.parseInt(prior.get(7)));
        }
        if(labelVersion!=current)throw new StaleSpecimenVersionException();
        int next=current+1;row.set(18,Integer.toString(next));
        String reprintId=UUID.randomUUID().toString(),now=Instant.now().toString();
        data.events().add(new ArrayList<>(List.of(reprintId,id,SpecimenAction.LABEL_REPRINTED.value(),now,"",clean(reason),idempotencyKey,Integer.toString(next))));
        writeWorkbook(data);
        return currentLabel(row);
    }

    private SpecimenLabel currentLabel(List<String> row){
        return labelAtVersion(row, Integer.parseInt(row.get(18)));
    }

    private SpecimenLabel labelAtVersion(List<String> row, int version){
        return new SpecimenLabel(row.get(2),version,Map.of(
                "accessionNumber",row.get(1),"patientName",row.get(5),"patientId",row.get(4),
                "collectedAt",row.get(9),"barcode",row.get(2)));
    }

    private List<SpecimenGroup> buildGroups(List<String> testIds){
        Map<String,List<String>> groupedTestIds=new LinkedHashMap<>();
        Map<String,TestDefinition> definitions=new LinkedHashMap<>();
        for(String id:testIds){
            TestDefinition test=catalog.findById(id).orElseThrow(()->new UnknownTestException(id));
            String key=test.tubeType()+"::"+test.sampleType();
            definitions.putIfAbsent(key,test);
            groupedTestIds.computeIfAbsent(key,ignored->new ArrayList<>()).add(id);
        }
        return groupedTestIds.entrySet().stream().map(entry->{
            TestDefinition test=definitions.get(entry.getKey());
            return new SpecimenGroup(test.sampleType(),test.tubeType(),entry.getValue());
        }).toList();
    }

    private List<String> findSampleRow(String id){
        return readWorkbook().samples().stream().filter(row->row.get(0).equals(id)||row.get(1).equalsIgnoreCase(id))
                .findFirst().orElseThrow(SpecimenNotFoundException::new);
    }
    private InvalidSpecimenTransitionException invalid(String current,String action){
        return new InvalidSpecimenTransitionException("Cannot "+action+" a specimen while it is "+current+".");
    }
    private List<String> event(String sampleId,String type,String timestamp,String reason,String idempotencyKey,int labelVersion){
        return new ArrayList<>(List.of(UUID.randomUUID().toString(),sampleId,type,timestamp,"",clean(reason),idempotencyKey,Integer.toString(labelVersion)));
    }
    private Specimen toDomain(List<String> row){
        return new Specimen(row.get(0),row.get(1),row.get(2),row.get(3),row.get(4),row.get(5),
                row.get(6).isBlank()?List.of():List.of(row.get(6).split(",")),row.get(7),row.get(8),row.get(9),row.get(10),
                row.get(11),row.get(12),row.get(13),row.get(14),readJson(row.get(15),new TypeReference<List<String>>(){}),
                readJson(row.get(16),new TypeReference<List<SpecimenGroup>>(){}),Long.parseLong(row.get(17)),Integer.parseInt(row.get(18)));
    }
    private <T>T readJson(String value,TypeReference<T> type){
        try{return mapper.readValue(value,type);}catch(Exception ex){throw new SpecimenWorkbookException("Unable to parse specimen workbook data.",ex);}
    }
    private String writeJson(Object value){
        try{return mapper.writeValueAsString(value);}catch(Exception ex){throw new SpecimenWorkbookException("Unable to serialize specimen workbook data.",ex);}
    }

    private WorkbookData readWorkbook(){
        if(!Files.exists(workbookPath))return new WorkbookData(new ArrayList<>(),new ArrayList<>());
        try(InputStream in=Files.newInputStream(workbookPath);Workbook workbook=new XSSFWorkbook(in)){
            return new WorkbookData(readSheet(workbook.getSheet(SpecimenConstants.SAMPLE_SHEET_NAME),SAMPLE_HEADERS.length),
                    readSheet(workbook.getSheet(SpecimenConstants.EVENT_SHEET_NAME),EVENT_HEADERS.length));
        }catch(Exception ex){throw new SpecimenWorkbookException("Unable to read specimen workbook.",ex);}
    }
    private List<List<String>> readSheet(Sheet sheet,int columns){
        List<List<String>> rows=new ArrayList<>();if(sheet==null)return rows;
        for(int i=1;i<=sheet.getLastRowNum();i++){Row row=sheet.getRow(i);if(row==null)continue;List<String> values=new ArrayList<>();for(int c=0;c<columns;c++)values.add(cellText(row.getCell(c)));if(!values.get(0).isBlank())rows.add(values);}
        return rows;
    }
    private void writeWorkbook(WorkbookData data){
        try {
            ExcelWorkbookWriter.write(workbookPath, output -> {
                try (Workbook workbook = new XSSFWorkbook()) {
                    writeSheet(workbook, SpecimenConstants.SAMPLE_SHEET_NAME, SAMPLE_HEADERS, data.samples());
                    writeSheet(workbook, SpecimenConstants.EVENT_SHEET_NAME, EVENT_HEADERS, data.events());
                    workbook.write(output);
                }
            });
        } catch (Exception exception) {
            throw new SpecimenWorkbookException("Unable to save specimen workbook.", exception);
        }
    }
    private void writeSheet(Workbook workbook,String name,String[] headers,List<List<String>> rows){
        Sheet sheet=workbook.createSheet(name);Row header=sheet.createRow(0);
        for(int c=0;c<headers.length;c++)header.createCell(c).setCellValue(headers[c]);
        int i=1;for(List<String> values:rows){Row row=sheet.createRow(i++);for(int c=0;c<headers.length;c++)row.createCell(c).setCellValue(c<values.size()?values.get(c):"");}
    }
    private String cellText(Cell cell){return cell==null?"":new DataFormatter().formatCellValue(cell).trim();}
    private String clean(String value){return value==null?"":value.trim();}
    private record WorkbookData(List<List<String>> samples,List<List<String>> events){}

    public static class UnknownOrderException extends com.medpath.lis.common.exception.ResourceNotFoundException{public UnknownOrderException(){super("The test order does not exist.");}}
    public static class UnknownPatientException extends com.medpath.lis.common.exception.ResourceNotFoundException{public UnknownPatientException(){super("The patient does not exist.");}}
    public static class PaymentRequiredException extends com.medpath.lis.common.exception.BusinessConflictException{public PaymentRequiredException(){super("Record the minimum required payment before collecting specimens.");}}
    public static class SpecimenNotFoundException extends com.medpath.lis.common.exception.ResourceNotFoundException{public SpecimenNotFoundException(){super("The specimen does not exist.");}}
    public static class UnknownTestException extends com.medpath.lis.common.exception.BusinessValidationException{public UnknownTestException(String id){super("Unknown or inactive test: "+id);}}
    public static class InvalidSpecimenTransitionException extends com.medpath.lis.common.exception.BusinessValidationException{public InvalidSpecimenTransitionException(String message){super(message);}}
    public static class StaleSpecimenVersionException extends com.medpath.lis.common.exception.BusinessConflictException{public StaleSpecimenVersionException(){super("The specimen has changed. Reload it before retrying.");}}
    public static class SpecimenWorkbookException extends com.medpath.lis.common.exception.LocalStorageException{public SpecimenWorkbookException(String message,Throwable cause){super(message,cause);}}
}

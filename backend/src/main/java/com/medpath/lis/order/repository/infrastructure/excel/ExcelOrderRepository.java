package com.medpath.lis.order.repository.infrastructure.excel;

import com.medpath.lis.order.domain.model.OrderPriority;

import com.medpath.lis.common.constants.StorageConstants;

import com.medpath.lis.common.constants.IdentifierFormatConstants;
import com.medpath.lis.order.constants.OrderConstants;

import com.medpath.lis.catalog.repository.TestCatalogRepository;
import com.medpath.lis.visit.repository.VisitRepository;

import com.medpath.lis.order.repository.OrderRepository;

import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.visit.domain.model.Visit;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import com.medpath.lis.common.config.StorageProperties;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.time.YearMonth;
import java.util.*;

@Repository
public class ExcelOrderRepository implements OrderRepository {
    private static final String[] HEADERS={"id","orderCode","visitId","patientId","testIds","priority","subtotalPaise","discountPaise","totalPaise","status","createdAt","version","idempotencyKey","cancelReason"};
    private final Path workbookPath;
    private final VisitRepository visits;
    private final TestCatalogRepository catalog;

    @Autowired
    public ExcelOrderRepository(StorageProperties storage, VisitRepository visits, TestCatalogRepository catalog) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, OrderConstants.WORKBOOK_FILE_NAME);
        this.visits = visits;
        this.catalog = catalog;
    }

    public ExcelOrderRepository(String root, VisitRepository visits, TestCatalogRepository catalog) {
        this(new StorageProperties(root), visits, catalog);
    }

    public synchronized LabOrder create(OrderPlacement request){ return create(request, UUID.randomUUID().toString()); }

    public synchronized LabOrder create(OrderPlacement request,String idempotencyKey){
        if(idempotencyKey==null||idempotencyKey.isBlank())throw new InvalidOrderException("Idempotency-Key is required.");
        Visit visit=visits.findById(request.visitId()).orElseThrow(()->new UnknownVisitException());
        List<String> ids=request.testIds().stream().map(String::trim).distinct().toList();
        if(ids.size()!=request.testIds().size()) throw new InvalidOrderException("Duplicate test IDs are not allowed.");
        List<TestDefinition> tests=ids.stream().map(id->catalog.findById(id)
                .orElseThrow(()->new UnknownTestException("Unknown or inactive test: "+id))).toList();
        long subtotal=tests.stream().mapToLong(TestDefinition::pricePaise).sum();
        if(request.discountPaise()>subtotal) throw new InvalidOrderException("Discount cannot exceed the order subtotal.");
        String priority=request.priority().trim().toLowerCase(Locale.ROOT);
        if(!OrderPriority.isSupported(priority)) throw new InvalidOrderException("Priority must be routine, urgent or stat.");
        long total=subtotal-request.discountPaise();
        List<List<String>> rows=readRows();
        String testIdValue=String.join(",",ids);
        Optional<List<String>> duplicate=rows.stream().filter(row->row.size()>12&&row.get(12).equals(idempotencyKey)).findFirst();
        if(duplicate.isPresent()){
            List<String> prior=duplicate.get();
            if(!prior.get(2).equals(visit.id())||!prior.get(4).equals(testIdValue)||
                    !prior.get(5).equals(priority)||!prior.get(7).equals(Long.toString(request.discountPaise())))
                throw new InvalidOrderException("Idempotency key was reused with different order details.");
            return toDomain(prior);
        }
        String prefix=OrderConstants.ORDER_CODE_PREFIX+YearMonth.now().format(IdentifierFormatConstants.YEAR_MONTH_FORMATTER);
        int sequence=rows.stream().map(row->row.get(1)).filter(code->code.startsWith(prefix))
                .mapToInt(code->{try{return Integer.parseInt(code.substring(code.lastIndexOf('-')+1));}catch(RuntimeException ex){return 0;}})
                .max().orElse(0)+1;
        String id=UUID.randomUUID().toString(),code=prefix+"-"+String.format(IdentifierFormatConstants.SEQUENCE_NUMBER_FORMAT,sequence),created=java.time.Instant.now().toString();
        LabOrder order=new LabOrder(id,code,visit.id(),visit.patientId(),ids,priority,subtotal,request.discountPaise(),total,"placed",created,1);
        rows.add(new ArrayList<>(List.of(id,code,visit.id(),visit.patientId(),String.join(",",ids),priority,
                Long.toString(subtotal),Long.toString(request.discountPaise()),Long.toString(total),"placed",created,"1",idempotencyKey,"")));
        writeRows(rows);
        return order;
    }


    public synchronized LabOrder createDraft(OrderPlacement request,String idempotencyKey){
        if(idempotencyKey==null||idempotencyKey.isBlank())throw new InvalidOrderException("Idempotency-Key is required.");
        Visit visit=visits.findById(request.visitId()).orElseThrow(()->new UnknownVisitException());
        List<String> ids=request.testIds().stream().map(String::trim).distinct().toList();
        if(ids.size()!=request.testIds().size()) throw new InvalidOrderException("Duplicate test IDs are not allowed.");
        List<TestDefinition> tests=ids.stream().map(id->catalog.findById(id)
                .orElseThrow(()->new UnknownTestException("Unknown or inactive test: "+id))).toList();
        long subtotal=tests.stream().mapToLong(TestDefinition::pricePaise).sum();
        if(request.discountPaise()>subtotal) throw new InvalidOrderException("Discount cannot exceed the order subtotal.");
        String priority=request.priority().trim().toLowerCase(Locale.ROOT);
        if(!OrderPriority.isSupported(priority)) throw new InvalidOrderException("Priority must be routine, urgent or stat.");
        long total=subtotal-request.discountPaise();
        List<List<String>> rows=readRows();
        String testIdValue=String.join(",",ids);
        Optional<List<String>> duplicate=rows.stream().filter(row->row.size()>12&&row.get(12).equals(idempotencyKey)).findFirst();
        if(duplicate.isPresent()){
            List<String> prior=duplicate.get();
            if(!prior.get(2).equals(visit.id())||!prior.get(4).equals(testIdValue)||
                    !prior.get(5).equals(priority)||!prior.get(7).equals(Long.toString(request.discountPaise())))
                throw new InvalidOrderException("Idempotency key was reused with different order details.");
            return toDomain(prior);
        }
        String prefix=OrderConstants.ORDER_CODE_PREFIX+YearMonth.now().format(IdentifierFormatConstants.YEAR_MONTH_FORMATTER);
        int sequence=rows.stream().map(row->row.get(1)).filter(code->code.startsWith(prefix))
                .mapToInt(code->{try{return Integer.parseInt(code.substring(code.lastIndexOf('-')+1));}catch(RuntimeException ex){return 0;}})
                .max().orElse(0)+1;
        String id=UUID.randomUUID().toString(),code=prefix+"-"+String.format(IdentifierFormatConstants.SEQUENCE_NUMBER_FORMAT,sequence),created=java.time.Instant.now().toString();
        LabOrder order=new LabOrder(id,code,visit.id(),visit.patientId(),ids,priority,subtotal,request.discountPaise(),total,"draft",created,1);
        rows.add(new ArrayList<>(List.of(id,code,visit.id(),visit.patientId(),String.join(",",ids),priority,
                Long.toString(subtotal),Long.toString(request.discountPaise()),Long.toString(total),"draft",created,"1",idempotencyKey,"")));
        writeRows(rows);
        return order;
    }


    public synchronized LabOrder updateDraft(String id, OrderPlacement request, long expectedVersion, String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new InvalidOrderException("Idempotency-Key is required.");
        List<List<String>> rows = readRows();
        for (List<String> row : rows) {
            if (!row.get(0).equals(id)) continue;
            if (row.get(12).equals(idempotencyKey)) {
                List<String> requestedIds = request.testIds().stream().map(String::trim).distinct().toList();
                String requestedPriority = request.priority().trim().toLowerCase(Locale.ROOT);
                if (!row.get(2).equals(request.visitId()) || !row.get(4).equals(String.join(",", requestedIds))
                        || !row.get(5).equals(requestedPriority)
                        || !row.get(7).equals(Long.toString(request.discountPaise())))
                    throw new InvalidOrderException("Idempotency key was reused with different draft details.");
                return toDomain(row);
            }
            if (!"draft".equals(row.get(9))) throw new InvalidOrderException("Only draft orders can be updated.");
            long version = Long.parseLong(row.get(11));
            if (version != expectedVersion) throw new InvalidOrderException("Order version conflict. Reload the draft and retry.");
            if (!row.get(2).equals(request.visitId())) throw new InvalidOrderException("A draft cannot be moved to another visit.");
            Visit visit = visits.findById(request.visitId()).orElseThrow(UnknownVisitException::new);
            List<String> ids = request.testIds().stream().map(String::trim).distinct().toList();
            if (ids.isEmpty() || ids.size() != request.testIds().size()) throw new InvalidOrderException("Select distinct tests before saving a draft.");
            List<TestDefinition> tests = ids.stream().map(testId -> catalog.findById(testId)
                    .orElseThrow(() -> new UnknownTestException("Unknown or inactive test: " + testId))).toList();
            long subtotal = tests.stream().mapToLong(TestDefinition::pricePaise).sum();
            if (request.discountPaise() > subtotal) throw new InvalidOrderException("Discount cannot exceed the order subtotal.");
            String priority = request.priority().trim().toLowerCase(Locale.ROOT);
            if (!OrderPriority.isSupported(priority)) throw new InvalidOrderException("Priority must be routine, urgent or stat.");
            row.set(3, visit.patientId()); row.set(4, String.join(",", ids)); row.set(5, priority);
            row.set(6, Long.toString(subtotal)); row.set(7, Long.toString(request.discountPaise()));
            row.set(8, Long.toString(subtotal - request.discountPaise())); row.set(10, java.time.Instant.now().toString());
            row.set(11, Long.toString(version + 1)); row.set(12, idempotencyKey);
            writeRows(rows);
            return toDomain(row);
        }
        throw new UnknownOrderException(id);
    }

    public synchronized LabOrder changeStatus(String id, String status, long expectedVersion, String idempotencyKey, String reason) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new InvalidOrderException("Idempotency-Key is required.");
        List<List<String>> rows = readRows();
        for (List<String> row : rows) {
            if (!row.get(0).equals(id)) continue;
            if (row.get(12).equals(idempotencyKey)) {
                if (!row.get(9).equals(status)) throw new InvalidOrderException("Idempotency key was reused for a different order transition.");
                return toDomain(row);
            }
            long version = Long.parseLong(row.get(11));
            if (version != expectedVersion) throw new InvalidOrderException("Order version conflict. Reload and retry.");
            String current = row.get(9);
            if (!"placed".equals(status) && !"cancelled".equals(status)) throw new InvalidOrderException("Unsupported order status transition.");
            if ("placed".equals(status) && !"draft".equals(current)) throw new InvalidOrderException("Only draft orders can be confirmed.");
            if ("cancelled".equals(status) && !("draft".equals(current) || "placed".equals(current))) throw new InvalidOrderException("This order cannot be cancelled in its current state.");
            row.set(9, status); row.set(10, java.time.Instant.now().toString());
            row.set(11, Long.toString(version + 1)); row.set(12, idempotencyKey);
            if ("cancelled".equals(status)) row.set(13, reason == null ? "" : reason.trim());
            writeRows(rows);
            return toDomain(row);
        }
        throw new UnknownOrderException(id);
    }

    public synchronized boolean deleteDraft(String id, long expectedVersion) {
        List<List<String>> rows = readRows();
        Optional<List<String>> target = rows.stream().filter(row -> row.get(0).equals(id)).findFirst();
        if (target.isEmpty()) throw new UnknownOrderException(id);
        List<String> row = target.get();
        if (!"draft".equals(row.get(9))) throw new InvalidOrderException("Only draft orders can be deleted.");
        if (Long.parseLong(row.get(11)) != expectedVersion) throw new InvalidOrderException("Order version conflict. Reload and retry.");
        rows.remove(row);
        writeRows(rows);
        return true;
    }

    public static class UnknownOrderException extends com.medpath.lis.common.exception.ResourceNotFoundException {
        public UnknownOrderException(String id) { super("Order not found: " + id); }
    }

    public synchronized List<LabOrder> findAllPlaced(){
        return readRows().stream().filter(row -> "placed".equals(row.get(9)))
                .map(this::toDomain).toList();
    }

    public synchronized List<LabOrder> findByVisitId(String visitId){
        return readRows().stream().filter(row->row.get(2).equals(visitId)).map(this::toDomain).toList();
    }

    public synchronized Optional<LabOrder> findById(String id){
        return readRows().stream().filter(row->row.get(0).equals(id)||row.get(1).equalsIgnoreCase(id))
                .map(this::toDomain).findFirst();
    }

    private List<List<String>> readRows(){
        if(!Files.exists(workbookPath))return new ArrayList<>();
        try(InputStream in=Files.newInputStream(workbookPath);Workbook workbook=new XSSFWorkbook(in)){
            Sheet sheet=workbook.getSheet(OrderConstants.WORKSHEET_NAME);if(sheet==null)return new ArrayList<>();
            List<List<String>> rows=new ArrayList<>();
            for(int i=1;i<=sheet.getLastRowNum();i++){Row row=sheet.getRow(i);if(row==null)continue;List<String> values=new ArrayList<>();for(int c=0;c<HEADERS.length;c++)values.add(cellText(row.getCell(c)));if(!values.get(0).isBlank())rows.add(values);}
            return rows;
        }catch(Exception ex){throw new OrderWorkbookException("Unable to read test-order workbook.",ex);}
    }

    private void writeRows(List<List<String>> rows){
        try{Files.createDirectories(workbookPath.getParent());Path temp=Files.createTempFile(workbookPath.getParent(),"orders-",".xlsx.tmp");
            try{try(Workbook workbook=new XSSFWorkbook();OutputStream out=Files.newOutputStream(temp)){Sheet sheet=workbook.createSheet(OrderConstants.WORKSHEET_NAME);Row header=sheet.createRow(0);for(int c=0;c<HEADERS.length;c++)header.createCell(c).setCellValue(HEADERS[c]);int i=1;for(List<String> values:rows){Row row=sheet.createRow(i++);for(int c=0;c<HEADERS.length;c++)row.createCell(c).setCellValue(values.get(c));}workbook.write(out);}
                try{Files.move(temp,workbookPath,StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);}catch(AtomicMoveNotSupportedException ex){Files.move(temp,workbookPath,StandardCopyOption.REPLACE_EXISTING);}
            }finally{Files.deleteIfExists(temp);}
        }catch(Exception ex){throw new OrderWorkbookException("Unable to save test-order workbook.",ex);}
    }

    private LabOrder toDomain(List<String> row){return new LabOrder(row.get(0),row.get(1),row.get(2),row.get(3),
            row.get(4).isBlank()?List.of():List.of(row.get(4).split(",")),row.get(5),Long.parseLong(row.get(6)),
            Long.parseLong(row.get(7)),Long.parseLong(row.get(8)),row.get(9),row.get(10),Long.parseLong(row.get(11)));}
    private String cellText(Cell cell){return cell==null?"":new DataFormatter().formatCellValue(cell).trim();}

    public static class UnknownVisitException extends com.medpath.lis.common.exception.ResourceNotFoundException{public UnknownVisitException(){super("The visit does not exist.");}}
    public static class UnknownTestException extends com.medpath.lis.common.exception.BusinessValidationException{public UnknownTestException(String message){super(message);}}
    public static class InvalidOrderException extends com.medpath.lis.common.exception.BusinessValidationException{public InvalidOrderException(String message){super(message);}}
    public static class OrderWorkbookException extends com.medpath.lis.common.exception.LocalStorageException{public OrderWorkbookException(String message,Throwable cause){super(message,cause);}}
}

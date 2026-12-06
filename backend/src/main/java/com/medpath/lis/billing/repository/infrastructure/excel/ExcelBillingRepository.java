package com.medpath.lis.billing.repository.infrastructure.excel;

import com.medpath.lis.billing.domain.model.InvoiceStatus;
import com.medpath.lis.billing.domain.model.PaymentMethod;

import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.storage.ExcelWorkbookWriter;

import com.medpath.lis.billing.constants.BillingConstants;
import com.medpath.lis.common.util.BusinessIdGenerator;

import com.medpath.lis.order.repository.OrderRepository;

import com.medpath.lis.billing.repository.BillingRepository;

import com.medpath.lis.billing.domain.model.PaymentRecording;
import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.order.domain.model.LabOrder;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import com.medpath.lis.common.config.StorageProperties;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.util.*;

@Repository
public class ExcelBillingRepository implements BillingRepository {
    private static final String[] INVOICE_HEADERS={"id","invoiceNumber","orderId","totalPaise","paidPaise","balancePaise","status","version","createdAt"};
    private static final String[] PAYMENT_HEADERS={"id","invoiceId","amountPaise","method","status","providerReference","recordedAt","idempotencyKey","paymentReference"};
    private final Path workbookPath;
    private final OrderRepository orders;

    @Autowired
    public ExcelBillingRepository(StorageProperties storage, OrderRepository orders) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, BillingConstants.WORKBOOK_FILE_NAME);
        this.orders = orders;
    }

    public ExcelBillingRepository(String root, OrderRepository orders) {
        this(new StorageProperties(root), orders);
    }

    public synchronized Invoice issueInvoice(String orderId){
        LabOrder order=orders.findById(orderId).orElseThrow(()->new UnknownOrderException());
        WorkbookData data=readWorkbook();
        Optional<List<String>> existing=data.invoices().stream().filter(row->row.get(2).equals(order.id())).findFirst();
        if(existing.isPresent())return toInvoice(existing.get());
        String id=UUID.randomUUID().toString();
        String number=BusinessIdGenerator.next(BillingConstants.INVOICE_NUMBER_PREFIX,
                data.invoices().stream().map(row->row.get(1)).toList());
        String created=java.time.Instant.now().toString();
        List<String> row=new ArrayList<>(List.of(id,number,order.id(),Long.toString(order.totalPaise()),"0",
                Long.toString(order.totalPaise()),InvoiceStatus.UNPAID.value(),"1",created));
        data.invoices().add(row);
        writeWorkbook(data);
        return toInvoice(row);
    }

    public synchronized Optional<Invoice> findInvoice(String id){
        return readWorkbook().invoices().stream().filter(row->row.get(0).equals(id)||row.get(1).equalsIgnoreCase(id))
                .map(this::toInvoice).findFirst();
    }

    @Override
    public synchronized List<Invoice> findAllInvoices() {
        return readWorkbook().invoices().stream().map(this::toInvoice).toList();
    }

    public synchronized Optional<Invoice> findByOrderId(String orderId){
        return readWorkbook().invoices().stream().filter(row->row.get(2).equals(orderId))
                .map(this::toInvoice).findFirst();
    }

    public synchronized Invoice recordPayment(String invoiceId,PaymentRecording request,String idempotencyKey){
        if(idempotencyKey==null||idempotencyKey.isBlank())throw new InvalidPaymentException("Idempotency-Key is required.");
        WorkbookData data=readWorkbook();
        Optional<List<String>> duplicate=data.payments().stream().filter(row->row.get(7).equals(idempotencyKey)).findFirst();
        if(duplicate.isPresent()){
            List<String> prior=duplicate.get();
            if(!prior.get(1).equals(invoiceId))throw new InvalidPaymentException("Idempotency key was already used for another invoice.");
            if(!prior.get(2).equals(Long.toString(request.amountPaise())) ||
                    !prior.get(3).equalsIgnoreCase(request.method().trim()) ||
                    !prior.get(5).equals(clean(request.providerReference())))
                throw new InvalidPaymentException("Idempotency key was reused with different payment details.");
            return findInvoiceInRows(data.invoices(),invoiceId).map(this::toInvoice).orElseThrow(UnknownInvoiceException::new);
        }
        List<String> invoice=findInvoiceInRows(data.invoices(),invoiceId).orElseThrow(UnknownInvoiceException::new);
        long total=Long.parseLong(invoice.get(3)),paid=Long.parseLong(invoice.get(4)),balance=Long.parseLong(invoice.get(5));
        if(request.amountPaise()>balance)throw new InvalidPaymentException("Payment cannot exceed the outstanding invoice balance.");
        String method=request.method().trim().toLowerCase(Locale.ROOT);
        if(!PaymentMethod.isSupported(method))
            throw new InvalidPaymentException("Unsupported payment method.");
        long nextPaid=Math.addExact(paid,request.amountPaise()),nextBalance=total-nextPaid;
        String status=nextBalance==0?InvoiceStatus.PAID.value():InvoiceStatus.PARTIAL.value();
        String paymentId=UUID.randomUUID().toString(),recorded=java.time.Instant.now().toString();
        String paymentReference=BusinessIdGenerator.next(BillingConstants.PAYMENT_REFERENCE_PREFIX,
                data.payments().stream().map(row->row.get(8)).toList());
        data.payments().add(new ArrayList<>(List.of(paymentId,invoiceId,Long.toString(request.amountPaise()),method,
                BillingConstants.PAYMENT_STATUS_SETTLED,clean(request.providerReference()),recorded,idempotencyKey,paymentReference)));
        invoice.set(4,Long.toString(nextPaid));invoice.set(5,Long.toString(nextBalance));invoice.set(6,status);
        invoice.set(7,Long.toString(Long.parseLong(invoice.get(7))+1));
        writeWorkbook(data);
        return toInvoice(invoice);
    }

    public synchronized List<Payment> paymentHistory(String invoiceId){
        WorkbookData data = readWorkbook();
        if(findInvoiceInRows(data.invoices(),invoiceId).isEmpty())throw new UnknownInvoiceException();
        return data.payments().stream().filter(row->row.get(1).equals(invoiceId)).map(this::toPayment).toList();
    }

    @Override
    public synchronized List<Payment> paymentHistoryForInvoices(Set<String> invoiceIds) {
        if (invoiceIds == null || invoiceIds.isEmpty()) return List.of();
        return readWorkbook().payments().stream().filter(row -> invoiceIds.contains(row.get(1)))
                .map(this::toPayment).toList();
    }

    private Payment toPayment(List<String> row) {
        return new Payment(row.get(0), row.get(8), Long.parseLong(row.get(2)), BillingConstants.CURRENCY_CODE,
                row.get(3), row.get(4), row.get(5), row.get(6));
    }

    private Optional<List<String>> findInvoiceInRows(List<List<String>> rows,String id){
        return rows.stream().filter(row->row.get(0).equals(id)||row.get(1).equalsIgnoreCase(id)).findFirst();
    }
    private Invoice toInvoice(List<String> row){
        return new Invoice(row.get(0),row.get(1),row.get(2),BillingConstants.CURRENCY_CODE,Long.parseLong(row.get(3)),
                Long.parseLong(row.get(4)),Long.parseLong(row.get(5)),row.get(6),Long.parseLong(row.get(7)));
    }

    private WorkbookData readWorkbook(){
        if(!Files.exists(workbookPath))return new WorkbookData(new ArrayList<>(),new ArrayList<>());
        WorkbookData data;
        boolean migrated = false;
        try(InputStream in=Files.newInputStream(workbookPath);Workbook workbook=new XSSFWorkbook(in)){
            List<List<String>> invoices = readSheet(workbook.getSheet(BillingConstants.INVOICE_SHEET_NAME), INVOICE_HEADERS.length);
            List<List<String>> payments = readSheet(workbook.getSheet(BillingConstants.PAYMENT_SHEET_NAME), PAYMENT_HEADERS.length);
            List<String> existingReferences = new ArrayList<>(payments.stream().map(row -> row.get(8)).toList());
            for (List<String> payment : payments) {
                if (payment.get(8).isBlank()) {
                    String reference = BusinessIdGenerator.next(BillingConstants.PAYMENT_REFERENCE_PREFIX, existingReferences);
                    payment.set(8, reference);
                    existingReferences.add(reference);
                    migrated = true;
                }
            }
            data = new WorkbookData(invoices, payments);
        }catch(Exception ex){throw new BillingWorkbookException("Unable to read billing workbook.",ex);}
        // Persist legacy payment references only after the source workbook has closed.
        // This is required for Windows, where replacing an open workbook file is not permitted.
        if (migrated) writeWorkbook(data);
        return data;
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
                    writeSheet(workbook, BillingConstants.INVOICE_SHEET_NAME, INVOICE_HEADERS, data.invoices());
                    writeSheet(workbook, BillingConstants.PAYMENT_SHEET_NAME, PAYMENT_HEADERS, data.payments());
                    workbook.write(output);
                }
            });
        } catch (Exception exception) {
            throw new BillingWorkbookException("Unable to save billing workbook.", exception);
        }
    }
    private void writeSheet(Workbook workbook,String name,String[] headers,List<List<String>> rows){
        Sheet sheet=workbook.createSheet(name);Row header=sheet.createRow(0);
        for(int c=0;c<headers.length;c++)header.createCell(c).setCellValue(headers[c]);
        int i=1;for(List<String> values:rows){Row row=sheet.createRow(i++);for(int c=0;c<headers.length;c++)row.createCell(c).setCellValue(c<values.size()?values.get(c):"");}
    }
    private String cellText(Cell cell){return cell==null?"":new DataFormatter().formatCellValue(cell).trim();}
    private String clean(String value){return value==null?"":value.trim();}
    private record WorkbookData(List<List<String>> invoices,List<List<String>> payments){}
    public static class UnknownOrderException extends com.medpath.lis.common.exception.ResourceNotFoundException{public UnknownOrderException(){super("The test order does not exist.");}}
    public static class UnknownInvoiceException extends com.medpath.lis.common.exception.ResourceNotFoundException{public UnknownInvoiceException(){super("The invoice does not exist.");}}
    public static class InvalidPaymentException extends com.medpath.lis.common.exception.BusinessValidationException{public InvalidPaymentException(String message){super(message);}}
    public static class BillingWorkbookException extends com.medpath.lis.common.exception.LocalStorageException{public BillingWorkbookException(String message,Throwable cause){super(message,cause);}}
}

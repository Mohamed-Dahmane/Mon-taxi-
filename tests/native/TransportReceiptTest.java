package be.montaxi.gestion;
import android.app.Activity;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.graphics.Bitmap;
import android.graphics.pdf.PdfRenderer;
import org.json.JSONObject;
import java.io.*;

public class TransportReceiptTest extends Activity {
 public void onCreate(Bundle saved){
  super.onCreate(saved);
  try{
   JSONObject same=new JSONObject().put("amountCents",6480).put("paidAt","2026-12-10T23:10:00Z")
       .put("from","DoubleTree by Hilton Brussels").put("to","Brussels Airport (BRU) Zaventem")
       .put("driverNumber","EXCLUDED-DRIVER").put("business","EXCLUDED-COMPANY").put("vat","EXCLUDED-VAT");
   save("cash",same.put("reference","cash:TEST"),false);
   save("card",same.put("reference","CARD-TEST"),true);
   same.put("layout","transport-taxi-v2").put("from","Thon Rogier\nAvenue du Boulevard, Brussels").put("to","Brussels Airport (BRU)\nZaventem");
   save("modern-cash",same.put("reference","cash:TEST"),false);
   save("modern-card",same.put("reference","CARD-TEST"),true);
   save("numbered-cash",same.put("layout","transport-taxi-v3").put("customerReceiptCode","ESP-15000").put("reference","cash:PRIVATE_TEST"),false);
   save("numbered-card",same.put("customerReceiptCode","CB-15001").put("reference","CARD-PRIVATE-TEST"),true);
   try {
    TaxiTransportReceiptPdf.render(same.put("customerReceiptCode","ESP-15001"),true);
    throw new IllegalStateException("Card receipt accepted cash prefix");
   } catch(IOException expected) { }
   same.remove("customerReceiptCode");same.remove("layout");
   StringBuilder address=new StringBuilder();for(int i=0;i<200;i++)address.append('W');
   save("corrected",same.put("reference","cash:TEST:rectif:1").put("originalReference","cash:TEST").put("originalAmountCents",6480)
       .put("amountCents",7640).put("correctionRevision",1).put("correctedAt","2026-12-12T10:01:00Z").put("refundCents",250)
       .put("from",address+" End pickup").put("to",address+" End dropoff").put("remark",address+" End note"),false);
   save("modern-corrected",same.put("layout","transport-taxi-v2"),false);
   save("numbered-corrected",same.put("layout","transport-taxi-v3").put("customerReceiptCode","ESP-15000"),false);
   try(FileOutputStream ready=openFileOutput("ready",MODE_PRIVATE)){ready.write(1);}
  }catch(Exception e){throw new RuntimeException(e);}
 }
 private void save(String name,JSONObject payload,boolean card)throws Exception{
  File target=new File(getFilesDir(),name+".pdf");
  try(FileOutputStream out=new FileOutputStream(target)){out.write(TaxiTransportReceiptPdf.render(payload,card));}
  try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(target,ParcelFileDescriptor.MODE_READ_ONLY);
      PdfRenderer renderer=new PdfRenderer(fd);PdfRenderer.Page page=renderer.openPage(0)){
   if(renderer.getPageCount()!=1||page.getWidth()!=227||page.getHeight()>1300)throw new IOException("Unexpected paper size");
   Bitmap bmp=Bitmap.createBitmap(page.getWidth()*2,page.getHeight()*2,Bitmap.Config.ARGB_8888);
   try(FileOutputStream png=openFileOutput(name+".png",MODE_PRIVATE)){
    bmp.eraseColor(android.graphics.Color.WHITE);
    page.render(bmp,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
    if(!bmp.compress(Bitmap.CompressFormat.PNG,100,png))throw new IOException("PNG");
   }finally{bmp.recycle();}
  }
 }
}

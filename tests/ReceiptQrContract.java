package be.montaxi.gestion;

import java.net.URI;
import java.util.Map;
import com.google.zxing.*;
import com.google.zxing.common.*;
import com.google.zxing.qrcode.*;

/** Encodes and decodes fictitious receipt URLs with the APK's actual ZXing dependency. No network or publication. */
public final class ReceiptQrContract {
 public static void main(String[] args) throws Exception {
  for(String id : new String[]{"a".repeat(64),"b".repeat(64)}) {
   String link=TaxiReceiptPublisher.link(id);
   URI uri=URI.create(link);
   if(!"Receipt-Taximo".equals(uri.getFragment())||!uri.getRawQuery().equals("id="+id))throw new AssertionError("Receipt URL");
   for(int side:new int[]{400,600}){
    BitMatrix matrix=new QRCodeWriter().encode(link,BarcodeFormat.QR_CODE,side,side,Map.of(EncodeHintType.MARGIN,4));
    int[] pixels=new int[side*side];
    for(int y=0;y<side;y++)for(int x=0;x<side;x++)pixels[y*side+x]=matrix.get(x,y)?0xff000000:0xffffffff;
    BinaryBitmap bitmap=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(side,side,pixels)));
    String decoded=new QRCodeReader().decode(bitmap).getText();
    if(!link.equals(decoded))throw new AssertionError("QR decode differs");
   }
  }
  try{TaxiReceiptPublisher.link("invalid");throw new AssertionError("Invalid receipt accepted");}catch(IllegalArgumentException expected){}
  System.out.println("PASS: 4 QR encode/decode round trips, receipt IDs and Receipt-Taximo fragment preserved; invalid ID rejected.");
 }
}

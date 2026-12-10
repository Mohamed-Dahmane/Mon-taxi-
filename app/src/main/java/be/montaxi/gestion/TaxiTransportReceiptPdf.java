package be.montaxi.gestion;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

final class TaxiTransportReceiptPdf {
 // PDF points: 227 pt ≈ 80 mm, with 14 pt margins for thermal printers.
 private static final int WIDTH=227, MARGIN=14, INK=0xff171717, GRAY=0xff555555;
 private static final Locale EN=Locale.UK;
 private static final Typeface REGULAR=Typeface.create("sans-serif",Typeface.NORMAL);
 private static final Typeface BOLD=Typeface.create("sans-serif",Typeface.BOLD);
 private static final DateTimeFormatter DATE=DateTimeFormatter.ofPattern("EEEE, d MMMM uuuu",EN)
     .withZone(ZoneId.of("Europe/Brussels"));
 private static final DateTimeFormatter WEEKDAY=DateTimeFormatter.ofPattern("EEEE",EN).withZone(ZoneId.of("Europe/Brussels"));
 private static final DateTimeFormatter LONG_DATE=DateTimeFormatter.ofPattern("d MMMM uuuu",EN).withZone(ZoneId.of("Europe/Brussels"));
 private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
 private final List<Draw> items=new ArrayList<>();
 private float y=0;
 private interface Draw {void draw(Canvas canvas);}
 private static String field(JSONObject row,String key,int limit)throws IOException{
  String value=row.optString(key,"").trim();
  if(value.length()>limit)throw new IOException("Receipt field too long: "+key);
  return value;
 }
 private static String money(int cents){return String.format(Locale.FRANCE,"%,.2f €",cents/100.0);}
 private static String date(String iso){return DATE.format(OffsetDateTime.parse(iso).toInstant());}
 private void configure(int size,boolean bold,int color,Paint.Align alignment){
  paint.setTextSize(size);paint.setTypeface(bold?BOLD:REGULAR);paint.setColor(color);paint.setTextAlign(alignment);
 }
 private void text(String line,int size,boolean bold,boolean centered,int color,float step){
  y+=step;
  final float baseline=y;
  items.add(c->{configure(size,bold,color,centered?Paint.Align.CENTER:Paint.Align.LEFT);
   c.drawText(line,centered?WIDTH/2f:MARGIN,baseline,paint);});
 }
 private void wrap(String value,int size,boolean bold,boolean centered,int color){
  configure(size,bold,color,Paint.Align.LEFT);
  for(String paragraph:value.split("\\R",-1)){
   String line="";
   for(String word:paragraph.trim().split("\\s+")){
    String rest=word;
    while(!rest.isEmpty()){
     String combined=line.isEmpty()?rest:line+" "+rest;
     if(paint.measureText(combined)<=WIDTH-2*MARGIN){line=combined;break;}
     if(!line.isEmpty()){text(line,size,bold,centered,color,size+4);line="";continue;}
     int end=Math.max(1,paint.breakText(rest,true,WIDTH-2*MARGIN,null));
     if(end<rest.length()&&Character.isHighSurrogate(rest.charAt(end-1)))end=Math.max(0,end-1);
     if(end==0)end=Character.charCount(rest.codePointAt(0));
     text(rest.substring(0,end),size,bold,centered,color,size+4);rest=rest.substring(end);
    }
   }
   if(!line.isEmpty())text(line,size,bold,centered,color,size+4);
  }
 }
 private void rule(int weight,boolean full,boolean dashed){
  final float yy=y;
  items.add(c->{paint.setColor(dashed?GRAY:INK);
   if(dashed){for(int x=MARGIN;x<WIDTH-MARGIN;x+=7)c.drawRect(x,yy,Math.min(x+4,WIDTH-MARGIN),yy+weight,paint);}
   else c.drawRect(full?0:MARGIN,yy,full?WIDTH:WIDTH-MARGIN,yy+weight,paint);
  });
  y+=weight;
 }
 private void address(String label,String address,boolean pickup){
  y+=10;
  text(label,8,true,false,GRAY,10);
  final float center=y-3;
  items.add(c->{paint.setColor(INK);float x=9;
   if(pickup){c.drawCircle(x,center,2.4f,paint);paint.setColor(Color.WHITE);c.drawCircle(x,center,1.15f,paint);}
   else {android.graphics.Path pin=new android.graphics.Path();pin.moveTo(x-2.6f,center);pin.lineTo(x,center+5);pin.lineTo(x+2.6f,center);pin.close();c.drawPath(pin,paint);c.drawCircle(x,center,2.65f,paint);}
  });
  wrap(address.isEmpty()?"—":address,12,true,false,INK);
 }
 static byte[] render(JSONObject row,boolean card)throws Exception{
  String ref=field(row,"reference",160);
  if(card?!ref.matches("[A-Za-z0-9_-]{1,128}"):!ref.startsWith("cash:"))throw new IOException("Invalid payment reference");
  int amount=row.getInt("amountCents"),refund=row.optInt("refundCents",0),revision=row.optInt("correctionRevision",0);
  String original=field(row,"originalReference",160),note=field(row,"remark",300);
  if(amount<=0||refund<0||refund>amount||revision<0||revision>100||revision>0&&(card||!original.startsWith("cash:")||
      !ref.equals(original+":rectif:"+revision)||row.optInt("originalAmountCents",0)<=0))throw new IOException("Invalid payment details");
  TaxiTransportReceiptPdf ticket=new TaxiTransportReceiptPdf();
  ticket.rule(4,true,false);
  ticket.text("T R A N S P O R T",11,false,true,INK,25);
  ticket.text("T A X I",32,true,true,INK,31);
  ticket.text("B R U S S E L S  ·  B E L G I U M",8,false,true,GRAY,15);
  ticket.y+=11;ticket.rule(1,false,false);
  ticket.text(revision>0?"CORRECTED PAYMENT RECEIPT":"PAYMENT RECEIPT",10,true,true,INK,16);
  ticket.wrap("No. "+ref,8,false,true,GRAY);
  java.time.Instant paid=OffsetDateTime.parse(row.getString("paidAt")).toInstant();
  ticket.y+=4;ticket.text(WEEKDAY.format(paid).toUpperCase(EN),9,true,true,GRAY,10);
  ticket.wrap(LONG_DATE.format(paid),13,true,true,INK);
  ticket.address("PICK-UP ADDRESS",field(row,"from",250),true);
  ticket.address("DESTINATION ADDRESS",field(row,"to",250),false);
  ticket.y+=12;ticket.rule(1,false,false);
  ticket.text("TOTAL PAID",9,true,true,GRAY,17);
  ticket.wrap(money(amount),29,true,true,INK);
  ticket.text("PAYMENT METHOD",8,true,true,GRAY,16);
  ticket.text(card?"CARD · PAID":"CASH · PAID",11,true,true,INK,13);
  if(revision>0){
   ticket.y+=8;
   ticket.wrap("Original receipt: "+original,8,false,false,GRAY);
   ticket.wrap("Original total: "+money(row.getInt("originalAmountCents")),9,false,false,INK);
   ticket.wrap("Corrected on "+date(row.getString("correctedAt")),8,false,false,GRAY);
  }
  if(refund>0)ticket.wrap("Refund recorded: "+money(refund),9,true,false,INK);
  if(row.optBoolean("tipIncluded",false))ticket.wrap("Tip included",8,false,false,GRAY);
  if(!note.isEmpty())ticket.wrap("Note: "+note,9,false,false,INK);
  ticket.y+=11;ticket.rule(1,false,true);
  ticket.wrap("Supplementary payment receipt. Not a taxi-meter ticket or VAT invoice.",7,false,true,GRAY);
  ticket.text("Thank you for travelling with us.",8,false,true,INK,16);
  ticket.y+=9;ticket.rule(4,true,false);
  return ticket.pdf();
 }
 private byte[] pdf()throws IOException{
  PdfDocument doc=new PdfDocument();
  try(ByteArrayOutputStream out=new ByteArrayOutputStream()){
   PdfDocument.Page page=doc.startPage(new PdfDocument.PageInfo.Builder(WIDTH,(int)Math.ceil(y),1).create());
   try{Canvas c=page.getCanvas();c.drawColor(Color.WHITE);for(Draw item:items)item.draw(c);}
   finally{doc.finishPage(page);}
   doc.writeTo(out);return out.toByteArray();
  }finally{doc.close();}
 }
}

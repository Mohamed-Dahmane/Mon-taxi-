package be.montaxi.gestion;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.concurrent.TimeUnit;
import okhttp3.Cache;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/** A raster renderer only. Allowed servers are fixed; no script or renderer network access. */
final class TaxiSavedPlaceMap {
 private static final double EXTENT=20037508.342789244;
 private final OkHttpClient client;
 TaxiSavedPlaceMap(Context context){
  client=new OkHttpClient.Builder().cache(new Cache(new File(context.getCacheDir(),"saved-place-map"),24L*1024*1024))
    .connectTimeout(5,TimeUnit.SECONDS).readTimeout(5,TimeUnit.SECONDS).callTimeout(8,TimeUnit.SECONDS)
    .followRedirects(false).build();
 }
 private Bitmap image(String url)throws Exception{
  Request request=new Request.Builder().url(url).header("User-Agent","Mon-Taxi-Pro/2265 (https://github.com/Mohamed-Dahmane/Mon-taxi-)").build();
  try(Response res=client.newCall(request).execute()){
   String type=res.header("Content-Type","");
   if(!res.isSuccessful()||res.body()==null||!type.startsWith("image/"))return null;
   try(InputStream in=res.body().byteStream()){return BitmapFactory.decodeStream(in);}
  }
 }
 static boolean bounds(double x1,double y1,double x2,double y2,int w,int h){
  return Double.isFinite(x1)&&Double.isFinite(y1)&&Double.isFinite(x2)&&Double.isFinite(y2)
    &&x1<x2&&y1<y2&&x2-x1<180000&&y2-y1<250000&&x1>=-EXTENT-250000&&x2<=EXTENT+250000
    &&y1>=-EXTENT-250000&&y2<=EXTENT+250000&&w>=1&&w<=800&&h>=1&&h<=1100;
 }
 String render(boolean aerial,double x1,double y1,double x2,double y2,int w,int h)throws Exception{
  Bitmap result;
  if(aerial){
   result=image("https://wms.ngi.be/inspire/ortho/service?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=orthoimage_coverage&STYLES=&SRS=EPSG:3857&BBOX="+x1+","+y1+","+x2+","+y2+"&WIDTH="+w+"&HEIGHT="+h+"&FORMAT=image/jpeg");
  }else{
   double dpp=(x2-x1)/w;
   int zoom=Math.max(2,Math.min(19,(int)Math.floor(Math.log(2*EXTENT/(256*dpp))/Math.log(2))));
   int n=1<<zoom;
   double span=2*EXTENT/n;
   int xa=(int)Math.floor((x1+EXTENT)/span),xb=(int)Math.floor((x2+EXTENT)/span);
   int ya=Math.max(0,(int)Math.floor((EXTENT-y2)/span)),yb=Math.min(n-1,(int)Math.floor((EXTENT-y1)/span));
   if((long)(xb-xa+1)*(yb-ya+1)>36)return null;
   result=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
   Canvas surface=new Canvas(result);
   surface.drawColor(0xff35444d);
   Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
   boolean any=false;
   for(int ty=ya;ty<=yb;ty++)for(int tx=xa;tx<=xb;tx++){
    if(Thread.currentThread().isInterrupted()){result.recycle();return null;}
    Bitmap tile;
    try{tile=image("https://tile.openstreetmap.org/"+zoom+"/"+Math.floorMod(tx,n)+"/"+ty+".png");}catch(Exception e){tile=null;}
    if(tile==null)continue;
    float l=(float)((tx*span-EXTENT-x1)*w/(x2-x1)),t=(float)((y2-EXTENT+ty*span)*h/(y2-y1));
    float rw=(float)(span*w/(x2-x1)),rh=(float)(span*h/(y2-y1));
    surface.drawBitmap(tile,null,new RectF(l,t,l+rw,t+rh),paint);tile.recycle();any=true;
   }
   if(!any){result.recycle();return null;}
  }
  if(result==null)return null;
  try(ByteArrayOutputStream output=new ByteArrayOutputStream()){
   if(!result.compress(Bitmap.CompressFormat.JPEG,82,output)||output.size()>500000)return null;
   return Base64.encodeToString(output.toByteArray(),Base64.NO_WRAP);
  }finally{result.recycle();}
 }
}

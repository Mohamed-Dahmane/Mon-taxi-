package be.montaxi.gestion;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.*;
import android.os.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Locale;

/** One active final destination, resolved once; no location history or background permission. */
public final class TaxiArrivalService extends Service {
 private static final int WATCH=22091, ARRIVED=22092;
 private static final String WATCH_CHANNEL="taxi_arrival_watch", ARRIVAL_CHANNEL="taxi_arrival_final";
 private static String activeKey;
 private static JSONObject result;
 private String key;
 private LocationManager manager;
 private LocationListener listener;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private Runnable expiry;
 private boolean stopped;

 static void watch(Context context,String key,String address,String placeId){
  if(key==null||key.length()>1500||address==null||address.length()>250||key.equals(activeKey))return;
  if(context.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED)return;
  clear(context);
  activeKey=key;
  Intent intent=new Intent(context,TaxiArrivalService.class).putExtra("key",key).putExtra("address",address).putExtra("place",placeId);
  try{context.startForegroundService(intent);}catch(Exception error){activeKey=null;}
 }
 static void sync(Context context,String raw){
  if(activeKey==null||raw==null)return;
  try{JSONArray keys=new JSONArray(raw);for(int i=0;i<keys.length();i++)if(activeKey.equals(keys.optString(i)))return;clear(context);}catch(Exception ignored){}
 }
 static JSONObject pending(){return result;}
 static void acknowledge(Context context,String key){if(key!=null&&key.equals(activeKey))clear(context);}
 private static void clear(Context context){
  activeKey=null;result=null;
  context.stopService(new Intent(context,TaxiArrivalService.class));
  NotificationManager manager=context.getSystemService(NotificationManager.class);
  if(manager!=null)manager.cancel(ARRIVED);
 }
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public int onStartCommand(Intent intent,int flags,int startId){
  if(intent==null){stopSelf();return START_NOT_STICKY;}
  key=intent.getStringExtra("key");
  if(key==null||!key.equals(activeKey)){stopSelf();return START_NOT_STICKY;}
  final String expected=key;
  stopped=false;
  try{
   NotificationManager nm=getSystemService(NotificationManager.class);
   nm.createNotificationChannel(new NotificationChannel(WATCH_CHANNEL,"Suivi de la destination",NotificationManager.IMPORTANCE_LOW));
   nm.createNotificationChannel(new NotificationChannel(ARRIVAL_CHANNEL,"Arrivée à destination",NotificationManager.IMPORTANCE_HIGH));
   startForeground(WATCH,notification(WATCH_CHANNEL,"Destination en cours","Mon Taxi Pro détecte l’arrivée.",true));
   expiry=()->{if(expected.equals(key)){stopped=true;stopSelf();}};
   handler.postDelayed(expiry,8*60*60*1000L);
   String place=intent.getStringExtra("place"),address=intent.getStringExtra("address");
   if(TaxiGooglePlaces.validPlaceId(place)){
    new TaxiGooglePlaces(this).coordinates(place,point->{if(point!=null)monitor(expected,point.latitude,point.longitude);else fail(expected);});
   }else{
    new Thread(()->{try{
     java.util.List<Address> rows=new Geocoder(this,Locale.FRANCE).getFromLocationName(address,2);
     if(rows!=null&&rows.size()==1&&rows.get(0).hasLatitude()&&rows.get(0).hasLongitude()){
      double lat=rows.get(0).getLatitude(),lon=rows.get(0).getLongitude();handler.post(()->monitor(expected,lat,lon));
     }else handler.post(()->fail(expected));
    }catch(Exception e){handler.post(()->fail(expected));}},"TaxiFinalDestination").start();
   }
  }catch(Exception error){fail(expected);}
  return START_NOT_STICKY;
 }
 private boolean valid(String expected){return !stopped&&expected!=null&&expected.equals(key)&&expected.equals(activeKey)&&result==null;}
 private void fail(String expected){if(valid(expected)){stopped=true;stopSelf();}}
 private Notification notification(String channel,String title,String text,boolean ongoing){
  Intent intent=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent open=PendingIntent.getActivity(this,ARRIVED,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  return new Notification.Builder(this,channel).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle(title).setContentText(text)
   .setContentIntent(open).setOngoing(ongoing).setAutoCancel(!ongoing).setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(true).build();
 }
 private void monitor(String expected,double latitude,double longitude){
  if(!valid(expected))return;
  try{
   manager=getSystemService(LocationManager.class);
   if(manager==null||!manager.isProviderEnabled(LocationManager.GPS_PROVIDER)){fail(expected);return;}
   listener=new LocationListener(){
    @Override public void onLocationChanged(Location location){
     if(!valid(expected)||location==null||!location.hasAccuracy()||location.getAccuracy()>15||location.getAccuracy()<0)return;
     long age=SystemClock.elapsedRealtimeNanos()-location.getElapsedRealtimeNanos();
     if(age<0||age>15000000000L||location.hasSpeed()&&location.getSpeed()>3f)return;
     float[] distance=new float[1];Location.distanceBetween(location.getLatitude(),location.getLongitude(),latitude,longitude,distance);
     if(!Float.isFinite(distance[0])||distance[0]<0||distance[0]>30)return;
     try{
      JSONObject found=new JSONObject();found.put("key",expected);found.put("distance",distance[0]);found.put("accuracy",location.getAccuracy());
      result=found;stopped=true;
      getSystemService(NotificationManager.class).notify(ARRIVED,notification(ARRIVAL_CHANNEL,"Arrivée à destination","Ouvrir Mon Taxi Pro pour terminer la course.",false));
     }catch(Exception ignored){}
     stopSelf();
    }
    @Override public void onProviderDisabled(String provider){fail(expected);}
   };
   manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,2000L,0f,listener,Looper.getMainLooper());
  }catch(Exception error){fail(expected);}
 }
 @Override public void onDestroy(){
  stopped=true;
  if(expiry!=null)handler.removeCallbacks(expiry);
  if(manager!=null&&listener!=null)try{manager.removeUpdates(listener);}catch(Exception ignored){}
  if(key!=null&&key.equals(activeKey)&&result==null)activeKey=null;
  stopForeground(STOP_FOREGROUND_REMOVE);
  super.onDestroy();
 }
}

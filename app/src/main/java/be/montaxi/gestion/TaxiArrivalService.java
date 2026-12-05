package be.montaxi.gestion;

import android.app.*;
import android.content.*;
import android.location.*;
import android.os.*;

public final class TaxiArrivalService extends Service implements LocationListener {
 private LocationManager manager;
 private String course;
 private double lat,lon;
 private Location previous;
 private static final String CHANNEL="taxi_arrival";
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public int onStartCommand(Intent intent,int flags,int id){
  if(intent==null){stopSelf();return START_NOT_STICKY;}
  course=intent.getStringExtra("course");
  lat=intent.getDoubleExtra("lat",Double.NaN);lon=intent.getDoubleExtra("lon",Double.NaN);previous=null;
  if(course==null||!Double.isFinite(lat)||!Double.isFinite(lon)){stopSelf();return START_NOT_STICKY;}
  NotificationManager nm=getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Navigation taxi",NotificationManager.IMPORTANCE_LOW));
  PendingIntent back=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  startForeground(781,new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Mon Taxi Pro").setContentText("Détection GPS de l’arrivée").setContentIntent(back).setOngoing(true).build());
  try{
   manager=getSystemService(LocationManager.class);
   manager.removeUpdates(this);
   manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,2000,0,this,Looper.getMainLooper());
  }catch(Exception e){stopSelf();}
  return START_NOT_STICKY;
 }
 @Override public void onLocationChanged(Location fix){
  if(course==null||!course.equals(getSharedPreferences("taxi_waze_refonte",MODE_PRIVATE).getString("activeCourse",null))){stopSelf();return;}
  float[] distance=new float[1];Location.distanceBetween(fix.getLatitude(),fix.getLongitude(),lat,lon,distance);
  long age=SystemClock.elapsedRealtimeNanos()-fix.getElapsedRealtimeNanos();
  if(age<0||age>10000000000L||!fix.hasAccuracy()||fix.getAccuracy()>15||distance[0]>Math.min(15,Math.max(10,fix.getAccuracy()))||!fix.hasSpeed()||fix.getSpeed()>=5f/3.6f){previous=null;return;}
  if(previous==null){previous=new Location(fix);return;}
  long delta=fix.getElapsedRealtimeNanos()-previous.getElapsedRealtimeNanos();
  if(delta<2000000000L)return;
  if(delta>10000000000L||previous.distanceTo(fix)>15){previous=new Location(fix);return;}
  getSharedPreferences("taxi_waze_refonte",MODE_PRIVATE).edit().putString("arrivalCourse",course).apply();
  TaxiCourseOverlay overlay=TaxiCourseOverlay.get(this);
  if(overlay.isShowing(course))overlay.returnToCourse();
  stopSelf();
 }
 @Override public void onProviderEnabled(String provider){}
 @Override public void onProviderDisabled(String provider){previous=null;}
 @Override public void onStatusChanged(String provider,int status,Bundle extras){}
 @Override public void onDestroy(){if(manager!=null)manager.removeUpdates(this);super.onDestroy();}
}

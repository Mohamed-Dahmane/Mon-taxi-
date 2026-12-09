package be.montaxi.gestion;

import android.app.*;
import android.content.*;
import android.location.*;
import android.os.*;

public final class TaxiArrivalService extends Service implements LocationListener {
 private LocationManager manager;
 private String course,leg,session;
 private double lat,lon;
 private final TaxiArrivalGate gate=new TaxiArrivalGate();
 private static final String CHANNEL="taxi_arrival";
 private static final String ARRIVED_CHANNEL="taxi_arrival_ready";
 static final int ARRIVED_NOTIFICATION=782;
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public int onStartCommand(Intent intent,int flags,int id){
  if(intent==null){stopSelf();return START_NOT_STICKY;}
  course=intent.getStringExtra("course");leg=intent.getStringExtra("leg");session=intent.getStringExtra("session");
  lat=intent.getDoubleExtra("lat",Double.NaN);lon=intent.getDoubleExtra("lon",Double.NaN);gate.clear();
  if(course==null||leg==null||session==null||!Double.isFinite(lat)||!Double.isFinite(lon)){stopSelf();return START_NOT_STICKY;}
  NotificationManager nm=getSystemService(NotificationManager.class);
  nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Navigation taxi",NotificationManager.IMPORTANCE_LOW));
  PendingIntent back=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  startForeground(781,new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Mon Taxi Pro").setContentText("Détection GPS de l’arrivée").setContentIntent(back).setOngoing(true).build());
  try{
   manager=getSystemService(LocationManager.class);
   manager.removeUpdates(this);
   manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,750,0,this,Looper.getMainLooper());
  }catch(Exception e){stopSelf();}
  return START_NOT_STICKY;
 }
 @Override public void onLocationChanged(Location fix){
  SharedPreferences prefs=getSharedPreferences("taxi_waze_refonte",MODE_PRIVATE);
  if(course==null||session==null||!course.equals(prefs.getString("activeCourse",null))||!session.equals(prefs.getString("arrivalSession",null))){stopSelf();return;}
  if(!gate.accept(fix.getLatitude(),fix.getLongitude(),lat,lon,fix.hasAccuracy()?fix.getAccuracy():Float.NaN,
    fix.getElapsedRealtimeNanos(),SystemClock.elapsedRealtimeNanos()))return;
  prefs.edit().putString("arrivalCourse",course).putString("arrivalLeg",leg).putLong("arrivalAt",SystemClock.elapsedRealtime()).remove("arrivalSession").apply();
  android.util.Log.i("TaxiArrival","arrival_detected");
  NotificationManager nm=getSystemService(NotificationManager.class);
  NotificationChannel arrivedChannel=new NotificationChannel(ARRIVED_CHANNEL,"Arrivée taxi",NotificationManager.IMPORTANCE_HIGH);
  arrivedChannel.setSound(null,null);arrivedChannel.enableVibration(false);nm.createNotificationChannel(arrivedChannel);
  Intent route=new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_REORDER_TO_FRONT|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent back=PendingIntent.getActivity(this,782,route,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  try{nm.notify(ARRIVED_NOTIFICATION,new Notification.Builder(this,ARRIVED_CHANNEL).setSmallIcon(android.R.drawable.ic_menu_mylocation)
    .setContentTitle("Mon Taxi Pro : arrivée détectée").setContentText("Toucher pour revenir à la course.").setContentIntent(back).setAutoCancel(true).setVisibility(Notification.VISIBILITY_PRIVATE).build());}
  catch(SecurityException ignored){}
  TaxiCourseOverlay overlay=TaxiCourseOverlay.get(this);
  if(overlay.isShowing(course))overlay.returnToCourse();
  else {
   prefs.edit().putString("returnCourse",course).commit();
   try {startActivity(route);}
   catch(RuntimeException e){android.util.Log.w("TaxiArrival","Automatic return unavailable; notification retained",e);}
  }
  stopSelf();
 }
 @Override public void onProviderEnabled(String provider){}
 @Override public void onProviderDisabled(String provider){gate.breakTrack();}
 @Override public void onStatusChanged(String provider,int status,Bundle extras){}
 @Override public void onDestroy(){if(manager!=null)manager.removeUpdates(this);super.onDestroy();}
}

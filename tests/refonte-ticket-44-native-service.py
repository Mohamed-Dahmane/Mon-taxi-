"""Drive the real TaxiArrivalService with Android API doubles. No emulator/device."""
from pathlib import Path
import subprocess
import os
import tempfile

base = Path("app/src/main/java/be/montaxi/gestion")
sources = {
"android/os/IBinder": "public interface IBinder {}",
"android/os/Bundle": "public class Bundle {}",
"android/os/Looper": "public class Looper { public static Looper getMainLooper(){return new Looper();} }",
"android/os/SystemClock": "public class SystemClock {public static long now; public static long elapsedRealtime(){return now/1000000;} public static long elapsedRealtimeNanos(){return now;} }",
"android/util/Log": "public class Log { public static int i(String a,String b){return 0;} public static int w(String a,String b,Throwable c){return 0;} }",
"android/R": "public class R {public static class drawable {public static int ic_menu_mylocation=1;} }",
"android/content/Context": "public class Context {}",
"android/content/Intent": """
public class Intent {
 public static int FLAG_ACTIVITY_NEW_TASK=1,FLAG_ACTIVITY_REORDER_TO_FRONT=2,FLAG_ACTIVITY_SINGLE_TOP=4;
 public Class<?> type; public java.util.Map<String,Object> args=new java.util.HashMap<>();
 public Intent(Context c,Class<?> t){type=t;}
 public Intent addFlags(int n){return this;}
 public Intent putExtra(String k,Object v){args.put(k,v);return this;}
 public String getStringExtra(String k){return (String)args.get(k);}
 public double getDoubleExtra(String k,double d){return args.get(k) instanceof Double?(Double)args.get(k):d;}
}""",
"android/content/SharedPreferences": """
public class SharedPreferences {
 public java.util.Map<String,Object> data=new java.util.HashMap<>();
 public String getString(String k,String d){return data.get(k) instanceof String?(String)data.get(k):d;}
 public Editor edit(){return new Editor();}
 public class Editor {
  public Editor putString(String k,String v){data.put(k,v);return this;}
  public Editor putLong(String k,long v){data.put(k,v);return this;}
  public Editor remove(String k){data.remove(k);return this;}
  public void apply(){} public boolean commit(){return true;}
 }
}""",
"android/app/Notification": """
public class Notification {
 public static int VISIBILITY_PRIVATE=0;
 public PendingIntent action;
 public static class Builder {
  private Notification n=new Notification();
  public Builder(android.content.Context c,String s){}
  public Builder setSmallIcon(int s){return this;} public Builder setContentTitle(String s){return this;}
  public Builder setContentText(String s){return this;} public Builder setContentIntent(PendingIntent p){n.action=p;return this;}
  public Builder setOngoing(boolean b){return this;} public Builder setAutoCancel(boolean b){return this;}
  public Builder setVisibility(int n){return this;} public Notification build(){return n;}
 }
}""",
"android/app/PendingIntent": """
public class PendingIntent {
 public static int FLAG_IMMUTABLE=1,FLAG_UPDATE_CURRENT=2;
 public android.content.Intent intent;
 public static PendingIntent getActivity(android.content.Context c,int id,android.content.Intent i,int f){
  PendingIntent p=new PendingIntent();p.intent=i;return p;
 }
}""",
"android/app/NotificationChannel": """
public class NotificationChannel {
 public NotificationChannel(String a,String b,int c){} public void setSound(Object a,Object b){} public void enableVibration(boolean enabled){}
}""",
"android/app/NotificationManager": """
public class NotificationManager {
 public static int IMPORTANCE_LOW=1,IMPORTANCE_HIGH=2;
 public Notification last; public boolean denied;
 public void createNotificationChannel(NotificationChannel c){}
 public void notify(int id,Notification n){if(denied)throw new SecurityException();last=n;}
}""",
"android/app/Service": """
public abstract class Service extends android.content.Context {
 public static int START_NOT_STICKY=2,MODE_PRIVATE=0;
 public int foregrounds,started,attempts,stops; public boolean blocked;
 public final SharedPreferences prefs=new SharedPreferences();
 public final NotificationManager notices=new NotificationManager();
 public final android.location.LocationManager gps=new android.location.LocationManager();
 public <T> T getSystemService(Class<T> c){return c.cast(c==NotificationManager.class?notices:gps);}
 public SharedPreferences getSharedPreferences(String n,int m){return prefs;}
 public void startActivity(Intent i){attempts++;if(blocked)throw new SecurityException();started++;}
 public void stopSelf(){stops++;}
 public void startForeground(int id,Notification n){foregrounds++;}
 public abstract android.os.IBinder onBind(Intent i);
 public int onStartCommand(Intent i,int f,int j){return 0;}
 public void onDestroy(){}
}""",
"android/location/Location": """
public class Location {
 public double lat,lon; public float accuracy; public long at;
 public double getLatitude(){return lat;}public double getLongitude(){return lon;}
 public boolean hasAccuracy(){return Float.isFinite(accuracy);} public float getAccuracy(){return accuracy;}
 public long getElapsedRealtimeNanos(){return at;}
}""",
"android/location/LocationListener": """
public interface LocationListener {
 void onLocationChanged(Location l);void onProviderEnabled(String s);void onProviderDisabled(String s);
 void onStatusChanged(String s,int n,android.os.Bundle b);
}""",
"android/location/LocationManager": """
public class LocationManager {
 public static String GPS_PROVIDER="gps"; public LocationListener listener;
 public void removeUpdates(LocationListener l){if(listener==l)listener=null;}
 public void requestLocationUpdates(String p,long t,float m,LocationListener l,android.os.Looper loop){listener=l;}
}""",
"be/montaxi/gestion/MainActivity": "public class MainActivity {}",
"be/montaxi/gestion/TaxiCourseOverlay": """
public class TaxiCourseOverlay {
 public static boolean visible; public static int returns;
 public static TaxiCourseOverlay get(android.content.Context c){return new TaxiCourseOverlay();}
 public boolean isShowing(String id){return visible;}
 public void returnToCourse(){returns++;}
}""",
"be/montaxi/gestion/Scenario": """
public class Scenario {
 static final double SCALE=6371000*Math.PI/180;
 static void expect(boolean ok,String name){if(!ok)throw new AssertionError(name);System.out.println("PASS "+name);}
 static void start(TaxiArrivalService app,String course,String leg,String session,double x){
  app.prefs.edit().putString("activeCourse",course).putString("arrivalSession",session).apply();
  app.onStartCommand(new android.content.Intent(app,TaxiArrivalService.class).putExtra("course",course).putExtra("leg",leg).putExtra("session",session)
     .putExtra("lat",0d).putExtra("lon",x/SCALE),0,1);
 }
 static void fix(TaxiArrivalService app,double x,int seconds,float accuracy){
  android.location.Location loc=new android.location.Location();loc.lon=x/SCALE;loc.at=seconds*1000000000L;loc.accuracy=accuracy;
  android.os.SystemClock.now=loc.at;
  app.gps.listener.onLocationChanged(loc);
 }
 public static void main(String[] args){
  TaxiArrivalService app=new TaxiArrivalService();
  start(app,"course1","pickup","session1",0);
  expect(app.foregrounds==1&&app.gps.listener!=null,"pickup : service location au premier plan et GPS connecté");
  fix(app,30.01,10,7);expect(app.started==0,"pickup hors rayon : aucun retour");
  fix(app,30,11,7);expect(app.started==1&&"pickup".equals(app.prefs.getString("arrivalLeg","")),"pickup à 30 m : retour et étape exacts");
  fix(app,5,12,7);expect(app.started==1,"répétition : aucun deuxième retour");
  start(app,"course1","ancienne dépose","old",100);
  app.prefs.edit().putString("arrivalSession","newer").apply();
  fix(app,100,14,7);expect(app.started==1,"destination modifiée : session obsolète ignorée");
  start(app,"course1","nouvelle dépose","newer",200);
  app.blocked=true;
  fix(app,151,16,6);fix(app,249,18,6);
  expect(app.attempts==2&&app.started==1,"dépose entre deux relevés : retour tenté, Android le refuse");
  expect("nouvelle dépose".equals(app.prefs.getString("arrivalLeg",""))&&app.notices.last.action.intent.type==MainActivity.class,"Android bloque : notification actionnable vers Mon Taxi Pro");
  app.notices.denied=true;app.blocked=false;TaxiCourseOverlay.visible=true;
  start(app,"course2","pickup","session3",300);fix(app,300,20,45);
  expect(TaxiCourseOverlay.returns==0,"course successive : mesure imprécise ignorée");
  fix(app,300,21,5);
  expect(TaxiCourseOverlay.returns==1&&"course2".equals(app.prefs.getString("arrivalCourse","")),"course successive : retour par overlay, notifications refusées");
 }
}""",
}
sources["android/app/Service"] = "import android.content.*;\n" + sources["android/app/Service"]
def materialize(root):
    root.mkdir(parents=True, exist_ok=True)
    files = []
    for path, code in sources.items():
        package = path.rsplit("/", 1)[0].replace("/", ".")
        file = root / (path + ".java")
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text("package " + package + ";\n" + code)
        files.append(str(file))
    return files

if os.environ.get("TAXI_NATIVE_SCENARIO_DIR"):
    materialize(Path(os.environ["TAXI_NATIVE_SCENARIO_DIR"]))
else:
    with tempfile.TemporaryDirectory() as d:
        root = Path(d)
        files = materialize(root)
        java = ["javac"] if subprocess.call(["sh", "-c", "command -v javac >/dev/null"]) == 0 else ["java", "-m", "jdk.compiler/com.sun.tools.javac.Main"]
        subprocess.run([*java, "-d", str(root), *files, str(base/"TaxiArrivalService.java"), str(base/"TaxiArrivalGate.java")], check=True)
        subprocess.run(["java", "-cp", str(root), "be.montaxi.gestion.Scenario"], check=True)

package be.montaxi.gestion;

import android.app.Application;
import com.sumup.reader.sdk.api.SumUpState;

/** Initialize the SumUp reader SDK once before any checkout activity. */
public final class TaxiApplication extends Application {
 @Override public void onCreate() {
  super.onCreate();
  Thread.UncaughtExceptionHandler previous=Thread.getDefaultUncaughtExceptionHandler();
  Thread.setDefaultUncaughtExceptionHandler((thread,error)->{
   try{
    android.content.SharedPreferences prefs=getSharedPreferences("taxi-payment-diagnostic",MODE_PRIVATE);
    StringBuilder report=new StringBuilder(error.getClass().getName());
    Throwable cause=error;
    for(int depth=0;cause!=null&&depth<4;depth++,cause=cause.getCause()){
     report.append("\n").append(cause.getClass().getName());
     StackTraceElement[] frames=cause.getStackTrace();
     for(int i=0;i<Math.min(frames.length,24);i++)report.append("\n").append(frames[i].toString());
    }
    prefs.edit().putString("lastCrash",report.toString()).putLong("crashTime",System.currentTimeMillis()).commit();
   }catch(Throwable ignored){}
   if(previous!=null)previous.uncaughtException(thread,error);
   else {android.os.Process.killProcess(android.os.Process.myPid());System.exit(10);}
  });
  SumUpState.init(this);
 }
}

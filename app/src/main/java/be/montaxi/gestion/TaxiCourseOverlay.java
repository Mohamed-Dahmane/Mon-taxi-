package be.montaxi.gestion;

import android.content.ComponentCallbacks;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.os.Build;
import android.provider.Settings;
import android.view.Display;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.widget.ImageView;
import java.io.InputStream;
import java.lang.ref.WeakReference;

/** Process-owned overlay: not attached to an Activity or WebView lifecycle. Main thread only. */
final class TaxiCourseOverlay {
 private static TaxiCourseOverlay instance;
 static TaxiCourseOverlay get(Context context){
  if(instance==null)instance=new TaxiCourseOverlay(context.getApplicationContext());
  return instance;
 }
 private final Context app;
 private Context windowContext;
 private WindowManager manager;
 private ImageView view;
 private WindowManager.LayoutParams params;
 private String courseId;
 private boolean foreground=true;
 private Integer lastX,lastY;
 void setForeground(boolean value){
  foreground=value;
  if(value){hide();return;}
  String active=app.getSharedPreferences("taxi_waze_refonte",Context.MODE_PRIVATE).getString("activeCourse",null);
  if(active!=null&&active.matches("[a-zA-Z0-9_-]{1,80}"))show(active);
  else hide();
 }
 boolean canShow(String id){
  return id!=null&&id.equals(app.getSharedPreferences("taxi_waze_refonte",Context.MODE_PRIVATE).getString("activeCourse",null))&&Settings.canDrawOverlays(app);
 }
 private WeakReference<TaxiContactsBridge> bridge=new WeakReference<>(null);
 private final ComponentCallbacks configuration=new ComponentCallbacks(){
  @Override public void onConfigurationChanged(Configuration config){if(view!=null)view.post(()->fit(true));}
  @Override public void onLowMemory(){}
 };
 private TaxiCourseOverlay(Context context){app=context;}
 void attach(TaxiContactsBridge owner){bridge=new WeakReference<>(owner);}
 void detach(TaxiContactsBridge owner){if(bridge.get()==owner)bridge.clear();}
 boolean isShowing(String id){return view!=null&&id.equals(courseId);}
 private int dp(float value){return Math.round(value*windowContext.getResources().getDisplayMetrics().density);}
 private Rect bounds(){
  if(Build.VERSION.SDK_INT>=30)return manager.getCurrentWindowMetrics().getBounds();
  android.util.DisplayMetrics dm=new android.util.DisplayMetrics();manager.getDefaultDisplay().getRealMetrics(dm);return new Rect(0,0,dm.widthPixels,dm.heightPixels);
 }
 private void fit(boolean update){
  if(view==null||params==null)return;
  try{
   Rect available=bounds();
   int size=dp(58);
   params.width=params.height=size;
   params.x=Math.max(0,Math.min(Math.max(0,available.width()-size),params.x));
   params.y=Math.max(0,Math.min(Math.max(0,available.height()-size),params.y));
   if(update)manager.updateViewLayout(view,params);
  }catch(Exception ignored){}
 }
 void show(String id){
  if(foreground||!canShow(id)){hide();return;}
  if(view!=null){courseId=id;fit(true);return;}
  try{
   Display display=app.getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY);
   if(display==null)return;
   Context displayContext=app.createDisplayContext(display);
   windowContext=Build.VERSION.SDK_INT>=30?displayContext.createWindowContext(WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,null):displayContext;
   manager=windowContext.getSystemService(WindowManager.class);
   courseId=id;
   view=new ImageView(windowContext);
   view.setContentDescription("Retour à la course Mon Taxi Pro");
   view.setScaleType(ImageView.ScaleType.FIT_CENTER);
   view.setPadding(dp(3),dp(3),dp(3),dp(3));
   // Use the exact same foreground photo as the startup animation, sampled only for the small display.
   try(InputStream photo=app.getAssets().open("app/mercedes-foreground.webp")){
    BitmapFactory.Options options=new BitmapFactory.Options();
    options.inSampleSize=4;
    Bitmap bitmap=BitmapFactory.decodeStream(photo,null,options);
    if(bitmap!=null)view.setImageBitmap(bitmap);
    else view.setImageResource(android.R.drawable.ic_menu_directions);
   }catch(Exception e){view.setImageResource(android.R.drawable.ic_menu_directions);}
   GradientDrawable background=new GradientDrawable();background.setColor(0xff101319);background.setCornerRadius(dp(58));background.setStroke(dp(2),0xffe7f1ff);view.setBackground(background);
   params=new WindowManager.LayoutParams(dp(58),dp(58),WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,PixelFormat.TRANSLUCENT);
   params.gravity=Gravity.TOP|Gravity.LEFT;params.x=lastX==null?dp(12):lastX;params.y=lastY==null?dp(190):lastY;fit(false);
   view.setOnClickListener(v->returnToCourse());
   view.setOnTouchListener(new android.view.View.OnTouchListener(){
    float startX,startY;int initialX,initialY;boolean moved;
    @Override public boolean onTouch(android.view.View v,MotionEvent event){
     switch(event.getActionMasked()){
      case MotionEvent.ACTION_DOWN:startX=event.getRawX();startY=event.getRawY();initialX=params.x;initialY=params.y;moved=false;return true;
      case MotionEvent.ACTION_MOVE:
       int dx=Math.round(event.getRawX()-startX),dy=Math.round(event.getRawY()-startY);
       if(Math.abs(dx)+Math.abs(dy)>dp(8))moved=true;
       if(moved&&view!=null){params.x=initialX+dx;params.y=initialY+dy;fit(true);}
       return true;
      case MotionEvent.ACTION_UP:if(!moved)v.performClick();return true;
      case MotionEvent.ACTION_CANCEL:return true;
      default:return false;
     }
    }
   });
   manager.addView(view,params);
   windowContext.registerComponentCallbacks(configuration);
  }catch(Exception e){hide();}
 }
 private void returnToCourse(){
  String returning=courseId;
  if(returning==null)return;
  android.content.SharedPreferences state=app.getSharedPreferences("taxi_waze_refonte",Context.MODE_PRIVATE);
  if(!returning.equals(state.getString("activeCourse",null))){hide();return;}
  if(!state.edit().putString("returnCourse",returning).commit())return;
  try{
   Intent back=new Intent(app,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_REORDER_TO_FRONT|Intent.FLAG_ACTIVITY_SINGLE_TOP);
   app.startActivity(back);
   // The resumed Activity consumes the request after its WebView is ready.
  }catch(Exception ignored){/* Manual return also consumes the saved request. */}
 }
 void hide(){
  if(params!=null){lastX=params.x;lastY=params.y;}
  if(windowContext!=null)try{windowContext.unregisterComponentCallbacks(configuration);}catch(Exception ignored){}
  if(view!=null&&manager!=null)try{manager.removeView(view);}catch(Exception ignored){}
  view=null;params=null;courseId=null;manager=null;windowContext=null;
 }
}

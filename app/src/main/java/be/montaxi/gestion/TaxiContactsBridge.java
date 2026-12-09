package be.montaxi.gestion;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONArray;
import org.json.JSONObject;

/** Read-only contact selection, explicit calls/SMS, and dedicated Waze navigation. */
public final class TaxiContactsBridge {
 static final int CONTACT_PICK=72;
 private final Activity activity;
 private final WebView web;

 TaxiContactsBridge(Activity activity,WebView web){this.activity=activity;this.web=web;overlay=TaxiCourseOverlay.get(activity);overlay.attach(this);}
 private boolean trusted(){
  if(activity.isDestroyed()||activity.isFinishing())return false;
  String url=web.getUrl();if(url==null)return false;
  Uri uri=Uri.parse(url);
  return "file".equals(uri.getScheme())&&(uri.getAuthority()==null||uri.getAuthority().isEmpty())&&"/android_asset/index.html".equals(uri.getPath());
 }
 @JavascriptInterface public void dismissAddressKeyboard(){activity.runOnUiThread(()->{
  if(!trusted()||!activity.hasWindowFocus()||web.getWindowToken()==null)return;
  android.view.inputmethod.InputMethodManager ime=activity.getSystemService(android.view.inputmethod.InputMethodManager.class);
  if(ime!=null)ime.hideSoftInputFromWindow(web.getWindowToken(),0);
 });}
 private String pendingContactRequest;
 private void result(String mode,JSONArray contacts,String error){
  try{JSONObject data=new JSONObject();data.put("mode",mode);if("chosen".equals(mode)){data.put("requestId",pendingContactRequest);pendingContactRequest=null;}if(contacts!=null)data.put("contacts",contacts);if(error!=null)data.put("error",error);
   activity.runOnUiThread(()->{if(trusted())web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-contacts-result',{detail:"+data.toString()+"}))",null);});
  }catch(Exception ignored){}
 }
 private JSONObject contact(Cursor cursor)throws Exception{
  JSONObject c=new JSONObject();c.put("nativeId",cursor.getString(0));c.put("name",cursor.getString(1));c.put("phone",cursor.getString(2));return c;
 }
 @JavascriptInterface public void pickDrivers(String requestId){pickContacts(requestId,true);}
 @JavascriptInterface public void pick(String requestId){pickContacts(requestId,false);}
 private void pickContacts(String requestId,boolean multiple){activity.runOnUiThread(()->{
  if(!trusted()||requestId==null||!requestId.matches("[a-zA-Z0-9_-]{1,80}")||pendingContactRequest!=null)return;
  pendingContactRequest=requestId;
  try{Intent intent=new Intent(Intent.ACTION_PICK,ContactsContract.CommonDataKinds.Phone.CONTENT_URI);if(multiple)intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);activity.startActivityForResult(intent,CONTACT_PICK);}
  catch(Exception e){result("chosen",null,"Le sélecteur de contacts n’est pas disponible.");}
 });}
 void picked(int code,Intent data){
  if(pendingContactRequest==null)return;
  if(code!=Activity.RESULT_OK||data==null||(data.getData()==null&&data.getClipData()==null)){result("chosen",null,"Import annulé.");return;}
  if(!trusted())return;
  try{
   java.util.LinkedHashSet<Uri> uris=new java.util.LinkedHashSet<>();
   if(data.getClipData()!=null)for(int n=0;n<data.getClipData().getItemCount();n++)uris.add(data.getClipData().getItemAt(n).getUri());
   if(data.getData()!=null)uris.add(data.getData());
   JSONArray contacts=new JSONArray();
   for(Uri uri:uris){
    if(uri==null||!"content".equals(uri.getScheme())||!ContactsContract.AUTHORITY.equals(uri.getAuthority()))throw new IllegalArgumentException();
    try(Cursor cursor=activity.getContentResolver().query(uri,new String[]{ContactsContract.CommonDataKinds.Phone.CONTACT_ID,ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,ContactsContract.CommonDataKinds.Phone.NUMBER},null,null,null)){
     if(cursor!=null&&cursor.moveToFirst())contacts.put(contact(cursor));
    }
   }
   result("chosen",contacts,null);
  }catch(Exception e){result("chosen",null,"Ce contact n’a pas pu être importé.");}
 }
 @JavascriptInterface public void editLinkedContact(String id,String name,String phone){activity.runOnUiThread(()->{
  if(!trusted()||id==null||!id.matches("[1-9][0-9]{0,17}")||name==null||name.length()>160||phone==null||!phone.matches("[+]?[0-9]{3,20}"))return;
  Uri uri=android.content.ContentUris.withAppendedId(ContactsContract.Contacts.CONTENT_URI,Long.parseLong(id));
  Intent edit=new Intent(Intent.ACTION_EDIT).setDataAndType(uri,ContactsContract.Contacts.CONTENT_ITEM_TYPE);
  edit.putExtra(ContactsContract.Intents.Insert.NAME,name);
  edit.putExtra(ContactsContract.Intents.Insert.PHONE,phone);
  edit.putExtra("finishActivityOnSaveCompleted",true);
  try{activity.startActivity(edit);}catch(android.content.ActivityNotFoundException|SecurityException ex){
   android.widget.Toast.makeText(activity,"Impossible d’ouvrir cette fiche Samsung.",android.widget.Toast.LENGTH_LONG).show();
  }
 });}
 private final TaxiCourseOverlay overlay;
 private TaxiGooglePlaces places;
 private int navigationSequence=0;
 private String armedCourse,armedLeg,navigationCourse,navigationLeg;
 @JavascriptInterface public void armWazeArrival(String id,String leg){activity.runOnUiThread(()->{
  armedCourse=null;armedLeg=null;
  if(trusted()&&validCourseId(id)&&leg!=null&&!leg.isEmpty()&&leg.length()<=1100){armedCourse=id;armedLeg=leg;navigationCourse=id;navigationLeg=leg;}
 });}
 private void clearWazeArrival(){
  activity.getSystemService(android.app.NotificationManager.class).cancel(TaxiArrivalService.ARRIVED_NOTIFICATION);
  wazeState().edit().remove("returnCourse").remove("arrivalCourse").remove("arrivalLeg").remove("arrivalAt").remove("arrivalSession").apply();
 }
 private android.content.SharedPreferences wazeState(){return activity.getSharedPreferences("taxi_waze_refonte",Activity.MODE_PRIVATE);}
 private boolean validCourseId(String id){return id!=null&&id.matches("[a-zA-Z0-9_-]{1,80}");}
 private void dispatch(String event,JSONObject detail){
  if(trusted())web.evaluateJavascript("window.dispatchEvent(new CustomEvent("+JSONObject.quote(event)+",{detail:"+detail.toString()+"}))",null);
 }
 private void wazeResult(String id,String status,boolean overlay,String error){wazeResult(id,status,overlay,error,null);}
 private void wazeResult(String id,String status,boolean overlay,String error,String tracking){
  try{JSONObject d=new JSONObject();if(tracking!=null)d.put("tracking",tracking);d.put("courseId",id);d.put("status",status);d.put("overlay",overlay);if(error!=null)d.put("error",error);dispatch("taxi-waze-result",d);}catch(Exception ignored){}
 }
 private static final long WAZE_FOCUS_WAIT_MS=1600;
 static final int ARRIVAL_LOCATION_PERMISSION=173;
 private boolean arrivalPermissionAsked;
 private String waitingCourse;
 private Uri waitingUri;
 private int waitingSequence;
 void onArrivalLocationPermission(){if(waitingUri!=null){
  String id=waitingCourse;Uri uri=waitingUri;int seq=waitingSequence;waitingUri=null;waitingCourse=null;
  routeWaze(id,seq,uri);
 }}

 private final android.os.Handler wazeHandler=new android.os.Handler(android.os.Looper.getMainLooper());
 private boolean currentWaze(String courseId,int seq){
  return trusted()&&seq==navigationSequence&&courseId.equals(wazeState().getString("activeCourse",null));
 }
 private int beginWaze(String courseId){
  activateBubble(courseId);
  return ++navigationSequence;
 }
 private void openWhenFocused(String courseId,int seq,Uri uri,long deadline){
  TaxiWazeFlow.Decision decision=TaxiWazeFlow.decide(currentWaze(courseId,seq),activity.hasWindowFocus(),android.os.SystemClock.uptimeMillis(),deadline);
  if(decision==TaxiWazeFlow.Decision.DROP)return;
  if(decision==TaxiWazeFlow.Decision.OPEN){
   if(uri.getQueryParameter("ll")!=null&&courseId.equals(armedCourse)&&!arrivalPermissionAsked
       &&activity.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
    arrivalPermissionAsked=true;waitingCourse=courseId;waitingUri=uri;waitingSequence=seq;
    activity.requestPermissions(new String[]{android.Manifest.permission.ACCESS_FINE_LOCATION,android.Manifest.permission.ACCESS_COARSE_LOCATION},ARRIVAL_LOCATION_PERMISSION);
    return;
   }
   openWaze(courseId,uri);return;
  }
  if(decision==TaxiWazeFlow.Decision.WARN){
   wazeResult(courseId,"error",false,"Waze n’a pas pu s’ouvrir. Reviens sur la course et touche « Ouvrir Waze ».");
   return;
  }
  wazeHandler.postDelayed(()->openWhenFocused(courseId,seq,uri,deadline),120);
 }
 private void routeWaze(String id,int seq,Uri uri){
  openWhenFocused(id,seq,uri,android.os.SystemClock.uptimeMillis()+WAZE_FOCUS_WAIT_MS);
 }
 private static Uri addressWazeUri(String address,boolean navigate){
  Uri.Builder url=new Uri.Builder().scheme("https").authority("waze.com").path("/ul").appendQueryParameter("q",address);
  return (navigate?url.appendQueryParameter("navigate","yes"):url).build();
 }
 @JavascriptInterface public void navigateWaze(String courseId,String destination){activity.runOnUiThread(()->{
  if(!trusted()||!validCourseId(courseId))return;
  String address=destination==null?"":destination.trim();
  if(address.isEmpty()||address.length()>250){wazeResult(courseId,"error",false,"Adresse de navigation invalide.");return;}
  final int seq=beginWaze(courseId);
  final java.util.concurrent.atomic.AtomicBoolean delivered=new java.util.concurrent.atomic.AtomicBoolean();
  Runnable timeout=()->{if(delivered.compareAndSet(false,true)&&currentWaze(courseId,seq))
   routeWaze(courseId,seq,addressWazeUri(address,true));};
  wazeHandler.postDelayed(timeout,6500);
  new Thread(()->{
   android.location.Address resolved=activity instanceof MainActivity main?main.exactOfflineTaxiAddress(address):null;
   if(resolved==null)try{
    java.util.List<android.location.Address> matches=new android.location.Geocoder(activity,java.util.Locale.getDefault()).getFromLocationName(address,2);
    if(matches!=null&&matches.size()==1&&matches.get(0).hasLatitude()&&matches.get(0).hasLongitude())resolved=matches.get(0);
    else if(matches!=null)for(android.location.Address candidate:matches){
     if(!candidate.hasLatitude()||!candidate.hasLongitude())continue;
     String line=candidate.getAddressLine(0);
     if(line!=null&&line.trim().equalsIgnoreCase(address)){if(resolved!=null){resolved=null;break;}resolved=candidate;}
    }
   }catch(Exception ignored){}
   final android.location.Address point=resolved;
   activity.runOnUiThread(()->{
    if(!delivered.compareAndSet(false,true))return;
    wazeHandler.removeCallbacks(timeout);
    if(!currentWaze(courseId,seq))return;
    if(point==null){routeWaze(courseId,seq,addressWazeUri(address,true));return;}
    routeWaze(courseId,seq,coordinatesUri(point.getLatitude(),point.getLongitude()));
   });
  },"taxi-address-geocode").start();
 });}
 @JavascriptInterface public void navigateWazeSearch(String courseId,String address){activity.runOnUiThread(()->{
  if(!trusted()||!validCourseId(courseId)||address==null||address.trim().isEmpty()||address.length()>250)return;
  int seq=beginWaze(courseId);
  routeWaze(courseId,seq,addressWazeUri(address.trim(),false));
 });}
 @JavascriptInterface public void navigateWazeBru(String courseId,boolean pickup){activity.runOnUiThread(()->{
  if(!trusted()||!validCourseId(courseId))return;
  int seq=beginWaze(courseId);
  routeWaze(courseId,seq,Uri.parse(pickup?TaxiBrusselsAirport.PICKUP_WAZE_URL:TaxiBrusselsAirport.WAZE_URL));
 });}
 @JavascriptInterface public void navigateWazeLuxembourg(String courseId){activity.runOnUiThread(()->{
  if(!trusted()||!validCourseId(courseId))return;
  int seq=beginWaze(courseId);
  routeWaze(courseId,seq,Uri.parse(TaxiLuxembourgSquare.WAZE_URL));
 });}
 private static boolean validCoordinates(double lat,double lon){return Double.isFinite(lat)&&Double.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;}
 private static Uri coordinatesUri(double lat,double lon){
  return new Uri.Builder().scheme("https").authority("waze.com").path("/ul").appendQueryParameter("ll",lat+","+lon).appendQueryParameter("navigate","yes").build();
 }
 @JavascriptInterface public void navigateWazeCoordinates(String courseId,double lat,double lon){activity.runOnUiThread(()->{
  if(!trusted()||!validCourseId(courseId))return;
  if(!validCoordinates(lat,lon)){wazeResult(courseId,"error",false,"Point GPS invalide.");return;}
  int seq=beginWaze(courseId);
  routeWaze(courseId,seq,coordinatesUri(lat,lon));
 });}
 @JavascriptInterface public void openSavedPlaceWaze(String query,boolean hasPoint,double lat,double lon){activity.runOnUiThread(()->{
  if(!trusted()||!activity.hasWindowFocus())return;
  Uri.Builder url=new Uri.Builder().scheme("https").authority("waze.com").path("/ul");
  if(hasPoint&&validCoordinates(lat,lon))url.appendQueryParameter("ll",lat+","+lon);
  else if(query!=null&&!query.trim().isEmpty()&&query.length()<=250)url.appendQueryParameter("q",query.trim());
  try{activity.startActivity(new Intent(Intent.ACTION_VIEW,url.build()).setPackage("com.waze"));}
  catch(RuntimeException e){dispatch("taxi-waze-point-error",new JSONObject());}
 });}
 @JavascriptInterface public void pasteWazePoint(){activity.runOnUiThread(()->{
  if(!trusted()||!activity.hasWindowFocus())return;
  String result="";
  try{
   android.content.ClipboardManager clipboard=activity.getSystemService(android.content.ClipboardManager.class);
   android.content.ClipData clip=clipboard.getPrimaryClip();
   if(clip!=null&&clip.getItemCount()>0){
    CharSequence text=clip.getItemAt(0).getText();
    if(text!=null&&text.length()<=2000)result=text.toString();
   }
   dispatch("taxi-waze-point-paste",new JSONObject().put("text",result));
  }catch(Exception ignored){}
 });}
 @JavascriptInterface public void navigateAppWazeCoordinates(double lat,double lon){activity.runOnUiThread(()->{
  if(!trusted()||!validCoordinates(lat,lon)||!activity.hasWindowFocus())return;
  ++navigationSequence;openAppWaze(coordinatesUri(lat,lon));
 });}
 @JavascriptInterface public void navigateWazePlace(String courseId,String placeId){activity.runOnUiThread(()->{
  if(!trusted()||!validCourseId(courseId))return;
  if(!TaxiGooglePlaces.validPlaceId(placeId)){wazeResult(courseId,"error",false,"Lieu invalide.");return;}
  final int seq=beginWaze(courseId);
  if(places==null)places=new TaxiGooglePlaces(activity);
  places.coordinates(placeId,point->{
   if(!currentWaze(courseId,seq))return;
   if(point==null){wazeResult(courseId,"error",false,"Point Google indisponible. Tu peux rechercher l’adresse dans Waze.");return;}
   String coordinates=Double.toString(point.latitude)+","+Double.toString(point.longitude);
   routeWaze(courseId,seq,new Uri.Builder().scheme("https").authority("waze.com").path("/ul").appendQueryParameter("ll",coordinates).appendQueryParameter("navigate","yes").build());
  });
 });}
 private void openWaze(String courseId,Uri uri){
  Intent intent=new Intent(Intent.ACTION_VIEW,uri);
  intent.setPackage("com.waze");
  boolean overlayVisible=false;
  try{
   overlayVisible=overlay.isShowing(courseId);
   activity.stopService(new Intent(activity,TaxiArrivalService.class));
   clearWazeArrival();
   String leg=courseId.equals(armedCourse)?armedLeg:null;
   armedCourse=null;armedLeg=null;
   String ll=uri.getQueryParameter("ll");
   String tracking="unavailable";
   if(ll!=null&&leg!=null)try{
    if(activity.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED)
     throw new SecurityException("precise location permission missing");
    android.location.LocationManager gps=activity.getSystemService(android.location.LocationManager.class);
    if(gps==null||!gps.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER))throw new IllegalStateException("GPS disabled");
    String[] xy=ll.split(",");
    String session=java.util.UUID.randomUUID().toString();
    wazeState().edit().putString("arrivalSession",session).apply();
    Intent monitor=new Intent(activity,TaxiArrivalService.class).putExtra("course",courseId).putExtra("lat",Double.parseDouble(xy[0])).putExtra("lon",Double.parseDouble(xy[1])).putExtra("leg",leg).putExtra("session",session);
    activity.startForegroundService(monitor);tracking="armed";
   }catch(Exception unavailable){android.util.Log.w("TaxiArrival","tracking_not_armed");wazeState().edit().remove("arrivalSession").apply();}
   activity.startActivity(intent);
   if(!overlayVisible)android.widget.Toast.makeText(activity,"Retour manuel à Mon Taxi Pro possible. Autorise le bouton flottant pour la prochaine navigation.",android.widget.Toast.LENGTH_LONG).show();
   wazeResult(courseId,"opened",overlayVisible,null,tracking);
  }catch(Exception e){
   activity.stopService(new Intent(activity,TaxiArrivalService.class));clearWazeArrival();
   wazeResult(courseId,"error",overlay.isShowing(courseId),"Waze indisponible. La course reste enregistrée : ouvre Waze et saisis l’adresse si nécessaire.");
  }
 }
 // Navigation Appli : indépendante des courses Pro, préserve une éventuelle course active.
 private void appWazeResult(String error){
  try{JSONObject d=new JSONObject();if(error!=null)d.put("error",error);dispatch("taxi-app-waze-result",d);}catch(Exception ignored){}
 }
 private void openAppWaze(Uri uri){
  try{activity.startActivity(new Intent(Intent.ACTION_VIEW,uri).setPackage("com.waze"));appWazeResult(null);}
  catch(Exception ex){appWazeResult("Waze indisponible. La recette n’a pas été modifiée.");}
 }
 @JavascriptInterface public void navigateAppWaze(String destination){activity.runOnUiThread(()->{
  if(!trusted())return;
  String address=destination==null?"":destination.trim();
  if(address.isEmpty()||address.length()>250){appWazeResult("Destination invalide.");return;}
  ++navigationSequence;
  openAppWaze(new Uri.Builder().scheme("https").authority("waze.com").path("/ul").appendQueryParameter("q",address).appendQueryParameter("navigate","yes").build());
 });}
 @JavascriptInterface public void navigateAppWazeBru(){activity.runOnUiThread(()->{
  if(!trusted())return;
  ++navigationSequence;openAppWaze(Uri.parse(TaxiBrusselsAirport.WAZE_URL));
 });}
 @JavascriptInterface public void navigateAppWazeLuxembourg(){activity.runOnUiThread(()->{
  if(!trusted())return;
  ++navigationSequence;openAppWaze(Uri.parse(TaxiLuxembourgSquare.WAZE_URL));
 });}
 @JavascriptInterface public void navigateAppWazePlace(String placeId){activity.runOnUiThread(()->{
  if(!trusted()||!TaxiGooglePlaces.validPlaceId(placeId))return;
  final int seq=++navigationSequence;
  if(places==null)places=new TaxiGooglePlaces(activity);
  places.coordinates(placeId,point->{
   if(!trusted()||seq!=navigationSequence||!activity.hasWindowFocus())return;
   if(point==null){appWazeResult("Lieu Google indisponible.");return;}
   openAppWaze(new Uri.Builder().scheme("https").authority("waze.com").path("/ul").appendQueryParameter("ll",Double.toString(point.latitude)+","+Double.toString(point.longitude)).appendQueryParameter("navigate","yes").build());
  });
 });}
 @JavascriptInterface public void cancelWazeLookup(){activity.runOnUiThread(()->{if(trusted())++navigationSequence;});}
 @JavascriptInterface public void enableWazeOverlay(){activity.runOnUiThread(()->{
  if(!trusted())return;
  if(android.provider.Settings.canDrawOverlays(activity)){android.widget.Toast.makeText(activity,"Bouton flottant autorisé.",android.widget.Toast.LENGTH_SHORT).show();return;}
  try{activity.startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+activity.getPackageName())));}
  catch(Exception e){android.widget.Toast.makeText(activity,"Autorisation du bouton flottant indisponible.",android.widget.Toast.LENGTH_LONG).show();}
 });}
 @JavascriptInterface public void requestWazeReturn(){activity.runOnUiThread(()->{
  if(!trusted())return;
  android.content.SharedPreferences prefs=wazeState();
  String id=prefs.getString("returnCourse",null),arrived=prefs.getString("arrivalCourse",null);
  String leg=prefs.getString("arrivalLeg",null);
  long age=android.os.SystemClock.elapsedRealtime()-prefs.getLong("arrivalAt",0);
  boolean fresh=validCourseId(arrived)&&arrived.equals(prefs.getString("activeCourse",null))&&leg!=null&&age>=0&&age<=14400000;
  if(arrived!=null&&!fresh)prefs.edit().remove("arrivalCourse").remove("arrivalLeg").remove("arrivalAt").apply();
  if(!validCourseId(id)&&fresh)id=arrived;
  if(validCourseId(id))try{
   JSONObject d=new JSONObject();d.put("courseId",id);
   if(fresh&&id.equals(arrived))d.put("arrivalLeg",leg);
   dispatch("taxi-return-active-course",d);
  }catch(Exception ignored){}
 });}
 @JavascriptInterface public void logArrivalScreen(String id){activity.runOnUiThread(()->{
  if(trusted()&&validCourseId(id))android.util.Log.i("TaxiArrival","arrival_screen_opened");
 });}
 @JavascriptInterface public void ackWazeReturn(String id){activity.runOnUiThread(()->{
  if(!trusted()||!validCourseId(id))return;
  android.content.SharedPreferences prefs=wazeState();
  android.content.SharedPreferences.Editor edit=prefs.edit();
  if(id.equals(prefs.getString("returnCourse",null)))edit.remove("returnCourse");
  if(id.equals(prefs.getString("arrivalCourse",null)))edit.remove("arrivalCourse").remove("arrivalLeg").remove("arrivalAt");
  edit.apply();
  if(id.equals(prefs.getString("activeCourse",null)))activity.getSystemService(android.app.NotificationManager.class).cancel(TaxiArrivalService.ARRIVED_NOTIFICATION);
 });}
 private void activateBubble(String id){
  if(!validCourseId(id))return;
  if(!id.equals(wazeState().getString("activeCourse",null)))++navigationSequence;
  wazeState().edit().putString("activeCourse",id).apply();
  overlay.show(id);
 }
 @JavascriptInterface public void activateCourseBubble(String id){activity.runOnUiThread(()->{
  if(trusted())activateBubble(id);
 });}
 @JavascriptInterface public void syncWazeCourses(String raw,String routeState){activity.runOnUiThread(()->{
  if(!trusted()||raw==null)return;
  try{
   JSONArray ids=new JSONArray(raw);
   String active=wazeState().getString("activeCourse",null);
   if(!validCourseId(active))return;
   boolean found=false;
   for(int i=0;i<ids.length();i++)if(active.equals(ids.optString(i))){found=true;break;}
   if(!found){
    ++navigationSequence;
    activity.stopService(new Intent(activity,TaxiArrivalService.class));
    activity.getSystemService(android.app.NotificationManager.class).cancel(TaxiArrivalService.ARRIVED_NOTIFICATION);
    wazeState().edit().remove("activeCourse").remove("returnCourse").remove("arrivalCourse").remove("arrivalLeg").remove("arrivalAt").remove("arrivalSession").apply();
    overlay.hide();
   }else {
    if(routeState!=null&&TaxiWazeFlow.routeChanged(active,navigationCourse,navigationLeg,new JSONObject(routeState).optString(active,null))){
     ++navigationSequence;armedCourse=null;armedLeg=null;navigationCourse=null;navigationLeg=null;
     activity.stopService(new Intent(activity,TaxiArrivalService.class));clearWazeArrival();
    }
    overlay.show(active);
   }
  }catch(Exception ignored){}
 });}
 // Activity recreation must not remove the application-owned overlay.
 void detachOverlay(){overlay.detach(this);}
 @JavascriptInterface public void open(String url){activity.runOnUiThread(()->{
  if(!trusted()||url==null)return;
  try{Uri uri=Uri.parse(url);String scheme=uri.getScheme();Intent intent;
   if("tel".equals(scheme)&&uri.getSchemeSpecificPart().matches("\\+?[0-9]{3,20}"))intent=new Intent(Intent.ACTION_DIAL,uri);
   else if("https".equals(scheme)&&"wa.me".equals(uri.getEncodedAuthority())
       &&uri.getPath()!=null&&uri.getPath().matches("/[1-9][0-9]{6,14}")
       &&uri.getFragment()==null){
    Uri.Builder target=new Uri.Builder().scheme("https").authority("wa.me").appendPath(uri.getPath().substring(1));
    if(uri.getEncodedQuery()!=null){
     if(!uri.getQueryParameterNames().equals(java.util.Collections.singleton("text"))
         ||uri.getQueryParameters("text").size()!=1)return;
     String text=uri.getQueryParameter("text");
     if(text==null||text.isEmpty()||text.length()>2000)return;
     target.appendQueryParameter("text",text);
    }
    intent=new Intent(Intent.ACTION_VIEW,target.build()).setPackage("com.whatsapp");
    try{activity.startActivity(intent);return;}
    catch(android.content.ActivityNotFoundException unavailable){intent.setPackage("com.whatsapp.w4b");}
   }
   else if("sms".equals(scheme)){
    String raw=url.substring(4);int mark=raw.indexOf('?');String number=mark<0?raw:raw.substring(0,mark);
    if(!number.matches("\\+?[0-9]{3,20}"))return;
    intent=new Intent(Intent.ACTION_SENDTO,Uri.parse("smsto:"+number));
    if(mark>=0&&raw.substring(mark+1).startsWith("body="))intent.putExtra("sms_body",Uri.decode(raw.substring(mark+6)));
   }else return;
   activity.startActivity(intent);
  }catch(Exception e){result("open",null,"Aucune application compatible n’a pu être ouverte.");}
 });}
}

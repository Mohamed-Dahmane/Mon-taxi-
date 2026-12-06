package be.montaxi.gestion;

import android.content.Context;
import com.google.android.gms.maps.model.LatLng;
import com.google.android.libraries.places.api.Places;
import com.google.android.libraries.places.api.model.CircularBounds;
import com.google.android.libraries.places.api.model.Place;
import com.google.android.libraries.places.api.net.FindAutocompletePredictionsRequest;
import com.google.android.libraries.places.api.net.FetchPlaceRequest;
import com.google.android.libraries.places.api.net.PlacesClient;
import com.google.android.libraries.places.api.net.SearchNearbyRequest;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Arrays;
import java.util.Locale;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import android.os.Handler;
import android.os.Looper;

/** Google Places (New): only transient lookup results; the restricted key never crosses the WebView bridge. */
final class TaxiGooglePlaces {
 interface Result { void complete(JSONArray rows, boolean success); }
 interface Coordinates { void complete(LatLng point); }
 static boolean validPlaceId(String id){return id!=null&&id.matches("[A-Za-z0-9_-]{1,512}");}
 private final Context context;
 private PlacesClient client;
 private boolean blockedNoticeShown;
 private boolean reserveRequest(){
  android.content.SharedPreferences prefs=context.getSharedPreferences("taxi_places_budget_v1",Context.MODE_PRIVATE);
  TaxiPlacesBudget.Decision d=TaxiPlacesBudget.reserve(new TaxiPlacesBudget.Store(){
   public String month(){return prefs.getString("month",null);}
   public int count(){return prefs.getInt("count",0);}
   public boolean save(String month,int count){return prefs.edit().putString("month",month).putInt("count",count).commit();}
  },java.time.YearMonth.now(java.time.ZoneOffset.UTC));
  if(d==TaxiPlacesBudget.Decision.WARN)notifyBudget("Google Places : 800 requêtes sur 1 000 utilisées ce mois-ci.");
  if(d==TaxiPlacesBudget.Decision.LAST)notifyBudget("Google Places : plafond mensuel de 1 000 atteint. Recherche de secours disponible.");
  if(d==TaxiPlacesBudget.Decision.BLOCK||d==TaxiPlacesBudget.Decision.STORAGE_ERROR){
   if(!blockedNoticeShown){blockedNoticeShown=true;notifyBudget(d==TaxiPlacesBudget.Decision.BLOCK?"Google Places suspendu : limite mensuelle ou date à vérifier.":"Google Places suspendu : compteur indisponible.");}
   return false;
  }
  blockedNoticeShown=false;return true;
 }
 private void notifyBudget(String message){new Handler(Looper.getMainLooper()).post(()->android.widget.Toast.makeText(context,message,android.widget.Toast.LENGTH_LONG).show());}
 TaxiGooglePlaces(Context context){this.context=context.getApplicationContext();}
 boolean configured(){return !BuildConfig.PLACES_API_KEY.isEmpty();}
 private PlacesClient client(){
  if(client==null){
   if(!Places.isInitialized())Places.initializeWithNewPlacesApiEnabled(context,BuildConfig.PLACES_API_KEY,Locale.FRANCE);
   client=Places.createClient(context);
  }
  return client;
 }
 private Result bounded(Result done){
  AtomicBoolean delivered=new AtomicBoolean(false);
  Handler handler=new Handler(Looper.getMainLooper());
  Runnable timeout=()->{if(delivered.compareAndSet(false,true))done.complete(new JSONArray(),false);};
  handler.postDelayed(timeout,12000);
  return (rows,success)->{if(delivered.compareAndSet(false,true)){handler.removeCallbacks(timeout);done.complete(rows,success);}};
 }
 private static boolean readableLabel(String label){
  return label!=null&&!label.trim().isEmpty()&&!label.trim().matches("[-+]?\\d{1,3}(?:[.,]\\d+)?\\s*[,;\\s]\\s*[-+]?\\d{1,3}(?:[.,]\\d+)?");
 }
 void nearby(double lat,double lon,Result completion){
  Result done=bounded(completion);
  try{
   SearchNearbyRequest request=SearchNearbyRequest.builder(
    CircularBounds.newInstance(new LatLng(lat,lon),150),
    Arrays.asList(Place.Field.ID,Place.Field.DISPLAY_NAME,Place.Field.LOCATION,Place.Field.TYPES))
    .setIncludedTypes(Arrays.asList("lodging","hotel","hospital","train_station","transit_station","airport","tourist_attraction","convention_center","government_office","restaurant","shopping_mall"))
    .setRankPreference(SearchNearbyRequest.RankPreference.DISTANCE)
    .setMaxResultCount(20)
    .build();
   if(!configured()||!reserveRequest()){done.complete(new JSONArray(),false);return;}
   client().searchNearby(request).addOnSuccessListener(response->{
    JSONArray rows=new JSONArray();
    try{
     for(Place place:response.getPlaces()){
      LatLng point=place.getLocation();String name=place.getDisplayName();
      if(point==null||!readableLabel(name)||!validPlaceId(place.getId()))continue;
      List<String> types=place.getPlaceTypes();
      if(types==null||(!types.contains("establishment")&&!types.contains("point_of_interest")))continue;
      JSONObject item=new JSONObject(),tags=new JSONObject();
      tags.put("name",name);item.put("tags",tags);item.put("placeId",place.getId());item.put("types",new JSONArray(types));item.put("lat",point.latitude);item.put("lon",point.longitude);
      rows.put(item);
     }
     done.complete(rows,true);
    }catch(Exception e){done.complete(new JSONArray(),false);}
   }).addOnFailureListener(error->done.complete(new JSONArray(),false));
  }catch(Exception e){done.complete(new JSONArray(),false);}
 }
 void autocomplete(String query,LatLng origin,Result completion){
  Result done=bounded(completion);
  try{
   // Predictions are transient; a selected POI ID can be resolved later without storing its Google label.
   FindAutocompletePredictionsRequest.Builder builder=FindAutocompletePredictionsRequest.builder()
    .setQuery(query).setRegionCode("BE");
   if(origin!=null)builder.setOrigin(origin).setLocationBias(CircularBounds.newInstance(origin,25000));
   FindAutocompletePredictionsRequest request=builder.build();
   if(!configured()||!reserveRequest()){done.complete(new JSONArray(),false);return;}
   client().findAutocompletePredictions(request).addOnSuccessListener(response->{
    JSONArray rows=new JSONArray();
    try{
     for(var prediction:response.getAutocompletePredictions()){
      String label=prediction.getFullText(null).toString().trim();if(!readableLabel(label)||!validPlaceId(prediction.getPlaceId()))continue;
      JSONObject item=new JSONObject();item.put("label",label);item.put("placeId",prediction.getPlaceId());
      // Keep the returned ranking; types are only used to identify the kind of suggestion.
      item.put("types",new JSONArray(prediction.getTypes()));
      if(prediction.getDistanceMeters()!=null)item.put("distanceMeters",prediction.getDistanceMeters());
      rows.put(item);
     }
     done.complete(rows,true);
    }catch(Exception e){done.complete(new JSONArray(),false);}
   }).addOnFailureListener(error->done.complete(new JSONArray(),false));
  }catch(Exception e){done.complete(new JSONArray(),false);}
 }
 // Resolve only the location when navigation or arrival needs it. Never cache the coordinates.
 void coordinates(String id,Coordinates completion){
  AtomicBoolean delivered=new AtomicBoolean(false);
  Handler handler=new Handler(Looper.getMainLooper());
  Runnable timeout=()->{if(delivered.compareAndSet(false,true))completion.complete(null);};
  handler.postDelayed(timeout,12000);
  Coordinates done=point->{if(delivered.compareAndSet(false,true)){handler.removeCallbacks(timeout);completion.complete(point);}};
  if(!configured()||!validPlaceId(id)){done.complete(null);return;}
  try{
   if(!reserveRequest()){done.complete(null);return;}
   client().fetchPlace(FetchPlaceRequest.builder(id,Arrays.asList(Place.Field.LOCATION)).build())
    .addOnSuccessListener(response->done.complete(response.getPlace().getLocation()))
    .addOnFailureListener(error->done.complete(null));
  }catch(Exception e){done.complete(null);}
 }

}

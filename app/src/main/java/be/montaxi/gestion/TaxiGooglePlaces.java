package be.montaxi.gestion;

import android.content.Context;
import com.google.android.gms.maps.model.LatLng;
import com.google.android.libraries.places.api.Places;
import com.google.android.libraries.places.api.model.CircularBounds;
import com.google.android.libraries.places.api.model.Place;
import com.google.android.libraries.places.api.net.FindAutocompletePredictionsRequest;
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
 private final Context context;
 private PlacesClient client;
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
    Arrays.asList(Place.Field.DISPLAY_NAME,Place.Field.LOCATION,Place.Field.TYPES))
    .setRankPreference(SearchNearbyRequest.RankPreference.DISTANCE)
    .setMaxResultCount(20)
    .build();
   client().searchNearby(request).addOnSuccessListener(response->{
    JSONArray rows=new JSONArray();
    try{
     for(Place place:response.getPlaces()){
      LatLng point=place.getLocation();String name=place.getDisplayName();
      if(point==null||!readableLabel(name))continue;
      List<String> types=place.getPlaceTypes();
      if(types==null||(!types.contains("establishment")&&!types.contains("point_of_interest")))continue;
      JSONObject item=new JSONObject(),tags=new JSONObject();
      tags.put("name",name);item.put("tags",tags);item.put("lat",point.latitude);item.put("lon",point.longitude);
      rows.put(item);
     }
     done.complete(rows,true);
    }catch(Exception e){done.complete(new JSONArray(),false);}
   }).addOnFailureListener(error->done.complete(new JSONArray(),false));
  }catch(Exception e){done.complete(new JSONArray(),false);}
 }
 void autocomplete(String query,Result completion){
  Result done=bounded(completion);
  try{
   // A prediction is accepted as editable text, without an additional Place Details lookup.
   // No session token is opened when no paid/details completion is needed.
   FindAutocompletePredictionsRequest request=FindAutocompletePredictionsRequest.builder()
    .setQuery(query).setRegionCode("BE").build();
   client().findAutocompletePredictions(request).addOnSuccessListener(response->{
    JSONArray rows=new JSONArray();
    try{
     for(var prediction:response.getAutocompletePredictions()){
      String label=prediction.getFullText(null).toString().trim();if(!readableLabel(label))continue;
      JSONObject item=new JSONObject();item.put("label",label);
      // Keep the returned ranking; types are only used to identify the kind of suggestion.
      item.put("types",new JSONArray(prediction.getTypes()));rows.put(item);
     }
     done.complete(rows,true);
    }catch(Exception e){done.complete(new JSONArray(),false);}
   }).addOnFailureListener(error->done.complete(new JSONArray(),false));
  }catch(Exception e){done.complete(new JSONArray(),false);}
 }
}

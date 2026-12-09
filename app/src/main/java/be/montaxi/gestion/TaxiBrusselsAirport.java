package be.montaxi.gestion;

// Keep the existing pickup; arrival is the distinct point shared in Waze (hu151tct9s).
final class TaxiBrusselsAirport {
 static final String PICKUP_WAZE_URL="https://waze.com/ul?ll=50.897276,4.479053&navigate=yes";
 static final double LATITUDE=50.8971906;
 static final double LONGITUDE=4.4791818;
 static final String WAZE_URL="https://waze.com/ul?ll="+LATITUDE+","+LONGITUDE+"&navigate=yes";
 private TaxiBrusselsAirport(){}
}

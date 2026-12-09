package be.montaxi.gestion;

/** Pure decision logic shared with the foreground service. No speed requirement. */
final class TaxiArrivalGate {
 private long first=-1;
 private double firstLat,firstLon;
 void clear(){first=-1;}
 private static boolean coordinate(double lat,double lon){return Double.isFinite(lat)&&Double.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;}
 static double metres(double a,double b,double c,double d){
  double dy=Math.toRadians(c-a),dx=Math.toRadians(d-b);
  double h=Math.pow(Math.sin(dy/2),2)+Math.cos(Math.toRadians(a))*Math.cos(Math.toRadians(c))*Math.pow(Math.sin(dx/2),2);
  return 12742000*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
 }
 boolean accept(double lat,double lon,double targetLat,double targetLon,float accuracy,long observed,long now){
  long age=now-observed;
  if(observed<=0||age<0||age>10000000000L||!coordinate(lat,lon)||!coordinate(targetLat,targetLon)||!Float.isFinite(accuracy)||accuracy<=0||accuracy>30
     ||metres(lat,lon,targetLat,targetLon)>Math.min(30,Math.max(10,accuracy))){clear();return false;}
  long delta=observed-first;
  if(first>=0&&delta<2000000000L)return false;
  boolean arrived=first>=0&&delta<=10000000000L&&metres(firstLat,firstLon,lat,lon)<=15;
  first=observed;firstLat=lat;firstLon=lon;return arrived;
 }
}

package be.montaxi.gestion;

/** Session-scoped GPS gate. A fresh reliable sample inside 30 m is sufficient. */
final class TaxiArrivalGate {
 private static final double RADIUS=30, EARTH=6371000;
 private long previous=-1;
 private double previousLat,previousLon;
 private boolean delivered;
 void clear(){previous=-1;delivered=false;}
 void breakTrack(){previous=-1;}
 private static boolean coordinate(double lat,double lon){return Double.isFinite(lat)&&Double.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;}
 static double metres(double a,double b,double c,double d){
  double dy=Math.toRadians(c-a),dx=Math.toRadians(d-b);
  double h=Math.pow(Math.sin(dy/2),2)+Math.cos(Math.toRadians(a))*Math.cos(Math.toRadians(c))*Math.pow(Math.sin(dx/2),2);
  return 2*EARTH*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
 }
 private static double east(double lon,double targetLon,double targetLat){
  return EARTH*Math.toRadians(Math.IEEEremainder(lon-targetLon,360))*Math.cos(Math.toRadians(targetLat));
 }
 private static double north(double lat,double targetLat){return EARTH*Math.toRadians(lat-targetLat);}
 private boolean crosses(double lat,double lon,double targetLat,double targetLon,long delta){
  if(delta<=0||delta>5_000_000_000L||metres(previousLat,previousLon,lat,lon)>Math.min(220,65*delta/1e9+8))return false;
  double x=east(previousLon,targetLon,targetLat),y=north(previousLat,targetLat);
  double dx=east(lon,targetLon,targetLat)-x,dy=north(lat,targetLat)-y,ds=dx*dx+dy*dy;
  if(ds<=0)return false;
  double t=-(x*dx+y*dy)/ds;
  return t>0&&t<1&&Math.hypot(x+t*dx,y+t*dy)<=RADIUS;
 }
 boolean accept(double lat,double lon,double targetLat,double targetLon,float accuracy,long observed,long now){
  if(delivered)return false;
  long age=now-observed;
  if(observed<=0||age<0||age>5_000_000_000L||!coordinate(lat,lon)||!coordinate(targetLat,targetLon)||!Float.isFinite(accuracy)||accuracy<=0||accuracy>30){
   breakTrack();return false;
  }
  if(previous>=0&&observed<=previous)return false;
  boolean arrived=metres(lat,lon,targetLat,targetLon)<=RADIUS+1e-6||previous>=0&&crosses(lat,lon,targetLat,targetLon,observed-previous);
  previous=observed;previousLat=lat;previousLon=lon;
  if(arrived)delivered=true;
  return arrived;
 }
}

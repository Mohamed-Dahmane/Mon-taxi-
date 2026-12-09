package be.montaxi.gestion;

final class TaxiWazeFlow {
 enum Decision { DROP, OPEN, WAIT, WARN }
 static Decision decide(boolean current,boolean focused,long now,long deadline){
  if(!current)return Decision.DROP;
  if(focused&&now<=deadline)return Decision.OPEN;
  return now>=deadline?Decision.WARN:Decision.WAIT;
 }
 static boolean routeChanged(String active,String owner,String previous,String next){
  return active!=null&&active.equals(owner)&&previous!=null&&!previous.equals(next);
 }
 private TaxiWazeFlow(){}
}

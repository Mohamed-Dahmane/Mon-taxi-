package be.montaxi.gestion;

import java.time.YearMonth;

/** Per-installation guard. Reserve before dispatch, including failed/cancelled SDK calls. */
final class TaxiPlacesBudget {
 static final int LIMIT=1000, WARNING=800;
 enum Decision { ALLOW, WARN, LAST, BLOCK, STORAGE_ERROR }
 interface Store {
  String month();
  int count();
  boolean save(String month,int count);
 }
 // Shared by every bridge/adapter instance in this process.
 private static final Object LOCK=new Object();
 static Decision reserve(Store store,YearMonth now){
  synchronized(LOCK){
   try{
    String raw=store.month();int count=store.count();
    if(raw==null){if(count!=0)return Decision.STORAGE_ERROR;}
    else{
     YearMonth previous=YearMonth.parse(raw);
     if(count<0||count>LIMIT)return Decision.STORAGE_ERROR;
     if(now.isBefore(previous))return Decision.BLOCK; // clock rollback cannot reset quota
     if(now.isAfter(previous))count=0;
    }
    if(count>=LIMIT)return Decision.BLOCK;
    int next=count+1;
    if(!store.save(now.toString(),next))return Decision.STORAGE_ERROR;
    return next==LIMIT?Decision.LAST:next==WARNING?Decision.WARN:Decision.ALLOW;
   }catch(RuntimeException e){return Decision.STORAGE_ERROR;}
  }
 }
}

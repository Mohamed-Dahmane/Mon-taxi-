package be.montaxi.gestion;
import java.time.YearMonth;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
public final class TaxiPlacesBudgetContract {
 static final class Memory implements TaxiPlacesBudget.Store {
  String month;int count;boolean fail;
  public String month(){return month;}
  public int count(){return count;}
  public boolean save(String m,int n){if(fail)return false;month=m;count=n;return true;}
 }
 static void eq(Object actual,Object expected){if(!actual.equals(expected))throw new AssertionError(actual+" != "+expected);}
 public static void main(String[] args)throws Exception{
  Memory s=new Memory();YearMonth m=YearMonth.of(2026,12);
  for(int i=1;i<=1000;i++)eq(TaxiPlacesBudget.reserve(s,m),i==800?TaxiPlacesBudget.Decision.WARN:i==1000?TaxiPlacesBudget.Decision.LAST:TaxiPlacesBudget.Decision.ALLOW);
  eq(s.count,1000);eq(TaxiPlacesBudget.reserve(s,m),TaxiPlacesBudget.Decision.BLOCK);
  eq(TaxiPlacesBudget.reserve(s,m.minusMonths(1)),TaxiPlacesBudget.Decision.BLOCK);
  eq(TaxiPlacesBudget.reserve(s,m.plusMonths(1)),TaxiPlacesBudget.Decision.ALLOW);eq(s.count,1);
  s.fail=true;eq(TaxiPlacesBudget.reserve(s,m.plusMonths(1)),TaxiPlacesBudget.Decision.STORAGE_ERROR);eq(s.count,1);
  s.fail=false;s.month="invalid";eq(TaxiPlacesBudget.reserve(s,m),TaxiPlacesBudget.Decision.STORAGE_ERROR);
  Memory concurrent=new Memory();ExecutorService pool=Executors.newFixedThreadPool(8);AtomicInteger allowed=new AtomicInteger();
  for(int i=0;i<1200;i++)pool.submit(()->{var d=TaxiPlacesBudget.reserve(concurrent,m);if(d!=TaxiPlacesBudget.Decision.BLOCK&&d!=TaxiPlacesBudget.Decision.STORAGE_ERROR)allowed.incrementAndGet();});
  pool.shutdown();if(!pool.awaitTermination(30,TimeUnit.SECONDS))throw new AssertionError("timeout");
  eq(allowed.get(),1000);eq(concurrent.count,1000);
  System.out.println("PASS: warning 800, cap 1000, month rollover, clock rollback, storage failure and concurrent reservations.");
 }
}

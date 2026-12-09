package be.montaxi.gestion;
import org.junit.Test;
import static org.junit.Assert.*;
public class TaxiArrivalGateTest {
 private final TaxiArrivalGate gate=new TaxiArrivalGate();
 private boolean sample(double metres,float accuracy,long seconds,long now){
  return gate.accept(0,metres/111194.9266,0,0,accuracy,seconds*1_000_000_000L,now*1_000_000_000L);
 }
 @Test public void acceptsTwoIndependentCoherentFixesWithoutSpeed(){
  assertFalse(sample(24,26,10,10));assertFalse(sample(23,26,10,10));
  assertTrue(sample(24,26,12,12));
 }
 @Test public void rejectsBadAccuracyAndPastFixAndResets(){
  assertFalse(sample(1,8,1,1));assertFalse(sample(1,31,3,3));assertFalse(sample(1,8,5,16));
  assertFalse(sample(1,8,17,17));assertTrue(sample(2,8,19,19));
 }
 @Test public void rejectsJumpAndOutOfRadius(){
  assertFalse(sample(-20,25,10,10));assertFalse(sample(20,25,12,12));
  assertFalse(sample(22,10,14,14));assertFalse(sample(8,10,16,16));assertTrue(sample(9,10,18,18));
 }
}

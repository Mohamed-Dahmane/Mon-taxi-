package be.montaxi.gestion;
public class TaxiArrivalGateTest {
 public static void main(String[] args){
  new TaxiArrivalGateTest().acceptsTwoIndependentCoherentFixesWithoutSpeed();
  new TaxiArrivalGateTest().rejectsBadAccuracyAndPastFixAndResets();
  new TaxiArrivalGateTest().rejectsJumpAndOutOfRadius();
  System.out.println("Détecteur GPS Android : trois scénarios vérifiés (deux points, sans vitesse, précision et sauts).");
 }
 private static void assertTrue(boolean value){if(!value)throw new AssertionError("Arrivée attendue");}
 private static void assertFalse(boolean value){if(value)throw new AssertionError("Arrivée prématurée");}
 private final TaxiArrivalGate gate=new TaxiArrivalGate();
 private boolean sample(double metres,float accuracy,long seconds,long now){
  return gate.accept(0,metres/111194.9266,0,0,accuracy,seconds*1_000_000_000L,now*1_000_000_000L);
 }
 private void acceptsTwoIndependentCoherentFixesWithoutSpeed(){
  assertFalse(sample(24,26,10,10));assertFalse(sample(23,26,10,10));
  assertTrue(sample(24,26,12,12));
 }
 private void rejectsBadAccuracyAndPastFixAndResets(){
  assertFalse(sample(1,8,1,1));assertFalse(sample(1,31,3,3));assertFalse(sample(1,8,5,16));
  assertFalse(sample(1,8,17,17));assertTrue(sample(2,8,19,19));
 }
 private void rejectsJumpAndOutOfRadius(){
  assertFalse(sample(-20,25,10,10));assertFalse(sample(20,25,12,12));
  assertFalse(sample(22,10,14,14));assertFalse(sample(8,10,16,16));assertTrue(sample(9,10,18,18));
 }
}

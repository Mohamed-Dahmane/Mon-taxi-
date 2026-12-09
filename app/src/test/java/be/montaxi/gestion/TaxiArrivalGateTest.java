package be.montaxi.gestion;
public class TaxiArrivalGateTest {
 private static final double M_PER_DEG=6371000*Math.PI/180;
 static void expect(boolean actual,boolean expected,String name){if(actual!=expected)throw new AssertionError(name);System.out.println("PASS "+name+" : observé="+actual);}
 static boolean test(TaxiArrivalGate g,double east,double north,float accuracy,long seconds,long now){return g.accept(north/M_PER_DEG,east/M_PER_DEG,0,0,accuracy,seconds*1_000_000_000L,now*1_000_000_000L);}
 public static void main(String[] args){
  TaxiArrivalGate g=new TaxiArrivalGate();
  expect(test(g,30.01,0,5,10,10),false,"hors rayon (30,01 m)");
  expect(test(g,30,0,5,11,11),true,"entrée à 30 m dès la première mesure dans le rayon");
  expect(test(g,3,0,5,12,12),false,"une seule arrivée par étape");
  g.clear();
  expect(test(g,29,0,5,13,13),true,"nouvelle étape, premier point à 29 m, sans vitesse");
  g.clear();
  expect(test(g,-45,0,8,20,20),false,"rapide avant le point");
  expect(test(g,45,0,8,22,22),true,"franchissement entre deux mesures hors rayon");
  g.clear();
  expect(test(g,-45,33,8,25,25),false,"parallèle avant");
  expect(test(g,45,33,8,27,27),false,"parallèle hors rayon");
  expect(test(g,3,0,31,28,28),false,"mesure imprécise");
  expect(test(g,3,0,5,29,35),false,"mesure périmée");
  expect(test(g,-45,0,5,36,36),false,"premier point avant");
  expect(test(g,180,0,5,37,37),false,"saut incohérent ne simule pas un franchissement");
  g.clear();expect(test(g,1,1,6,40,40),true,"course successive indépendante");
 }
}

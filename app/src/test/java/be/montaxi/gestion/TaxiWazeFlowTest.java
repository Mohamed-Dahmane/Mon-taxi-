package be.montaxi.gestion;

public final class TaxiWazeFlowTest {
 static void expects(Object actual,Object expected){if(!java.util.Objects.equals(actual,expected))throw new AssertionError(actual+" != "+expected);}
 public static void main(String[] args){
  expects(TaxiWazeFlow.decide(true,false,1000,2600),TaxiWazeFlow.Decision.WAIT);
  expects(TaxiWazeFlow.decide(true,true,1320,2600),TaxiWazeFlow.Decision.OPEN);
  expects(TaxiWazeFlow.decide(true,false,2600,2600),TaxiWazeFlow.Decision.WARN);
  expects(TaxiWazeFlow.decide(false,true,1320,2600),TaxiWazeFlow.Decision.DROP);
  expects(TaxiWazeFlow.decide(true,true,2720,2600),TaxiWazeFlow.Decision.WARN);
  expects(TaxiWazeFlow.routeChanged("c","c","pickup","pickup"),false);
  expects(TaxiWazeFlow.routeChanged("c","other","pickup","dropoff"),false);
  expects(TaxiWazeFlow.routeChanged("c","c","pickup","dropoff"),true);
  expects(TaxiWazeFlow.routeChanged("c","c","pickup",null),true);
  System.out.println("Waze Android : focus temporaire, délai, annulation et changements de trajet vérifiés.");
 }
}

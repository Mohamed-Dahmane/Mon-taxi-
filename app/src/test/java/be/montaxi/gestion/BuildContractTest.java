package be.montaxi.gestion;

import org.junit.Test;
import static org.junit.Assert.*;

public class BuildContractTest {
 @Test public void debugIdentityIsPreserved() {
  assertEquals("be.montaxi.pro", BuildConfig.APPLICATION_ID);
  assertTrue(BuildConfig.DEBUG);
 }
}

package be.montaxi.gestion;

import org.junit.Test;
import static org.junit.Assert.*;

public class BuildContractTest {
 @Test public void releaseIdentityIsPreserved() {
  assertEquals("be.montaxi.pro", BuildConfig.APPLICATION_ID);
  assertFalse(BuildConfig.DEBUG);
 }
}

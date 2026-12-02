package be.montaxi.gestion;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

/** No real token, no network and no receipt publication. */
public final class ReceiptPublicationCredentialContract {
 private static final String TOKEN="a".repeat(64);
 private static final class Fake extends HttpsURLConnection {
  final ByteArrayOutputStream request=new ByteArrayOutputStream();
  final int status;
  final String response;
  boolean disconnected;
  Fake(URL url,int status,String response){super(url);this.status=status;this.response=response;}
  public void connect(){}
  public void disconnect(){disconnected=true;}
  public boolean usingProxy(){return false;}
  public String getCipherSuite(){return "fake";}
  public Certificate[] getLocalCertificates(){return null;}
  public Certificate[] getServerCertificates(){return null;}
  public OutputStream getOutputStream(){return request;}
  public int getResponseCode(){return status;}
  public InputStream getErrorStream(){return response==null?null:new ByteArrayInputStream(response.getBytes(StandardCharsets.UTF_8));}
 }
 private static void expect(int status,String body,TaxiReceiptPublisher.CredentialStatus expected)throws Exception {
  Fake[] observed=new Fake[1];
  var actual=TaxiReceiptPublisher.checkCredential(TOKEN,url->{
   if(!"https".equals(url.getProtocol())||!"uenyvsiturkihectolxp.supabase.co".equals(url.getHost())||!"/functions/v1/taxi-receipt-publish-v1".equals(url.getPath())||!"id=credential-check-invalid".equals(url.getQuery()))throw new AssertionError("Unsafe destination");
   return observed[0]=new Fake(url,status,body);
  });
  Fake f=observed[0];
  if(actual!=expected||!f.disconnected||f.getInstanceFollowRedirects()||!"POST".equals(f.getRequestMethod())||!f.getDoOutput()||!"Bearer ".concat(TOKEN).equals(f.getRequestProperty("Authorization"))||!"image/png".equals(f.getRequestProperty("Content-Type"))||f.request.size()!=0)throw new AssertionError("Unexpected probe outcome");
 }
 public static void main(String[] args)throws Exception {
  var accepted=TaxiReceiptPublisher.CredentialStatus.ACCEPTED;
  var rejected=TaxiReceiptPublisher.CredentialStatus.REJECTED;
  var unavailable=TaxiReceiptPublisher.CredentialStatus.UNAVAILABLE;
  expect(400,"{\"code\":\"id\"}",accepted);
  expect(401,"{\"code\":\"unauthorized\"}",rejected);
  expect(503,"{\"code\":\"not_configured\"}",unavailable);
  expect(400,"{\"code\":\"wrong\"}",unavailable);
  expect(400,null,unavailable);
  expect(400,"x".repeat(300),unavailable);
  expect(201,"{\"code\":\"published\"}",unavailable);
  expect(302,"",unavailable);
  if(TaxiReceiptPublisher.checkCredential("wrong",url->{throw new AssertionError("Invalid format reached network");})!=rejected)throw new AssertionError("Invalid format");
  try{TaxiReceiptPublisher.checkCredential(TOKEN,url->{throw new IOException("network");});throw new AssertionError("Network error accepted");}catch(IOException expected){}
  System.out.println("PASS: safe empty request, invalid ID, correct code, invalid code, unavailable service, redirect rejection and network failure; no real credential.");
 }
}

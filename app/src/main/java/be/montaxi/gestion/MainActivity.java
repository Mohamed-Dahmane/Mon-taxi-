package be.montaxi.gestion;
import android.app.Activity;
import android.content.Intent;
import com.sumup.merchant.reader.api.SumUpAPI;
import com.sumup.merchant.reader.api.SumUpLogin;
import com.sumup.merchant.reader.api.SumUpPayment;
import java.math.BigDecimal;
import java.util.UUID;
import android.app.AlertDialog;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.Gravity;
import android.os.Build;
import android.os.CancellationSignal;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.app.KeyguardManager;
import android.content.Context;
import android.text.InputType;
import android.webkit.*;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.animation.Animator;
import android.animation.AnimatorListenerAdapter;
import android.animation.ValueAnimator;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.LinearGradient;
import android.graphics.RenderEffect;
import android.graphics.Shader;
import android.view.animation.AccelerateDecelerateInterpolator;
import java.io.IOException;
import java.io.InputStream;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.widget.*;
import android.util.Base64;
import org.json.JSONObject;

public class MainActivity extends Activity {
 private static final int WELCOME_LOGO_PICK=7461;
 private ValueCallback<android.net.Uri[]> welcomeLogoCallback;
 private boolean welcomeBoardVisible;
 private static final String[] WELCOME_LOGO_MIMES={"image/png","image/jpeg","image/webp"};
 private WebView web;
 private android.window.OnBackInvokedCallback androidBackCallback;
 private boolean backInProgress;
 private TaxiContactsBridge taxiContacts;
 private boolean recoveryShown=false;
 private final Handler webHealthHandler=new Handler(Looper.getMainLooper());
 private void finishWelcomeLogoPick(android.net.Uri[] data){
  ValueCallback<android.net.Uri[]> callback=welcomeLogoCallback;
  welcomeLogoCallback=null;
  if(callback!=null)callback.onReceiveValue(data);
 }
 private boolean welcomeLogoChooser(WebView view,ValueCallback<android.net.Uri[]> callback,WebChromeClient.FileChooserParams params){
  if(view!=web||!unlocked||!isLocalAppPage(view.getUrl())||params.getMode()!=WebChromeClient.FileChooserParams.MODE_OPEN)return false;
  java.util.Set<String> accepts=new java.util.HashSet<>();
  if(params.getAcceptTypes()==null)return false;
  for(String value:params.getAcceptTypes())for(String type:value.split(","))if(!type.trim().isEmpty())accepts.add(type.trim());
  if(!accepts.equals(new java.util.HashSet<>(java.util.Arrays.asList(WELCOME_LOGO_MIMES))))return false;
  finishWelcomeLogoPick(null);
  welcomeLogoCallback=callback;
  try{
   Intent picker=new Intent(Intent.ACTION_OPEN_DOCUMENT);
   picker.addCategory(Intent.CATEGORY_OPENABLE);
   picker.setType("image/*");
   picker.putExtra(Intent.EXTRA_MIME_TYPES,WELCOME_LOGO_MIMES);
   startActivityForResult(picker,WELCOME_LOGO_PICK);
  }catch(Exception e){
   finishWelcomeLogoPick(null);
   Toast.makeText(this,"Sélecteur d’images indisponible.",Toast.LENGTH_SHORT).show();
  }
  return true;
 }
 private void resizeTaxiWeb(WebView view,View parent){
  if(view!=web||view.getParent()!=parent||!(view.getLayoutParams() instanceof FrameLayout.LayoutParams))return;
  int available=parent.getWidth()-parent.getPaddingLeft()-parent.getPaddingRight();
  if(available<=0)return;
  float density=getResources().getDisplayMetrics().density;
  int widthDp=Math.round(available/density);
  android.content.SharedPreferences layout=getSharedPreferences("taxi_phone_layout",MODE_PRIVATE);
  int width=FrameLayout.LayoutParams.MATCH_PARENT;
  if(widthDp<600){
   if(layout.getInt("phone_width_dp",0)!=widthDp)layout.edit().putInt("phone_width_dp",widthDp).apply();
  }else if(!welcomeBoardVisible){
   width=Math.min(available,Math.round(layout.getInt("phone_width_dp",360)*density));
  }
  FrameLayout.LayoutParams params=(FrameLayout.LayoutParams)view.getLayoutParams();
  if(params.width!=width){params.width=width;view.setLayoutParams(params);}
 }
 private void setWelcomeBoardVisible(boolean visible){
  int flag=WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
  if(visible)getWindow().addFlags(flag);else getWindow().clearFlags(flag);
  if(welcomeBoardVisible==visible)return;
  welcomeBoardVisible=visible;
  if(web!=null&&web.getParent() instanceof View)resizeTaxiWeb(web,(View)web.getParent());
 }
 private void verifyWebContent(){
  if(!unlocked||web==null||recoveryShown)return;
  web.evaluateJavascript("(function(){try{var m=document.querySelector('main');var g=document.querySelector('.taxi-access');return document.readyState==='complete'&&!!((m&&!m.hidden)||(g&&!g.hidden))}catch(e){return false}})()",value->{
   if(!unlocked||web==null||recoveryShown)return;
   if(!"true".equals(value))showWebRecovery();
  });
 }
 private void showWebRecovery(){
  if(recoveryShown||!unlocked)return;
  recoveryShown=true;
  new AlertDialog.Builder(this).setTitle("Mon Taxi Pro ne s'affiche pas")
   .setMessage("L'empreinte a fonctionne, mais le tableau n'a pas pu se charger. Aucune donnee ne sera effacee.")
   .setPositiveButton("Reessayer",(dialog,which)->{recoveryShown=false;if(web!=null)web.loadUrl("file:///android_asset/index.html");webHealthHandler.postDelayed(this::verifyWebContent,12000L);})
   .setNegativeButton("Fermer",(dialog,which)->{recoveryShown=false;finish();})
   .setOnCancelListener(dialog->recoveryShown=false).show();
 }
 private FrameLayout unlockContent;
 private Runnable revealHome;
 private Bitmap splashPhoto;
 private Bitmap splashStudio;
 private static final long SPLASH_ENTRANCE_MS=1150L;
 private static final long SPLASH_TRANSITION_MS=1700L;
 private static final long SPLASH_FINGERPRINT_HOLD_MS=1000L;
 private static final int SPLASH_BACKGROUND=0xff101114;
 private boolean credentialPrompt, credentialOffered, autoPromptPending, resumed;
 private boolean unlockedWithFingerprint;
 private TextView lockAction;
 private boolean unlocked=false, prompting=false;
 // La session reste ouverte pendant la vie de cette activité.
 private CancellationSignal biometric;
 private static final int SUMUP_LOGIN=701, SUMUP_READER=702, SUMUP_CHECKOUT=703, SUMUP_AFFILIATE_LOGIN=705;
 // Process-local marker: never cancel an SDK setup that may still be running.
 private static String activeSumUpAttempt;
 // One durable checkout at a time. No history import and no automatic retry.
 private android.content.SharedPreferences sumUpState(){return getSharedPreferences("taxi_sumup_refonte_v1",MODE_PRIVATE);}
 private org.json.JSONObject pendingSumUp(){
  String raw=sumUpState().getString("pending",null);
  if(raw==null)return null;
  try{return new org.json.JSONObject(raw);}catch(Exception e){throw new IllegalStateException("Journal SumUp illisible",e);}
 }
 private void persistSumUp(org.json.JSONObject p){
  if(!sumUpState().edit().putString("pending",p.toString()).commit())throw new IllegalStateException("Journal SumUp non enregistré");
 }
 private void showSumUpMessage(String message){
  if(web==null||!unlocked||!isLocalAppPage(web.getUrl()))return;
  web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-sumup-technical',{detail:"+org.json.JSONObject.quote(message)+"}))",null);
 }
 private void publishSumUp(){
  if(web==null||!unlocked||!isLocalAppPage(web.getUrl()))return;
  try{
   org.json.JSONObject p=pendingSumUp();if(p==null)return;
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('mon-taxi-sumup-result',{detail:"+p.toString()+"}))",null);
  }catch(Exception e){showSumUpMessage("Journal SumUp à vérifier.");}
 }
 private void recoverInterruptedSumUp(String courseId,String attempt){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl()))return;
  try{
   org.json.JSONObject p=pendingSumUp();
   if(p==null){showSumUpMessage("Journal natif absent : vérifier cette tentative dans SumUp avant toute nouvelle opération.");return;}
   if(!attempt.equals(p.optString("attemptId"))||!courseId.equals(p.optString("courseId"))){
    // A mismatch is not proof of a charge. Distinguish the pre-checkout
    // setup stages from checkout without clearing either durable journal.
    // A subsequent explicit recovery must address the native attempt itself.
    final String nativeStage=p.optString("stage");
    final boolean beforeCheckout="setup".equals(nativeStage)||"login".equals(nativeStage)||"reconnecting".equals(nativeStage)||"reader".equals(nativeStage);
    publishSumUp();
    lookupMessage(courseId,attempt,"Journal natif différent : course "+p.optString("courseId")+" ; tentative "+p.optString("attemptId")+" ; étape "+p.optString("stage")+" ; statut "+p.optString("status")+". Aucun paiement relancé. Vérifier la course correspondante avant toute résolution.");
    showSumUpMessage(beforeCheckout?"Tentative différente : journal natif avant encaissement ("+nativeStage+"). Aucune suppression automatique.":"Tentative différente : statut natif à vérifier dans SumUp. Aucun nouveau paiement.");
    return;
   }
   String stage=p.optString("stage");
   if("result".equals(stage)){publishSumUp();return;}
   // Only stages durably recorded BEFORE checkout can be cancelled after a process restart.
   if(activeSumUpAttempt==null&&("setup".equals(stage)||"login".equals(stage)||"reconnecting".equals(stage)||"reader".equals(stage))){
    finishSumUp("cancelled",null,null,null);return;
   }
   publishSumUp();
   showSumUpMessage("checkout".equals(stage)?"Paiement potentiellement envoyé : vérifier dans SumUp. Aucun nouvel encaissement.":"Configuration encore active : fermer puis rouvrir Mon Taxi avant vérification.");
  }catch(Exception e){showSumUpMessage("Journal SumUp à vérifier. Aucun nouvel encaissement.");}
 }
 // Read-only reconciliation; no checkout, no stored API credential, no history import.
 private boolean sumUpLookupRunning;
 private void lookupMessage(String courseId,String attempt,String message){
  if(web==null||!unlocked||!isLocalAppPage(web.getUrl()))return;
  try{org.json.JSONObject d=new org.json.JSONObject();d.put("courseId",courseId);d.put("attemptId",attempt);d.put("message",message);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-sumup-diagnostic',{detail:"+d.toString()+"}))",null);
  }catch(Exception ignored){}
 }
 private void paymentLookupError(String courseId,String attempt,Exception ex){
  String message="Vérification SumUp impossible. Aucun nouveau débit. Réessaie après avoir vérifié la connexion.";
  if(ex instanceof TaxiReceiptOAuthClient.Rejected){
   TaxiReceiptOAuthClient.Rejected r=(TaxiReceiptOAuthClient.Rejected)ex;
   if(r.status==401||"reauthorize".equals(r.code))message="Liaison SumUp à renouveler. Aucun paiement déclenché.";
   else if("receipt_mismatch".equals(r.code)||"amount_invalid".equals(r.code)||"merchant_mismatch".equals(r.code))message="Reçu SumUp refusé : montant, marchand ou type de paiement non concordant. Aucun débit lancé.";
   else if("receipt_not_found".equals(r.code)||r.status==404)message="Transaction introuvable dans le compte SumUp relié. Vérifie que le même compte marchand est connecté.";
   else if(r.status==409)message="Vérification SumUp refusée (code : "+r.code+"). Aucun débit lancé. Ne pas clôturer sans rapprochement.";
  }
  if(attempt!=null)lookupMessage(courseId,attempt,message);
  showSumUpMessage(message);
 }
 private void findSumUpReceipt(String courseId,int cents){
  if(!receiptTrusted()||sumUpLookupRunning||courseId==null||!courseId.matches("[a-zA-Z0-9_-]{1,80}")||cents<100||cents>9999900)return;
  final EditText code=new EditText(this);code.setSingleLine(true);code.setHint("Code de transaction sur le reçu");
  new AlertDialog.Builder(this).setTitle("Associer un paiement SumUp").setMessage("Utilise le code du reçu déjà payé. Aucun nouveau débit.")
   .setView(code).setNegativeButton("Annuler",null)
   .setNeutralButton("Configurer SumUp",(d,b)->configureTaxiReceipt("configuration",cents))
   .setPositiveButton("Rechercher",(d,b)->{
    String reference=code.getText().toString().trim();
    if(!reference.matches("[A-Za-z0-9_-]{1,128}")){showSumUpMessage("Code de transaction invalide.");return;}
    String token=loadReceiptLink();
    if(token.isEmpty()){configureTaxiReceipt("configuration",cents);return;}
    if(sumUpLookupRunning)return;
    sumUpLookupRunning=true;
    new Thread(()->{
     try{
      org.json.JSONObject tx=new TaxiReceiptOAuthClient().payment(token,reference,null,cents);
      String timestamp=java.time.OffsetDateTime.parse(tx.getString("timestamp")).toInstant().toString();
      org.json.JSONObject detail=new org.json.JSONObject().put("courseId",courseId).put("amountCents",cents).put("reference",reference).put("paidAt",timestamp);
      runOnUiThread(()->{sumUpLookupRunning=false;if(receiptTrusted())web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-sumup-receipt-found',{detail:"+detail.toString()+"}))",null);});
     }catch(Exception ex){runOnUiThread(()->{sumUpLookupRunning=false;paymentLookupError(courseId,null,ex);});}
    },"TaxiSumUpReceiptLookup").start();
   }).show();
 }
 private void verifySumUpOnline(String courseId,String attempt){
  if(!receiptTrusted()||sumUpLookupRunning)return;
  try{
   org.json.JSONObject p=pendingSumUp();
   if(p==null||!attempt.equals(p.optString("attemptId"))||!courseId.equals(p.optString("courseId"))){lookupMessage(courseId,attempt,"Journal différent ou absent : aucune modification.");return;}
   String stage=p.optString("stage"),status=p.optString("status");
   if(activeSumUpAttempt!=null){lookupMessage(courseId,attempt,"SDK encore actif : fermer complètement Mon Taxi Pro, puis rouvrir avant de vérifier.");return;}
   if(!"checkout".equals(stage)&&!("result".equals(stage)&&"uncertain".equals(status))){recoverInterruptedSumUp(courseId,attempt);return;}
   int cents=p.getInt("requestedCents");
   String token=loadReceiptLink();
   if(token.isEmpty()){lookupMessage(courseId,attempt,"Configure la liaison SumUp, puis actualise cette tentative.");configureTaxiReceipt("configuration",cents);return;}
   sumUpLookupRunning=true;lookupMessage(courseId,attempt,"Vérification officielle en cours. Ne pas relancer.");
   new Thread(()->{
    try{
     org.json.JSONObject tx=new TaxiReceiptOAuthClient().payment(token,null,attempt,cents);
     String result=tx.getString("status"),reference=tx.getString("reference");
     runOnUiThread(()->{
      sumUpLookupRunning=false;
      try{
       org.json.JSONObject latest=pendingSumUp();
       if(!receiptTrusted()||latest==null||activeSumUpAttempt!=null||!latest.toString().equals(p.toString())){lookupMessage(courseId,attempt,"Journal modifié : recommencer la vérification.");return;}
       String mapped="SUCCESSFUL".equals(result)?"success":"FAILED".equals(result)?"declined":"cancelled";
       latest.put("stage","result");latest.put("status",mapped);latest.put("transactionCode",reference);latest.put("amountCents",cents);latest.put("currency","EUR");
       latest.put("verifiedBy","sumup_transactions_api");if("success".equals(mapped))latest.put("paidAt",tx.getString("timestamp"));
       persistSumUp(latest);publishSumUp();lookupMessage(courseId,attempt,"Résultat officiel vérifié : "+result+" · "+reference);
      }catch(Exception ex){lookupMessage(courseId,attempt,"Résultat non enregistré. Protection maintenue.");}
     });
    }catch(Exception ex){runOnUiThread(()->{sumUpLookupRunning=false;paymentLookupError(courseId,attempt,ex);});}
   },"TaxiSumUpReadOnly").start();
  }catch(Exception ex){lookupMessage(courseId,attempt,"Journal non vérifiable. Protection maintenue.");}
 }
 private void ackSumUp(String attempt){
  try{
   org.json.JSONObject p=pendingSumUp();
   if(p!=null&&attempt.equals(p.optString("attemptId"))&&"result".equals(p.optString("stage"))&&
      ("success".equals(p.optString("status"))||"cancelled".equals(p.optString("status"))||"declined".equals(p.optString("status")))){
    if(!sumUpState().edit().remove("pending").commit())showSumUpMessage("Journal SumUp conservé : réessayer la synchronisation locale.");
   }
  }catch(Exception e){showSumUpMessage("Journal SumUp à vérifier.");}
 }
 private void rejectSumUpStart(String courseId,String attempt,String reason){
  // The web controller has already persisted this attempt; explicitly notify it
  // whenever Android did NOT enter checkout. This event is not a payment result.
  if(web==null||!unlocked||!isLocalAppPage(web.getUrl()))return;
  try{
   org.json.JSONObject d=new org.json.JSONObject();
   d.put("courseId",courseId);d.put("attemptId",attempt);d.put("reason",reason);
   org.json.JSONObject old=pendingSumUp();
   if(old!=null){d.put("nativeCourseId",old.optString("courseId"));d.put("nativeAttemptId",old.optString("attemptId"));d.put("nativeStage",old.optString("stage"));d.put("nativeStatus",old.optString("status"));}
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-sumup-start-rejected',{detail:"+d.toString()+"}))",null);
  }catch(Exception e){showSumUpMessage("Refus SumUp : synchronisation locale à vérifier.");}
 }
 private void resolvePreCheckoutSumUp(String nativeAttempt){
  // Explicit, local-only recovery of a journal that never entered checkout.
  // Never apply to checkout/result/uncertain or while the SDK is active.
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl()))return;
  try{
   org.json.JSONObject p=pendingSumUp();
   if(p==null){showSumUpMessage("Aucun journal natif à libérer.");return;}
   String stage=p.optString("stage");
   if(!nativeAttempt.equals(p.optString("attemptId"))){showSumUpMessage("Journal modifié : opération annulée.");return;}
   if(activeSumUpAttempt!=null){showSumUpMessage("SumUp encore actif : fermeture complète nécessaire.");return;}
   if(!("setup".equals(stage)||"login".equals(stage)||"reconnecting".equals(stage)||"reader".equals(stage))){
    showSumUpMessage("Cette tentative peut avoir atteint le paiement. Libération interdite.");return;
   }
   final String expected=p.toString();
   new AlertDialog.Builder(this).setTitle("Libérer une connexion SumUp interrompue")
    .setMessage("Étape "+stage+" : le paiement par carte n'avait pas encore été lancé dans ce journal. Vérifie l'historique SumUp avant de continuer. Cette action ne clôture aucune course et ne déclenche aucun débit.")
    .setNegativeButton("Conserver",null)
    .setPositiveButton("Libérer ce journal",(dialog,which)->{
     try{
      org.json.JSONObject current=pendingSumUp();
      if(activeSumUpAttempt!=null||current==null||!expected.equals(current.toString())){showSumUpMessage("Journal modifié : aucune suppression.");return;}
      String latestStage=current.optString("stage");
      if(!("setup".equals(latestStage)||"login".equals(latestStage)||"reconnecting".equals(latestStage)||"reader".equals(latestStage))){showSumUpMessage("Étape non sécurisée : journal conservé.");return;}
      // Preserve a durable audit record before removing the blocking pointer.
      if(!sumUpState().edit().putString("last_precheckout_recovery",current.toString()).remove("pending").commit()){
       showSumUpMessage("Échec d'enregistrement : journal conservé.");return;
      }
      org.json.JSONObject d=new org.json.JSONObject().put("nativeAttemptId",nativeAttempt).put("nativeCourseId",current.optString("courseId")).put("nativeStage",latestStage);
      web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-sumup-precheckout-released',{detail:"+d.toString()+"}))",null);
      showSumUpMessage("Connexion interrompue libérée. Les courses restent inchangées.");
     }catch(Exception e){showSumUpMessage("Libération non confirmée. Vérifier le journal.");}
    }).show();
  }catch(Exception e){showSumUpMessage("Journal SumUp illisible : aucune suppression.");}
 }
 private void beginSumUpPayment(String courseId,String attempt,int cents,boolean localReceipt){
  try{
   if(courseId==null||!courseId.matches("[a-zA-Z0-9_-]{1,80}")||attempt==null||!attempt.matches("[a-zA-Z0-9_-]{1,80}")||cents<100||cents>9999900){rejectSumUpStart(courseId,attempt,"invalid_request");showSumUpMessage("Demande SumUp invalide.");return;}
   // A historical journal must not prevent a voluntary retry.
   // Do not overlap a live SDK activity: its callbacks use a shared request code.
   if(activeSumUpAttempt!=null){rejectSumUpStart(courseId,attempt,"native_sdk_active");showSumUpMessage("Fermer l’écran SumUp en cours puis relancer.");return;}
   org.json.JSONObject previous=pendingSumUp();
   if(previous!=null){
    String previousId=previous.getString("attemptId");
    if(attempt.equals(previousId)){rejectSumUpStart(courseId,attempt,"duplicate_attempt_id");return;}
    if(!sumUpState().edit().putString("archived_attempt_"+previousId,previous.toString()).remove("pending").commit())
     throw new IllegalStateException("Journal SumUp non enregistré");
   }
   org.json.JSONObject p=new org.json.JSONObject();
   p.put("courseId",courseId);p.put("attemptId",attempt);p.put("requestedCents",cents);p.put("stage","setup");p.put("status","pending");p.put("localReceipt",localReceipt);
   persistSumUp(p);
   activeSumUpAttempt=attempt;
   if(SumUpAPI.isLoggedIn())openSumUpReader();else askSumUpAffiliateKey();
  }catch(Exception e){
   // Only a failure before a durable journal entry can be rolled back safely.
   try{if(pendingSumUp()==null)rejectSumUpStart(courseId,attempt,"native_setup_failed");else publishSumUp();}catch(Exception ignored){}
   activeSumUpAttempt=null;
   showSumUpMessage("SumUp non lancé ou statut à vérifier. Tu peux relancer manuellement.");
  }
 }
 private void finishSumUp(String status,String tx,Integer actualCents,String currency){
  try{
   org.json.JSONObject p=pendingSumUp();if(p==null||"result".equals(p.optString("stage")))return;
   p.put("stage","result");p.put("status",status);
   if(tx!=null)p.put("transactionCode",tx);
   if(actualCents!=null)p.put("amountCents",actualCents);
   if(currency!=null)p.put("currency",currency);
   persistSumUp(p);activeSumUpAttempt=null;publishSumUp();
   if("uncertain".equals(status))showSumUpMessage("Statut incertain : tentative conservée pour vérification.");
  }catch(Exception e){recordPaymentError("Enregistrement du résultat",e);activeSumUpAttempt=null;showSumUpMessage("Résultat SumUp non enregistré : vérification nécessaire.");}
 }
 private boolean sumUpStage(String stage){try{org.json.JSONObject p=pendingSumUp();return p!=null&&stage.equals(p.optString("stage"));}catch(Exception e){return false;}}
 private void setSumUpStage(String stage)throws Exception{
  org.json.JSONObject p=pendingSumUp();if(p==null)throw new IllegalStateException();p.put("stage",stage);persistSumUp(p);
 }
 private void cancelSumUpSetup(){finishSumUp("cancelled",null,null,null);}
 private void configureSumUpAffiliate(){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl()))return;
  if(activeSumUpAttempt!=null){showSumUpMessage("Termine la tentative SumUp en cours.");return;}
  EditText field=new EditText(this);field.setSingleLine(true);field.setHint("Nouvelle clé d'affiliation SumUp");
  field.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
  new AlertDialog.Builder(this).setTitle("Clé Affiliate SumUp").setMessage("Renouveler la connexion de paiement, sans encaissement.")
   .setView(field).setNegativeButton("Annuler",null).setPositiveButton("Enregistrer et connecter",(d,w)->{
    String key=field.getText().toString().trim();
    if(key.isEmpty()||activeSumUpAttempt!=null)return;
    try{
     if(SumUpAPI.isLoggedIn())SumUpAPI.logout();
     getSharedPreferences("taxi-sumup",MODE_PRIVATE).edit().putString("affiliate",key).apply();
     SumUpAPI.openLoginActivity(this,SumUpLogin.builder(key).build(),SUMUP_AFFILIATE_LOGIN);
    }catch(Exception e){showSumUpMessage("Connexion de paiement impossible ("+e.getClass().getSimpleName()+").");}
   }).show();
 }
 private void askSumUpAffiliateKey(){
  String saved=getSharedPreferences("taxi-sumup",MODE_PRIVATE).getString("affiliate","");
  if(!saved.isEmpty()){openSumUpLogin(saved);return;}
  showSumUpMessage("Clé d’affiliation manquante. Configure la connexion dans Paramètres → Paiement par carte.");
  cancelSumUpSetup();
 }
 private void openSumUpLogin(String key){
  try{setSumUpStage("login");SumUpAPI.openLoginActivity(this,SumUpLogin.builder(key).build(),SUMUP_LOGIN);}
  catch(Exception e){android.util.Log.w("TaxiSumUp","Login launch failed",e);showSumUpMessage("Impossible d’ouvrir la connexion SumUp ("+e.getClass().getSimpleName()+").");cancelSumUpSetup();}
 }
 // Prepare only a previously paired reader, never initiate or retry a payment.
 private void prepareIdleSumUpReader(){
  if(!unlocked||!resumed)return;
  try{
   if(activeSumUpAttempt==null&&pendingSumUp()==null&&SumUpAPI.isLoggedIn()&&!SumUpAPI.isCardReaderConnected())SumUpAPI.prepareForCheckout();
  }catch(RuntimeException e){android.util.Log.w("TaxiSumUp","Reader preparation unavailable",e);}
 }
 // Reconnect a remembered reader before opening manual settings. Never retry a debit.
 private void openSumUpReader(){
  try{
   if(SumUpAPI.isCardReaderConnected()){openSumUpCheckout();return;}
   org.json.JSONObject p=pendingSumUp();
   if(p==null)return;
   String attempt=p.getString("attemptId");
   setSumUpStage("reconnecting");
   try{SumUpAPI.prepareForCheckout();}
   catch(RuntimeException e){recordPaymentError("Préparation automatique du lecteur",e);}
   awaitSumUpReader(attempt,android.os.SystemClock.elapsedRealtime()+8000L);
  }catch(Exception e){recordPaymentError("Préparation du lecteur",e);cancelSumUpSetup();}
 }
 private void awaitSumUpReader(String attempt,long deadline){
  try{
   org.json.JSONObject p=pendingSumUp();
   if(p==null||!"reconnecting".equals(p.optString("stage"))||!attempt.equals(p.optString("attemptId")))return;
   if(isFinishing()||isDestroyed()||!unlocked){cancelSumUpSetup();return;}
   if(resumed&&SumUpAPI.isCardReaderConnected()){openSumUpCheckout();return;}
   if(android.os.SystemClock.elapsedRealtime()>=deadline){
    if(!resumed){cancelSumUpSetup();return;}
    // Let the SDK checkout manage reader reconnection instead of opening settings.
    openSumUpCheckout();
    return;
   }
   new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->awaitSumUpReader(attempt,deadline),400L);
  }catch(Exception e){recordPaymentError("Préparation du lecteur",e);cancelSumUpSetup();}
 }
 private boolean receiptLookupRunning=false;
 private void receiptLookupResult(String reference,org.json.JSONObject verified,String error){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl()))return;
  try{org.json.JSONObject d=new org.json.JSONObject();d.put("reference",reference);if(verified!=null)d.put("verified",verified);if(error!=null)d.put("error",error);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-receipt-result',{detail:"+d.toString()+"}))",null);
  }catch(Exception ignored){}
 }
 private boolean receiptTrusted(){return unlocked&&web!=null&&isLocalAppPage(web.getUrl());}
 private boolean validReceiptRequest(String reference,int cents){return receiptTrusted()&&!receiptLookupRunning&&reference!=null&&reference.matches("[A-Za-z0-9_-]{1,128}")&&cents>=100&&cents<=9999900;}
 private TaxiReceiptCredentials receiptCredentials(){return new TaxiReceiptCredentials(this);}
 private String loadReceiptLink(){
  try{String token=receiptCredentials().load();return TaxiReceiptOAuthClient.validToken(token)?token:"";}catch(Exception ex){return "";}
 }
 private void retrieveTaxiReceipt(String reference,int cents){
  if(!validReceiptRequest(reference,cents))return;
  String token=loadReceiptLink();
  if(token.isEmpty()){receiptLookupResult(reference,null,"Liaison non configurée. Utilise Configurer l’accès SumUp.");return;}
  receiptLookupRunning=true;
  new Thread(()->{
   try{org.json.JSONObject result=new TaxiReceiptOAuthClient().receipt(token,reference,cents);
    runOnUiThread(()->{receiptLookupRunning=false;receiptLookupResult(reference,result,null);});
   }catch(Exception ex){
    String message="Vérification du reçu indisponible. Aucun paiement déclenché.";
    if(ex instanceof TaxiReceiptOAuthClient.Rejected){
     TaxiReceiptOAuthClient.Rejected rejection=(TaxiReceiptOAuthClient.Rejected)ex;
     if(rejection.status==401)message="Liaison refusée. Reconfigure le code dédié aux reçus.";
     else if("reauthorize".equals(rejection.code))message="Autorisation SumUp expirée. Utilise Configurer l’accès SumUp.";
     else if(rejection.status==429)message="Vérification en cours. Réessaie dans quelques secondes.";
    }
    final String error=message;runOnUiThread(()->{receiptLookupRunning=false;receiptLookupResult(reference,null,error);});
   }
  },"TaxiReceiptReadOnly").start();
 }
 private void configureTaxiReceipt(String reference,int cents){
  if(!validReceiptRequest(reference,cents))return;
  final String existing=loadReceiptLink();
  if(!existing.isEmpty()){
   new AlertDialog.Builder(this).setTitle("Connexion SumUp — reçus uniquement").setMessage("Autoriser Mon Taxi Pro dans le navigateur ou modifier le code de liaison dédié.")
    .setPositiveButton("Connecter",(d,b)->startReceiptAuthorization(reference,cents,existing))
    .setNeutralButton("Modifier le code",(d,b)->promptReceiptLink(reference,cents)).setNegativeButton("Annuler",null).show();
  }else promptReceiptLink(reference,cents);
 }
 private void promptReceiptLink(String reference,int cents){
  if(!validReceiptRequest(reference,cents))return;
  final EditText field=new EditText(this);field.setSingleLine(true);field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);field.setHint("Code dédié aux reçus");
  new AlertDialog.Builder(this).setTitle("Liaison sécurisée des reçus").setMessage("Utilise uniquement le code de liaison des reçus, jamais une clé SumUp ou un code de remboursement.").setView(field)
   .setNegativeButton("Annuler",null).setPositiveButton("Connecter",(d,b)->{
    String token=field.getText().toString().trim();field.setText("");
    if(!TaxiReceiptOAuthClient.validToken(token)){receiptLookupResult(reference,null,"Code de liaison invalide.");return;}
    startReceiptAuthorization(reference,cents,token);
   }).show();
 }
 private void startReceiptAuthorization(String reference,int cents,String token){
  if(!validReceiptRequest(reference,cents))return;
  receiptLookupRunning=true;
  new Thread(()->{
   try{
    TaxiReceiptOAuthClient client=new TaxiReceiptOAuthClient();
    client.status(token);
    android.net.Uri uri=client.start(token);
    runOnUiThread(()->{
     receiptLookupRunning=false;if(!receiptTrusted())return;
     try{
      receiptCredentials().save(token);
      Intent browser=new Intent(Intent.ACTION_VIEW,uri);browser.addCategory(Intent.CATEGORY_BROWSABLE);
      receiptLookupResult(reference,null,"Autorise SumUp dans le navigateur, puis reviens et appuie sur Consulter les données officielles SumUp.");
      startActivity(browser);
     }catch(Exception ex){receiptLookupResult(reference,null,"Impossible d’ouvrir la connexion SumUp.");}
    });
   }catch(Exception ex){runOnUiThread(()->{receiptLookupRunning=false;receiptLookupResult(reference,null,"Liaison non confirmée. Vérifie le code dédié ou réessaie plus tard.");});}
  },"TaxiReceiptAuthorize").start();
 }
 private static final int CASH_RECEIPT_PICK=706, RECEIPT_PROFILE_PICK=707;
 private void receiptProfileEvent(String content,String error){if(!backupTrusted())return;try{org.json.JSONObject d=new org.json.JSONObject();if(content!=null)d.put("content",content);if(error!=null)d.put("error",error);web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-receipt-profile',{detail:"+d.toString()+"}))",null);}catch(Exception ignored){}}
 private void pickReceiptProfile(){if(!backupTrusted())return;try{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("application/json");startActivityForResult(i,RECEIPT_PROFILE_PICK);}catch(Exception ex){receiptProfileEvent(null,"Sélecteur indisponible.");}}
 private void readReceiptProfile(int code,Intent data){if(code!=RESULT_OK||data==null||data.getData()==null||!backupTrusted())return;android.net.Uri uri=data.getData();if(!"content".equals(uri.getScheme()))return;new Thread(()->{try(InputStream in=getContentResolver().openInputStream(uri);java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){if(in==null)throw new IOException();byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1){if(out.size()+n>50000)throw new IOException();out.write(buf,0,n);}String raw=new String(out.toByteArray(),java.nio.charset.StandardCharsets.UTF_8);org.json.JSONObject doc=new org.json.JSONObject(raw);if(!"taximo-receipt-profile-v1".equals(doc.optString("format")))throw new IOException();String png=doc.getJSONObject("profile").optString("signaturePng","");if(!png.isEmpty()){if(png.length()>20000)throw new IOException();byte[] bytes=Base64.decode(png,Base64.DEFAULT);BitmapFactory.Options b=new BitmapFactory.Options();b.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,b);if(b.outWidth<1||b.outHeight<1||b.outWidth>1200||b.outHeight>600||!"image/png".equals(b.outMimeType))throw new IOException();}runOnUiThread(()->receiptProfileEvent(raw,null));}catch(Exception e){runOnUiThread(()->receiptProfileEvent(null,"Profil chauffeur invalide ou illisible."));}},"ReceiptProfileImport").start();}

 private GmailTestBridge gmailBridge;
 private String sharePreviewToken,sharePreviewRaw;
 private byte[] sharePreviewBytes, sharePreviewPng;
 private boolean sharePreviewCard;
 private static boolean isTransportTaxiReceipt(org.json.JSONObject receipt){
  String layout=receipt.optString("layout");
  return "transport-taxi-v1".equals(layout)||"transport-taxi-v2".equals(layout)||"transport-taxi-v3".equals(layout);
 }
 private byte[] renderPaymentReceipt(org.json.JSONObject receipt,boolean card)throws Exception{
  if(isTransportTaxiReceipt(receipt))return TaxiTransportReceiptPdf.render(receipt,card);
  return card?TaxiCardReceiptPdf.render(receipt):TaxiCashReceiptPdf.render(receipt);
 }
 private void previewReceiptPdf(String token,String raw,boolean card){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl())||token==null||!token.matches("[0-9]{1,12}")||raw==null||raw.length()>50000)return;
  sharePreviewToken=token;sharePreviewRaw=null;sharePreviewBytes=null;sharePreviewPng=null;
  new Thread(()->{
   java.io.File file=null;android.graphics.Bitmap bitmap=null;
   try{
    org.json.JSONObject r=new org.json.JSONObject(raw);
    byte[] pdf=renderPaymentReceipt(r,card);
    file=java.io.File.createTempFile("receipt-preview-",".pdf",getCacheDir());
    try(java.io.FileOutputStream out=new java.io.FileOutputStream(file)){out.write(pdf);}
    android.os.ParcelFileDescriptor fd=android.os.ParcelFileDescriptor.open(file,android.os.ParcelFileDescriptor.MODE_READ_ONLY);
    android.graphics.pdf.PdfRenderer renderer;
    try{renderer=new android.graphics.pdf.PdfRenderer(fd);}catch(Exception ex){fd.close();throw ex;}
    try(android.graphics.pdf.PdfRenderer closeRenderer=renderer){
     if(renderer.getPageCount()!=1)throw new IOException("Unexpected page count");
     try(android.graphics.pdf.PdfRenderer.Page page=renderer.openPage(0)){
      // Native HD receipt: preserve proportions and stay within private publisher limits.
      float scale=Math.min(4f,Math.min(2000f/page.getWidth(),5000f/page.getHeight()));
      bitmap=android.graphics.Bitmap.createBitmap(Math.max(1,Math.round(page.getWidth()*scale)),Math.max(1,Math.round(page.getHeight()*scale)),android.graphics.Bitmap.Config.ARGB_8888);
      bitmap.eraseColor(android.graphics.Color.WHITE);
      page.render(bitmap,null,null,android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
     }
    }
    java.io.ByteArrayOutputStream image=new java.io.ByteArrayOutputStream();
    if(!bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,image))throw new IOException("Preview encoding");
    java.io.File archived=receiptArchive(raw,card);
    byte[] pngBytes;
    if(archived.isFile()){
     if(archived.length()<8||archived.length()>6000000)throw new IOException("Archived receipt size");
     try(java.io.FileInputStream in=new java.io.FileInputStream(archived);java.io.ByteArrayOutputStream saved=new java.io.ByteArrayOutputStream()){
      byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1){if(saved.size()+n>6000000)throw new IOException("Archived receipt size");saved.write(buf,0,n);}pngBytes=saved.toByteArray();
     }
    // Un reçu non publié reste sans QR actif.
    }else pngBytes=image.toByteArray();
    String png=android.util.Base64.encodeToString(pngBytes,android.util.Base64.NO_WRAP);
    if(png.length()>8000000)throw new IOException("Preview size");
    runOnUiThread(()->{if(!token.equals(sharePreviewToken)||!unlocked||web==null||!isLocalAppPage(web.getUrl()))return;sharePreviewRaw=raw;sharePreviewCard=card;sharePreviewBytes=pdf;sharePreviewPng=pngBytes;receiptPreviewEvent(token,png,null);});
   }catch(Exception ex){runOnUiThread(()->receiptPreviewEvent(token,null,"Impossible de préparer l’aperçu PDF. Réessaie."));}
   finally{if(bitmap!=null)bitmap.recycle();if(file!=null)file.delete();}
  },"TaxiReceiptPreview").start();
 }
 private void receiptPreviewEvent(String token,String png,String error){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl()))return;
  try{org.json.JSONObject d=new org.json.JSONObject();d.put("token",token);if(png!=null)d.put("png",png);if(error!=null)d.put("error",error);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-receipt-preview',{detail:"+d.toString()+"}))",null);
  }catch(Exception ignored){}
 }
 private void shareReceiptPdf(String token,String raw,boolean card){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl())||token==null||!token.equals(sharePreviewToken)||raw==null||!raw.equals(sharePreviewRaw)||card!=sharePreviewCard||sharePreviewBytes==null)return;
  try{
   java.io.File dir=new java.io.File(getCacheDir(),"receipt-share");if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException();
   java.io.File[] old=dir.listFiles();if(old!=null)for(java.io.File f:old)if(f.isFile()&&System.currentTimeMillis()-f.lastModified()>86400000L)f.delete();
   java.io.File file=java.io.File.createTempFile(card?"Recu-carte-":"Recu-especes-",".pdf",dir);
   try(java.io.FileOutputStream out=new java.io.FileOutputStream(file)){out.write(sharePreviewBytes);}
   android.net.Uri uri=androidx.core.content.FileProvider.getUriForFile(this,getPackageName()+".receiptfiles",file);
   Intent intent=new Intent(Intent.ACTION_SEND);intent.setType("application/pdf");intent.putExtra(Intent.EXTRA_STREAM,uri);intent.setClipData(android.content.ClipData.newRawUri("Reçu PDF",uri));intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
   startActivity(Intent.createChooser(intent,"Partager le reçu PDF"));
  }catch(Exception ex){Toast.makeText(this,"Partage PDF impossible. Aucun paiement supplémentaire.",Toast.LENGTH_LONG).show();}
 }
 private java.io.File receiptArchive(String raw,boolean card)throws Exception{
  org.json.JSONObject data=new org.json.JSONObject(raw);
  String reference=data.getString("reference");
  if(reference.trim().isEmpty())throw new IOException("Missing reference");
  byte[] hash=java.security.MessageDigest.getInstance("SHA-256").digest(((card?"card:":"cash:")+reference+(data.optLong("refundCents",0)>0?":refund:"+data.optLong("refundCents",0):"")).getBytes(java.nio.charset.StandardCharsets.UTF_8));
  StringBuilder key=new StringBuilder();for(byte b:hash)key.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
  java.io.File dir=new java.io.File(getFilesDir(),"confirmed-receipts");if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException();
  return new java.io.File(dir,key.toString()+".png");
 }
 private synchronized String receiptLinkId(String raw,boolean card)throws Exception{
  java.io.File png=receiptArchive(raw,card);
  android.util.AtomicFile file=new android.util.AtomicFile(new java.io.File(png.getParentFile(),png.getName()+".link"));
  if(file.getBaseFile().exists()){
   String id=new String(file.readFully(),java.nio.charset.StandardCharsets.US_ASCII);
   if(!id.matches("[0-9a-f]{64}"))throw new IOException("Invalid receipt link");
   return id;
  }
  byte[] random=new byte[32];new java.security.SecureRandom().nextBytes(random);
  StringBuilder id=new StringBuilder();for(byte b:random)id.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
  java.io.FileOutputStream out=file.startWrite();
  try{out.write(id.toString().getBytes(java.nio.charset.StandardCharsets.US_ASCII));file.finishWrite(out);}catch(Exception ex){file.failWrite(out);throw ex;}
  return id.toString();
 }
 private void receiptConfirmationEvent(String token,boolean saved){
  if(!receiptTrusted())return;
  try{org.json.JSONObject d=new org.json.JSONObject();d.put("token",token);d.put("saved",saved);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-receipt-confirmation',{detail:"+d.toString()+"}))",null);
  }catch(Exception ignored){}
 }
 private void confirmReceiptPng(String token,String raw,boolean card){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl())||token==null||!token.equals(sharePreviewToken)||raw==null||!raw.equals(sharePreviewRaw)||card!=sharePreviewCard||sharePreviewPng==null)return;
  try{
   java.io.File target=receiptArchive(raw,card);
   final String publicationId=receiptLinkId(raw,card);
   if(!target.exists()){
    android.util.AtomicFile atomic=new android.util.AtomicFile(target);
    java.io.FileOutputStream out=atomic.startWrite();
    try{out.write(sharePreviewPng);atomic.finishWrite(out);}catch(Exception ex){atomic.failWrite(out);throw ex;}
   }
   final byte[] confirmed=new android.util.AtomicFile(target).readFully();
   receiptConfirmationEvent(token,true);
   publishConfirmedReceipt(publicationId,confirmed,target,token,raw,card);
  }catch(Exception ex){receiptConfirmationEvent(token,false);Toast.makeText(this,"Conservation du reçu impossible. Réessaie.",Toast.LENGTH_LONG).show();}
 }
 private boolean publicationPromptOpen=false;
 private void configureReceiptPublication(){
  if(!receiptTrusted()||publicationPromptOpen)return;
  publicationPromptOpen=true;
  final EditText field=new EditText(this);
  field.setSingleLine(true);field.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
  field.setHint("Code de publication");
  AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Publication sécurisée des reçus")
   .setMessage("Code dédié aux reçus (64 caractères). Ce n’est ni une clé Google, ni une clé API Supabase, ni un code SumUp. Il sera vérifié avant enregistrement.")
   .setView(field).setNegativeButton("Plus tard",null).setPositiveButton("Vérifier et enregistrer",null).create();
  dialog.setOnDismissListener(d->{publicationPromptOpen=false;field.setText("");});
  dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
   String value=field.getText().toString().trim();
   if(!TaxiReceiptPublisher.valid(value)){field.setError("Code de 64 caractères hexadécimaux requis");return;}
   field.setEnabled(false);v.setEnabled(false);
   dialog.getButton(AlertDialog.BUTTON_POSITIVE).setText("Vérification…");
   new Thread(()->{
    TaxiReceiptPublisher.CredentialStatus status;
    try{status=TaxiReceiptPublisher.checkCredential(value);}catch(Exception ex){status=TaxiReceiptPublisher.CredentialStatus.UNAVAILABLE;}
    final TaxiReceiptPublisher.CredentialStatus result=status;
    runOnUiThread(()->{
     if(isFinishing()||isDestroyed()||!dialog.isShowing()||!receiptTrusted())return;
     field.setEnabled(true);v.setEnabled(true);
     dialog.getButton(AlertDialog.BUTTON_POSITIVE).setText("Vérifier et enregistrer");
     if(result==TaxiReceiptPublisher.CredentialStatus.REJECTED){field.setError("Code non reconnu par le serveur. L’ancien code n’a pas été modifié.");return;}
     if(result!=TaxiReceiptPublisher.CredentialStatus.ACCEPTED){field.setError("Vérification indisponible. Réessaie avec une connexion Internet. L’ancien code est conservé.");return;}
     try{new TaxiReceiptPublishCredentials(this).save(value);dialog.dismiss();retryReceiptPublications();Toast.makeText(this,"Code de publication vérifié et enregistré.",Toast.LENGTH_SHORT).show();}
     catch(Exception ex){field.setError("Stockage sécurisé indisponible");}
    });
   },"TaxiReceiptCredentialCheck").start();
  }));
  dialog.show();
 }
 private final java.util.concurrent.atomic.AtomicBoolean receiptRetryRunning=new java.util.concurrent.atomic.AtomicBoolean(false);
 private final java.util.concurrent.atomic.AtomicBoolean receiptRetryRequested=new java.util.concurrent.atomic.AtomicBoolean(false);
 private final Object receiptPublicationLock=new Object();
 private void publishReceiptOnce(String credential,String id,byte[] png,java.io.File marker)throws Exception{
  synchronized(receiptPublicationLock){
   if(marker.isFile())return;
   TaxiReceiptPublisher.publish(credential,id,png);
   if(!marker.createNewFile()&&!marker.isFile())throw new IOException("Publication marker unavailable");
  }
 }
 private void retryReceiptPublications(){retryReceiptPublications(true);}
 private void retryReceiptPublications(boolean userRequested){
  if(!receiptRetryRunning.compareAndSet(false,true)){if(userRequested){receiptRetryRequested.set(true);if(!receiptRetryRunning.get()&&receiptRetryRequested.getAndSet(false))retryReceiptPublications(true);}return;}
  new Thread(()->{
   try{
    java.io.File dir=new java.io.File(getFilesDir(),"confirmed-receipts");
    java.io.File[] files=dir.listFiles();if(files==null)return;
    boolean pending=false;
    for(java.io.File png:files)if(png.isFile()&&png.getName().endsWith(".png")&&png.length()<=6000000&&!new java.io.File(dir,png.getName()+".published").isFile()&&new java.io.File(dir,png.getName()+".link").length()==64){pending=true;break;}
    if(!pending)return;
    String credential=loadPublicationCredential();
    if(!TaxiReceiptPublisher.valid(credential)){if(userRequested)runOnUiThread(()->configureReceiptPublication());return;}
    for(java.io.File png:files){
     if(!png.getName().endsWith(".png")||!png.isFile()||png.length()>6000000)continue;
     java.io.File marker=new java.io.File(dir,png.getName()+".published");
     if(marker.exists())continue;
     java.io.File link=new java.io.File(dir,png.getName()+".link");
     if(!link.isFile()||link.length()!=64)continue;
     try{
      String id=new String(new android.util.AtomicFile(link).readFully(),java.nio.charset.StandardCharsets.US_ASCII);
      publishReceiptOnce(credential,id,new android.util.AtomicFile(png).readFully(),marker);
      final byte[] published=new android.util.AtomicFile(png).readFully();
      runOnUiThread(()->{
       try{
        if(receiptTrusted()&&sharePreviewRaw!=null&&png.equals(receiptArchive(sharePreviewRaw,sharePreviewCard))){
         sharePreviewPng=published;
         receiptPreviewEvent(sharePreviewToken,android.util.Base64.encodeToString(published,android.util.Base64.NO_WRAP),null);
        }
       }catch(Exception ignored){}
      });
     }catch(TaxiReceiptPublisher.AuthenticationException ex){
      if(userRequested)runOnUiThread(()->{if(receiptTrusted())Toast.makeText(this,"Code de publication refusé. Vérifie le code ; les reçus sont conservés.",Toast.LENGTH_LONG).show();configureReceiptPublication();});
      return;
     }catch(Exception ex){android.util.Log.w("TaxiReceiptPublish","Pending receipt publication failed: "+ex.getClass().getSimpleName());continue;}
    }
   }catch(Exception ignored){}finally{receiptRetryRunning.set(false);if(receiptRetryRequested.getAndSet(false))retryReceiptPublications(true);}
  },"TaxiReceiptRetry").start();
 }
 private String loadPublicationCredential(){
  try{return new TaxiReceiptPublishCredentials(this).load();}catch(Exception ex){return "";}
 }
 private void publishConfirmedReceipt(String id,byte[] png,java.io.File target,String token,String raw,boolean card){
  new Thread(()->{
   try{
    String credential=loadPublicationCredential();
    if(!TaxiReceiptPublisher.valid(credential)){runOnUiThread(()->configureReceiptPublication());return;}
    publishReceiptOnce(credential,id,png,new java.io.File(target.getParentFile(),target.getName()+".published"));
    runOnUiThread(()->{if(receiptTrusted()&&token.equals(sharePreviewToken)&&raw.equals(sharePreviewRaw)&&card==sharePreviewCard){sharePreviewPng=png;receiptPreviewEvent(token,android.util.Base64.encodeToString(png,android.util.Base64.NO_WRAP),null);}});
   }catch(TaxiReceiptPublisher.AuthenticationException ex){runOnUiThread(()->{if(receiptTrusted())Toast.makeText(this,"Code de publication refusé. Le reçu est conservé localement.",Toast.LENGTH_LONG).show();configureReceiptPublication();});}
   catch(Exception ex){runOnUiThread(()->Toast.makeText(this,"Reçu conservé localement. Publication indisponible.",Toast.LENGTH_LONG).show());}
  },"TaxiReceiptPublish").start();

 }
 private void showPublishedReceiptQr(String token,String raw,boolean card){
  if(!receiptTrusted())return;
  if(token==null||!token.equals(sharePreviewToken)||raw==null||!raw.equals(sharePreviewRaw)||card!=sharePreviewCard){Toast.makeText(this,"Reçu indisponible : ouvre et confirme à nouveau le reçu.",Toast.LENGTH_LONG).show();return;}
  try{
   java.io.File archived=receiptArchive(raw,card);
   if(!archived.isFile()||!new java.io.File(archived.getParentFile(),archived.getName()+".published").isFile()){
    if(!archived.isFile()){confirmReceiptPng(token,raw,card);Toast.makeText(this,"Préparation du reçu PNG. Réessaie après publication.",Toast.LENGTH_LONG).show();return;}
    Toast.makeText(this,"QR en attente de publication. Réessaie dans un instant.",Toast.LENGTH_LONG).show();retryReceiptPublications();return;
   }
   java.util.Map<com.google.zxing.EncodeHintType,Object> hints=new java.util.EnumMap<>(com.google.zxing.EncodeHintType.class);
   hints.put(com.google.zxing.EncodeHintType.MARGIN,4);
   com.google.zxing.common.BitMatrix matrix=new com.google.zxing.qrcode.QRCodeWriter().encode(TaxiReceiptPublisher.link(receiptLinkId(raw,card)),com.google.zxing.BarcodeFormat.QR_CODE,600,600,hints);
   android.graphics.Bitmap bitmap=android.graphics.Bitmap.createBitmap(600,600,android.graphics.Bitmap.Config.ARGB_8888);
   for(int y=0;y<600;y++)for(int x=0;x<600;x++)bitmap.setPixel(x,y,matrix.get(x,y)?android.graphics.Color.BLACK:android.graphics.Color.WHITE);
   android.widget.ImageView img=new android.widget.ImageView(this);img.setImageBitmap(bitmap);img.setAdjustViewBounds(true);img.setContentDescription("QR code du reçu PNG");
   new AlertDialog.Builder(this).setTitle("QR code du reçu").setView(img).setPositiveButton("Retour",null).show();
  }catch(Exception ex){Toast.makeText(this,"QR indisponible. Reçu conservé.",Toast.LENGTH_LONG).show();}
 }
 private void shareReceiptSms(String token,String raw,boolean card,String number){
  if(!receiptTrusted())return;
  if(token==null||!token.equals(sharePreviewToken)||raw==null||!raw.equals(sharePreviewRaw)||card!=sharePreviewCard){Toast.makeText(this,"Reçu indisponible : ouvre et confirme à nouveau le reçu.",Toast.LENGTH_LONG).show();return;}
  if(number==null||!number.matches("(?:[+][1-9][0-9]{6,14}|[0-9]{6,15})")){Toast.makeText(this,"Numéro invalide.",Toast.LENGTH_SHORT).show();return;}
  try{
   java.io.File archived=receiptArchive(raw,card);
   if(!new java.io.File(archived.getParentFile(),archived.getName()+".published").isFile()){
    Toast.makeText(this,"Lien pas encore disponible. Réessaie après publication.",Toast.LENGTH_LONG).show();retryReceiptPublications();return;
   }
   String id=receiptLinkId(raw,card);
   Intent intent=new Intent(Intent.ACTION_SENDTO,android.net.Uri.fromParts("smsto",number,null));
   intent.putExtra("sms_body","Votre reçu Mon Taxi Pro : "+TaxiReceiptPublisher.link(id));
   startActivity(intent);
  }catch(Exception ex){Toast.makeText(this,"SMS indisponible. Reçu conservé.",Toast.LENGTH_LONG).show();}
 }
 private void shareReceiptWhatsAppLink(String token,String raw,boolean card,String number){
  if(!receiptTrusted())return;
  if(token==null||!token.equals(sharePreviewToken)||raw==null||!raw.equals(sharePreviewRaw)||card!=sharePreviewCard){Toast.makeText(this,"Reçu indisponible : ouvre et confirme à nouveau le reçu.",Toast.LENGTH_LONG).show();return;}
  if(number==null||!number.matches("[+][1-9][0-9]{6,14}")){Toast.makeText(this,"Indique le numéro international (+32…).",Toast.LENGTH_LONG).show();return;}
  try{
   java.io.File archived=receiptArchive(raw,card);
   if(!new java.io.File(archived.getParentFile(),archived.getName()+".published").isFile()){Toast.makeText(this,"Lien pas encore disponible.",Toast.LENGTH_LONG).show();retryReceiptPublications();return;}
   String body="Votre reçu Mon Taxi Pro : "+TaxiReceiptPublisher.link(receiptLinkId(raw,card));
   android.net.Uri uri=android.net.Uri.parse("https://wa.me/"+number.substring(1)).buildUpon().appendQueryParameter("text",body).build();
   Intent intent=new Intent(Intent.ACTION_VIEW,uri);intent.setPackage("com.whatsapp");
   try{startActivity(intent);}catch(android.content.ActivityNotFoundException ex){intent.setPackage("com.whatsapp.w4b");startActivity(intent);}
  }catch(Exception ex){Toast.makeText(this,"WhatsApp indisponible. Reçu conservé.",Toast.LENGTH_LONG).show();}
 }
 private void shareReceiptPng(String token,String raw,boolean card){shareReceiptPng(token,raw,card,false);}
 private void shareReceiptPng(String token,String raw,boolean card,boolean whatsapp){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl())||token==null||!token.equals(sharePreviewToken)||raw==null||!raw.equals(sharePreviewRaw)||card!=sharePreviewCard||sharePreviewPng==null)return;
  try{
   java.io.File archived=receiptArchive(raw,card);
   byte[] original=new android.util.AtomicFile(archived).readFully();
   java.io.File dir=new java.io.File(getCacheDir(),"receipt-share");if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException();
   java.io.File[] old=dir.listFiles();if(old!=null)for(java.io.File f:old)if(f.isFile()&&System.currentTimeMillis()-f.lastModified()>86400000L)f.delete();
   java.io.File file=java.io.File.createTempFile(card?"Recu-carte-":"Recu-especes-",".png",dir);
   try(java.io.FileOutputStream out=new java.io.FileOutputStream(file)){out.write(original);}
   android.net.Uri uri=androidx.core.content.FileProvider.getUriForFile(this,getPackageName()+".receiptfiles",file);
   Intent intent=new Intent(Intent.ACTION_SEND);intent.setType("image/png");intent.putExtra(Intent.EXTRA_STREAM,uri);intent.setClipData(android.content.ClipData.newRawUri("Reçu PNG",uri));intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
   if(whatsapp){
    intent.setPackage("com.whatsapp");
    try{startActivity(intent);}catch(android.content.ActivityNotFoundException ex){intent.setPackage("com.whatsapp.w4b");startActivity(intent);}
   }else startActivity(Intent.createChooser(intent,"Partager le reçu PNG"));
  }catch(Exception ex){Toast.makeText(this,"Partage PNG impossible. Aucun paiement supplémentaire.",Toast.LENGTH_LONG).show();}
 }
 private byte[] pendingCashPdf;
 private void exportCashReceipt(String raw){exportReceiptPdf(raw,false);}
 private void exportReceiptPdf(String raw,boolean card){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl())||raw==null||raw.length()>50000||pendingCashPdf!=null)return;
  try{
   org.json.JSONObject r=new org.json.JSONObject(raw);
   pendingCashPdf=renderPaymentReceipt(r,card);
   Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("application/pdf");intent.putExtra(Intent.EXTRA_TITLE,isTransportTaxiReceipt(r)?"Transport-Taxi-Receipt.pdf":card?"Taximo-Transport-recu-carte.pdf":"Taximo-Transport-recu-especes.pdf");
   startActivityForResult(intent,CASH_RECEIPT_PICK);
  }catch(Exception ex){pendingCashPdf=null;Toast.makeText(this,"Impossible de préparer le reçu PDF.",Toast.LENGTH_LONG).show();}
 }
 private void finishCashReceiptExport(int resultCode,Intent data){
  byte[] bytes=pendingCashPdf;pendingCashPdf=null;
  if(resultCode!=RESULT_OK||bytes==null||data==null||data.getData()==null)return;
  try(java.io.OutputStream out=getContentResolver().openOutputStream(data.getData(),"w")){if(out==null)throw new IOException();out.write(bytes);out.flush();Toast.makeText(this,"Reçu PDF enregistré.",Toast.LENGTH_LONG).show();}
  catch(Exception ex){Toast.makeText(this,"Enregistrement PDF impossible. Réessaie depuis l’historique.",Toast.LENGTH_LONG).show();}
 }
 private void shareTaxiReceipt(String channel,String body){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl())||body==null||body.length()>1800||!body.startsWith("Mon Taxi Pro"))return;
  try{
   if("qr".equals(channel)){
    java.util.Map<com.google.zxing.EncodeHintType,Object> hints=new java.util.EnumMap<>(com.google.zxing.EncodeHintType.class);
    hints.put(com.google.zxing.EncodeHintType.CHARACTER_SET,"UTF-8");
    hints.put(com.google.zxing.EncodeHintType.MARGIN,4);
    com.google.zxing.common.BitMatrix matrix=new com.google.zxing.qrcode.QRCodeWriter().encode(body,com.google.zxing.BarcodeFormat.QR_CODE,600,600,hints);
    android.graphics.Bitmap bitmap=android.graphics.Bitmap.createBitmap(600,600,android.graphics.Bitmap.Config.ARGB_8888);
    for(int y=0;y<600;y++)for(int x=0;x<600;x++)bitmap.setPixel(x,y,matrix.get(x,y)?0xff000000:0xffffffff);
    android.widget.ImageView img=new android.widget.ImageView(this);img.setImageBitmap(bitmap);img.setAdjustViewBounds(true);img.setContentDescription("QR code du justificatif de paiement");
    new AlertDialog.Builder(this).setTitle("Justificatif - QR texte").setMessage("Le QR contient le texte du justificatif, pas un lien bancaire. Si le scan échoue, revenez aux autres options.").setView(img).setPositiveButton("Retour aux options",null).show();return;
   }
   android.content.Intent intent;
   if("sms".equals(channel)){intent=new android.content.Intent(android.content.Intent.ACTION_SENDTO,android.net.Uri.parse("smsto:"));intent.putExtra("sms_body",body);}
   else if("email".equals(channel)){intent=new android.content.Intent(android.content.Intent.ACTION_SENDTO,android.net.Uri.parse("mailto:"));intent.putExtra(android.content.Intent.EXTRA_SUBJECT,"Justificatif Mon Taxi Pro");intent.putExtra(android.content.Intent.EXTRA_TEXT,body);}
   else if("whatsapp".equals(channel)){
    intent=new android.content.Intent(android.content.Intent.ACTION_SEND);intent.setType("text/plain");intent.putExtra(android.content.Intent.EXTRA_TEXT,body);intent.setPackage("com.whatsapp");
    try{startActivity(intent);return;}catch(android.content.ActivityNotFoundException ex){intent.setPackage("com.whatsapp.w4b");}
   }else if("share".equals(channel)){intent=new android.content.Intent(android.content.Intent.ACTION_SEND);intent.setType("text/plain");intent.putExtra(android.content.Intent.EXTRA_TEXT,body);intent=android.content.Intent.createChooser(intent,"Partager le justificatif");}
   else return;
   startActivity(intent);
  }catch(Exception e){new AlertDialog.Builder(this).setTitle("Partage indisponible").setMessage("Aucun paiement supplémentaire n’a été lancé. Revenez aux options et choisissez un autre moyen de partage.").setPositiveButton("Retour",null).show();}
 }
 private void recordPaymentError(String stage,Exception error){
  android.util.Log.w("TaxiSumUp",stage,error);
  try{
   StringBuilder trace=new StringBuilder(stage).append(": ").append(error.getClass().getName());
   StackTraceElement[] frames=error.getStackTrace();
   for(int i=0;i<Math.min(frames.length,24);i++)trace.append("\n").append(frames[i]);
   getSharedPreferences("taxi-payment-diagnostic",MODE_PRIVATE).edit().putString("lastCrash",trace.toString()).putLong("crashTime",System.currentTimeMillis()).commit();
  }catch(RuntimeException ignored){}
 }
 private void paymentDiagnostic(String stage){
  try{getSharedPreferences("taxi-payment-diagnostic",MODE_PRIVATE).edit().putString("lastStage",stage).putLong("stageTime",System.currentTimeMillis()).commit();}catch(RuntimeException e){android.util.Log.w("TaxiSumUp","Diagnostic unavailable",e);}
 }
 private void showPaymentDiagnostic(){
  if(!receiptTrusted())return;
  android.content.SharedPreferences p=getSharedPreferences("taxi-payment-diagnostic",MODE_PRIVATE);
  String report="Dernière étape : "+p.getString("lastStage","Aucune")+"\nDate : "+new java.util.Date(p.getLong("stageTime",0))+"\n\nDernière exception :\n"+p.getString("lastCrash","Aucune exception Java enregistrée");
  new AlertDialog.Builder(this).setTitle("Diagnostic SumUp").setMessage(report).setPositiveButton("Fermer",null).setNeutralButton("Copier",(d,w)->{
   android.content.ClipboardManager clipboard=(android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE);
   clipboard.setPrimaryClip(android.content.ClipData.newPlainText("Diagnostic SumUp",report));
  }).show();
 }
 private void openSumUpCheckout(){
  try{
   org.json.JSONObject p=pendingSumUp();if(p==null||"checkout".equals(p.optString("stage"))||"result".equals(p.optString("stage")))return;
   var builder=SumUpPayment.builder().total(BigDecimal.valueOf(p.getInt("requestedCents"),2))
    .currency(SumUpPayment.Currency.EUR).title("Course Mon Taxi Pro")
    .foreignTransactionId(p.getString("attemptId")).configureRetryPolicy(2000,60000,true);
   if(p.optBoolean("localReceipt",false))builder.skipSuccessScreen();
   SumUpPayment payment=builder.build();
   setSumUpStage("checkout"); // Durable before any external debit is possible.
   paymentDiagnostic("Avant ouverture SDK checkout");
   SumUpAPI.checkout(this,payment,SUMUP_CHECKOUT);
   paymentDiagnostic("Appel SDK checkout retourné");
  }catch(Exception e){recordPaymentError("Ouverture du paiement",e);showSumUpMessage("Lancement SumUp impossible ("+e.getClass().getSimpleName()+").");if(sumUpStage("checkout"))finishSumUp("uncertain",null,null,null);else cancelSumUpSetup();}
 }
 private static Object transactionField(Object info,String... names)throws Exception{
  if(info==null)throw new IllegalArgumentException("Transaction info missing");
  for(String name:names)try{return info.getClass().getMethod(name).invoke(info);}catch(NoSuchMethodException ignored){}
  throw new IllegalArgumentException("Transaction field missing");
 }
 private void handleSumUpCheckout(android.content.Intent data){
  if(!sumUpStage("checkout"))return;
  try{
   org.json.JSONObject p=pendingSumUp();
   int code=data==null?-1:data.getIntExtra(SumUpAPI.Response.RESULT_CODE,-1);
   String foreign=data==null?null:data.getStringExtra(SumUpAPI.Param.FOREIGN_TRANSACTION_ID);
   if(!p.getString("attemptId").equals(foreign)){finishSumUp("uncertain",null,null,null);return;}
   if(code==SumUpAPI.Response.ResultCode.SUCCESSFUL){
    String tx=data.getStringExtra(SumUpAPI.Response.TX_CODE);
    Object info=data.getParcelableExtra(SumUpAPI.Response.TX_INFO);
    int cents=new BigDecimal(String.valueOf(transactionField(info,"getAmount"))).movePointRight(2).intValueExact();
    String currency=String.valueOf(transactionField(info,"getCurrency"));
    String status=String.valueOf(transactionField(info,"getPaymentStatus","getStatus"));
    if(tx==null||tx.trim().isEmpty()||cents!=p.getInt("requestedCents")||!"EUR".equals(currency)||!"SUCCESSFUL".equals(status)){
     finishSumUp("uncertain",tx,cents,currency);return;
    }
    finishSumUp("success",tx,cents,currency);
   }else if(code==SumUpAPI.Response.ResultCode.ERROR_TRANSACTION_FAILED){
    // Retry policy enabled; require a definitive transaction status, not a generic error.
    Object info=data.getParcelableExtra(SumUpAPI.Response.TX_INFO);
    String status=String.valueOf(transactionField(info,"getPaymentStatus","getStatus"));
    if("FAILED".equals(status)||"CANCELLED".equals(status))finishSumUp("FAILED".equals(status)?"declined":"cancelled",null,null,null);
    else finishSumUp("uncertain",null,null,null);
   }else finishSumUp("uncertain",null,null,null);
  }catch(Exception e){recordPaymentError("Lecture du résultat SumUp",e);finishSumUp("uncertain",null,null,null);}
 }
 private static final int BACKUP_PICK=704, BACKUP_MAX_BYTES=16*1024*1024;
 private CancellationSignal archivePurgeAuth;
 private void archivePurgeResult(String id,String token,boolean approved){
  if(!backupTrusted())return;
  try{org.json.JSONObject d=new org.json.JSONObject().put("id",id).put("token",token).put("approved",approved);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-trash-auth',{detail:"+d.toString()+"}))",null);
  }catch(Exception ignored){}
 }
 private void authorizeArchivePurge(String id,String token){
  if(!backupTrusted()||id==null||!id.matches("[A-Za-z0-9_-]{1,80}")||token==null||!token.matches("[A-Za-z0-9_-]{1,80}"))return;
  if(archivePurgeAuth!=null||!canUseFingerprint()){archivePurgeResult(id,token,false);return;}
  CancellationSignal signal=new CancellationSignal();archivePurgeAuth=signal;
  try{
   new BiometricPrompt.Builder(this).setTitle("Suppression définitive").setSubtitle("Confirme avec ton empreinte")
    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
    .setNegativeButton("Annuler",getMainExecutor(),(dialog,which)->{if(archivePurgeAuth==signal){archivePurgeAuth=null;archivePurgeResult(id,token,false);}})
    .build().authenticate(signal,getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
     @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
      if(archivePurgeAuth!=signal)return;archivePurgeAuth=null;
      archivePurgeResult(id,token,true);
     }
     @Override public void onAuthenticationError(int code,CharSequence message){
      if(archivePurgeAuth!=signal)return;archivePurgeAuth=null;archivePurgeResult(id,token,false);
     }
    });
  }catch(Exception ignored){archivePurgeAuth=null;archivePurgeResult(id,token,false);}
 }
 private boolean backupTrusted(){return unlocked&&web!=null&&isLocalAppPage(web.getUrl());}
 private void backupEvent(String action,String content,String error){
  if(!backupTrusted())return;
  try{org.json.JSONObject d=new org.json.JSONObject();if(action!=null)d.put("action",action);if(content!=null)d.put("content",content);if(error!=null)d.put("error",error);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-backup-result',{detail:"+d.toString()+"}))",null);
  }catch(Exception ignored){}
 }
 private void exportLocalBackup(String json){
  if(!backupTrusted())return;
  try{
   if(pendingSumUp()!=null)throw new IllegalStateException("Journal SumUp actif");
   if(json==null||json.length()>BACKUP_MAX_BYTES)throw new IllegalArgumentException();
   byte[] bytes=json.getBytes(java.nio.charset.StandardCharsets.UTF_8);
   if(bytes.length>BACKUP_MAX_BYTES||!"mon-taxi-android-autonome".equals(new org.json.JSONObject(json).optString("format")))throw new IllegalArgumentException();
   if(android.os.Build.VERSION.SDK_INT<29)throw new IllegalStateException("Android 10 requis");
   new Thread(()->{
    android.net.Uri target=null;
    try{
     android.content.ContentValues v=new android.content.ContentValues();
     v.put(android.provider.MediaStore.Downloads.DISPLAY_NAME,"mon_taxi_autonome_"+new java.text.SimpleDateFormat("yyyy-MM-dd_HH-mm-ss-SSS",java.util.Locale.ROOT).format(new java.util.Date())+".json");
     v.put(android.provider.MediaStore.Downloads.MIME_TYPE,"application/json");
     v.put(android.provider.MediaStore.Downloads.RELATIVE_PATH,android.os.Environment.DIRECTORY_DOWNLOADS);
     v.put(android.provider.MediaStore.Downloads.IS_PENDING,1);
     target=getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);
     if(target==null)throw new IOException();
     try(java.io.OutputStream out=getContentResolver().openOutputStream(target)){if(out==null)throw new IOException();out.write(bytes);}
     v.clear();v.put(android.provider.MediaStore.Downloads.IS_PENDING,0);
     if(getContentResolver().update(target,v,null,null)!=1)throw new IOException();
     runOnUiThread(()->backupEvent("exported",null,null));
    }catch(Exception e){if(target!=null)try{getContentResolver().delete(target,null,null);}catch(Exception ignored){}runOnUiThread(()->backupEvent(null,null,"Échec de la sauvegarde locale."));}
   }).start();
  }catch(Exception e){backupEvent(null,null,"Sauvegarde indisponible : vérifier le journal SumUp et le format.");}
 }
 private void pickLocalBackup(){
  if(!backupTrusted())return;
  try{
   if(pendingSumUp()!=null)throw new IllegalStateException();
   Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("application/json");
   startActivityForResult(intent,BACKUP_PICK);
  }catch(Exception e){backupEvent(null,null,"Sélecteur indisponible ou paiement SumUp en attente.");}
 }
 private void readLocalBackup(int code,Intent data){
  if(code!=RESULT_OK||data==null||data.getData()==null)return;
  android.net.Uri uri=data.getData();
  if(!"content".equals(uri.getScheme())){backupEvent(null,null,"Fichier invalide.");return;}
  new Thread(()->{
   try(InputStream in=getContentResolver().openInputStream(uri);java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream()){
    if(in==null)throw new IOException();
    byte[] buf=new byte[8192];int n;
    while((n=in.read(buf))!=-1){if(out.size()+n>BACKUP_MAX_BYTES)throw new IOException();out.write(buf,0,n);}
    String json=new String(out.toByteArray(),java.nio.charset.StandardCharsets.UTF_8);
    runOnUiThread(()->backupEvent("imported",json,null));
   }catch(Exception e){runOnUiThread(()->backupEvent(null,null,"Fichier de sauvegarde illisible ou trop volumineux."));}
  }).start();
 }
 private static final String LOCAL_APP_URL="file:///android_asset/index.html";
 private static boolean isLocalAppPage(String url){
  if(url==null)return false;
  android.net.Uri uri=android.net.Uri.parse(url);
  return "file".equals(uri.getScheme())&&(uri.getAuthority()==null||uri.getAuthority().isEmpty())&&"/android_asset/index.html".equals(uri.getPath());
 }
 private android.media.SoundPool paymentSoundPool;
 private int paymentSoundId=0;
 private boolean paymentSoundReady=false;
 private final java.util.Map<String,Integer> rideSoundIds=new java.util.HashMap<>();
 private final java.util.Set<Integer> readyRideSamples=new java.util.HashSet<>();
 private android.speech.tts.TextToSpeech paymentSpeech;
 private boolean paymentSpeechReady;
 private void preparePaymentSpeech(){
  if(paymentSpeech!=null)return;
  paymentSpeech=new android.speech.tts.TextToSpeech(this,status->runOnUiThread(()->{
   if(paymentSpeech==null||status!=android.speech.tts.TextToSpeech.SUCCESS)return;
   int language=paymentSpeech.setLanguage(java.util.Locale.forLanguageTag("fr-BE"));
   if(language<0)language=paymentSpeech.setLanguage(java.util.Locale.FRENCH);
   paymentSpeechReady=language>=0;
  }));
 }
 private void playRideCue(String cue){
  if(!backupTrusted()||cue==null)return;
  Integer sample=rideSoundIds.get(cue);
  if(paymentSoundPool!=null&&sample!=null&&readyRideSamples.contains(sample)){
   paymentSoundPool.play(sample,0.65f,0.65f,1,0,1.0f);
  }
 }

 private void writeWavInt(java.io.OutputStream out,int value,int bytes)throws IOException{
  for(int j=0;j<bytes;j++)out.write((value>>(8*j))&255);
 }
 private void ensureCashRegisterSound(){
  if(paymentSoundPool!=null)return;
  try{
   final int rate=44100, frames=(int)(rate*1.12);
   java.io.File wav=new java.io.File(getCacheDir(),"taxi-cash-register-single-ting-v122.wav");
   if(!wav.exists()||wav.length()<100){
    try(java.io.FileOutputStream out=new java.io.FileOutputStream(wav)){
     out.write(new byte[]{'R','I','F','F'});
     writeWavInt(out,36+frames*2,4);
     out.write(new byte[]{'W','A','V','E','f','m','t',' '});
     writeWavInt(out,16,4);writeWavInt(out,1,2);writeWavInt(out,1,2);
     writeWavInt(out,rate,4);writeWavInt(out,rate*2,4);
     writeWavInt(out,2,2);writeWavInt(out,16,2);
     out.write(new byte[]{'d','a','t','a'});writeWavInt(out,frames*2,4);
     java.util.Random noise=new java.util.Random(120);
     for(int i=0;i<frames;i++){
      double t=(double)i/rate;
      // Nouveau timbre mecanique: loquet, glissement du tiroir, cloche.
      double latch=t<0.045?(noise.nextDouble()*2-1)*Math.exp(-t*95)*0.75:0;
      double drawer=t>0.07&&t<0.24?
       (noise.nextDouble()*2-1)*0.19*Math.sin(Math.PI*(t-0.07)/0.17):0;
      double stop=t>0.245&&t<0.32?
       (noise.nextDouble()*2-1)*Math.exp(-(t-0.245)*85)*0.65:0;
      // Une seule frappe de clochette, avec attaque nette et resonance decroissante.
      double bell=0;
      double dt=t-0.32;
      if(dt>=0){
       double strike=Math.exp(-dt*220)*0.13*Math.sin(2*Math.PI*3600*dt);
       double ring=Math.exp(-dt*7.5)*
        (0.30*Math.sin(2*Math.PI*1174*dt)+
         0.16*Math.sin(2*Math.PI*1767.4*dt)+
         0.11*Math.sin(2*Math.PI*2411.8*dt)+
         0.06*Math.sin(2*Math.PI*3279.1*dt));
       bell=strike+ring;
      }
      double v=Math.max(-1,Math.min(1,latch+drawer+stop+bell));
      short pcm=(short)(v*32767);
      out.write(pcm&255);out.write((pcm>>8)&255);
     }
    }
   }
   paymentSoundPool=new android.media.SoundPool.Builder().setMaxStreams(2)
    .setAudioAttributes(new android.media.AudioAttributes.Builder()
     .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
     .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build();
   paymentSoundPool.setOnLoadCompleteListener((pool,sample,status)->{
    if(sample==paymentSoundId&&status==0)paymentSoundReady=true;
    if(status==0)readyRideSamples.add(sample);
   });
   paymentSoundId=paymentSoundPool.load(wav.getAbsolutePath(),1);
   rideSoundIds.put("loaded",paymentSoundPool.load(this,R.raw.taxi_ride_loaded,1));
   rideSoundIds.put("started",paymentSoundPool.load(this,R.raw.taxi_ride_started,1));
   rideSoundIds.put("arrived",paymentSoundPool.load(this,R.raw.taxi_ride_arrived,1));
   rideSoundIds.put("checkout",paymentSoundPool.load(this,R.raw.taxi_ride_checkout,1));
  }catch(Exception ex){
   android.util.Log.e("MonTaxi","Chargement du son de caisse impossible",ex);
  }
 }
 private void playCashRegisterSound(){
  ensureCashRegisterSound();
  if(paymentSoundReady&&paymentSoundPool!=null){
   paymentSoundPool.play(paymentSoundId,0.45f,0.45f,1,0,1.0f);
  }else{
   // Secours sonore Android deja confirme fonctionnel en V116.
   try{
    final android.media.ToneGenerator tone=new android.media.ToneGenerator(
      android.media.AudioManager.STREAM_MUSIC,45);
    tone.startTone(android.media.ToneGenerator.TONE_PROP_ACK,180);
    new Handler(Looper.getMainLooper()).postDelayed(tone::release,350);
   }catch(Exception ignored){}
  }
 }
 @Override public void onCreate(Bundle state) {
  super.onCreate(state);
  if(Build.VERSION.SDK_INT>=33){
   androidBackCallback=this::handleSystemBack;
   getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,androidBackCallback);
  }
  // A recreated Activity must not expose the previous course before authentication.
  TaxiCourseOverlay.get(this).hide();
  // Autoriser les captures d'écran demandées par l'utilisateur.
  getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
  getWindow().clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
  getWindow().getDecorView().setSystemUiVisibility(0);
  getWindow().setStatusBarColor(Color.rgb(17,24,39));
  try(InputStream image=getAssets().open("app/mercedes-foreground.webp");
      InputStream studio=getAssets().open("app/mercedes-studio.webp")){
   splashStudio=BitmapFactory.decodeStream(studio);
   if(splashStudio!=null)splashPhoto=BitmapFactory.decodeStream(image);
  }catch(IOException ignored){
   // L'interface web conserve son propre écran de démarrage.
  }
  showLock();
  ensureCashRegisterSound();
 }
 private int dp(int value){
  return Math.round(value*getResources().getDisplayMetrics().density);
 }
 private TextView lockText(String text,int size,int color){
  TextView view=new TextView(this);
  view.setText(text);
  view.setTextSize(size);
  view.setTextColor(color);
  view.setGravity(Gravity.CENTER);
  return view;
 }
 private void showLock() {
  FrameLayout content=createTaxiContent();
  unlockContent=content;
  credentialOffered=false;
  autoPromptPending=true;
  revealHome=showStartupPhoto(content);
  setContentView(content);
  content.requestApplyInsets();
  scheduleFingerprint();
 }
 private void scheduleFingerprint(){
  FrameLayout content=unlockContent;
  if(!resumed||!autoPromptPending||content==null)return;
  content.postOnAnimation(()->{
   if(!resumed||!autoPromptPending||unlockContent!=content)return;
   autoPromptPending=false;
   authenticate();
  });
 }
 private void showLockAction(boolean offerCode){
  if(lockAction==null)return;
  credentialOffered=offerCode;
  lockAction.setText(offerCode?"Utiliser le code Samsung":"Réessayer l’empreinte");
  lockAction.setOnClickListener(view->{
   if(credentialOffered)deviceCredential();
   else authenticate();
  });
  lockAction.setVisibility(View.VISIBLE);
 }
 private boolean canUseFingerprint(){
  if(Build.VERSION.SDK_INT<30)return false;
  BiometricManager manager=getSystemService(BiometricManager.class);
  return manager!=null&&manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
   ==BiometricManager.BIOMETRIC_SUCCESS;
 }
 private void authenticate(){
  if(prompting||unlocked)return;
  if(canUseFingerprint())showSystemPrompt(false);
  else showLockAction(true);
 }
 private void showSystemPrompt(boolean useCode){
  if(Build.VERSION.SDK_INT<30){
   showLockAction(true);
   return;
  }
  showSystemPromptApi30(useCode);
 }
 @android.annotation.TargetApi(30)
 private void showSystemPromptApi30(boolean useCode){
  if(Build.VERSION.SDK_INT<30){
   showLockAction(true);
   return;
  }
  prompting=true;
  credentialPrompt=useCode;
  if(lockAction!=null)lockAction.setVisibility(View.INVISIBLE);
  CancellationSignal attempt=new CancellationSignal();
  biometric=attempt;
  BiometricPrompt.Builder builder=new BiometricPrompt.Builder(this).setTitle("Ouvrir Mon Taxi Pro")
   .setAllowedAuthenticators(useCode?BiometricManager.Authenticators.DEVICE_CREDENTIAL:
    BiometricManager.Authenticators.BIOMETRIC_STRONG);
  if(!useCode){
   builder.setSubtitle("Utilise ton empreinte")
    .setNegativeButton("Annuler",getMainExecutor(),(dialog,which)->{
     if(biometric!=attempt)return;
     biometric=null;
     prompting=false;
     showLockAction(false);
    });
  }
  builder.build().authenticate(attempt,getMainExecutor(),new BiometricPrompt.AuthenticationCallback(){
   private int failedScans;
   @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result){
    if(biometric!=attempt)return;
    biometric=null;
    prompting=false;
    credentialPrompt=false;
    lockAction=null;
    openTaxi(!useCode);
   }
   @Override public void onAuthenticationFailed(){
    if(!useCode&&biometric==attempt&&++failedScans>=3)offerCredential(attempt);
   }
   @Override public void onAuthenticationError(int code,CharSequence message){
    if(biometric!=attempt)return;
    boolean canceled=code==BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED
     ||code==BiometricPrompt.BIOMETRIC_ERROR_CANCELED;
    biometric=null;
    prompting=false;
    credentialPrompt=false;
    showLockAction(useCode||!canceled);
    if(useCode&&!canceled){
     Toast.makeText(MainActivity.this,message,Toast.LENGTH_LONG).show();
    }
   }
  });
 }
 private void offerCredential(CancellationSignal attempt){
  if(biometric!=attempt)return;
  biometric=null;
  prompting=false;
  attempt.cancel();
  showLockAction(true);
 }
 private void deviceCredential(){
  if(prompting||unlocked)return;
  KeyguardManager km=(KeyguardManager)getSystemService(Context.KEYGUARD_SERVICE);
  if(km==null||!km.isDeviceSecure()){
   Toast.makeText(this,"Configure d’abord le verrouillage sécurisé Samsung.",Toast.LENGTH_LONG).show();
   return;
  }
  if(Build.VERSION.SDK_INT>=30){
   showSystemPrompt(true);
   return;
  }
  android.content.Intent intent=km.createConfirmDeviceCredentialIntent("Ouvrir Mon Taxi Pro","Confirme avec ton code Samsung");
  if(intent!=null){
   prompting=true;
   startActivityForResult(intent,91);
  }
 }
 @Override protected void onActivityResult(int requestCode,int resultCode,android.content.Intent data){
  super.onActivityResult(requestCode,resultCode,data);
  if(requestCode==WELCOME_LOGO_PICK){
   android.net.Uri uri=resultCode==RESULT_OK&&data!=null?data.getData():null;
   if(uri!=null&&"content".equals(uri.getScheme())&&unlocked&&web!=null&&isLocalAppPage(web.getUrl())){
    finishWelcomeLogoPick(new android.net.Uri[]{uri});
   }else finishWelcomeLogoPick(null);
   return;
  }
  if(requestCode==RECEIPT_PROFILE_PICK){readReceiptProfile(resultCode,data);return;}
  if(requestCode==CASH_RECEIPT_PICK){finishCashReceiptExport(resultCode,data);return;}
  if(requestCode==BACKUP_PICK){readLocalBackup(resultCode,data);return;}
  if(requestCode==SUMUP_AFFILIATE_LOGIN){
   int code=data==null?-1:data.getIntExtra(SumUpAPI.Response.RESULT_CODE,-1);
   showSumUpMessage(code==SumUpAPI.Response.ResultCode.SUCCESSFUL?"Connexion de paiement SumUp réussie.":"Connexion de paiement SumUp non aboutie (code "+code+").");
   return;
  }
  if(requestCode==SUMUP_LOGIN){
   if(sumUpStage("login")){
    int code=data==null?-1:data.getIntExtra(SumUpAPI.Response.RESULT_CODE,-1);
    if(code==SumUpAPI.Response.ResultCode.SUCCESSFUL||SumUpAPI.isLoggedIn())openSumUpReader();else {showSumUpMessage("Connexion SumUp non aboutie (code "+code+").");cancelSumUpSetup();}
   }return;
  }
  if(requestCode==SUMUP_READER){
   if(sumUpStage("reader")){
    try{if(SumUpAPI.isCardReaderConnected())openSumUpCheckout();else cancelSumUpSetup();}
    catch(RuntimeException e){recordPaymentError("Retour configuration lecteur SumUp",e);cancelSumUpSetup();}
   }return;
  }
  if(requestCode==SUMUP_CHECKOUT){paymentDiagnostic("Retour activité checkout");handleSumUpCheckout(data);return;}
  if(requestCode==TaxiContactsBridge.CONTACT_PICK&&taxiContacts!=null)taxiContacts.picked(resultCode,data);
  if(requestCode==91){
   prompting=false;
   if(resultCode==RESULT_OK)openTaxi();
  }
 }
 private FrameLayout createTaxiContent(){
  FrameLayout content=new FrameLayout(this);
  content.setBackgroundColor(SPLASH_BACKGROUND);
  if(Build.VERSION.SDK_INT>=30){
   // Réserver les barres système et la découpe en mode bord à bord.
   getWindow().setDecorFitsSystemWindows(false);
   android.view.WindowInsetsController controller=getWindow().getInsetsController();
   if(controller!=null)controller.show(WindowInsets.Type.statusBars());
   content.setOnApplyWindowInsetsListener((view,insets)->{
    android.graphics.Insets safe=insets.getInsets(
     WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
    view.setPadding(safe.left,safe.top,safe.right,safe.bottom);
    return WindowInsets.CONSUMED;
   });
  }
  return content;
 }
 private void openTaxi(){openTaxi(false);}
 private void openTaxi(boolean withFingerprint) {
  unlockedWithFingerprint=withFingerprint;
  unlocked=true;
  prepareIdleSumUpReader();
  FrameLayout content=unlockContent;
  Runnable reveal=revealHome;
  unlockContent=null;
  revealHome=null;
  if(content!=null&&reveal!=null&&content.isAttachedToWindow()){
   attachTaxiWeb(content,true);
   content.postOnAnimation(reveal);
   return;
  }
  content=createTaxiContent();
  setContentView(content);
  content.requestApplyInsets();
  attachTaxiWeb(content,false);
 }
 private void attachTaxiWeb(FrameLayout content,boolean covered){
  if(web==null){
   web=new WebView(this);
   web.setBackgroundColor(SPLASH_BACKGROUND);
   WebSettings settings=web.getSettings();
   settings.setUserAgentString(settings.getUserAgentString()+" MonTaxiNativeSplash");
   settings.setMediaPlaybackRequiresUserGesture(false);
   web.setWebViewClient(new WebViewClient(){
    @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap favicon){
     super.onPageStarted(view,url,favicon);
     setWelcomeBoardVisible(false);
     finishWelcomeLogoPick(null);
    }
    @Override public void onPageFinished(WebView view,String url){super.onPageFinished(view,url);webHealthHandler.postDelayed(MainActivity.this::verifyWebContent,9000L);}
    @Override public void onReceivedError(WebView view,WebResourceRequest req,WebResourceError error){
     if(!req.isForMainFrame())return;
     android.net.Uri uri=req.getUrl();
     // Une ressource secondaire indisponible ne doit pas remplacer toute la page.
     if(uri==null||!isLocalAppPage(uri.toString()))return;
     webHealthHandler.postDelayed(MainActivity.this::verifyWebContent,1000L);
    }
    @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
     // Le processus WebView est mort : ne jamais réutiliser cette instance.
     webHealthHandler.removeCallbacksAndMessages(null);
     if(view.getParent() instanceof android.view.ViewGroup)
      ((android.view.ViewGroup)view.getParent()).removeView(view);
     setWelcomeBoardVisible(false);
     finishWelcomeLogoPick(null);
     view.destroy();
     if(web==view)web=null;
     recoveryShown=false;
     runOnUiThread(()->{
      if(isFinishing()||isDestroyed())return;
      Toast.makeText(MainActivity.this,"Affichage interrompu. Rouvre Mon Taxi Pro pour récupérer tes saisies sauvegardées.",Toast.LENGTH_LONG).show();
      showLock();
     });
     return true;
    }
    @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
     String url=req.getUrl().toString();
     return !isLocalAppPage(url);
    }
   });
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void exportJson(String json){runOnUiThread(()->exportLocalBackup(json));}
    @android.webkit.JavascriptInterface public void pickJson(){runOnUiThread(()->pickLocalBackup());}
    @android.webkit.JavascriptInterface public void approveRestore(){runOnUiThread(()->{
     if(!backupTrusted())return;
     try{if(pendingSumUp()!=null){backupEvent(null,null,"Journal SumUp encore actif : restauration interdite.");return;}backupEvent("restore-approved",null,null);}
     catch(Exception e){backupEvent(null,null,"Journal SumUp à vérifier.");}
    });}
   },"TaxiBackup");
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void authorizePurge(String id,String token){runOnUiThread(()->authorizeArchivePurge(id,token));}
   },"TaxiArchive");
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void setSoundEnabled(boolean enabled){
     runOnUiThread(()->{if(web!=null&&isLocalAppPage(web.getUrl())) TaxiReminderReceiver.setSoundEnabled(MainActivity.this,enabled);});
    }
    @android.webkit.JavascriptInterface public void schedule(String json){
     runOnUiThread(()->{
      if(web!=null&&isLocalAppPage(web.getUrl())){
       TaxiReminderReceiver.schedule(MainActivity.this,json);
      }
     });
    }
    @android.webkit.JavascriptInterface public void enable(){
     runOnUiThread(()->{
      if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
          !=android.content.pm.PackageManager.PERMISSION_GRANTED){
       requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},36);
      }else enableExactTaxiReminders();
     });
    }
   },"TaxiReminder");
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void tap(){
     runOnUiThread(()->{
      if(web==null||!web.hasWindowFocus())return;
      String url=web.getUrl();
      if(isLocalAppPage(url)){
       web.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK);
      }
     });
    }
   },"TaxiHaptics");
   // Son natif de caisse enregistreuse : fichier WAV local joue par SoundPool.
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void play(){
     runOnUiThread(()->{
      if(!backupTrusted())return;
      playCashRegisterSound();
      new Handler(Looper.getMainLooper()).postDelayed(()->{
       if(backupTrusted()&&paymentSpeech!=null&&paymentSpeechReady)
        paymentSpeech.speak("Paiement réussi",android.speech.tts.TextToSpeech.QUEUE_FLUSH,null,"taxi-payment-confirmed");
      },950);
     });
    }
    @android.webkit.JavascriptInterface public void rideCue(String cue){
     runOnUiThread(()->playRideCue(cue));
    }
   },"TaxiPaymentSound");
   preparePaymentSpeech();
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void checkout(String courseId,String attemptId,int cents){
     runOnUiThread(()->{if(unlocked&&web!=null&&isLocalAppPage(web.getUrl()))beginSumUpPayment(courseId,attemptId,cents,false);});
    }
    @android.webkit.JavascriptInterface public void checkoutWithLocalReceipt(String courseId,String attemptId,int cents){
     runOnUiThread(()->{if(unlocked&&web!=null&&isLocalAppPage(web.getUrl()))beginSumUpPayment(courseId,attemptId,cents,true);});
    }
    @android.webkit.JavascriptInterface public void recover(){runOnUiThread(()->publishSumUp());}
    @android.webkit.JavascriptInterface public void recoverInterrupted(String courseId,String attemptId){runOnUiThread(()->recoverInterruptedSumUp(courseId,attemptId));}
    @android.webkit.JavascriptInterface public void resolvePreCheckout(String nativeAttemptId){runOnUiThread(()->resolvePreCheckoutSumUp(nativeAttemptId));}
    @android.webkit.JavascriptInterface public void findReceipt(String courseId,int cents){runOnUiThread(()->findSumUpReceipt(courseId,cents));}
    @android.webkit.JavascriptInterface public void paymentDiagnostic(){runOnUiThread(()->showPaymentDiagnostic());}
     @android.webkit.JavascriptInterface public void configureAffiliate(){runOnUiThread(()->configureSumUpAffiliate());}
     @android.webkit.JavascriptInterface public void configurePaymentLookup(){runOnUiThread(()->configureTaxiReceipt("configuration",100));}
    @android.webkit.JavascriptInterface public void verifyOnline(String courseId,String attemptId){runOnUiThread(()->verifySumUpOnline(courseId,attemptId));}
    @android.webkit.JavascriptInterface public void ack(String attemptId){runOnUiThread(()->{if(unlocked&&web!=null&&isLocalAppPage(web.getUrl()))ackSumUp(attemptId);});}
   },"TaxiSumUp");
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void share(String channel,String body){runOnUiThread(()->shareTaxiReceipt(channel,body));}
    @android.webkit.JavascriptInterface public void retrieve(String reference,int cents){runOnUiThread(()->retrieveTaxiReceipt(reference,cents));}
    @android.webkit.JavascriptInterface public void configure(String reference,int cents){runOnUiThread(()->configureTaxiReceipt(reference,cents));}
    @android.webkit.JavascriptInterface public void configurePublication(){runOnUiThread(()->configureReceiptPublication());}
    @android.webkit.JavascriptInterface public void importProfile(){runOnUiThread(()->pickReceiptProfile());}
    @android.webkit.JavascriptInterface public void cashPdf(String raw){runOnUiThread(()->exportCashReceipt(raw));}
    @android.webkit.JavascriptInterface public void cardPdf(String raw){runOnUiThread(()->exportReceiptPdf(raw,true));}
    @android.webkit.JavascriptInterface public void emailPdf(String token,String raw,boolean card,String to){runOnUiThread(()->{
     if(!receiptTrusted())return;
     if(token==null||!token.equals(sharePreviewToken)||raw==null||!raw.equals(sharePreviewRaw)||card!=sharePreviewCard||sharePreviewBytes==null||gmailBridge==null){Toast.makeText(MainActivity.this,"Reçu indisponible : ouvre et confirme à nouveau le reçu.",Toast.LENGTH_LONG).show();return;}
     try{if(!receiptArchive(raw,card).isFile())throw new IOException();gmailBridge.sendReceipt(to,sharePreviewBytes.clone());}
     catch(Exception ex){Toast.makeText(MainActivity.this,"Reçu non confirmé.",Toast.LENGTH_LONG).show();}
    });}
    @android.webkit.JavascriptInterface public void sharePdf(String token,String raw,boolean card){runOnUiThread(()->shareReceiptPdf(token,raw,card));}
    @android.webkit.JavascriptInterface public void confirmPng(String token,String raw,boolean card){runOnUiThread(()->confirmReceiptPng(token,raw,card));}
    @android.webkit.JavascriptInterface public void shareSms(String token,String raw,boolean card,String number){runOnUiThread(()->shareReceiptSms(token,raw,card,number));}
    @android.webkit.JavascriptInterface public void showQr(String token,String raw,boolean card){runOnUiThread(()->showPublishedReceiptQr(token,raw,card));}
    @android.webkit.JavascriptInterface public void shareWhatsAppLink(String token,String raw,boolean card,String number){runOnUiThread(()->shareReceiptWhatsAppLink(token,raw,card,number));}
    @android.webkit.JavascriptInterface public void shareWhatsApp(String token,String raw,boolean card){runOnUiThread(()->shareReceiptPng(token,raw,card,true));}
    @android.webkit.JavascriptInterface public void sharePng(String token,String raw,boolean card){runOnUiThread(()->shareReceiptPng(token,raw,card));}
    @android.webkit.JavascriptInterface public void previewPdf(String token,String raw,boolean card){runOnUiThread(()->previewReceiptPdf(token,raw,card));}
   },"TaxiReceipt");
   gmailBridge=new GmailTestBridge(this, () -> unlocked && web != null && isLocalAppPage(web.getUrl()));
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void requestPosition(){runOnUiThread(()->requestTaxiPosition());}
    @android.webkit.JavascriptInterface public void nearby(String token,double lat,double lon){runOnUiThread(()->requestTaxiNearby(token,lat,lon));}
    @android.webkit.JavascriptInterface public void searchAddress(String token,String query){runOnUiThread(()->searchTaxiAddress(token,query));}
    @android.webkit.JavascriptInterface public void placeMap(String token,boolean aerial,double x1,double y1,double x2,double y2,int w,int h){runOnUiThread(()->requestSavedPlaceMap(token,aerial,x1,y1,x2,y2,w,h));}
    @android.webkit.JavascriptInterface public void checkArrivalCoordinates(String token,double lat,double lon){runOnUiThread(()->{if(Double.isFinite(lat)&&Double.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)checkTaxiArrivalFixed(token,lat,lon);});}
    @android.webkit.JavascriptInterface public void checkArrival(String token,String address){runOnUiThread(()->checkTaxiArrival(token,address));}
    @android.webkit.JavascriptInterface public void checkArrivalBru(String token){runOnUiThread(()->checkTaxiArrivalBru(token));}
    @android.webkit.JavascriptInterface public void checkArrivalLuxembourg(String token){runOnUiThread(()->checkTaxiArrivalFixed(token,TaxiLuxembourgSquare.LATITUDE,TaxiLuxembourgSquare.LONGITUDE));}
   },"TaxiLocation");
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void keepScreenOn(boolean enabled){runOnUiThread(()->{
     setWelcomeBoardVisible(enabled&&resumed&&unlocked&&web!=null&&isLocalAppPage(web.getUrl()));
    });}
   },"TaxiWelcomeBoard");
   web.addJavascriptInterface(gmailBridge, "TaxiGmail");
   web.addJavascriptInterface(new TaxiRefundBridge(this,web,()->unlocked&&web!=null&&isLocalAppPage(web.getUrl())),"TaxiRefund");
   taxiContacts=new TaxiContactsBridge(this,web);
   web.addJavascriptInterface(taxiContacts,"TaxiContacts");
   web.addJavascriptInterface(new Object(){
    @android.webkit.JavascriptInterface public void show(){runOnUiThread(()->{
     if(!unlocked||web==null||!web.hasWindowFocus()||!isLocalAppPage(web.getUrl()))return;
     web.evaluateJavascript("document.activeElement?.matches('[data-commission-sms-draft] textarea') === true",focused->{
      if(!"true".equals(focused)||!unlocked||web==null||!web.hasWindowFocus()||!isLocalAppPage(web.getUrl()))return;
      android.view.inputmethod.InputMethodManager ime=getSystemService(android.view.inputmethod.InputMethodManager.class);
      if(ime!=null)ime.showSoftInput(web,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);
     });
    });}
   },"TaxiCommissionKeyboard");
   web.setWebChromeClient(new WebChromeClient(){
    @Override public boolean onShowFileChooser(WebView view,ValueCallback<android.net.Uri[]> callback,FileChooserParams params){
     return welcomeLogoChooser(view,callback,params);
    }
   });
   WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);s.setBlockNetworkLoads(true);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setCacheMode(WebSettings.LOAD_NO_CACHE);
  }
  // L APK Android utilise exclusivement son interface embarquee, independante de Chrome.
  if(!isLocalAppPage(web.getUrl()))web.loadUrl(LOCAL_APP_URL);
  webHealthHandler.postDelayed(this::verifyWebContent,15000L);
  if(web.getParent() instanceof android.view.ViewGroup)((android.view.ViewGroup)web.getParent()).removeView(web);
  web.setVisibility(covered?View.INVISIBLE:View.VISIBLE);
  web.setAlpha(covered?0f:1f);
  FrameLayout.LayoutParams phoneLayout=new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER_HORIZONTAL);
  content.addView(web,0,phoneLayout);
  final WebView taxiView=web;
  content.addOnLayoutChangeListener((container,left,top,right,bottom,ol,ot,or,ob)->
   taxiView.post(()->resizeTaxiWeb(taxiView,container)));
  taxiView.post(()->resizeTaxiWeb(taxiView,content));
  web.onResume();
 }
 private Runnable showStartupPhoto(FrameLayout content){
  LinearLayout art=new LinearLayout(this);
  art.setOrientation(LinearLayout.VERTICAL);
  FrameLayout scene=new FrameLayout(this);


  FrameLayout vehicle=new FrameLayout(this);
  vehicle.setScaleX(.84f);
  vehicle.setScaleY(.84f);
  scene.addView(vehicle,new FrameLayout.LayoutParams(-1,-1));
  GradientDrawable shadowFill=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
   new int[]{0xc0000000,0x5c000000,0x00000000});
  shadowFill.setGradientType(GradientDrawable.RADIAL_GRADIENT);
  View shadow=new View(this);
  shadow.setBackground(shadowFill);
  shadow.setScaleY(.11f);
  vehicle.addView(shadow,new FrameLayout.LayoutParams(-1,-1));
  ImageView photo=new ImageView(this);
  photo.setImageBitmap(splashPhoto);
  photo.setScaleType(ImageView.ScaleType.FIT_CENTER);
  vehicle.addView(photo,new FrameLayout.LayoutParams(-1,-1));
  WheelTreads treads=new WheelTreads();
  vehicle.addView(treads,new FrameLayout.LayoutParams(-1,-1));

  scene.addOnLayoutChangeListener((view,left,top,right,bottom,oldLeft,oldTop,oldRight,oldBottom)->{
   int side=Math.min(right-left,bottom-top);
   shadowFill.setGradientRadius(Math.max(1f,.4f*side));
   shadow.setTranslationY(.41f*side);
  });
  art.addView(scene,new LinearLayout.LayoutParams(-1,0,1f));
  int labelHeight=dp(58)+dp(9)+dp(27)+dp(28);
  LinearLayout signature=new LinearLayout(this);
  signature.setOrientation(LinearLayout.VERTICAL);
  signature.setAlpha(0f);
  LinearLayout.LayoutParams signatureSize=new LinearLayout.LayoutParams(-2,labelHeight);
  signatureSize.gravity=Gravity.CENTER_HORIZONTAL;
  art.addView(signature,signatureSize);
  TextView title=lockText("TAXIMO",46,0xffe7d2a6);
  title.setTypeface(Typeface.create("serif",Typeface.NORMAL));
  title.setLetterSpacing(.21f);
  title.getPaint().setShader(new LinearGradient(0f,0f,0f,title.getTextSize(),
   0xfffff3d7,0xffc3a16b,Shader.TileMode.CLAMP));
  signature.addView(title,new LinearLayout.LayoutParams(-2,dp(58)));
  View separator=new View(this);
  separator.setBackgroundColor(0xff8a7249);
  LinearLayout.LayoutParams separatorSize=new LinearLayout.LayoutParams(dp(82),dp(1));
  separatorSize.gravity=Gravity.CENTER_HORIZONTAL;
  separatorSize.bottomMargin=dp(8);
  signature.addView(separator,separatorSize);
  TextView city=lockText("Bruxelles Mobility",13,0xffe7d2a6);
  city.setLetterSpacing(.08f);
  signature.addView(city,new LinearLayout.LayoutParams(-1,dp(27)));
  TextView continueHint=lockText("",12,0xffbca98c);
  lockAction=continueHint;
  continueHint.setVisibility(View.INVISIBLE);
  LinearLayout.LayoutParams hintSize=new LinearLayout.LayoutParams(-2,dp(28));
  hintSize.gravity=Gravity.CENTER_HORIZONTAL;
  signature.addView(continueHint,hintSize);
  FrameLayout cover=new FrameLayout(this){
   @Override protected void onMeasure(int widthSpec,int heightSpec){
    int side=Math.max(0,Math.min(MeasureSpec.getSize(widthSpec),MeasureSpec.getSize(heightSpec)-labelHeight-dp(24)));
    FrameLayout.LayoutParams size=(FrameLayout.LayoutParams)art.getLayoutParams();
    size.width=side;
    size.height=side+labelHeight;
    super.onMeasure(widthSpec,heightSpec);
   }
  };
  ImageView backdrop=new ImageView(this);
  backdrop.setBackgroundColor(SPLASH_BACKGROUND);
  backdrop.setImageBitmap(splashStudio);
  backdrop.setColorFilter(0x20101927,android.graphics.PorterDuff.Mode.SRC_ATOP);
  backdrop.setScaleType(ImageView.ScaleType.FIT_XY);
  backdrop.setScaleY(2.18f);
  backdrop.addOnLayoutChangeListener((view,left,top,right,bottom,oldLeft,oldTop,oldRight,oldBottom)->
   backdrop.setPivotY(bottom-top));
  cover.addView(backdrop,new FrameLayout.LayoutParams(-1,-1));
  cover.setClickable(true);
  art.setScaleX(.025f);
  art.setScaleY(.025f);
  art.setAlpha(0f);
  cover.addView(art,new FrameLayout.LayoutParams(0,0,Gravity.CENTER));
  content.addView(cover,new FrameLayout.LayoutParams(-1,-1));
  Runnable exit=()->{
   if(!cover.isAttachedToWindow()||!unlocked||signature.getAlpha()<1f)return;
   if(web!=null&&web.getVisibility()==View.VISIBLE)return;
   continueHint.setVisibility(View.INVISIBLE);
   if(web==null){
    content.removeView(cover);
    return;
   }
   web.setScaleX(.12f);
   web.setScaleY(.12f);
   web.setVisibility(View.VISIBLE);
   ValueAnimator transition=ValueAnimator.ofFloat(0f,1f);
   transition.setDuration(SPLASH_TRANSITION_MS);
   if(unlockedWithFingerprint)transition.setStartDelay(SPLASH_FINGERPRINT_HOLD_MS);
   transition.setInterpolator(new AccelerateDecelerateInterpolator());
   transition.addUpdateListener(new ValueAnimator.AnimatorUpdateListener(){
    private int photoBlur;
    private int appBlur=-1;
    @Override public void onAnimationUpdate(ValueAnimator frame){
     float progress=(float)frame.getAnimatedValue();
     float appScale=.12f+.88f*smoothStartupPhase(progress,.1f,1f);
     web.setScaleX(appScale);
     web.setScaleY(appScale);
     backdrop.setAlpha(1f-smoothStartupPhase(progress,.12f,.85f));
     art.setAlpha(1f-smoothStartupPhase(progress,.18f,.95f));
     web.setAlpha(smoothStartupPhase(progress,.1f,.38f));
     if(Build.VERSION.SDK_INT>=31){
      int nextPhotoBlur=Math.round(18f*smoothStartupPhase(progress,0f,.88f));
      int nextAppBlur=Math.round(9f*(1f-smoothStartupPhase(progress,.1f,.76f)));
      if(nextPhotoBlur!=photoBlur){
       photoBlur=nextPhotoBlur;
       setStartupBlur(art,dp(photoBlur));
      }
      if(nextAppBlur!=appBlur){
       appBlur=nextAppBlur;
       setStartupBlur(web,dp(appBlur));
      }
     }
    }
   });
   transition.addListener(new AnimatorListenerAdapter(){
    @Override public void onAnimationEnd(Animator animation){
     content.removeView(cover);
    }
   });
   transition.start();
  };
  cover.postOnAnimation(()->{
   art.setTranslationY(cover.getHeight()*.48f);
   float restingOffset=.04f*scene.getHeight();
   float approachOffset=-.01f*scene.getHeight();
   vehicle.setTranslationY(restingOffset+approachOffset);
   ValueAnimator approach=ValueAnimator.ofFloat(0f,1f);
   approach.setDuration(SPLASH_ENTRANCE_MS);
   approach.setInterpolator(new AccelerateDecelerateInterpolator());
   approach.addUpdateListener(frame->{
    float progress=(float)frame.getAnimatedValue();
    float vehicleScale=.84f+.16f*progress;
    vehicle.setTranslationY(restingOffset+approachOffset*(1f-progress));
    vehicle.setScaleX(vehicleScale);
    vehicle.setScaleY(vehicleScale);
    treads.progress=progress;
    treads.invalidate();
   });
   approach.start();
   art.animate().translationY(0f).scaleX(1f).scaleY(1f).alpha(1f)
    .setDuration(SPLASH_ENTRANCE_MS).setInterpolator(new AccelerateDecelerateInterpolator())
    .withEndAction(()->{
     signature.setTranslationX(-.65f*signature.getWidth());
     signature.animate().translationX(0f).alpha(1f).setDuration(550L)
      .setInterpolator(new AccelerateDecelerateInterpolator())
      .withEndAction(()->{
       if(!cover.isAttachedToWindow())return;
       shineTitle(title);
       if(unlocked)exit.run();
      }).start();
    }).start();
  });
  return exit;
 }
 private final class WheelTreads extends View{
  private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
  private final int[] treadPositions={103,824};
  private float progress;

  WheelTreads(){super(MainActivity.this);}

  @Override protected void onDraw(Canvas canvas){
   super.onDraw(canvas);
   float pulse=(float)Math.sin(Math.PI*progress);
   if(pulse<=0f)return;
   canvas.save();
   canvas.scale(getWidth()/1000f,getHeight()/1000f);
   paint.setStrokeWidth(1.4f);
   float offset=(progress*72f)%12f;
   for(int left:treadPositions){
    canvas.save();
    canvas.clipRect(left,849f,left+73,901f);
    for(float y=837f+offset;y<913f;y+=12f){
     float edge=Math.max(0f,1f-Math.abs(y-875f)/27f);
     paint.setColor(Color.argb(Math.round(25f*pulse*edge),150,150,150));
     canvas.drawLine(left+2,y,left+71,y-4f,paint);
    }
    canvas.restore();
   }
   canvas.restore();
  }
 }
 private void shineTitle(TextView title){
  ValueAnimator shine=ValueAnimator.ofFloat(0f,1f,0f);
  shine.setDuration(650L);
  shine.addUpdateListener(frame->{
   float intensity=(float)frame.getAnimatedValue();
   title.setShadowLayer(dp(8)*intensity,0f,0f,Color.argb(Math.round(180f*intensity),255,226,170));
  });
  shine.start();
 }
 private float smoothStartupPhase(float progress,float start,float end){
  float fraction=Math.max(0f,Math.min(1f,(progress-start)/(end-start)));
  return fraction*fraction*(3f-2f*fraction);
 }
 private void setStartupBlur(View view,float radius){
  // RenderEffect is a public Android API available from Android 12 only.
  if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.S){
   view.setRenderEffect(radius>0f?RenderEffect.createBlurEffect(radius,radius,Shader.TileMode.CLAMP):null);
  }
 }
 private void enableExactTaxiReminders(){
  TaxiReminderReceiver.restore(this);
  if(Build.VERSION.SDK_INT>=31&&!getSystemService(android.app.AlarmManager.class).canScheduleExactAlarms()){
   android.content.Intent settings=new android.content.Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
       android.net.Uri.parse("package:"+getPackageName()));
   if(settings.resolveActivity(getPackageManager())!=null)startActivity(settings);
  }else Toast.makeText(this,"Alertes de courses activées",Toast.LENGTH_SHORT).show();
 }
 private boolean taxiNearbyRunning=false;
 private TaxiGooglePlaces taxiGooglePlaces;
 private TaxiGooglePlaces googlePlaces(){
  if(taxiGooglePlaces==null)taxiGooglePlaces=new TaxiGooglePlaces(this);
  return taxiGooglePlaces;
 }
 private void publishGoogleNearby(String token,double lat,double lon,org.json.JSONArray rows,boolean success){
  // Successful Google results are never mixed with the historical POI database.
  // The caller selects a separate local search if Google is unavailable.
  new Thread(()->{
   org.json.JSONObject result=new org.json.JSONObject();
   try{
    result.put("elements",rows);
    result.put("provider","google-places");
    result.put("placesAvailable",success);
    String street=reverseAndroidStreet(lat,lon);
    if(street!=null){result.put("street",street);result.put("streetApproximate",true);result.put("streetProvider","android");}
   }catch(Exception ignored){}
   runOnUiThread(()->{taxiNearbyRunning=false;publishTaxiNearby(token,result);});
  },"TaxiGoogleNearby").start();
 }
 private void requestTaxiNearby(String token,double lat,double lon){
  if(!taxiLocationTrusted()||token==null||!token.matches("[0-9]{1,16}")||!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return;
  if(taxiNearbyRunning){publishTaxiNearby(token,null);return;}
  taxiNearbyRunning=true;
  if(googlePlaces().configured()){
   googlePlaces().nearby(lat,lon,(rows,ok)->{if(ok)publishGoogleNearby(token,lat,lon,rows,true);else requestLocalNearby(token,lat,lon);});
   return;
  }
  requestLocalNearby(token,lat,lon);
 }
 private synchronized java.io.File taxiPoiDatabase() throws java.io.IOException {
    java.io.File file=new java.io.File(getFilesDir(),"belgium-poi-v1.sqlite");
    if(!file.exists()){
     java.io.File temp=new java.io.File(getFilesDir(),"belgium-poi-v1.tmp");
     try(java.io.InputStream in=getAssets().open("belgium-poi.sqlite");java.io.FileOutputStream out=new java.io.FileOutputStream(temp)){
      byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
     }
     if(!temp.renameTo(file))throw new java.io.IOException("Database copy failed");
    }
    return file;
 }
 private void requestLocalNearby(String token,double lat,double lon){
  new Thread(()->{
   org.json.JSONObject result=new org.json.JSONObject();
   org.json.JSONArray elements=new org.json.JSONArray();
   boolean hasNearby=false;
   try{
    java.io.File file=taxiPoiDatabase();
    double dy=150.0/111195.0,dx=dy/Math.max(0.001,Math.cos(Math.toRadians(lat)));
    try(android.database.sqlite.SQLiteDatabase db=android.database.sqlite.SQLiteDatabase.openDatabase(file.getPath(),null,android.database.sqlite.SQLiteDatabase.OPEN_READONLY);
        android.database.Cursor cursor=db.rawQuery("SELECT name,lat,lon FROM poi WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?",new String[]{Double.toString(lat-dy),Double.toString(lat+dy),Double.toString(lon-dx),Double.toString(lon+dx)})){
     while(cursor.moveToNext()){
      org.json.JSONObject item=new org.json.JSONObject(),tags=new org.json.JSONObject();
      String name=cursor.getString(0);double y=cursor.getDouble(1),x=cursor.getDouble(2);
      if(name==null||name.trim().isEmpty()||taxiDistance(lat,lon,y,x)>150)continue;
      tags.put("name",name);item.put("tags",tags);item.put("lat",y);item.put("lon",x);elements.put(item);hasNearby=true;
     }
    }
   }catch(Exception e){android.util.Log.w("TaxiNearby","Offline database unavailable",e);}
   try{
    result.put("elements",elements);
    if(!hasNearby){String street=reverseTaxiStreet(lat,lon);if(street!=null){result.put("street",street);result.put("streetApproximate",true);}}
   }catch(Exception e){android.util.Log.w("TaxiNearby","Street fallback unavailable",e);}
   final org.json.JSONObject response=result;
   runOnUiThread(()->{taxiNearbyRunning=false;publishTaxiNearby(token,response);});
  },"TaxiNearby").start();
 }
 private static double taxiDistance(double lat,double lon,double y,double x){
  double a=Math.pow(Math.sin(Math.toRadians(y-lat)/2),2)+Math.cos(Math.toRadians(lat))*Math.cos(Math.toRadians(y))*Math.pow(Math.sin(Math.toRadians(x-lon)/2),2);
  return 12742000*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
 }
 private java.io.File taxiStreetDatabase()throws java.io.IOException{
  java.io.File file=new java.io.File(getFilesDir(),"belgium-streets-v2.sqlite");
  synchronized(this){
   if(!file.exists()){
    java.io.File temp=new java.io.File(getFilesDir(),"belgium-streets-v2.tmp");
    try(java.io.InputStream in=getAssets().open("belgium-streets.sqlite");java.io.FileOutputStream out=new java.io.FileOutputStream(temp)){
     byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
    }
    if(!temp.renameTo(file))throw new java.io.IOException("Database copy failed");
   }
  }
  return file;
 }
 private String reverseTaxiStreet(double lat,double lon){
  // Prefer the address index already packaged in Mon Taxi Pro; no network required.
  String best=null,addressLabel=null;double distance=150,addressDistance=150;
  try{
   java.io.File file=taxiStreetDatabase();
   double dy=150.0/111195.0,dx=dy/Math.max(0.001,Math.cos(Math.toRadians(lat)));
   String[] bounds={Double.toString(lat-dy),Double.toString(lat+dy),Double.toString(lon-dx),Double.toString(lon+dx)};
   try(android.database.sqlite.SQLiteDatabase db=android.database.sqlite.SQLiteDatabase.openDatabase(file.getPath(),null,android.database.sqlite.SQLiteDatabase.OPEN_READONLY)){
    for(String table:new String[]{"street","address"}){
     try(android.database.Cursor cursor=db.rawQuery("SELECT label,lat,lon FROM "+table+" WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?",bounds)){
      while(cursor.moveToNext()){
       String name=cursor.getString(0);double d=taxiDistance(lat,lon,cursor.getDouble(1),cursor.getDouble(2));
       if(name==null||name.trim().isEmpty())continue;
       if("address".equals(table)&&d<addressDistance){addressDistance=d;addressLabel=name.trim();}
       if(d<distance){distance=d;best=name.trim();}
      }
     }
    }
   }
  }catch(Exception e){android.util.Log.w("TaxiNearby","Offline street index unavailable",e);}
  if(addressLabel!=null&&addressDistance<=40)return addressLabel;
  if(best!=null)return best;
  return reverseAndroidStreet(lat,lon);
 }
 private String reverseAndroidStreet(double lat,double lon){
  // A real Android reverse-geocoded street is the last fallback, never raw coordinates.
  try{
   if(android.location.Geocoder.isPresent()){
    java.util.List<android.location.Address> matches=new android.location.Geocoder(this,java.util.Locale.FRANCE).getFromLocation(lat,lon,3);
    if(matches!=null)for(android.location.Address address:matches){
     String street=address.getThoroughfare();
     if(street==null||street.trim().isEmpty())continue;
     String number=address.getSubThoroughfare();
     if(number!=null&&!number.trim().isEmpty())street=street.trim()+" "+number.trim();
     String city=address.getLocality(),postcode=address.getPostalCode();
     String locality=((postcode==null?"":postcode)+" "+(city==null?"":city)).trim();
     return street.trim()+(locality.isEmpty()?"":", "+locality);
    }
   }
  }catch(Exception e){android.util.Log.w("TaxiNearby","Reverse geocoder unavailable",e);}
  return null;
 }
 private void publishTaxiNearby(String token,org.json.JSONObject response){
  if(!taxiLocationTrusted())return;
  try{org.json.JSONObject d=new org.json.JSONObject();d.put("token",token);if(response!=null)d.put("data",response);else d.put("error","Recherche indisponible.");web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-nearby',{detail:"+d.toString()+"}))",null);}catch(Exception ignored){}
 }
 private com.google.android.gms.maps.model.LatLng taxiAddressOrigin(){
  if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED)return null;
  try{
   android.location.LocationManager manager=getSystemService(android.location.LocationManager.class);
   android.location.Location latest=null;
   long now=android.os.SystemClock.elapsedRealtimeNanos();
   for(String provider:manager.getProviders(true)){
    android.location.Location candidate=manager.getLastKnownLocation(provider);
    if(candidate!=null&&candidate.hasAccuracy()&&candidate.getAccuracy()<=150
        &&candidate.getElapsedRealtimeNanos()<=now
        &&now-candidate.getElapsedRealtimeNanos()<=120_000_000_000L
        &&(latest==null||candidate.getElapsedRealtimeNanos()>latest.getElapsedRealtimeNanos()))latest=candidate;
   }
   if(latest!=null)return new com.google.android.gms.maps.model.LatLng(latest.getLatitude(),latest.getLongitude());
  }catch(SecurityException ignored){}
  return null;
 }
 private void searchTaxiAddress(String token,String query){
  if(!taxiLocationTrusted()||token==null||!token.matches("[0-9]{1,16}")||query==null||query.trim().length()<3||query.length()>250)return;
  if(googlePlaces().configured()){
   googlePlaces().autocomplete(query.trim(),taxiAddressOrigin(),(rows,ok)->{if(ok&&rows.length()>0)publishTaxiAddress(token,rows,true,"google-places");else searchLocalTaxiAddress(token,query);});
   return;
  }
  searchLocalTaxiAddress(token,query);
 }
 // The packaged Belgian index also handles a manually entered full address
 // without network. Only a numbered exact row, with no competing point, qualifies.
 android.location.Address exactOfflineTaxiAddress(String raw){
  String key=java.text.Normalizer.normalize(raw.toLowerCase(java.util.Locale.ROOT),java.text.Normalizer.Form.NFKD).replaceAll("\\p{M}","").trim().replaceAll("\\s+"," ");
  try(android.database.sqlite.SQLiteDatabase db=android.database.sqlite.SQLiteDatabase.openDatabase(taxiStreetDatabase().getPath(),null,android.database.sqlite.SQLiteDatabase.OPEN_READONLY);
      android.database.Cursor rows=db.rawQuery("SELECT DISTINCT lat,lon FROM address WHERE normalized=? AND house_number<>'' AND lat IS NOT NULL AND lon IS NOT NULL LIMIT 2",new String[]{key})){
   if(!rows.moveToFirst())return null;
   double lat=rows.getDouble(0),lon=rows.getDouble(1);
   if(rows.moveToNext()||!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
   android.location.Address a=new android.location.Address(java.util.Locale.getDefault());a.setLatitude(lat);a.setLongitude(lon);return a;
  }catch(Exception e){return null;}
 }
 private void searchLocalTaxiAddress(String token,String query){
  new Thread(()->{
   org.json.JSONArray rows=new org.json.JSONArray();boolean ok=false;
   String literal=query.trim().replace("!","!!").replace("%","!%").replace("_","!_");
   try(android.database.sqlite.SQLiteDatabase places=android.database.sqlite.SQLiteDatabase.openDatabase(taxiPoiDatabase().getPath(),null,android.database.sqlite.SQLiteDatabase.OPEN_READONLY);
       android.database.Cursor matches=places.rawQuery("SELECT DISTINCT name FROM poi WHERE name LIKE ? ESCAPE '!' OR name LIKE ? ESCAPE '!' ORDER BY name COLLATE NOCASE LIMIT 6",new String[]{literal+"%","% "+literal+"%"})){
    while(matches.moveToNext())rows.put(new org.json.JSONObject().put("label",matches.getString(0)));
    ok=true;
   }catch(Exception e){android.util.Log.w("TaxiAddress","Offline establishment search unavailable",e);}
   try{
    java.io.File file=taxiStreetDatabase();
    String normalized=java.text.Normalizer.normalize(query.toLowerCase(java.util.Locale.ROOT),java.text.Normalizer.Form.NFKD).replaceAll("\\p{M}","").trim().replaceAll("\\s+"," ");
    String prefix=normalized.replace("!","!!").replace("%","!%").replace("_","!_")+"%";
    try(android.database.sqlite.SQLiteDatabase db=android.database.sqlite.SQLiteDatabase.openDatabase(file.getPath(),null,android.database.sqlite.SQLiteDatabase.OPEN_READONLY);
        android.database.Cursor cursor=db.rawQuery("SELECT label,lat,lon,numbered FROM (SELECT label,lat,lon,normalized,CASE WHEN house_number<>'' THEN 1 ELSE 0 END AS numbered FROM address WHERE normalized LIKE ? ESCAPE '!' UNION SELECT label,lat,lon,normalized,0 AS numbered FROM street WHERE normalized LIKE ? ESCAPE '!') ORDER BY normalized LIMIT 20",new String[]{prefix,prefix})){
     while(cursor.moveToNext()){org.json.JSONObject item=new org.json.JSONObject();item.put("label",cursor.getString(0));item.put("lat",cursor.getDouble(1));item.put("lon",cursor.getDouble(2));item.put("numbered",cursor.getInt(3)==1);rows.put(item);}
    }
    ok=true;
   }catch(Exception e){android.util.Log.w("TaxiAddress","Offline address search unavailable",e);}
   final boolean success=ok;
   runOnUiThread(()->publishTaxiAddress(token,rows,success,"local"));

  },"TaxiAddress").start();
 }
 private void publishTaxiAddress(String token,org.json.JSONArray rows,boolean success,String provider){
  if(!taxiLocationTrusted())return;
  try{
   org.json.JSONObject d=new org.json.JSONObject();d.put("token",token);d.put("results",rows);d.put("ok",success);d.put("provider",provider);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-address',{detail:"+d.toString()+"}))",null);
  }catch(Exception ignored){}
 }
 private TaxiSavedPlaceMap savedPlaceMap;
 private final java.util.concurrent.ExecutorService savedPlaceMapWorker=java.util.concurrent.Executors.newSingleThreadExecutor();
 private java.util.concurrent.Future<?> savedPlaceMapRequest;
 private String savedPlaceMapToken;
 private void requestSavedPlaceMap(String token,boolean aerial,double x1,double y1,double x2,double y2,int width,int height){
  if(!taxiLocationTrusted()||token==null||!token.matches("[0-9]{1,14}")||!TaxiSavedPlaceMap.bounds(x1,y1,x2,y2,width,height))return;
  savedPlaceMapToken=token;
  if(savedPlaceMapRequest!=null)savedPlaceMapRequest.cancel(true);
  if(savedPlaceMap==null)savedPlaceMap=new TaxiSavedPlaceMap(getApplicationContext());
  savedPlaceMapRequest=savedPlaceMapWorker.submit(()->{
   String image=null;
   try{image=savedPlaceMap.render(aerial,x1,y1,x2,y2,width,height);}catch(Exception ignored){}
   final String rendered=image;
   runOnUiThread(()->{
    if(!taxiLocationTrusted()||!token.equals(savedPlaceMapToken))return;
    try{
     JSONObject detail=new JSONObject().put("token",token).put("image",rendered);
     web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-place-map',{detail:"+detail+"}))",null);
    }catch(Exception ignored){}
   });
  });
 }
 private int arrivalSequence=0;
 private android.location.LocationListener arrivalListener;
 private void stopTaxiArrivalListener(){
  android.location.LocationListener listener=arrivalListener;arrivalListener=null;
  if(listener!=null)try{getSystemService(android.location.LocationManager.class).removeUpdates(listener);}catch(Exception ignored){}
 }
 private void checkTaxiArrivalBru(String token){
  checkTaxiArrivalFixed(token,TaxiBrusselsAirport.LATITUDE,TaxiBrusselsAirport.LONGITUDE);
 }
 private void checkTaxiArrivalFixed(String token,double latitude,double longitude){
  if(!taxiLocationTrusted()||token==null||!token.matches("[0-9]{1,16}"))return;
  if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED||android.os.Build.VERSION.SDK_INT<30)return;
  final int seq=++arrivalSequence;stopTaxiArrivalListener();
  checkTaxiArrivalCoordinates(token,seq,latitude,longitude);
 }

 private void checkTaxiArrival(String token,String address){
  if(!taxiLocationTrusted()||token==null||!token.matches("[0-9]{1,16}")||address==null||address.trim().isEmpty()||address.length()>250)return;
  if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED||android.os.Build.VERSION.SDK_INT<30)return;
  final int seq=++arrivalSequence;stopTaxiArrivalListener();
  new Thread(()->{
   try{
    java.util.List<android.location.Address> matches=new android.location.Geocoder(this,java.util.Locale.FRANCE).getFromLocationName(address,2);
    if(matches==null||matches.size()!=1||!matches.get(0).hasLatitude()||!matches.get(0).hasLongitude())return;
    android.location.Address target=matches.get(0);
    runOnUiThread(()->checkTaxiArrivalCoordinates(token,seq,target.getLatitude(),target.getLongitude()));
   }catch(Exception ignored){}
  }).start();
 }
 private void checkTaxiArrivalCoordinates(String token,int seq,double lat,double lon){
  if(seq!=arrivalSequence||!taxiLocationTrusted())return;
  try{
   android.location.LocationManager manager=getSystemService(android.location.LocationManager.class);
   if(!manager.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER))return;
   stopTaxiArrivalListener();
   android.location.LocationListener listener=new android.location.LocationListener(){
    @Override public void onLocationChanged(android.location.Location location){
     if(seq!=arrivalSequence||!taxiLocationTrusted()){if(arrivalListener==this)stopTaxiArrivalListener();return;}
     if(location==null||!location.hasAccuracy())return;
     long now=android.os.SystemClock.elapsedRealtimeNanos(),fix=location.getElapsedRealtimeNanos();
     if(now<fix||now-fix>5000000000L)return;
     float[] distance=new float[1];android.location.Location.distanceBetween(location.getLatitude(),location.getLongitude(),lat,lon,distance);
     try{
      org.json.JSONObject d=new org.json.JSONObject();d.put("token",token);d.put("distance",distance[0]);d.put("accuracy",location.getAccuracy());
      if(location.hasSpeed())d.put("speed",location.getSpeed());d.put("fixTime",fix/1000000L);d.put("latitude",location.getLatitude());d.put("longitude",location.getLongitude());
      web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-arrival',{detail:"+d.toString()+"}))",null);
     }catch(Exception ignored){}
    }
   };
   arrivalListener=listener;
   manager.requestLocationUpdates(android.location.LocationManager.GPS_PROVIDER,2000L,0f,listener,android.os.Looper.getMainLooper());
   new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->{if(arrivalListener==listener)stopTaxiArrivalListener();},12000);
  }catch(Exception ignored){stopTaxiArrivalListener();}
 }
 private int taxiLocationSequence=0;
 private boolean taxiLocationTrusted(){return unlocked&&resumed&&web!=null&&isLocalAppPage(web.getUrl());}
 private void taxiLocationResult(android.location.Location location,String error){
  if(!taxiLocationTrusted())return;
  try{
   org.json.JSONObject data=new org.json.JSONObject();
   if(location!=null){data.put("latitude",location.getLatitude());data.put("longitude",location.getLongitude());data.put("accuracy",location.getAccuracy());}
   if(error!=null)data.put("error",error);
   web.evaluateJavascript("window.dispatchEvent(new CustomEvent('taxi-location',{detail:"+data.toString()+"}))",null);
  }catch(org.json.JSONException ignored){}
 }
 private void requestTaxiPosition(){
  if(!taxiLocationTrusted())return;
  if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
   requestPermissions(new String[]{android.Manifest.permission.ACCESS_FINE_LOCATION,android.Manifest.permission.ACCESS_COARSE_LOCATION},137);return;
  }
  readTaxiPosition();
 }
 private void readTaxiPosition(){
  if(!taxiLocationTrusted())return;
  if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){taxiLocationResult(null,"Localisation précise non autorisée.");return;}
  final int seq=++taxiLocationSequence;
  try{
   android.location.LocationManager manager=getSystemService(android.location.LocationManager.class);
   String provider=manager.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER)?android.location.LocationManager.GPS_PROVIDER:android.location.LocationManager.NETWORK_PROVIDER;
   if(!manager.isProviderEnabled(provider)){taxiLocationResult(null,"Localisation désactivée.");return;}
   android.os.CancellationSignal cancel=new android.os.CancellationSignal();
   if(android.os.Build.VERSION.SDK_INT>=30){
    new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->{if(seq==taxiLocationSequence){++taxiLocationSequence;cancel.cancel();taxiLocationResult(null,"Position indisponible.");}},12000);
    manager.getCurrentLocation(provider,cancel,getMainExecutor(),location->{if(seq!=taxiLocationSequence)return;++taxiLocationSequence;taxiLocationResult(location,location==null?"Position indisponible.":null);});
   }else{taxiLocationResult(null,"Localisation automatique indisponible sur cette version Android.");}
  }catch(Exception e){taxiLocationResult(null,"Position indisponible.");}
 }
 @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
  super.onRequestPermissionsResult(code,permissions,results);
  if(code==TaxiContactsBridge.ARRIVAL_LOCATION_PERMISSION){if(taxiContacts!=null)taxiContacts.onArrivalLocationPermission();return;}
  if(code==137){if(checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION)==android.content.pm.PackageManager.PERMISSION_GRANTED)readTaxiPosition();else taxiLocationResult(null,"Localisation précise non autorisée.");return;}
  if(code==36&&results.length>0&&results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED){
   enableExactTaxiReminders();
  }
 }
 @Override protected void onPause(){
  super.onPause();
  resumed=false;
  setWelcomeBoardVisible(false);
  ++arrivalSequence;stopTaxiArrivalListener();
 }
 @Override protected void onResume(){
  super.onResume();
  retryReceiptPublications(false);
  resumed=true;
  if(unlocked&&web!=null&&isLocalAppPage(web.getUrl()))web.evaluateJavascript("window.dispatchEvent(new Event('taxi-native-resume'))",null);
  if(unlocked)publishSumUp();
  if(unlocked)prepareIdleSumUpReader();
  else scheduleFingerprint();
 }
 @Override protected void onStop(){
  super.onStop();
  // Une courte sortie de l'application ne ferme plus la session.
  if(!unlocked&&biometric!=null&&!credentialPrompt){
   CancellationSignal attempt=biometric;
   biometric=null;
   prompting=false;
   autoPromptPending=true;
   attempt.cancel();
  }
 }
 @Override protected void onDestroy(){
  finishWelcomeLogoPick(null);
  savedPlaceMapWorker.shutdownNow();
  if(paymentSpeech!=null){paymentSpeech.shutdown();paymentSpeech=null;}
  if(paymentSoundPool!=null){paymentSoundPool.release();paymentSoundPool=null;}
  if(Build.VERSION.SDK_INT>=33&&androidBackCallback!=null){
   getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(androidBackCallback);
   androidBackCallback=null;
  }
  if(archivePurgeAuth!=null){CancellationSignal signal=archivePurgeAuth;archivePurgeAuth=null;signal.cancel();}
  ++arrivalSequence;stopTaxiArrivalListener();
  if(taxiContacts!=null)taxiContacts.detachOverlay();
  super.onDestroy();
 }
 @Override public void onBackPressed(){handleSystemBack();}
 private void handleSystemBack(){
  if(!unlocked||web==null||!isLocalAppPage(web.getUrl())){super.onBackPressed();return;}
  if(backInProgress)return;
  if(Build.VERSION.SDK_INT>=30){
   WindowInsets insets=web.getRootWindowInsets();
   if(insets!=null&&insets.isVisible(WindowInsets.Type.ime())){
    android.view.WindowInsetsController controller=web.getWindowInsetsController();
    if(controller!=null){controller.hide(WindowInsets.Type.ime());return;}
   }
  }
  WebView activeWeb=web;
  backInProgress=true;
  activeWeb.evaluateJavascript("typeof window.taxiSystemNavigateBack==='function' && window.taxiSystemNavigateBack(true)",result->{
   backInProgress=false;
   // Only the explicit home-screen response can leave the app.
   if(!"\"launcher\"".equals(result)||!resumed||isFinishing()||isDestroyed()
    ||web!=activeWeb||!unlocked||!isLocalAppPage(activeWeb.getUrl()))return;
   Intent home=new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
   startActivity(home);
  });
 }
}

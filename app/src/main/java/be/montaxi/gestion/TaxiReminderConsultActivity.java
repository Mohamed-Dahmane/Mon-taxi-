package be.montaxi.gestion;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Bundle;
import android.widget.*;
import org.json.JSONObject;

public final class TaxiReminderConsultActivity extends Activity {
 private String id;
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
  id=getIntent().getData()==null?"":getIntent().getData().getSchemeSpecificPart();
  KeyguardManager km=getSystemService(KeyguardManager.class);
  if(km==null||!km.isDeviceSecure()){finish();return;}
  Intent auth=km.createConfirmDeviceCredentialIntent("Mon Taxi Pro","Consulter la réservation");
  if(auth==null){finish();return;}
  startActivityForResult(auth,91);
 }
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  if(request!=91||result!=RESULT_OK){finish();return;}
  JSONObject row=TaxiReminderReceiver.consultation(this,id);
  LinearLayout layout=new LinearLayout(this);layout.setOrientation(LinearLayout.VERTICAL);
  int pad=(int)(24*getResources().getDisplayMetrics().density);layout.setPadding(pad,pad,pad,pad);
  TextView title=new TextView(this);title.setTextSize(24);title.setText("Consultation de la réservation");layout.addView(title);
  TextView details=new TextView(this);details.setTextSize(20);
  details.setText(row==null?"Réservation modifiée ou indisponible.":row.optString("time")+"\n"+row.optString("hotel")+" → "+row.optString("destination"));
  layout.addView(details);
  Button close=new Button(this);close.setText("Fermer la consultation");close.setOnClickListener(v->finish());layout.addView(close);
  ScrollView scroll=new ScrollView(this);scroll.addView(layout);setContentView(scroll);
 }
}

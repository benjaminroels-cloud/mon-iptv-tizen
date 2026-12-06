package com.moniptv.tv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Allumage du Chromecast (ou mise à jour de l'appli) : relance le relais de synchronisation sans ouvrir l'appli */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        RelayService.start(c);
    }
}

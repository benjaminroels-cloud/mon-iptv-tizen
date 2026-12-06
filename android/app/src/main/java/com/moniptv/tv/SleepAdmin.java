package com.moniptv.tv;

import android.app.admin.DeviceAdminReceiver;

/* Administrateur de l'appareil (politique « force-lock » seulement) : permet au minuteur de mettre en veille.
 * Activation une fois : adb shell dpm set-active-admin com.moniptv.tv/.SleepAdmin */
public class SleepAdmin extends DeviceAdminReceiver {}

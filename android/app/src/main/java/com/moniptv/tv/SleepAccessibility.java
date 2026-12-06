package com.moniptv.tv;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;

/* Solution de secours si l'appareil n'a pas d'administrateur : action globale « verrouiller l'écran » (Android 9+).
 * Activation une fois dans Paramètres → Accessibilité, ou par adb. N'observe rien à l'écran. */
public class SleepAccessibility extends AccessibilityService {
    static volatile SleepAccessibility instance;

    @Override protected void onServiceConnected() { instance = this; }
    @Override public boolean onUnbind(android.content.Intent i) { instance = null; return super.onUnbind(i); }
    @Override public void onAccessibilityEvent(AccessibilityEvent e) {}
    @Override public void onInterrupt() {}

    static boolean lock() {
        SleepAccessibility s = instance;
        return s != null && android.os.Build.VERSION.SDK_INT >= 28 && s.performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN);
    }
}

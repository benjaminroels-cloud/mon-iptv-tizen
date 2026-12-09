package com.moniptv.tv;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/*
 * Relais local du Chromecast, en arrière-plan (service au premier plan) : tourne dès l'allumage
 * (BootReceiver), même si l'appli n'est pas ouverte, pour que la Samsung puisse toujours se synchroniser.
 * - GET  /       → « MonIPTV » (recherche automatique du relais par src/core/sync.js)
 * - GET  /sync   → { rev, doc } ; POST /sync?rev=n → écrit si la révision est encore la bonne, sinon 409
 * - POST /transfer → seulement si l'écran « Recevoir » de l'appli est ouvert (receiver posé par MainActivity)
 */
public class RelayService extends Service {
    static final int PORT = 8790;
    private static final int MAX = 20 * 1024 * 1024;
    private static final String CHANNEL = "relay";
    private static final Object LOCK = new Object();

    /** Code de couplage (8 caractères) : en version publique, /sync exige ce code ; généré au premier appel, jamais réaffiché ailleurs que dans les Paramètres */
    static String key(Context c) {
        synchronized (LOCK) {
            android.content.SharedPreferences p = c.getSharedPreferences("relay", Context.MODE_PRIVATE);
            String k = p.getString("key", "");
            if (k.length() != 8) {
                String alpha = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
                java.security.SecureRandom r = new java.security.SecureRandom();
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < 8; i++) sb.append(alpha.charAt(r.nextInt(alpha.length())));
                k = sb.toString();
                p.edit().putString("key", k).apply();
            }
            return k;
        }
    }

    /** Paramètre k= de la ligne de requête ; vide si absent */
    private static String queryKey(String first) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("[?&]k=([A-Za-z0-9]*)").matcher(first);
        return m.find() ? m.group(1).toUpperCase() : "";
    }

    private boolean authorized(String first) {
        if (!BuildConfig.PUBLIC) return true; // TV de la maison : comportement d'origine
        return java.security.MessageDigest.isEqual(queryKey(first).getBytes(StandardCharsets.UTF_8), key(this).getBytes(StandardCharsets.UTF_8));
    }

    /** Réception d'un transfert : posé par MainActivity pendant que l'écran « Recevoir » est ouvert */
    interface Receiver { void onTransfer(String data, String from); }
    static volatile Receiver receiver = null;

    private volatile ServerSocket server;

    static void start(Context c) {
        Intent i = new Intent(c, RelayService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { /* démarrage refusé par le système : l'activité garde le relais tant qu'elle est ouverte */ }
    }

    @Override public void onCreate() {
        super.onCreate();
        Notification.Builder nb;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Synchronisation des TV", NotificationManager.IMPORTANCE_MIN));
            nb = new Notification.Builder(this, CHANNEL);
        } else {
            nb = new Notification.Builder(this);
        }
        Notification n = nb.setSmallIcon(R.drawable.icon).setContentTitle(getApplicationInfo().loadLabel(getPackageManager()))
                .setContentText("Synchronisation des TV active").setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(1, n);
        listen();
    }

    @Override public int onStartCommand(Intent i, int flags, int id) { return START_STICKY; }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onDestroy() {
        try { if (server != null) server.close(); } catch (Exception e) { /* ignore */ }
        super.onDestroy();
    }

    private void listen() {
        Thread t = new Thread(new Runnable() { @Override public void run() {
            try {
                server = new ServerSocket(PORT);
                while (!server.isClosed()) {
                    Socket c = server.accept();
                    try { handle(c); } catch (Exception e) { /* requête invalide */ } finally { try { c.close(); } catch (Exception e) { /* ignore */ } }
                }
            } catch (Exception e) { /* port occupé ou fermeture */ }
        } }, "relay");
        t.setDaemon(true);
        t.start();
    }

    private void handle(Socket c) throws Exception {
        c.setSoTimeout(30000);
        InputStream in = c.getInputStream();
        // En-têtes
        ByteArrayOutputStream hb = new ByteArrayOutputStream();
        int b, n = 0;
        while ((b = in.read()) != -1) {
            hb.write(b);
            n = (b == '\n' || b == '\r') ? n + 1 : 0;
            if (n == 4 || hb.size() > 16384) break;
        }
        String head = hb.toString("UTF-8");
        String first = head.split("\r\n", 2)[0];
        int len = 0;
        for (String line : head.split("\r\n")) {
            if (line.toLowerCase().startsWith("content-length:")) len = Integer.parseInt(line.substring(15).trim());
        }
        String status = "200 OK", body = "MonIPTV";
        Receiver r = receiver;
        if ((first.startsWith("GET /sync") || first.startsWith("POST /sync")) && !authorized(first)) {
            status = "401 Unauthorized"; body = "key"; // code de couplage absent ou incorrect
        } else if (first.startsWith("GET /sync")) {
            body = syncGet(this);
        } else if (first.startsWith("POST /sync")) {
            int rev = -1;
            int qi = first.indexOf("rev=");
            if (qi > 0) { try { rev = Integer.parseInt(first.substring(qi + 4).split("[ &]")[0]); } catch (Exception e) { rev = -1; } }
            byte[] data = readBody(in, len);
            int nr = data == null ? -1 : syncPut(this, rev, new String(data, StandardCharsets.UTF_8));
            if (nr < 0) { status = "409 Conflict"; body = "rev"; } else body = "{\"rev\":" + nr + "}";
        } else if (first.startsWith("POST /transfer") && r == null) {
            status = "409 Conflict"; body = "closed"; // écran « Recevoir » fermé : l'envoyeur l'affiche
        } else if (first.startsWith("POST /transfer")) {
            byte[] data = readBody(in, len);
            if (data == null) { status = "400 Bad Request"; body = ""; }
            else { r.onTransfer(new String(data, StandardCharsets.UTF_8), c.getInetAddress().getHostAddress()); body = "OK"; }
        } else if (!first.startsWith("GET ") && !first.startsWith("OPTIONS ")) {
            status = "400 Bad Request"; body = "";
        }
        byte[] out = body.getBytes(StandardCharsets.UTF_8);
        OutputStream os = c.getOutputStream();
        os.write(("HTTP/1.1 " + status + "\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                + "Access-Control-Allow-Headers: Content-Type\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: " + out.length
                + "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        os.write(out);
        os.flush();
    }

    private static byte[] readBody(InputStream in, int len) throws Exception {
        if (len <= 0 || len > MAX) return null;
        byte[] data = new byte[len];
        int off = 0, r;
        while (off < len && (r = in.read(data, off, len - off)) > 0) off += r;
        return off == len ? data : null;
    }

    /*
     * Document de synchronisation (src/core/sync.js) : JSON + révision, dans un fichier.
     * Écriture refusée (-1) si la révision envoyée n'est plus la bonne : le client relit et refusionne.
     * Partagé entre le serveur (fil « relay ») et le pont JS de l'activité (même processus).
     */
    private static File syncFile(Context c) { return new File(c.getFilesDir(), "sync.json"); }

    static String syncGet(Context c) {
        synchronized (LOCK) {
            try {
                File f = syncFile(c);
                if (!f.exists()) return "{\"rev\":0,\"doc\":null}";
                byte[] b = new byte[(int) f.length()];
                FileInputStream is = new FileInputStream(f);
                try { int off = 0, r; while (off < b.length && (r = is.read(b, off, b.length - off)) > 0) off += r; } finally { is.close(); }
                String s = new String(b, StandardCharsets.UTF_8);
                new JSONObject(s); // fichier abîmé (coupure de courant) : on repart d'un document vide, les TV le reconstruisent
                return s;
            } catch (Exception e) { return "{\"rev\":0,\"doc\":null}"; }
        }
    }

    static int syncPut(Context c, int rev, String doc) {
        synchronized (LOCK) {
            try {
                int cur = new JSONObject(syncGet(c)).optInt("rev", 0);
                if (rev != cur) return -1;
                new JSONObject(doc); // refuse un document invalide
                int nr = cur + 1;
                File tmp = new File(c.getFilesDir(), "sync.tmp");
                FileOutputStream os = new FileOutputStream(tmp);
                try {
                    os.write(("{\"rev\":" + nr + ",\"doc\":" + doc + "}").getBytes(StandardCharsets.UTF_8));
                    os.getFD().sync(); // écrit sur le disque avant le renommage : un arrêt brutal ne laisse pas un fichier de zéros
                } finally { os.close(); }
                if (!tmp.renameTo(syncFile(c))) { syncFile(c).delete(); if (!tmp.renameTo(syncFile(c))) return -1; }
                return nr;
            } catch (Exception e) { return -1; }
        }
    }
}

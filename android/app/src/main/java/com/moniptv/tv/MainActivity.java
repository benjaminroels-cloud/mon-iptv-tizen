package com.moniptv.tv;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.common.text.Cue;
import androidx.media3.common.text.CueGroup;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/*
 * Coquille Android TV (Chromecast avec Google TV) : même rôle que shell/ sur Tizen.
 * - WebView transparente au-dessus d'un PlayerView (ExoPlayer) ;
 * - assets/index.html + loader.js téléchargent docs/app.js depuis GitHub Pages ;
 * - assets/android-shim.js fournit webapis.avplay (relié à ExoPlayer par l'interface « AV ») et tizen.application,
 *   donc le code de l'appli reste identique sur les deux TV.
 */
@UnstableApi
public class MainActivity extends Activity {
    private WebView web;
    private PlayerView view;
    private ExoPlayer player;
    private final Handler ui = new Handler(Looper.getMainLooper());

    // État lu par JS de façon synchrone (fils du pont JS) ; mis à jour sur le fil principal
    private volatile long curMs = 0, durMs = 0;
    private volatile String state = "NONE";
    private volatile String tracksJson = "[]", currentJson = "[]";
    private int pendingPrepare = 0;
    private boolean readyOnce = false, buffering = false;
    // index exposé à JS -> (groupe, piste) pour setSelectTrack
    private final List<int[]> trackMap = new ArrayList<>();

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        view = new PlayerView(this);
        view.setUseController(false);
        view.setShutterBackgroundColor(Color.TRANSPARENT);
        view.setKeepContentOnPlayerReset(false);
        root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        createPlayer();
        setupWeb();
        ui.post(ticker);
        startReceiver();
    }

    /*
     * Réception d'un transfert depuis une autre TV du réseau local (Paramètres → Sauvegarde) :
     * POST http://<cette TV>:8790/transfer, corps = IPTV.store.exportAll(). Le JS ne l'accepte que si
     * l'écran « Recevoir » est ouvert, puis demande confirmation avant d'importer.
     */
    static final int TRANSFER_PORT = 8790;
    private static final int TRANSFER_MAX = 20 * 1024 * 1024;
    private volatile ServerSocket server;
    private volatile boolean receiving = false;

    private void startReceiver() {
        Thread t = new Thread(new Runnable() { @Override public void run() {
            try {
                server = new ServerSocket(TRANSFER_PORT);
                while (!server.isClosed()) {
                    Socket c = server.accept();
                    try { handle(c); } catch (Exception e) { /* requête invalide */ } finally { try { c.close(); } catch (Exception e) { /* ignore */ } }
                }
            } catch (Exception e) { /* port occupé ou fermeture */ }
        } }, "transfer");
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
        if (first.startsWith("GET /sync")) {
            body = syncGet();
        } else if (first.startsWith("POST /sync")) {
            int rev = -1;
            int qi = first.indexOf("rev=");
            if (qi > 0) { try { rev = Integer.parseInt(first.substring(qi + 4).split("[ &]")[0]); } catch (Exception e) { rev = -1; } }
            byte[] data = readBody(in, len);
            int nr = data == null ? -1 : syncPut(rev, new String(data, StandardCharsets.UTF_8));
            if (nr < 0) { status = "409 Conflict"; body = "rev"; } else body = "{\"rev\":" + nr + "}";
        } else if (first.startsWith("POST /transfer") && !receiving) {
            status = "409 Conflict"; body = "closed"; // écran « Recevoir » fermé : l'envoyeur l'affiche
        } else if (first.startsWith("POST /transfer") && len > 0 && len <= TRANSFER_MAX) {
            byte[] data = new byte[len];
            int off = 0, r;
            while (off < len && (r = in.read(data, off, len - off)) > 0) off += r;
            String from = c.getInetAddress().getHostAddress();
            js("window.__transfer&&__transfer(" + q(new String(data, 0, off, StandardCharsets.UTF_8)) + "," + q(from) + ")");
            body = "OK";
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
        if (len <= 0 || len > TRANSFER_MAX) return null;
        byte[] data = new byte[len];
        int off = 0, r;
        while (off < len && (r = in.read(data, off, len - off)) > 0) off += r;
        return off == len ? data : null;
    }

    /*
     * Relais de synchronisation (src/core/sync.js) : un document JSON + une révision, gardés dans un fichier.
     * Écriture refusée (-1) si la révision envoyée n'est plus la bonne : le client relit et refusionne.
     */
    private final Object syncLock = new Object();
    private java.io.File syncFile() { return new java.io.File(getFilesDir(), "sync.json"); }

    String syncGet() {
        synchronized (syncLock) {
            try {
                java.io.File f = syncFile();
                if (!f.exists()) return "{\"rev\":0,\"doc\":null}";
                byte[] b = new byte[(int) f.length()];
                java.io.FileInputStream is = new java.io.FileInputStream(f);
                try { int off = 0, r; while (off < b.length && (r = is.read(b, off, b.length - off)) > 0) off += r; } finally { is.close(); }
                return new String(b, StandardCharsets.UTF_8);
            } catch (Exception e) { return "{\"rev\":0,\"doc\":null}"; }
        }
    }

    int syncPut(int rev, String doc) {
        synchronized (syncLock) {
            try {
                int cur = new JSONObject(syncGet()).optInt("rev", 0);
                if (rev != cur) return -1;
                new JSONObject(doc); // refuse un document invalide
                int nr = cur + 1;
                java.io.File tmp = new java.io.File(getFilesDir(), "sync.tmp");
                java.io.FileOutputStream os = new java.io.FileOutputStream(tmp);
                try { os.write(("{\"rev\":" + nr + ",\"doc\":" + doc + "}").getBytes(StandardCharsets.UTF_8)); } finally { os.close(); }
                if (!tmp.renameTo(syncFile())) { syncFile().delete(); if (!tmp.renameTo(syncFile())) return -1; }
                return nr;
            } catch (Exception e) { return -1; }
        }
    }

    /** Adresse IPv4 de la TV sur le réseau local (affichée à l'écran « Recevoir ») */
    static String localIp() {
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address && a.isSiteLocalAddress()) return a.getHostAddress();
                }
            }
        } catch (Exception e) { /* pas de réseau */ }
        return "";
    }

    private void createPlayer() {
        // Tampon plus large que par défaut : flux IPTV souvent irréguliers
        DefaultLoadControl lc = new DefaultLoadControl.Builder().setBufferDurationsMs(15000, 50000, 2000, 4000).build();
        player = new ExoPlayer.Builder(this).setLoadControl(lc).build();
        view.setPlayer(player);
        player.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int s) {
                if (s == Player.STATE_READY) {
                    if (pendingPrepare != 0) { int id = pendingPrepare; pendingPrepare = 0; readyOnce = true; js("__avcb('ok'," + id + ")"); }
                    if (buffering) { buffering = false; js("__avev('onbufferingcomplete')"); }
                } else if (s == Player.STATE_BUFFERING && readyOnce && !buffering) {
                    buffering = true; js("__avev('onbufferingstart')");
                } else if (s == Player.STATE_ENDED) {
                    js("__avev('onstreamcompleted')");
                }
                updateState();
            }
            @Override public void onIsPlayingChanged(boolean p) { updateState(); }
            @Override public void onPlayerError(PlaybackException e) {
                String msg = q(e.getErrorCodeName());
                if (pendingPrepare != 0) { int id = pendingPrepare; pendingPrepare = 0; js("__avcb('err'," + id + "," + msg + ")"); }
                else js("__avev('onerror'," + msg + ")");
                state = "IDLE";
            }
            @Override public void onTracksChanged(Tracks t) { buildTracks(t); }
            @Override public void onCues(CueGroup g) {
                StringBuilder sb = new StringBuilder();
                for (Cue c : g.cues) if (c.text != null) { if (sb.length() > 0) sb.append('\n'); sb.append(c.text); }
                js("__avev('onsubtitlechange',0," + q(sb.toString()) + ")");
            }
        });
    }

    private void updateState() {
        if (player == null) { state = "NONE"; return; }
        int s = player.getPlaybackState();
        if (s == Player.STATE_IDLE) state = "IDLE";
        else if (player.getPlayWhenReady()) state = "PLAYING";
        else state = readyOnce ? "PAUSED" : "READY";
    }

    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (player != null) {
                curMs = Math.max(0, player.getCurrentPosition());
                long d = player.getDuration();
                durMs = (d == C.TIME_UNSET || player.isCurrentMediaItemLive()) ? 0 : d;
            }
            ui.postDelayed(this, 250);
        }
    };

    private void buildTracks(Tracks t) {
        try {
            JSONArray all = new JSONArray(), cur = new JSONArray();
            trackMap.clear();
            List<Tracks.Group> groups = t.getGroups();
            for (int gi = 0; gi < groups.size(); gi++) {
                Tracks.Group g = groups.get(gi);
                int type = g.getType();
                if (type != C.TRACK_TYPE_AUDIO && type != C.TRACK_TYPE_TEXT) continue;
                for (int ti = 0; ti < g.length; ti++) {
                    Format f = g.getTrackFormat(ti);
                    int index = trackMap.size();
                    trackMap.add(new int[]{gi, ti});
                    String kind = type == C.TRACK_TYPE_AUDIO ? "AUDIO" : "TEXT";
                    JSONObject extra = new JSONObject();
                    extra.put("language", f.language != null ? f.language : (f.label != null ? f.label : ""));
                    JSONObject o = new JSONObject();
                    o.put("index", index); o.put("type", kind); o.put("extra_info", extra.toString());
                    all.put(o);
                    if (g.isTrackSelected(ti)) { JSONObject c = new JSONObject(); c.put("index", index); c.put("type", kind); cur.put(c); }
                }
            }
            tracksJson = all.toString();
            currentJson = cur.toString();
        } catch (Exception e) { /* pas d'info de pistes */ }
    }

    private void setupWeb() {
        // Inspection par adb (appareil autorisé seulement) : transfert des données depuis la Samsung, diagnostic
        WebView.setWebContentsDebuggingEnabled(true);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        web.setInitialScale(0);
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.addJavascriptInterface(new AvBridge(), "AV");
        web.addJavascriptInterface(new AppBridge(), "AndroidApp");

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return loader.shouldInterceptRequest(r.getUrl());
            }
        });
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
        web.requestFocus();
    }

    /** Touches de la télécommande -> codes compris par src/ui/nav.js (Retour = Échap, etc.) */
    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode(), to = -1;
        switch (k) {
            case KeyEvent.KEYCODE_BACK: to = KeyEvent.KEYCODE_ESCAPE; break;
            case KeyEvent.KEYCODE_DPAD_CENTER: to = KeyEvent.KEYCODE_ENTER; break;
            case KeyEvent.KEYCODE_CHANNEL_UP: to = KeyEvent.KEYCODE_PAGE_UP; break;
            case KeyEvent.KEYCODE_CHANNEL_DOWN: to = KeyEvent.KEYCODE_PAGE_DOWN; break;
            case KeyEvent.KEYCODE_PROG_RED: to = KeyEvent.KEYCODE_F1; break;
            case KeyEvent.KEYCODE_PROG_GREEN: to = KeyEvent.KEYCODE_F2; break;
            case KeyEvent.KEYCODE_PROG_YELLOW: to = KeyEvent.KEYCODE_F3; break;
            case KeyEvent.KEYCODE_PROG_BLUE: to = KeyEvent.KEYCODE_F4; break;
            case KeyEvent.KEYCODE_INFO: to = KeyEvent.KEYCODE_I; break;
            default: break;
        }
        if (to >= 0) {
            return web.dispatchKeyEvent(new KeyEvent(e.getDownTime(), e.getEventTime(), e.getAction(), to,
                    e.getRepeatCount(), e.getMetaState()));
        }
        return super.dispatchKeyEvent(e);
    }

    private void js(final String code) {
        ui.post(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(code, null); } });
    }

    private static String q(String s) { return JSONObject.quote(s == null ? "" : s); }

    private void onUi(Runnable r) { ui.post(r); }

    /** Équivalent de webapis.avplay (appelé par assets/android-shim.js) */
    class AvBridge {
        @JavascriptInterface public void open(final String url) {
            onUi(new Runnable() { @Override public void run() {
                pendingPrepare = 0; readyOnce = false; buffering = false;
                player.setMediaItem(MediaItem.fromUri(Uri.parse(url)));
                player.setPlayWhenReady(false);
                state = "IDLE";
            } });
        }
        @JavascriptInterface public void prepare(final int id) {
            onUi(new Runnable() { @Override public void run() { pendingPrepare = id; player.prepare(); state = "READY"; } });
        }
        @JavascriptInterface public void seek(final double ms, final int id) {
            onUi(new Runnable() { @Override public void run() {
                player.seekTo((long) ms); curMs = (long) ms;
                if (id != 0) js("__avcb('ok'," + id + ")");
            } });
        }
        @JavascriptInterface public void play() { onUi(new Runnable() { @Override public void run() { player.setPlayWhenReady(true); state = "PLAYING"; } }); }
        @JavascriptInterface public void pause() { onUi(new Runnable() { @Override public void run() { player.setPlayWhenReady(false); state = "PAUSED"; } }); }
        @JavascriptInterface public void stop() {
            onUi(new Runnable() { @Override public void run() { pendingPrepare = 0; player.stop(); state = "IDLE"; } });
        }
        @JavascriptInterface public void close() {
            onUi(new Runnable() { @Override public void run() {
                pendingPrepare = 0; player.stop(); player.clearMediaItems(); state = "NONE";
                tracksJson = "[]"; currentJson = "[]"; curMs = 0; durMs = 0;
            } });
        }
        @JavascriptInterface public String state() { return state; }
        @JavascriptInterface public double time() { return curMs; }
        @JavascriptInterface public double duration() { return durMs; }
        @JavascriptInterface public String tracks() { return tracksJson; }
        @JavascriptInterface public String current() { return currentJson; }
        @JavascriptInterface public void silentSubs(final boolean off) {
            onUi(new Runnable() { @Override public void run() {
                player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                        .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, off).build());
            } });
        }
        @JavascriptInterface public void selectTrack(final String type, final int index) {
            onUi(new Runnable() { @Override public void run() {
                if (index < 0 || index >= trackMap.size()) return;
                int[] m = trackMap.get(index);
                List<Tracks.Group> gs = player.getCurrentTracks().getGroups();
                if (m[0] >= gs.size()) return;
                player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                        .setOverrideForType(new TrackSelectionOverride(gs.get(m[0]).getMediaTrackGroup(), m[1])).build());
            } });
        }
        @JavascriptInterface public void display(final String mode) {
            onUi(new Runnable() { @Override public void run() {
                int r = AspectRatioFrameLayout.RESIZE_MODE_FIT;
                if ("PLAYER_DISPLAY_MODE_FULL_SCREEN".equals(mode)) r = AspectRatioFrameLayout.RESIZE_MODE_FILL;
                else if ("PLAYER_DISPLAY_MODE_CROPPED_FULL".equals(mode)) r = AspectRatioFrameLayout.RESIZE_MODE_ZOOM;
                view.setResizeMode(r);
            } });
        }
    }

    class AppBridge {
        @JavascriptInterface public void exit() { onUi(new Runnable() { @Override public void run() { finish(); } }); }
        @JavascriptInterface public String ip() { return localIp(); }
        @JavascriptInterface public int transferPort() { return TRANSFER_PORT; }
        @JavascriptInterface public void setReceiving(boolean on) { receiving = on; }
        @JavascriptInterface public String syncGet() { return MainActivity.this.syncGet(); }
        @JavascriptInterface public int syncPut(int rev, String doc) { return MainActivity.this.syncPut(rev, doc); }
    }

    @Override protected void onPause() {
        super.onPause();
        if (player != null) player.setPlayWhenReady(false);
    }

    @Override protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        try { if (server != null) server.close(); } catch (Exception e) { /* ignore */ }
        if (player != null) { player.release(); player = null; }
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    @Override public void onWindowFocusChanged(boolean f) {
        super.onWindowFocusChanged(f);
        if (f) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
}

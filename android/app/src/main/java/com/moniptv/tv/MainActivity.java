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
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.common.text.Cue;
import androidx.media3.common.text.CueGroup;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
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
    private final java.util.concurrent.ExecutorService thumbExec = java.util.concurrent.Executors.newSingleThreadExecutor();
    private final java.util.concurrent.atomic.AtomicInteger thumbGen = new java.util.concurrent.atomic.AtomicInteger(), thumbWant = new java.util.concurrent.atomic.AtomicInteger(-1);
    private volatile android.media.MediaMetadataRetriever retriever;
    private void releaseThumbs() { android.media.MediaMetadataRetriever r = retriever; retriever = null; if (r != null) try { r.release(); } catch (Exception e) { /* rien */ } }
    private volatile float playerVol = 1f; // volume du lecteur quand celui de l'appareil est fixe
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
     * Relais local (port 8790 : transfert et synchronisation) : RelayService, service lancé aussi à l'allumage.
     * Ici, seulement la réception d'un transfert pendant que l'écran « Recevoir » est ouvert.
     */
    static final int TRANSFER_PORT = RelayService.PORT;
    private final RelayService.Receiver transferReceiver = new RelayService.Receiver() {
        @Override public void onTransfer(String data, String from) { js("window.__transfer&&__transfer(" + q(data) + "," + q(from) + ")"); }
    };

    private void startReceiver() { RelayService.start(this); }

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
        // Décodeurs audio FFmpeg en priorité : le décodeur MP3 du Chromecast échoue sur le son de nombreux .avi
        DefaultRenderersFactory rf = new DefaultRenderersFactory(this)
                .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)
                .setEnableDecoderFallback(true);
        player = new ExoPlayer.Builder(this, rf).setLoadControl(lc).build();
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
        WebView.setWebContentsDebuggingEnabled(!BuildConfig.PUBLIC); // version publique : jamais d'inspection (licence, données)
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
        // Vitesse de lecture (0,5 à 2), hauteur du son conservée
        @JavascriptInterface public void rate(final float r) {
            onUi(new Runnable() { @Override public void run() { player.setPlaybackParameters(new PlaybackParameters(Math.max(0.25f, Math.min(4f, r)))); } });
        }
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
        /* Recherche dans la barre avec miniatures : le lecteur lâche sa connexion (hold), les miniatures sont lues
         * une à une sur la même adresse (les comptes IPTV n'acceptent souvent qu'une connexion), puis resume(ms). */
        @JavascriptInterface public void hold() {
            onUi(new Runnable() { @Override public void run() { pendingPrepare = 0; player.setPlayWhenReady(false); player.stop(); } });
        }
        @JavascriptInterface public void resume(final double ms) {
            onUi(new Runnable() { @Override public void run() {
                player.seekTo((long) ms); curMs = (long) ms;
                player.prepare(); player.setPlayWhenReady(true); state = "PLAYING";
            } });
        }
        @JavascriptInterface public void thumbStart(final String url) {
            final int gen = thumbGen.incrementAndGet();
            thumbExec.execute(new Runnable() { @Override public void run() {
                if (gen != thumbGen.get()) return;
                releaseThumbs();
                try {
                    android.media.MediaMetadataRetriever r = new android.media.MediaMetadataRetriever();
                    r.setDataSource(url, new java.util.HashMap<String, String>());
                    retriever = r;
                    android.util.Log.i("MonIPTV", "miniatures : source ouverte");
                } catch (Exception e) { android.util.Log.w("MonIPTV", "miniatures : ouverture impossible " + e); js("window.__avthumb&&__avthumb(0,'')"); }
            } });
        }
        // Image à sec (secondes) ; seule la dernière demande est traitée ; réponse : __avthumb(id, dataUrl)
        @JavascriptInterface public void thumb(final double sec, final int id) {
            thumbWant.set(id);
            thumbExec.execute(new Runnable() { @Override public void run() {
                if (thumbWant.get() != id || retriever == null) { android.util.Log.i("MonIPTV", "miniature " + id + " ignorée (plus récente demandée ou source fermée)"); return; }
                long t0 = System.currentTimeMillis();
                try {
                    android.graphics.Bitmap b = retriever.getScaledFrameAtTime((long) (sec * 1000000), android.media.MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 384, 216);
                    android.util.Log.i("MonIPTV", "miniature " + id + " : " + (b == null ? "aucune image" : b.getWidth() + "x" + b.getHeight()) + " en " + (System.currentTimeMillis() - t0) + " ms");
                    if (b == null || thumbWant.get() != id) return;
                    java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
                    b.compress(android.graphics.Bitmap.CompressFormat.JPEG, 72, o);
                    b.recycle();
                    js("window.__avthumb&&__avthumb(" + id + ",'data:image/jpeg;base64," + android.util.Base64.encodeToString(o.toByteArray(), android.util.Base64.NO_WRAP) + "')");
                } catch (Throwable e) { android.util.Log.w("MonIPTV", "miniature " + id + " : erreur " + e); }
            } });
        }
        @JavascriptInterface public void thumbStop() {
            thumbGen.incrementAndGet(); thumbWant.set(-1);
            thumbExec.execute(new Runnable() { @Override public void run() { releaseThumbs(); } });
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
        // Volume du Chromecast (▲ ▼ / ◀ ▶ du lecteur) : un cran, renvoie le niveau en % (-1 si impossible)
        @JavascriptInterface public int volume(int dir) {
            try {
                android.media.AudioManager am = (android.media.AudioManager) getSystemService(AUDIO_SERVICE);
                int before = am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC);
                if (!am.isVolumeFixed() && playerVol >= 1f) am.adjustStreamVolume(android.media.AudioManager.STREAM_MUSIC, dir > 0 ? android.media.AudioManager.ADJUST_RAISE : android.media.AudioManager.ADJUST_LOWER, 0);
                // Niveau de l'appareil inchangé (Google TV en HDMI : la télécommande règle la TV) : volume du lecteur
                if (am.isVolumeFixed() || playerVol < 1f || am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC) == before) {
                    playerVol = Math.max(0f, Math.min(1f, Math.round((playerVol + (dir > 0 ? .05f : -.05f)) * 20) / 20f));
                    final float v = playerVol;
                    onUi(new Runnable() { @Override public void run() { if (player != null) player.setVolume(v); } });
                    return Math.round(v * 100);
                }
                int max = am.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC);
                return max > 0 ? Math.round(100f * am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC) / max) : -1;
            } catch (Exception e) { return -1; }
        }
        // Minuteur : met le Chromecast en veille (administrateur « verrouiller », sinon accessibilité) ; false si aucune autorisation
        @JavascriptInterface public boolean sleep() {
            try {
                android.app.admin.DevicePolicyManager dpm = (android.app.admin.DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
                if (dpm != null && dpm.isAdminActive(new android.content.ComponentName(MainActivity.this, SleepAdmin.class))) { dpm.lockNow(); return true; }
            } catch (Exception e) { /* pas d'administrateur sur cet appareil */ }
            return SleepAccessibility.lock();
        }
        // Autorisations de mise en veille : "admin", "access" ou ""
        @JavascriptInterface public String sleepMode() {
            try {
                android.app.admin.DevicePolicyManager dpm = (android.app.admin.DevicePolicyManager) getSystemService(DEVICE_POLICY_SERVICE);
                if (dpm != null && dpm.isAdminActive(new android.content.ComponentName(MainActivity.this, SleepAdmin.class))) return "admin";
            } catch (Exception e) { /* rien */ }
            return SleepAccessibility.instance != null ? "access" : "";
        }
        @JavascriptInterface public void exit() { onUi(new Runnable() { @Override public void run() { finish(); } }); }
        @JavascriptInterface public String ip() { return localIp(); }
        @JavascriptInterface public int transferPort() { return TRANSFER_PORT; }
        @JavascriptInterface public void setReceiving(boolean on) { RelayService.receiver = on ? transferReceiver : null; }
        // Version publique : seul du code signé par le vendeur est exécuté (CodeSig) ; hors version publique tout est accepté
        @JavascriptInterface public boolean requireSig() { return BuildConfig.PUBLIC; }
        @JavascriptInterface public boolean verifyCode(String version, String js, String css, String sig) {
            return !BuildConfig.PUBLIC || CodeSig.verify(version, js, css, sig);
        }
        // Empreinte de l'appareil (hachée, jamais l'identifiant brut) : l'essai gratuit n'est pas relancé par un effacement des données
        @JavascriptInterface public String deviceId() {
            try {
                String id = android.provider.Settings.Secure.getString(getContentResolver(), android.provider.Settings.Secure.ANDROID_ID);
                return CodeSig.sha256("iptvbox:" + (id == null ? "" : id));
            } catch (Exception e) { return ""; }
        }
        // Code de couplage du relais (version publique) ; vide sinon
        @JavascriptInterface public String syncKey() { return BuildConfig.PUBLIC ? RelayService.key(MainActivity.this) : ""; }
        @JavascriptInterface public String syncGet() { return RelayService.syncGet(MainActivity.this); }
        @JavascriptInterface public int syncPut(int rev, String doc) { return RelayService.syncPut(MainActivity.this, rev, doc); }
    }

    @Override protected void onPause() {
        super.onPause();
        if (player != null) player.setPlayWhenReady(false);
    }

    @Override protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        RelayService.receiver = null; // le relais continue en arrière-plan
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

package com.moniptv.tv;

import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;

/**
 * Vérification de la signature du code de l'appli téléchargé (version publique).
 * La coquille n'exécute que du code signé avec la clé privée du vendeur (gardée hors des dépôts) : un compte GitHub piraté
 * ne suffit pas à envoyer du code aux TV des clients.
 * Message signé : version + "\n" + SHA-256(app.js) + "\n" + SHA-256(app.css), signature ECDSA P-256 / SHA-256 (DER, base64).
 */
final class CodeSig {
    private CodeSig() { }

    // Clé publique (X.509, base64) ; la clé privée correspondante est dans C:\Users\<vendeur>\.moniptv-sign\private.pem
    static final String PUB = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE1/gxav3Mz4ZPDBhWExpbUNEpt/Ky4XuDb37cBCiB2Sa56loOfWcUgPeZKLdZeYhaAynnbLdMPOpaPRyLx7Qp8Q==";

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }

    static String sha256(String text) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
    }

    static boolean verify(String version, String js, String css, String sigB64) {
        try {
            if (version == null || js == null || css == null || sigB64 == null) return false;
            String msg = version + "\n" + sha256(js) + "\n" + sha256(css);
            PublicKey k = KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Base64.decode(PUB, Base64.DEFAULT)));
            Signature s = Signature.getInstance("SHA256withECDSA");
            s.initVerify(k);
            s.update(msg.getBytes(StandardCharsets.UTF_8));
            return s.verify(Base64.decode(sigB64, Base64.DEFAULT));
        } catch (Exception e) {
            return false;
        }
    }
}

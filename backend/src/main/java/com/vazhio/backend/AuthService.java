
package com.vazhio.backend;

import static java.nio.charset.StandardCharsets.UTF_8;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
public class AuthService {
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();
    private static final Pattern SUB = Pattern.compile("\"sub\":\"(\\d+)\"");
    private static final Pattern EXP = Pattern.compile("\"exp\":(\\d+)");
    private final byte[] secret;

    public AuthService(@Value("${vazhio.jwt.secret}") String secret) {
        this.secret = secret.getBytes(UTF_8);
    }

    public String hashPassword(String password) {
        byte[] salt = new byte[16];
        new SecureRandom().nextBytes(salt);
        return B64.encodeToString(salt) + ":" + B64.encodeToString(pbkdf2(password, salt));
    }

    public boolean checkPassword(String password, String stored) {
        String[] parts = stored.split(":");
        if (parts.length != 2) return false;
        byte[] salt = Base64.getUrlDecoder().decode(parts[0]);
        byte[] expected = Base64.getUrlDecoder().decode(parts[1]);
        return MessageDigest.isEqual(expected, pbkdf2(password, salt));
    }

    private byte[] pbkdf2(String password, byte[] salt) {
        try {
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, 120000, 256);
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public String createToken(Long userId) {
        long exp = Instant.now().plusSeconds(7L * 24 * 3600).getEpochSecond();
        String header = B64.encodeToString("{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(UTF_8));
        String payload = B64.encodeToString(("{\"sub\":\"" + userId + "\",\"exp\":" + exp + "}").getBytes(UTF_8));
        String data = header + "." + payload;
        return data + "." + sign(data);
    }

    private String sign(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return B64.encodeToString(mac.doFinal(data.getBytes(UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** Token sariyaa irundha userId, illana null */
    public Long verify(String token) {
        try {
            String[] p = token.split("\\.");
            if (p.length != 3) return null;
            String expected = sign(p[0] + "." + p[1]);
            if (!MessageDigest.isEqual(expected.getBytes(UTF_8), p[2].getBytes(UTF_8))) return null;
            String json = new String(Base64.getUrlDecoder().decode(p[1]), UTF_8);
            Matcher s = SUB.matcher(json);
            Matcher e = EXP.matcher(json);
            if (!s.find() || !e.find()) return null;
            if (Long.parseLong(e.group(1)) < Instant.now().getEpochSecond()) return null;
            return Long.parseLong(s.group(1));
        } catch (Exception ex) {
            return null;
        }
    }
}
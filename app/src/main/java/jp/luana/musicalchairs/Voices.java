package jp.luana.musicalchairs;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.List;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// Spoken questions: ElevenLabs voices, saved as one sound file per question
// (the same as the Windows app's)
final class Voices {

    // Eleven v4: speaks English, Japanese and more, and follows audio tags such as [whispers] or [excited]
    static final String MODEL = "eleven_v4";
    static final String DEFAULT_VOICE = "EXAVITQu4vr4xnSDxMaL";
    static final String DEFAULT_NAME = "Sarah";
    static final String[] STARTER = {
            "Show me a happy face!", "Show me a sad face!", "Show me a surprised face!",
            "Show me an angry face!", "Can you freeze like a statue?", "Touch your toes!",
            "Can you jump three times?", "Give yourself a big hug!"};

    private static final String API = "https://api.elevenlabs.io/v1/";

    private Voices() { }

    // The question without its audio tags ("[whispers] Tiptoe!" -> "Tiptoe!"): for the screen and
    // for the tablet's own voice, which would read the tags out loud
    static String shown(String text) {
        String words = text.replaceAll("\\[[^\\]]*\\]", " ").replaceAll("\\s+", " ").trim();
        return words.isEmpty() ? text : words;
    }

    // The saved sound for this question in this voice (it may not be made yet)
    static File file(File dir, String voice, String text) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-1")
                    .digest((voice + "\n" + MODEL + "\n" + text).getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) sb.append(String.format("%02x", b));
            return new File(dir, sb + ".mp3");
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    // The question as MP3 bytes, in the given voice
    static byte[] speak(String key, String voice, String text) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(API + "text-to-speech/" + voice
                + "?output_format=mp3_44100_128").openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(60000);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("xi-api-key", key);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("Accept", "audio/mpeg");
            JSONObject body = new JSONObject();
            try {
                body.put("text", text);
                body.put("model_id", MODEL);
            } catch (JSONException ignored) { }
            try (OutputStream out = c.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = c.getResponseCode();
            if (code != 200) throw new IOException(error(code, c.getErrorStream()));
            try (InputStream in = c.getInputStream()) { return readAll(in); }
        } finally {
            c.disconnect();
        }
    }

    // The voices on the ElevenLabs account: {id, name} each
    static List<String[]> list(String key) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(API + "voices").openConnection();
        try {
            c.setConnectTimeout(15000);
            c.setReadTimeout(30000);
            c.setRequestProperty("xi-api-key", key);
            int code = c.getResponseCode();
            if (code != 200) throw new IOException(error(code, c.getErrorStream()));
            String json;
            try (InputStream in = c.getInputStream()) {
                json = new String(readAll(in), StandardCharsets.UTF_8);
            }
            List<String[]> voices = new ArrayList<>();
            JSONArray arr = new JSONObject(json).getJSONArray("voices");
            for (int i = 0; i < arr.length(); i++) {
                JSONObject v = arr.getJSONObject(i);
                voices.add(new String[]{v.getString("voice_id"), v.optString("name", "Voice")});
            }
            return voices;
        } catch (JSONException e) {
            throw new IOException("ElevenLabs sent an unexpected answer");
        } finally {
            c.disconnect();
        }
    }

    // A short, readable reason for a refused request
    private static String error(int code, InputStream err) {
        String message = null;
        try {
            if (err != null) {
                JSONObject j = new JSONObject(new String(readAll(err), StandardCharsets.UTF_8));
                Object detail = j.opt("detail");
                if (detail instanceof JSONObject) message = ((JSONObject) detail).optString("message", null);
                else if (detail instanceof String) message = (String) detail;
            }
        } catch (Exception ignored) { }
        if (message != null && !message.isEmpty()) return message;
        if (code == 401) return "ElevenLabs didn't accept the key";
        return "ElevenLabs error " + code;
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }
}

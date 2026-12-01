
package com.vazhio.backend;

import java.util.HashMap;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = "http://localhost:5173")
public class AuthController {
    private final UserRepository users;
    private final AuthService auth;

    public AuthController(UserRepository users, AuthService auth) {
        this.users = users;
        this.auth = auth;
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@RequestBody Map<String, String> body) {
        String name = clean(body.get("name"));
        String email = clean(body.get("email")).toLowerCase();
        String password = body.get("password") == null ? "" : body.get("password");
        if (name.isEmpty()) return error(400, "Name venum");
        if (!email.contains("@") || email.length() < 5) return error(400, "Sariyaana email kudu");
        if (password.length() < 6) return error(400, "Password kammiyaa 6 characters venum");
        if (users.findByEmail(email).isPresent()) return error(409, "Indha email already register aagiduchu");

        User u = new User();
        u.setName(name);
        u.setEmail(email);
        u.setPasswordHash(auth.hashPassword(password));
        users.save(u);
        return ok(u);
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, Object>> login(@RequestBody Map<String, String> body) {
        String email = clean(body.get("email")).toLowerCase();
        String password = body.get("password") == null ? "" : body.get("password");
        User u = users.findByEmail(email).orElse(null);
        if (u == null || !auth.checkPassword(password, u.getPasswordHash())) {
            return error(401, "Email or password thappu");
        }
        return ok(u);
    }

    private ResponseEntity<Map<String, Object>> ok(User u) {
        Map<String, Object> m = new HashMap<>();
        m.put("token", auth.createToken(u.getId()));
        m.put("name", u.getName());
        m.put("email", u.getEmail());
        return ResponseEntity.ok(m);
    }

    private ResponseEntity<Map<String, Object>> error(int code, String msg) {
        Map<String, Object> m = new HashMap<>();
        m.put("error", msg);
        return ResponseEntity.status(code).body(m);
    }

    private String clean(String s) {
        return s == null ? "" : s.trim();
    }
}
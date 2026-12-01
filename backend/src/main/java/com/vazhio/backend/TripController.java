package com.vazhio.backend;

import java.util.List;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/trips")
@CrossOrigin(origins = "http://localhost:5173")
public class TripController {
    private final TripRepository repo;

    public TripController(TripRepository repo) {
        this.repo = repo;
    }

    @GetMapping
    public List<Trip> all(@RequestAttribute("userId") Long userId) {
        return repo.findByUserIdOrderByIdDesc(userId);
    }

    @PostMapping
    public Trip save(@RequestAttribute("userId") Long userId, @RequestBody Trip trip) {
        trip.setId(null);
        trip.setUserId(userId);
        return repo.save(trip);
    }

    @DeleteMapping("/{id}")
    public void delete(@RequestAttribute("userId") Long userId, @PathVariable Long id) {
        repo.findById(id)
            .filter(t -> userId.equals(t.getUserId()))
            .ifPresent(repo::delete);
    }
}
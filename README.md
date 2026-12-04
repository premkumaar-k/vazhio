# Vazhio – India Trip Planner
🌐 **Live:** https://vazhio.vercel.app
Plan trips across India: routes on Google Maps, trip budget calculator, weather, nearby places, and saved trips with login.

## Features
- Google Maps route view (car, bike, train, bus, walk) with satellite, terrain and traffic layers
- Search any village, town or place across India
- Multi-stop routes, "Open in Google Maps" and navigation links
- Budget calculator: fuel, ticket fare, stay, food, per-person cost
- Weather forecast for the destination (Open-Meteo)
- Nearby stays, food, petrol, ATM, temples and more
- Shareable route links and recent search history
- User signup/login (JWT) and saved trips per user
- Mobile-friendly layout

## Tech Stack
- **Frontend:** React, Vite
- **Backend:** Spring Boot (Java 17), Spring Data JPA, H2 database
- **Auth:** PBKDF2 password hashing + JWT
- **Free APIs:** Google Maps embed/links, Open-Meteo, Photon, Nominatim

## Run locally
Backend:
```
cd backend
.\mvnw spring-boot:run
```
Frontend:
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

## Author
Prem Kumaar K, BSc IT, Dr. N.G.P. Arts and Science College, Coimbatore
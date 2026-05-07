# AeroSynth-X: Real-Time Flight Engine & Trajectory Inference System

## Abstract / Project Overview
AeroSynth-X is a comprehensive full-stack web application designed to simulate, track, and visualize commercial flight data. The system combines mathematical kinematic simulations (such as Extended Kalman Filters and Runge-Kutta integrations) with machine learning inference proxies (Neural Networks and XGBoost) to predict flight behavior, fuel efficiency, and estimated time of arrival (ETA) variances. 

Furthermore, the application integrates with the **OpenSky Network API** to pull real-time, real-world data of commercial flights, seamlessly switching between local mathematical simulation and live-data injection.

---

## 1. System Architecture

The application is built on a decoupled client-server architecture:

### 1.1 Backend (Python / Flask)
- **Role:** Acts as the physics engine, data gatherer, and API provider.
- **Flight Engine (`flight_engine.py`):** Runs the core mathematical loop, initializing state parameters (Latitude, Longitude, Altitude, Velocity, Heading).
- **ML Proxies:** Simulates Neural Network coordinate corrections (`dx`, `dy`) and XGBoost classification models for atmospheric metadata.
- **Live Data Ingestion:** Runs a background thread using the `requests` library to poll the OpenSky Network REST API. It fetches current transponder data from commercial jets and overrides the local math simulation when live data is available.
- **API Endpoint:** Serves a synchronized state via a `/api/tick` REST endpoint.

### 1.2 Frontend (React.js / TypeScript)
- **Role:** Real-time data visualization and tactical control dashboard.
- **Polling Engine:** Interrogates the Flask backend's `/api/tick` endpoint at 1-second intervals (1Hz) to fetch the latest flight telemetry.
- **Visualizations:**
  - **Telemetry Dashboard:** Displays Altitude, Ground Speed, Heading, Roll, Pitch, and Vertical Speed Indicator (VSI).
  - **Inference Charts:** Renders mathematical trajectory corrections using custom SVG polyline overlays with interactive hover points.
  - **Live Navigation Map:** Uses `react-leaflet` to display the flight's geographical position and a trailing location history over a dark tactical basemap.

---

## 2. Core Features

* **Hybrid Data Source:** Seamlessly switches between the `EKF_MATH_SIM` (Extended Kalman Filter Simulation) and `OPENSKY_LIVE_API` (Real-world transponder data).
* **Multi-Flight Tracking:** Supports monitoring multiple distinct flights (e.g., LAX-JFK, JFK-LHR).
* **Real-Time Data Visualization:** Dashboard components reactively update to reflect live telemetry changes.
* **Geospatial Mapping:** Utilizes Leaflet.js to render an accurate historical trail of the last 100 coordinates, calculating map panning smoothly without stutter.
* **Cyberpunk / Tactical UI:** High-contrast, dark-mode GUI styled with Tailwind CSS, leveraging monospace fonts and custom SVG animations for an aviation-terminal aesthetic.

---

## 3. Technology Stack

### Frontend
* **React 18** (UI Framework)
* **TypeScript** (Static Typing & Architecture)
* **Tailwind CSS** (Utility-first Styling)
* **React-Leaflet & Leaflet.js** (Geospatial Mapping & Coordinate Tracking)
* **Lucide React** (Vector Iconography)

### Backend
* **Python 3.x** (Core Language)
* **Flask** (Lightweight WSGI Web Application Framework)
* **Flask-CORS** (Cross-Origin Resource Sharing handler for React integration)
* **Requests** (HTTP Library for OpenSky API calls)

---

## 4. Setup & Installation Instructions

To run this project locally, you will need to start both the Python backend server and the Vite development server.

### 4.1 Running the Backend
1. Ensure Python 3.8+ is installed on your machine.
2. Open a terminal and navigate to the project directory.
3. Install the required Python packages:
   ```bash
   pip install -r requirements.txt
   ```
4. Start the Flask server:
   ```bash
   python server.py
   ```
5. The backend will now be actively running on `http://localhost:5000`.

### 4.2 Running the Frontend
1. Open a new terminal window.
2. Install the Node.js dependencies:
   ```bash
   npm install
   ```
3. Start the Vite development server:
   ```bash
   npm run dev
   ```
4. Open the provided localhost URL (typically `http://localhost:3000` or `http://localhost:5173`) in your web browser.

---

## 5. API Reference

### `GET /api/tick`
Fetches the current 1Hz tick of telemetry data for a given flight.

**Parameters:**
- `flight_id` (string, optional): The ID of the flight to track (e.g., `flight_1`, `flight_2`). Defaults to `flight_1`.

**Response (200 OK):**
```json
{
  "tick": 42,
  "callsign": "FIN44",
  "is_live": true,
  "state": {
    "lat": 34.0522,
    "lon": -118.2437,
    "alt": 32485.0,
    "vel": 482.4,
    "heading": 284.2,
    "pitch": 0.82,
    "roll": 1.15,
    "vsi": 120.4
  },
  "ml": {
    "dx": -0.004,
    "dy": 0.012,
    "mse": 0.00015
  },
  "meta": {
    "ETA_VAR": "MINIMAL",
    "FUEL_EFF": "OPTIMAL"
  },
  "dist_to_dest": 1150.2
}
```

---

## 6. Future Enhancements
* **Database Integration:** Connect to a time-series database (e.g., InfluxDB or PostgreSQL) to permanently log flight histories instead of holding them iteratively in memory.
* **WebSocket Integration:** Replace 1Hz HTTP polling with WebSockets (Socket.IO) for true bi-directional real-time data streaming.
* **Actual ML Integration:** Load a compiled TensorFlow/PyTorch `.h5` or `.onnx` model into the Python backend for genuine localized predictions based on live weather overlays.

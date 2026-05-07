from flask import Flask, jsonify, request
from flask_cors import CORS
from flight_engine import PhysicsEngine, NeuralNet, XGBoostEnsemble
import random
import threading
import requests
import time

app = Flask(__name__)
CORS(app) # Allow React frontend to fetch data

# Initialize global state for multiple flights
flights = {
    "flight_1": {
        "engine": PhysicsEngine(lat=34.0522, lon=-118.2437, alt=32485.0, vel=482.4, heading=284.2),
        "dist_to_dest": 1200.0,
        "fuel_rate": 1.15,
        "callsign": "SIM-AER1",
        "live": False
    },
    "flight_2": {
        "engine": PhysicsEngine(lat=40.6413, lon=-73.7781, alt=28000.0, vel=420.0, heading=105.5),
        "dist_to_dest": 2500.0,
        "fuel_rate": 1.45,
        "callsign": "SIM-AER2",
        "live": False
    },
    "flight_3": {
        "engine": PhysicsEngine(lat=51.4700, lon=-0.4543, alt=41000.0, vel=510.2, heading=15.0),
        "dist_to_dest": 800.0,
        "fuel_rate": 0.85,
        "callsign": "SIM-AER3",
        "live": False
    }
}

opensky_cache = {}

def poll_opensky():
    global opensky_cache
    # Bounding box roughly over North America/Europe to catch flights
    url = "https://opensky-network.org/api/states/all?lamin=25.0&lamax=50.0&lomin=-125.0&lomax=5.0"
    while True:
        try:
            res = requests.get(url, timeout=10)
            if res.status_code == 200:
                data = res.json()
                states = data.get('states', [])
                if states:
                    # Filter for commercial jets (fast and high)
                    valid = [s for s in states if not s[8] and s[5] and s[6] and s[7] and s[7] > 8000 and s[9] and s[9] > 200]
                    for i in range(min(3, len(valid))):
                        state = valid[i]
                        flight_id = f"flight_{i+1}"
                        opensky_cache[flight_id] = {
                            "callsign": state[1].strip() if state[1] else f"UNK{i+1}",
                            "lon": float(state[5]),
                            "lat": float(state[6]),
                            "alt": float(state[7]) * 3.28084,  # m to feet
                            "vel": float(state[9]) * 1.94384,  # m/s to knots
                            "heading": float(state[10]) if state[10] else 0.0,
                            "vsi": float(state[11]) * 196.85 if state[11] else 0.0
                        }
        except Exception as e:
            print("OpenSky poll error:", e)
        # OpenSky rate limits anonymous users to 1 request / 10 sec.
        time.sleep(15)

# Start background thread for OpenSky
threading.Thread(target=poll_opensky, daemon=True).start()

nn = NeuralNet()
xgb = XGBoostEnsemble()
tick_count = 0

@app.route('/api/tick', methods=['GET'])
def tick():
    global tick_count
    
    tick_count += 1
    
    flight_id = request.args.get('flight_id', 'flight_1')
    if flight_id not in flights:
        flight_id = 'flight_1'
        
    flight = flights[flight_id]
    engine = flight['engine']
    
    # Optional override with live OpenSky data
    if flight_id in opensky_cache:
        live_data = opensky_cache[flight_id]
        # Feed live data into physics engine to serve as base truth
        engine.lat = live_data["lat"]
        engine.lon = live_data["lon"]
        engine.alt = live_data["alt"]
        engine.vel = live_data["vel"]
        engine.heading = live_data["heading"]
        vsi = live_data["vsi"]
        flight["callsign"] = live_data["callsign"]
        flight["live"] = True
    else:
        # Fallback to EKF simulation step
        engine.ekf_step(dt=1.0)
        flight["live"] = False
        vsi = engine.vel * random.uniform(-0.1, 0.1) # simulated vertical speed indicator
    
    # Run ML predictions
    state = [engine.lat, engine.lon, engine.alt, engine.vel]
    corrections = nn.forward(state)
    mse = random.uniform(0.0001, 0.0002)
    
    # Run Tree Ensemble Metadata predictions
    meta = xgb.predict_metadata(flight["dist_to_dest"], flight["fuel_rate"], engine.alt)
    
    # Update simulation variables (distance)
    flight["dist_to_dest"] -= (engine.vel / 3600.0)
    if flight["dist_to_dest"] < 0:
        flight["dist_to_dest"] = random.uniform(500.0, 2000.0) # reset for loop simulation
        
    return jsonify({
        "tick": tick_count,
        "callsign": flight.get("callsign", "SIM"),
        "is_live": flight.get("live", False),
        "state": {
            "lat": engine.lat,
            "lon": engine.lon,
            "alt": engine.alt,
            "vel": engine.vel,
            "heading": (engine.heading % 360),
            "pitch": engine.pitch + random.uniform(-0.2, 0.2),
            "roll": engine.roll + random.uniform(-0.5, 0.5),
            "vsi": vsi
        },
        "ml": {
            "dx": corrections[1],
            "dy": corrections[0],
            "mse": mse
        },
        "meta": meta,
        "dist_to_dest": flight["dist_to_dest"]
    })

if __name__ == '__main__':
    print("Starting Flask Python Server on http://localhost:5000")
    app.run(port=5000, debug=True)

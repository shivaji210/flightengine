# Core Algorithms and Code Logic: AeroSynth-X

This document provides a technical deep-dive into the mathematical and algorithmic foundations of the AeroSynth-X flight engine.

---

## 1. Kinematic Modeling: The Extended Kalman Filter (EKF)
The core of the flight tracking engine is an **Extended Kalman Filter (EKF)**, implemented in `flight_engine.py`. Unlike a standard Kalman Filter, the EKF can handle non-linear transition functions, which are essential for navigation on a spherical earth.

### 1.1 State Vector ($X$)
The system maintains a 5-dimensional state vector:
$$X = [lat, lon, alt, vel, heading]^T$$

### 1.2 Transition Function ($f(X)$)
The new latitude and longitude are calculated using spherical kinematics:
- $lat_{new} = lat + \cos(heading) \cdot velocity \cdot dt \cdot c$
- $lon_{new} = lon + \sin(heading) \cdot velocity \cdot dt \cdot c$
*(Where $c$ is a scaling constant for time-to-coordinate conversion).*

### 1.3 Jacobian Matrix ($F$)
To linearize the prediction, the engine calculates the **Jacobian** of the transition function:
```python
F = eye(5)
F[0][3] = math.cos(rad_head) * dt * c
F[0][4] = -math.sin(rad_head) * self.vel * dt * c * (math.pi / 180.0)
F[1][3] = math.sin(rad_head) * dt * c
F[1][4] = math.cos(rad_head) * self.vel * dt * c * (math.pi / 180.0)
```
This matrix $F$ defines how small changes in velocity or heading affect the resulting position.

---

## 2. Machine Learning: Trajectory Inference Proxies

### 2.1 Multilayer Perceptron (MLP)
The `NeuralNet` class implements a standard deep learning forward pass. It uses a **[4 -> 12 -> 8 -> 2]** topology to map the normalized state vector to expected trajectory corrections ($dx, dy$).

**Core Logic:**
1. **Normalization:** Input features (Lat, Lon, Alt, Vel) are scaled to a $[0, 1]$ range to prevent weight saturation.
2. **Matrix-Vector Multiplication:** Hidden layers are calculated using: $Layer_{n} = ReLU(W \cdot Layer_{n-1})$.
3. **ReLU Activation:** Ensures non-linearity by zeroing out negative neuron firing: $f(x) = \max(0, x)$.

### 2.2 XGBoost Ensemble
The `XGBoostEnsemble` mimics a Gradient Boosted Decision Tree model. It uses nested conditional branching (IF-THEN-ELSE) to classify meta-data:
- **ETA Variance:** Based on the ratio of distance to current fuel consumption.
- **Fuel Efficiency:** Evaluates fuel rate against altitude (planes are more efficient at higher altitudes due to thinner air).

---

## 3. Asynchronous Data Acquisition: OpenSky Integration
The `server.py` implements a background polling mechanism to fetch live transponder data from the **OpenSky Network**.

**Algorithm Overview:**
1.  **Bounding Box Filter:** Requests data only for a specific latitude/longitude box (e.g., North America/Europe) to optimize performance.
2.  **Multithreading:** The `poll_opensky()` function runs in a `threading.Thread` to prevent blocking the main Flask API.
3.  **Data Normalization:** Converts raw metric units (meters, meters per second) into aviation-standard imperial units (feet, knots):
    - `Alt_ft = meters * 3.28084`
    - `Vel_knots = m/s * 1.94384`

---

## 4. Frontend Geospatial Logic: History Trail Rendering
In `NavigationMap.tsx`, the application maintains a visual "trail" of the flight's path.

**Logic implementation:**
- **State Buffer:** A React `useState` hook stores an array of the last 100 `[lat, lon]` pairs.
- **Queue Management:** On every tick, the new position is pushed to the array. If the array exceeds 100 points, the oldest point is shifted out:
  ```typescript
  setHistory(prev => [...prev.slice(-99), [newLat, newLon]]);
  ```
- **Jump Detection:** If the distance between the last point and the new point exceeds a threshold (e.g., switched flights), the history is cleared to prevent a visual line cutting across the globe.

---

## 5. Summary of Math Utilities
To remain dependency-free in the backend, `flight_engine.py` includes a custom library for matrix operations:
- **`mat_inv(A)`:** Implements Gaussian Elimination with partial pivoting to calculate matrix inverses for the Kalman Gain calculation.
- **`mat_mul(A, B)`:** Standard $O(n^3)$ matrix multiplication algorithm.
- **`eye(n)`:** Generates an identity matrix of size $n$.

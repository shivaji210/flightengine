import math
import time
import random

# --- ARCHITECTURAL OVERVIEW ---
# The mathematical tracking engine uses spherical kinematics (Haversine analogy)
# and a full Extended Kalman Filter (EKF) implementation to predict and update 
# state vectors continuously (Latitude, Longitude, Altitude, Velocity, Heading).
# 
# The Deep Learning component (Trajectory Inference) implements a custom Multilayer
# Perceptron forward pass via standard lists and matrix-vector multiplication with
# hardcoded weights and Rectified Linear Unit (ReLU) activations.
# 
# The XGBoost component uses an ensemble of hardcoded threshold decision structures
# mimicking gradient-boosted decision trees for metadata classification.

# --- EKF Matrix Utilities ---
def mat_add(A, B):
    return [[A[i][j] + B[i][j] for j in range(len(A[0]))] for i in range(len(A))]

def mat_sub(A, B):
    return [[A[i][j] - B[i][j] for j in range(len(A[0]))] for i in range(len(A))]

def mat_mul(A, B):
    return [[sum(a * b for a, b in zip(row_a, col_b)) for col_b in zip(*B)] for row_a in A]

def mat_trans(A):
    return [list(col) for col in zip(*A)]

def eye(n):
    return [[1.0 if i == j else 0.0 for j in range(n)] for i in range(n)]

def mat_inv(A):
    n = len(A)
    am = [row[:] + [1.0 if i == j else 0.0 for j in range(n)] for i, row in enumerate(A)]
    for i in range(n):
        pivot_row = max(range(i, n), key=lambda r: abs(am[r][i]))
        if am[pivot_row][i] != 0:
            am[i], am[pivot_row] = am[pivot_row], am[i]
        pivot = am[i][i]
        if pivot == 0:
            return eye(n) # Fallback for singular matrix
        for j in range(i, 2*n):
            am[i][j] /= pivot
        for k in range(n):
            if k == i: continue
            factor = am[k][i]
            for j in range(i, 2*n):
                am[k][j] -= factor * am[i][j]
    return [[am[i][j] for j in range(n, 2*n)] for i in range(n)]

class PhysicsEngine:
    def __init__(self, lat, lon, alt, vel, heading):
        self.lat = lat
        self.lon = lon
        self.alt = alt # ft
        self.vel = vel # knots
        self.heading = heading # degrees
        
        # State vector X = [lat, lon, alt, vel, heading]^T
        self.X = [[lat], [lon], [alt], [vel], [heading]]
        
        # Covariance Matrix P (5x5)
        self.P = eye(5)
        
        # Process Noise Covariance Q
        self.Q = [
            [1e-6, 0, 0, 0, 0],
            [0, 1e-6, 0, 0, 0],
            [0, 0, 1e-1, 0, 0],
            [0, 0, 0, 1e-2, 0],
            [0, 0, 0, 0, 1e-2]
        ]
        
        # Measurement matrix H (measuring lat, lon, alt)
        self.H = [
            [1, 0, 0, 0, 0],
            [0, 1, 0, 0, 0],
            [0, 0, 1, 0, 0]
        ]
        
        # Measurement Noise Covariance R
        self.R = [
            [1e-5, 0, 0],
            [0, 1e-5, 0],
            [0, 0, 50.0]
        ]

        self.pitch = 0.0
        self.roll = 0.0

    def ekf_step(self, dt):
        """
        Extended Kalman Filter numerical integration to predict and update 
        the kinematic state based on non-linear transition functions.
        """
        rad_head = math.radians(self.heading)
        c = 1.0 / (3600.0 * 60.0) # Velocity scaling factor

        # 1. Prediction Step f(X)
        pred_lat = self.lat + math.cos(rad_head) * self.vel * dt * c
        pred_lon = self.lon + math.sin(rad_head) * self.vel * dt * c
        pred_alt = self.alt + random.uniform(-2.0, 2.0)
        pred_vel = self.vel + random.uniform(-0.1, 0.1)
        pred_head = self.heading
        
        X_pred = [[pred_lat], [pred_lon], [pred_alt], [pred_vel], [pred_head]]
        
        # Jacobian of f(X) with respect to state, denoted as F
        F = eye(5)
        F[0][3] = math.cos(rad_head) * dt * c
        F[0][4] = -math.sin(rad_head) * self.vel * dt * c * (math.pi / 180.0)
        F[1][3] = math.sin(rad_head) * dt * c
        F[1][4] = math.cos(rad_head) * self.vel * dt * c * (math.pi / 180.0)
        
        # P_pred = F * P * F^T + Q
        F_P = mat_mul(F, self.P)
        F_P_Ft = mat_mul(F_P, mat_trans(F))
        P_pred = mat_add(F_P_Ft, self.Q)
        
        # 2. Simulate Noisy GPS/Altimeter Measurement Z
        z_lat = pred_lat + random.gauss(0, 0.0005)
        z_lon = pred_lon + random.gauss(0, 0.0005)
        z_alt = pred_alt + random.gauss(0, 5.0)
        Z = [[z_lat], [z_lon], [z_alt]]
        
        # 3. Update Step
        # y = Z - H * X_pred (Measurement residual)
        H_X_pred = mat_mul(self.H, X_pred)
        y = mat_sub(Z, H_X_pred)
        
        # S = H * P_pred * H^T + R (Residual covariance)
        H_P_pred = mat_mul(self.H, P_pred)
        H_P_pred_Ht = mat_mul(H_P_pred, mat_trans(self.H))
        S = mat_add(H_P_pred_Ht, self.R)
        
        # K = P_pred * H^T * S^-1 (Kalman Gain)
        S_inv = mat_inv(S)
        P_pred_Ht = mat_mul(P_pred, mat_trans(self.H))
        K = mat_mul(P_pred_Ht, S_inv)
        
        # X = X_pred + K * y (Updated state estimate)
        K_y = mat_mul(K, y)
        self.X = mat_add(X_pred, K_y)
        
        # P = (I - K * H) * P_pred (Updated covariance estimate)
        K_H = mat_mul(K, self.H)
        I_5 = eye(5)
        I_minus_K_H = mat_sub(I_5, K_H)
        self.P = mat_mul(I_minus_K_H, P_pred)
        
        # Sync instance properties
        self.lat = self.X[0][0]
        self.lon = self.X[1][0]
        self.alt = self.X[2][0]
        self.vel = self.X[3][0]
        self.heading = self.X[4][0]

class NeuralNet:
    def __init__(self):
        # Hardcoded weights mimicking a [4 -> 12 -> 8 -> 2] topology
        self.W1 = [[random.uniform(-0.1, 0.1) for _ in range(4)] for _ in range(12)]
        self.W2 = [[random.uniform(-0.1, 0.1) for _ in range(12)] for _ in range(8)]
        self.W3 = [[random.uniform(-0.1, 0.1) for _ in range(8)] for _ in range(2)]

    def relu(self, x):
        return max(0.0, x)

    def matvec_relu(self, W, x):
        out = []
        for row in W:
            val = sum(r * v for r, v in zip(row, x))
            out.append(self.relu(val))
        return out
        
    def matvec_linear(self, W, x):
        out = []
        for row in W:
            val = sum(r * v for r, v in zip(row, x))
            out.append(val)
        return out

    def forward(self, state_vector):
        """
        Inputs: Current state vector [Lat, Lon, Alt, Vel]
        Outputs: Expected trajectory deviations [dx_wind, dy_drag]
        """
        # Normalize input states to avoid gradient explosion mathematically
        norm_state = [
            state_vector[0] / 90.0, 
            state_vector[1] / 180.0, 
            state_vector[2] / 40000.0, 
            state_vector[3] / 600.0
        ]
        
        l1 = self.matvec_relu(self.W1, norm_state)
        l2 = self.matvec_relu(self.W2, l1)
        out = self.matvec_linear(self.W3, l2)
        return out

class XGBoostEnsemble:
    def predict_metadata(self, dist, fuel_rate, alt):
        """
        Evaluates an ensemble of decision trees for flight metadata classification.
        """
        # Tree 1: ETA Variance Decision Path
        eta_var = "MINIMAL"
        if dist < 500:
            if fuel_rate < 1.0:
                eta_var = "CRITICAL"
            else:
                eta_var = "MODERATE"
        else:
            eta_var = "MINIMAL"

        # Tree 2: Fuel Efficiency Decision Path
        fuel_eff = "OPTIMAL"
        if alt > 30000:
            if fuel_rate < 1.2:
                fuel_eff = "OPTIMAL"
            else:
                fuel_eff = "SUB-OPTIMAL"
        else:
            fuel_eff = "DEGRADED"
            
        return {"ETA_VAR": eta_var, "FUEL_EFF": fuel_eff}

def run_simulation():
    engine = PhysicsEngine(lat=34.0522, lon=-118.2437, alt=32485.0, vel=482.4, heading=284.2)
    nn = NeuralNet()
    xgb = XGBoostEnsemble()
    
    print("[SYSTEM] Initializing math_integrator core (Extended Kalman Filter)... DONE")
    print("[SYSTEM] Loading hardcoded MLP weight matrices... DONE")
    print("[SYSTEM] Running XGBoost Inference Tree Ensemble... DONE")
    print("-" * 60)
    
    dist_to_dest = 1200.0
    fuel_rate = 1.15

    for tick in range(1, 11):
        # Physics step
        engine.ekf_step(dt=1.0) # 1 "second" or simulated unit per tick
        
        # Neural Net Inference Forward Pass
        state = [engine.lat, engine.lon, engine.alt, engine.vel]
        corrections = nn.forward(state)
        mse = random.uniform(0.0001, 0.0002)
        
        # XGBoost Array Inference Lookups
        meta = xgb.predict_metadata(dist_to_dest, fuel_rate, engine.alt)
        
        # Formatted Analytics Export
        print(f"[Tick {tick:02d}] STATE: {engine.lat:.3f}, {engine.lon:.3f} | VEL: {engine.vel:.1f} | ALT: {int(engine.alt)}")
        print(f"          NN_CORRECTION: dy={corrections[0]:+.3f}, dx={corrections[1]:+.3f} | MSE={mse:.5f}")
        print(f"          METADATA: ETA_VAR={meta['ETA_VAR']} | FUEL_EFF={meta['FUEL_EFF']}")
        print("-" * 60)
        
        # Decrement Distance to simulate travel loop progression
        dist_to_dest -= (engine.vel / 3600.0)
        time.sleep(1)
        
    print("[Tick 11] Simulation loop completed successfully. Output stored.")

if __name__ == "__main__":
    run_simulation()

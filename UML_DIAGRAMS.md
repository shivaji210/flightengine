# UML Diagrams: AeroSynth-X System Architecture

This document provides the Mermaid.js source code for generating professional UML diagrams for the AeroSynth-X project. You can render these directly in GitHub, VS Code (with Mermaid extensions), or by pasting them into the [Mermaid Live Editor](https://mermaid.live/).

---

## 1. Use Case Diagram
This diagram illustrates the primary interactions between the end-user (Operator/Pilot) and the system functionalities.

```mermaid
useCaseDiagram
    actor "Flight Operator" as User
    actor "OpenSky API" as API

    package "AeroSynth-X Dashboard" {
        usecase "Select Flight Path" as UC1
        usecase "Monitor Telemetry" as UC2
        usecase "View NavMap Trail" as UC3
        usecase "Analyze ML Corrections" as UC4
        usecase "Switch Live/Sim Mode" as UC5
    }

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5
    UC5 -- API : Fetches Live Data
```

---

## 2. System Architecture (Component Diagram)
Illustrates how the Frontend, Backend, and External networks are interconnected.

```mermaid
graph TD
    subgraph "External World"
        OSAPI[OpenSky Network REST API]
    end

    subgraph "Python Backend (Flask)"
        Server[Server.py - API Layer]
        Engine[PhysicsEngine.py - EKF/Math]
        Cache[(State Cache)]
        Worker[Background Polling Thread]
    end

    subgraph "Client App (React/TS)"
        UI[Tactical Dashboard]
        Map[Leaflet Map Component]
        Poller[1Hz Tick Poller]
    end

    OSAPI <--> Worker
    Worker --> Cache
    Engine --> Server
    Server <--> Poller
    Poller --> UI
    Poller --> Map
    UI <--> Map
```

---

## 3. Sequence Diagram: 1Hz Heartbeat Lifecycle
Shows the step-by-step logic that occurs every second (1 tick) to update the dashboard.

```mermaid
sequenceDiagram
    participant UI as React Frontend
    participant S as Flask Server
    participant E as Physics Engine
    participant C as OpenSky Cache

    Note over UI: setInterval(1000ms)
    UI->>S: GET /api/tick?flight_id=flight_1
    
    rect rgb(20, 30, 40)
        alt is_live_data_available
            S->>C: Retrieve Latest Transponder State
            C-->>S: Lat, Lon, Alt, Vel
        else fallback_to_simulation
            S->>E: run_ekf_step(dt=1.0)
            E-->>S: Integrated Kinematic State
        end
    end

    S->>S: Run NeuralNet & XGBoost Inference
    S-->>UI: Return JSON {tick, state, ml, meta}
    UI->>UI: Update Telemetry Gauges
    UI->>UI: Append coordinate to Map history[]
```

---

## 4. Class Diagram: Backend Logic
Defines the structure of the Python physics and inference modules.

```mermaid
classDiagram
    class PhysicsEngine {
        +float lat
        +float lon
        +float alt
        +float vel
        +float heading
        +ekf_step(dt)
        -jacobian()
    }

    class NeuralNet {
        +weights[]
        +biases[]
        +predict(state)
        -relu(x)
    }

    class XGBoostEnsemble {
        +trees[]
        +predict_metadata(dist, fuel, alt)
    }

    class FlightServer {
        +flights_dict
        +poll_opensky()
        +get_tick()
    }

    FlightServer "1" *-- "3" PhysicsEngine : manages
    FlightServer ..> NeuralNet : uses
    FlightServer ..> XGBoostEnsemble : uses
```

---

## 5. Class Diagram: Frontend React Components
Defines the component hierarchy in the React application.

```mermaid
classDiagram
    class App {
        <<Component>>
        +state: engineState
        +state: selectedFlight
        +fetchData()
        +render()
    }

    class NavigationMap {
        <<Component>>
        +props: lat, lon, heading
        +state: history[]
        +render()
    }

    class TelemetryGauge {
        <<Component>>
        +props: value, label, unit
    }

    class MLGraph {
        <<Component>>
        +props: corrections
    }

    App "1" -- "1" NavigationMap
    App "1" -- "*" TelemetryGauge
    App "1" -- "1" MLGraph
```

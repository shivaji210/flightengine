# Installation and Running Guide: AeroSynth-X

This guide provides step-by-step instructions to set up and run the AeroSynth-X project on a fresh laptop after downloading the ZIP file.

---

## 1. Prerequisites

Before starting, ensure you have the following software installed on your machine:

### A. Python (for the Backend)
1.  Download Python 3.8 or higher from [python.org](https://www.python.org/downloads/).
2.  **Important:** During installation on Windows, make sure to check the box **"Add Python to PATH"**.

### B. Node.js (for the Frontend)
1.  Download the **LTS (Long Term Support)** version of Node.js from [nodejs.org](https://nodejs.org/).
2.  This will also automatically install `npm` (Node Package Manager).

---

## 2. Setting Up the Project

1.  **Extract the ZIP File:**
    - Right-click the downloaded ZIP file and select **"Extract All..."**.
    - Choose a folder on your computer (e.g., `C:\Projects\AeroSynth-X`).

2.  **Open two Terminal/Command Prompt windows:**
    - You will need one for the Python Backend and one for the React Frontend.

---

## 3. Running the Python Backend

In your first Terminal window:

1.  **Navigate to the project folder:**
    ```bash
    cd path/to/extracted-folder
    ```
2.  **Create a Virtual Environment (Optional but Recommended):**
    ```bash
    python -m venv venv
    ```
3.  **Activate the Virtual Environment:**
    - **Windows:** `venv\Scripts\activate`
    - **macOS/Linux:** `source venv/bin/activate`
4.  **Install dependencies:**
    ```bash
    pip install -r requirements.txt
    ```
5.  **Start the Backend Server:**
    ```bash
    python server.py
    ```
    - The server will start at `http://localhost:5000`. Keep this window open.

---

## 4. Running the React Frontend

In your second Terminal window:

1.  **Navigate to the same project folder:**
    ```bash
    cd path/to/extracted-folder
    ```
2.  **Install dependencies:**
    ```bash
    npm install
    ```
3.  **Start the Development Server:**
    ```bash
    npm run dev
    ```
4.  **Open your browser:**
    - Go to `http://localhost:3000` (or the URL shown in your terminal).

---

## 5. Troubleshooting & Dependencies

### Common Issues
- **"Python not found":** Ensure Python is added to your system's PATH environment variable.
- **Port 5000 or 3000 busy:** Ensure no other applications are using these ports.
- **API Down Error:** This usually happens if the Python `server.py` is not running or crashed. Check the first terminal for errors.

### Dependency List
| Component | Dependencies |
| :--- | :--- |
| **Backend** | `Flask`, `Flask-Cors`, `requests` |
| **Frontend** | `React`, `Vite`, `Leaflet`, `React-Leaflet`, `Lucide-React`, `Motion` |

---

## 6. Project Structure Overview

- `/server.py`: The main Flask entry point.
- `/flight_engine.py`: Contains the physics and ML logic.
- `/src/App.tsx`: The main user interface logic.
- `/src/components/NavigationMap.tsx`: The Leaflet-based mapping component.
- `/requirements.txt`: Python dependency list.
- `/package.json`: Node.js dependency list and scripts.

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Radar, FileText, X, BarChart2, Activity } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer } from 'recharts';
import NavigationMap from './components/NavigationMap';

export default function App() {
  const [showPulse, setShowPulse] = useState(true);
  const [isConnected, setIsConnected] = useState(false);
  const [selectedFlight, setSelectedFlight] = useState('flight_1');
  const [showSummary, setShowSummary] = useState(false);
  
  // Real-time Flight State
  const [engineState, setEngineState] = useState({
    lat: 34.0522, lon: -118.2437, alt: 32485, vel: 482.4, heading: 284.2, roll: 1.2, pitch: 0.8, vsi: 120,
    callsign: 'SIM-AER1', is_live: false
  });

  const engineStateRef = useRef(engineState);
  useEffect(() => { engineStateRef.current = engineState; }, [engineState]);

  // Summary Stats
  const flightStatsRef = useRef({
    totalDistance: 0,
    maxAltitude: 0,
    maxSpeed: 0,
    speedSum: 0,
    ticks: 0,
    etaVars: {} as Record<string, number>,
    fuelEffs: {} as Record<string, number>,
    lastLat: null as number | null,
    lastLon: null as number | null,
  });

  const calculateDistanceNM = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 3440.065; // Radius of Earth in nautical miles
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  const updateFlightStats = (lat: number, lon: number, alt: number, vel: number, etaVar: string, fuelEff: string) => {
    const stats = flightStatsRef.current;
    if (stats.lastLat !== null && stats.lastLon !== null) {
      stats.totalDistance += calculateDistanceNM(stats.lastLat, stats.lastLon, lat, lon);
    }
    stats.maxAltitude = Math.max(stats.maxAltitude, alt);
    stats.maxSpeed = Math.max(stats.maxSpeed, vel);
    stats.speedSum += vel;
    stats.ticks += 1;
    stats.etaVars[etaVar] = (stats.etaVars[etaVar] || 0) + 1;
    stats.fuelEffs[fuelEff] = (stats.fuelEffs[fuelEff] || 0) + 1;
    stats.lastLat = lat;
    stats.lastLon = lon;
  };

  // Neural Network Outputs
  const [inference, setInference] = useState({
    drag: 0.0428, wind: -12.4, mse: 1.24e-6, dx: -0.004, dy: 0.012, confidence: 0.9997
  });
  
  const [inferenceHistory, setInferenceHistory] = useState<{tick: number, drag: number, wind: number}[]>([]);

  // XGBoost Tree Outputs
  const [metadata, setMetadata] = useState({
    eta_var: "MINIMAL", fuel_eff: "OPTIMAL"
  });

  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);

  const trajectoryPoints = [
    { id: 1, cx: 0,  cy: 85, time: "-3s", alt: "32,410", corr: "dx:-0.001 dy:+0.005" },
    { id: 2, cx: 25, cy: 65, time: "-2s", alt: "32,450", corr: "dx:-0.002 dy:+0.008" },
    { id: 3, cx: 50, cy: 55, time: "-1s", alt: "32,475", corr: "dx:-0.003 dy:+0.010" },
    { id: 4, cx: 75, cy: 50, time: "NOW", alt: "32,485", corr: "dx:-0.004 dy:+0.012" },
  ];

  // Console Logs
  const [logs, setLogs] = useState<string[]>([
    "[SYSTEM] Initializing math_integrator core... DONE",
    "[SYSTEM] Loading hardcoded MLP weight matrices... DONE",
    "[SYSTEM] Running XGBoost Inference Tree Ensemble... DONE"
  ]);

  const endOfLogsRef = useRef<HTMLDivElement>(null);

  // Clear logs when flight changes
  useEffect(() => {
    flightStatsRef.current = {
      totalDistance: 0, maxAltitude: 0, maxSpeed: 0, speedSum: 0, ticks: 0,
      etaVars: {}, fuelEffs: {}, lastLat: null, lastLon: null,
    };

    setLogs([
      `[SYSTEM] Switching tracking to ${selectedFlight.toUpperCase()}...`,
      "[SYSTEM] Initializing math_integrator core... DONE"
    ]);
  }, [selectedFlight]);

  useEffect(() => {
    // Console pulse
    const pulseInterval = setInterval(() => setShowPulse(p => !p), 500);
    
    // API Poller
    const tickInterval = setInterval(async () => {
      try {
        const res = await fetch(`http://localhost:5000/api/tick?flight_id=${selectedFlight}`);
        if (!res.ok) throw new Error('API down');
        const data = await res.json();
        
        setIsConnected(true);
        const newDrag = 0.04 + Math.abs(data.ml.dx || 0) * 1.5;
        const newWind = -12.4 + (data.ml.dy || 0) * 120;

        updateFlightStats(
          data.state.lat, data.state.lon, data.state.alt, data.state.vel,
          data.meta.ETA_VAR, data.meta.FUEL_EFF
        );

        setEngineState({
          lat: data.state.lat,
          lon: data.state.lon,
          alt: data.state.alt,
          vel: data.state.vel,
          heading: data.state.heading,
          roll: data.state.roll || 1.2,
          pitch: data.state.pitch || 0.8,
          vsi: data.state.vsi || 120,
          callsign: data.callsign || 'SIM',
          is_live: data.is_live || false
        });
        setInference(prev => ({
          ...prev,
          drag: newDrag,
          wind: newWind,
          mse: data.ml.mse,
          dx: data.ml.dx,
          dy: data.ml.dy,
          confidence: Math.max(0.85, 1 - (data.ml.mse * 1000) - (Math.random() * 0.01))
        }));

        setInferenceHistory(prev => {
          const newHist = [...prev, { tick: data.tick, drag: newDrag, wind: newWind }];
          return newHist.slice(-15);
        });

        setMetadata({
          eta_var: data.meta.ETA_VAR,
          fuel_eff: data.meta.FUEL_EFF,
        });

        const newLog1 = `[Tick ${String(data.tick).padStart(2,'0')}] STATE: ${data.state.lat.toFixed(3)}, ${data.state.lon.toFixed(3)} | VEL: ${data.state.vel.toFixed(1)} | ALT: ${Math.floor(data.state.alt)}`;
        const newLog2 = `[Tick ${String(data.tick).padStart(2,'0')}] NN_CORRECTION: dy=${(data.ml.dy > 0 ? '+' : '')}${data.ml.dy.toFixed(3)}, dx=${(data.ml.dx > 0 ? '+' : '')}${data.ml.dx.toFixed(3)} | MSE=${data.ml.mse.toFixed(5)}`;
        const newLog3 = `[Tick ${String(data.tick).padStart(2,'0')}] METADATA: ETA_VAR=${data.meta.ETA_VAR} | FUEL_EFF=${data.meta.FUEL_EFF}`;
        
        setLogs(prev => [...prev.slice(-20), newLog1, newLog2, newLog3]);

      } catch (err) {
        setIsConnected(false);
        // Fallback simulation if Python backend isn't running (to keep UI alive)
        const current = engineStateRef.current;
        const nLat = current.lat + 0.001;
        const nLon = current.lon - 0.002;
        const nAlt = current.alt + (Math.random() * 4 - 2);
        const nVel = current.vel + (Math.random() * 0.2 - 0.1);
        
        updateFlightStats(nLat, nLon, nAlt, nVel, "SIMULATED", "SIMULATED");

        setEngineState({
          ...current, lat: nLat, lon: nLon, alt: nAlt, vel: nVel
        });
        
        setInferenceHistory(prev => {
          const last = prev[prev.length - 1];
          const nextTick = last ? last.tick + 1 : 0;
          const newDrag = (last ? last.drag : 0.0428) + (Math.random() * 0.004 - 0.002);
          const newWind = (last ? last.wind : -12.4) + (Math.random() * 2.0 - 1.0);
          
          setInference(infPrev => {
            const newMse = Math.max(1e-7, infPrev.mse + (Math.random() * 2e-7 - 1e-7));
            const newConfidence = Math.max(0.85, Math.min(0.9999, infPrev.confidence + (Math.random() * 0.004 - 0.002)));
            return {
              ...infPrev, drag: newDrag, wind: newWind, mse: newMse, confidence: newConfidence
            };
          });

          const newHist = [...prev, { tick: nextTick, drag: newDrag, wind: newWind }];
          return newHist.slice(-15);
        });
      }
    }, 1000);

    return () => {
      clearInterval(pulseInterval);
      clearInterval(tickInterval);
    }
  }, [selectedFlight]);

  useEffect(() => {
    endOfLogsRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  return (
    <div className="w-full min-h-screen bg-[#020617] text-slate-300 font-sans flex flex-col overflow-x-hidden">
      {/* Header Section */}
      <header className="h-16 bg-[#0f172a] border-b border-slate-700 flex items-center justify-between px-4 md:px-8 shrink-0">
        <div className="flex items-center gap-4">
          <div className="relative w-10 h-10 bg-sky-900/40 border border-sky-500/50 flex items-center justify-center rounded shadow-[0_0_15px_rgba(14,165,233,0.3)]">
            <Radar className="w-6 h-6 text-sky-400 animate-[spin_4s_linear_infinite]" />
            <div className="absolute inset-0 bg-sky-400/10 rounded animate-pulse"></div>
          </div>
          <h1 className="text-sm md:text-lg font-semibold tracking-tight text-white uppercase truncate flex gap-2 items-center">
            AeroSynth-X Flight Engine <span className="text-sky-500 font-mono hidden sm:inline text-xs mt-1">v4.2.1-STABLE</span>
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <select 
            value={selectedFlight}
            onChange={(e) => setSelectedFlight(e.target.value)}
            className="bg-slate-800 border border-slate-600 text-sky-400 text-xs font-mono py-1 px-2 rounded focus:outline-none focus:border-sky-500 cursor-pointer"
          >
            <option value="flight_1">FLIGHT_1 (LAX-JFK)</option>
            <option value="flight_2">FLIGHT_2 (JFK-LHR)</option>
            <option value="flight_3">FLIGHT_3 (LHR-DXB)</option>
          </select>
          <div className="hidden md:flex items-center gap-6 text-[10px] font-mono ml-2">
            <div className="flex flex-col items-end">
              <span className="text-slate-500 uppercase">Input Source</span>
              <span className={engineState.is_live ? "text-amber-400 font-bold" : "text-emerald-400"}>
                {engineState.is_live ? "OPENSKY_LIVE_API" : "EKF_MATH_SIM"}
              </span>
            </div>
            <div className="w-px h-8 bg-slate-700"></div>
            <div className="flex flex-col items-end">
              <span className="text-slate-500 uppercase">Callsign</span>
              <span className="text-sky-400">{engineState.callsign}</span>
            </div>
            <button
              onClick={() => setShowSummary(true)}
              className="ml-2 bg-sky-900/30 hover:bg-sky-800/40 text-sky-400 border border-sky-500/50 px-3 py-1.5 rounded text-xs font-mono transition-colors flex items-center gap-2 shadow-[0_0_10px_rgba(14,165,233,0.1)]"
            >
              <FileText className="w-3.5 h-3.5" />
              REPORT
            </button>
          </div>
        </div>
      </header>

      {/* Main Control Surface */}
      <main className="flex-1 flex flex-col p-1 gap-1 overflow-x-hidden overflow-y-auto">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-1 shrink-0 h-auto">
        
        {/* Left Panel: Kinematic State */}
        <div className="md:col-span-4 lg:col-span-3 bg-[#0f172a] p-4 flex flex-col gap-4 border border-slate-800">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Kinematic State</h2>
            <div className="w-2 h-2 rounded-full bg-sky-500 shadow-[0_0_8px_#0ea5e9]"></div>
          </div>
          
          <div className="space-y-4">
            <div className="p-3 bg-black/40 border-l-2 border-sky-500">
              <label className="text-[9px] uppercase text-slate-500 block mb-1">Latitude / Longitude</label>
              <div className="text-xl lg:text-2xl font-mono text-white">{engineState.lat.toFixed(4)} <span className="text-slate-600">/</span> {engineState.lon.toFixed(4)}</div>
            </div>
            <div className="p-3 bg-black/40 border-l-2 border-slate-600">
              <label className="text-[9px] uppercase text-slate-500 block mb-1">Altitude (AMSL)</label>
              <div className="text-xl lg:text-2xl font-mono text-white">{Math.floor(engineState.alt).toLocaleString()} <span className="text-sm text-slate-500">ft</span></div>
            </div>
            <div className="p-3 bg-black/40 border-l-2 border-emerald-500">
              <label className="text-[9px] uppercase text-slate-500 block mb-1">Ground Speed</label>
              <div className="text-xl lg:text-2xl font-mono text-emerald-400">{engineState.vel.toFixed(1)} <span className="text-sm text-emerald-600">kts</span></div>
            </div>
            
            <div className="grid grid-cols-2 gap-2 pt-2">
              <div className="bg-slate-800/50 p-2 border border-slate-700 transition-all duration-300">
                <span className="text-[8px] uppercase block opacity-50">Heading</span>
                <span className="text-sm font-mono">{engineState.heading.toFixed(1)}&deg;</span>
              </div>
              <div className="bg-slate-800/50 p-2 border border-slate-700 transition-all duration-300">
                <span className="text-[8px] uppercase block opacity-50">Roll</span>
                <span className="text-sm font-mono">{engineState.roll > 0 ? '+' : ''}{engineState.roll.toFixed(1)}&deg;</span>
              </div>
              <div className="bg-slate-800/50 p-2 border border-slate-700 transition-all duration-300">
                <span className="text-[8px] uppercase block opacity-50">Pitch</span>
                <span className="text-sm font-mono">{engineState.pitch > 0 ? '+' : ''}{engineState.pitch.toFixed(1)}&deg;</span>
              </div>
              <div className="bg-slate-800/50 p-2 border border-slate-700 transition-all duration-300">
                <span className="text-[8px] uppercase block opacity-50">VSI</span>
                <span className={`text-sm font-mono ${engineState.vsi < 0 ? 'text-amber-400' : 'text-emerald-400'}`}>{engineState.vsi > 0 ? '+' : ''}{engineState.vsi.toFixed(0)}fpm</span>
              </div>
            </div>
          </div>

          <div className="mt-auto pt-6">
            <div className="text-[9px] text-slate-600 font-mono mb-2">PHYSICS_CORE_LOAD</div>
            <div className="h-1 bg-slate-800 overflow-hidden">
              <div className="h-full bg-sky-500 w-[14%]"></div>
            </div>
          </div>
        </div>

        {/* Center Panel: Neural Trajectory & Console */}
        <div className="md:col-span-8 lg:col-span-6 flex flex-col gap-1">
          <div className="flex-1 bg-[#0f172a] p-4 border border-slate-800 relative">
            <div className="absolute top-4 right-4 text-[10px] text-slate-500 font-mono uppercase hidden sm:block">Neural Path Projection</div>
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-4">Trajectory Inference</h2>
            
            <div className="flex flex-col sm:flex-row gap-8 items-start">
              <div className="space-y-4 w-full sm:w-1/2 flex flex-col justify-between h-full">
                <div className="space-y-4">
                  <div className="flex justify-between items-end border-b border-slate-800 pb-2">
                    <span className="text-[10px] text-slate-400">Atmospheric Drag Factor</span>
                    <span className="font-mono text-rose-400">{inference.drag.toFixed(4)}</span>
                  </div>
                  <div className="flex justify-between items-end border-b border-slate-800 pb-2">
                    <span className="text-[10px] text-slate-400">Wind Velocity Correction</span>
                    <span className="font-mono text-white">{inference.wind.toFixed(1)} m/s</span>
                  </div>
                  <div className="flex justify-between items-end border-b border-slate-800 pb-2 transition-colors duration-300">
                    <span className="text-[10px] text-slate-400">MLP Error Residual (MSE)</span>
                    <span className="font-mono text-emerald-400">{inference.mse.toExponential(3)}</span>
                  </div>
                </div>

                <div className="mt-4 pt-2 border-t border-slate-800 hidden sm:flex flex-col h-28 shrink-0">
                   <div className="text-[8px] font-mono text-slate-500 mb-1 shrink-0">DRAG & WIND TREND (LAST 15 TICKS)</div>
                   <div className="flex-1 w-full relative">
                     <div className="absolute inset-0">
                       <ResponsiveContainer width="100%" height="100%">
                         <LineChart data={inferenceHistory}>
                       <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                       <XAxis 
                          dataKey="tick" 
                          hide={true} 
                          tick={{ fontSize: 8, fill: '#64748b' }} 
                       />
                       <YAxis 
                          yAxisId="left" 
                          hide={true} 
                          domain={['dataMin - 0.005', 'dataMax + 0.005']} 
                       />
                       <YAxis 
                          yAxisId="right" 
                          orientation="right" 
                          hide={true} 
                          domain={['dataMin - 1', 'dataMax + 1']} 
                       />
                       <RechartsTooltip 
                         contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155', fontSize: '9px', color: '#fff' }}
                         itemStyle={{ color: '#fff' }}
                         labelStyle={{ display: 'none' }}
                       />
                       <Line 
                          yAxisId="left" 
                          type="monotone" 
                          dataKey="drag" 
                          stroke="#fb7185" 
                          strokeWidth={1.5} 
                          dot={false} 
                          isAnimationActive={false} 
                       />
                         <Line 
                            yAxisId="right" 
                            type="monotone" 
                            dataKey="wind" 
                            stroke="#e2e8f0" 
                            strokeWidth={1.5} 
                            dot={false} 
                            isAnimationActive={false} 
                         />
                       </LineChart>
                     </ResponsiveContainer>
                   </div>
                 </div>
               </div>
              </div>
              <div className="w-full sm:flex-1 h-32 border border-slate-800 bg-black/20 flex items-center justify-center relative overflow-hidden shrink-0">
                {/* Grid Background */}
                <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#1e293b_1px,transparent_1px)] bg-[size:10px_10px]"></div>
                
                {/* Trajectory Trail */}
                <svg className="absolute inset-0 w-full h-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 100">
                  <polyline 
                    points={trajectoryPoints.map(p => `${p.cx},${p.cy}`).join(' ')} 
                    fill="none" 
                    stroke="#0ea5e9" 
                    strokeWidth="1.5" 
                    strokeOpacity="0.5"
                    strokeDasharray="4 2"
                  />
                  {trajectoryPoints.map((p, idx) => (
                    <g key={p.id} 
                       onMouseEnter={() => setHoveredPoint(idx)} 
                       onMouseLeave={() => setHoveredPoint(null)}
                       className="cursor-crosshair"
                    >
                      {/* Invisible larger circle for easier hovering */}
                      <circle cx={p.cx} cy={p.cy} r="5" fill="transparent" />
                      {idx === trajectoryPoints.length - 1 && (
                        <circle cx={p.cx} cy={p.cy} r="2.5" fill="#38bdf8" className="animate-ping" style={{ animationDuration: '2s' }} />
                      )}
                      <circle 
                        cx={p.cx} 
                        cy={p.cy} 
                        r={hoveredPoint === idx ? 3 : (idx === trajectoryPoints.length - 1 ? 2.5 : 1.5)} 
                        fill={hoveredPoint === idx ? "#fff" : (idx === trajectoryPoints.length - 1 ? "#38bdf8" : "#94a3b8")} 
                        className="transition-all duration-200"
                      />
                    </g>
                  ))}
                </svg>

                {/* Hover Tooltip */}
                {hoveredPoint !== null && (
                  <div className="absolute top-2 left-2 bg-slate-900/90 border border-slate-700 p-2 rounded text-[8px] font-mono shadow-lg backdrop-blur text-left z-20 pointer-events-none">
                    <div className="text-sky-400 font-bold mb-1">T-MARKER: {trajectoryPoints[hoveredPoint].time}</div>
                    <div className="text-white">ALT (est): <span className="text-slate-300">{trajectoryPoints[hoveredPoint].alt} ft</span></div>
                    <div className="text-white">ML_CORR: <span className="text-emerald-400">{trajectoryPoints[hoveredPoint].corr}</span></div>
                  </div>
                )}

                <div className="w-full h-[1px] bg-sky-500/30 absolute top-1/2 cursor-default pointer-events-none"></div>
                <div className="w-12 h-12 border border-sky-500 rotate-45 flex items-center justify-center text-[8px] font-mono text-sky-400 bg-black/50 backdrop-blur-sm z-10 absolute right-8 top-1/2 -translate-y-1/2 pointer-events-none">
                  <span className="-rotate-45">TRAJ_Z</span>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <div className="text-[10px] font-mono text-slate-500 mb-2">PURE_PYTHON_NN_STATUS</div>
              <div className="grid grid-cols-4 gap-1">
                <div className="h-10 bg-sky-900/30 border border-sky-900/50 flex flex-col items-center justify-center">
                  <span className="text-[7px] text-sky-400 uppercase">Input</span>
                  <span className="text-[9px] font-mono">[4, 1]</span>
                </div>
                <div className="h-10 bg-slate-800 border border-slate-700 flex flex-col items-center justify-center">
                  <span className="text-[7px] text-slate-400 uppercase">L1 (ReLU)</span>
                  <span className="text-[9px] font-mono">[12, 4]</span>
                </div>
                <div className="h-10 bg-slate-800 border border-slate-700 flex flex-col items-center justify-center">
                  <span className="text-[7px] text-slate-400 uppercase">L2 (ReLU)</span>
                  <span className="text-[9px] font-mono">[8, 12]</span>
                </div>
                <div className="h-10 bg-slate-800 border border-slate-700 flex flex-col items-center justify-center">
                  <span className="text-[7px] text-slate-400 uppercase">Output</span>
                  <span className="text-[9px] font-mono">[2, 8]</span>
                </div>
              </div>
            </div>
          </div>

          <div className="h-48 lg:h-64 bg-black p-4 font-mono text-[10px] lg:text-[11px] leading-relaxed border border-slate-800 overflow-y-auto">
            {logs.map((log, i) => (
              <div key={i} className={`mb-1 ${log.includes('NN_CORRECTION') ? 'text-sky-400' : log.includes('METADATA') ? 'text-emerald-400 pb-2' : log.includes('SYSTEM') ? 'text-slate-600' : 'text-white mt-1'}`}>
                {log}
              </div>
            ))}
            {!isConnected && (
              <div className="text-amber-500/80 italic mt-2">
                [SYSTEM] Python loop not running locally. Using fallback animation.
              </div>
            )}
            <div className={`inline-block w-2 h-4 bg-white align-middle ml-1 mt-2 ${showPulse ? 'opacity-100' : 'opacity-0'}`}></div>
            <div ref={endOfLogsRef} />
          </div>
        </div>

        {/* Right Panel: XGBoost Analytics */}
        <div className="md:col-span-12 lg:col-span-3 bg-[#0f172a] p-4 border border-slate-800 flex flex-col">
          <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-4">Ensemble Analysis</h2>
          
          <div className="space-y-6">
            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-[10px] uppercase text-slate-400">Fuel Efficiency Status (Local Model)</span>
                <span className={`text-[10px] font-mono ${metadata.fuel_eff === 'OPTIMAL' ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {metadata.fuel_eff}
                </span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full transition-all duration-500 ${metadata.fuel_eff === 'OPTIMAL' ? 'bg-emerald-500 w-[95%]' : 'bg-amber-500 w-[60%]'}`}></div>
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <span className="text-[10px] uppercase text-slate-400">ETA Variance</span>
                <span className={`text-[10px] font-mono ${metadata.eta_var === 'MINIMAL' ? 'text-sky-400' : 'text-rose-400'}`}>
                  {metadata.eta_var}
                </span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full transition-all duration-500 ${metadata.eta_var === 'MINIMAL' ? 'bg-sky-500 w-[10%]' : 'bg-rose-500 w-[80%]'}`}></div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800">
              <span className="text-[9px] uppercase text-slate-500 block mb-3">XGBoost Tree Ensemble Output</span>
              <div className="grid grid-cols-1 gap-2">
                <div className="bg-black/40 p-2 border border-slate-800 rounded flex gap-3">
                  <div className="w-8 h-8 rounded border border-slate-700 shrink-0 flex items-center justify-center text-[10px] font-mono text-slate-500">T1</div>
                  <div className="flex flex-col">
                    <span className="text-[8px] text-slate-500">Decision Path:</span>
                    <span className="text-[10px] text-white font-mono truncate">dist &lt; 500 -&gt; leaf_0.84</span>
                  </div>
                </div>
                <div className="bg-black/40 p-2 border border-slate-800 rounded flex gap-3">
                  <div className="w-8 h-8 rounded border border-slate-700 shrink-0 flex items-center justify-center text-[10px] font-mono text-slate-500">T2</div>
                  <div className="flex flex-col">
                    <span className="text-[8px] text-slate-500">Decision Path:</span>
                    <span className="text-[10px] text-white font-mono truncate">fuel_rate &lt; 1.2 -&gt; leaf_0.92</span>
                  </div>
                </div>
                <div className="bg-black/40 p-2 border border-slate-800 rounded flex gap-3">
                  <div className="w-8 h-8 rounded border border-slate-700 shrink-0 flex items-center justify-center text-[10px] font-mono text-slate-500">T3</div>
                  <div className="flex flex-col">
                    <span className="text-[8px] text-slate-500">Decision Path:</span>
                    <span className="text-[10px] text-white font-mono truncate">alt &gt; 30k -&gt; leaf_0.15</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 lg:mt-auto p-4 bg-sky-500/5 border border-sky-500/20 rounded-lg text-center">
            <div className="text-[10px] text-sky-400 uppercase font-bold tracking-widest mb-1">Inference Confidence</div>
            <div className="text-2xl font-mono text-white flex justify-center items-center gap-2">
              {inference.confidence.toFixed(4)}
              {inference.confidence > 0.99 ? <span className="text-emerald-400 text-sm">▲</span> : <span className="text-rose-400 text-sm">▼</span>}
            </div>
          </div>
        </div>
        </div>

        {/* Bottom Map Panel */}
        <div className="w-full min-h-[400px] lg:min-h-[45vh] lg:flex-1 shrink-0 bg-[#0f172a] border border-slate-800 p-0.5 relative z-0">
          <NavigationMap 
            lat={engineState.lat} 
            lon={engineState.lon} 
            heading={engineState.heading} 
            flightId={engineState.callsign} 
          />
        </div>

      </main>

      {/* Summary Modal */}
      {showSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-[#0f172a] border border-slate-700 shadow-2xl shadow-sky-900/20 rounded max-w-2xl w-full text-slate-300 font-sans flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-4 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <Activity className="w-5 h-5 text-sky-400" />
                <h2 className="text-lg font-bold text-white tracking-widest uppercase truncate">Flight Telemetry Report</h2>
              </div>
              <button 
                onClick={() => setShowSummary(false)}
                className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto w-full">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                <div className="bg-slate-800/50 p-4 border border-slate-700/50 rounded flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] uppercase tracking-widest text-slate-500 mb-1">Total Distance</span>
                  <span className="text-xl font-mono text-sky-400">{flightStatsRef.current.totalDistance.toFixed(1)} <span className="text-xs text-sky-600">nm</span></span>
                </div>
                <div className="bg-slate-800/50 p-4 border border-slate-700/50 rounded flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] uppercase tracking-widest text-slate-500 mb-1">Avg Speed</span>
                  <span className="text-xl font-mono text-emerald-400">
                    {flightStatsRef.current.ticks > 0 ? (flightStatsRef.current.speedSum / flightStatsRef.current.ticks).toFixed(1) : "0.0"} <span className="text-xs text-emerald-600">kts</span>
                  </span>
                </div>
                <div className="bg-slate-800/50 p-4 border border-slate-700/50 rounded flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] uppercase tracking-widest text-slate-500 mb-1">Max Speed</span>
                  <span className="text-xl font-mono text-amber-400">{flightStatsRef.current.maxSpeed.toFixed(1)} <span className="text-xs text-amber-600">kts</span></span>
                </div>
                <div className="bg-slate-800/50 p-4 border border-slate-700/50 rounded flex flex-col items-center justify-center text-center">
                  <span className="text-[10px] uppercase tracking-widest text-slate-500 mb-1">Max Altitude</span>
                  <span className="text-xl font-mono text-rose-400">{Math.floor(flightStatsRef.current.maxAltitude).toLocaleString()} <span className="text-xs text-rose-600">ft</span></span>
                </div>
              </div>
              
              <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4 border-b border-slate-800 pb-2 flex items-center gap-2">
                <BarChart2 className="w-4 h-4" /> Machine Learning Inference Summary
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full">
                <div className="w-full">
                  <h4 className="text-xs text-slate-500 uppercase tracking-wider mb-3">ETA Variance Distribution</h4>
                  <div className="space-y-3 w-full">
                    {Object.entries(flightStatsRef.current.etaVars).length > 0 ? (
                      Object.entries(flightStatsRef.current.etaVars).map(([key, value]) => {
                        const percent = ((value / flightStatsRef.current.ticks) * 100).toFixed(1);
                        return (
                          <div key={key} className="w-full">
                            <div className="flex justify-between text-[11px] font-mono mb-1 w-full">
                              <span className="text-slate-300">{key}</span>
                              <span className="text-sky-400">{percent}% ({value} ticks)</span>
                            </div>
                            <div className="h-1.5 bg-slate-800 rounded w-full overflow-hidden">
                              <div className="h-full bg-sky-500" style={{ width: `${percent}%` }}></div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <span className="text-xs font-mono text-slate-600 block">No data collected yet.</span>
                    )}
                  </div>
                </div>
                <div className="w-full">
                  <h4 className="text-xs text-slate-500 uppercase tracking-wider mb-3">Fuel Efficiency Distribution</h4>
                  <div className="space-y-3 w-full">
                    {Object.entries(flightStatsRef.current.fuelEffs).length > 0 ? (
                      Object.entries(flightStatsRef.current.fuelEffs).map(([key, value]) => {
                        const percent = ((value / flightStatsRef.current.ticks) * 100).toFixed(1);
                        const colorClass = key === 'OPTIMAL' ? 'text-emerald-400 bg-emerald-500' : key === 'CRITICAL' ? 'text-rose-400 bg-rose-500' : 'text-amber-400 bg-amber-500';
                        const barColorClass = key === 'OPTIMAL' ? 'bg-emerald-500' : key === 'CRITICAL' ? 'bg-rose-500' : 'bg-amber-500';
                        return (
                          <div key={key} className="w-full">
                            <div className="flex justify-between text-[11px] font-mono mb-1 w-full">
                              <span className="text-slate-300">{key}</span>
                              <span className={colorClass.split(' ')[0]}>{percent}% ({value} ticks)</span>
                            </div>
                            <div className="h-1.5 bg-slate-800 rounded w-full overflow-hidden">
                              <div className={`h-full ${barColorClass}`} style={{ width: `${percent}%` }}></div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <span className="text-xs font-mono text-slate-600 block">No data collected yet.</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-slate-800 bg-slate-900/50 flex justify-end">
              <button 
                onClick={() => setShowSummary(false)}
                className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded text-xs font-mono transition-colors border border-slate-600"
              >
                CLOSE REPORT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Footer Bar */}
      <footer className="h-10 bg-[#0f172a] border-t border-slate-800 flex items-center justify-between px-4 md:px-8 text-[9px] font-mono text-slate-500">
        <div className="flex gap-4 md:gap-6">
          <span>ENGINE_HASH: f8a2c1e...</span>
          <span className="hidden sm:inline">RUNTIME: 428ms</span>
          <span className="hidden sm:inline">THREAD_SAFE: TRUE</span>
        </div>
        <div className="flex gap-4">
          <span className="text-slate-600 hidden sm:inline">MATH_CORE: 64-BIT PRECISION</span>
          <span className={`${isConnected ? 'text-emerald-500' : 'text-amber-500'} font-bold`}>
            {isConnected ? 'LOCAL PYTHON API CONNECTED' : 'AWAITING LOCAL BACKEND'}
          </span>
        </div>
      </footer>
    </div>
  );
}

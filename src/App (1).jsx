import { useEffect, useState, useRef } from "react";

const CHANNEL_ID  = "3354060";
const READ_API    = "W93UNZBACCXNEWW3";
const REFRESH_MS  = 5000;
const TEMP_MAX    = 120;
const VIB_MAX     = 10;
const TEMP_WARN   = 80;
const TEMP_ALERT  = 90;
const VIB_WARN    = 4;
const VIB_ALERT   = 6;

/* ── theme tokens ─────────────────────────────────────────── */
const DARK = {
  bg:          "#0f1117",
  surface:     "#161b26",
  border:      "#1e2535",
  text:        "#f1f5f9",
  textMuted:   "#64748b",
  textDim:     "#334155",
  logItem:     "#0f1117",
  alertBg:     "#1c0f0f",
  alertBorder: "#7f1d1d",
  alertText:   "#fca5a5",
  alertSub:    "#ef4444",
  alertIcon:   "#2d0f0f",
  barTrack:    "#1e2535",
  logoBg:      "#1d4ed8",
  liveBg:      "#0f2d1f",
  liveBorder:  "#166534",
  liveText:    "#22c55e",
  btnBg:       "#161b26",
};

const LIGHT = {
  bg:          "#f1f5f9",
  surface:     "#ffffff",
  border:      "#e2e8f0",
  text:        "#0f172a",
  textMuted:   "#475569",
  textDim:     "#94a3b8",
  logItem:     "#f8fafc",
  alertBg:     "#fff5f5",
  alertBorder: "#fca5a5",
  alertText:   "#b91c1c",
  alertSub:    "#dc2626",
  alertIcon:   "#fee2e2",
  barTrack:    "#e2e8f0",
  logoBg:      "#1d4ed8",
  liveBg:      "#f0fdf4",
  liveBorder:  "#86efac",
  liveText:    "#16a34a",
  btnBg:       "#ffffff",
};

/* ── live data hook ───────────────────────────────────────── */
function useLiveFeed() {
  const [data,     setData]     = useState(null);
  const [history,  setHistory]  = useState({ temp: [], vib: [] });
  const [events,   setEvents]   = useState([]);
  const [lastSync, setLastSync] = useState(null);
  const [error,    setError]    = useState(false);
  const prevAlert = useRef(false);

  useEffect(() => {
    const push = (log) => setEvents((p) => [log, ...p].slice(0, 30));

    const fetchData = async () => {
      try {
        const res  = await fetch(
          `https://api.thingspeak.com/channels/${CHANNEL_ID}/feeds.json?api_key=${READ_API}&results=1`
        );
        const json = await res.json();
        const feed = json.feeds[0];
        const t        = parseFloat(feed.field1);
        const v        = parseFloat(feed.field2);
        const overheat = feed.field3 === "1";
        const motion   = feed.field4 === "1";
        const isAlert  = overheat || motion;

        setData({ t, v, overheat, motion, isAlert });
        setLastSync(new Date());
        setError(false);

        setHistory((p) => ({
          temp: [...p.temp.slice(-29), isNaN(t) ? null : t],
          vib:  [...p.vib.slice(-29),  isNaN(v) ? null : v],
        }));

        if (isAlert && !prevAlert.current) {
          if (overheat) push({ type: "danger",  msg: "Overheat flag triggered (field3=1)", time: new Date() });
          if (motion)   push({ type: "danger",  msg: "Motion flag triggered (field4=1)",   time: new Date() });
        }
        if (!isNaN(t) && t >= TEMP_WARN && !prevAlert.current)
          push({ type: "warning", msg: `Temperature crossed ${TEMP_WARN}°C`, time: new Date() });
        if (!isAlert && prevAlert.current)
          push({ type: "success", msg: "All flags cleared — system nominal", time: new Date() });

        prevAlert.current = isAlert;
      } catch {
        setError(true);
      }
    };

    fetchData();
    push({ type: "info", msg: "Sensor sync established", time: new Date() });
    const id = setInterval(fetchData, REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  return { data, history, events, lastSync, error };
}

/* ── helpers ──────────────────────────────────────────────── */
const pct = (val, max) =>
  Math.min(100, Math.max(0, (val / max) * 100)).toFixed(1);

const fmtTime = (d) =>
  d ? d.toLocaleTimeString("en-GB", { hour12: false }) : "--";

const LOG_COLORS = {
  danger:  "#ef4444",
  warning: "#f59e0b",
  success: "#22c55e",
  info:    "#3b82f6",
};

const levelColor = (level) =>
  level === "danger" ? "#ef4444" : level === "warning" ? "#f59e0b" : "#22c55e";

const sensorLevel = (val, warn, alert) =>
  val === null ? null : val >= alert ? "danger" : val >= warn ? "warning" : "ok";

/* ── Sparkline ────────────────────────────────────────────── */
function Sparkline({ values, color }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const { width: w, height: h } = canvas;
    const pts = values.filter((v) => v !== null);
    if (!pts.length) return;
    const min   = Math.min(...pts);
    const max   = Math.max(...pts);
    const range = max - min || 1;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    let first = true;
    values.forEach((v, i) => {
      if (v === null) return;
      const x = (i / Math.max(values.length - 1, 1)) * w;
      const y = h - ((v - min) / range) * (h - 12) - 6;
      first ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      first = false;
    });
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2;
    ctx.lineJoin    = "round";
    ctx.stroke();
  }, [values, color]);

  return (
    <canvas
      ref={ref}
      width={260}
      height={68}
      style={{ width: "100%", height: 68, display: "block" }}
      role="img"
      aria-label="Sensor trend sparkline"
    />
  );
}

/* ── sub-components ───────────────────────────────────────── */
function StatusBadge({ status, label, theme: t }) {
  const map = {
    danger:  { bg: t.alertBg,  border: t.alertBorder, text: "#ef4444" },
    success: { bg: t.liveBg,   border: t.liveBorder,  text: t.liveText },
    warning: { bg: "#fffbeb",  border: "#fcd34d",      text: "#d97706" },
  };
  const c = map[status] || map.success;
  return (
    <div style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      background: c.bg, border: `1px solid ${c.border}`,
      borderRadius: 20, padding: "5px 12px",
    }}>
      <div style={{ width: 6, height: 6, borderRadius: "50%", background: c.text, flexShrink: 0 }} />
      <span style={{ fontSize: 12, fontWeight: 600, color: c.text }}>{label}</span>
    </div>
  );
}

function KpiCard({ label, value, unit, sub, subColor, icon, valueColor, theme: t }) {
  return (
    <div style={{
      background: t.surface, border: `1px solid ${t.border}`,
      borderRadius: 12, padding: "18px 20px",
    }}>
      <div style={{
        fontSize: 11, fontWeight: 600, color: t.textMuted,
        letterSpacing: "0.8px", textTransform: "uppercase",
        marginBottom: 12, display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <span>{label}</span>
        {icon && <span style={{ color: t.textDim }}>{icon}</span>}
      </div>
      <div style={{
        fontSize: 32, fontWeight: 700,
        color: valueColor || t.text,
        lineHeight: 1, letterSpacing: "-0.5px",
      }}>
        {value}
        {unit && (
          <span style={{ fontSize: 16, fontWeight: 400, color: t.textMuted, marginLeft: 3 }}>
            {unit}
          </span>
        )}
      </div>
      <p style={{ fontSize: 12, color: subColor || t.textMuted, marginTop: 10, lineHeight: 1.5 }}>
        {sub}
      </p>
    </div>
  );
}

function SensorBar({ label, value, max, unit, color, theme: t }) {
  const w = value !== null ? pct(value, max) : 0;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
        <span style={{ fontSize: 13, color: t.textMuted }}>{label}</span>
        <span style={{ fontSize: 13, fontWeight: 600, color }}>
          {value !== null ? value.toFixed(2) : "--"} / {max}{unit}
        </span>
      </div>
      <div style={{ height: 5, background: t.barTrack, borderRadius: 3, overflow: "hidden" }}>
        <div style={{
          height: "100%", width: `${w}%`,
          background: color, borderRadius: 3,
          transition: "width 0.6s ease",
        }} />
      </div>
    </div>
  );
}

/* ── icons ────────────────────────────────────────────────── */
const ThermIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
    <path d="M8 2v7M8 13a3 3 0 100-6 3 3 0 000 6z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);
const WaveIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
    <path d="M2 8h2l2-4 2 8 2-4 2 2h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);
const SyncIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
    <path d="M13 3v4h-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M3 13v-4h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M13 7A5 5 0 0 0 4.5 4.5L3 7M3 9a5 5 0 0 0 8.5 2.5L13 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);
const MoonIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);
const SunIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
    <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="2"/>
    <path d="M12 2v2M12 20v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M2 12h2M20 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
  </svg>
);
const AlertTriangle = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path d="M8 2L14 13H2L8 2Z" stroke="#ef4444" strokeWidth="1.5" strokeLinejoin="round"/>
    <path d="M8 6V9" stroke="#ef4444" strokeWidth="1.5" strokeLinecap="round"/>
    <circle cx="8" cy="11.5" r="0.75" fill="#ef4444"/>
  </svg>
);

/* ── App ──────────────────────────────────────────────────── */
export default function App() {
  const { data, history, events, lastSync, error } = useLiveFeed();
  const [clock,  setClock]  = useState(new Date());
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const t          = isDark ? DARK : LIGHT;
  const raw        = data?.t        ?? null;
  const vib        = data?.v        ?? null;
  const isAlert    = data?.isAlert  ?? false;
  const overheat   = data?.overheat ?? false;
  const motion     = data?.motion   ?? false;
  const tempColor  = raw !== null && raw >= TEMP_WARN ? "#f59e0b" : "#3b82f6";
  const vibColor   = vib !== null && vib >= VIB_WARN  ? "#f59e0b" : "#3b82f6";

  return (
    <>
      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { margin: 0; }
        @keyframes livepulse { 0%,100%{opacity:1} 50%{opacity:0.35} }
        .topbar-meta { display: none; }
        @media (min-width: 540px) { .topbar-meta { display: flex !important; } }
        .kpi-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
        @media (min-width: 720px) { .kpi-grid { grid-template-columns: repeat(4, minmax(0,1fr)); } }
        .mid-grid { grid-template-columns: 1fr; }
        @media (min-width: 720px) { .mid-grid { grid-template-columns: 1fr 1fr; } }
        .spark-grid { grid-template-columns: 1fr 1fr; }
      `}</style>

      <div style={{ background: t.bg, minHeight: "100vh",
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        color: t.text, transition: "background 0.2s, color 0.2s" }}>

        {/* ── topbar ─────────────────────────────────────── */}
        <header style={{
          background: t.surface, borderBottom: `1px solid ${t.border}`,
          padding: "0 20px", height: 58,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          position: "sticky", top: 0, zIndex: 10,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            {/* logo */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
              <div style={{
                width: 32, height: 32, background: t.logoBg, borderRadius: 7,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                <svg width="18" height="18" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8" r="2.5" stroke="white" strokeWidth="1.5"/>
                  <path d="M8 1.5V5M8 11V14.5M1.5 8H5M11 8H14.5" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
                  <path d="M3.5 3.5L5.8 5.8M10.2 10.2L12.5 12.5M12.5 3.5L10.2 5.8M5.8 10.2L3.5 12.5"
                    stroke="white" strokeWidth="1" strokeLinecap="round" opacity="0.5"/>
                </svg>
              </div>
              <span style={{ fontSize: 15, fontWeight: 700, color: t.text, letterSpacing: 0.2 }}>
                TurbineOS
              </span>
            </div>

            {/* meta — hidden on small screens */}
            <div className="topbar-meta" style={{ alignItems: "center", gap: 10 }}>
              <div style={{ width: 1, height: 20, background: t.border }} />
              <span style={{ fontSize: 12, color: t.textMuted }}>UNIT T-3354 · Shaft Array</span>
              <div style={{ width: 1, height: 20, background: t.border }} />
              <span style={{ fontSize: 12, color: t.textDim, fontVariantNumeric: "tabular-nums" }}>
                {fmtTime(clock)}
              </span>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              display: "flex", alignItems: "center", gap: 6,
              background: t.liveBg, border: `1px solid ${t.liveBorder}`,
              borderRadius: 20, padding: "4px 12px",
            }}>
              <div style={{
                width: 6, height: 6, borderRadius: "50%",
                background: error ? "#ef4444" : t.liveText,
                animation: "livepulse 2s infinite",
              }} />
              <span style={{ fontSize: 12, fontWeight: 600, color: error ? "#ef4444" : t.liveText }}>
                {error ? "FAULT" : "LIVE"}
              </span>
            </div>

            <button
              onClick={() => setIsDark((d) => !d)}
              aria-label="Toggle theme"
              style={{
                background: t.btnBg, border: `1px solid ${t.border}`, borderRadius: 8,
                width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center",
                cursor: "pointer", color: t.textMuted, flexShrink: 0,
                transition: "background 0.15s",
              }}
            >
              {isDark ? <SunIcon /> : <MoonIcon />}
            </button>
          </div>
        </header>

        {/* ── main ───────────────────────────────────────── */}
        <main style={{ padding: "20px 16px", maxWidth: 1200, margin: "0 auto",
          display: "flex", flexDirection: "column", gap: 14 }}>

          {/* alert banner */}
          {isAlert && (
            <div style={{
              background: t.alertBg, border: `1px solid ${t.alertBorder}`,
              borderRadius: 10, padding: "14px 16px",
              display: "flex", alignItems: "center", flexWrap: "wrap", gap: 12,
            }}>
              <div style={{
                width: 36, height: 36, background: t.alertIcon, borderRadius: 8,
                display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}>
                <AlertTriangle />
              </div>
              <div style={{ flex: 1, minWidth: 140 }}>
                <p style={{ fontSize: 14, fontWeight: 600, color: t.alertText }}>
                  {overheat && "Overheat detected"}
                  {overheat && motion && " — "}
                  {motion && "Motion detected"}
                </p>
                <p style={{ fontSize: 12, color: t.alertSub, marginTop: 3 }}>
                  {[overheat && "field3 active", motion && "field4 active"].filter(Boolean).join(" · ")}
                  {" · Acknowledged "}{fmtTime(new Date())}
                </p>
              </div>
              <StatusBadge status="danger" label="Alert active" theme={t} />
            </div>
          )}

          {/* KPI cards */}
          <div className="kpi-grid" style={{ display: "grid", gap: 12 }}>
            <KpiCard theme={t}
              label="Temperature"
              value={raw !== null ? raw.toFixed(1) : "--"}
              unit="°C"
              icon={<ThermIcon />}
              subColor={levelColor(sensorLevel(raw, TEMP_WARN, TEMP_ALERT))}
              sub={raw !== null
                ? `${raw >= TEMP_WARN ? "Above warn threshold" : "Normal range"} · limit ${TEMP_ALERT}°`
                : "Awaiting data"}
            />
            <KpiCard theme={t}
              label="Vibration"
              value={vib !== null ? vib.toFixed(3) : "--"}
              unit="mm/s"
              icon={<WaveIcon />}
              subColor={levelColor(sensorLevel(vib, VIB_WARN, VIB_ALERT))}
              sub={vib !== null
                ? `${vib >= VIB_WARN ? "Elevated" : "Within range"} · limit ${VIB_ALERT}.0`
                : "Awaiting data"}
            />
            <KpiCard theme={t}
              label="System status"
              value={isAlert ? "Alert" : error ? "Fault" : "Nominal"}
              unit=""
              valueColor={isAlert ? "#ef4444" : error ? "#f59e0b" : "#22c55e"}
              subColor={isAlert ? "#ef4444" : error ? "#f59e0b" : "#22c55e"}
              sub={
                isAlert
                  ? [overheat && "Overheat", motion && "Motion"].filter(Boolean).join(" · ") + " flag active"
                  : error ? "Connection error" : "All sensors nominal"
              }
            />
            <KpiCard theme={t}
              label="Refresh rate"
              value={(REFRESH_MS / 1000).toFixed(0)}
              unit="s"
              icon={<SyncIcon />}
              subColor={t.textMuted}
              sub={lastSync ? `Last sync ${fmtTime(lastSync)}` : "Connecting..."}
            />
          </div>

          {/* mid panels */}
          <div className="mid-grid" style={{ display: "grid", gap: 14 }}>

            {/* sensor levels + sparklines */}
            <div style={{
              background: t.surface, border: `1px solid ${t.border}`,
              borderRadius: 12, padding: 20,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between",
                alignItems: "center", marginBottom: 20 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: t.textMuted,
                  letterSpacing: "0.7px", textTransform: "uppercase" }}>
                  Sensor levels
                </span>
                <span style={{ fontSize: 11, color: t.textDim }}>Live</span>
              </div>

              <SensorBar theme={t} label="Temperature" value={raw} max={TEMP_MAX} unit="°C"   color={tempColor} />
              <SensorBar theme={t} label="Vibration"   value={vib} max={VIB_MAX}  unit=" mm/s" color={vibColor} />
              <SensorBar theme={t} label="Overheat flag" value={overheat ? 1 : 0} max={1} unit="" color="#ef4444" />
              <SensorBar theme={t} label="Motion flag"   value={motion   ? 1 : 0} max={1} unit="" color="#f59e0b" />

              <div className="spark-grid" style={{
                display: "grid", gap: 12,
                borderTop: `1px solid ${t.border}`, paddingTop: 16, marginTop: 4,
              }}>
                <div>
                  <p style={{ fontSize: 11, color: t.textDim, textTransform: "uppercase",
                    letterSpacing: "0.6px", marginBottom: 6 }}>
                    Temp trend
                  </p>
                  <Sparkline values={history.temp} color={tempColor} />
                </div>
                <div>
                  <p style={{ fontSize: 11, color: t.textDim, textTransform: "uppercase",
                    letterSpacing: "0.6px", marginBottom: 6 }}>
                    Vib trend
                  </p>
                  <Sparkline values={history.vib} color={vibColor} />
                </div>
              </div>
            </div>

            {/* event log */}
            <div style={{
              background: t.surface, border: `1px solid ${t.border}`,
              borderRadius: 12, padding: 20,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between",
                alignItems: "center", marginBottom: 16 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: t.textMuted,
                  letterSpacing: "0.7px", textTransform: "uppercase" }}>
                  Event log
                </span>
                <span style={{ fontSize: 11, color: t.textDim }}>{events.length} events</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5,
                maxHeight: 340, overflowY: "auto" }}>
                {events.length === 0 && (
                  <p style={{ fontSize: 13, color: t.textDim, padding: "8px 0" }}>
                    No events yet — waiting for data...
                  </p>
                )}
                {events.map((e, i) => (
                  <div key={i} style={{
                    display: "flex", alignItems: "center", gap: 10,
                    padding: "9px 11px", borderRadius: 7, background: t.logItem,
                  }}>
                    <div style={{
                      width: 7, height: 7, borderRadius: "50%",
                      background: LOG_COLORS[e.type], flexShrink: 0,
                    }} />
                    <span style={{ fontSize: 13, color: t.textMuted, flex: 1, lineHeight: 1.4 }}>
                      {e.msg}
                    </span>
                    <span style={{ fontSize: 12, color: t.textDim,
                      fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>
                      {fmtTime(e.time)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* footer */}
          <div style={{
            display: "flex", justifyContent: "space-between", alignItems: "center",
            padding: "12px 0", borderTop: `1px solid ${t.border}`,
          }}>
            <span style={{ fontSize: 12, color: t.textDim }}>
              ThingSpeak · ch. {CHANNEL_ID}
            </span>
            <span style={{ fontSize: 12, color: t.textDim }}>
              {lastSync ? `Synced ${fmtTime(lastSync)}` : "Connecting..."}
            </span>
          </div>
        </main>
      </div>
    </>
  );
}

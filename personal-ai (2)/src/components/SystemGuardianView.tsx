import React, { useEffect, useState, useCallback } from 'react';
import {
  Cpu,
  HardDrive,
  MemoryStick,
  Thermometer,
  BatteryCharging,
  Wifi,
  RefreshCw,
  Activity,
  Server,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { fetchHostSystemMetrics, type HostSystemMetricsResponse } from '../lib/api';

interface MetricPoint {
  time: string;
  cpu: number;
  ram: number;
}

interface BatterySnapshot {
  supported: boolean;
  levelPct: number | null;
  charging: boolean | null;
}

function formatBytes(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes)) return 'N/A';
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 ** 2);
  return `${mb.toFixed(0)} MB`;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function SystemGuardianView() {
  const [metrics, setMetrics] = useState<HostSystemMetricsResponse | null>(null);
  const [history, setHistory] = useState<MetricPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [battery, setBattery] = useState<BatterySnapshot>({
    supported: false,
    levelPct: null,
    charging: null,
  });

  const pollMetrics = useCallback(async () => {
    try {
      const data = await fetchHostSystemMetrics();
      setMetrics(data);
      setError(null);
      const timeLabel = new Date(data.timestamp).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setHistory((prev) => [
        ...prev.slice(-19),
        { time: timeLabel, cpu: data.cpu.usagePct, ram: data.memory.usagePct },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch real-time system metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void pollMetrics();
  }, [pollMetrics]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      void pollMetrics();
    }, 5000);
    return () => window.clearInterval(id);
  }, [autoRefresh, pollMetrics]);

  // Real browser Battery API (if supported by client browser) & online state
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{
        level: number;
        charging: boolean;
        addEventListener: (type: string, cb: () => void) => void;
        removeEventListener: (type: string, cb: () => void) => void;
      }>;
    };

    let cleanupBattery: (() => void) | undefined;
    if (typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat) => {
          const update = () => {
            setBattery({
              supported: true,
              levelPct: Math.round(bat.level * 100),
              charging: bat.charging,
            });
          };
          update();
          bat.addEventListener('levelchange', update);
          bat.addEventListener('chargingchange', update);
          cleanupBattery = () => {
            bat.removeEventListener('levelchange', update);
            bat.removeEventListener('chargingchange', update);
          };
        })
        .catch(() => {
          setBattery({ supported: false, levelPct: null, charging: null });
        });
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      cleanupBattery?.();
    };
  }, []);

  const healthColor =
    metrics?.healthStatus === 'High Resource Usage'
      ? 'text-[#E11D48] dark:text-[#FF5C70]'
      : metrics?.healthStatus === 'Elevated Load'
        ? 'text-[#D97706] dark:text-[#FFB547]'
        : 'text-[#059669] dark:text-[#00D68F]';

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-[#263851]">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-[#F4F7FF]">
            Real-Time System Monitoring
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5] mt-1">
            {metrics ? (
              <>
                Host: {metrics.hostname} · {metrics.platform} ({metrics.arch}) · Uptime {formatUptime(metrics.uptimeSeconds)} · Health:{' '}
                <span className={`font-semibold ${healthColor}`}>{metrics.healthStatus}</span>
              </>
            ) : (
              'Collecting real host telemetry...'
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              autoRefresh
                ? 'border-[#38D9FF]/60 bg-[#38D9FF]/12 text-[#0284C7] dark:text-[#38D9FF]'
                : 'border-slate-200 dark:border-[#263851] text-slate-600 dark:text-[#8EA6C5]'
            }`}
          >
            Auto-Refresh (5s): {autoRefresh ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => void pollMetrics()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] text-xs font-medium hover:bg-blue-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Now
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FF5C70]/45 bg-red-500/10 p-4 text-xs text-[#E11D48] dark:text-[#FF5C70]">
          {error}
        </div>
      )}

      {/* Real Live Telemetry Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* CPU */}
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#8EA6C5]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Cpu className="w-4 h-4 text-[#38D9FF]" />
              CPU Usage
            </span>
            <span>{metrics ? `${metrics.cpu.cores} cores` : '—'}</span>
          </div>
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF]">
            {metrics ? `${metrics.cpu.usagePct.toFixed(1)}%` : '—'}
          </p>
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#101A2B] overflow-hidden">
            <div
              className="h-full bg-[#38D9FF] shadow-[0_0_10px_rgba(56,217,255,0.65)] transition-all duration-500"
              style={{ width: `${Math.min(100, metrics?.cpu.usagePct ?? 0)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] truncate">
            {metrics
              ? `Load avg: ${metrics.cpu.loadAvg1m} (1m) · ${metrics.cpu.loadAvg5m} (5m)`
              : 'Measuring CPU tick deltas...'}
          </p>
        </div>

        {/* RAM */}
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#8EA6C5]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <MemoryStick className="w-4 h-4 text-[#00D68F]" />
              RAM Usage
            </span>
            <span>
              {metrics ? `${formatBytes(metrics.memory.usedBytes)} / ${formatBytes(metrics.memory.totalBytes)}` : '—'}
            </span>
          </div>
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF]">
            {metrics ? `${metrics.memory.usagePct.toFixed(1)}%` : '—'}
          </p>
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#101A2B] overflow-hidden">
            <div
              className="h-full bg-[#00D68F] transition-all duration-500"
              style={{ width: `${Math.min(100, metrics?.memory.usagePct ?? 0)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5]">
            {metrics ? `Free memory: ${formatBytes(metrics.memory.freeBytes)}` : 'Reading OS memory...'}
          </p>
        </div>

        {/* Storage */}
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#8EA6C5]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <HardDrive className="w-4 h-4 text-[#A78BFA]" />
              Storage ({metrics?.storage.mount || '/'})
            </span>
            <span>
              {metrics?.storage.supported
                ? `${formatBytes(metrics.storage.usedBytes)} / ${formatBytes(metrics.storage.totalBytes)}`
                : 'Unsupported'}
            </span>
          </div>
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF]">
            {metrics?.storage.supported && metrics.storage.usagePct !== null
              ? `${metrics.storage.usagePct.toFixed(1)}%`
              : 'Not exposed'}
          </p>
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#101A2B] overflow-hidden">
            <div
              className="h-full bg-[#A78BFA] transition-all duration-500"
              style={{ width: `${Math.min(100, metrics?.storage.usagePct ?? 0)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5]">
            {metrics?.storage.supported
              ? `Available: ${formatBytes(metrics.storage.freeBytes)}`
              : 'Storage stats unavailable on this runtime'}
          </p>
        </div>

        {/* Battery (Real Browser Battery API) */}
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#8EA6C5]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <BatteryCharging className="w-4 h-4 text-[#FFB547]" />
              Device Battery
            </span>
            <span>{battery.supported ? (battery.charging ? 'Charging' : 'On battery') : 'Sensor check'}</span>
          </div>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF]">
            {battery.supported && battery.levelPct !== null ? `${battery.levelPct}%` : 'Not exposed'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5]">
            {battery.supported
              ? 'Live reading from browser Battery Status API'
              : 'Not exposed by this browser or desktop power supply'}
          </p>
        </div>

        {/* Temperature (Real Host Thermal Zone) */}
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#8EA6C5]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Thermometer className="w-4 h-4 text-[#FF5C70]" />
              System Temperature
            </span>
            <span>{metrics?.temperature.supported ? 'Thermal sensor' : 'Sensor check'}</span>
          </div>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF]">
            {metrics?.temperature.supported && metrics.temperature.celsius !== null
              ? `${metrics.temperature.celsius.toFixed(1)} °C`
              : 'Not exposed'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5]">
            {metrics?.temperature.source || 'Checking host thermal sensors...'}
          </p>
        </div>

        {/* Network Activity */}
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#8EA6C5]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Wifi className="w-4 h-4 text-[#38D9FF]" />
              Network Status
            </span>
            <span className={online ? 'text-[#059669] dark:text-[#00D68F]' : 'text-[#FF5C70]'}>
              {online ? 'Connected' : 'Offline'}
            </span>
          </div>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF]">
            {metrics ? `${metrics.network.activeInterfaces.length} active` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-[#8EA6C5] truncate">
            {metrics && metrics.network.activeInterfaces.length > 0
              ? metrics.network.activeInterfaces
                  .slice(0, 2)
                  .map((i) => `${i.name}: ${i.address}`)
                  .join(' · ')
              : 'No external interfaces exposed'}
          </p>
        </div>
      </div>

      {/* Live CPU & RAM Rolling Time-Series Graph */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#38D9FF]" />
              Live CPU & Memory Telemetry
            </h3>
            <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
              Rolling real-time readings ({history.length} samples collected since opening monitor)
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#38D9FF]">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
              CPU %
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#00D68F]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#00D68F]" />
              RAM %
            </span>
          </div>
        </div>

        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(142,166,197,0.16)" />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#8EA6C5' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#8EA6C5' }} unit="%" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#14243A',
                  borderColor: '#263851',
                  borderRadius: '10px',
                  fontSize: '12px',
                  color: '#F4F7FF',
                }}
              />
              <Area
                type="monotone"
                dataKey="cpu"
                name="CPU %"
                stroke="#38D9FF"
                fill="#38D9FF"
                fillOpacity={0.18}
                strokeWidth={2}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="ram"
                name="RAM %"
                stroke="#00D68F"
                fill="#00D68F"
                fillOpacity={0.15}
                strokeWidth={2}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Running Processes Table */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-semibold text-base text-slate-900 dark:text-[#F4F7FF] flex items-center gap-2">
            <Server className="w-4 h-4 text-slate-500" />
            Running Processes
          </h3>
          <span className="text-xs text-slate-500 dark:text-[#8EA6C5]">
            {metrics?.processes.supported
              ? `Top ${metrics.processes.items.length} active host processes`
              : 'Process listing unavailable'}
          </span>
        </div>

        {!metrics?.processes.supported || metrics.processes.items.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">
            Host process listing is not exposed by this runtime.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#263851] text-slate-500 dark:text-[#8EA6C5]">
                  <th className="py-2 pr-4 font-medium">PID</th>
                  <th className="py-2 pr-4 font-medium">Process</th>
                  <th className="py-2 pr-4 font-medium text-right">CPU %</th>
                  <th className="py-2 font-medium text-right">Memory %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#263851]/70 font-mono">
                {metrics.processes.items.map((proc) => (
                  <tr key={proc.pid} className="text-slate-800 dark:text-[#F4F7FF]">
                    <td className="py-2.5 pr-4 tabular-nums text-slate-500">{proc.pid}</td>
                    <td className="py-2.5 pr-4 font-sans font-medium">{proc.name}</td>
                    <td className="py-2.5 pr-4 text-right tabular-nums">{proc.cpuPct.toFixed(1)}%</td>
                    <td className="py-2.5 text-right tabular-nums">{proc.memPct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

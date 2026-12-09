import os from 'node:os';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface RunningProcessInfo {
  pid: number;
  name: string;
  cpuPct: number;
  memPct: number;
}

export interface HostSystemMetrics {
  timestamp: string;
  hostname: string;
  platform: string;
  release: string;
  arch: string;
  uptimeSeconds: number;
  cpu: {
    model: string;
    cores: number;
    usagePct: number;
    loadAvg1m: number;
    loadAvg5m: number;
  };
  memory: {
    totalBytes: number;
    usedBytes: number;
    freeBytes: number;
    usagePct: number;
  };
  storage: {
    supported: boolean;
    mount: string;
    totalBytes: number | null;
    usedBytes: number | null;
    freeBytes: number | null;
    usagePct: number | null;
  };
  temperature: {
    supported: boolean;
    celsius: number | null;
    source: string;
  };
  network: {
    activeInterfaces: Array<{ name: string; family: string; address: string }>;
  };
  processes: {
    supported: boolean;
    items: RunningProcessInfo[];
  };
  healthStatus: 'Healthy' | 'Elevated Load' | 'High Resource Usage';
}

interface CpuTickSnapshot {
  idle: number;
  total: number;
}

function readCpuTicks(): CpuTickSnapshot {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }
  return { idle, total };
}

let prevTicks: CpuTickSnapshot = readCpuTicks();

async function sampleCpuUsagePct(): Promise<number> {
  const current = readCpuTicks();
  const deltaIdle = current.idle - prevTicks.idle;
  const deltaTotal = current.total - prevTicks.total;
  prevTicks = current;

  if (deltaTotal > 0) {
    const pct = Math.round(((deltaTotal - deltaIdle) / deltaTotal) * 100);
    return Math.max(0, Math.min(100, pct));
  }

  // Fallback short 120ms delta on very first call
  const first = readCpuTicks();
  await new Promise((r) => setTimeout(r, 120));
  const second = readCpuTicks();
  const dTotal = second.total - first.total;
  const dIdle = second.idle - first.idle;
  if (dTotal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 100)));
}

async function readStorageMetrics(): Promise<HostSystemMetrics['storage']> {
  const mount = process.platform === 'win32' ? process.cwd() : '/';
  try {
    if (typeof fs.statfs === 'function') {
      const stats = await fs.statfs(mount);
      const totalBytes = Number(stats.blocks) * Number(stats.bsize);
      const freeBytes = Number(stats.bavail) * Number(stats.bsize);
      const usedBytes = Math.max(0, totalBytes - freeBytes);
      const usagePct = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;
      return {
        supported: true,
        mount,
        totalBytes,
        usedBytes,
        freeBytes,
        usagePct,
      };
    }
  } catch {
    // fallback if statfs unsupported
  }
  return {
    supported: false,
    mount,
    totalBytes: null,
    usedBytes: null,
    freeBytes: null,
    usagePct: null,
  };
}

async function readTemperature(): Promise<HostSystemMetrics['temperature']> {
  if (process.platform === 'linux') {
    const zones = [
      '/sys/class/thermal/thermal_zone0/temp',
      '/sys/class/thermal/thermal_zone1/temp',
    ];
    for (const z of zones) {
      try {
        const raw = (await fs.readFile(z, 'utf8')).trim();
        const milliC = Number(raw);
        if (!Number.isNaN(milliC) && milliC > 0 && milliC < 150000) {
          return {
            supported: true,
            celsius: Number((milliC / 1000).toFixed(1)),
            source: z,
          };
        }
      } catch {
        // thermal zone not exposed in container
      }
    }
  }
  return {
    supported: false,
    celsius: null,
    source: 'Not exposed by host kernel/hardware',
  };
}

async function readRunningProcesses(): Promise<HostSystemMetrics['processes']> {
  if (process.platform === 'linux' || process.platform === 'darwin') {
    try {
      const args =
        process.platform === 'linux'
          ? ['-eo', 'pid,comm,%cpu,%mem', '--sort=-%cpu']
          : ['-eo', 'pid,comm,%cpu,%mem', '-r'];
      const { stdout } = await execFileAsync('ps', args, { timeout: 2500 });
      const lines = stdout.trim().split('\n').slice(1, 11);
      const items: RunningProcessInfo[] = lines
        .map((line) => {
          const parts = line.trim().split(/\s+/);
          if (parts.length < 4) return null;
          const pid = Number(parts[0]);
          const memPct = Number(parts[parts.length - 1]);
          const cpuPct = Number(parts[parts.length - 2]);
          const name = parts.slice(1, parts.length - 2).join(' ');
          if (Number.isNaN(pid)) return null;
          return {
            pid,
            name: name.slice(0, 48),
            cpuPct: Number.isNaN(cpuPct) ? 0 : cpuPct,
            memPct: Number.isNaN(memPct) ? 0 : memPct,
          };
        })
        .filter((x): x is RunningProcessInfo => x !== null);
      return { supported: true, items };
    } catch {
      return { supported: false, items: [] };
    }
  }
  return { supported: false, items: [] };
}

export async function collectRealSystemMetrics(): Promise<HostSystemMetrics> {
  const [cpuUsagePct, storage, temperature, processes] = await Promise.all([
    sampleCpuUsagePct(),
    readStorageMetrics(),
    readTemperature(),
    readRunningProcesses(),
  ]);

  const cpus = os.cpus();
  const load = os.loadavg();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const memPct = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;

  const ifaces = os.networkInterfaces();
  const activeInterfaces: Array<{ name: string; family: string; address: string }> = [];
  for (const [name, list] of Object.entries(ifaces)) {
    if (!list) continue;
    for (const entry of list) {
      if (!entry.internal && entry.family === 'IPv4') {
        activeInterfaces.push({ name, family: entry.family, address: entry.address });
      }
    }
  }

  let healthStatus: HostSystemMetrics['healthStatus'] = 'Healthy';
  if (cpuUsagePct >= 85 || memPct >= 90 || (storage.usagePct !== null && storage.usagePct >= 92)) {
    healthStatus = 'High Resource Usage';
  } else if (cpuUsagePct >= 65 || memPct >= 75) {
    healthStatus = 'Elevated Load';
  }

  return {
    timestamp: new Date().toISOString(),
    hostname: os.hostname(),
    platform: `${os.type()} (${os.platform()})`,
    release: os.release(),
    arch: os.arch(),
    uptimeSeconds: Math.round(os.uptime()),
    cpu: {
      model: cpus[0]?.model?.trim() || 'Host CPU',
      cores: cpus.length,
      usagePct: cpuUsagePct,
      loadAvg1m: Number((load[0] ?? 0).toFixed(2)),
      loadAvg5m: Number((load[1] ?? 0).toFixed(2)),
    },
    memory: {
      totalBytes: totalMem,
      usedBytes: usedMem,
      freeBytes: freeMem,
      usagePct: memPct,
    },
    storage,
    temperature,
    network: {
      activeInterfaces,
    },
    processes,
    healthStatus,
  };
}

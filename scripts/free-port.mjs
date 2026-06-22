import { execSync } from 'node:child_process';

function parsePorts(argv) {
  const ports = argv
    .map((value) => Number.parseInt(value, 10))
    .filter((value) => Number.isInteger(value) && value > 0 && value <= 65535);
  return ports.length ? ports : [5176];
}

function unique(values) {
  return [...new Set(values)];
}

function listPidsForPortWindows(port) {
  try {
    const output = execSync(`netstat -ano -p tcp | findstr :${port}`, { encoding: 'utf8' });
    const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const pids = lines
      .map((line) => line.split(/\s+/).at(-1))
      .map((pid) => Number.parseInt(pid, 10))
      .filter((pid) => Number.isInteger(pid) && pid > 0);
    return unique(pids);
  } catch (_) {
    return [];
  }
}

function listPidsForPortUnix(port) {
  try {
    const output = execSync(`lsof -ti tcp:${port}`, { encoding: 'utf8' });
    const pids = output
      .split(/\r?\n/)
      .map((line) => Number.parseInt(line.trim(), 10))
      .filter((pid) => Number.isInteger(pid) && pid > 0);
    return unique(pids);
  } catch (_) {
    return [];
  }
}

function listPidsForPort(port) {
  if (process.platform === 'win32') return listPidsForPortWindows(port);
  return listPidsForPortUnix(port);
}

function killPid(pid) {
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGTERM');
    }
    return true;
  } catch (_) {
    return false;
  }
}

const ports = parsePorts(process.argv.slice(2));
for (const port of ports) {
  const pids = listPidsForPort(port);
  if (pids.length === 0) {
    console.log(`[free-port] Port ${port} est libre.`);
    continue;
  }
  for (const pid of pids) {
    const killed = killPid(pid);
    console.log(
      killed
        ? `[free-port] Processus ${pid} arrêté sur le port ${port}.`
        : `[free-port] Impossible d'arrêter ${pid} sur le port ${port}.`
    );
  }
}

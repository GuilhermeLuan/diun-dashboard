import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { failure, type ExecOpts, type Runner } from "./docker";

export type HostConfig = { address: string; user: string; key: string; backupDir?: string };

const run = promisify(execFile);

/** One argument for the remote shell. */
export const quote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** The ssh argv for one remote command: the dedicated key only, host key pinned in its own file, never a prompt (AD-010). */
export function sshArgs(cfg: HostConfig, remote: string): string[] {
  return [
    "-i", cfg.key, "-o", "IdentitiesOnly=yes", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8",
    "-o", "StrictHostKeyChecking=yes", "-o", `UserKnownHostsFile=${join(dirname(cfg.key), "diun-dashboard-known_hosts")}`,
    `${cfg.user}@${cfg.address}`, remote,
  ];
}

/** The remote shell line for `cmd args`, optionally from a directory and with stderr merged. */
export function remoteCommand(cmd: string, args: string[], opts: ExecOpts = {}): string {
  const line = [cmd, ...args].map(quote).join(" ");
  return `${opts.cwd ? `cd ${quote(opts.cwd)} && ` : ""}${line}${opts.merge ? " 2>&1" : ""}`;
}

/** A machine reached over SSH: its commands, and its files through the same connection. */
export function sshRunner(cfg: HostConfig, exec: typeof run = run): Runner {
  const go = async (remote: string, timeout = 900_000): Promise<string> => {
    try {
      const { stdout } = await exec("ssh", sshArgs(cfg, remote), { timeout, maxBuffer: 64 * 1024 * 1024 });
      return stdout.trim();
    } catch (e) {
      throw failure("ssh", [cfg.address, remote], e);
    }
  };
  return {
    exec: (cmd, args, opts = {}) => go(remoteCommand(cmd, args, opts), opts.timeout),
    exists: (p) => go(`test -e ${quote(p)}`).then(() => true, () => false),
    read: (p) => exec("ssh", sshArgs(cfg, `cat ${quote(p)}`), { maxBuffer: 64 * 1024 * 1024 }).then((r) => r.stdout, (e) => { throw failure("ssh", [cfg.address, "cat"], e); }),
    // the text travels base64 inside the command: a compose file is small, and nothing needs quoting
    write: (p, text) => go(`printf %s ${quote(Buffer.from(text).toString("base64"))} | base64 -d > ${quote(p)}`).then(() => undefined),
    copy: (a, b) => go(`cp -p ${quote(a)} ${quote(b)}`).then(() => undefined),
    list: (d) => go(`ls -1 ${quote(d)}`).then((out) => out.split("\n").filter(Boolean), () => []),
    remove: (p) => go(`rm -f ${quote(p)}`).then(() => undefined),
  };
}

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parse, parseAllDocuments } from "yaml";

const read = (p: string) => readFileSync(p, "utf8");

describe("deploy files", () => {
  test("C50 compose keeps the socket out of web", () => {
    const { services } = parse(read("compose.yaml"));
    const binds = (s: { volumes?: string[] }) => (s.volumes ?? []).filter((v) => v.startsWith("/") || v.startsWith("."));
    expect(Object.keys(services).sort()).toEqual(["runner", "web"]);
    expect(JSON.stringify(services.web)).not.toContain("docker.sock");
    expect(binds(services.web)).toEqual([]);
    expect(services.runner.ports).toBeUndefined();
    expect(services.runner.volumes).toContain("/var/run/docker.sock:/var/run/docker.sock");
  });

  test("C51 ships the diun configuration", () => {
    const { notif } = parse(read("deploy/diun/diun.yml"));
    expect(notif.webhook).toMatchObject({ method: "POST", endpoint: expect.stringMatching(/^https:\/\/[^/]+\/api\/diun$/) });
    expect(Object.keys(notif.webhook.headers)).toContain("X-Diun-Secret");
    expect(notif.telegram.templateBody).toContain("{{ .Entry.Image }}");
    // the credentials come from the diun container's environment, which the cutover keeps
    expect(read("README.md")).toMatch(/keep the `DIUN_NOTIF_TELEGRAM_TOKEN` and `DIUN_NOTIF_TELEGRAM_CHATIDS` environment variables/);
    expect(notif.script).toBeUndefined();
    const [labels] = parseAllDocuments(read("deploy/diun/fixed-tag-labels.yml")).map((d) => d.toJS().labels);
    expect(labels).toEqual(["diun.watch_repo=true", "diun.sort_tags=semver", "diun.include_tags=^v?\\d+\\.\\d+\\.\\d+$"]);
  });

  test("C52 readme lists the cutover in order", () => {
    const section = read("README.md").split("## Cutover from homelab-guardian")[1].split("\n## ")[0];
    const steps = section.split("\n").filter((l) => /^\d+\. /.test(l));
    expect(steps).toHaveLength(4);
    expect(steps[0]).toMatch(/^1\. Deploy .*homelab-guardian still running/);
    expect(steps[1]).toMatch(/^2\. .*floating-tag update end to end/);
    expect(steps[2]).toMatch(/^3\. Switch off homelab-guardian's inventory and updater crons.*script notifier/);
    expect(steps[3]).toMatch(/^4\. Add the watch-repo labels.*redeploy/);
  });

  test("C57 readme carries the homepage widget", () => {
    const block = read("README.md").split("## Homepage widget")[1].match(/```yaml\n([\s\S]*?)```/)![1];
    const widget = parse(block)[0].Infra[0]["Diun Dashboard"].widget;
    expect(widget.type).toBe("customapi");
    expect(widget.url).toBe("http://diun-dashboard-web:3000/api/summary");
    expect(Object.keys(widget.headers)).toEqual(["X-Summary-Token"]);
    expect(widget.mappings).toEqual([
      { field: "pending", label: "Pendentes", format: "number" },
      { field: "breaking", label: "Breaking", format: "number" },
      { field: "oldest_days", label: "Dias de atraso", format: "number" },
      { field: "attention", label: "Atenção", format: "number" },
    ]);
  });
});

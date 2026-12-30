import { afterEach, describe, expect, test } from "vitest";
import { buildNotificationEmail, buildTestEmail, dashboardUrl, escapeHtml } from "@/lib/email-template";

const saved = { BETTER_AUTH_URL: process.env.BETTER_AUTH_URL, DASHBOARD_HOST: process.env.DASHBOARD_HOST };
afterEach(() => {
  if (saved.BETTER_AUTH_URL === undefined) delete process.env.BETTER_AUTH_URL; else process.env.BETTER_AUTH_URL = saved.BETTER_AUTH_URL;
  if (saved.DASHBOARD_HOST === undefined) delete process.env.DASHBOARD_HOST; else process.env.DASHBOARD_HOST = saved.DASHBOARD_HOST;
});

const update = {
  title: "Immich",
  from: "v1.142.0",
  to: "v1.143.0",
  dashboardUrl: "https://updates.exemplo.com/",
};
const securityAnalysis = { verdict: "safe", summary: "Corrige uma falha de autenticação.", excerpt: null, security: true, securityExcerpt: "Fix an authentication bypass in shared links." };
const breakingAnalysis = { verdict: "breaking", summary: "Renomeia variáveis do banco.", excerpt: "DB_HOSTNAME was renamed to IMMICH_DB_HOSTNAME.", security: false, securityExcerpt: null };

describe("notification e-mail templates", () => {
  test("security mode has the approved subject, tag, excerpt and dashboard button", () => {
    const mail = buildNotificationEmail({ ...update, mode: "security", analysis: securityAnalysis });
    expect(mail.subject).toBe("Correção de segurança em Immich (v1.142.0 → v1.143.0)");
    expect(mail.html).toContain("Correção de segurança");
    expect(mail.html).toContain("Correção de segurança em Immich");
    expect(mail.html).toContain("Correção de segurança nas notas");
    expect(mail.html).toContain("Fix an authentication bypass in shared links.");
    expect(mail.html).toContain("Corrige uma falha de autenticação.");
    expect(mail.html).toContain("https://updates.exemplo.com/");
    expect(mail.text).toContain("Correção de segurança em Immich");
    expect(mail.text).toContain("v1.142.0 → v1.143.0");
  });

  test("breaking mode has the approved subject, orange tag and breaking excerpt", () => {
    const mail = buildNotificationEmail({ ...update, mode: "breaking", analysis: breakingAnalysis });
    expect(mail.subject).toBe("Breaking change em Immich (v1.142.0 → v1.143.0)");
    expect(mail.html).toContain("Breaking change");
    expect(mail.html).toContain("Breaking change nas notas");
    expect(mail.html).toContain("DB_HOSTNAME was renamed to IMMICH_DB_HOSTNAME.");
    expect(mail.html).toContain("#ad4609");
    expect(mail.text).toContain("Breaking change em Immich");
  });

  test("all mode sends a neutral notice and says when the analysis is still running", () => {
    const pending = buildNotificationEmail({ ...update, mode: "all", analysis: null });
    expect(pending.subject).toBe("Nova atualização: Immich (v1.142.0 → v1.143.0)");
    expect(pending.html).toContain("Nova atualização");
    expect(pending.html).toContain("Nova atualização em Immich");
    expect(pending.html).toContain("ainda está em andamento");
    expect(pending.html).not.toContain("Correção de segurança nas notas");
    const ready = buildNotificationEmail({ ...update, mode: "all", analysis: breakingAnalysis });
    expect(ready.html).toContain("Renomeia variáveis do banco.");
    expect(ready.html).not.toContain("ainda está em andamento");
    expect(ready.html).not.toContain("DB_HOSTNAME was renamed");
  });

  test("escapes HTML everywhere, including subject values, title, summary and excerpt", () => {
    const mail = buildNotificationEmail({
      title: "<img src=x onerror=alert(1)>",
      from: "v1<script>",
      to: "v2&co",
      mode: "security",
      dashboardUrl: 'https://x.test/?a="b"',
      analysis: { verdict: "safe", summary: "<b>resumo</b>", excerpt: null, security: true, securityExcerpt: "<script>alert('x')</script>\nline 2" },
    });
    expect(mail.html).not.toContain("<img src=x");
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>resumo</b>");
    expect(mail.html).toContain("v2&amp;co");
    expect(mail.html).not.toContain("v2&co");
    expect(mail.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(mail.html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;<br>line 2");
    expect(mail.html).toContain("&lt;b&gt;resumo&lt;/b&gt;");
    expect(mail.html).toContain('href="https://x.test/?a=&quot;b&quot;"');
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });

  test("collapses whitespace in subject/header values and omits the button without a dashboard URL", () => {
    const mail = buildNotificationEmail({ ...update, title: "Immich\n Server", from: "v1\t.x", to: "v2  .y", mode: "all", analysis: null, dashboardUrl: "" });
    expect(mail.subject).toBe("Nova atualização: Immich Server (v1 .x → v2 .y)");
    expect(mail.html).not.toContain("Ver atualização no dashboard");
    expect(mail.text).not.toContain("Ver atualização no dashboard");
  });

  test("test e-mail is its own message and links to the dashboard when available", () => {
    const mail = buildTestEmail({ dashboardUrl: "https://updates.exemplo.com/" });
    expect(mail.subject).toBe("Teste de envio · Diun Dashboard");
    expect(mail.html).toContain("Teste de envio");
    expect(mail.html).toContain("Se você recebeu este e-mail");
    expect(mail.html).toContain("nenhum aviso de atualização foi disparado");
    expect(mail.html).toContain("https://updates.exemplo.com/");
    expect(mail.text).toContain("Este é um envio manual de teste");
    expect(buildTestEmail({ dashboardUrl: "" }).html).not.toContain("Abrir o dashboard");
  });

  test("uses the app icon in the header and falls back to the square without a dashboard URL", () => {
    const withUrl = buildTestEmail({ dashboardUrl: "https://updates.exemplo.com/" });
    expect(withUrl.html).toContain('src="https://updates.exemplo.com/apple-icon.png"');
    expect(withUrl.html).toContain('width="18" height="18" alt=""');
    expect(withUrl.html).not.toContain("background:#3b82f6");
    expect(buildNotificationEmail({ ...update, mode: "all", analysis: null }).html).toContain('src="https://updates.exemplo.com/apple-icon.png"');
    const without = buildTestEmail({ dashboardUrl: "" });
    expect(without.html).not.toContain("apple-icon.png");
    expect(without.html).toContain("background:#3b82f6");
  });

  test("escapeHtml covers the five HTML characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});

describe("dashboard URL", () => {
  test("prefers BETTER_AUTH_URL, falls back to https://DASHBOARD_HOST and validates the protocol", () => {
    delete process.env.BETTER_AUTH_URL;
    delete process.env.DASHBOARD_HOST;
    expect(dashboardUrl()).toBe("");
    process.env.DASHBOARD_HOST = "updates.exemplo.com";
    expect(dashboardUrl()).toBe("https://updates.exemplo.com/");
    process.env.BETTER_AUTH_URL = "http://localhost:3100";
    expect(dashboardUrl()).toBe("http://localhost:3100/");
    process.env.BETTER_AUTH_URL = "javascript:alert(1)";
    process.env.DASHBOARD_HOST = "https://updates.exemplo.com/";
    expect(dashboardUrl()).toBe("https://updates.exemplo.com/");
    process.env.BETTER_AUTH_URL = "not a url";
    delete process.env.DASHBOARD_HOST;
    expect(dashboardUrl()).toBe("");
  });
});

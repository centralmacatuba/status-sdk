import { describe, expect, it, vi } from "vitest";
import {
  fetchMonitorDocument,
  fetchMonitorServices,
  fetchUpptimeServices,
  filterServices,
  isMcraftUpptimeSite,
  isMonitorStatusDocument,
  overallServiceState,
  parseUpptimeHistory,
  parseUpptimeSites,
  type PublicServiceStatus,
} from "../src/index.js";

const NOW = Date.parse("2026-12-06T12:00:00.000Z");

describe("parseUpptimeSites", () => {
  it("descobre monitores da configuração e ignora entradas comentadas", () => {
    const sites = parseUpptimeSites(`owner: central-macatuba
repo: status
sites:
  - name: "Site principal"
    url: https://centralmacatuba.qzz.io
    slug: principal
  - name: "Novo serviço"
    url: https://novo.centralmacatuba.qzz.io
    slug: novo-servico
#  - name: "Monitor desativado"
#    url: https://off.example.test
#    slug: desativado
`);
    expect(sites.map((site) => site.id)).toEqual(["principal", "novo-servico"]);
    expect(sites[1]).toMatchObject({ name: "Novo serviço", url: "https://novo.centralmacatuba.qzz.io" });
  });

  it("não expõe nome de secret e separa monitores Mcraft", () => {
    const sites = parseUpptimeSites(`sites:
  - name: FTP web
    url: $FILEMANAGER_URL
    slug: ftpupload-web
  - name: Central Macatuba - Mcraft
    url: https://mcraft.centralmacatuba.qzz.io
    slug: mcraft
`);
    expect(sites[0]!.url).toBe("URL definida por secret no Upptime");
    expect(isMcraftUpptimeSite(sites[0]!)).toBe(false);
    expect(isMcraftUpptimeSite(sites[1]!)).toBe(true);
  });
});

describe("parseUpptimeHistory", () => {
  const site = { id: "example", name: "Example", url: "https://example.test" };

  it("interpreta histórico e expõe lastUpdated como stateSince, não como checagem", () => {
    const parsed = parseUpptimeHistory(
      "url: https://example.test\nstatus: up\ncode: 200\nresponseTime: 143\nlastUpdated: 2026-12-06T11:58:00.000Z\n",
      site, "test", NOW,
    );
    expect(parsed.state).toBe("operational");
    expect(parsed.stale).toBe(false);
    expect(parsed.responseTimeMs).toBe(143);
    expect(parsed.checkedAt).toBeNull();
    expect(parsed.stateSince).toBe("2026-12-06T11:58:00.000Z");
  });

  it("estado antigo sem mudança continua válido: lastUpdated é mudança, não checagem", () => {
    const parsed = parseUpptimeHistory(
      "status: up\nresponseTime: 100\nlastUpdated: 2026-11-06T10:00:00.000Z\n",
      site, "test", NOW,
    );
    expect(parsed.state).toBe("operational");
    expect(parsed.stale).toBe(false);
    expect(parsed.stateSince).toBe("2026-11-06T10:00:00.000Z");
  });

  it("histórico sem lastUpdated válido vira unknown/stale", () => {
    const parsed = parseUpptimeHistory("status: up\nresponseTime: 100\n", site, "test", NOW);
    expect(parsed.state).toBe("unknown");
    expect(parsed.stale).toBe(true);
    expect(parsed.reason).toContain("última mudança de estado");
  });

  it("marca amostra futura como unknown/stale", () => {
    const parsed = parseUpptimeHistory(
      "status: up\nlastUpdated: 2026-12-06T12:01:00.000Z\n",
      site, "test", NOW,
    );
    expect(parsed.state).toBe("unknown");
    expect(parsed.stale).toBe(true);
  });

  it("classifica indisponibilidade registrada como down e reconhece degraded/maintenance", () => {
    const down = parseUpptimeHistory(
      "status: down\nresponseTime: 0\nlastUpdated: 2026-12-06T11:59:00.000Z\n",
      site, "test", NOW,
    );
    expect(down.state).toBe("down");
    expect(down.stale).toBe(false);
    expect(parseUpptimeHistory(
      "status: degraded\nlastUpdated: 2026-12-06T11:59:00.000Z\n", site, "test", NOW,
    ).state).toBe("degraded");
    expect(parseUpptimeHistory(
      "status: maintenance\nlastUpdated: 2026-12-06T11:59:00.000Z\n", site, "test", NOW,
    ).state).toBe("maintenance");
    expect(parseUpptimeHistory(
      "status: estranho\nlastUpdated: 2026-12-06T11:59:00.000Z\n", site, "test", NOW,
    ).state).toBe("unknown");
  });
});

function textResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain" } });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const CORE_CONFIG = `sites:
  - name: Site principal
    url: https://centralmacatuba.qzz.io
    slug: principal
  - name: Central Macatuba - Mcraft
    url: https://mcraft.centralmacatuba.qzz.io
    slug: mcraft
`;

const HOST_CONFIG = `sites:
  - name: HOST
    url: https://host.centralmacatuba.qzz.io
    slug: host
`;

function upptimeFetch(calls: string[] = []): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("central-macatuba/status/HEAD/.upptimerc.yml")) return textResponse(CORE_CONFIG);
    if (url.endsWith("central-macatuba/status-host/HEAD/.upptimerc.yml")) return textResponse(HOST_CONFIG);
    if (url.includes("/history/principal.yml")) {
      return textResponse("status: up\nresponseTime: 120\nlastUpdated: 2026-12-06T11:59:00.000Z\n");
    }
    if (url.includes("/history/mcraft.yml")) {
      return textResponse("status: down\nresponseTime: 0\nlastUpdated: 2026-12-06T11:59:00.000Z\n");
    }
    if (url.includes("/history/host.yml")) return textResponse("não encontrado", 404);
    return textResponse("não encontrado", 404);
  }) as typeof fetch;
}

describe("fetchUpptimeServices", () => {
  it("grupo core exclui Mcraft e prefixa os ids", async () => {
    const services = await fetchUpptimeServices("core", { fetch: upptimeFetch(), now: NOW });
    expect(services.map((s) => s.id)).toEqual(["core:principal"]);
    expect(services[0]).toMatchObject({ state: "operational", stale: false, source: "Central Macatuba Status" });
  });

  it("grupo mcraft traz só os monitores Mcraft", async () => {
    const services = await fetchUpptimeServices("mcraft", { fetch: upptimeFetch(), now: NOW });
    expect(services.map((s) => s.id)).toEqual(["core:mcraft"]);
    expect(services[0]!.state).toBe("down");
  });

  it("grupo all junta core e host; falha de histórico vira unknown/stale sem rejeitar", async () => {
    const services = await fetchUpptimeServices("all", { fetch: upptimeFetch(), now: NOW });
    expect(services.map((s) => s.id)).toEqual(["core:principal", "core:mcraft", "host:host"]);
    expect(services[2]).toMatchObject({ state: "unknown", stale: true, source: "HOST Status" });
    expect(services[2]!.reason).toContain("404");
  });

  it("configuração indisponível vira um item unknown/stale", async () => {
    const failing = vi.fn(async () => textResponse("erro", 500)) as unknown as typeof fetch;
    const services = await fetchUpptimeServices("host", { fetch: failing, now: NOW });
    expect(services).toHaveLength(1);
    expect(services[0]).toMatchObject({ id: "host:upptime-config", state: "unknown", stale: true });
  });

  it("respeita o sinal de cancelamento do chamador", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal?.aborted) throw new DOMException("aborted", "AbortError");
      return textResponse(CORE_CONFIG);
    }) as unknown as typeof fetch;
    const services = await fetchUpptimeServices("core", {
      fetch: fetchImpl, now: NOW, signal: controller.signal,
    });
    expect(services[0]).toMatchObject({ state: "unknown", stale: true });
  });
});

const MONITOR_DOC = {
  schemaVersion: 1,
  generatedAt: "2026-12-06T11:59:00.000Z",
  overallStatus: "degraded",
  services: [
    {
      id: "mcraft-p2p", name: "Mcraft P2P", status: "operational",
      lastCheckedAt: "2026-12-06T11:59:00.000Z", latencyMs: 20,
      uptime: { "24h": { uptime: 99.5, checks: 100, successfulChecks: 99, failedChecks: 1 } },
    },
    {
      id: "eaglercraft-relay", name: "Eaglercraft Relay", status: "operational",
      lastCheckedAt: "2026-12-06T10:00:00.000Z", latencyMs: 30,
    },
  ],
};

describe("WebSocket Monitor", () => {
  it("rejeita documentos malformados no type guard", () => {
    expect(isMonitorStatusDocument(MONITOR_DOC)).toBe(true);
    expect(isMonitorStatusDocument({ ...MONITOR_DOC, services: [] })).toBe(false);
    expect(isMonitorStatusDocument({ ...MONITOR_DOC, services: [null] })).toBe(false);
    expect(isMonitorStatusDocument({
      ...MONITOR_DOC, services: [{ ...MONITOR_DOC.services[0]!, id: "" }],
    })).toBe(false);
    expect(isMonitorStatusDocument({
      ...MONITOR_DOC, services: [MONITOR_DOC.services[0]!, MONITOR_DOC.services[0]!],
    })).toBe(false);
  });

  it("normaliza serviços e marca amostra velha como unknown/stale", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(MONITOR_DOC)) as unknown as typeof fetch;
    const services = await fetchMonitorServices({ fetch: fetchImpl, now: NOW });
    expect(services[0]).toMatchObject({
      id: "mcraft-p2p", state: "operational", stale: false,
      responseTimeMs: 20, uptimePercent: 99.5, source: "WebSocket Monitor",
    });
    expect(services[1]).toMatchObject({ id: "eaglercraft-relay", state: "unknown", stale: true });
  });

  it("aceita serviço disabled do monitor sem marcar stale", async () => {
    const document = {
      ...MONITOR_DOC,
      services: [
        ...MONITOR_DOC.services,
        {
          id: "minecraft-paper", name: "Minecraft Java (Paper)", status: "disabled",
          statusReason: "disabled", lastCheckedAt: null, latencyMs: null, staleAfterMs: 900_000,
        },
      ],
    };
    expect(isMonitorStatusDocument(document)).toBe(true);
    const fetchImpl = vi.fn(async () => jsonResponse(document)) as unknown as typeof fetch;
    const services = await fetchMonitorServices({ fetch: fetchImpl, now: NOW });
    expect(services[2]).toMatchObject({ id: "minecraft-paper", state: "disabled", stale: false });
    expect(overallServiceState([services[0]!, services[2]!])).toBe("operational");
    expect(overallServiceState([services[2]!])).toBe("disabled");
  });

  it("segue redirecionamento HTTPS da réplica do monitor", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("https://central-macatuba.github.io")) {
        return new Response(null, {
          status: 301,
          headers: { location: "https://websocket.centralmacatuba.qzz.io/data/status.json" },
        });
      }
      return jsonResponse(MONITOR_DOC);
    }) as unknown as typeof fetch;
    const document = await fetchMonitorDocument("status", undefined, {
      fetch: fetchImpl, now: NOW,
      monitorBaseUrls: ["https://central-macatuba.github.io/websocket-monitor/data"],
    });
    expect(document).toMatchObject({ schemaVersion: 1 });
    expect(calls).toEqual([
      "https://central-macatuba.github.io/websocket-monitor/data/status.json",
      "https://websocket.centralmacatuba.qzz.io/data/status.json",
    ]);
  });

  it("tenta a réplica quando a base principal falha", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith("https://websocket.centralmacatuba.qzz.io")) return jsonResponse({}, 503);
      return jsonResponse(MONITOR_DOC);
    }) as unknown as typeof fetch;
    const document = await fetchMonitorDocument("status", undefined, { fetch: fetchImpl, now: NOW });
    expect(document).toMatchObject({ schemaVersion: 1 });
    expect(calls).toHaveLength(2);
  });

  it("rejeita quando nenhuma base publica documento válido", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ schemaVersion: 2 })) as unknown as typeof fetch;
    await expect(fetchMonitorServices({ fetch: fetchImpl, now: NOW }))
      .rejects.toThrow("ainda não publicou dados públicos válidos");
  });

  it("aceita base customizada HTTPS e rejeita base não-HTTPS", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return jsonResponse(MONITOR_DOC);
    }) as unknown as typeof fetch;
    await fetchMonitorServices({
      fetch: fetchImpl, now: NOW, monitorBaseUrls: ["https://monitor.example.test/data/"],
    });
    expect(calls).toEqual(["https://monitor.example.test/data/status.json"]);
    await expect(fetchMonitorServices({
      fetch: fetchImpl, now: NOW, monitorBaseUrls: ["http://monitor.example.test/data"],
    })).rejects.toThrow(TypeError);
  });
});

describe("agregação", () => {
  const services: PublicServiceStatus[] = [
    {
      id: "community-service", name: "Fórum", state: "operational",
      url: "https://example.test", source: "test", checkedAt: null, stateSince: null, responseTimeMs: null, stale: false,
    },
    {
      id: "mcraft-p2p", name: "Mcraft P2P", state: "down",
      url: "wss://example.test", source: "test", checkedAt: null, stateSince: null, responseTimeMs: null, stale: false,
    },
  ];

  it("prioriza indisponibilidade no estado geral", () => {
    expect(overallServiceState(services)).toBe("down");
    expect(overallServiceState([services[0]!])).toBe("operational");
    expect(overallServiceState([])).toBe("unknown");
  });

  it("filtra sem sensibilidade a acentos", () => {
    expect(filterServices(services, "forum")).toHaveLength(1);
    expect(filterServices(services, "mcraft")).toHaveLength(1);
  });
});

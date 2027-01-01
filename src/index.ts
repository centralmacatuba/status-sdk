/**
 * @centralmacatuba/status
 *
 * Leitura e agregação do estado público dos serviços da Central Macatuba a
 * partir das fontes já publicadas: Upptime (`central-macatuba/status` e
 * `central-macatuba/status-host`) e WebSocket Monitor. A SDK não sonda os
 * serviços diretamente; dado ausente ou inválido é reportado como
 * `unknown` (com `stale: true`), nunca como indisponibilidade.
 *
 * Semântica de frescor por fonte: o WebSocket Monitor publica o instante de
 * cada checagem (`checkedAt`) e a validade da amostra (`staleAfterMs`), então
 * amostra velha vira `unknown`/`stale`. O Upptime só commita o histórico
 * quando o estado muda: o `lastUpdated` dele é desde quando o serviço está
 * neste estado (`stateSince`), não a última checagem — idade, sozinha, não
 * torna um estado do Upptime desatualizado.
 */

export type ServiceState = "operational" | "degraded" | "down" | "maintenance" | "unknown" | "disabled";

export interface PublicServiceStatus {
  id: string;
  name: string;
  state: ServiceState;
  url: string;
  source: string;
  /** Instante da última checagem, quando a fonte o publica (WebSocket Monitor); `null` no Upptime. */
  checkedAt: string | null;
  /** Desde quando o serviço está neste estado, quando a fonte o publica (Upptime); `null` no monitor. */
  stateSince: string | null;
  responseTimeMs: number | null;
  /** `true` quando a amostra está ausente/inválida ou, em fonte com checagem datada, velha demais. */
  stale: boolean;
  uptimePercent?: number | null;
  reason?: string;
}

export interface UpptimeSite {
  id: string;
  name: string;
  url: string;
}

export type StatusGroup = "core" | "host" | "mcraft" | "all";

export interface StatusFetchOptions {
  /** Implementação de `fetch` a usar (padrão: o `fetch` global). */
  fetch?: typeof fetch;
  /** Sinal de cancelamento do chamador, combinado com o timeout. */
  signal?: AbortSignal;
  /** Timeout por requisição em milissegundos (padrão: 10_000). */
  timeoutMs?: number;
  /** Relógio de referência em milissegundos desde a epoch (padrão: `Date.now()`). */
  now?: number;
}

export interface MonitorFetchOptions extends StatusFetchOptions {
  /**
   * Bases HTTPS do WebSocket Monitor, tentadas em ordem
   * (padrão: produção e réplica do GitHub Pages).
   */
  monitorBaseUrls?: string[];
}

const RAW_BASE = "https://raw.githubusercontent.com";
const UPPTIME_REPOSITORIES = {
  core: "central-macatuba/status",
  host: "central-macatuba/status-host",
} as const;
const DEFAULT_MONITOR_BASE_URLS = [
  "https://websocket.centralmacatuba.qzz.io/data",
  "https://central-macatuba.github.io/websocket-monitor/data",
];
const DEFAULT_TIMEOUT_MS = 10_000;
const STALE_AFTER_MS = 45 * 60_000;

function scalar(document: string, key: string): string | undefined {
  const prefix = `${key}:`;
  for (const line of document.split(/\r?\n/)) {
    if (!line.startsWith(prefix)) continue;
    return line.slice(prefix.length).trim().replace(/^["']|["']$/g, "");
  }
  return undefined;
}

function yamlScalar(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed) as string; } catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1).replace(/''/g, "'");
  return trimmed.replace(/\s+#.*$/, "").trim();
}

/** Lê apenas as entradas ativas da lista `sites` de topo de um `.upptimerc.yml`. */
export function parseUpptimeSites(document: string): UpptimeSite[] {
  const sites: UpptimeSite[] = [];
  let inSites = false;
  let current: { name?: string; slug?: string; url?: string } | undefined;

  const saveCurrent = () => {
    if (!current?.name || !current.url) return;
    const generatedSlug = current.name.toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const id = current.slug || generatedSlug;
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(id)) return;
    sites.push({
      id,
      name: current.name,
      // Não expor o nome da secret usada para injetar uma URL privada.
      url: current.url.startsWith("$") ? "URL definida por secret no Upptime" : current.url,
    });
  };

  for (const line of document.split(/\r?\n/)) {
    if (!inSites) {
      if (/^sites:\s*(?:#.*)?$/.test(line)) inSites = true;
      continue;
    }
    if (/^\S/.test(line) && line.trim() && !line.startsWith("#")) break;
    if (/^\s{2}-\s+name:\s*/.test(line)) {
      saveCurrent();
      current = { name: yamlScalar(line.replace(/^\s{2}-\s+name:\s*/, "")) };
      continue;
    }
    if (!current) continue;
    const field = line.match(/^\s{4}(slug|url):\s*(.*?)\s*$/);
    if (field) current[field[1] as "slug" | "url"] = yamlScalar(field[2] ?? "");
  }
  saveCurrent();
  return sites;
}

/** Indica se um monitor do Upptime pertence ao grupo Mcraft. */
export function isMcraftUpptimeSite(site: UpptimeSite): boolean {
  return /mcraft/i.test(`${site.id} ${site.name} ${site.url}`);
}

/**
 * Interpreta um `history/<slug>.yml` do Upptime. O `lastUpdated` é a última
 * mudança de estado (`stateSince`), não a última checagem: um `up` antigo
 * significa "operacional desde então, sem mudança registrada", e não vira
 * `unknown` só pela idade. Só timestamp ausente/inválido/futuro ou status
 * não reconhecido vira `unknown` com `stale: true`. Se o workflow do Upptime
 * parar, o estado congela — a vivacidade da fonte não é provada por este
 * arquivo e deve ser conferida à parte (resumo/gráficos diários, Actions).
 */
export function parseUpptimeHistory(
  document: string,
  site: UpptimeSite,
  source: string,
  now = Date.now(),
): PublicServiceStatus {
  const rawStatus = scalar(document, "status");
  const stateSince = scalar(document, "lastUpdated") ?? null;
  const timestamp = stateSince ? Date.parse(stateSince) : Number.NaN;
  const responseTime = Number(scalar(document, "responseTime"));
  const stale = !Number.isFinite(timestamp) || timestamp > now;
  const recognized: ServiceState | undefined =
    rawStatus === "up" ? "operational"
    : rawStatus === "down" ? "down"
    : rawStatus === "degraded" ? "degraded"
    : rawStatus === "maintenance" ? "maintenance"
    : undefined;
  const state: ServiceState = stale || !recognized ? "unknown" : recognized;
  return {
    id: site.id,
    name: site.name,
    state,
    url: site.url,
    source,
    checkedAt: null,
    stateSince: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : stateSince,
    responseTimeMs: Number.isFinite(responseTime) && responseTime >= 0 ? responseTime : null,
    stale,
    ...(state === "unknown"
      ? { reason: recognized ? "histórico sem instante válido da última mudança de estado" : "status não reconhecido" }
      : {}),
  };
}

async function fetchWithOptions(
  url: string,
  init: { headers: Record<string, string> },
  options: StatusFetchOptions,
  followHttpsRedirects = false,
): Promise<Response> {
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const signals: AbortSignal[] = [AbortSignal.timeout(timeoutMs)];
  if (options.signal) signals.push(options.signal);
  const onAbort = () => controller.abort();
  for (const signal of signals) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    let current = url;
    for (let redirects = 0; ; redirects++) {
      const response = await fetchImpl(current, { ...init, redirect: "manual", signal: controller.signal });
      const location = response.headers.get("location");
      if (!followHttpsRedirects || ![301, 302, 303, 307, 308].includes(response.status) || !location) {
        return response;
      }
      if (redirects >= 3) throw new Error("redirecionamentos demais");
      const next = new URL(location, current);
      if (next.protocol !== "https:") throw new Error("redirecionamento para fora de HTTPS");
      current = next.toString();
    }
  } finally {
    for (const signal of signals) signal.removeEventListener("abort", onAbort);
  }
}

async function fetchText(url: string, options: StatusFetchOptions): Promise<string> {
  const response = await fetchWithOptions(
    url,
    { headers: { accept: "text/plain, application/json" } },
    options,
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

function sourceName(repository: string): string {
  return repository === UPPTIME_REPOSITORIES.core ? "Central Macatuba Status" : "HOST Status";
}

async function fetchUpptimeSite(
  repository: string,
  site: UpptimeSite,
  options: StatusFetchOptions,
): Promise<PublicServiceStatus> {
  const source = sourceName(repository);
  try {
    const document = await fetchText(`${RAW_BASE}/${repository}/HEAD/history/${site.id}.yml`, options);
    return parseUpptimeHistory(document, site, source, options.now ?? Date.now());
  } catch (error) {
    return {
      id: site.id, name: site.name, state: "unknown", url: site.url, source,
      checkedAt: null, stateSince: null, responseTimeMs: null, stale: true,
      reason: error instanceof Error ? error.message : "não foi possível consultar o histórico",
    };
  }
}

async function fetchUpptimeRepository(
  repository: string,
  includeSite: (site: UpptimeSite) => boolean,
  options: StatusFetchOptions,
): Promise<PublicServiceStatus[]> {
  const source = sourceName(repository);
  const prefix = repository === UPPTIME_REPOSITORIES.core ? "core" : "host";
  try {
    const config = await fetchText(`${RAW_BASE}/${repository}/HEAD/.upptimerc.yml`, options);
    const sites = parseUpptimeSites(config).filter(includeSite);
    if (!sites.length) {
      return [{
        id: `${prefix}:upptime-config`, name: "Nenhum monitor encontrado na configuração Upptime",
        state: "unknown", url: `https://github.com/${repository}`, source,
        checkedAt: null, stateSince: null, responseTimeMs: null, stale: true,
        reason: "a lista sites do .upptimerc.yml está vazia ou não pôde ser interpretada",
      }];
    }
    const results = await Promise.all(sites.map((site) => fetchUpptimeSite(repository, site, options)));
    return results.map((service) => ({ ...service, id: `${prefix}:${service.id}` }));
  } catch (error) {
    return [{
      id: `${prefix}:upptime-config`, name: "Configuração Upptime indisponível",
      state: "unknown", url: `https://github.com/${repository}`, source,
      checkedAt: null, stateSince: null, responseTimeMs: null, stale: true,
      reason: error instanceof Error ? error.message : "não foi possível consultar .upptimerc.yml",
    }];
  }
}

/**
 * Consulta os monitores do Upptime do grupo pedido: `core` (gerais, sem
 * Mcraft), `host`, `mcraft` ou `all`. Falhas de leitura viram itens
 * `unknown`/`stale`, sem rejeitar a promessa.
 */
export async function fetchUpptimeServices(
  group: StatusGroup,
  options: StatusFetchOptions = {},
): Promise<PublicServiceStatus[]> {
  const tasks: Array<Promise<PublicServiceStatus[]>> = [];
  if (group === "core" || group === "all") {
    tasks.push(fetchUpptimeRepository(
      UPPTIME_REPOSITORIES.core,
      (site) => group === "all" || !isMcraftUpptimeSite(site),
      options,
    ));
  }
  if (group === "host" || group === "all") {
    tasks.push(fetchUpptimeRepository(UPPTIME_REPOSITORIES.host, () => true, options));
  }
  if (group === "mcraft") {
    tasks.push(fetchUpptimeRepository(UPPTIME_REPOSITORIES.core, isMcraftUpptimeSite, options));
  }
  return (await Promise.all(tasks)).flat();
}

const MONITOR_DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;

async function readMonitorJson(response: Response): Promise<unknown> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MONITOR_DOCUMENT_MAX_BYTES) {
    throw new Error("documento excede o limite de 2 MiB");
  }
  if (!response.body) throw new Error("resposta sem corpo");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MONITOR_DOCUMENT_MAX_BYTES) {
        await reader.cancel();
        throw new Error("documento excede o limite de 2 MiB");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)) as unknown; }
  catch { throw new Error("JSON inválido"); }
}

function monitorBaseUrls(options: MonitorFetchOptions): string[] {
  const bases = options.monitorBaseUrls ?? DEFAULT_MONITOR_BASE_URLS;
  return bases.map((base) => {
    let url: URL;
    try { url = new URL(base); } catch { throw new TypeError(`monitorBaseUrls inválida: ${base}`); }
    if (url.protocol !== "https:") throw new TypeError(`monitorBaseUrls deve usar https: ${base}`);
    return base.replace(/\/+$/, "");
  });
}

/**
 * Busca um documento público do WebSocket Monitor (`status`, `history` ou
 * `incidents`), validando o schema básico e tentando a réplica em caso de
 * falha. Rejeita se nenhuma base publicar um documento válido.
 */
export async function fetchMonitorDocument<T>(
  name: "status" | "history" | "incidents",
  validate?: (document: unknown) => boolean,
  options: MonitorFetchOptions = {},
): Promise<T> {
  const defaultValidate = (document: unknown): boolean => {
    if (!document || typeof document !== "object" || Array.isArray(document)) return false;
    const value = document as Record<string, unknown>;
    if (typeof value.generatedAt !== "string" || !Number.isFinite(Date.parse(value.generatedAt))) return false;
    if (name === "status") return isMonitorStatusDocument(document);
    if (name === "history") {
      return Boolean(value.services) && typeof value.services === "object" && !Array.isArray(value.services) &&
        Object.values(value.services as Record<string, unknown>).every((samples) =>
          Array.isArray(samples) && samples.every((sample) => Array.isArray(sample) && sample.length === 2 &&
            typeof sample[0] === "number" && Number.isSafeInteger(sample[0]) && Number.isFinite(new Date(sample[0]).getTime()) &&
            typeof sample[1] === "number" && Number.isFinite(sample[1])),
        );
    }
    return Array.isArray(value.incidents) && value.incidents.every((incident) =>
      Boolean(incident) && typeof incident === "object" && !Array.isArray(incident),
    );
  };
  let lastError: unknown;
  for (const base of monitorBaseUrls(options)) {
    try {
      const response = await fetchWithOptions(
        `${base}/${name}.json`,
        { headers: { accept: "application/json" } },
        options,
        true,
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const document = await readMonitorJson(response);
      if (!defaultValidate(document) || (validate && !validate(document))) {
        throw new Error("documento desatualizado ou incompatível com o schema");
      }
      return document as T;
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`WebSocket Monitor ainda não publicou dados públicos válidos (${lastError instanceof Error ? lastError.message : "sem resposta"}).`);
}

export interface MonitorService {
  id: string;
  name: string;
  status: ServiceState;
  statusReason?: string | null;
  lastCheckedAt: string | null;
  latencyMs: number | null;
  uptime?: Record<string, { uptime: number | null; checks: number; successfulChecks: number; failedChecks: number }>;
  staleAfterMs?: number;
}

export interface MonitorStatusDocument {
  schemaVersion: number;
  services: MonitorService[];
  generatedAt: string;
  overallStatus: string;
}

/** Type guard do documento `status.json` (schemaVersion 1) do WebSocket Monitor. */
export function isMonitorStatusDocument(value: unknown): value is MonitorStatusDocument {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const document = value as Record<string, unknown>;
  const ids = new Set<string>();
  return document.schemaVersion === 1 && typeof document.generatedAt === "string" &&
    Number.isFinite(Date.parse(document.generatedAt)) && typeof document.overallStatus === "string" &&
    ["operational", "degraded", "down", "maintenance", "unknown"].includes(document.overallStatus) &&
    Array.isArray(document.services) && document.services.length > 0 && document.services.every((service) => {
      if (!service || typeof service !== "object" || Array.isArray(service)) return false;
      const item = service as Record<string, unknown>;
      if (typeof item.id !== "string" || !item.id.trim() || ids.has(item.id) ||
          typeof item.name !== "string" || !item.name.trim() ||
          (item.staleAfterMs !== undefined && (typeof item.staleAfterMs !== "number" ||
            !Number.isFinite(item.staleAfterMs) || item.staleAfterMs <= 0 || item.staleAfterMs > 24 * 60 * 60_000)) ||
          !["operational", "degraded", "down", "maintenance", "unknown", "disabled"].includes(String(item.status)) ||
          !(item.lastCheckedAt === null || (typeof item.lastCheckedAt === "string" && Number.isFinite(Date.parse(item.lastCheckedAt)))) ||
          !(item.latencyMs === null || (typeof item.latencyMs === "number" && Number.isFinite(item.latencyMs) && item.latencyMs >= 0))) return false;
      ids.add(item.id);
      return true;
    });
}

/**
 * Consulta os serviços do WebSocket Monitor já normalizados. Amostra velha
 * demais (padrão 45 minutos, ou `staleAfterMs` do serviço) vira `unknown`
 * com `stale: true`. Rejeita se o monitor não publicar documento válido.
 */
export async function fetchMonitorServices(
  options: MonitorFetchOptions = {},
): Promise<PublicServiceStatus[]> {
  const now = options.now ?? Date.now();
  const document = await fetchMonitorDocument<MonitorStatusDocument>("status", isMonitorStatusDocument, options);
  return document.services.map((service) => {
    const checked = service.lastCheckedAt ? Date.parse(service.lastCheckedAt) : Number.NaN;
    const uptime24h = service.uptime?.["24h"];
    const staleAfterMs = Math.min(service.staleAfterMs ?? STALE_AFTER_MS, 24 * 60 * 60_000);
    const disabled = service.status === "disabled";
    const stale = !disabled && (!Number.isFinite(checked) || checked > now || now - checked > staleAfterMs);
    const state: ServiceState = disabled ? "disabled" : stale ? "unknown" : service.status;
    return {
      id: service.id, name: service.name, state,
      url: "https://websocket.centralmacatuba.qzz.io",
      source: "WebSocket Monitor",
      checkedAt: Number.isFinite(checked) ? new Date(checked).toISOString() : null,
      stateSince: null,
      responseTimeMs: service.latencyMs,
      stale,
      ...(uptime24h?.uptime !== undefined ? { uptimePercent: uptime24h.uptime } : {}),
      ...(disabled ? { reason: "monitor desativado" } : stale ? { reason: "amostra de protocolo desatualizada" } : {}),
    };
  });
}

/** Estado geral: o pior estado presente, na ordem down > degraded > unknown > maintenance > operational > disabled. */
export function overallServiceState(services: PublicServiceStatus[]): ServiceState {
  const priority: ServiceState[] = ["down", "degraded", "unknown", "maintenance", "operational", "disabled"];
  return priority.find((state) => services.some((service) => service.state === state)) ?? "unknown";
}

/** Filtra serviços por texto em id/nome/url, sem sensibilidade a acentos ou caixa. */
export function filterServices(services: PublicServiceStatus[], query: string): PublicServiceStatus[] {
  const normalized = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return services.filter((service) => `${service.id} ${service.name} ${service.url}`
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(normalized));
}

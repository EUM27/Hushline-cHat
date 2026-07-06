// ──────────────────────────────────────────────
// Redis Session Store (Upstash REST 호환)
// ──────────────────────────────────────────────
// Vercel 서버리스처럼 인스턴스 간 메모리가 공유되지 않는 환경에서
// 세션을 유지하기 위한 스토어. Upstash Redis REST API(또는 호환
// 엔드포인트)를 일반 fetch로 호출하므로 Node/Edge 어디서든 돌고
// 추가 의존성이 없다.
// ──────────────────────────────────────────────

import type { ChatMessage, SessionState, SessionStateV2 } from "@hushline/shared";
import { createInitialSessionState, type CreateSessionOptions } from "../engine/turn-engine";
import type { SessionStore, SessionStoreV2 } from "./types";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface RedisStoreConfig {
  /** Upstash REST 엔드포인트 (예: https://xxx.upstash.io) */
  url: string;
  /** Upstash REST 토큰 */
  token: string;
  /** 키 프리픽스. 기본값 "hushline" */
  keyPrefix?: string;
  /** 세션 만료(초). 기본 30일, 0이면 만료 없음 */
  ttlSeconds?: number;
  /** 테스트용 fetch 주입 지점 */
  fetchImpl?: FetchLike;
}

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 30;

/**
 * HUSHLINE_REDIS_REST_URL/TOKEN 또는 Upstash·Vercel KV 통합이
 * 주입하는 표준 환경변수에서 설정을 읽는다. 미설정이면 null.
 */
export function resolveRedisConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): RedisStoreConfig | null {
  const url =
    env.HUSHLINE_REDIS_REST_URL ?? env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token =
    env.HUSHLINE_REDIS_REST_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  if (!url || !token) {
    return null;
  }

  const ttlRaw = env.HUSHLINE_SESSION_TTL_SECONDS;
  const ttlParsed = ttlRaw === undefined ? NaN : Number(ttlRaw);
  return {
    url,
    token,
    ...(Number.isFinite(ttlParsed) && ttlParsed >= 0 ? { ttlSeconds: ttlParsed } : {}),
  };
}

interface RedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
}

function createRedisClient(config: RedisStoreConfig): RedisClient {
  const endpoint = config.url.replace(/\/+$/u, "");
  const doFetch: FetchLike = config.fetchImpl ?? fetch;
  const ttlSeconds = config.ttlSeconds ?? DEFAULT_TTL_SECONDS;

  const command = async (parts: string[]): Promise<unknown> => {
    const response = await doFetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(parts),
    });
    if (!response.ok) {
      throw new Error(`Redis request failed with status ${response.status}`);
    }
    const payload = (await response.json()) as { result?: unknown; error?: string };
    if (payload.error) {
      throw new Error(`Redis command failed: ${payload.error}`);
    }
    return payload.result ?? null;
  };

  return {
    async get(key) {
      const result = await command(["GET", key]);
      return typeof result === "string" ? result : null;
    },
    async set(key, value) {
      const parts =
        ttlSeconds > 0 ? ["SET", key, value, "EX", String(ttlSeconds)] : ["SET", key, value];
      await command(parts);
    },
    async del(key) {
      await command(["DEL", key]);
    },
  };
}

export function createRedisStore(config: RedisStoreConfig): SessionStore {
  const client = createRedisClient(config);
  const prefix = config.keyPrefix ?? "hushline";
  const keyOf = (id: string) => `${prefix}:v1:session:${id}`;

  const readSession = async (id: string): Promise<SessionState | null> => {
    const raw = await client.get(keyOf(id));
    return raw ? (JSON.parse(raw) as SessionState) : null;
  };

  const writeSession = (session: SessionState) =>
    client.set(keyOf(session.id), JSON.stringify(session));

  return {
    async createSession(options?: CreateSessionOptions) {
      const session = createInitialSessionState(crypto.randomUUID(), options);
      await writeSession(session);
      return session;
    },

    getSession(id: string) {
      return readSession(id);
    },

    async saveSession(session: SessionState) {
      await writeSession(session);
    },

    async appendMessage(sessionId: string, message: ChatMessage) {
      const session = await readSession(sessionId);
      if (!session) {
        return null;
      }
      const nextSession = {
        ...session,
        messages: [...session.messages, message],
        updatedAt: new Date().toISOString(),
      };
      await writeSession(nextSession);
      return nextSession;
    },
  };
}

export function createRedisStoreV2(config: RedisStoreConfig): SessionStoreV2 {
  const client = createRedisClient(config);
  const prefix = config.keyPrefix ?? "hushline";
  const keyOf = (id: string) => `${prefix}:v2:session:${id}`;

  return {
    async getSession(id: string) {
      const raw = await client.get(keyOf(id));
      return raw ? (JSON.parse(raw) as SessionStateV2) : null;
    },

    async saveSession(session: SessionStateV2) {
      await client.set(keyOf(session.id), JSON.stringify(session));
    },

    async deleteSession(id: string) {
      await client.del(keyOf(id));
    },
  };
}

import { describe, expect, test } from "bun:test";
import type { ChatMessage, SessionStateV2 } from "@hushline/shared";
import {
  createRedisStore,
  createRedisStoreV2,
  resolveRedisConfigFromEnv,
  type FetchLike,
} from "../redis-store";

// Upstash REST 프로토콜(["SET", key, value, ...] JSON body)을 흉내내는 가짜 서버
function createFakeUpstash() {
  const data = new Map<string, string>();
  const commands: string[][] = [];

  const fetchImpl: FetchLike = async (_input, init) => {
    const parts = JSON.parse(String(init?.body)) as string[];
    commands.push(parts);
    const [op, key, value] = parts;

    let result: unknown = null;
    switch (op) {
      case "GET":
        result = data.get(key!) ?? null;
        break;
      case "SET":
        data.set(key!, value!);
        result = "OK";
        break;
      case "DEL":
        result = data.delete(key!) ? 1 : 0;
        break;
      default:
        return new Response(JSON.stringify({ error: `unknown command ${op}` }), { status: 400 });
    }
    return new Response(JSON.stringify({ result }), { status: 200 });
  };

  return { data, commands, fetchImpl };
}

const config = (fetchImpl: FetchLike) => ({
  url: "https://fake.upstash.io",
  token: "test-token",
  fetchImpl,
});

describe("createRedisStore (v1)", () => {
  test("createSession → getSession 라운드트립", async () => {
    const fake = createFakeUpstash();
    const store = createRedisStore(config(fake.fetchImpl));

    const created = await store.createSession();
    const loaded = await store.getSession(created.id);

    expect(loaded).not.toBeNull();
    expect(loaded!.id).toBe(created.id);
    expect(loaded!.messages.length).toBe(created.messages.length);
  });

  test("appendMessage는 저장된 세션에 메시지를 추가한다", async () => {
    const fake = createFakeUpstash();
    const store = createRedisStore(config(fake.fetchImpl));

    const created = await store.createSession();
    const message: ChatMessage = {
      id: "m1",
      sessionId: created.id,
      role: "user",
      content: "안녕",
      createdAt: new Date().toISOString(),
    };
    const next = await store.appendMessage(created.id, message);

    expect(next).not.toBeNull();
    expect(next!.messages.at(-1)?.content).toBe("안녕");

    const reloaded = await store.getSession(created.id);
    expect(reloaded!.messages.at(-1)?.id).toBe("m1");
  });

  test("없는 세션은 null을 반환한다", async () => {
    const fake = createFakeUpstash();
    const store = createRedisStore(config(fake.fetchImpl));

    expect(await store.getSession("missing")).toBeNull();
    expect(await store.appendMessage("missing", {} as ChatMessage)).toBeNull();
  });

  test("SET에 TTL(EX)이 포함된다", async () => {
    const fake = createFakeUpstash();
    const store = createRedisStore({ ...config(fake.fetchImpl), ttlSeconds: 60 });

    await store.createSession();
    const setCommand = fake.commands.find((parts) => parts[0] === "SET");
    expect(setCommand).toContain("EX");
    expect(setCommand).toContain("60");
  });
});

describe("createRedisStoreV2", () => {
  const sampleSession = {
    id: "s2",
    scenarioPackId: "pack-1",
    messages: [],
  } as unknown as SessionStateV2;

  test("saveSession → getSession → deleteSession 라운드트립", async () => {
    const fake = createFakeUpstash();
    const store = createRedisStoreV2(config(fake.fetchImpl));

    await store.saveSession(sampleSession);
    const loaded = await store.getSession("s2");
    expect(loaded).not.toBeNull();
    expect(loaded!.scenarioPackId).toBe("pack-1");

    await store.deleteSession("s2");
    expect(await store.getSession("s2")).toBeNull();
  });

  test("v1과 v2 키가 충돌하지 않는다", async () => {
    const fake = createFakeUpstash();
    const storeV2 = createRedisStoreV2(config(fake.fetchImpl));

    await storeV2.saveSession(sampleSession);
    const keys = [...fake.data.keys()];
    expect(keys).toEqual(["hushline:v2:session:s2"]);
  });

  test("Redis 오류 응답이면 예외를 던진다", async () => {
    const failingFetch: FetchLike = async () =>
      new Response(JSON.stringify({ error: "WRONGPASS" }), { status: 200 });
    const store = createRedisStoreV2(config(failingFetch));

    expect(store.getSession("s2")).rejects.toThrow("WRONGPASS");
  });
});

describe("resolveRedisConfigFromEnv", () => {
  test("HUSHLINE_ 변수를 우선 사용한다", () => {
    const resolved = resolveRedisConfigFromEnv({
      HUSHLINE_REDIS_REST_URL: "https://a.example",
      HUSHLINE_REDIS_REST_TOKEN: "t1",
      UPSTASH_REDIS_REST_URL: "https://b.example",
      UPSTASH_REDIS_REST_TOKEN: "t2",
    });
    expect(resolved?.url).toBe("https://a.example");
    expect(resolved?.token).toBe("t1");
  });

  test("Upstash/Vercel KV 표준 변수도 지원한다", () => {
    expect(
      resolveRedisConfigFromEnv({
        UPSTASH_REDIS_REST_URL: "https://b.example",
        UPSTASH_REDIS_REST_TOKEN: "t2",
      })?.token,
    ).toBe("t2");
    expect(
      resolveRedisConfigFromEnv({
        KV_REST_API_URL: "https://c.example",
        KV_REST_API_TOKEN: "t3",
      })?.url,
    ).toBe("https://c.example");
  });

  test("미설정이면 null, TTL 환경변수를 파싱한다", () => {
    expect(resolveRedisConfigFromEnv({})).toBeNull();
    const resolved = resolveRedisConfigFromEnv({
      HUSHLINE_REDIS_REST_URL: "https://a.example",
      HUSHLINE_REDIS_REST_TOKEN: "t1",
      HUSHLINE_SESSION_TTL_SECONDS: "3600",
    });
    expect(resolved?.ttlSeconds).toBe(3600);
  });
});

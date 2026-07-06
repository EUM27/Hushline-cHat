import { createApp } from "./app";
import { createAppV2 } from "./app-v2";
import { createMemoryStore, createMemoryStoreV2 } from "./store/memory-store";
import { createRedisStore, createRedisStoreV2, resolveRedisConfigFromEnv } from "./store/redis-store";

const redisConfig = resolveRedisConfigFromEnv();

if (!redisConfig) {
  console.warn(
    "[hushline] Redis 세션 스토어가 설정되지 않아 인메모리 스토어로 동작합니다. " +
      "서버리스 환경에서는 인스턴스가 바뀔 때 세션이 사라집니다. " +
      "HUSHLINE_REDIS_REST_URL / HUSHLINE_REDIS_REST_TOKEN (또는 Upstash·Vercel KV 표준 변수)을 설정하세요.",
  );
}

const app = createApp({
  store: redisConfig ? createRedisStore(redisConfig) : createMemoryStore(),
});
const appV2 = createAppV2({
  store: redisConfig ? createRedisStoreV2(redisConfig) : createMemoryStoreV2(),
});

app.route("/", appV2);

export default app;

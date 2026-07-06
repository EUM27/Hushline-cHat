// ──────────────────────────────────────────────
// Session Store Interfaces
// ──────────────────────────────────────────────
// 동기 구현(memory, bun:sqlite)과 원격 구현(Redis REST)을
// 같은 인터페이스로 다루기 위해 반환값은 MaybePromise를 허용한다.
// 라우트 핸들러는 항상 await로 호출한다.
// ──────────────────────────────────────────────

import type { ChatMessage, SessionState, SessionStateV2 } from "@hushline/shared";
import type { CreateSessionOptions } from "../engine/turn-engine";

export type MaybePromise<T> = T | Promise<T>;

export interface SessionStore {
  createSession(options?: CreateSessionOptions): MaybePromise<SessionState>;
  getSession(id: string): MaybePromise<SessionState | null>;
  saveSession(session: SessionState): MaybePromise<void>;
  appendMessage(sessionId: string, message: ChatMessage): MaybePromise<SessionState | null>;
}

export interface SessionStoreV2 {
  getSession(id: string): MaybePromise<SessionStateV2 | null>;
  saveSession(session: SessionStateV2): MaybePromise<void>;
  deleteSession(id: string): MaybePromise<void>;
}

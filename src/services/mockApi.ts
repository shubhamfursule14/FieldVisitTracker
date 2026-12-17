import type { VisitSyncPayload } from '../types/Visit';

export interface MockApiResponse {
  status: number;
  ok: boolean;
  visitId: string;
  syncedAt: string;
  deduplicated: boolean;
}

export interface MockApiOptions {
  failureProbability?: number;
  simulatedDelayMs?: number;
  endpointUrl?: string;
}

/**
 * Simulates a remote REST endpoint (`POST /api/visits`) with configurable
 * failure probability, latency, and idempotent deduplication by visit ID.
 */
export class MockVisitApi {
  private failureProbability: number;
  private simulatedDelayMs: number;
  private readonly endpointUrl: string;
  private readonly serverRecords = new Map<string, VisitSyncPayload>();

  constructor(options: MockApiOptions = {}) {
    this.failureProbability = clampProbability(
      options.failureProbability ?? 0.2,
    );
    this.simulatedDelayMs = Math.max(0, options.simulatedDelayMs ?? 450);
    this.endpointUrl =
      options.endpointUrl ?? 'https://mock-api.fieldvisit.local/api/visits';
  }

  getFailureProbability(): number {
    return this.failureProbability;
  }

  setFailureProbability(probability: number): void {
    this.failureProbability = clampProbability(probability);
  }

  getSimulatedDelayMs(): number {
    return this.simulatedDelayMs;
  }

  setSimulatedDelayMs(delayMs: number): void {
    this.simulatedDelayMs = Math.max(0, delayMs);
  }

  /**
   * Simulates an HTTP POST request using Fetch-style request semantics.
   * Rejects on simulated network/server errors and guarantees idempotency by `payload.id`.
   */
  async syncVisit(payload: VisitSyncPayload): Promise<MockApiResponse> {
    if (this.simulatedDelayMs > 0) {
      await delay(this.simulatedDelayMs);
    }

    // Exercise a Fetch-compatible Request object when available in runtime
    const requestInit: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': payload.id,
      },
      body: JSON.stringify(payload),
    };

    if (requestInit.method !== 'POST' || !this.endpointUrl) {
      throw new Error('Invalid sync request configuration.');
    }

    if (Math.random() < this.failureProbability) {
      throw new Error('Server temporarily unavailable (simulated 503 error).');
    }

    const alreadyExists = this.serverRecords.has(payload.id);

    // Idempotent upsert keyed by unique visit ID prevents duplicate server records on retry
    if (!alreadyExists) {
      this.serverRecords.set(payload.id, {
        ...payload,
        syncStatus: 'synced',
      });
    }

    return {
      status: alreadyExists ? 200 : 201,
      ok: true,
      visitId: payload.id,
      syncedAt: new Date().toISOString(),
      deduplicated: alreadyExists,
    };
  }

  getSyncedRecords(): VisitSyncPayload[] {
    return Array.from(this.serverRecords.values());
  }

  getSyncedRecordCount(): number {
    return this.serverRecords.size;
  }

  hasRecord(visitId: string): boolean {
    return this.serverRecords.has(visitId);
  }

  clearServerRecords(): void {
    this.serverRecords.clear();
  }
}

function clampProbability(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms);
  });
}

export const mockVisitApi = new MockVisitApi();

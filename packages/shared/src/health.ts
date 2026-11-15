/** `GET /health` — 200 body when the api and MongoDB are reachable. */
export interface HealthResponse {
  status: 'ok';
  mongo: {
    status: 'up';
    /** Replica set name reported by the server, or null when running standalone. */
    replicaSet: string | null;
    latencyMs: number;
  };
  uptimeSec: number;
  timestamp: string;
}

/** `details` of the 503 `DB_UNAVAILABLE` error returned by `GET /health`. */
export interface HealthDownDetails {
  mongo: { status: 'down'; reason: string };
  uptimeSec: number;
  timestamp: string;
}

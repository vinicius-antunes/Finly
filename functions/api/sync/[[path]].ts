import { handleSync, type SyncEnv } from "../../../server/sync/handler.ts";

export const onRequest = ({ request, env }: { request: Request; env: SyncEnv }) => handleSync(request, env);

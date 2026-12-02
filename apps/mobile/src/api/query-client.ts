import { QueryClient } from '@tanstack/react-query';

import { CACHE_MAX_AGE_MS } from '@/features/offline/persist-cache';

// Unused queries are kept as long as the stored cache, so they can be written to the device.
export const queryClient = new QueryClient({
	defaultOptions: { queries: { gcTime: CACHE_MAX_AGE_MS } },
});

// Live states (playlist entries, event queue) are only stored while open: once closed they
// can leave memory soon.
export const STATE_GC_MS = 5 * 60 * 1000;

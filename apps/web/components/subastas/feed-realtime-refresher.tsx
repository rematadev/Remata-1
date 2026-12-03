"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

type FeedRealtimeRefresherProps = {
	debounceMs?: number;
};

export function FeedRealtimeRefresher({
	debounceMs = 1000,
}: FeedRealtimeRefresherProps) {
	const router = useRouter();

	useEffect(() => {
		const supabase = createBrowserSupabaseClient();
		if (!supabase) return;

		let active = true;
		let timer: ReturnType<typeof setTimeout> | null = null;

		const scheduleRefresh = () => {
			if (!active) return;
			if (timer !== null) clearTimeout(timer);

			timer = setTimeout(() => {
				timer = null;
				router.refresh();
			}, debounceMs);
		};

		const channel = supabase
			.channel("subastas-feed")
			.on(
				"postgres_changes",
				{ event: "*", schema: "public", table: "subastas" },
				scheduleRefresh,
			)
			.subscribe();

		return () => {
			active = false;
			if (timer !== null) clearTimeout(timer);
			supabase.removeChannel(channel);
		};
	}, [debounceMs, router]);

	return null;
}

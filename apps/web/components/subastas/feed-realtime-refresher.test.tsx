import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock, refreshMock, useRouterMock } = vi.hoisted(() => ({
	createClientMock: vi.fn(),
	refreshMock: vi.fn(),
	useRouterMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
	useRouter: useRouterMock,
}));

vi.mock("@/lib/supabase/client", () => ({
	createBrowserSupabaseClient: createClientMock,
}));

import { FeedRealtimeRefresher } from "./feed-realtime-refresher";

type RealtimeFilter = {
	event: string;
	schema: string;
	table: string;
};

type EventHandler = (payload?: object) => void;

type ChannelStub = {
	on: ReturnType<
		typeof vi.fn<
			(
				type: string,
				filter: RealtimeFilter,
				handler: EventHandler,
			) => ChannelStub
		>
	>;
	subscribe: ReturnType<typeof vi.fn<() => ChannelStub>>;
};

function createSupabaseStub() {
	const handlers: EventHandler[] = [];
	const channel: ChannelStub = {
		on: vi.fn(
			(_type: string, _filter: RealtimeFilter, handler: EventHandler) => {
				handlers.push(handler);
				return channel;
			},
		),
		subscribe: vi.fn(() => channel),
	};

	return {
		channel,
		handlers,
		supabase: {
			channel: vi.fn(() => channel),
			removeChannel: vi.fn(),
		},
	};
}

describe("FeedRealtimeRefresher", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		useRouterMock.mockReturnValue({ refresh: refreshMock });
	});

	afterEach(() => {
		vi.runOnlyPendingTimers();
		vi.useRealTimers();
	});

	it("subscribes once to all changes on every public.subastas row", () => {
		const { channel, handlers, supabase } = createSupabaseStub();
		createClientMock.mockReturnValue(supabase);

		render(<FeedRealtimeRefresher />);

		expect(supabase.channel).toHaveBeenCalledWith("subastas-feed");
		expect(channel.on).toHaveBeenCalledOnce();
		expect(channel.on).toHaveBeenCalledWith(
			"postgres_changes",
			{ event: "*", schema: "public", table: "subastas" },
			handlers[0],
		);
		expect(channel.subscribe).toHaveBeenCalledOnce();
	});

	it("treats INSERT, UPDATE, and DELETE payloads as the same invalidation signal", () => {
		const { handlers, supabase } = createSupabaseStub();
		createClientMock.mockReturnValue(supabase);
		render(<FeedRealtimeRefresher debounceMs={100} />);

		const handler = handlers[0];
		const payloads = [
			{ eventType: "INSERT", new: { id: "inserted" } },
			{ eventType: "UPDATE", old: { id: "updated" } },
			{ eventType: "DELETE", old: { id: "deleted" } },
		];

		for (const payload of payloads) {
			act(() => handler(payload));
			act(() => vi.advanceTimersByTime(100));
		}

		expect(refreshMock).toHaveBeenCalledTimes(3);
	});

	it("coalesces a burst at the trailing edge and refreshes again for a later event", () => {
		const { handlers, supabase } = createSupabaseStub();
		createClientMock.mockReturnValue(supabase);
		render(<FeedRealtimeRefresher debounceMs={100} />);

		act(() => {
			handlers[0]();
			handlers[0]();
			handlers[0]();
			vi.advanceTimersByTime(99);
		});
		expect(refreshMock).not.toHaveBeenCalled();

		act(() => vi.advanceTimersByTime(1));
		expect(refreshMock).toHaveBeenCalledOnce();

		act(() => {
			handlers[0]();
			vi.advanceTimersByTime(100);
		});
		expect(refreshMock).toHaveBeenCalledTimes(2);
	});

	it("resets the trailing debounce window after a later event", () => {
		const { handlers, supabase } = createSupabaseStub();
		createClientMock.mockReturnValue(supabase);
		render(<FeedRealtimeRefresher debounceMs={100} />);

		act(() => {
			handlers[0]();
			vi.advanceTimersByTime(99);
			handlers[0]();
			vi.advanceTimersByTime(99);
		});
		expect(refreshMock).not.toHaveBeenCalled();

		act(() => vi.advanceTimersByTime(1));
		expect(refreshMock).toHaveBeenCalledOnce();
	});

	it("removes the subscribed channel and cancels pending refresh work on unmount", () => {
		const { channel, handlers, supabase } = createSupabaseStub();
		createClientMock.mockReturnValue(supabase);
		const view = render(<FeedRealtimeRefresher debounceMs={100} />);

		act(() => handlers[0]());
		view.unmount();
		act(() => {
			handlers[0]();
			vi.advanceTimersByTime(100);
		});

		expect(supabase.removeChannel).toHaveBeenCalledWith(channel);
		expect(refreshMock).not.toHaveBeenCalled();
	});

	it("does not create a channel or throw when the browser client is unavailable", () => {
		createClientMock.mockReturnValue(null);

		expect(() => render(<FeedRealtimeRefresher />)).not.toThrow();
		expect(createClientMock).toHaveBeenCalledOnce();
		expect(refreshMock).not.toHaveBeenCalled();
	});
});

// @vitest-environment jsdom
// Smoke test of the real screens in a simulated browser with the mock backend:
// set up a hunt, open the lobby, add demo players, start, and see the prompts.
import { describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';

const nav = vi.hoisted(() => ({ goto: vi.fn(), params: {} as Record<string, string> }));
vi.mock('$app/navigation', () => ({ goto: nav.goto }));
vi.mock('$app/paths', () => ({
	resolve: (route: string, params: Record<string, string> = {}) => route.replace(/\[(\w+)\]/g, (_: string, k: string) => params[k])
}));
vi.mock('$app/state', () => ({ page: { get params() { return nav.params; }, status: 200, error: null } }));
vi.mock('$app/environment', () => ({ browser: true, dev: false, building: false }));
vi.mock('$env/dynamic/public', () => ({ env: {} }));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function settle(ms = 60) {
	await wait(ms);
	await tick();
	flushSync();
}
function button(root: HTMLElement, text: string | RegExp): HTMLButtonElement {
	const b = [...root.querySelectorAll('button')].find((x) => (typeof text === 'string' ? x.textContent?.trim() === text : text.test(x.textContent ?? '')));
	if (!b) throw new Error(`No button ${text}. Buttons: ${[...root.querySelectorAll('button')].map((x) => x.textContent?.trim()).join(' | ')}`);
	return b as HTMLButtonElement;
}

// jsdom gaps
Object.assign(globalThis, {
	ResizeObserver: class {
		observe() {}
		disconnect() {}
	}
});

describe('screens', () => {
	it('home, setup, lobby and play', async () => {
		const Home = (await import('../routes/+page.svelte')).default;
		const home = mount(Home, { target: document.body });
		await settle();
		expect(document.body.textContent).toContain('Host a game');
		unmount(home);

		const Setup = (await import('../routes/host/new/+page.svelte')).default;
		const setup = mount(Setup, { target: document.body });
		await settle(100);
		expect(document.body.textContent).toContain('Set up a hunt');
		expect(document.body.textContent).toContain('Road trip');
		// adult ratings are hidden without After Dark
		expect(document.body.textContent).not.toContain('18+');
		const prompts = document.querySelectorAll('.plist li');
		expect(prompts.length).toBe(12);
		const nick = document.querySelector('input[autocomplete="nickname"]') as HTMLInputElement;
		nick.value = 'Dad';
		nick.dispatchEvent(new Event('input', { bubbles: true }));
		await settle();
		// destination search (mock geo) ties hockey prompts to it
		const search = document.querySelector('input[type="search"]') as HTMLInputElement;
		search.value = 'The arena';
		search.dispatchEvent(new Event('input', { bubbles: true }));
		search.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		await settle(100);
		expect(document.body.textContent).toContain('The arena (demo location)');
		button(document.body, 'Create game').click();
		await settle(200);
		expect(nav.goto).toHaveBeenCalled();
		const target = nav.goto.mock.calls.at(-1)![0] as string;
		const gameId = target.split('/').pop()!;
		unmount(setup);

		nav.params = { id: gameId };
		const Game = (await import('../routes/game/[id]/+page.svelte')).default;
		const game = mount(Game, { target: document.body });
		await settle(200);
		expect(document.body.textContent).toContain('Waiting room');
		button(document.body, 'Add 3 demo players').click();
		await settle(200);
		expect(document.querySelectorAll('.players li').length).toBe(4);
		button(document.body, 'Start the hunt').click();
		await settle(300);
		expect(document.body.textContent).toContain('Are you a passenger?');
		button(document.body, "I'm a passenger").click();
		await settle(100);
		expect(document.querySelectorAll('.prompts li').length).toBe(12);
		expect(document.body.textContent).toContain('Ranger Juniper');
		// open the capture sheet for the first prompt
		(document.querySelector('.pcard') as HTMLButtonElement).click();
		await settle();
		expect(document.body.textContent).toContain('Prints are square');
		// no camera API in this simulated browser: it falls back to the phone's camera app
		button(document.body, 'Take photo').click();
		await settle();
		expect(document.body.textContent).toContain("line up the square right after");
		expect(document.querySelector('input[type="file"][capture="environment"]')).not.toBeNull();
		button(document.body, 'Cancel').click();
		await settle();
		for (const t of ['Feed', 'Map', 'Scores']) {
			button(document.body, t).click();
			await settle();
		}
		expect(document.querySelector('.scores')).not.toBeNull();
		button(document.body, 'End the hunt and vote favorites').click();
		await settle(200);
		expect(document.body.textContent).toContain('Pick your favorites');
		button(document.body, 'Show the recap').click();
		await settle(300);
		expect(nav.goto.mock.calls.at(-1)![0]).toContain('/recap');
		unmount(game);

		const Recap = (await import('../routes/game/[id]/recap/+page.svelte')).default;
		const recap = mount(Recap, { target: document.body });
		await settle(200);
		expect(document.body.textContent).toMatch(/wins!|Hunt complete/);
		expect(document.body.textContent).toContain('Where you went');
		unmount(recap);
	}, 20000);

	it('After Dark shows adult tiers and their own packs', async () => {
		const { ui } = await import('$lib/ui/theme.svelte');
		ui.afterDark = true;
		const Setup = (await import('../routes/host/new/+page.svelte')).default;
		const setup = mount(Setup, { target: document.body });
		await settle(100);
		expect(document.body.textContent).toContain('18+');
		button(document.body, 'Night out').click();
		await settle();
		button(document.body, '18+').click();
		await settle(100);
		expect(document.body.textContent).toContain('After Dark');
		expect(document.body.textContent).toContain('Racy, suggestive dares');
		expect(document.body.textContent).toContain('Midnight Marlo');
		expect(document.body.textContent).not.toContain('placeholder prompt');
		const nick = document.querySelector('input[autocomplete="nickname"]') as HTMLInputElement;
		nick.value = 'Host';
		nick.dispatchEvent(new Event('input', { bubbles: true }));
		await settle();
		expect(button(document.body, /Confirm the adult game first/).disabled).toBe(true);
		unmount(setup);
		ui.leaveAfterDark();
	});
});

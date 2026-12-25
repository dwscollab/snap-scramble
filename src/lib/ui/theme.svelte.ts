// App-wide UI state: occasion theme and the After Dark prototype unlock.
import { browser } from '$app/environment';
import type { Occasion } from '$lib/game/types';
import { occasions } from '$lib/game/config';

class Ui {
	theme = $state<string>('road');
	afterDark = $state<boolean>(browser ? !!window.__snapAfterDark : false);

	setOccasion(o: Occasion | null) {
		this.theme = (o && occasions.find((x) => x.id === o)?.theme) || 'road';
	}

	leaveAfterDark() {
		this.afterDark = false;
		try {
			sessionStorage.removeItem('snap:afterdark');
		} catch {
			/* ignore */
		}
	}
}

export const ui = new Ui();

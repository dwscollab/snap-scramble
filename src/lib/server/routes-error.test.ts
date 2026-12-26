import { describe, expect, it, vi } from 'vitest';
vi.mock('./env', () => ({ enabled: { google: true }, serverEnv: { googleServerKey: 'k' } }));
const { routeProblem } = await import('./maps');

const g = (message: string, reason = '', status = 'PERMISSION_DENIED') => ({ error: { message, status, details: reason ? [{ reason }] : [] } });

describe('route errors say what to fix', () => {
	it('names a Routes API that is turned off in the project', () => {
		expect(routeProblem(403, g('Routes API has not been used in project 123 before or it is disabled.', 'SERVICE_DISABLED'))).toMatch(/turned off/);
	});
	it('names a key that is not allowed to use Routes', () => {
		expect(routeProblem(403, g('Requests to this API routes.googleapis.com method ... are blocked.', 'API_KEY_SERVICE_BLOCKED'))).toMatch(/allowed APIs/);
	});
	it('names a key limited to websites', () => {
		expect(routeProblem(403, g('Requests from referer <empty> are blocked.', 'API_KEY_HTTP_REFERRER_BLOCKED'))).toMatch(/application restriction/);
	});
	it('handles quota, bad places and unknown errors', () => {
		expect(routeProblem(429, g('Quota exceeded', '', 'RESOURCE_EXHAUSTED'))).toMatch(/limit/);
		expect(routeProblem(400, g('Invalid waypoint', '', 'INVALID_ARGUMENT'))).toMatch(/couldn't find a driving route/);
		expect(routeProblem(500, null)).toMatch(/\(500\)/);
	});
});

import { describe, expect, it, vi } from 'vitest';

// Fake Claude: answers with whatever the test queues up, and records which models it was asked.
const answers: unknown[] = [];
const models: string[] = [];
vi.mock('./env', () => ({ enabled: { claude: true, google: false }, serverEnv: { anthropicKey: 'x', lightModel: 'light', heavyModel: 'heavy', ticketmasterKey: '' } }));
vi.mock('@anthropic-ai/sdk', () => ({
	default: class {
		messages = {
			parse: async (req: { model: string }) => {
				models.push(req.model);
				return answers.shift();
			}
		};
	}
}));

const row = (text: string, difficulty: string) => ({ text, rating: 'family', type: 'creative', difficulty, involves_people: false, passengers_only: false, at_destination: false, spot: -1 });
const words = ['Lantern', 'Teacup', 'Umbrella', 'Compass', 'Kazoo', 'Mitten', 'Pinecone', 'Ladle', 'Snowglobe', 'Whistle', 'Saddle', 'Trophy', 'Yo-yo', 'Feather', 'Anchor', 'Banjo'];
const many = (n: number) => Array.from({ length: n }, (_, i) => row(`${words[i]} posed like a museum piece`, ['easy', 'medium', 'hard'][i % 3]));
const settings = { occasion: 'party', rating: 'family', packs: ['party', 'town'], promptCount: 8, title: 'Holiday party', destination: null } as never;

describe('AI prompt drafts', () => {
	it('rewrite every library prompt and keep spares for swaps', async () => {
		const { draftPrompts } = await import('./ai');
		answers.push({ stop_reason: 'end_turn', parsed_output: { prompts: many(12) } });
		const res = await draftPrompts(settings);
		expect(res.source).toBe('ai');
		expect(res.prompts).toHaveLength(8);
		expect(res.prompts.every((p) => p.source === 'ai')).toBe(true);
		expect(res.prompts.slice(0, 2).every((p) => p.difficulty === 'easy')).toBe(true);
		expect(res.spares).toHaveLength(4);
	});
	it('try the heavier model after a refusal, then say honestly when it fell back', async () => {
		const { draftPrompts } = await import('./ai');
		models.length = 0;
		answers.push({ stop_reason: 'refusal', parsed_output: null }, { stop_reason: 'refusal', parsed_output: null });
		const res = await draftPrompts(settings);
		expect(models).toEqual(['light', 'heavy']);
		expect(res.source).toBe('library');
		expect(res.prompts).toHaveLength(8);
	});
});

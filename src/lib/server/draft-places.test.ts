import { describe, expect, it, vi } from 'vitest';

// Fake Claude and env, to check what the prompt writer asks and how it uses the answer.
const sent: string[] = [];
vi.mock('./env', () => ({ enabled: { claude: true, google: false }, serverEnv: { anthropicKey: 'x', lightModel: 'm', heavyModel: 'm', ticketmasterKey: '' } }));
vi.mock('@anthropic-ai/sdk', () => ({
	default: class {
		messages = {
			parse: async (req: { messages: { content: string }[] }) => {
				sent.push(req.messages[0].content);
				return { stop_reason: 'end_turn', parsed_output: { prompts: [{ text: 'A flight of tasters at Hoppy Place, ranked by face', rating: 'family', type: 'object', difficulty: 'medium', involves_people: false, passengers_only: false, at_destination: false, spot: 0 }] } };
			}
		};
	}
}));

describe('AI prompts for real places', () => {
	it('sends each solo place with its Google details and swaps in the new wording', async () => {
		const { draftPrompts } = await import('./ai');
		const places = [
			{ name: 'Hoppy Place', lat: 37.3, lng: -121.9, kind: 'Brewery', km: 0.3, vibe: { kinds: ['Brewery'], tags: ['beer', 'outdoor seating'], summary: 'Taproom with a big patio.' } },
			{ name: 'Old Mill', lat: 37.31, lng: -121.9, kind: 'Historical landmark', km: 0.6 },
			{ name: 'Rose Garden', lat: 37.32, lng: -121.9, kind: 'Park', km: 0.9 }
		];
		const { prompts: out, source } = await draftPrompts({ occasion: 'solo', rating: 'family', packs: ['town'], promptCount: 3, title: 'Afternoon', explore: { center: { lat: 37.3, lng: -121.9 }, radiusKm: 2, places }, destination: null } as never, 0);
		expect(sent[0]).toContain('Hoppy Place (Brewery; kind: Brewery; known for: beer, outdoor seating; summary: "Taproom with a big patio.")');
		const hoppy = out.find((p) => p.place?.name === 'Hoppy Place');
		expect(hoppy?.text).toBe('A flight of tasters at Hoppy Place, ranked by face');
		expect(hoppy?.source).toBe('ai');
		expect(source).toBe('ai');
	});
});

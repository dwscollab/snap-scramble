<script lang="ts">
	// Email-code sign-in (Supabase). Hosts use it to set up games; players use it for adult games.
	import { backend } from '$lib/services/backend';

	let { onsignedin, why = 'Sign in with an email code.' }: { onsignedin: () => void; why?: string } = $props();
	let email = $state('');
	let code = $state('');
	let sent = $state(false);
	let error = $state<string | null>(null);
	let busy = $state(false);

	async function send() {
		busy = true;
		error = null;
		try {
			await (await backend()).signInWithEmail(email.trim());
			sent = true;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not send the code';
		}
		busy = false;
	}
	async function verify() {
		busy = true;
		error = null;
		try {
			await (await backend()).verifyEmailCode(email.trim(), code.trim());
			onsignedin();
		} catch (e) {
			error = e instanceof Error ? e.message : 'That code didn\'t work';
		}
		busy = false;
	}
</script>

<section class="panel stack">
	<h2>Sign in</h2>
	<p class="muted">{why}</p>
	{#if !sent}
		<label class="field"><span>Email</span><input type="email" autocomplete="email" bind:value={email} /></label>
		<button class="btn" onclick={send} disabled={busy || !email.includes('@')}>Send me a code</button>
	{:else}
		<label class="field"><span>Code from your email</span><input type="text" inputmode="numeric" autocomplete="one-time-code" bind:value={code} /></label>
		<button class="btn" onclick={verify} disabled={busy || code.trim().length < 6}>Sign in</button>
		<button class="btn quiet small" onclick={() => (sent = false)}>Use another email</button>
	{/if}
	{#if error}<p class="notice" role="alert">{error}</p>{/if}
</section>

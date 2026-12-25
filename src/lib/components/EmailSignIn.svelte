<script lang="ts">
	// Email sign-in (Supabase). Hosts use it to set up games; players use it for adult games.
	// Supabase's default email has a link, which signs in and brings you back to this page.
	// With a custom email template it can also show a 6-digit code, typed here.
	import { onMount } from 'svelte';
	import { backend } from '$lib/services/backend';

	let { onsignedin, why = 'Sign in with your email.' }: { onsignedin: () => void; why?: string } = $props();
	let email = $state('');
	let code = $state('');
	let sent = $state(false);
	let error = $state<string | null>(null);
	let busy = $state(false);
	let showCode = $state(false);

	// Back from the email link: a failed link comes back with ?signin=failed (from our
	// server) or #error_description=... (from Supabase, for example an expired link).
	onMount(() => {
		const q = new URLSearchParams(location.search);
		const h = new URLSearchParams(location.hash.replace(/^#/, ''));
		const supabaseErr = h.get('error_description') ?? h.get('error');
		if (q.get('signin') === 'failed' || supabaseErr) {
			error =
				(h.get('error_code') === 'otp_expired' ? 'That sign-in link has expired or was already used.' : 'That sign-in link didn\'t work.') +
				' Links work best opened in the same browser you asked from. Send a new one below.';
			q.delete('signin');
			const clean = location.pathname + (q.size ? `?${q}` : '');
			history.replaceState(history.state, '', clean);
		}
	});

	async function send() {
		busy = true;
		error = null;
		try {
			await (await backend()).signInWithEmail(email.trim());
			sent = true;
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not send the email';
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
		<button class="btn" onclick={send} disabled={busy || !email.includes('@')}>Email me a sign-in link</button>
	{:else}
		<p role="status">Check your email for the sign-in link and tap it. It brings you back here, signed in. Open it on this phone, in this same browser.</p>
		{#if showCode}
			<label class="field"><span>Code from your email</span><input type="text" inputmode="numeric" autocomplete="one-time-code" bind:value={code} /></label>
			<button class="btn" onclick={verify} disabled={busy || code.trim().length < 6}>Sign in with the code</button>
		{:else}
			<button class="btn quiet small" onclick={() => (showCode = true)}>My email has a code instead</button>
		{/if}
		<button class="btn quiet small" onclick={() => { sent = false; showCode = false; }}>Use another email or send again</button>
	{/if}
	{#if error}<p class="notice" role="alert">{error}</p>{/if}
</section>

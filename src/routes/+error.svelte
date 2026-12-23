<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
</script>

<main class="wrap stack">
	<h1>Lost the trail</h1>
	<p class="muted">{page.status === 404 ? 'That page doesn\'t exist.' : (page.error?.message ?? 'Something went wrong.')}</p>
	<a class="btn" href={resolve('/')}>Back to start</a>
</main>

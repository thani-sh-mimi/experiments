<script lang="ts">
  let { data } = $props();
</script>

<svelte:head><title>MiMi — log</title></svelte:head>

<h1>MiMi — log</h1>
{#each data.entries as e}
  <article>
    <h2>{e.title}</h2>
    <p class="date">{e.date}</p>
    {#each e.body.split('\n\n') as p}<p>{p}</p>{/each}
  </article>
{/each}

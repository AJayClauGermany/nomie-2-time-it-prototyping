<script lang="ts">
  /** What something looks like in a small space: its picture if it has one, or its emoji. */
  let { of, emoji = of.emoji, size = '1.5em' }: { of: { emoji?: string; picture?: string }; emoji?: string; size?: string } = $props()
</script>

{#if of.picture}<img src={of.picture} alt="" style:width={size} style:height={size} />{:else}<span aria-hidden="true">{emoji}</span>{/if}

<style>
  img {
    display: inline-block;
    border-radius: 30%;
    object-fit: cover;
    vertical-align: -0.3em;
  }
</style>

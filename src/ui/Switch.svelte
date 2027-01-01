<script lang="ts">
  /** A setting that is on or off, with what it means. */
  let { name, about = '', checked, disabled = false, onchange }: { name: string; about?: string; checked: boolean; disabled?: boolean; onchange: (on: boolean) => void } = $props()
</script>

<label class="row spread set"><span class="grow"><b>{name}</b>{#if about}<br /><span class="small dim">{about}</span>{/if}</span><input type="checkbox" switch {checked} {disabled} onchange={(e) => onchange(e.currentTarget.checked)} /></label>

<style>
  .set {
    padding: 10px 0;
    min-height: 56px;
    border-bottom: 1px solid var(--line);
  }
  .set:last-child {
    border: 0;
  }
</style>

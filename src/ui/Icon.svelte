<script lang="ts" module>
  const paths = {
    play: 'M7 4.5v15L19.5 12z',
    stop: 'M6 6h12v12H6z',
    pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  }
  const lines = {
    lap: 'M6 21V4m0 1h11l-2.5 4L17 13H6',
    plus: 'M12 5v14M5 12h14',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    x: 'M6 6l12 12M18 6L6 18',
    pen: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM14 6.5l3.5 3.5',
    mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
    camera: 'M4 8h3l2-2.5h6L17 8h3v11H4zM12 16.5a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400z',
    send: 'M12 19V5M6 11l6-6 6 6',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
    bell: 'M6 17h12l-1.5-2.5V10a4.5 4.5 0 0 0-9 0v4.5zM12 5.5V3.5M10 20h4',
    moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
    now: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 1.5M9.5 2.5h5',
    days: 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V7M15.5 3.5V7',
    insights: 'M4 19h16M7 15.5l3.5-5 3 3L18 7',
    theme: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
    more: 'M5 7h14M5 12h14M5 17h14',
    lab: 'M9.5 3.5h5M10.5 3.5v6L5 18.5a1.5 1.5 0 0 0 1.400 2h11.200a1.5 1.5 0 0 0 1.400-2l-5.5-9v-6M8 15h8',
    trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
    left: 'M14.5 5.5L8 12l6.5 6.5',
    right: 'M9.5 5.5L16 12l-6.5 6.5',
    up: 'M5.5 14.5L12 8l6.5 6.5',
    down: 'M5.5 9.5L12 16l6.5-6.5',
    pin: 'M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11zM12 12.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600z',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.500 3.500 0 0 1 7 0v3',
    people: 'M12 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM5 20a7 7 0 0 1 14 0',
    out: 'M9 5H5v14h14v-4M13 5h6v6M19 5l-9 9',
    search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.500 15.500L20 20',
    share: 'M12 15V4M8 7.5L12 3.5l4 4M5 12v8h14v-8',
    full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
    gear: 'M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800',
  }
  export type IconName = keyof typeof paths | keyof typeof lines
</script>

<script lang="ts">
  let { name, size = 20 }: { name: IconName; size?: number } = $props()
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  {#if name in paths}<path d={paths[name as keyof typeof paths]} fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
  {:else}<path d={lines[name as keyof typeof lines]} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />{/if}
</svg>

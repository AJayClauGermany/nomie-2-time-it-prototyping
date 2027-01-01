import { mount } from 'svelte'
import './app.css'
import { looks } from './state/device.svelte'
import Root from './Root.svelte'
import { offline } from './platform/offline.svelte'
import { startAt } from './state/start'
import { store } from './state/store.svelte'

looks.apply()
await store.open()
// Only when it is opened afresh. A link, or going back, leads where it says.
if (!location.hash && !location.search) startAt()
mount(Root, { target: document.getElementById('app')! })
void offline.start()

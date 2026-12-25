import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { offline } from './platform/offline.svelte'
import { store } from './state/store.svelte'

await store.open()
mount(App, { target: document.getElementById('app')! })
void offline.start()

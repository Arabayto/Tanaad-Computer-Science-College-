import './base.css'
import { Shell } from './Shell'
import { boot } from './bootstrap'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import './validation'
import './dates'
import './combobox'
import './design.css'
import './workspace.css'
import './records.css'

const root = createRoot(document.getElementById('root'))
flushSync(() => root.render(<Shell />))
void boot()

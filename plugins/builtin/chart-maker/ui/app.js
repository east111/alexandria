// Chart Maker entry: the screens on the host bridge and the canvas chart.
import { createChart } from './chart.js'
import { mountScreen } from './screen.js'

mountScreen(document, { alex: window.alex, createChart })

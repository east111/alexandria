# Skill graph: navigation by mouse, touch and keyboard

Status: implemented
Updated: 2026-12-01
Triage: done
Repos: alexandria

Follows the implemented [Web view spec](skill-graph-web-view-spec.md), which is frozen. This spec carries a usability pass over the skill graph and replaces that spec's decisions on the camera, the Web tools, names and the inspector's place. Everything else in it stands.

The later [two-view spec](skill-graph-two-views-spec.md) replaces this spec's three-view decisions: the old Simple view is gone and the Web view is now called Simple.

## Problem Statement

The Web view worked but was slow to use. Measured on the bundled taxonomy of 113 skills:

- At rest the graph was 113 unnamed dots. A learner read it by hovering each one.
- A plain wheel did nothing over the graph. Zoom needed Ctrl or Cmd held, or a block of buttons in the corner.
- The keyboard took 20 Tab stops to reach the graph, then 61 more from a selected dot to **Open skill**, past the zoom buttons and every row of the full list.
- Search narrowed a list below the fold. Enter did nothing, and a match stayed faded on the graph whenever a skill was selected.
- Keyboard focus could move off screen when zoomed in, and choosing a relation in the inspector dropped focus to the page.
- Only Reset cleared a selection with the mouse.
- The inspector's column stood empty beside the graph until a skill was selected, and the graph stopped well short of the bottom of the window.

## Solution

The graph moves like a map, a skill is found from the search or the keyboard in a few presses, the graph names itself where there is room, and it takes the space it has.

## Implementation Decisions

**Camera.** The wheel zooms the map about the pointer in Web and Detailed, and so does a trackpad pinch. A drag pans. A double click on the background zooms in. The page scrolls from anywhere outside the map. Web and Detailed have no zoom, pan or Fit buttons; **Reset exploration** is the one camera control. On touch, drag and pinch are unchanged.

**Selecting and opening.** A click or tap on a dot selects it. A click or tap on the background clears the selection, except in a graph narrowed around it. With a mouse or trackpad, a double click on a dot, card or disc opens the skill. A touch screen has no double tap: a tap selects and the inspector's button opens.

**Sidebar graph.** A double click anywhere on the sidebar graph opens the expanded graph, on that skill with its inspector showing when it lands on a dot. The expand control is an icon button floating over the graph's top corner, and Reset floats over its bottom corner. Both are half see-through until the pointer or focus reaches them. The labelled row above the graph is gone.

**Search.** The search is a combobox. Matches list under the field, names that start with the query first. Up and Down move through them and light the one they rest on, as hover does. Enter selects it, brings it to the middle of the map, gives its dot focus and clears the query. Escape closes the list, then clears the query. While a query or field focus is active every match shows, whatever is selected, and a search with 40 matches or fewer names each one on the graph.

**The search key.** The app's "focus search" shortcut (slash unless the learner rebound it) focuses the graph's search while focus is inside the graph or the dialog that holds it. Everywhere else it opens the app-wide search as before. The shortcut registry takes scoped handlers for this: a handler given a scope runs in place of the unscoped ones while its scope holds. The hint and help text name the bound key.

**Keyboard in the graph.** Arrows move between dots and the camera follows, so focus never leaves the screen. Shift with an arrow pans. Plus and minus zoom, and 0 fits the graph. Enter or Space selects a dot, and Enter on the selected dot opens it. Escape clears the selection. In Detailed, plus and minus zoom the map and Enter on the selected card opens it. Keys held with Ctrl, Alt or Cmd are left to the browser and the app.

**Tab order.** The view switch, the Web tools and the field chips are each one Tab stop, with Left, Right, Home and End inside. The inspector comes before the full list in the document. The path is five stops from the view switch to the graph and two from a selected dot to **Open skill**. A relation chosen in the inspector keeps focus there, on the new skill's name.

**Names at rest.** With Names off, the Web graph names as many dots as fit without overlap once the camera has been still for a moment: Ready next first, then earned skills largest first, then the best connected. These spare names are drawn quieter than a lit or selected name, go while the zoom changes and return when it rests. At most 60 show, from at most 240 dots tried, so a pan or zoom never places them. The sidebar graph shows none. A name prefers a side that keeps it inside the graph's edge, even over a dot, so a name at the edge is not cut off.

**Space.** The Web graph takes the full width and the height its scroll area has left, in the page and in the dialog. With room for it, the inspector floats over the graph's end edge only while a skill is selected, so selecting never resizes the graph. The selected dot slides clear of the inspector, and clear of the inspector's sheet on a phone. Narrower layouts and the Simple and Detailed views keep the inspector's column. Field chips sit above the workspace and wrap. The long help line under the Web graph is kept for assistive technology, and a one-line hint sits in the graph's corner.

**Emphasis.** Dots outside the lit set fade to about a third rather than a sixth, so they can still be seen and clicked. In dark mode Ready dots take a stronger tint.

**Dialogs.** Every dialog dims and blurs the page behind it, has a firmer edge and a deeper shadow, more margin on wide screens and a ruled title bar. Dark mode takes a darker scrim and a lighter edge.

## Testing Decisions

- Mount tests cover the graph's keys, wheel and pinch, double click, background click, spare names, name placement at the edge, the search combobox, the toolbars' single Tab stops, document order and the scoped search key.
- Browser tests in Chromium and WebKit walk the keyboard path, the mouse path in both themes, the phone tap path, the sidebar's double click and expand control, and the dialog surface.
- The 1,500-skill budgets hold with the wheel zoom and spare names in place.
- The Mac app and the iOS simulator were checked by hand: the search key clash with the app-wide search and the missing double tap on iOS were found there, not in the browser fixtures, which do not load the app shell.

## Out of Scope

- The Simple view's layout and its lack of search.
- A floating inspector in Simple and Detailed.
- Translating the new copy: the new and reworded strings are English in every locale, like the rest of the Web view copy.

## Notes

- 2026-12-01: Implemented and merged as one change. A trackpad pinch in the Mac app and the Mac app in light mode were not checked natively.

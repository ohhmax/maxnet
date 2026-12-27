/// <reference types="vite/client" />
// MAXNET Router OS — Frontend Entry Point
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

// 1. Process and bundle modular stylesheets in exact cascade order
import './styles/index.css';

// 2. Assemble modular HTML shell, 43 settings panels, and shared modals
import { templatesHtml } from './templates/index';

// 3. Inject DOM tree into #maxnet-root immediately upon load
function bootstrapDOM(): void {
  const root = document.getElementById('maxnet-root') || document.body;
  if (root && !document.getElementById('loginScreen')) {
    root.innerHTML = templatesHtml;
  }
}
bootstrapDOM();

// 4. Attach canonical reusable UI kit and load modular feature engine
import { MAXNET_UI, type MaxnetUiKit } from './core/ui/primitives.ts';
import './core/maxnet-engine.js';
import './core/maxnet-bridge.js';
import './core/custom-widgets.js';

declare global {
  interface Window {
    MAXNET_UI: MaxnetUiKit;
  }
}

window.MAXNET_UI = MAXNET_UI;

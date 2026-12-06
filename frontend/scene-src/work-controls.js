export const workControls = Object.freeze([
  {
    "id": "W01",
    "label": "Organize priorities",
    "action": "conversation:0",
    "path": "/chat",
    "params": {
      "choice": 0
    }
  },
  {
    "id": "W02",
    "label": "Connection centre",
    "action": "connections",
    "path": "/connections",
    "params": {
      "world": "work"
    }
  },
  {
    "id": "W03",
    "label": "Client proposal",
    "action": "conversation:1",
    "path": "/chat",
    "params": {
      "choice": 1
    }
  },
  {
    "id": "W04",
    "label": "Focused work session",
    "action": "conversation:2",
    "path": "/chat",
    "params": {
      "choice": 2
    }
  },
  {
    "id": "W05",
    "label": "Current Work",
    "action": "work:focus",
    "path": "/work-focus",
    "params": {}
  },
  {
    "id": "W06",
    "label": "Save project focus",
    "action": "work:save-focus",
    "path": "/work-focus",
    "params": {
      "section": "save"
    }
  },
  {
    "id": "W07",
    "label": "Hub focus visibility",
    "action": "work:hub-focus",
    "path": "/work-focus",
    "params": {
      "section": "visibility"
    }
  },
  {
    "id": "W08",
    "label": "Guardian project review",
    "action": "work:review",
    "path": "/work-focus",
    "params": {
      "section": "review"
    }
  },
  {
    "id": "W09",
    "label": "Gmail",
    "action": "work:gmail",
    "path": "/connections",
    "params": {
      "world": "work",
      "tool": "gmail"
    }
  },
  {
    "id": "W10",
    "label": "Google Calendar",
    "action": "work:google-calendar",
    "path": "/connections",
    "params": {
      "world": "work",
      "provider": "google"
    }
  },
  {
    "id": "W11",
    "label": "Microsoft Calendar",
    "action": "work:microsoft-calendar",
    "path": "/connections",
    "params": {
      "world": "work",
      "provider": "microsoft"
    }
  },
  {
    "id": "W12",
    "label": "Microsoft Teams",
    "action": "work:teams",
    "path": "/connections",
    "params": {
      "world": "work",
      "tool": "teams"
    }
  },
  {
    "id": "W13",
    "label": "Microsoft 365",
    "action": "work:microsoft365",
    "path": "/connections",
    "params": {
      "world": "work",
      "tool": "microsoft365"
    }
  },
  {
    "id": "W14",
    "label": "Google Docs",
    "action": "work:google-docs",
    "path": "/connections",
    "params": {
      "world": "work",
      "tool": "google-docs"
    }
  },
  {
    "id": "W15",
    "label": "LinkedIn",
    "action": "work:linkedin",
    "path": "/connections",
    "params": {
      "world": "work",
      "tool": "linkedin"
    }
  }
]);
export function workDestination(action, authorized){if(authorized!==true)return null;const c=workControls.find(c=>c.action===action);return c?{pathname:c.path,params:{...c.params}}:null;}

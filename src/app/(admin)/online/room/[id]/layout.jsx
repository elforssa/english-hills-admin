// The lesson room's viewport (UI/UX audit of 2026-11-29, step 1, P0-2): `viewport-fit=cover`
// lets the room use the whole screen of a phone with a notch or a Dynamic Island, and
// RoomFrame.jsx pads its bars and the room with env(safe-area-inset-*) so nothing goes
// under them. Only this route: every other page keeps the default viewport
// (`width=device-width, initial-scale=1`), so none of their fixed bars, dialogs, sheets
// or toasts can slide under a notch. A server layout, so it may export `viewport`.
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function OnlineRoomLayout({ children }) {
  return children;
}

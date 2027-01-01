type Send = (route: string, init: RequestInit) => Promise<Response>
let desktop: Send | undefined

// Select once at startup. A stopped worker must never fall back to the network.
export function useDesktopTransport(send: Send) {
  desktop = send
}

export function request(base: string, route: string, init: RequestInit) {
  if (desktop) return desktop(route, init)
  return fetch(base.replace(/\/+$/, '') + route, init)
}
